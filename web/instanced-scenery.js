import * as T from '/three.js';

const _mat=new T.Matrix4(),_pos=new T.Vector3(),_quat=new T.Quaternion(),_scale=new T.Vector3(1,1,1);
const up=new T.Vector3(0,1,0),tint=new T.Color();
const crownColors=[0x71834d,0x546e42,0x667c46,0x496847,0x829458,0x58754c];
const crownForms=[
 {width:.32,height:.68,offset:.34},
 {width:.23,height:.9,offset:.43},
 {width:.29,height:.98,offset:.37}
];

function treeSeed({position:[x,,z]}){
 let seed=Math.imul(Math.round(x*100)^0x711b39,0x45d9f3b)^Math.imul(Math.round(z*100)^0x29b172,0x119de1f3);
 seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
 return (seed^(seed>>>16))>>>0;
}

function crownGeometry(form,lowDetail){
 const coneProfile=[[0,-.5],[.55,-.49],[1,-.38],[.65,-.04],[.79,-.08],[.43,.22],[.55,.18],[0,.5]];
 const geometry=form===2?new T.LatheGeometry(coneProfile.map(([x,y])=>new T.Vector2(x,y)),8):new T.IcosahedronGeometry(1,lowDetail?1:2);
 const positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal'),colors=[];
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
  const variation=Math.sin(x*11+y*15)*Math.cos(z*14-y*7);
  if(form!==2){
   const bulge=1+variation*.13+Math.sin(z*5+x*4)*.08;
   positions.setXYZ(i,x*bulge,y*.5*bulge,z*bulge);
   const length=Math.hypot(x,2*y,z);
   normals.setXYZ(i,x/length,2*y/length,z/length);
  }
  const light=.78+y*(form===2?.22:.12)+variation*.1;
  colors.push(light,light,light*.96);
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return geometry;
}

function rockGeometry(){
 const geometry=new T.IcosahedronGeometry(.5,1);
 const positions=geometry.getAttribute('position');
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
  const bulge=1+.12*Math.sin(13*x+8*y)*Math.cos(11*z-5*y);
  positions.setXYZ(i,x*bulge,Math.max(-.5,y*bulge),z*bulge);
 }
 geometry.computeVertexNormals();
 return geometry;
}

function baleGeometry(){
 const geometry=new T.CylinderGeometry(.5,.5,1,14,7);
 const positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal'),colors=[];
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
  const end=Math.abs(normals.getY(i))>.5;
  const straw=Math.sin(Math.atan2(z,x)*8+y*34)*.065;
  const twine=!end&&Math.abs(Math.abs(y)-.215)<.018;
  const shade=twine?.57:.83+straw+(end?.1:0);
  colors.push(shade,shade,shade*.88);
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return geometry.rotateZ(Math.PI/2);
}

/**
 * Batch world objects into InstancedMesh groups.
 * Returns a Group containing all instanced and non-instanced objects.
 * Trees emit trunk + crown instances; cones, rocks and boxes are grouped by kind+color.
 */
