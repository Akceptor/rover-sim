import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import R from '@dimforge/rapier3d-compat';
import {findLocation,locationPresets} from '../src/locations.js';
import {loadStartTerrain} from '../src/start-terrain.js';
import {loadOsmOverlay} from '../src/osm-cache.js';
import {overlayGeometry,overlayOccupies,terrainProjection} from '../src/osm.js';
import {Physics} from '../src/physics.js';
import {loadConfig} from '../src/config.js';
import {terrainHeight} from '../src/terrain.js';

test('every existing preset has an attributed offline OSM snapshot matching its terrain, with usable collision geometry',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-presets-'));
 try{
 for(const preset of locationPresets){
  const t=JSON.parse(await fs.readFile(new URL(`../assets/terrain/${preset.terrain}`,import.meta.url)));
  const result=await loadOsmOverlay(t,{cacheDir:path.join(dir,preset.id),fetcher:()=>assert.fail(`${preset.id} contacted Overpass`)});
  assert.equal(result.status,'ready',preset.id);assert.equal(result.bundled,true,preset.id);assert.equal(result.cached,true);
  assert.equal(result.overlay.source.license,'ODbL-1.0');assert.equal(result.overlay.source.copyright,'https://www.openstreetmap.org/copyright');assert.ok(result.overlay.source.osmTimestamp);
  assert.ok(result.overlay.roads.length>0,preset.id);if(preset.id!=='cusco')assert.ok(result.overlay.buildings.length>0,preset.id);
  assert.ok(Array.isArray(result.overlay.landcover)&&result.overlay.landcover.length>0,`${preset.id} includes refreshed land cover`);
  assert.ok(Array.isArray(result.overlay.trees),`${preset.id} includes the mapped-tree field even when no trees are mapped`);
  assert.ok(Array.isArray(result.overlay.water),`${preset.id} includes current water fields even when none are mapped`);
  assert.ok(Array.isArray(result.overlay.barriers),`${preset.id} includes refreshed barrier data, even when none are mapped`);
  if(preset.id!=='cusco')assert.ok(result.overlay.barriers.length>0,`${preset.id} retains mapped obstacles`);
  assert.ok(result.overlay.roads.some(r=>r.surface||r.tracktype||r.smoothness),`${preset.id} retains detailed road tags`);
  if(preset.id==='lima')assert.equal(overlayOccupies({...result.overlay,roads:[]},0,0,.6),false,'Lima spawn clears building footprints for the vehicle');
  const geometry=overlayGeometry(result.overlay,t);
  for(const road of geometry.roads)for(let i=0;i<road.vertices.length;i+=3){const [x,y,z]=road.vertices.slice(i,i+3);assert.ok(Math.abs(y-terrainHeight(t,x,z)-.035)<1e-6,`${preset.id} road alignment`);}
  const physics=await Physics.create(loadConfig().vehicle,true,t,result.overlay,geometry);
  try{for(let i=0;i<10;i++)physics.step(.01,0,0);assert.ok(Object.values(physics.state().position).every(Number.isFinite),`${preset.id} valid physics`);}finally{physics.free();}
 }
 assert.deepEqual(await fs.readdir(dir),[],'bundled data does not need runtime cache writes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('the bundled park spawn gives the MN168 access to the downhill steps and an open bench',async()=>{
 const offline=()=>assert.fail('the park preset attempted a download');
 const {terrain}=await loadStartTerrain(findLocation('stryiskyi-park'),{importer:offline});
 const {overlay,bundled}=await loadOsmOverlay(terrain,{cacheDir:path.join(os.tmpdir(),'rover-no-park-cache'),fetcher:offline});
 assert.equal(bundled,true);
 assert.ok(overlay.furniture.benches.some(b=>!b.back&&b.point[0]<-6&&b.point[0]>-8&&Math.abs(b.point[1])<.5));
 const physics=await Physics.create('mn168',true,terrain,overlay);
 try{
  for(let i=0;i<1100;i++)physics.step(.01,i<50?0:-.65,0);
  assert.ok(physics.state().position.x<-7.5,'MN168 passes beneath the open bench');
  physics.reset();
  const heading=7*Math.PI/180;
  physics.body.setRotation({x:0,y:-Math.sin(heading/2),z:0,w:Math.cos(heading/2)},true);
  let crest=0;
  for(let i=0;i<1400;i++){
   physics.step(.01,i<50?0:.65,0);
   const {position,rotation}=physics.state();
   assert.ok(1-2*(rotation.x**2+rotation.z**2)>.75,'crawler stays upright');
   if(position.x>7&&position.x<8.2)crest=Math.max(crest,position.y);
   if(position.x>10.1)break;
  }
  const {position}=physics.state();
  assert.ok(position.x>10.1&&crest-position.y>.22,'MN168 clears the downhill flight');
 }finally{physics.free();}
});

test('the long park stair flight follows terrain at the reported pin and the YK4061 can drive off north',async()=>{
 const {terrain}=await loadStartTerrain(findLocation('stryiskyi-park'));
 const {overlay}=await loadOsmOverlay(terrain,{cacheDir:path.join(os.tmpdir(),'rover-no-park-cache'),fetcher:()=>assert.fail('expected a bundled snapshot')});
 const [x,z]=terrainProjection(terrain.home)(49.8288505,24.0282558);
 const ground=terrainHeight(terrain,x,z);
 const physics=await Physics.create('yk4061',true,terrain,overlay);
 try{
  physics.step(.01,0,0);
  const ray=new R.Ray({x,y:ground+2,z},{x:0,y:-1,z:0});
  const hit=physics.world.castRay(ray,3,true);
  assert.ok(hit&&hit.timeOfImpact>1.7,'fitted stair must not create an oversized ledge at the pin');
  physics.body.setTranslation({x,y:ground+2-hit.timeOfImpact+physics.spawnHeight(),z},true);
  physics.body.setRotation({x:0,y:0,z:0,w:1},true);
  for(let i=0;i<550;i++)physics.step(.01,i<50?0:1,0);
  assert.ok(physics.state().position.x>x+1,'YK4061 leaves the reported pin toward the lower path');
 }finally{physics.free();}
});
