import {surfaceTile} from '../src/surface-detail.js';

// Four metres per repeat, shared world coordinates keep adjacent triangles seamless.
export function roadUV(vertices){
 const uv=[];for(let i=0;i<vertices.length;i+=3)uv.push(vertices[i]/4,vertices[i+2]/4);return uv;
}
function hash(x,y){
 let h=Math.imul(x+137,374761393)^Math.imul(y+857,668265263);
 h=Math.imul(h^(h>>>13),1274126177);
 return ((h^(h>>>16))>>>0)/4294967295;
}
function noise(u,v,cells){
 const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y);
 const nx=(ix+1)%cells,ny=(iy+1)%cells;
 const a=hash(ix,iy),b=hash(nx,iy),c=hash(ix,ny),d=hash(nx,ny);
 const smooth=t=>t*t*(3-2*t);
 const s=smooth(x-ix),t=smooth(y-iy);
 return (a+(b-a)*s)*(1-t)+(c+(d-c)*s)*t;
}
export function roadPixels(paved,size=256,base=paved?[103,104,106]:[153,130,96],surface=paved?'asphalt':'dirt'){
 const pixels=new Uint8ClampedArray(size*size*4),edge=size-1;
 // Copy periodic boundary samples so filtering and mipmaps never reveal a tile edge.
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const tx=x%edge,ty=y%edge,u=tx/edge,v=ty/edge;
  const grain=hash(tx,ty)-.5,patch=noise(u,v,4)-.5,aggregate=noise(u,v,32)-.5;
  let value=paved?grain*15+patch*25+aggregate*15:grain*15+patch*27+aggregate*18;
  let green=0,warmth=0;
  switch(surface){
   case 'concrete':{
    const seam=Math.min(u,1-u,Math.abs(v-.5));
    value=grain*12+patch*17+(seam<.006?-33:seam<.012?11:0);
    break;
   }
   case 'gravel':
    value=grain*18+patch*24+aggregate*52+(aggregate>.23?14:0);break;
   case 'compacted':
    value=grain*15+patch*23+aggregate*31;break;
   case 'dirt':
   case 'unpaved':{
    const dust=noise(u,v,9)-.5;
    value+=dust*22;
    warmth=patch*10+dust*8;
    break;
   }
   case 'grass':
    green=(noise(u,v,13)-.5)*27;value+=aggregate*18;break;
   case 'mud':
    value=grain*10+patch*46+aggregate*12;break;
   case 'sand':
    value=grain*13+patch*14+Math.sin((u+2*v+patch*.08)*Math.PI*24)*4;break;
  }
  const i=(y*size+x)*4;
  pixels[i]=base[0]+value+warmth;
  pixels[i+1]=base[1]+value+green;
  pixels[i+2]=base[2]+value-warmth;
  pixels[i+3]=255;
 }
 // Bake scattered pebbles into the tile, with fewer and smaller ones on pavement.
 for(const stone of surfaceTile(paved)){
  if(!stone)continue;
  const cx=stone.u*edge,cy=stone.v*edge;
  const rx=stone.radius*size,ry=rx*.65;
  for(let y=Math.floor(cy-ry);y<=Math.ceil(cy+ry);y++){
   for(let x=Math.floor(cx-rx);x<=Math.ceil(cx+rx);x++){
    const dx=(x-cx)/rx,dy=(y-cy)/ry;
    const coverage=Math.max(0,1-dx*dx-dy*dy);
    const px=(x+edge)%edge,py=(y+edge)%edge;
    const i=(py*size+px)*4;
    const light=coverage*(14-dy*68);
    for(let c=0;c<3;c++)pixels[i+c]+=light;
   }
  }
 }
 for(let p=0;p<edge;p++){
  const row=p*size*4;
  pixels.copyWithin(row+edge*4,row,row+4);
 }
 pixels.copyWithin(edge*size*4,0,size*4);
 return pixels;
}
