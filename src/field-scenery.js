import {createLandcoverIndex} from './landcover.js';
import {overlayOccupies} from './osm-footprints.js';
import {terrainHeight} from './terrain-grid.js';

export function fieldBales(terrain,overlay,waterAt){
 const fields=overlay?.landcover?.filter(area=>area.kind==='farmland')??[];
 if(!fields.length)return [];
 const half=(terrain.size-1)*terrain.spacing/2,coverAt=createLandcoverIndex(overlay.landcover,terrain);
 const bales=[],radius=.62,length=1.16,clearance=1.3;
 const samples=[[0,0],[clearance,0],[-clearance,0],[0,clearance],[0,-clearance]];
 for(const field of fields){
  if(bales.length>=64)break;
  const xs=field.outer.map(p=>p[0]),zs=field.outer.map(p=>p[1]);
  const minX=Math.max(-half+clearance,Math.min(...xs)),maxX=Math.min(half-clearance,Math.max(...xs));
  const minZ=Math.max(-half+clearance,Math.min(...zs)),maxZ=Math.min(half-clearance,Math.max(...zs));
  if(maxX-minX<8||maxZ-minZ<8)continue;
  let seed=2179,count=0;
  for(const char of field.id)seed=Math.imul(seed^char.charCodeAt(0),16777619);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const yaw=random()*Math.PI;
  for(let i=0;i<16&&count<4&&bales.length<64;i++){
   const x=minX+random()*(maxX-minX),z=minZ+random()*(maxZ-minZ);
   if(Math.hypot(x,z)<10||bales.some(b=>Math.hypot(x-b.position[0],z-b.position[2])<7))continue;
   if(samples.some(([dx,dz])=>coverAt(x+dx,z+dz)?.id!==field.id||waterAt(x+dx,z+dz)))continue;
   if(overlayOccupies(overlay,x,z,clearance))continue;
   const y=terrainHeight(terrain,x,z);
   if(samples.some(([dx,dz])=>Math.abs(terrainHeight(terrain,x+dx,z+dz)-y)>.37))continue;
   bales.push({kind:'hay-bale',position:[x,y+radius-.04,z],size:[length,radius*2,radius*2],color:0xb99546,yaw});
   count++;
  }
 }
 return bales;
}
