// The selected garment color is authoritative; a reference image is not inventory.
export const BLANK_SHIRT_PATH="/print-designs/shared/blank-shirt.webp";
const GARMENT_FILTERS=Object.freeze({"White":"none","Cream":"sepia(.28) saturate(.68) brightness(.97)","Heather gray":"grayscale(1) brightness(.72) contrast(.87)","Black":"grayscale(1) brightness(.16) contrast(.84)"});
export function variantPreview(id,color,base,variants,artFiles=new Set()){
 const artPath="/print-designs/"+id+"/premium-art-preview.webp";
 const path="/print-designs/"+id+"/mockup-"+color.toLowerCase().replaceAll(" ","-")+".webp";
 const exact=variants.has(path),shownColor=exact?color:base||"reference";
 const fallback={path:exact?path:"/print-designs/"+id+"/product-mockup.webp",shownColor,note:exact||base===color?"Selected: "+color:"Selected: "+color+". Showing "+shownColor+" mockup; matching image not available yet."};
 if(artFiles.has(artPath)&&Object.hasOwn(GARMENT_FILTERS,color)){
  return {path:BLANK_SHIRT_PATH,artPath,garmentFilter:GARMENT_FILTERS[color],shownColor:color,fallback,note:"Selected: "+color+". Illustrative color preview; final print dimensions confirmed before printing."};
 }
 return fallback;
}
// Measure visible ink rather than the transparent canvas. Ignore faint alpha noise.
export function artworkAlphaBounds(rgba,width,height){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||rgba.length!==width*height*4)return null;
 let left=width,top=height,right=0,bottom=0,transparent=false;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(rgba[(y*width+x)*4+3]<16){transparent=true;continue;}
  left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
 }
 return transparent&&right>left&&bottom>top?{left,top,right,bottom}:null;
}
// All three preview surfaces are square. Anchor visible artwork at the same
// chest line and horizontal center, keeping its aspect ratio on every color.
export function artworkPlacement(width,height,bounds){
 if(!bounds||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
 const {left,top,right,bottom}=bounds;
 if(![left,top,right,bottom].every(Number.isFinite)||left<0||top<0||right>width||bottom>height||right<=left||bottom<=top)return null;
 const scale=Math.min(.42/(right-left),.44/(bottom-top));
 return {left:100*(.5-(left+right)*scale/2),top:100*(.24-top*scale),width:100*width*scale};
}
export function replaceBagLine(bag,index,next){
 if(!Number.isInteger(index)||index<0||index>=bag.length||bag[index].id!==next.id||!Number.isSafeInteger(next.qty)||next.qty<1||next.qty>12)throw Error("Invalid bag selection.");
 const remaining=bag.filter((_,i)=>i!==index).map(x=>({...x}));
 if(remaining.reduce((n,x)=>n+x.qty,next.qty)>12)throw Error("Choose up to 12 shirts per bag.");
 const match=remaining.find(x=>x.id===next.id&&x.size===next.size&&x.color===next.color);
 if(match)match.qty+=next.qty;else remaining.splice(Math.min(index,remaining.length),0,{...next});
 return remaining;
}


