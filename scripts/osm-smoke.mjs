#!/usr/bin/env node
// All Overpass traffic goes to a local fixture server. Live data must be downloaded separately.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {ProcessGroup} from '../src/process-group.js';
import {osm,terrain as fixture} from '../test/fixtures/osm.js';
import {terrainHeight} from '../src/terrain.js';
const group=new ProcessGroup({graceMs:2000}),temp=await fs.mkdtemp(path.join(os.tmpdir(),'rover-osm-browser-'));
let browser,overpass;
const live=process.env.ROVER_OSM_TERRAIN;
const surfaceFixture=structuredClone(osm),surfaceTypes=['asphalt','concrete','paved','gravel','compacted','dirt','sand','mud','grass'];
surfaceFixture.elements.find(e=>e.type==='relation'&&e.id===20).tags['building:levels']='3';
surfaceFixture.elements.find(e=>e.type==='node'&&e.id===32).tags={highway:'crossing','crossing:markings':'zebra'};
for(const [i,north] of [-14,-8,3,17].entries()){
 surfaceFixture.elements.push({type:'node',id:900+i,lat:north/110574.2758,lon:-4/111319.4908,tags:{highway:'street_lamp'}});
}
for(const [i,surface]of surfaceTypes.entries()){
 const east=-60+i*14,a=1000+i*2,b=a+1;
 surfaceFixture.elements.push({type:'node',id:a,lat:-70/110574.2758,lon:east/111319.4908},{type:'node',id:b,lat:-27/110574.2758,lon:east/111319.4908},{type:'way',id:2000+i,nodes:[a,b],tags:{highway:'service',width:'6',surface}});
}
const meadow=[[22,24],[38,24],[38,40],[22,40]];
for(const [i,[north,east]] of meadow.entries()){
 surfaceFixture.elements.push({type:'node',id:3000+i,lat:north/110574.2758,lon:east/111319.4908});
}
surfaceFixture.elements.push({type:'way',id:3010,nodes:[3000,3001,3002,3003,3000],tags:{landuse:'meadow'}});
const field=[[24,-37],[46,-37],[46,-18],[24,-18]];
for(const [i,[north,east]] of field.entries()){
 surfaceFixture.elements.push({type:'node',id:3100+i,lat:north/110574.2758,lon:east/111319.4908});
}
surfaceFixture.elements.push({type:'way',id:3110,nodes:[3100,3101,3102,3103,3100],tags:{landuse:'farmland'}});
const mappedCityFeatures=[
 {id:3200,outline:[[42,12],[48,12],[48,22],[42,22]],tags:{highway:'pedestrian',area:'yes',surface:'paving_stones'}},
 {id:3210,outline:[[50,12],[57,12],[57,22],[50,22]],tags:{building:'yes',height:'8','roof:shape':'gabled','roof:height':'2','roof:colour':'#843c2e'}},
];
for(const {id,outline,tags} of mappedCityFeatures){
 const nodes=outline.map(([north,east],i)=>({type:'node',id:id+i+1,lat:north/110574.2758,lon:east/111319.4908}));
 const ids=nodes.map(node=>node.id);
 surfaceFixture.elements.push(...nodes,{type:'way',id,nodes:[...ids,ids[0]],tags});
}
try{
 overpass=http.createServer((req,res)=>{req.resume();res.setHeader('Content-Type','application/json');res.end(JSON.stringify(surfaceFixture));});overpass.listen(0,'127.0.0.1');await once(overpass,'listening');
 const t=live?JSON.parse(await fs.readFile(live)): {...fixture,heights:fixture.heights.map((_,i)=>(Math.floor(i/33)-16)*(i%33-16)*.02)};
 const file=path.join(temp,'terrain.json');await fs.writeFile(file,JSON.stringify(t));
 const config=JSON.parse(await fs.readFile('config/default.json'));config.savedLocationsDir=path.join(temp,'saved-locations');config.httpPort=8106;config.mavlink=null;config.terrain=file;
 config.osm={endpoint:`http://127.0.0.1:${overpass.address().port}`,cacheDir:live?path.resolve('.run/osm-cache'):path.join(temp,'osm-cache')};
 await fs.writeFile(path.join(temp,'config.json'),JSON.stringify(config));
 group.start('backend',process.execPath,['src/server.js','--standalone','--config',path.join(temp,'config.json')],{ipc:true});
 const url='http://127.0.0.1:8106';let state;
 for(let i=0;i<200;i++){try{state=await fetch(url+'/api/state').then(r=>r.json());if(state.osm.status==='ready')break;}catch{}await delay(50);}
 assert.equal(state?.osm.status,'ready',JSON.stringify(state?.osm));
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#osmAttribution').hidden);
 assert.equal(await page.locator('#osmAttribution a').getAttribute('href'),'https://www.openstreetmap.org/copyright');
 await page.waitForFunction(async()=>{const {fpvOutput}=await import('/app.js');const buildings=[];fpvOutput.scene.traverse(o=>{if(o.name.startsWith('osm-buildings:'))buildings.push(o);});return buildings.length&&buildings.every(o=>o.geometry.attributes.uv?.count===o.geometry.attributes.position.count&&o.material.map?.userData.photoReady);});
 const scenery=await page.evaluate(async()=>{
  const {fpvOutput}=await import('/app.js'),sizes=[],crowns=[],colors=new Set();
  fpvOutput.scene.traverse(object=>{
   if(object.name.startsWith('osm-buildings:'))sizes.push(object.material.map.image.width);
   if(object.name.startsWith('instanced-crowns-')){
    crowns.push(object.name);
    const rgb=object.instanceColor.array;
    for(let i=0;i<rgb.length;i+=3)colors.add(rgb.slice(i,i+3).join(','));
   }
  });
  return {sizes,crowns,colors:colors.size};
 });
 assert.ok(scenery.sizes.every(size=>size===256),'building textures are compact');
 assert.ok(scenery.crowns.length>=2&&scenery.crowns.length<=3,'trees use a bounded set of crown silhouettes');
 assert.ok(scenery.colors>=3,'trees use multiple foliage colours');
 const geometry=await page.evaluate(async()=>{
  const {fpvOutput}=await import('/app.js'),roads=[],shoulders=[],buildings=[],urban=new Set();
  fpvOutput.scene.traverse(o=>{
   if(o.name.startsWith('osm-roads:'))roads.push({area:o.name.includes(':area|'),vertices:Array.from(o.geometry.attributes.position.array)});
   if(o.name.startsWith('osm-shoulders:'))shoulders.push(Array.from(o.geometry.attributes.position.array));
   if(o.name.startsWith('osm-buildings:'))buildings.push({name:o.name,vertices:o.geometry.attributes.position.count,kind:o.name.split(':')[1]});
   if(o.geometry?.attributes.position?.count&&/^osm-(sidewalks|balconies|utilities):/.test(o.name))urban.add(o.name.split('|')[0]);
  });
  return {roads,shoulders,buildings,urban:[...urban]};
 });
 assert.ok(geometry.roads.length&&geometry.buildings.length);for(const kind of ['windows','roof','base'])assert.ok(geometry.buildings.some(b=>b.kind===kind),`${kind} batch`);
 if(!live){
  assert.ok(geometry.roads.some(r=>r.area),'plaza surface reaches the browser');
  assert.ok(geometry.buildings.some(b=>b.kind==='roof'&&b.name.includes('#843c2e')),'mapped roof colour reaches the browser');
  const bales=await page.evaluate(async()=>{
   const {fpvOutput}=await import('/app.js'),mesh=fpvOutput.scene.getObjectByName('instanced-hay-bale');
   return mesh?.isInstancedMesh?mesh.count:0;
  });
  assert.ok(bales>=1&&bales<=4,'the fixture field uses one batched mesh for its bales');
  for(const name of ['sidewalks:asphalt','sidewalks:curb','balconies:slab','balconies:rail','utilities:iron','utilities:inset'])assert.ok(geometry.urban.includes(`osm-${name}`),name);
  const streetPerformance=await page.evaluate(async()=>{
   const {fpvOutput:f}=await import('/app.js'),{updateRoadsideDetail}=await import('/osm-view.js');
   const world=f.scene.userData.world,street=world.userData.streetScenery;
   const camera=f.camera.clone();
   camera.aspect=f.canvas.width/f.canvas.height;
   camera.updateProjectionMatrix();
   const route=[-15,-9,-3],results=[];
   const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
   const assetNames=street.cells.flatMap(({group})=>group.children.map(child=>child.name));
   camera.position.set(0,1,-500);
   updateRoadsideDetail(world,camera,1);
   const culled=street.cells.every(({group})=>!group.visible);
   for(const daylight of [1,0]){
    const calls=[],baselineTimes=[],detailTimes=[];
    for(const x of route){
     camera.position.set(x,1.05,-1.7);
     camera.lookAt(x+10,1.6,-.4);
     const draw=enabled=>{
      updateRoadsideDetail(world,camera,daylight);
      if(!enabled)for(const {group} of street.cells)group.visible=false;
      const start=performance.now();
      f.renderer.render(f.scene,camera);
      return {ms:performance.now()-start,calls:f.renderer.info.render.calls};
     };
     draw(false);draw(true);
     for(let i=0;i<4;i++){
      const base=draw(false),detail=draw(true);
      baselineTimes.push(base.ms);detailTimes.push(detail.ms);calls.push(detail.calls-base.calls);
     }
    }
    results.push({daylight,emissive:street.glass.emissiveIntensity,addedDrawCalls:Math.max(...calls),baselineCpuMs:median(baselineTimes),detailCpuMs:median(detailTimes)});
   }
   return {culled,assetNames,results};
  });
  assert.ok(streetPerformance.culled);
  for(const name of ['osm-crosswalks','osm-lamp-poles','osm-lamp-glass'])assert.ok(streetPerformance.assetNames.includes(name),name);
  assert.equal(streetPerformance.results[0].emissive,0);
  assert.ok(streetPerformance.results[1].emissive>1);
  assert.ok(streetPerformance.results.every(r=>r.addedDrawCalls>0&&r.addedDrawCalls<=5),JSON.stringify(streetPerformance));
  console.log('OSM street scenery (CPU submission, ms):',JSON.stringify(streetPerformance.results));
  assert.ok(geometry.shoulders.length,'unpaved fixture roads have visible shoulder meshes');
  const detail = await page.evaluate(async()=>{
   const {fpvOutput}=await import('/app.js'),{updateRoadsideDetail}=await import('/osm-view.js');
   const world=fpvOutput.scene.userData.world,meshes=world.userData.roadsideDetail;
   const grass=meshes.find(mesh=>mesh.name.startsWith('osm-grass:')&&mesh.geometry.boundingBox.min.x>=21&&mesh.geometry.boundingBox.min.z>=23);
   if(!grass)return null;
   const position=grass.geometry.boundingBox.min.clone();
   updateRoadsideDetail(world,{position});
   const near=grass.visible;
   position.y-=30;
   updateRoadsideDetail(world,{position});
   return {near,far:grass.visible};
  });
  assert.deepEqual(detail,{near:true,far:false},'meadow grass is visible close up and culled at distance');
  const materials=await page.evaluate(async()=>{const {fpvOutput}=await import('/app.js'),{roadMaterials}=await import('/road-materials.js');const result=[];fpvOutput.scene.traverse(o=>{if(o.name.startsWith('osm-roads:')){const id=o.material.userData.roadSurface;result.push({id,area:o.name.includes(':area|'),order:o.renderOrder,priority:roadMaterials[id]?.priority,pixel:Array.from(o.material.map.image.getContext('2d').getImageData(64,64,1,1).data)});}});return result;});
  for(const surface of surfaceTypes)assert.ok(materials.some(m=>m.id===surface),`${surface} texture is installed`);
  assert.equal(new Set(materials.map(m=>m.pixel.join(','))).size,surfaceTypes.length,'each mapped material has a distinct palette');
  assert.ok(materials.every(m=>Math.abs(m.order-((m.area?.5:1)+m.priority/100))<1e-10),'road draw priority agrees with contact lookup');
 }
 for(const {vertices,area} of [...geometry.roads,...geometry.shoulders.map(vertices=>({vertices}))])for(let i=0;i<vertices.length;i+=3){const [x,y,z]=vertices.slice(i,i+3);assert.ok(Math.abs(y-terrainHeight(t,x,z)-(area?.032:.035))<.001,'road, plaza and shoulder meshes follow the exact terrain surface');}
 await page.screenshot({path:live?'.run/osm-town/fpv.png':'.run/osm-fixture-fpv.png'});
 if(!live){
  await page.locator('#viewport').click();await page.keyboard.down('w');await delay(9500);await page.keyboard.up('w');
  const stopped=await fetch(url+'/api/state').then(r=>r.json());assert.ok(stopped.position.x>4&&stopped.position.x<4.9,JSON.stringify(stopped.position));
  await page.screenshot({path:'.run/osm-fixture-wall.png'});
 }
 // Separate overhead render for visual inspection, preserving the actual terrain and overlay meshes.
 const overview=await page.evaluate(async()=>{const {fpvOutput:f}=await import('/app.js'),T=await import('/three.js');const c=new T.PerspectiveCamera(55,16/9,.1,3000);c.position.set(0,liveExtent(),.001);c.up.set(1,0,0);c.lookAt(0,0,0);function liveExtent(){const a=f.scene.getObjectByName('real-terrain').geometry.attributes.position;return Math.max(70,Math.abs(a.getX(0))*2.2);}const fog=f.scene.fog;f.scene.fog=null;const light=new T.AmbientLight(0xffffff,2);f.scene.add(light);f.renderer.render(f.scene,c);const result=f.canvas.toDataURL('image/png').split(',')[1];f.scene.remove(light);f.scene.fog=fog;return result;});
 await fs.writeFile(live?'.run/osm-town/overview.png':'.run/osm-fixture-overview.png',Buffer.from(overview,'base64'));
 assert.deepEqual(errors,[]);console.log(`OSM browser: ${geometry.buildings.length} buildings, ${geometry.roads.length} roads; terrain alignment, linked attribution, ${live?'cached town visual check':'FPV wall collision'} passed`);
}finally{await browser?.close();await group.stop();if(overpass){overpass.closeAllConnections();await new Promise(r=>overpass.close(r));}await fs.rm(temp,{recursive:true,force:true});}
