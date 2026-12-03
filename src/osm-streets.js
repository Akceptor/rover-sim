import {roadMaterial} from './road-materials.js';
import {terrainHeight} from './terrain.js';

const crossingCarriageways=new Set(['primary','secondary','tertiary','unclassified','residential','living_street','service']);
const zebraMarkings=new Set(['zebra','zebra:double','zebra:paired']);
const maxStreetNodes=20000;

function isMarkedCrossing(tags){
 if(tags.highway!=='crossing'||['no','unmarked'].includes(tags.crossing))return false;
 const markings=tags['crossing:markings'];
 if(markings&&markings!=='yes')return zebraMarkings.has(markings);
 return markings==='yes'||tags.crossing_ref==='zebra'||['zebra','marked','uncontrolled'].includes(tags.crossing);
}

export function processStreetNodes(elements,nodes,half){
 const crossings=[],lamps=[],loweredKerbs=[];
 for(const {type,id,tags} of elements){
  if(type!=='node'||!tags)continue;
  const point=nodes.get(id);
  if(!point||point.some(value=>Math.abs(value)>half))continue;
  if(isMarkedCrossing(tags)&&crossings.length<maxStreetNodes)crossings.push(point);
  if(tags.highway==='street_lamp'&&lamps.length<maxStreetNodes)lamps.push(point);
  if(['lowered','flush'].includes(tags.kerb)&&loweredKerbs.length<maxStreetNodes)loweredKerbs.push(point);
 }
 return {crossings,lamps,...(loweredKerbs.length?{loweredKerbs}:{})};
}

export function validStreetNodes(streets,point){
 return streets===undefined||!!streets&&[streets.crossings,streets.lamps,streets.loweredKerbs??[]].every(nodes=>
  Array.isArray(nodes)&&nodes.length<=maxStreetNodes&&nodes.every(point));
}

export function streetGeometry(overlay,terrain,drape,blocked){
 const crossings=[],lamps=[],seenLamps=new Set();
 const half=(terrain.size-1)*terrain.spacing/2;
 for(const [x,z] of overlay.streets?.lamps??[]){
  const key=`${x},${z}`;
  if(Math.abs(x)>half||Math.abs(z)>half||seenLamps.has(key)||blocked(x,z))continue;
  seenLamps.add(key);
  lamps.push([x,terrainHeight(terrain,x,z),z]);
 }
 const candidates=new Map((overlay.streets?.crossings??[]).map(point=>[point.join(','),null]));
 if(!candidates.size)return {crossings,lamps};
 for(const road of overlay.roads){
  if(!crossingCarriageways.has(road.highway)||road.width<2||!roadMaterial(road).paved)continue;
  for(const [i,p] of road.points.entries()){
   const key=p.join(',');
   if(!candidates.has(key)||blocked(...p))continue;
   const current=candidates.get(key);
   if(current&&(current.width>road.width||current.width===road.width&&current.id<=road.id))continue;
   const before=road.points[i-1]??p,after=road.points[i+1]??p;
   const dx=after[0]-before[0],dz=after[1]-before[1],length=Math.hypot(dx,dz);
   if(length>.01)candidates.set(key,{p,width:road.width,tangent:[dx/length,dz/length],id:road.id});
  }
 }
 for(const candidate of candidates.values()){
  if(!candidate)continue;
  const {p:[x,z],width,tangent:[dx,dz]}=candidate;
  const extent=Math.min(width-.4,16),count=Math.max(2,Math.round(extent/.65)),pitch=extent/count;
  const point=(along,across)=>[x+dx*along-dz*across,z+dz*along+dx*across];
  const vertices=[];
  for(let i=0;i<count;i++){
   const start=-extent/2+pitch*(i+.22),end=start+pitch*.56;
   drape([point(-1.05,start),point(1.05,start),point(1.05,end),point(-1.05,end)],vertices,.044);
  }
  if(vertices.length)crossings.push(vertices);
 }
 return {crossings,lamps};
}
