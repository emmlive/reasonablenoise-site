import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../migrations/rn-shop-orders.sql',import.meta.url),'utf8');
test('order migration is repeatable and leaves unrelated tables untouched',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE holiday_orders(id INTEGER PRIMARY KEY); INSERT INTO holiday_orders VALUES(1);");
 db.exec(sql);
 const insert=db.prepare("INSERT INTO rn_shop_orders(order_reference,cart_json,subtotal_cents,fulfillment) VALUES(?,?,?,?)");
 const ref='RN-SHOP-TEST-000000001';
 insert.run(ref,'[{"id":"pandauni-classic","qty":1}]',2400,'pickup');
 db.exec(sql);
 const order=db.prepare('SELECT * FROM rn_shop_orders').get();
 assert.equal(order.order_reference,ref);assert.equal(order.status,'draft');assert.equal(order.subtotal_cents,2400);assert.equal(order.currency,'usd');
 assert.equal(db.prepare('SELECT count(*) AS n FROM holiday_orders').get().n,1);
 assert.throws(()=>insert.run(ref,'[]',2400,'pickup'));
 assert.throws(()=>insert.run(ref+'2','invalid',2400,'pickup'));
 assert.throws(()=>insert.run(ref+'3','[]',-1,'pickup'));
 assert.throws(()=>insert.run(ref+'4','[]',2400,'unknown'));
 assert.throws(()=>db.prepare("UPDATE rn_shop_orders SET status='paid'").run());
 }finally{db.close();}
});
