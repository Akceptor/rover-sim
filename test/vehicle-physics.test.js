import {test} from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {Physics} from '../src/physics.js';
import {resolveVehicle} from '../src/vehicles.js';
import {rotate} from '../src/frames.js';
const run=(p,seconds,t=0,s=0,tracks)=>{for(let i=0;i<seconds*100;i++)p.step(.01,t,s,tracks);return p.state();};
const using=async(id,fn)=>{const p=await Physics.create(resolveVehicle(id),false);try{run(p,2);await fn(p);}finally{p.free();}};

test('deadband, gradual start, neutral stop and brake-before-reverse',async()=>using('mn168',p=>{
 const origin=p.state().position.x;run(p,1,.02);assert.ok(Math.abs(p.state().position.x-origin)<.015);
 p.step(.01,1,0);assert.ok(p.state().driveDemand[0]>.0&&p.state().driveDemand[0]<.05);
 run(p,2,.4);assert.ok(p.state().speed>.12);const speed=p.state().speed;
 p.step(.01,-1,0);assert.equal(p.state().driveDemand[0],0);assert.ok(p.state().speed<speed+.01);
 run(p,3,-.5);assert.ok(p.state().speed<-.15);run(p,2);assert.ok(Math.abs(p.state().speed)<.04);
 p.reset();assert.deepEqual(p.state().driveDemand,[0]);
}));
test('uphill throttle builds drive torque even when the rover initially rolls downhill',async()=>{
 for(const [id,degrees] of [['mn168',15],['mn168',20],['heavy-crawler',5],['tracked-crawler',10]]){
  const size=21,grade=Math.tan(degrees*Math.PI/180);
  const terrain={version:1,name:'Uphill fixture',size,spacing:1,home:{lat:50,lon:30,alt:0},attribution:'Test',
   heights:Array.from({length:size*size},(_,i)=>(Math.floor(i/size)-(size-1)/2)*grade)};
  const p=await Physics.create(resolveVehicle(id),false,terrain);
  try{
   const start=run(p,1).position;
   const end=run(p,5,1);
   assert.ok(end.position.x-start.x>.5,`${id} must climb ${degrees}° from rest`);
   assert.ok(end.speed>.15,`${id} must sustain the climb at ${degrees}°`);
   assert.ok(end.driveDemand.every(value=>value===1),`${id} must reach full demand`);
  }finally{p.free();}
 }
});

