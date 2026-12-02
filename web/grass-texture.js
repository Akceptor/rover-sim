import {surfaceTile} from '../src/surface-detail.js';

// Bake the shapes into the existing color map so they cost one texture sample.
export function paintGrass(ctx,size,neutral=false){
 let seed=1827;
 const random=()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
 };
 const palette=neutral
  ? ['#e7e4d8','#a7a48f','#c4c0ac','#f7f5e9','#fffcf0']
  : ['#687847','#435638','#59663c','#849255','#a29865'];
 const scale=size/256;
 ctx.save();
 ctx.scale(scale,scale);
 ctx.fillStyle=palette[0];
 ctx.fillRect(0,0,256,256);

 // Soft patches stay visible in mipmaps after the individual blades fade out.
 for(let patch=0;patch<18;patch++){
  const x=random()*256,y=random()*256,radius=18+random()*30;
  const tint=patch%2===0?palette[1]:palette[4];
  const wrapX=x<radius?256:x>256-radius?-256:0;
  const wrapY=y<radius?256:y>256-radius?-256:0;
  for(const ox of wrapX?[0,wrapX]:[0]){
   for(const oy of wrapY?[0,wrapY]:[0]){
    const px=x+ox,py=y+oy;
    const gradient=ctx.createRadialGradient(px,py,0,px,py,radius);
    gradient.addColorStop(0,tint+'38');
    gradient.addColorStop(1,tint+'00');
    ctx.fillStyle=gradient;
    ctx.fillRect(px-radius,py-radius,radius*2,radius*2);
   }
  }
 }

 // Use one path per shade. Copies across the edges keep every tuft seamless.
 for(let shade=1;shade<palette.length;shade++){
  ctx.fillStyle=palette[shade];
  ctx.globalAlpha=shade===1?.36:.52;
  ctx.beginPath();
  for(let tuft=0;tuft<650;tuft++){
   const x=random()*256,y=random()*256;
   const angle=random()*Math.PI*2;
   for(let blade=0;blade<5;blade++){
    const direction=angle+(random()-.5)*2;
    const dx=Math.cos(direction),dy=Math.sin(direction);
    const length=2+random()*5,width=.25+random()*.55;
    const bx=(x+(random()-.5)*7+256)%256;
    const by=(y+(random()-.5)*7+256)%256;
    const wrapX=bx<8?256:bx>248?-256:0;
    const wrapY=by<8?256:by>248?-256:0;
    for(const ox of wrapX?[0,wrapX]:[0]){
     for(const oy of wrapY?[0,wrapY]:[0]){
      const px=bx+ox,py=by+oy;
      ctx.moveTo(px-dy*width,py+dx*width);
      ctx.lineTo(px+dy*width,py-dx*width);
      ctx.quadraticCurveTo(px+dx*length*.6,py+dy*length*.6,px+dx*length-dy,py+dy*length+dx);
      ctx.closePath();
     }
    }
   }
  }
  ctx.fill();
 }
 for(const {u,v,radius:tileRadius} of surfaceTile(false)){
  const x=u*256,y=v*256,radius=tileRadius*256;
  ctx.globalAlpha=.22;
  ctx.fillStyle=palette[2];
  ctx.beginPath();
  ctx.arc(x,y,.033*256,0,Math.PI*2);
  ctx.fill();
  ctx.globalAlpha=.6;
  ctx.fillStyle=neutral?'#a29e8e':'#575442';
  ctx.beginPath();
  ctx.ellipse(x+.3,y+.5,radius,radius*.7,0,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle=neutral?'#fffbef':'#b0a386';
  ctx.beginPath();
  ctx.ellipse(x,y-.2,radius*.85,radius*.55,0,0,Math.PI*2);
  ctx.fill();
 }
 ctx.restore();
}
