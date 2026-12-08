import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {onRequestPost,__holidayWebhookTest} from "../functions/api/holiday-stripe-webhook.js";

const secret="whsec_mock12345";
const reference="RNH-0123456789ABCDEF";
const paid={
  id:"evt_mock12345",object:"event",type:"checkout.session.completed",livemode:true,
  data:{object:{
    id:"cs_live_mock12345",object:"checkout.session",mode:"payment",payment_status:"paid",currency:"usd",
    amount_subtotal:4800,amount_total:5799,
    client_reference_id:reference,
    metadata:{source:"reasonablenoise",order_type:"holiday_shirt",order_reference:reference},
    customer_details:{email:"buyer@example.com",phone:"+13125550100"},
    shipping_details:{name:"Buyer",address:{line1:"9 Main St",city:"Aurora",state:"IL",postal_code:"60505",country:"US"}},
    total_details:{amount_tax:0,amount_shipping:999}
  }}
};
function signedRequest(payload, signature=secret) {
  const body=JSON.stringify(payload),timestamp=Math.floor(Date.now()/1000);
  const hash=createHmac("sha256",signature).update(timestamp+"."+body).digest("hex");
  return new Request("https://reasonablenoise.com/api/holiday-stripe-webhook",{
    method:"POST",headers:{"stripe-signature":'t='+timestamp+',v1='+hash},body
  });
}
function db(state={status:"pending"}) {
  let writes=0;
  return {
    get writes(){return writes;},
    prepare(sql) {
      return { bind(...args) { return {
        async first() {assert.match(sql,/SELECT/);return {
          session_id:"cs_live_mock12345",expected_subtotal_cents:4800,status:state.status
        };},
        async run(){assert.match(sql,/UPDATE/);writes++; if(state.status!=="pending")return{meta:{changes:0}};
          assert.equal(args[0],"evt_mock12345"); assert.equal(args[1],5799);
          assert.equal(args[3],"+13125550100");
          assert.equal(args[4],"Buyer");
          assert.equal(JSON.parse(args[5]).postal_code,"60505");
          assert.equal(args[8],null);
          assert.equal(args[9],"manual_review");
          state.status="paid";return{meta:{changes:1}};}
      };}};
    }
  };
}
test("unsigned and incorrectly signed webhook events are denied",async()=>{
  const store=db();
  const env={RN_HOLIDAY_ORDERS_DB:store,RN_HOLIDAY_WEBHOOK_SECRET:secret,RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true"};
  assert.equal((await onRequestPost({env,request:new Request("https://example.com",{method:"POST",body:JSON.stringify(paid)})})).status,400);
  assert.equal((await onRequestPost({env,request:signedRequest(paid,"whsec_other123")})).status,400);
  assert.equal(store.writes,0);
});
test("forged source, wrong order type, or test Stripe event cannot settle",async()=>{
  for(const modify of [
    p=>{p.livemode=false;},
    p=>{p.data.object.metadata.order_type="sticker_order";},
    p=>{p.data.object.client_reference_id="RNH-OTHER";},
    p=>{p.data.object.amount_subtotal=10;},
  ]){
    const event=structuredClone(paid);modify(event);
    const store=db(),env={RN_HOLIDAY_ORDERS_DB:store,RN_HOLIDAY_WEBHOOK_SECRET:secret,RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true"};
    const result=await onRequestPost({env,request:signedRequest(event)});
    assert.equal(result.status,event.data.object.metadata.order_type==="sticker_order"?200:400);
    assert.equal(store.writes,0);
  }
});
test("paid event recorded durably; duplicate webhook does not update again",async()=>{
  const store=db(),env={RN_HOLIDAY_ORDERS_DB:store,RN_HOLIDAY_WEBHOOK_SECRET:secret,RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true"};
  assert.equal((await onRequestPost({env,request:signedRequest(paid)})).status,200);
  assert.equal((await onRequestPost({env,request:signedRequest(paid)})).status,200);
  assert.equal(store.writes,1);
});
test("no paid record for pending payment",async()=>{
  const event=structuredClone(paid);event.data.object.payment_status="unpaid";
  const store=db(),env={RN_HOLIDAY_ORDERS_DB:store,RN_HOLIDAY_WEBHOOK_SECRET:secret,RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true"};
  assert.equal((await onRequestPost({env,request:signedRequest(event)})).status,200);
  assert.equal(store.writes,0);
});

test("disabled webhook is inert during Stripe destination setup", async()=>{
  const env={RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"false"};
  const response=await onRequestPost({env,request:new Request("https://reasonablenoise.com/api/holiday-stripe-webhook",{
    method:"POST",body:"not a Stripe event"
  })});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{received:true,disabled:true});
});
test("signed non-holiday event is acknowledged without querying the holiday ledger", async()=>{
  const event=structuredClone(paid);event.data.object.metadata.order_type="sticker_order";
  const env={RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true",RN_HOLIDAY_WEBHOOK_SECRET:secret,
    RN_HOLIDAY_ORDERS_DB:{prepare(){throw Error("must not access holiday orders for stickers");}}};
  const response=await onRequestPost({env,request:signedRequest(event)});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{received:true,ignored:true});
});

test("shipping address accepts current and legacy Stripe Checkout Session shapes",()=>{
  const session=structuredClone(paid.data.object);
  const legacy=__holidayWebhookTest.fulfillmentDetails(session);
  assert.equal(legacy.fulfillmentStatus,"manual_review");
  assert.equal(JSON.parse(legacy.shippingAddressJson).country,"US");
  session.collected_information={shipping_details:{
    name:"Current API",
    address:{line1:"30 New St",city:"Naperville",state:"IL",postal_code:"60540",country:"US"}
  }};
  const current=__holidayWebhookTest.fulfillmentDetails(session);
  assert.equal(current.shippingName,"Current API");
  assert.equal(JSON.parse(current.shippingAddressJson).postal_code,"60540");
});
