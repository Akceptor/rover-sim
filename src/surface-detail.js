// Repeat the same tile in the renderer and at wheel and track contacts.
const cells=8;
function random(value){
 let h=Math.imul(value+193,0x45d9f3b);
 h=Math.imul(h^(h>>>16),0x45d9f3b);
 return ((h^(h>>>16))>>>0)/4294967296;
}

function makeTile(paved){
 return Array.from({length:cells*cells},(_,i)=>{
  const seed=i*7+(paved?512:0);
  if(paved&&random(seed)>.3)return null;
  const x=i%cells,y=Math.floor(i/cells);
  return {
   u:(x+.32+random(seed+1)*.36)/cells,
   v:(y+.32+random(seed+2)*.36)/cells,
   radius:(1.1+random(seed+3)*(paved?1:2.2))/256,
  };
 });
}
const loose=makeTile(false),paved=makeTile(true);
export const surfaceTile=pavement=>pavement?paved:loose;

export function surfaceDetailAt(u,v,pavement,grass){
 u-=Math.floor(u);v-=Math.floor(v);
 const stone=surfaceTile(pavement)[Math.floor(v*cells)*cells+Math.floor(u*cells)];
 if(!stone)return 0;
 // Widen the sampled footprint to account for tyre width and discrete steps.
 const dx=u-stone.u,dy=v-stone.v;
 const radius=grass?.033:stone.radius+.018;
 return Math.max(0,1-(dx*dx+dy*dy)/(radius*radius));
}
