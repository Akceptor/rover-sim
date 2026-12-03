import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {osm,terrain} from './fixtures/osm.js';
import {processOsm,buildingHeight,overlayGeometry,overlayOccupies,overlayKey,terrainProjection} from '../src/osm.js';
import {loadOsmOverlay,overpassQuery} from '../src/osm-cache.js';
import {terrainHeight,terrainObjects} from '../src/terrain.js';
import {createRoadIndex} from '../src/road-index.js';

test('OSM uses importer projection: +X north, +Z east at the exact terrain origin',()=>{
 const project=terrainProjection({lat:50,lon:30});
 assert.ok(Math.hypot(...project(50,30))<1e-6);
 const north=project(50.001,30),east=project(50,30.001);
 assert.ok(Math.abs(north[0]-111.229)<.01&&Math.abs(north[1])<.01);
 assert.ok(Math.abs(east[1]-71.696)<.01&&Math.abs(east[0])<.01);
});
test('height precedence handles metres/feet, levels, invalid values and configured default',()=>{
 assert.equal(buildingHeight({height:'4.5 m','building:levels':'9'},8),4.5);
 assert.equal(buildingHeight({height:'20 ft'},8),6.096);
 assert.equal(buildingHeight({height:'oops','building:levels':'2'},8),6);
 assert.equal(buildingHeight({height:'-1','building:levels':'no'},8),8);
});
test('split and reversed multipolygon members preserve courtyard and suppress member duplicates',()=>{
 const o=processOsm(osm,terrain);assert.equal(o.buildings.length,2);
 const b=o.buildings.find(b=>b.id==='relation/20');assert.equal(b.holes.length,1);assert.equal(b.height,6);
 assert.equal(overlayOccupies({...o,roads:[]},9,0,0),false,'courtyard stays empty');
 assert.equal(overlayOccupies({...o,roads:[]},6,0,0),true,'building wall footprint occupied');
 assert.equal(overlayOccupies({...o,roads:[]},-12,-12,0),false,'concave notch stays empty');
});
test('roads select supported classes, skip bridges/tunnels and retain width and surface',()=>{
 const o=processOsm(osm,terrain);assert.deepEqual(o.roads.map(r=>r.highway),['residential','track','footway']);
 assert.equal(o.roads[0].width,5);assert.equal(o.roads[0].paved,true);assert.equal(o.roads[1].paved,false);
});
test('mapped building parts replace the outline and raised pitched roofs match collision geometry',async()=>{
 const nodes=osm.elements.filter(e=>e.type==='node'&&[1,2,3,4].includes(e.id));
 const elements=[...nodes,
  {type:'way',id:10,nodes:[1,2,3,4,1],tags:{building:'yes','building:colour':'#bb8877'}},
  {type:'way',id:11,nodes:[1,2,3,4,1],tags:{'building:part':'yes',height:'10',min_height:'4','roof:shape':'gabled','roof:height':'2','roof:colour':'#664433'}}];
 const overlay=processOsm({elements},terrain),geometry=overlayGeometry(overlay,terrain);
 assert.deepEqual(overlay.buildings.map(b=>b.id),['way/11']);
 const b=geometry.buildings[0];
 assert.equal(b.bottom,4);
 assert.equal(b.top,8);
 assert.equal(b.wallColour,'#bb8877');
 assert.equal(b.roofColour,'#664433');
 assert.equal(Math.max(...b.roof.filter((_,i)=>i%3===1)),10);
 const {default:R}=await import('@dimforge/rapier3d-compat');
 const {Physics}=await import('../src/physics.js'),{loadConfig}=await import('../src/config.js');
 const p=await Physics.create(loadConfig().vehicle,false,terrain,overlay,geometry);
 try{
  p.step(.01,0,0);
  const ray=(y,dy)=>p.world.castRay(new R.Ray({x:10,y,z:0},{x:0,y:dy,z:0}),20,true);
  assert.ok(Math.abs(ray(15,-1).timeOfImpact-5)<1e-4);
  assert.ok(Math.abs(ray(1,1).timeOfImpact-3)<1e-4);
 }finally{p.free();}
});
test('mapped plaza holes and paths produce the same surface transitions in scenery and physics',()=>{
 const {elements}=structuredClone(osm);
 const relation=elements.find(e=>e.type==='relation');
 relation.tags={type:'multipolygon',highway:'pedestrian',surface:'paving_stones'};
 elements.find(e=>e.type==='way'&&e.id===10).tags={};
 const overlay=processOsm({elements},terrain),mesh=overlayGeometry(overlay,terrain);
 const surfaceAt=createRoadIndex(overlay,terrain),plaza=mesh.roads.find(r=>r.area);
 assert.equal(plaza.material,'paved');
 assert.equal(surfaceAt(6,5).id,'paved');
 assert.equal(surfaceAt(9,3).id,'ground');
 assert.equal(surfaceAt(6,0).id,'asphalt');
 assert.equal(surfaceAt(0,12).id,'gravel');
 for(let i=0;i<plaza.vertices.length;i+=9){
  const [a,,b,c,,d,e,,f]=plaza.vertices.slice(i,i+9);
  assert.ok(!((a+c+e)/3>7.01&&(a+c+e)/3<11.99&&Math.abs((b+d+f)/3)<3.99));
 }
});
test('mapped lowered kerbs reduce the sidewalk height at the crossing',()=>{
 const nodes=osm.elements.filter(e=>e.type==='node'&&[1,2,3,4].includes(e.id));
 const elements=[...nodes,{type:'way',id:10,nodes:[1,2,3,4,1],tags:{building:'yes'}}];
 const build=map=>overlayGeometry(processOsm({elements:map},terrain),terrain).buildings[0].sidewalk;
 const lowered=build([...elements,{type:'node',id:99,lat:3.5/110574.2758,lon:0,tags:{kerb:'lowered'}}]);
 const baseline=build(elements);
 assert.equal(lowered.length,baseline.length);
 assert.ok(lowered.some((v,i)=>i%3===1&&baseline[i]>.06&&v<.005));
});
test('building mesh and prisms preserve holes; roads lie exactly above terrain triangles on slopes',()=>{
 const t={...terrain,heights:terrain.heights.map((_,i)=>{const x=Math.floor(i/33)-16,z=i%33-16;return x*z*.02;})};
 const o=processOsm(osm,t),g=overlayGeometry(o,t),b=g.buildings[0];
 assert.ok(b.prisms.length>0);assert.ok(b.vertices.length>0);
 for(const prism of b.prisms){const [a,c,d]=[0,3,6].map(i=>[prism[i],prism[i+2]]);const centre=[(a[0]+c[0]+d[0])/3,(a[1]+c[1]+d[1])/3];assert.ok(!(centre[0]>7.01&&centre[0]<11.99&&Math.abs(centre[1])<3.99));}
 for(const road of g.roads)for(let i=0;i<road.vertices.length;i+=3){const [x,y,z]=road.vertices.slice(i,i+3);assert.ok(Math.abs(y-terrainHeight(t,x,z)-.035)<1e-6);}
 for(let i=0;i<b.vertices.length;i+=3)if(b.vertices[i+1]===b.bottom)assert.ok(b.bottom<=terrainHeight(t,b.vertices[i],b.vertices[i+2]));
});
test('generated trees and rocks respect footprint and road clearance; no-overlay behavior remains deterministic',()=>{
 const o=processOsm(osm,terrain);const plain=terrainObjects(terrain),filtered=terrainObjects(terrain,o);
 assert.ok(filtered.length<plain.length);assert.deepEqual(terrainObjects(terrain),plain);
 for(const v of filtered.filter(v=>v.kind==='tree'||v.kind==='rock'))assert.equal(overlayOccupies(o,v.position[0],v.position[2],v.kind==='tree'?v.size[1]*.32:Math.max(...v.size)),false);
});
test('separate validated overlay cache reuses data offline and keys origin, bounds and schema',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-cache-'));let calls=0;
 try{
 const fetcher=async()=>{calls++;return new Response(JSON.stringify(osm));};
 const first=await loadOsmOverlay(terrain,{cacheDir:dir,fetcher});assert.equal(first.status,'ready');assert.equal(first.cached,false);
 const second=await loadOsmOverlay(terrain,{cacheDir:dir,fetcher:()=>{throw Error('offline');}});assert.equal(second.cached,true);assert.deepEqual(first.overlay,second.overlay);assert.equal(calls,1);
 assert.notEqual(overlayKey(terrain),overlayKey({...terrain,spacing:6}));assert.notEqual(overlayKey(terrain),overlayKey({...terrain,home:{...terrain.home,lon:1}}));assert.notEqual(overlayKey(terrain),overlayKey(terrain,2));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('Overpass requests identify Rover Sim and its public project while preserving the encoded query',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-identification-'));let request;
 try{
  const endpoint='https://overpass.example/api/interpreter';
  const result=await loadOsmOverlay(terrain,{cacheDir:dir,bundledDir:null,endpoint,fetcher:async(url,options)=>{request={url,...options};return new Response(JSON.stringify(osm));}});
  assert.equal(result.status,'ready');assert.equal(request.url,endpoint);assert.equal(request.method,'POST');
  const headers=new Headers(request.headers);
  assert.equal(headers.get('User-Agent'),'RoverSim/0.1.0 (+https://github.com/Akceptor/rover-sim)');
  assert.equal(headers.get('Content-Type'),'application/x-www-form-urlencoded');
  assert.equal(new URLSearchParams(request.body).get('data'),overpassQuery(terrain));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('Overpass access and capacity errors are actionable and never trigger automatic retries or cache writes',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-service-errors-'));
 try{
  for(const [status,message]of [[406,/access rejected.*406/i],[429,/rate limited.*429/i],[502,/temporarily unavailable.*502/i],[503,/temporarily unavailable.*503/i],[504,/temporarily unavailable.*504/i]]){
   let calls=0;
   const result=await loadOsmOverlay(terrain,{cacheDir:dir,bundledDir:null,fetcher:async()=>{calls++;return new Response('service rejected request',{status});}});
   assert.equal(result.status,'error');assert.equal(result.overlay,null);assert.match(result.message,message);assert.equal(calls,1);
   assert.deepEqual(await fs.readdir(dir),[]);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('failed/limited/partial downloads leave terrain usable, do not poison cache and allow retry; empty is valid',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-fail-'));
 try{
 for(const response of [()=>{throw Error('offline');},()=>new Response('busy',{status:429}),()=>new Response('bad',{status:504}),()=>new Response('{'),()=>new Response(JSON.stringify({elements:[],remark:'runtime error: timed out'}))]){
 const result=await loadOsmOverlay(terrain,{cacheDir:dir,fetcher:response});assert.equal(result.status,'error');assert.equal(result.overlay,null);
 assert.deepEqual(await fs.readdir(dir),[]);
 }
 const empty=await loadOsmOverlay(terrain,{cacheDir:dir,fetcher:async()=>new Response('{"elements":[]}')});assert.equal(empty.status,'empty');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('solid footprint colliders stop the driven rover at the rendered wall and leave courtyard/notch empty',async()=>{
 const {Physics}=await import('../src/physics.js');const {loadConfig}=await import('../src/config.js');
 const o=processOsm(osm,terrain),p=await Physics.create(loadConfig().vehicle,false,terrain,o);
 try{
 for(let i=0;i<900;i++)p.step(.01,1,0);
 assert.ok(p.state().position.x<4.9,'rover stopped by the wall at north=5');assert.ok(p.state().position.x>4,'rover reached building');
 // Raycasts in the empty courtyard and concave notch must hit terrain, not a roof or solid box.
 const R=(await import('@dimforge/rapier3d-compat')).default;
 for(const [x,z]of [[9,0],[-12,-12]]){const hit=p.world.castRay(new R.Ray({x,y:20,z},{x:0,y:-1,z:0}),30,true);assert.ok(hit.timeOfImpact>19.9);}
 }finally{p.free();}
});

test('a mapped gap in a concave courtyard building permits driving inside before hitting the back wall',async()=>{
 const {Physics}=await import('../src/physics.js'),{loadConfig}=await import('../src/config.js');
 const o={version:1,roads:[],buildings:[{id:'gap',outer:[[5,-5],[15,-5],[15,5],[5,5],[5,2],[12,2],[12,-2],[5,-2]],holes:[],height:6}]};
 const p=await Physics.create(loadConfig().vehicle,false,terrain,o);
 try{for(let i=0;i<1600;i++)p.step(.01,1,0);assert.ok(p.state().position.x>11&&p.state().position.x<12,'open courtyard remains accessible');}finally{p.free();}
});
test('download timeout returns a retryable error without caching partial data',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-timeout-'));
 try{const result=await loadOsmOverlay(terrain,{cacheDir:dir,timeoutMs:5,fetcher:async(url,{signal})=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('unbounded download')),1000);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});})});assert.equal(result.status,'error');assert.match(result.message,/time/i);assert.deepEqual(await fs.readdir(dir),[]);}finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('configured fallback height has its own cache entry, so changing it takes effect offline only for matching settings',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-height-'));
 const response={elements:[...osm.elements.filter(e=>e.type==='node'),{type:'way',id:99,nodes:[1,2,3,4,1],tags:{building:'yes'}}]};
 try{const a=await loadOsmOverlay(terrain,{cacheDir:dir,defaultHeight:6,fetcher:async()=>new Response(JSON.stringify(response))});const b=await loadOsmOverlay(terrain,{cacheDir:dir,defaultHeight:9,fetcher:async()=>new Response(JSON.stringify(response))});assert.equal(a.overlay.buildings[0].height,6);assert.equal(b.overlay.buildings[0].height,9);assert.equal(b.cached,false);}finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('bundled overlay is used offline without creating a runtime cache, while an existing runtime cache takes precedence',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-bundle-')),bundledDir=path.join(dir,'bundled'),cacheDir=path.join(dir,'runtime');
 try{
 const {createHash}=await import('node:crypto');const file=createHash('sha256').update(overlayKey(terrain)).digest('hex')+'.json';
 await fs.mkdir(bundledDir);const overlay=processOsm(osm,terrain);await fs.writeFile(path.join(bundledDir,file),JSON.stringify(overlay));
 const options={cacheDir,bundledDir,fetcher:()=>{throw Error('must not contact Overpass');}};
 const bundled=await loadOsmOverlay(terrain,options);assert.equal(bundled.status,'ready');assert.equal(bundled.cached,true);assert.equal(bundled.bundled,true);assert.deepEqual(bundled.overlay,overlay);
 await assert.rejects(fs.stat(cacheDir),{code:'ENOENT'});
 await fs.mkdir(cacheDir);const newer={...overlay,buildings:[]};await fs.writeFile(path.join(cacheDir,file),JSON.stringify(newer));
 const runtime=await loadOsmOverlay(terrain,options);assert.deepEqual(runtime.overlay,newer);assert.equal(runtime.bundled,false);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