export function addWorldObjects(world,objects,profile=null){
 const lambert=profile?.materialMode==='lambert';
 const Material=lambert?T.MeshLambertMaterial:T.MeshStandardMaterial;
 const matOpts=(color,extra={})=>({color,...(lambert?{}:{roughness:.85}),...extra});

 // Group by visual bucket: kind + color (hex).
 const buckets=new Map();
 const crowns=crownForms.map(()=>[]);
 for(const o of objects){
  const key=`${o.kind}:${o.color}`;
  if(!buckets.has(key))buckets.set(key,{kind:o.kind,color:o.color,items:[]});
  buckets.get(key).items.push(o);
  if(o.kind==='tree'){
   const seed=treeSeed(o),form=o.vegetation==='scrub'?0:seed%crowns.length;
   crowns[form].push({object:o,seed});
  }
 }

 for(const [key,{kind,color,items}] of buckets){
  if(kind!=='wheel-terrain')continue;
  const vertices=[],indices=[];
  for(const item of items){
   const offset=vertices.length/3;
   vertices.push(...item.vertices);
   for(const index of item.indices)indices.push(offset+index);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new Material(matOpts(color)));
  mesh.name=kind;
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  world.add(mesh);
  buckets.delete(key);
 }

 for(const [form,items] of crowns.entries()){
  if(!items.length)continue;
  const {width,height,offset}=crownForms[form];
  const mesh=new T.InstancedMesh(crownGeometry(form,lambert),new Material(matOpts(0xffffff,{vertexColors:true})),items.length);
  mesh.name=`instanced-crowns-${form}`;
  mesh.castShadow=true;mesh.receiveShadow=true;
  for(const [i,{object:o,seed}] of items.entries()){
   const h=o.size[1],radius=h*width*(.85+((seed>>>12)&15)/60);
   _pos.set(o.position[0],o.position[1]+h*offset,o.position[2]);
   _scale.set(radius,h*height,radius*(.8+((seed>>>16)&15)/50));
   _quat.setFromAxisAngle(up,(seed>>>20)*Math.PI*2/4096);
   _mat.compose(_pos,_quat,_scale);
   mesh.setMatrixAt(i,_mat);
   mesh.setColorAt(i,tint.setHex(crownColors[(seed>>>4)%crownColors.length]));
  }
  world.add(mesh);
 }

 // Shared geometries per kind (reused across color buckets).
 const sharedGeometries=new Map();
 function getGeometry(kind,o){
  if(kind==='tree'){
   const [width,height,depth]=o.size,key=`trunk:${width}:${height}:${depth}`;
   if(!sharedGeometries.has(key))sharedGeometries.set(key,new T.CylinderGeometry(.24,.5,height,7).scale(width,1,depth));
   return sharedGeometries.get(key);
  }
  if(kind==='cone'){
   const key=`cone:${o.size[0]}:${o.size[1]}`;
   if(!sharedGeometries.has(key))sharedGeometries.set(key,new T.ConeGeometry(o.size[0]/2,o.size[1],16));
   return sharedGeometries.get(key);
  }
  if(kind==='rock'){
   if(!sharedGeometries.has(kind))sharedGeometries.set(kind,rockGeometry());
   return sharedGeometries.get(kind);
  }
  if(kind==='hay-bale'){
   if(!sharedGeometries.has(kind))sharedGeometries.set(kind,baleGeometry());
   return sharedGeometries.get(kind);
  }
  // box-like: use size as key
  const key=`box:${o.size[0]}:${o.size[1]}:${o.size[2]}`;
  if(!sharedGeometries.has(key))sharedGeometries.set(key,new T.BoxGeometry(...o.size));
  return sharedGeometries.get(key);
 }

 // For each bucket, decide whether to instance or create individual meshes.
 for(const [,bucket] of buckets){
  const {kind,color,items}=bucket;
  if(kind==='ground')continue; // ground is handled separately

  // All items in a bucket share kind+color; check if they also share geometry.
  const sameSize=items.every(o=>o.size[0]===items[0].size[0]&&o.size[1]===items[0].size[1]&&o.size[2]===items[0].size[2]);
  const scalableBox=kind.startsWith('bench-')||kind.startsWith('stair-')||kind.startsWith('footbridge-');

  if(kind==='hay-bale'||((scalableBox||sameSize||kind==='tree'||kind==='rock')&&items.length>=2)){
   // Instance them all.
   const geom=getGeometry(kind,kind==='tree'||scalableBox?{size:[1,1,1]}:items[0]);
   const mat=new Material(matOpts(color,{vertexColors:kind==='hay-bale'}));
   const mesh=new T.InstancedMesh(geom,mat,items.length);
   mesh.name=`instanced-${kind}`;
   mesh.castShadow=true;mesh.receiveShadow=true;
   const euler=new T.Euler(0,0,0,'YXZ');
   for(let i=0;i<items.length;i++){
    const o=items[i];
    _pos.fromArray(o.position);
    euler.set(0,kind==='rock'?o.position[0]*2.13+o.position[2]*.73:o.yaw??0,kind==='rock'?0:(o.angle??0));
    _quat.setFromEuler(euler);
    if(kind==='tree'||kind==='rock'||kind==='hay-bale'||scalableBox)_scale.fromArray(o.size);else _scale.set(1,1,1);
    _mat.compose(_pos,_quat,_scale);
    mesh.setMatrixAt(i,_mat);
   }
   mesh.instanceMatrix.needsUpdate=true;
   world.add(mesh);
  }else{
   // Fall back to individual meshes for mixed-size buckets.
   for(const o of items){
    const geom=getGeometry(kind,o);
    const mat=new Material(matOpts(color));
    const mesh=new T.Mesh(geom,mat);
    mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.position.fromArray(o.position);
    if(kind==='rock'){
     mesh.scale.fromArray(o.size);
     mesh.rotation.y=o.position[0]*2.13+o.position[2]*.73;
    }else mesh.rotation.set(0,o.yaw??0,o.angle??0,'YXZ');
    world.add(mesh);
   }
  }
 }
}