test('all three 4WD crawlers sustain a straight climb on a dry 40 degree ramp',async()=>{
 const pitch=40*Math.PI/180;
 const rotation={x:0,y:0,z:Math.sin(pitch/2),w:Math.cos(pitch/2)};
 for(const profile of ['mn168','heavy-crawler','yk4061'])await using(profile,p=>{
  p.world.createCollider(R.ColliderDesc.cuboid(5,.1,2).setTranslation(0,5,0).setRotation(rotation));
  p.body.setRotation(rotation,true);
  p.body.setTranslation({x:0,y:5+(.1+p.spawnHeight())/Math.cos(pitch),z:0},true);
  const start=run(p,.5).position;
  const end=run(p,6.5,1);
  assert.ok(end.position.x-start.x>.5&&end.position.y-start.y>.4,`${profile} gains elevation`);
  assert.ok(end.speed>.25&&end.wheels.every(w=>w.contact),`${profile} holds speed and traction`);
 });
});
test('wheeled front steering and profile dimensions follow state and real mass',async()=>using('heavy-crawler',p=>{
 const s=run(p,3,.5,.5);assert.ok(s.position.z>.1);assert.ok(s.heading>10&&s.heading<150);
 assert.equal(s.wheels.length,4);assert.equal(s.wheels[0].x,p.c.wheelbase/2);assert.ok(Math.abs(p.steerAngle+p.c.maxSteer*.5)<1e-6);assert.ok(s.wheels[0].steering<0&&s.wheels[1].steering<s.wheels[0].steering);assert.equal(s.wheels[2].steering,0);assert.ok(Math.abs(p.body.mass()-p.c.mass)<1e-4);
}));
test('tracked independent outputs drive straight, turn gradually and pivot in place',async()=>using('tracked-crawler',p=>{
 let s=run(p,3,0,0,{left:.5,right:.5});assert.ok(s.position.x>.35);assert.ok(Math.abs(s.position.z)<.05);assert.ok(Math.abs(s.heading)<2||s.heading>358);
 p.reset();run(p,2);s=run(p,3,0,0,{left:.65,right:.3});assert.ok(s.heading>5&&s.heading<160);assert.ok(s.position.z>.05);
 p.reset();run(p,2);s=run(p,3,0,0,{left:.6,right:-.6});assert.ok(Math.abs(s.rotation.y)>.2);assert.ok(Math.hypot(s.position.x,s.position.z)<.12);assert.equal(s.tracks.length,2);assert.ok(s.tracks[0].distance*s.tracks[1].distance<0);
}));
test('no ground contact contributes no propulsion for either drivetrain',async()=>{
 for(const id of ['mn168','tracked-crawler'])await using(id,p=>{p.body.setTranslation({x:0,y:8,z:0},true);p.body.setLinvel({x:0,y:0,z:0},true);const s=run(p,.3,1,0);assert.ok(Math.abs(s.position.x)<.015);assert.ok(s.wheels.every(w=>!w.contact));assert.ok((s.tracks??[]).every(t=>t.contacts.every(c=>!c.contact)));});
});
test('small step, rock and slope stay finite with bounded support and partial track contact',async()=>{
 for(const id of ['mn168','heavy-crawler','tracked-crawler'])await using(id,p=>{
  p.world.createCollider(R.ColliderDesc.cuboid(.25,.008,1).setTranslation(.8,.008,0));
  p.world.createCollider(R.ColliderDesc.ball(.025).setTranslation(1.4,.005,-.12));
  p.world.createCollider(R.ColliderDesc.cuboid(.6,.03,.65).setTranslation(2.3,.07,0).setRotation({x:0,y:0,z:Math.sin(.05),w:Math.cos(.05)}));
  const s=run(p,7,.7,0);assert.ok(s.position.x>1.4,`${id} stopped at ${s.position.x}`);assert.ok(s.position.y>0&&s.position.y<.7);assert.ok(Object.values(s.velocity).every(Number.isFinite));
  if(id==='tracked-crawler'){
   p.reset();p.body.setTranslation({x:0,y:.3,z:0},true);
   p.world.createCollider(R.ColliderDesc.cuboid(.14,.12,.07).setTranslation(.1,.12,-p.c.track/2));
   const partial=run(p,.5);const contacts=partial.tracks.flatMap(t=>t.contacts);assert.ok(contacts.some(c=>c.contact));assert.ok(contacts.some(c=>!c.contact));
   assert.ok(contacts.every(c=>c.normalForce>=0&&c.normalForce<=p.c.suspensionTuning.maxForce));
  }
 });
});

test('neutral track resistance does not overshoot through zero at tiny speeds',async()=>using('tracked-crawler',p=>{
 p.body.setLinvel({x:.0001,y:0,z:0},true);p.step(.005,0,0);assert.ok(p.state().speed>=-.00001,`neutral reversed to ${p.state().speed}`);
}));
test('tracked spawn follows track radius, and multi-ray prototype crosses the ray-limited step',async()=>{
 const custom=resolveVehicle({profile:'tracked-crawler',trackGeometry:{radius:.09}}),track=await Physics.create(custom,false);
 try{assert.equal(track.spawnHeight(),custom.suspension+.09);}finally{track.free();}
 for(const model of ['ray','multi-ray']){
  const p=await Physics.create({profile:'mn168',wheelRadius:.05,engineForce:2.25,contactModel:model},false);
  try{run(p,2);p.world.createCollider(R.ColliderDesc.cuboid(.25,.012,1).setTranslation(.8,.012,0));const s=run(p,7,.7);assert.ok(s.position.y>.05&&s.position.y<.3);assert.ok(model==='ray'?s.position.x<1:s.position.x>2,`${model}: ${s.position.x}`);}finally{p.free();}
 }
});

