import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openAxleForces,stepLockedAxle} from '../src/drivetrain.js';
const close=(a,b)=>{assert.equal(a.length,2);a.forEach((x,i)=>{assert.ok(Number.isFinite(x));assert.ok(Math.abs(x-b[i])<1e-9,`${a} != ${b}`);});};
test('open axle sends equal torque, limited by the weaker wheel',()=>{
 close(openAxleForces(4,[10,10]),[2,2]);
 close(openAxleForces(4,[0,10]),[0,0]);
 close(openAxleForces(4,[1,10]),[1,1]);
 close(openAxleForces(-4,[1,10]),[-1,-1]);
});
test('a stopped tire with grip slows the shared axle and an unloaded tire supplies no force',()=>{
 const motor={motor:4,brake:0,limit:1.2,mass:.15,dt:.005};
 const unloaded={speed:0,capacity:0},held={speed:0,capacity:28};
 const settle=contact=>{
  let state={speed:0};
  for(let i=0;i<200;i++)state=stepLockedAxle(state.speed,[contact,unloaded],motor);
  return state;
 };
 const free=settle(unloaded),loaded=settle(held);
 assert.ok(free.speed>1);
 assert.ok(loaded.speed<.05&&loaded.forces[0]>3.5);
 assert.equal(loaded.forces[1],0);
 const slipping=stepLockedAxle(0,[held,unloaded],{...motor,motor:1000});
 assert.equal(slipping.forces[0],28,'motor can break traction at the held tire');
});
