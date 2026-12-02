import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindStartupStatus} from '../web/startup-status.js';

test('drive readiness reports download stages, resets the timer, and shows offline sources',()=>{
 const status={},elapsed={},details={};
 const update=bindStartupStatus(status,elapsed,details);
 const state={mode:'standalone',worldRevision:1,startTerrain:{status:'loading',stage:'elevation'}};
 update(state,true,100);
 update(state,true,2100);
 assert.match(status.textContent,/elevation/);
 assert.equal(elapsed.textContent,'2s');
 state.startTerrain.stage='imagery';
 update(state,true,2200);
 assert.match(status.textContent,/satellite imagery/);
 assert.equal(elapsed.textContent,'0s');
 state.startTerrain={status:'ready',cached:true,imagery:false};
 state.osm={status:'ready',cached:true};
 state.running=true;
 update(state,true,3000);
 assert.equal(status.textContent,'Physics running.');
 assert.equal(elapsed.hidden,true);
 assert.match(details.textContent,/bundled or cached data.*Procedural ground colour.*Cached OpenStreetMap/);
 update(state,false,6000);
 assert.match(status.textContent,/Backend offline/);
});

test('drive readiness distinguishes GPS, MAVLink telemetry, and servo verification',()=>{
 const status={};
 const update=bindStartupStatus(status,{},{});
 const state={mode:'sitl',connected:true,startTerrain:{status:'verifying'}};
 update(state,true,0);
 assert.match(status.textContent,/fresh GPS and disarmed telemetry/);
 state.startTerrain.status='ready';
 state.vehicleStatus={status:'loading',stage:'outputs'};
 update(state,true,1000);
 assert.match(status.textContent,/Waiting for MAVLink telemetry/);
 state.autopilot={connected:true};
 update(state,true,2000);
 assert.match(status.textContent,/Verifying saved SITL servo functions/);
 state.vehicleStatus={status:'error',stage:'outputs',message:'Correct SERVO2_FUNCTION in Mission Planner.'};
 update(state,true,3000);
 assert.equal(status.textContent,state.vehicleStatus.message);
});
