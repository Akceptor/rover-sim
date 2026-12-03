import proj4 from 'proj4';
import {ShapeUtils,Vector2} from 'three';
import {terrainHeight} from './terrain.js';
import {insideRing} from './osm-footprints.js';
import {normalizeRoadTags,roadMaterial} from './road-materials.js';
import {metres,area,stitch} from './osm-rings.js';
import {processBarriers} from './osm-barriers.js';
import {prepareWater} from './water-geometry.js';
import {barrierGeometry} from './barrier-geometry.js';
import {processLandcover} from './osm-landcover.js';
import {processWater} from './osm-water.js';
import {createRoadIndex} from './road-index.js';
import {createWaterIndex} from './water.js';
import {createLandcoverIndex} from './landcover.js';
import {addUtility,buildingDetails,utilityGeometry} from './urban-details.js';
import {processStreetNodes,streetGeometry} from './osm-streets.js';
import {processFurniture} from './osm-furniture.js';
import {buildingTags,shapedRoof} from './osm-buildings.js';
export {overlayOccupies} from './osm-footprints.js';

export const OSM_SCHEMA=1;
export const localProjection=home=>`+proj=aeqd +lat_0=${home.lat} +lon_0=${home.lon} +datum=WGS84 +units=m`;
export function terrainProjection(home){const projection=localProjection(home);return (lat,lon)=>{const [east,north]=proj4('EPSG:4326',projection,[lon,lat]);return [north,east];};}
export function overlayKey(t,version=OSM_SCHEMA,defaultHeight=6){return JSON.stringify({version,defaultHeight,origin:[t.home.lat,t.home.lon],bounds:[-(t.size-1)*t.spacing/2,(t.size-1)*t.spacing/2]});}
export function geographicBounds(t){
 const h=(t.size-1)*t.spacing/2,points=[];
 // Include edge midpoints to cover the projection's curved geographic boundary.
 for(let i=0;i<=16;i++)for(const s of [-1,1]){const v=-h+2*h*i/16;points.push(proj4(localProjection(t.home),'EPSG:4326',[s*h,v]),proj4(localProjection(t.home),'EPSG:4326',[v,s*h]));}
 return [Math.min(...points.map(p=>p[1]))-.000001,Math.min(...points.map(p=>p[0]))-.000001,Math.max(...points.map(p=>p[1]))+.000001,Math.max(...points.map(p=>p[0]))+.000001];
}
export function buildingHeight(tags,defaultHeight=6){return metres(tags.height)??(Number(tags['building:levels'])>0&&Number(tags['building:levels'])<=150?Number(tags['building:levels'])*3:defaultHeight);}
const roadWidths={primary:9,secondary:8,tertiary:7,unclassified:5.5,residential:5.5,living_street:4,service:3.5,track:3,path:1.5,footway:1.5,cycleway:2,pedestrian:4};
const unpaved=new Set(['unpaved','gravel','fine_gravel','compacted','dirt','earth','ground','grass','sand','mud','woodchips']);
export function processOsm(data,t,{defaultHeight=6}={}){
 if(!data||!Array.isArray(data.elements)||data.remark)throw Error(data?.remark||'Invalid Overpass response');
 const project=terrainProjection(t.home),nodes=new Map(),ways=new Map(),consumed=new Set(),h=(t.size-1)*t.spacing/2;
 for(const e of data.elements){if(e.type==='node'&&Number.isFinite(e.lat)&&Number.isFinite(e.lon))nodes.set(e.id,project(e.lat,e.lon));if(e.type==='way')ways.set(e.id,e);}
 const ring=ids=>{const r=ids.map(id=>nodes.get(id));return r.every(Boolean)&&Math.abs(area(r))>.01?r:null;};
 const buildings=[],parts=[],roads=[],plazas=[];
 const building=tags=>tags.building&&tags.building!=='no';
 const buildingPart=tags=>tags['building:part']&&tags['building:part']!=='no';
 const plaza=tags=>!((tags.bridge&&tags.bridge!=='no')||(tags.tunnel&&tags.tunnel!=='no'))&&
  (['pedestrian','footway','path','cycleway'].includes(tags.highway)&&tags.area==='yes'||
   ['pedestrian','footway','path','cycleway'].includes(tags['area:highway'])||
   tags.highway==='pedestrian'&&tags.type==='multipolygon'&&tags.area!=='no');
 const addFeature=(id,outer,holes,tags)=>{
  if(!outer||Math.min(...outer.map(p=>p[0]))>h||Math.max(...outer.map(p=>p[0]))< -h||Math.min(...outer.map(p=>p[1]))>h||Math.max(...outer.map(p=>p[1]))< -h)return;
  if(plaza(tags)){
   const surface={id,outer,holes,paved:true,...normalizeRoadTags(tags)};
   surface.paved=roadMaterial(surface).paved;
   plazas.push(surface);
  }
  if(building(tags)||buildingPart(tags)){
   const height=buildingHeight(tags,defaultHeight);
   (buildingPart(tags)?parts:buildings).push({id,outer,holes,height,...buildingTags(tags,height)});
  }
 };
 for(const rel of data.elements.filter(e=>e.type==='relation'&&e.tags?.type==='multipolygon'&&(building(e.tags)||buildingPart(e.tags)||plaza(e.tags)))){
  const members=rel.members??[],parts=role=>members.filter(m=>m.type==='way'&&(m.role||'outer')===role).map(m=>ways.get(m.ref)?.nodes).filter(Boolean);
  const outers=stitch(parts('outer')).map(ring).filter(Boolean),inners=stitch(parts('inner')).map(ring).filter(Boolean);
  if(outers.length){for(const m of members)consumed.add(m.ref);for(const [i,outer]of outers.entries())addFeature(`relation/${rel.id}${i?`/${i}`:''}`,outer,inners.filter(r=>insideRing(outer,...r[0])),rel.tags);}
 }
 for(const w of ways.values()){
  const tags=w.tags??{};
  if((building(tags)||buildingPart(tags)||plaza(tags))&&(!consumed.has(w.id)||buildingPart(tags))&&w.nodes?.length>=4&&w.nodes[0]===w.nodes.at(-1))addFeature(`way/${w.id}`,ring(w.nodes.slice(0,-1)),[],tags);
  if(!Object.hasOwn(roadWidths,tags.highway)||tags.area==='yes'||plaza(tags)||(tags.bridge&&tags.bridge!=='no')||(tags.tunnel&&tags.tunnel!=='no'))continue;
  // Split on missing nodes rather than drawing across incomplete data.
  const materialTags=normalizeRoadTags(tags);
  let points=[];const flush=()=>{if(points.length>=2){const road={id:`way/${w.id}/${roads.length}`,highway:tags.highway,points,width:metres(tags.width)??roadWidths[tags.highway],paved:materialTags.surface?!unpaved.has(materialTags.surface):!['track','path','footway'].includes(tags.highway),...materialTags};if(materialTags.surface||materialTags.tracktype)road.paved=roadMaterial(road).paved;roads.push(road);}points=[];};
  for(const id of w.nodes??[]){const p=nodes.get(id);if(!p){flush();continue;}if(!points.length||Math.hypot(p[0]-points.at(-1)[0],p[1]-points.at(-1)[1])>.001)points.push(p);}flush();
 }
 const outlineAt=createLandcoverIndex(buildings,t),replaced=new Set();
 for(const part of parts){
  const center=part.outer.reduce(([x,z],p)=>[x+p[0]/part.outer.length,z+p[1]/part.outer.length],[0,0]);
  const parent=outlineAt(...center);
  if(!parent)continue;
  replaced.add(parent.id);
  part.anchor=parent.outer[0];
  part.wallColour??=parent.wallColour;
  part.roofColour??=parent.roofColour;
 }
 return {version:OSM_SCHEMA,key:overlayKey(t,OSM_SCHEMA,defaultHeight),buildings:[...buildings.filter(b=>!replaced.has(b.id)),...parts],roads,plazas,streets:processStreetNodes(data.elements,nodes,h),furniture:processFurniture(data.elements,nodes,h),water:processWater(data,t,nodes,ways,ring),...processLandcover(data,t,nodes,ways,ring),barriers:processBarriers(data,t,nodes,ways)};
}
function sample(t,x,z){const h=(t.size-1)*t.spacing/2;return terrainHeight(t,Math.max(-h,Math.min(h,x)),Math.max(-h,Math.min(h,z)));}
function buildingGeometry(b,t){
 const rings=[b.outer,...b.holes],points=rings.flat(),triangles=ShapeUtils.triangulateShape(b.outer.map(p=>new Vector2(...p)),b.holes.map(r=>r.map(p=>new Vector2(...p))));
 let low=Infinity,high=-Infinity;
 const consider=(x,z)=>{const y=sample(t,x,z);low=Math.min(low,y);high=Math.max(high,y);};
 for(const r of rings)for(let i=0;i<r.length;i++){const a=r[i],c=r[(i+1)%r.length],steps=Math.ceil(Math.hypot(c[0]-a[0],c[1]-a[1])/Math.min(t.spacing/2,2));for(let j=0;j<=steps;j++)consider(a[0]+(c[0]-a[0])*j/steps,a[1]+(c[1]-a[1])*j/steps);}
 // Interior grid extrema determine a level roof and foundations on steep terrain.
 const h=(t.size-1)*t.spacing/2;
 const minX=Math.max(0,Math.floor((Math.min(...b.outer.map(p=>p[0]))+h)/t.spacing)),maxX=Math.min(t.size-1,Math.ceil((Math.max(...b.outer.map(p=>p[0]))+h)/t.spacing));
 const minZ=Math.max(0,Math.floor((Math.min(...b.outer.map(p=>p[1]))+h)/t.spacing)),maxZ=Math.min(t.size-1,Math.ceil((Math.max(...b.outer.map(p=>p[1]))+h)/t.spacing));
 for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++){const x=i*t.spacing-h,z=j*t.spacing-h;consider(x,z);}
 const datum=b.anchor?sample(t,...b.anchor):high;
 const bottom=b.minHeight?datum+b.minHeight:Math.min(low,datum)-.3;
 const rise=b.roofHeight??Math.min(3,(b.height-(b.minHeight??0))/4);
 const panels=b.roofShape?shapedRoof(b,datum+b.height-rise,rise):null;
 const top=datum+b.height-(panels?rise:0),vertices=[],indices=[],prisms=[];
 for(const [x,z]of points)vertices.push(x,bottom,z);for(const [x,z]of points)vertices.push(x,top,z);
 const n=points.length;
 for(const tri of triangles){const [a,c,d]=tri;indices.push(a+n,d+n,c+n);prisms.push([...tri.flatMap(i=>[points[i][0],bottom,points[i][1]]),...tri.flatMap(i=>[points[i][0],top,points[i][1]])]);}
 let offset=0;for(const r of rings){for(let i=0;i<r.length;i++){const a=offset+i,c=offset+(i+1)%r.length;indices.push(a,c,a+n,c,c+n,a+n);}offset+=r.length;}
 const roof=[];
 for(const panel of panels??[]){
  const projected=area(panel.map(([x,,z])=>[x,z]));
  const ordered=projected>0?[...panel].reverse():panel;
  roof.push(...ordered.flat());
  if(Math.abs(projected)>1e-6)prisms.push([...ordered.flatMap(([x,,z])=>[x,top-.02,z]),...ordered.flat()]);
 }
 return {id:b.id,vertices,indices,prisms,bottom,top,height:b.height-(b.minHeight??0)-(panels?rise:0),roof,wallColour:b.wallColour,roofColour:b.roofColour,minHeight:b.minHeight};
}
// Convex polygon clipping against a CCW terrain triangle in local north/east space.
function clip(poly,triangle){let out=poly;for(let i=0;i<3&&out.length;i++){const a=triangle[i],b=triangle[(i+1)%3],side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);const input=out;out=[];let prev=input.at(-1),sp=side(prev);for(const p of input){const s=side(p);if((s>=0)!==(sp>=0)){const f=sp/(sp-s);out.push([prev[0]+f*(p[0]-prev[0]),prev[1]+f*(p[1]-prev[1])]);}if(s>=0)out.push(p);prev=p;sp=s;}}return out;}
function drape(poly,t,vertices,height=.035){
 const h=(t.size-1)*t.spacing/2,s=t.spacing;
 const imin=Math.max(0,Math.floor((Math.min(...poly.map(p=>p[0]))+h)/s)),imax=Math.min(t.size-2,Math.floor((Math.max(...poly.map(p=>p[0]))+h)/s));
 const jmin=Math.max(0,Math.floor((Math.min(...poly.map(p=>p[1]))+h)/s)),jmax=Math.min(t.size-2,Math.floor((Math.max(...poly.map(p=>p[1]))+h)/s));
 for(let i=imin;i<=imax;i++)for(let j=jmin;j<=jmax;j++){
  const x=i*s-h,z=j*s-h,a=[x,z],b=[x+s,z],c=[x,z+s],d=[x+s,z+s];
  for(const tri of [[a,b,c],[b,d,c]]){const p=clip(poly,tri);for(let k=1;k<p.length-1;k++)for(const v of [p[0],p[k+1],p[k]])vertices.push(v[0],sample(t,...v)+(typeof height==='function'?height(v):height),v[1]);}
 }
}
function roadGeometry(r,t,blocked){
 const vertices=[],shoulders=[],grass=[],utilities=utilityGeometry(),radius=r.width/2,material=roadMaterial(r);
 const half=(t.size-1)*t.spacing/2;
 let distance=0,nextUtility=6,utilityIndex=0;
 for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(!length)continue;
  const point=(u,offset)=>[a[0]+dx*u-dz/length*offset,a[1]+dz*u+dx/length*offset];
  drape([point(0,radius),point(1,radius),point(1,-radius),point(0,-radius)],t,vertices);
  if(material.paved&&radius>=.5){
   while(nextUtility<distance+length){
    const along=nextUtility-distance,grate=utilityIndex%2===1;
    const p=point(along/length,grate?(radius-.24)*(utilityIndex%4===1?1:-1):0);
    if(along>=.4&&along<=length-.4&&Math.abs(p[0])<half&&Math.abs(p[1])<half&&!blocked(p)){
     addUtility((poly,out,height)=>drape(poly,t,out,height),utilities,p,[dx/length,dz/length],.039,grate);
    }
    nextUtility+=14;utilityIndex++;
   }
  }
  distance+=length;
  if(material.paved||material.id==='grass')continue;
  const steps=Math.ceil(length/2.5);
  for(const side of [-1,1]){
   const inner=(radius-.04)*side;
   const edge=u=>{
    const [x,z]=point(u,radius*side);
    const width=.16+.08*Math.sin(x*1.7+z*.8)+.06*Math.sin(z*2.9-x*.5);
    return point(u,(radius+width)*side);
   };
   for(let j=0;j<steps;j++){
    const from=j/steps,to=(j+1)/steps;
    drape([point(from,inner),point(to,inner),edge(to),edge(from)],t,shoulders);
    const [x,z]=edge((from+to)/2);
    if(Math.abs(x)<half&&Math.abs(z)<half)grass.push(x,sample(t,x,z)+.035,z);
   }
  }
 }
 // Round caps and joins overlap strips; depthWrite=false avoids coplanar road/road fighting.
 for(const p of r.points)drape(Array.from({length:16},(_,i)=>[p[0]+radius*Math.cos(i*Math.PI/8),p[1]+radius*Math.sin(i*Math.PI/8)]),t,vertices);
 return {id:r.id,paved:r.paved,material:material.id,vertices,utilities,...(shoulders.length?{shoulders,grass}:{})};
}
function plazaGeometry(plaza,t){
 const {outer,holes}=plaza,points=[outer,...holes].flat(),vertices=[];
 const triangles=ShapeUtils.triangulateShape(outer.map(p=>new Vector2(...p)),holes.map(r=>r.map(p=>new Vector2(...p))));
 for(const triangle of triangles)drape(triangle.map(i=>points[i]),t,vertices,.032);
 return {id:plaza.id,area:true,paved:plaza.paved,material:roadMaterial(plaza).id,vertices};
}
function mappedGrass(o,t,water){
 if(!o.landcover?.some(a=>a.kind==='grass'))return [];
 const surfaceAt=createRoadIndex(o,t),waterAt=createWaterIndex(water,t),points=[];
 const half=(t.size-1)*t.spacing/2,step=Math.max(1.25,half/256);
 let seed=3819;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let row=-half;row+step<=half;row+=step)for(let col=-half;col+step<=half;col+=step){
  const x=Math.round((row+(.1+.8*random())*step)*100)/100;
  const z=Math.round((col+(.1+.8*random())*step)*100)/100;
  const surface=surfaceAt(x,z);
  if(surface.id==='grass'&&!surface.road&&!waterAt(x,z))points.push(x,z);
 }
 return points;
}
export function overlayGeometry(o,t){
 const water=prepareWater(o,t);
 const buildingAt=createLandcoverIndex(o.buildings,t),roadAt=createRoadIndex(o,t),waterAt=createWaterIndex(water,t);
 const half=(t.size-1)*t.spacing/2;
 const inBounds=([x,z])=>Math.abs(x)<=half&&Math.abs(z)<=half;
 const blocked=(x,z)=>buildingAt(x,z)||waterAt(x,z);
 const kerbs=new Map(),cell=2;
 for(const p of o.streets?.loweredKerbs??[]){
  const key=p.map(v=>Math.floor(v/cell)).join(',');
  if(!kerbs.has(key))kerbs.set(key,[]);
  kerbs.get(key).push(p);
 }
 const kerbHeightAt=([x,z])=>{
  let distance=cell;
  const i=Math.floor(x/cell),j=Math.floor(z/cell);
  for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
   for(const [a,b] of kerbs.get(`${i+di},${j+dj}`)??[])distance=Math.min(distance,Math.hypot(x-a,z-b));
  }
  return .07*Math.max(0,Math.min(1,distance-.95));
 };
 const buildings=o.buildings.map(b=>{
  const mesh=buildingGeometry(b,t);
  const occupied=([x,z])=>blocked(x,z)||roadAt(x,z).road;
  return b.minHeight?mesh:{...mesh,...buildingDetails({...b,height:mesh.height},mesh.top,(poly,out,height)=>drape(poly,t,out,height),occupied,inBounds,kerbs.size?kerbHeightAt:undefined)};
 });
 return {buildings,roads:[...(o.plazas??[]).map(p=>plazaGeometry(p,t)),...o.roads.map(r=>roadGeometry(r,t,([x,z])=>blocked(x,z)))],streets:streetGeometry(o,t,(poly,out,height)=>drape(poly,t,out,height),blocked),landcover:o.landcover??[],grass:mappedGrass(o,t,water),trees:o.trees??[],barriers:barrierGeometry(o.barriers,t),water};
}
