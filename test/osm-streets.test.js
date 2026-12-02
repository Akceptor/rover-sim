import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {overlayGeometry,processOsm} from '../src/osm.js';
import {loadOsmOverlay,overpassQuery,validateOsmOverlay} from '../src/osm-cache.js';
import {hasOsmFeatures} from '../src/osm-features.js';
import {terrainHeight} from '../src/terrain.js';
import {osm,terrain as flatTerrain} from './fixtures/osm.js';

test('street lamps and marked crossings survive OSM processing and drape over slopes',()=>{
 const terrain={...flatTerrain,heights:flatTerrain.heights.map((_,i)=>(Math.floor(i/33)-16)*(i%33-16)*.02)};
 const input=structuredClone(osm);
 input.elements.find(e=>e.id===32&&e.type==='node').tags={highway:'crossing','crossing:markings':'zebra'};
 input.elements.find(e=>e.id===31&&e.type==='node').tags={highway:'crossing',crossing:'unmarked'};
 input.elements.find(e=>e.id===34&&e.type==='node').tags={highway:'crossing',crossing:'marked','crossing:markings':'no'};
 input.elements.push({type:'node',id:500,lat:0,lon:.00004,tags:{highway:'street_lamp'}});
 assert.match(overpassQuery(terrain),/node\[highway~"\^\(crossing\|street_lamp\)\$"\]/);
 const overlay=validateOsmOverlay(processOsm(input,terrain),terrain);
 assert.deepEqual(overlay.streets.crossings,[[0,0]]);
 assert.equal(overlay.streets.lamps.length,1);
 const {crossings,lamps}=overlayGeometry(overlay,terrain).streets;
 assert.equal(crossings.length,1);
 assert.equal(lamps.length,1);
 const [lx,ly,lz]=lamps[0];
 assert.equal(ly,terrainHeight(terrain,lx,lz));
 for(let i=0;i<crossings[0].length;i+=3){
  const [x,y,z]=crossings[0].slice(i,i+3);
  assert.ok(Math.abs(x)<=1.051&&Math.abs(z)<2.5);
  assert.ok(Math.abs(y-terrainHeight(terrain,x,z)-.044)<1e-8);
 }
 assert.equal(hasOsmFeatures({streets:{lamps:[[0,1]],crossings:[]}}),true);
 assert.throws(()=>validateOsmOverlay({...overlay,streets:{lamps:[[0,null]],crossings:[]}},terrain),/street details/);
 delete overlay.streets;
 assert.deepEqual(overlayGeometry(validateOsmOverlay(overlay,terrain),terrain).streets,{crossings:[],lamps:[]});
});

test('legacy street data refreshes on demand while offline loads keep using the cache',async()=>{
 const cacheDir=await fs.mkdtemp(path.join(os.tmpdir(),'osm-streets-'));
 try{
  const legacy=processOsm(osm,flatTerrain);
  delete legacy.streets;
  const hash=createHash('sha256').update(legacy.key).digest('hex');
  await fs.writeFile(path.join(cacheDir,`${hash}.json`),JSON.stringify(legacy));
  let fetches=0;
  const fetcher=async()=>{fetches++;return Response.json(osm);};
  const options={cacheDir,bundledDir:null,fetcher};
  assert.equal((await loadOsmOverlay(flatTerrain,options)).cached,true);
  assert.equal(fetches,0);
  const result=await loadOsmOverlay(flatTerrain,{...options,refreshStreetDetails:true});
  assert.equal(result.cached,false);
  assert.deepEqual(result.overlay.streets,{crossings:[],lamps:[]});
  assert.equal((await loadOsmOverlay(flatTerrain,{...options,refreshStreetDetails:true})).cached,true);
  assert.equal(fetches,1);
 }finally{await fs.rm(cacheDir,{recursive:true,force:true});}
});
