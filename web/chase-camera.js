import {Quaternion,Vector3} from 'three';

export function createChaseCamera(camera){
 const anchor=new Vector3(),forward=new Vector3(),target=new Vector3(),lastPosition=new Vector3();
 const modelRotation=new Quaternion();
 let yaw=0,ready=false,lastTime;

 return {
  reset(){ready=false;},
  update(position,rotation,vehicle,dt,simTime,model){
   forward.set(1,0,0).applyQuaternion(rotation);
   const heading=Math.hypot(forward.x,forward.z)>.35?Math.atan2(forward.z,forward.x):yaw;
   const snap=!ready||simTime<lastTime||lastPosition.distanceToSquared(position)>4;
   const rotationBlend=snap?1:1-Math.exp(-7*dt);
   modelRotation.slerp(rotation,rotationBlend);
   if(snap){
    anchor.copy(position);
    yaw=heading;
    ready=true;
   }else{
    const horizontal=1-Math.exp(-9*dt),vertical=1-Math.exp(-5*dt);
    anchor.x+=(position.x-anchor.x)*horizontal;
    anchor.y+=(position.y-anchor.y)*vertical;
    anchor.z+=(position.z-anchor.z)*horizontal;
    const turn=heading-yaw;
    yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*rotationBlend;
   }
   lastPosition.copy(position);
   lastTime=simTime;

   const back=Math.max(1.8,vehicle.length*3),side=Math.max(.5,vehicle.width*1.5);
   const cos=Math.cos(yaw),sin=Math.sin(yaw);
   camera.position.set(anchor.x-back*cos-side*sin,anchor.y+Math.max(1.05,vehicle.length*1.5),anchor.z-back*sin+side*cos);
   target.copy(anchor);
   target.y+=.1;
   camera.lookAt(target);
   if(model){
    model.position.copy(anchor);
    model.quaternion.copy(modelRotation);
   }
   return snap?1:1-Math.exp(-10*dt);
  },
 };
}
