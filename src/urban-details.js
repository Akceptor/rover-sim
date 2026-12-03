import {area} from './osm-rings.js';

const sidewalkWidth=1.5;
const curbWidth=.28;
const curbHeight=.07;
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const shift=(p,n,d)=>[p[0]+n[0]*d,p[1]+n[1]*d];

export function utilityGeometry(){return {iron:[],inset:[]};}

export function addUtility(drape,details,point,tangent,height,grate){
 const across=[-tangent[1],tangent[0]];
 const local=(u,v)=>shift(shift(point,tangent,u),across,v);
 const rectangle=(u,v,w,d)=>[local(u,v),local(u+w,v),local(u+w,v+d),local(u,v+d)];
 const disk=r=>Array.from({length:16},(_,i)=>local(r*Math.cos(i*Math.PI/8),r*Math.sin(i*Math.PI/8)));
 const stamp=(poly,key,raise=0)=>drape(poly,details[key],height+raise);
 if(grate){
  stamp(rectangle(-.28,-.19,.56,.38),'iron');
  stamp(rectangle(-.25,-.16,.5,.32),'inset',.001);
  for(let i=0;i<8;i++)stamp(rectangle(-.24+i*.064,-.16,.025,.32),'iron',.002);
 }else{
  stamp(disk(.34),'iron');
  stamp(disk(.30),'inset',.001);
  stamp(disk(.27),'iron',.002);
  for(let i=-2;i<=2;i++)stamp(rectangle(-.17,i*.075,.34,.018),'inset',.003);
 }
}

// Each clipped triangle stays on the terrain plane plus an interpolated rise.
function strip(drape,vertices,a,b,c,d,ha,hb,hc,hd){
 for(const [p,q,r,hp,hq,hr] of [[a,b,c,ha,hb,hc],[a,c,d,ha,hc,hd]]){
  const ux=q[0]-p[0],uz=q[1]-p[1],vx=r[0]-p[0],vz=r[1]-p[1],det=ux*vz-uz*vx;
  if(Math.abs(det)<1e-8)continue;
  drape([p,q,r],vertices,([x,z])=>{
   const dx=x-p[0],dz=z-p[1];
   return hp+((dx*vz-dz*vx)*(hq-hp)+(ux*dz-uz*dx)*(hr-hp))/det;
  });
 }
}

export function buildingDetails(building,top,drape,blocked,inBounds,kerbHeightAt=()=>curbHeight){
 const ring=building.outer.filter((p,i,r)=>Math.hypot(p[0]-r.at(i-1)[0],p[1]-r.at(i-1)[1])>.001);
 if(ring.length<3)return {};
 if(area(ring)<0)ring.reverse();
 const edges=ring.map((a,i)=>{
  const b=ring[(i+1)%ring.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const tangent=[(b[0]-a[0])/length,(b[1]-a[1])/length];
  return {a,b,length,tangent,normal:[tangent[1],-tangent[0]]};
 });
 const miters=edges.map(({normal},i)=>{
  const previous=edges.at(i-1).normal;
  const scale=1/Math.max(.5,1+previous[0]*normal[0]+previous[1]*normal[1]);
  return [(previous[0]+normal[0])*scale,(previous[1]+normal[1])*scale];
 });
 const sidewalk=[],curb=[],utilities=utilityGeometry(),balconies=[],panels=[];
 for(const [i,{a,b,length,tangent,normal}] of edges.entries()){
  const from=miters[i],to=miters[(i+1)%ring.length];
  const at=(u,width)=>mix(shift(a,from,width),shift(b,to,width),u);
  const steps=Math.ceil(length/2);
  for(let j=0;j<steps;j++){
   const u=j/steps,v=(j+1)/steps,m=(u+v)/2;
   const enabled=[u,m,v].every(t=>!blocked(at(t,.18))&&!blocked(at(t,sidewalkWidth+curbWidth)));
   panels.push({at,u,v,m,enabled,tangent,length:length/steps});
  }
  if(building.height<9||length<5)continue;
  const bays=Math.floor(length/4);
  const floors=Math.floor(building.height/3);
  for(let bay=0;bay<bays;bay++){
   const p=mix(a,b,(bay+.5)/bays);
   if(!inBounds(p))continue;
   for(let floor=1;floor<floors;floor++){
    const [x,z]=shift(p,normal,.49);
    balconies.push([x,top-building.height+floor*3,z,Math.atan2(-tangent[1],tangent[0])]);
   }
  }
 }
 for(const [i,{at,u,v,m,enabled,tangent,length}] of panels.entries()){
  if(!enabled)continue;
  const low=panels.at(i-1).enabled?kerbHeightAt(at(u,sidewalkWidth)):0;
  const high=panels[(i+1)%panels.length].enabled?kerbHeightAt(at(v,sidewalkWidth)):0;
  strip(drape,sidewalk,at(u,0),at(v,0),at(v,sidewalkWidth),at(u,sidewalkWidth),low,high,high,low);
  strip(drape,curb,at(u,sidewalkWidth),at(v,sidewalkWidth),at(v,sidewalkWidth+curbWidth),at(u,sidewalkWidth+curbWidth),low,high,0,0);
  if(low&&high&&length>=1&&i%7===2){
   addUtility(drape,utilities,at(m,.8),tangent,curbHeight+.004,i%2===0);
  }
 }
 return {sidewalk,curb,utilities,balconies};
}