const rearSlip=p=>{const q=p.body.rotation(),com=p.body.worldCom(),at={x:com.x+rotate(q,{x:-p.c.wheelbase/2,y:0,z:0}).x,y:com.y,z:com.z+rotate(q,{x:-p.c.wheelbase/2,y:0,z:0}).z},v=p.body.velocityAtPoint(at),r=rotate(q,{x:0,y:0,z:1}),f=rotate(q,{x:1,y:0,z:0});return Math.atan2(Math.abs(v.x*r.x+v.y*r.y+v.z*r.z),Math.abs(v.x*f.x+v.y*f.y+v.z*f.z))*180/Math.PI;};
test('full-throttle full-lock turn keeps rear-axle slip small',async()=>{
 for(const id of ['mn168','heavy-crawler'])await using(id,p=>{
  run(p,2,1,0);let heading=p.state().heading,max=0,turn=0;
  for(let i=0;i<400;i++){
   p.step(.01,1,1);
   const next=p.state().heading;
   turn+=((next-heading+540)%360)-180;heading=next;
   if(i>=200)max=Math.max(max,rearSlip(p));
  }
  const s=p.state(),d=Math.abs(turn);
  console.log(id,'max rear slip',max.toFixed(2));
  assert.ok(max<5,`${id} rear slip ${max}`);assert.ok(d>20,`${id} heading change ${d}`);
  assert.ok(rotate(p.body.rotation(),{x:0,y:1,z:0}).y>.9);
 });
});
test('steady turn radius matches kinematic radius within 30%',async()=>using('mn168',p=>{
 run(p,2,.5,.5);run(p,3,.5,.5);const s=run(p,.5,.5,.5),w=p.body.angvel(),yaw=Math.abs(w.y),v=Math.hypot(s.velocity.x,s.velocity.z),r=v/yaw,k=p.c.wheelbase/Math.tan(.5*p.c.maxSteer);
 console.log('radius',r.toFixed(3),'kinematic',k.toFixed(3));
 assert.ok(Math.abs(r-k)/k<.3,`radius ${r} vs ${k}`);
}));
test('parked on a 15 degree side slope does not drift',async()=>{
 const p=await Physics.create(resolveVehicle('mn168'),false);
 try{
  const a=15*Math.PI/180;p.world.createCollider(R.ColliderDesc.cuboid(3,.05,3).setTranslation(0,1,0).setRotation({x:Math.sin(a/2),y:0,z:0,w:Math.cos(a/2)}));
  p.body.setTranslation({x:0,y:1.15,z:0},true);run(p,2);assert.ok(p.state().wheels.every(w=>w.contact));const z0=p.state().position;run(p,10);const z1=p.state().position,d=Math.hypot(z1.x-z0.x,z1.z-z0.z);
  console.log('slope drift',d.toFixed(4));assert.ok(d<.02,`drift ${d}`);
 }finally{p.free();}
});
const wheeled=async(patch,fn)=>{const p=await Physics.create(resolveVehicle({profile:'mn168',...patch}),false);try{run(p,2);await fn(p);}finally{p.free();}};
test('steering slews at steerRate',async()=>using('mn168',p=>{
 p.step(.01,0,1);assert.ok(Math.abs(p.steerAngle)<=6*.01+1e-6,`${p.steerAngle}`);
 run(p,.19,0,1);assert.ok(Math.abs(Math.abs(p.steerAngle)-p.c.maxSteer)<1e-6);
 const a=p.steerAngle;run(p,.05,0,-1);assert.ok(Math.abs(p.steerAngle-a)<=6*.05+1e-6);assert.ok(Math.abs(p.steerAngle)<p.c.maxSteer);
 p.reset();assert.equal(p.steerAngle,0);
}));
test('ackermann inner wheel turns more',async()=>{
 await using('mn168',p=>{const s=run(p,.5,0,.5),[l,r]=s.wheels,t=.5*p.c.maxSteer;
  assert.ok(Math.abs(r.steering)>Math.abs(l.steering));for(const w of [l,r])assert.ok(Math.abs(Math.abs(w.steering)-t)<.25*t,`${w.steering}`);
  assert.equal(run(p,.3,0,0).wheels[0].steering,0);});
 await wheeled({ackermannFactor:0},p=>{const [l,r]=run(p,.5,0,.5).wheels;assert.ok(Math.abs(l.steering-r.steering)<1e-6);});
 await using('mn168',p=>{p.reset();const [l,r]=run(p,.2,0,0).wheels;assert.equal(l.steering,0);assert.equal(r.steering,0);});
});
test('ackermann turn radius matches geometry',async()=>using('mn168',p=>{
 run(p,3,.3,.5);const s=run(p,.5,.3,.5),w=p.body.angvel(),r=Math.hypot(s.velocity.x,s.velocity.z)/Math.abs(w.y),k=p.c.wheelbase/Math.tan(.5*p.c.maxSteer);
 console.log('ackermann radius',r.toFixed(3),'geometry',k.toFixed(3));assert.ok(Math.abs(r-k)/k<.15,`radius ${r} vs ${k}`);
}));
const record=p=>{const out=Array.from({length:4},()=>[]);for(let g=0;g<4;g++)for(const i of p.wheelGroups[g]){const set=p.car.setWheelEngineForce.bind(p.car);p.car.setWheelEngineForce=(j,f)=>{if(j===i)out[g].push(f);set(j,f);};}return out;};
test('torqueSplit 0 sends no drive torque to the front axle',async()=>wheeled({torqueSplit:0,diff:{front:'open',rear:'locked'}},p=>{
 const f=record(p),x0=p.state().position.x;run(p,1,1,0);const s=run(p,1,1,0);
 assert.ok(f[0].every(x=>x===0)&&f[1].every(x=>x===0));assert.ok(f[2].some(x=>x>0));assert.ok(s.position.x-x0>.2);
}));
test('locked diff drives with a lifted wheel, open diff stalls that axle',async()=>{
 for(const [mode,moves] of [['locked',true],['open',false]])await wheeled({torqueSplit:1,diff:{front:mode,rear:'locked'}},p=>{
  p.world.createCollider(R.ColliderDesc.cuboid(.5,.025,.07).setTranslation(0,.025,-.13));p.world.createCollider(R.ColliderDesc.cuboid(.5,.06,.05).setTranslation(0,.06,0));
  p.body.setTranslation({x:0,y:.2,z:0},true);p.body.setRotation({x:0,y:0,z:0,w:1},true);p.body.setLinvel({x:0,y:0,z:0},true);run(p,2);
  const s=p.state();assert.ok(!s.wheels[1].contact&&s.wheels[0].contact,JSON.stringify(s.wheels.map(w=>w.contact)));
  const f=record(p),driven=run(p,1,1,0);const sum=f[0].reduce((a,b)=>a+Math.abs(b),0)+f[1].reduce((a,b)=>a+Math.abs(b),0);
  assert.ok(moves?sum>0:sum<1e-9,`${mode} ${sum}`);
  if(moves){
   assert.notEqual(driven.wheels[0].rotation,0);
   assert.equal(driven.wheels[0].rotation,driven.wheels[1].rotation,'the unloaded wheel follows the locked axle');
  }
 });
});
const startState=p=>{const s=p.state();return {position:{...s.position},velocity:{...s.velocity},driveDemand:[...s.driveDemand],steerAngle:p.steerAngle};};
test('applyTuning changes behaviour without disturbing state',async()=>using('mn168',p=>{
 run(p,1,1,.5);const before=startState(p),engine=p.c.engineForce,wheelbase=p.c.wheelbase;
 p.applyTuning({...p.c,engineForce:engine*3,mass:6,wheelbase:9});
 assert.deepEqual(startState(p),before);
 assert.equal(p.c.engineForce,engine*3);assert.equal(p.c.wheelbase,wheelbase);assert.ok(Math.abs(p.body.mass()-6)<1e-4);
}));
test('applyTuning engine force accelerates more than an untouched control',async()=>{
 const gain=async tune=>{const p=await Physics.create(resolveVehicle('mn168'),false);try{run(p,2);if(tune)p.applyTuning({...p.c,engineForce:p.c.engineForce*3,maxSpeed:20});return run(p,1,1,0).speed;}finally{p.free();}};
 const control=await gain(false),tuned=await gain(true);assert.ok(tuned>control*1.5,`${tuned} vs ${control}`);
});
test('applyTuning grip reaches Rapier',async()=>{
 const launch=async grip=>{const p=await Physics.create(resolveVehicle('mn168'),false);try{run(p,2);if(grip!==undefined)p.applyTuning({...p.c,suspensionTuning:{...p.c.suspensionTuning,grip}});return run(p,1,1,0).speed;}finally{p.free();}};
 const base=await launch(),slippery=await launch(.02);assert.ok(slippery<base*.5,`${slippery} vs ${base}`);
 const p=await Physics.create(resolveVehicle('mn168'),false);try{p.applyTuning({...p.c,suspensionTuning:{...p.c.suspensionTuning,grip:.1,stiffness:40,travel:.03}});const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} vs ${b}`);near(p.car.wheelFrictionSlip(0),.1);near(p.car.wheelMaxSuspensionTravel(0),.03);near(p.car.wheelSuspensionStiffness(0),40);}finally{p.free();}
});
