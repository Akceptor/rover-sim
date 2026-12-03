import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {processOsm,overlayKey,geographicBounds,OSM_SCHEMA} from './osm.js';
import {validBarrierFields} from './osm-barriers.js';
import {validLandcoverFields} from './osm-landcover.js';
import {validWaterFields} from './osm-water.js';
import {hasOsmFeatures} from './osm-features.js';
import {validRoadTags} from './road-materials.js';
import {validStreetNodes} from './osm-streets.js';
import {validFurniture} from './osm-furniture.js';
import {validBuildingTags} from './osm-buildings.js';
const root=fileURLToPath(new URL('..',import.meta.url));
function overpassError(status){
 if(status===406)return 'Overpass access rejected (406); check endpoint access and application identification';
 if(status===429)return 'Overpass rate limited (429); wait at least 30 seconds before retrying';
 if([502,503,504].includes(status))return `Overpass temporarily unavailable (${status}); retry later`;
 return `Overpass HTTP ${status}`;
}
export function overpassQuery(t){const box=geographicBounds(t).join(',');return `[out:json][timeout:25];(way[building](${box});way["building:part"](${box});relation["building:part"][type=multipolygon](${box});relation[building][type=multipolygon](${box});way[highway](${box});wr["area:highway"~"^(pedestrian|footway|path|cycleway)$"](${box});relation[highway~"^(pedestrian|footway|path|cycleway)$"][type=multipolygon](${box});node[kerb~"^(lowered|flush)$"](${box});node[amenity=bench](${box});node[highway~"^(crossing|street_lamp)$"](${box});nwr[landuse~"^(forest|grass|meadow|farmland|reservoir|basin)$"](${box});nwr[natural~"^(wood|scrub|grassland|water)$"](${box});nwr[waterway~"^(riverbank|river|stream|canal|drain|ditch)$"](${box});node[natural=tree](${box});way[natural=tree_row](${box});node[barrier~"^(gate|lift_gate|entrance|bollard|block)$"](${box});way[barrier~"^(wall|retaining_wall|fence|gate|lift_gate|entrance)$"](${box}););(._;>;);out body;`;}
export function validateOsmOverlay(o,t,{defaultHeight=6}={}){
 const key=overlayKey(t,OSM_SCHEMA,defaultHeight);
 if(o?.version!==OSM_SCHEMA||o.key!==key||!Array.isArray(o.buildings)||!Array.isArray(o.roads))throw Error('Invalid OSM cache');
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e7);
 const ring=r=>Array.isArray(r)&&r.length>=3&&r.every(point);
 if(!o.buildings.every(b=>typeof b.id==='string'&&ring(b.outer)&&Array.isArray(b.holes)&&b.holes.every(ring)&&Number.isFinite(b.height)&&b.height>0&&b.height<=500)||!o.roads.every(r=>typeof r.id==='string'&&Array.isArray(r.points)&&r.points.length>=2&&r.points.every(point)&&Number.isFinite(r.width)&&r.width>0&&r.width<=500&&typeof r.paved==='boolean'))throw Error('Invalid OSM cache geometry');
 if(!validBarrierFields(o))throw Error('Invalid OSM cache barriers');
 if(!validWaterFields(o))throw Error('Invalid OSM cache water');
 if(!validLandcoverFields(o))throw Error('Invalid OSM cache landcover/trees');
 if(!o.buildings.every(b=>validBuildingTags(b,point)))throw Error('Invalid OSM cache building tags');
 if(o.plazas!==undefined&&(!Array.isArray(o.plazas)||!o.plazas.every(p=>p&&typeof p.id==='string'&&ring(p.outer)&&Array.isArray(p.holes)&&p.holes.every(ring)&&typeof p.paved==='boolean'&&validRoadTags(p))))throw Error('Invalid OSM cache pedestrian areas');
 if(!o.roads.every(validRoadTags))throw Error('Invalid OSM cache road tags');
 if(!validStreetNodes(o.streets,point))throw Error('Invalid OSM cache street details');
 if(!validFurniture(o.furniture,point))throw Error('Invalid OSM cache furniture');
 return o;
}

export async function loadOsmOverlay(t,{cacheDir=path.join(root,'.run/osm-cache'),bundledDir=path.join(root,'assets/osm'),endpoint='https://overpass-api.de/api/interpreter',fetcher=fetch,signal,timeoutMs=30000,defaultHeight=6,refreshStreetDetails=false,refreshFurniture=false}={}){
 const key=overlayKey(t,OSM_SCHEMA,defaultHeight),hash=createHash('sha256').update(key).digest('hex'),file=path.join(cacheDir,`${hash}.json`);
 const valid=o=>validateOsmOverlay(o,t,{defaultHeight});
 const result=(overlay,cached,bundled=false)=>({overlay,cached,bundled,status:hasOsmFeatures(overlay)?'ready':'empty'});
 // A user-refreshed cache takes precedence over the repository snapshot.
 for(const [candidate,bundled]of [[file,false],...(bundledDir?[[path.join(bundledDir,`${hash}.json`),true]]:[])]){
  try{
   signal?.throwIfAborted();
   const cached=valid(JSON.parse(await fs.readFile(candidate,'utf8')));
   if((!refreshStreetDetails||cached.streets&&cached.plazas)&&(!refreshFurniture||cached.furniture))return result(cached,true,bundled);
  }catch(error){if(signal?.aborted)throw error;}
 }
 let temp;
 try{
  signal?.throwIfAborted();
  const response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'RoverSim/0.1.0 (+https://github.com/Akceptor/rover-sim)'},body:new URLSearchParams({data:overpassQuery(t)}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs)});
  if(!response.ok)throw Error(overpassError(response.status));
  const overlay=valid(processOsm(await response.json(),t,{defaultHeight}));signal?.throwIfAborted();
  await fs.mkdir(cacheDir,{recursive:true});temp=`${file}.${randomUUID()}.tmp`;await fs.writeFile(temp,JSON.stringify(overlay)+'\n');await fs.rename(temp,file);return result(overlay,false);
 }catch(error){if(signal?.aborted)throw error;return {overlay:null,cached:false,status:'error',message:error.message};}
 finally{if(temp)await fs.rm(temp,{force:true});}
}
