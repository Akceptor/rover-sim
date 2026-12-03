import * as T from 'three';

export function createRockslide(c){
 const model=new T.Group();model.name=c.id;
 const body=new T.Group();body.name='body';model.add(body);
 const material=(color,roughness=.68,metalness=.1)=>new T.MeshStandardMaterial({color,roughness,metalness});
 const red=material(0xc9242e,.43),black=material(0x202126),rubber=material(0x1b1b1d,.96);
 const silver=material(0xa6a7a5,.32,.65),white=material(0xe4e1d7,.4),lamp=material(0xfaf2d7,.23);
 lamp.emissive.setHex(0xdac6a0);lamp.emissiveIntensity=.3;
 const sx=c.length/.67,sy=c.height/.055,sz=c.width/.25;
 function mesh(geometry,material,parent,name){
  const o=new T.Mesh(geometry,material);o.name=name;o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;
 }
 function box(size,at,material,parent=model,name=''){
  const o=mesh(new T.BoxGeometry(...size),material,parent,name);o.position.fromArray(at);return o;
 }
 function detail(size,at,material,name=''){
  return box([size[0]*sx,size[1]*sy,size[2]*sz],[at[0]*sx,at[1]*sy,at[2]*sz],material,model,name);
 }
 function bar(a,b,r,material,parent=model,name=''){
  const from=new T.Vector3(...a),to=new T.Vector3(...b),delta=to.clone().sub(from);
  const o=mesh(new T.CylinderGeometry(r,r,delta.length(),8),material,parent,name);
  o.position.copy(from).addScaledVector(delta,.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
  return o;
 }
 function tube(a,b,r=.006,material=black,name='cage-tube'){
  const scale=([x,y,z])=>[x*sx,y*sy,z*sz];
  return bar(scale(a),scale(b),r*Math.min(sx,sy,sz),material,model,name);
 }
 const panels=[black,red,black,black,black];
 for(const [i,b] of c.collisionBoxes.entries())box(b.size,b.position,panels[i]??black,body);

 // Open cage, exposed chassis and stripe panels.
 for(const side of [-1,1]){
  const z=side*.105;
  const front=[.145,.037,z],roofFront=[.062,.148,z],roofRear=[-.186,.146,z],tail=[-.30,.044,z],sill=[-.19,-.006,z];
  for(const [a,b] of [[front,roofFront],[roofFront,roofRear],[roofRear,tail],[tail,sill],[sill,front],[roofRear,sill],[roofFront,sill]])tube(a,b);
  detail([.34,.059,.009],[-.021,.021,z],black,'door-panel');
  const stripe=detail([.31,.026,.004],[-.025,.028,side*.112],red,'door-stripe');stripe.rotation.z=.10;
  const pinstripe=detail([.29,.006,.003],[-.019,.016,side*.115],white,'door-pinstripe');pinstripe.rotation.z=.10;
  detail([.079,.024,.059],[-.062,.040,side*.058],black,'seat-base');
  const seat=detail([.023,.085,.061],[-.099,.080,side*.058],black,'seat-back');seat.rotation.z=.19;
  detail([.159,.006,.016],[.214,.064,side*.051],black,'hood-stripe');
  detail([.012,.036,.027],[.319,.038,side*.101],lamp,'front-light');
  tube([-.306,.017,side*.105],[-.268,-.011,side*.093],.006,silver,'rear-brace');
 }
 for(const [x,y] of [[.06,.148],[-.18,.146],[-.30,.043],[.137,.042]])tube([x,y,-.106],[x,y,.106]);
 detail([.009,.032,.17],[.322,.037,0],silver,'grille-surround');
 detail([.006,.024,.152],[.328,.037,0],black,'grille');
 tube([.066,.165,-.10],[.066,.165,.10],.005,black,'light-bar');
 for(const side of [-1,1])tube([.062,.146,side*.10],[.066,.165,side*.10],.005);
 for(let i=0;i<6;i++){
  const z=(i-2.5)*.032;
  tube([.064,.151,z],[.079,.151,z],.013,black,'lamp-housing');
  tube([.079,.151,z],[.082,.151,z],.011,lamp,'lamp-lens');
 }

 const wheels=[],axles=[],r=c.wheelRadius,w=c.wheelWidth;
 const tyreGeometry=new T.CylinderGeometry(r*.94,r*.94,w,36).rotateX(Math.PI/2);
 const hubGeometry=new T.CylinderGeometry(r*.50,r*.50,w*.98,16).rotateX(Math.PI/2);
 const rimGeometry=new T.TorusGeometry(r*.49,r*.031,8,24);
 const lugGeometry=new T.BoxGeometry(r*.185,r*.11,w*.30);
 const lugTransform=new T.Object3D();
 for(const front of [true,false]){
  const axleX=(front?1:-1)*c.wheelbase/2;
  const axle=mesh(new T.CylinderGeometry(.013,.013,c.track,12).rotateX(Math.PI/2),black,model,'solid-axle');
  const pumpkin=mesh(new T.SphereGeometry(.024,12,8),black,axle,'differential');pumpkin.scale.set(1.05,.95,1.3);
  axles.push({mesh:axle,index:wheels.length});
  for(const side of [-1,1]){
   const steer=new T.Group(),spin=new T.Group();steer.name=`wheel-${wheels.length}`;model.add(steer);steer.add(spin);
   steer.position.set(axleX,-c.suspension,side*c.track/2);
   mesh(tyreGeometry,rubber,spin,'tyre');
   mesh(hubGeometry,black,spin,'hub');
   mesh(rimGeometry,silver,spin,'beadlock').position.z=side*w*.465;
   const lugs=new T.InstancedMesh(lugGeometry,rubber,84);
   lugs.name='tread-blocks';lugs.castShadow=true;lugs.receiveShadow=true;spin.add(lugs);
   for(let i=0;i<28;i++)for(let row=0;row<3;row++){
    const a=2*Math.PI*(i+row*.23)/28;
    lugTransform.position.set(Math.cos(a)*r*.94,Math.sin(a)*r*.94,(row-1)*w*.32);
    lugTransform.rotation.set(0,row===1?0:(row-1)*.24,a-Math.PI/2);
    lugTransform.updateMatrix();lugs.setMatrixAt(i*3+row,lugTransform.matrix);
   }
   lugs.instanceMatrix.needsUpdate=true;
   const shockMount=new T.Vector3(axleX*.72,.055*sy,side*.092*sz);
   const shock=mesh(new T.CylinderGeometry(.009,.009,1,8),silver,model,'shock');
   wheels.push({steer,spin,shock,shockMount});
  }
 }
 const up=new T.Vector3(0,1,0),delta=new T.Vector3(),endpoint=new T.Vector3();
 function updateAxles(){
  for(const {mesh,index} of axles){
   const a=wheels[index].steer.position,b=wheels[index+1].steer.position;
   mesh.position.copy(a).lerp(b,.5);
   delta.subVectors(b,a);mesh.scale.z=delta.length()/c.track;
   mesh.quaternion.setFromUnitVectors(up.set(0,0,1),delta.normalize());
  }
  for(const {steer,shock,shockMount} of wheels){
   endpoint.copy(steer.position);endpoint.z*=.68;
   delta.subVectors(shockMount,endpoint);
   shock.position.copy(endpoint).addScaledVector(delta,.5);shock.scale.y=delta.length();
   shock.quaternion.setFromUnitVectors(up.set(0,1,0),delta.normalize());
  }
 }
 updateAxles();
 return {model,wheels,updateAxles,dispose(){
  const geometries=new Set(),materials=new Set();
  model.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose();});
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
 }};
}
