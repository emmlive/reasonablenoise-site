// The selected garment color is authoritative; a reference image is not inventory.
export function variantPreview(id,color,base,variants){
 const path="/print-designs/"+id+"/mockup-"+color.toLowerCase().replaceAll(" ","-")+".webp";
 const exact=variants.has(path),shownColor=exact?color:base||"reference";
 return {path:exact?path:"/print-designs/"+id+"/product-mockup.webp",shownColor,note:exact||base===color?"Selected: "+color:"Selected: "+color+". Showing "+shownColor+" mockup; matching image not available yet."};
}
export function replaceBagLine(bag,index,next){
 if(!Number.isInteger(index)||index<0||index>=bag.length||bag[index].id!==next.id||!Number.isSafeInteger(next.qty)||next.qty<1||next.qty>12)throw Error("Invalid bag selection.");
 const remaining=bag.filter((_,i)=>i!==index).map(x=>({...x}));
 if(remaining.reduce((n,x)=>n+x.qty,next.qty)>12)throw Error("Choose up to 12 shirts per bag.");
 const match=remaining.find(x=>x.id===next.id&&x.size===next.size&&x.color===next.color);
 if(match)match.qty+=next.qty;else remaining.splice(Math.min(index,remaining.length),0,{...next});
 return remaining;
}
