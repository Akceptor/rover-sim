import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Physics} from '../src/physics.js';
import {rotate} from '../src/frames.js';
import {resolveVehicle} from '../src/vehicles.js';

test('upside-down recovery preserves position, heading and time for wheels and tracks',async()=>{
 for(const profile of ['mn168','tracked-crawler']){
  const p=await Physics.create(resolveVehicle(profile),false);
  try{
   p.step(.01,0,0);
   assert.equal(p.recoverUpright(),false);
   const time=p.time,yaw=Math.PI/3;
   p.body.setTranslation({x:4,y:.1,z:-3},true);
   p.body.setRotation({x:Math.cos(yaw/2),y:0,z:Math.sin(yaw/2),w:0},true);
   p.body.setLinvel({x:2,y:0,z:1},true);
   p.body.setAngvel({x:3,y:0,z:0},true);
   assert.equal(p.recoverUpright(),true);
   const s=p.state(),up=rotate(s.rotation,{x:0,y:1,z:0});
   assert.equal(up.y,1);
   assert.ok(Math.abs(s.heading-60)<.001);
   assert.equal(s.position.x,4);
   assert.equal(s.position.z,-3);
   assert.ok(s.position.y>=p.spawnHeight());
   assert.equal(p.time,time);
   assert.deepEqual({...s.velocity},{x:0,y:0,z:0});
   assert.deepEqual({...p.body.angvel()},{x:0,y:0,z:0});
   for(let i=0;i<100;i++)p.step(.01,0,0);
   const settled=p.state();
   assert.ok(settled.wheels.some(w=>w.contact)||settled.tracks.some(t=>t.contacts.some(c=>c.normalForce>0)));
   assert.equal(p.recoverUpright(),false);
  }finally{p.free();}
 }
});
