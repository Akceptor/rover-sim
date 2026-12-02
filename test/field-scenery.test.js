import {test} from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {Physics} from '../src/physics.js';
import {resolveVehicle} from '../src/vehicles.js';
import {terrainObjects} from '../src/terrain.js';
import {overlayOccupies} from '../src/osm-footprints.js';
import {terrain} from './fixtures/osm.js';

test('hay bales are deterministic, stay off mapped roads and use round colliders',async()=>{
 const overlay={buildings:[],landcover:[{id:'field',kind:'farmland',outer:[[10,10],[45,10],[45,45],[10,45]],holes:[]}],
  roads:[{id:'farm-track',width:3,paved:false,points:[[15,0],[15,60]]}]};
 const bales=()=>terrainObjects(terrain,overlay).filter(o=>o.kind==='hay-bale');
 const objects=bales();
 assert.ok(objects.length&&objects.length<=4);
 assert.deepEqual(bales(),objects);
 assert.ok(objects.every(({position:[x,,z]})=>!overlayOccupies(overlay,x,z,1.3)));
 const sim=await Physics.create(resolveVehicle('mn168'),true,terrain,overlay);
 try{
  sim.step(.005,0,0);
  const {position:[x,y,z],size}=objects[0];
  const hit=sim.world.castRay(new R.Ray({x,y:y+2,z},{x:0,y:-1,z:0}),3,true);
  assert.equal(hit?.collider.shapeType(),R.ShapeType.Cylinder);
  assert.ok(Math.abs(hit.timeOfImpact-(2-size[1]/2))<.001);
 }finally{sim.free();}
});
