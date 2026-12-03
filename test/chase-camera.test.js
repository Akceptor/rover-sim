import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Euler,Group,PerspectiveCamera,Quaternion,Vector3} from 'three';
import {createChaseCamera} from '../web/chase-camera.js';

const vehicle={length:.5,width:.25};
const upright=new Quaternion();

test('chase framing ignores chassis pitch and roll and filters height jitter',()=>{
 const camera=new PerspectiveCamera(),follow=createChaseCamera(camera);
 const position=new Vector3(0,.15,0);
 follow.update(position,upright,vehicle,1/60,1);
 const originalPosition=camera.position.clone(),originalAim=camera.quaternion.clone();
 const tilted=new Quaternion().setFromEuler(new Euler(.45,0,-.55,'ZYX'));
 for(let i=0;i<60;i++)follow.update(position,tilted,vehicle,1/60,1+i/60);
 assert.ok(camera.position.distanceTo(originalPosition)<1e-8);
 assert.ok(camera.quaternion.angleTo(originalAim)<1e-7);
 position.y+=.15;
 follow.update(position,upright,vehicle,1/60,2);
 assert.ok(camera.position.y-originalPosition.y<.02);
});

test('chase tracking is frame-rate independent and snaps on simulator reset',()=>{
 const track=rate=>{
  const camera=new PerspectiveCamera(),follow=createChaseCamera(camera);
  follow.update(new Vector3(),upright,vehicle,1/rate,1);
  const after=new Vector3(1,.15,0);
  const turn=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2);
  for(let i=1;i<=rate;i++)follow.update(after,turn,vehicle,1/rate,1+i/rate);
  const tracked=camera.position.clone();
  follow.update(new Vector3(),upright,vehicle,1/rate,0);
  assert.deepEqual(camera.position.toArray(),[-1.8,1.05,.5]);
  return tracked;
 };
 assert.ok(track(30).distanceTo(track(120))<1e-8);
});

test('the chased model shares the camera anchor and damps chassis rotation',()=>{
 const camera=new PerspectiveCamera(),follow=createChaseCamera(camera),model=new Group();
 const position=new Vector3(0,.15,0),bump=new Quaternion().setFromEuler(new Euler(.2,0,.2,'ZYX'));
 follow.update(position,upright,vehicle,1/60,1,model);
 const offset=camera.position.clone().sub(model.position);
 position.y+=.1;
 const wheelBlend=follow.update(position,bump,vehicle,1/60,1.05,model);
 assert.ok(camera.position.clone().sub(model.position).distanceTo(offset)<1e-8);
 assert.ok(Math.abs(model.position.y-.15)<.02);
 assert.ok(model.quaternion.angleTo(upright)<bump.angleTo(upright)*.2);
 assert.ok(wheelBlend>0&&wheelBlend<1);
 assert.equal(follow.update(position,bump,vehicle,1/60,0,model),1);
 assert.deepEqual(model.position.toArray(),position.toArray());
 assert.ok(model.quaternion.angleTo(bump)<1e-7);
});
