import * as T from '/three.js';
import {skyPalette,paletteChanged,sunAppearance} from '/sky-palette.js';
import {paintGrass} from '/grass-texture.js';
// Deterministic, local textures: no image downloads or changes to collision geometry.
function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function texture(size,paint){const canvas=document.createElement('canvas');canvas.width=canvas.height=size;paint(canvas.getContext('2d'),size);const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;}
export function createScenery(renderer,profile=null){
 const rng=random(1827);
 const grass=texture(512,paintGrass);
 grass.wrapS=grass.wrapT=T.RepeatWrapping;grass.repeat.set(25,25);grass.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),profile?.anisotropyCap??16);
 const snow=texture(256,(ctx,size)=>{
  const noise=random(834),pixels=ctx.createImageData(size,size);
  for(let i=0;i<pixels.data.length;i+=4){
   const shade=229+Math.floor(noise()*20);
   pixels.data.set([shade,shade+2,shade+5,255],i);
  }
  ctx.putImageData(pixels,0,0);
 });
 snow.wrapS=snow.wrapT=T.RepeatWrapping;
 snow.anisotropy=grass.anisotropy;
 const puddleMap=texture(128,(ctx,size)=>{
  const gradient=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
  gradient.addColorStop(0,'#939ba2df');gradient.addColorStop(.68,'#737c85d9');
  gradient.addColorStop(.88,'#657079a8');gradient.addColorStop(1,'#65707900');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,size,size);
 });
 const markings=texture(1024,(c,size)=>{
  const point=(x,z)=>[size/2+x*size/100,size/2+z*size/100];
  // Two worn tyre tracks and ground paint offer scale without adding obstacles.
  for(const offset of [-.18,.18]){c.strokeStyle='#b3a17bb0';c.lineWidth=2.4;c.lineJoin='round';c.beginPath();
   for(const [i,[x,z]] of [[0,[0,0]],[1,[5,0]],[2,[5,-3]],[3,[-5,-3]],[4,[-5,4]],[5,[0,4]],[6,[0,0]]]){const p=point(x,z+offset);if(i===0)c.moveTo(...p);else c.lineTo(...p);}c.stroke();}
  c.font='bold 17px sans-serif';c.textAlign='center';c.textBaseline='middle';
  for(const [label,x,z] of [['N',12,0],['E',0,12],['S',-12,0],['W',0,-12]]){c.save();c.translate(...point(x,z));c.rotate(Math.PI/2);c.fillStyle='#e0dfc0d9';c.fillText(label,0,0);c.restore();}
  c.strokeStyle='#e2dfbaaa';c.lineWidth=1.5;
  for(let x=-15;x<=15;x+=5)for(let z=-15;z<=15;z+=5){const [px,py]=point(x,z);c.beginPath();c.moveTo(px-2,py);c.lineTo(px+2,py);c.moveTo(px,py-2);c.lineTo(px,py+2);c.stroke();}
 });
 markings.anisotropy=grass.anisotropy;
 const sky=new T.Group();
 const skyMap=texture(64,()=>{}),horizon=new T.Color();let lastPalette=null;
 function updateSky(visual){
  const palette=skyPalette(visual.elevationDeg??45,visual.cloud);
  if(paletteChanged(lastPalette,palette)){
   const c=skyMap.image.getContext('2d'),size=skyMap.image.width,g=c.createLinearGradient(0,0,0,size);
   const css=rgb=>`rgb(${rgb.map(v=>Math.round(v*255)).join(',')})`;
   const midSky=palette.zenith.map((v,i)=>v+(palette.horizon[i]-v)*.35);
   g.addColorStop(0,css(palette.zenith));g.addColorStop(.28,css(midSky));g.addColorStop(.5,css(palette.horizon));g.addColorStop(1,css(palette.horizon));
   c.fillStyle=g;c.fillRect(0,0,size,size);skyMap.needsUpdate=true;lastPalette=palette;
   horizon.setRGB(...palette.horizon,T.SRGBColorSpace);
  }
  return horizon;
 }
 updateSky({elevationDeg:45,cloud:0});
 // Fog is blended after tone mapping, so the sky uses the display palette directly.
 const dome=new T.Mesh(new T.SphereGeometry(110,32,16),new T.MeshBasicMaterial({map:skyMap,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false}));dome.renderOrder=-2;sky.add(dome);
 const sunMap=texture(64,(c,size)=>{const g=c.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);g.addColorStop(0,'rgba(255,255,245,1)');g.addColorStop(.2,'rgba(255,244,214,0.85)');g.addColorStop(.55,'rgba(255,220,165,0.22)');g.addColorStop(1,'rgba(255,210,150,0)');c.fillStyle=g;c.fillRect(0,0,size,size);});
 const sunSprite=new T.Sprite(new T.SpriteMaterial({map:sunMap,blending:T.AdditiveBlending,depthWrite:false,fog:false,transparent:true}));sunSprite.renderOrder=-1;sky.add(sunSprite);
 const cloudMap=texture(256,(c)=>{for(const [x,y,r] of [[62,144,48],[105,111,61],[158,131,57],[199,148,36]]){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#ffffffed');g.addColorStop(.65,'#ffffffe0');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}});
 const clouds=[];for(let i=0;i<15;i++){const a=i*Math.PI*2/15+.1,r=65+rng()*20;const cloud=new T.Sprite(new T.SpriteMaterial({map:cloudMap,depthWrite:false,fog:false,opacity:.78+rng()*.2}));cloud.position.set(Math.cos(a)*r,13+rng()*20,Math.sin(a)*r);cloud.scale.set(18+rng()*16,10+rng()*10,1);cloud.renderOrder=-1;sky.add(cloud);clouds.push(cloud);}
 const wispMap=texture(256,(ctx,size)=>{
  const noise=random(527);
  for(let i=0;i<90;i++){
   const x=(.2+noise()*.6)*size,y=size/2-(x-size/2)*.24+(noise()-.5)*size*.16;
   ctx.save();ctx.translate(x,y);ctx.rotate(-.27);ctx.scale(1,.17);
   const radius=9+noise()*35,gradient=ctx.createRadialGradient(0,0,0,0,0,radius);
   gradient.addColorStop(0,'rgba(255,255,255,.19)');gradient.addColorStop(1,'rgba(255,255,255,0)');
   ctx.fillStyle=gradient;ctx.fillRect(-radius,-radius,2*radius,2*radius);ctx.restore();
  }
 });
 const wisps=[];
 for(let i=0;i<9;i++){
  const angle=(i+rng()*.45)*Math.PI*2/9;
  const wisp=new T.Sprite(new T.SpriteMaterial({map:wispMap,depthWrite:false,fog:false,toneMapped:false,rotation:(rng()-.5)*.6}));
  wisp.name='sky-wisp';
  wisp.position.set(Math.cos(angle)*73,19+rng()*16,Math.sin(angle)*73);
  wisp.scale.set(25+rng()*22,8+rng()*8,1);sky.add(wisp);wisps.push(wisp);
 }
 const birdGeometry=new T.BufferGeometry();
 birdGeometry.setAttribute('position',new T.Float32BufferAttribute([
  0,0,.06, -.22,0,-.08, -.45,0,-.24,
  0,0,.06, -.45,0,-.24, -.1,0,-.09,
  0,0,.06, .45,0,-.24, .22,0,-.08,
  0,0,.06, .1,0,-.09, .45,0,-.24,
 ],3));
 const flock=new T.InstancedMesh(birdGeometry,new T.MeshBasicMaterial({color:0x41494d,side:T.DoubleSide,fog:false}),3);
 flock.name='sky-birds';flock.frustumCulled=false;flock.visible=false;sky.add(flock);
 const bird=new T.Object3D();
 let nextFlight=0,flightStart=0,flightAngle=0,flightHeight=0,flightAllowed=false;
 function animate(now){
  if(!nextFlight)nextFlight=now+7+Math.random()*8;
  if(now>=nextFlight&&flightAllowed){
   flightStart=now;nextFlight=now+22+Math.random()*28;
   flightAngle=Math.random()*Math.PI*2;flightHeight=13+Math.random()*10;
  }
  const age=now-flightStart;
  flock.visible=flightAllowed&&flightStart>0&&age<9;
  if(!flock.visible)return;
  const dx=Math.cos(flightAngle),dz=Math.sin(flightAngle);
  for(let i=0;i<flock.count;i++){
   const along=(age-4.5)*8-i*1.7,across=56+i*1.4;
   bird.position.set(dx*along-dz*across,flightHeight+i*.55,dz*along+dx*across);
   bird.rotation.set(.18+Math.sin(age*10+i)*.26,Math.PI/2-flightAngle,0,'YXZ');
   bird.updateMatrix();flock.setMatrixAt(i,bird.matrix);
  }
  flock.instanceMatrix.needsUpdate=true;
 }
 function setSnow(world,covered){
  if(!world||world.userData.snowCovered===covered)return;
  world.userData.snowCovered=covered;
  const ground=world.getObjectByName('real-terrain')??world.getObjectByName('playground-ground');
  if(!ground)return;
  const mat=ground.material;
  mat.map=covered?snow:mat.userData.groundMap;
  mat.vertexColors=!covered&&ground.name==='real-terrain';
  mat.needsUpdate=true;
  for(const road of world.userData.roadMaterials??[]){
   road.userData.groundMap??=road.map;
   road.map=covered?snow:road.userData.groundMap;
  }
  const markings=world.getObjectByName('playground-markings');
  if(markings)markings.visible=!covered;
  const grid=world.getObjectByName('playground-grid');
  if(grid)grid.visible=!covered;
 }
 const puddleTransform=new T.Object3D();
 function setRain(world,camera,raining){
  if(!world?.userData.groundHeight)return;
  const data=world.userData;
  if(!raining){if(data.puddles)data.puddles.visible=false;return;}
  if(!data.puddles){
   const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
   const material=new T.MeshLambertMaterial({map:puddleMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
   const puddles=new T.InstancedMesh(geometry,material,25);
   puddles.name='rain-puddles';puddles.frustumCulled=false;puddles.renderOrder=1;
   data.puddles=puddles;world.add(puddles);
  }
  const puddles=data.puddles,spacing=7;
  puddles.visible=true;
  const row=Math.floor(camera.position.x/spacing),col=Math.floor(camera.position.z/spacing);
  const cell=`${row},${col}`;
  if(data.puddleCell===cell)return;
  data.puddleCell=cell;
  let count=0;
  for(let i=row-2;i<=row+2;i++)for(let j=col-2;j<=col+2;j++){
   const rng=random(Math.imul(i,73856093)^Math.imul(j,19349663));
   const x=(i+.23+rng()*.54)*spacing,z=(j+.23+rng()*.54)*spacing;
   const width=.65+rng()*1.5,depth=.4+rng()*.85,radius=Math.hypot(width,depth)/2;
   if(Math.max(Math.abs(x),Math.abs(z))+radius>data.groundHalf)continue;
   const y=data.groundHeight(x,z);
   const heights=[data.groundHeight(x-radius,z),data.groundHeight(x+radius,z),
    data.groundHeight(x,z-radius),data.groundHeight(x,z+radius)];
   if(heights.some(height=>Math.abs(height-y)>.025))continue;
   // Road overlays sit slightly above the terrain and have no puddle physics.
   puddleTransform.position.set(x,y+.039,z);
   puddleTransform.rotation.y=rng()*Math.PI;
   puddleTransform.scale.set(width,1,depth);
   puddleTransform.updateMatrix();puddles.setMatrixAt(count++,puddleTransform.matrix);
  }
  puddles.count=count;puddles.instanceMatrix.needsUpdate=true;
 }
 return {sky,animate,setSnow,setRain,setWeather(color,visual,solar){
  updateSky(visual);
  const sunState=sunAppearance(solar,visual);
  sunSprite.visible=sunState.visible;
  if(sunState.visible&&solar?.direction){
   sunSprite.position.fromArray(solar.direction).multiplyScalar(95);
   sunSprite.scale.setScalar(sunState.scale);
   sunSprite.material.opacity=sunState.opacity;
   sunSprite.material.color.setRGB(...sunState.color);
  }
  const cloudOpacity=visual.cloud*(.25+visual.daylight*.65);
  for(const cloud of clouds){cloud.visible=cloudOpacity>.01;cloud.material.opacity=cloudOpacity;cloud.material.color.setScalar(.18+visual.daylight*.82);}
  const wispOpacity=.64*visual.daylight*(1-visual.cloud);
  for(const wisp of wisps){wisp.visible=wispOpacity>.02;wisp.material.opacity=wispOpacity;}
  flightAllowed=visual.daylight>.6&&visual.cloud<.8&&!visual.precipitation;
  return horizon;
 },decorate(world){
  const ground=world.getObjectByName('playground-ground');ground.material.map=grass;ground.material.userData.groundMap=grass;ground.material.color.set(0xffffff);ground.material.needsUpdate=true;
  const paint=new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshStandardMaterial({map:markings,transparent:true,depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-1}));paint.name='playground-markings';paint.rotation.x=-Math.PI/2;paint.position.y=.003;paint.receiveShadow=true;world.add(paint);
 }};
}
