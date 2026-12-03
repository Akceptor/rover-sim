import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {mapData,mapPosition} from '../src/map-data.js';
import {processOsm} from '../src/osm.js';
import {overpassQuery,validateOsmOverlay} from '../src/osm-cache.js';
import {hasOsmFeatures} from '../src/osm-features.js';
import {terrainObjects} from '../src/terrain.js';
import {Physics} from '../src/physics.js';

const terrain={version:1,name:'Flat fixture',size:3,spacing:10,heights:Array(9).fill(0),home:{lat:50,lon:30,alt:0},attribution:'Fixture'};
const node=(id,x,z,tags)=>({type:'node',id,...mapPosition(terrain.home,{x,z}),tags});
const way=(id,nodes,tags)=>({type:'way',id,nodes,tags});
const overlay=processOsm({elements:[
 node(1,1.4,0,{amenity:'bench',direction:'N',backrest:'no'}),
 node(2,1,-4),node(3,3,-4),node(4,6,-4),node(5,8,-4),
 way(10,[2,3],{highway:'steps',step_count:'5',incline:'up'}),
 way(11,[3,4],{highway:'footway',bridge:'yes',width:'1.2'}),
 way(12,[4,5],{highway:'steps',step_count:'5',incline:'down'}),
 way(13,[2,5],{highway:'primary',bridge:'yes'}),
]},terrain);

test('OSM benches and pedestrian ways survive cache validation and appear on the map',()=>{
 assert.match(overpassQuery(terrain),/node\[amenity=bench\]/);
 assert.ok(hasOsmFeatures(validateOsmOverlay(overlay,terrain)));
 const map=mapData(terrain,overlay);
 assert.deepEqual([map.benches.length,map.stairs.length,map.bridges.length],[1,2,1]);
 assert.throws(()=>validateOsmOverlay({...overlay,furniture:{...overlay.furniture,benches:[{point:[0,0]}]}},terrain),/furniture/);
});

test('rover fits between bench legs and stair treads meet a solid bridge deck',async()=>{
 const objects=terrainObjects(terrain,overlay);
 const stairs=objects.filter(o=>o.kind==='stair-tread');
 assert.equal(stairs.length,10);
 assert.ok(stairs.slice(0,5).every((step,i)=>Math.abs(step.position[1]+step.size[1]/2-(i+1)*.13)<1e-5));
 assert.ok(!objects.some(o=>o.kind==='bench-back'));
 const physics=await Physics.create('mn168',true,terrain,overlay);
 try{
  for(let i=0;i<350;i++)physics.step(.01,.65,0);
  assert.ok(physics.state().position.x>1.8);
  const ray=(x,z)=>physics.world.castRay(new R.Ray({x,y:2,z},{x:0,y:-1,z:0}),3,true);
  assert.ok(ray(4.5,-4).timeOfImpact<1.35);
  assert.ok(Math.abs(ray(1.4,0).timeOfImpact-1.5)<.01);
 }finally{physics.free();}
});
