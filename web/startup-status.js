const terrainStages={
 cache:'Checking bundled terrain and the local cache…',
 elevation:'Downloading elevation data…',
 imagery:'Downloading satellite imagery…',
 osm:'Loading OpenStreetMap features…',
 world:'Preparing terrain and physics…'
};

function currentStage(state,online){
 const {startTerrain:terrain,vehicleStatus:vehicle,osm}=state;
 if(!online)return ['offline','Backend offline. Start the simulator or wait for it to reconnect.'];
 if(terrain?.status==='selecting')return ['select','Choose a start on the map or from the list, then select Load location.'];
 if(terrain?.status==='loading')return [terrain.stage??'loading',terrainStages[terrain.stage]??'Loading terrain…'];
 if(terrain?.status==='error')return ['terrain-error','Terrain load failed. Check the terrain details below.'];
 if(terrain?.status==='restart')return ['terrain-restart','Restart Rover in Mission Planner to apply the selected start.'];
 if(terrain?.status==='waiting'||terrain?.status==='verifying')
  return ['gps','Waiting for fresh GPS and disarmed telemetry. Start Rover and keep it disarmed.'];
 if(osm?.status==='loading'&&osm.hold)return ['osm','Loading OpenStreetMap features…'];
 if(vehicle?.status==='restart')return ['vehicle-restart',vehicle.message];
 if(vehicle?.stage==='outputs'){
  if(vehicle.status==='error')return ['output-error',vehicle.message];
  if(!state.autopilot?.connected)return ['telemetry','Waiting for MAVLink telemetry to verify servo outputs. Check the SITL telemetry connection.'];
  return ['outputs','Verifying saved SITL servo functions and calibration…'];
 }
 if(vehicle?.status==='loading'||vehicle?.status==='error')return [vehicle.status,vehicle.message];
 if(state.mode==='sitl'&&!state.connected)
  return ['sitl',state.resetPending?'Restart Rover in SITL to resume.':'Waiting for SITL actuator packets. Start Rover with the simulator JSON backend.'];
 if(state.water?.controlsDisabled)return ['water','Driving disabled after water ingress. Follow the reset instructions above.'];
 if(state.running)return ['running',osm?.status==='error'?'Physics running. Use Retry OSM to fetch map features.':'Physics running.'];
 return ['paused','Physics stopped. Select Start physics to drive.'];
}

export function bindStartupStatus(status,elapsed,details){
 let previousStage,startedAt;
 return (state,online,now)=>{
  const [stage,message]=currentStage(state,online);
  const identity=`${state.worldRevision}:${state.vehicleRevision}:${stage}`;
  if(identity!==previousStage){previousStage=identity;startedAt=now;}
  if(status.textContent!==message)status.textContent=message;
  const timed=['cache','elevation','imagery','osm','world','gps','outputs','telemetry','sitl','loading'].includes(stage);
  elapsed.hidden=!timed;
  if(timed){
   const seconds=Math.floor((now-startedAt)/1000);
   const label=seconds<60?`${seconds}s`:`${Math.floor(seconds/60)}m ${seconds%60}s`;
   if(elapsed.textContent!==label)elapsed.textContent=label;
  }
  const terrain=state.startTerrain;
  const sources=[];
  if(terrain?.cached!==undefined)sources.push(terrain.cached?'Terrain from bundled or cached data':'Terrain downloaded');
  if(terrain?.imagery!==undefined)sources.push(terrain.imagery?'Satellite imagery':'Procedural ground colour');
  if(state.osm?.cached&&terrain?.status!=='loading')sources.push('Cached OpenStreetMap');
  const sourceText=sources.join(' · ');
  details.hidden=!sourceText;
  if(details.textContent!==sourceText)details.textContent=sourceText;
 };
}
