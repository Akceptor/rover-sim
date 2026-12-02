import * as T from '/three.js';
import {addWaterOverlay} from '/water-view.js';
import {addBarrierOverlay} from '/barrier-view.js';
import {buildingSurfaces,buildingStyle} from '/building-surfaces.js';
import {buildingTexture} from '/building-textures.js';
import {roadTexture} from '/road-textures.js';
import {roadUV} from '/road-surface.js';
import {terrainHeight} from '/terrain.js';
import {roadMaterials} from '/road-materials.js';
const CELL=500;
const DETAIL_CELL=10;
const DETAIL_DISTANCE=20;
export function updateRoadsideDetail(world,camera){
 for(const mesh of world?.userData.roadsideDetail??[]){
  mesh.visible=!world.userData.snowCovered&&mesh.geometry.boundingBox.distanceToPoint(camera.position)<DETAIL_DISTANCE;
 }
}
export function addOsmOverlay(world,overlay,terrain,profile=null){
 if(!overlay)return;
 addBarrierOverlay(world,overlay.barriers,profile);
 addWaterOverlay(world,overlay.water,profile);
 const lambert=profile?.materialMode==='lambert',Material=lambert?T.MeshLambertMaterial:T.MeshStandardMaterial,useBump=profile?.useBumpMap??true;
 const batches=new Map();
 function batch(key,x,z,make,cell=CELL){const k=`${key}|${Math.floor(x/cell)},${Math.floor(z/cell)}`;let b=batches.get(k);if(!b){b={key,make,positions:[],uv:[]};batches.set(k,b);}return b;}
 function push(target,source){for(let i=0;i<source.length;i++)target.push(source[i]);}
 const materials=new Map();
 function material(key,make){let m=materials.get(key);if(!m){m=make();materials.set(key,m);}return m;}
 function urbanSurface(key,vertices,color,map){
  if(!vertices?.length)return;
  const target=batch(key,vertices[0],vertices[2],()=>material(key,()=>{
   const m=new Material({color,map,side:T.DoubleSide,...(lambert?{}:{roughness:.92})});
   if(map){m.userData.roadPaved=true;m.userData.roadSurface='asphalt';}
   return m;
  }));
  push(target.positions,vertices);
  if(map)push(target.uv,roadUV(vertices));
 }
 function utilities(details){
  urbanSurface('u:iron',details?.iron,0x535250);
  urbanSurface('u:inset',details?.inset,0x252728);
 }
 const balconyBox=new T.BoxGeometry(1,1,1);
 const boxPositions=balconyBox.getAttribute('position'),boxIndex=balconyBox.index;
 function balconyPart(balcony,key,color,sx,sy,sz,dx,dy,dz){
  const [x,y,z,angle]=balcony,c=Math.cos(angle),s=Math.sin(angle);
  const target=batch(key,x,z,()=>material(key,()=>new Material({color})));
  for(let i=0;i<boxIndex.count;i++){
   const j=boxIndex.getX(i),u=boxPositions.getX(j)*sx+dx,v=boxPositions.getZ(j)*sz+dz;
   target.positions.push(x+u*c+v*s,y+boxPositions.getY(j)*sy+dy,z-u*s+v*c);
  }
 }
 const makeGrass=()=>material('g:grass',()=>new T.MeshLambertMaterial({color:0x667742,side:T.DoubleSide}));
 function addTuft(x,y,z){
  const tuft=batch('g:grass',x,z,makeGrass,DETAIL_CELL);
  const rotation=x*7.31+z*13.97,blades=lambert?2:5;
  for(let j=0;j<blades;j++){
   const angle=rotation+j*2.4,dx=Math.cos(angle),dz=Math.sin(angle);
   const cx=x+.027*dx,cz=z+.027*dz,height=.075+.04*Math.sin(angle*3.1);
   tuft.positions.push(cx-.009*dz,y,cz+.009*dx,cx+.009*dz,y,cz-.009*dx,cx+.034*dx,y+height,cz+.034*dz);
  }
 }
 const grass=overlay.grass??[];
 for(let i=0;i<grass.length;i+=lambert?4:2){
  const x=grass[i],z=grass[i+1];
  addTuft(x,terrainHeight(terrain,x,z),z);
 }
 for(const b of overlay.buildings){
  if(b.sidewalk?.length)urbanSurface('p:asphalt',b.sidewalk,0xb7b7b7,roadTexture(true,'asphalt'));
  urbanSurface('p:curb',b.curb,0xaaa79c);
  utilities(b.utilities);
  for(const balcony of b.balconies??[]){
   balconyPart(balcony,'a:slab',0xa8a398,2.25,.16,1.08,0,-.08,0);
   balconyPart(balcony,'a:rail',0x535657,2.25,.055,.055,0,.92,-.51);
   for(const side of [-1,1]){
    balconyPart(balcony,'a:rail',0x535657,.055,.055,1.05,side*1.1,.92,0);
   }
   for(let i=-3;i<=3;i++)balconyPart(balcony,'a:rail',0x535657,.04,.92,.04,i*.365,.46,-.51);
  }
  const surfaces=buildingSurfaces(b),style=buildingStyle(b.id),p0=surfaces.walls.positions;
  for(const [kind,part]of [['windows',surfaces.walls],['roof',surfaces.roof],['base',surfaces.foundation]]){
   const map=buildingTexture(style,kind),target=batch(`b:${kind}:${map.uuid}`,p0[0],p0[2],()=>material(`b:${kind}:${map.uuid}`,()=>new Material({map,...(useBump&&kind==='windows'?{bumpMap:map,bumpScale:.018}:{}),...(lambert?{}:{roughness:.92}),side:T.DoubleSide})));
   push(target.positions,part.positions);push(target.uv,part.uv);
  }
  const door=surfaces.door;
  if(door){
   let base=door.base;if(terrain){const h=(terrain.size-1)*terrain.spacing/2;base=terrainHeight(terrain,Math.max(-h,Math.min(h,door.x)),Math.max(-h,Math.min(h,door.z)));}
   if(base+door.height+.1>b.top)continue;
   const map=buildingTexture(style,'door'),target=batch(`d:${map.uuid}`,door.x,door.z,()=>material(`d:${map.uuid}`,()=>new Material({map,transparent:true,side:T.DoubleSide,...(lambert?{}:{roughness:.8}),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))),c=Math.cos(door.angle),s=Math.sin(door.angle),y=base+door.height/2,hh=door.height/2;
   const corner=(u,v)=>{target.positions.push(u*c+door.x,v*hh+y,-u*s+door.z);target.uv.push(u+.5,v/2+.5);};
   for(const [u,v]of [[-.5,1],[-.5,-1],[.5,1],[-.5,-1],[.5,-1],[.5,1]])corner(u,v);
  }
 }
 for(const r of overlay.roads){
  utilities(r.utilities);
  if(r.shoulders?.length){
   const makeShoulder=()=>material('s:gravel',()=>new Material({
    map:roadTexture(false,'gravel'),color:0xbeb494,side:T.DoubleSide,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    ...(lambert?{}:{roughness:1}),
   }));
   const uv=roadUV(r.shoulders);
   for(let i=0;i<r.shoulders.length;i+=9){
    const shoulder=batch('s:gravel',r.shoulders[i],r.shoulders[i+2],makeShoulder,DETAIL_CELL);
    for(let j=0;j<9;j++)shoulder.positions.push(r.shoulders[i+j]);
    for(let j=0;j<6;j++)shoulder.uv.push(uv[i/3*2+j]);
   }
  }
  const grass=r.grass??[];
  for(let i=0;i<grass.length;i+=lambert?6:3){
   addTuft(grass[i],grass[i+1],grass[i+2]);
  }
  const surface=Object.hasOwn(roadMaterials,r.material)?r.material:(r.paved?'paved':'unpaved');
  const target=batch(`r:${surface}`,r.vertices[0],r.vertices[2],()=>material(`r:${surface}`,()=>{const m=new Material({map:roadTexture(r.paved,surface),...(lambert?{}:{roughness:1}),side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});m.userData.roadPaved=!!r.paved;m.userData.roadSurface=surface;return m;}));
  push(target.positions,r.vertices);push(target.uv,roadUV(r.vertices));
 }
 balconyBox.dispose();
 world.userData.roadMaterials=[...materials.values()].filter(m=>m.userData.roadPaved!==undefined);
 world.userData.roadsideDetail=[];
 for(const [id,b]of batches){
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));if(b.uv.length)geometry.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));geometry.computeVertexNormals();
  const object=new T.Mesh(geometry,b.make());object.name=`osm-${{b:'buildings',d:'doors',r:'roads',s:'shoulders',g:'grass',p:'sidewalks',a:'balconies',u:'utilities'}[b.key[0]]}:${id.slice(2)}`;object.receiveShadow=b.key[0]!=='g';
  if(b.key[0]==='s'||b.key[0]==='g'){
   geometry.computeBoundingBox();
   world.userData.roadsideDetail.push(object);
  }
  if(b.key[0]==='s')object.renderOrder=1;
  if(b.key[0]==='b'||b.key[0]==='a')object.castShadow=true;if(b.key[0]==='r')object.renderOrder=1+roadMaterials[b.key.slice(2)].priority/100;
  world.add(object);
 }
}
