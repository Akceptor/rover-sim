import {Color} from 'three';
import {metres} from './osm-rings.js';

const roofShapes = new Set(['gabled', 'hipped', 'pyramidal', 'skillion']);
function colour(value) {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(normalized) || Object.hasOwn(Color.NAMES, normalized)) return normalized;
}

export function buildingTags(tags, height) {
  const minHeight = metres(tags.min_height) ?? Math.max(0, Number(tags['building:min_level']) * 3 || 0);
  const roofShape = roofShapes.has(tags['roof:shape']) ? tags['roof:shape'] : undefined;
  const roofHeight = metres(tags['roof:height']) ?? (Number(tags['roof:levels']) > 0 ? Number(tags['roof:levels']) * 3 : undefined);
  const wallColour = colour(tags['building:colour']), roofColour = colour(tags['roof:colour']);
  return {
    ...(minHeight > 0 && minHeight < height ? {minHeight} : {}),
    ...(roofShape ? {roofShape} : {}),
    ...(roofShape && roofHeight > 0 && roofHeight < height - minHeight ? {roofHeight} : {}),
    ...(wallColour ? {wallColour} : {}),
    ...(roofColour ? {roofColour} : {}),
  };
}

export function validBuildingTags(b, point) {
  const base = b.minHeight ?? 0;
  return Number.isFinite(base) && base >= 0 && base < b.height &&
    (b.roofShape === undefined || roofShapes.has(b.roofShape)) &&
    (b.roofHeight === undefined || Number.isFinite(b.roofHeight) && b.roofHeight > 0 && b.roofHeight < b.height - base) &&
    [b.wallColour, b.roofColour].every(value => value === undefined || typeof value === 'string' && colour(value) === value) &&
    (b.anchor === undefined || point(b.anchor));
}

// For simple quadrilateral footprints, construct roof panels around a ridge
// parallel to the longer pair of edges. Complex outlines keep their flat roof.
export function shapedRoof(b, eave, rise) {
  if (!rise || b.holes.length || b.outer.length !== 4) return null;
  const turn = (a, c, d) => (c[0]-a[0])*(d[1]-c[1])-(c[1]-a[1])*(d[0]-c[0]);
  const turns = b.outer.map((p,i) => turn(p,b.outer[(i+1)%4],b.outer[(i+2)%4]));
  if (!turns.every(v => v > 0) && !turns.every(v => v < 0)) return null;
  const distance = (a,c) => Math.hypot(a[0]-c[0],a[1]-c[1]);
  const [a,c,d,f] = distance(b.outer[0],b.outer[1]) >= distance(b.outer[1],b.outer[2]) ?
    b.outer : [...b.outer.slice(1),b.outer[0]];
  const at = (p,y) => [p[0],y,p[1]];
  const mix = (p,q,t) => p.map((v,i) => v+(q[i]-v)*t);
  const corners = [a,c,d,f].map(p => at(p,eave));
  const [A,C,D,F] = corners;
  const peak = eave+rise;
  if (b.roofShape === 'skillion') {
    const lowD = [...D], lowF = [...F];
    D[1] = F[1] = peak;
    return [[A,C,D],[A,D,F],[C,lowD,D],[A,lowF,F],[lowD,lowF,F],[lowD,F,D]];
  }
  const left = mix(a,f,.5), right = mix(c,d,.5);
  const inset = b.roofShape === 'hipped' ? .25 : b.roofShape === 'pyramidal' ? .5 : 0;
  const L = at(mix(left,right,inset),peak), R = at(mix(right,left,inset),peak);
  if (inset === .5) return [[A,C,L],[C,D,L],[D,F,L],[F,A,L]];
  return [[A,C,R],[A,R,L],[F,D,R],[F,R,L],[A,F,L],[C,D,R]];
}
