// Presentation-only trail network. Source GeoJSON remains unchanged.
// World units are 0.105 per metre: the 1.35-unit snap radius is ~13 metres.
import {project} from './landscape.js';
export const TRAIL_URL='https://services5.arcgis.com/ilvOamkQCWQM5KB8/ArcGIS/rest/services/Historical_Features_in_URI_North_Woods_WFL1/FeatureServer/0/query?where=1%3D1&outFields=Trail_Name&outSR=4326&f=geojson';
export const trailNames={1:'Blue Trail',2:'Vernal Pool Path',4:'Published trail lines'};
const palette={1:'#91caff',2:'#8bd9bd',4:'#ebd6a2'}, shared='#b8cbd0', muted='#64796a';
export function trailColor(mask,focus=0){return focus?(mask&focus?palette[focus]:muted):(palette[mask]||shared)}
export function namesFor(mask){return [1,2,4].filter(bit=>mask&bit).map(bit=>trailNames[bit])}
export async function fetchPublished(timeout=8000){try{const r=await fetch(TRAIL_URL,{signal:AbortSignal.timeout(timeout)});if(!r.ok)return [];const j=await r.json();return Array.isArray(j.features)?j.features.filter(f=>['LineString','MultiLineString'].includes(f.geometry?.type)):[]}catch{return []}}
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]), lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function distanceToEdge(p,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return dist(p,lerp(a,b,t))}
export function smoothPath(points,step=.68){let clean=points.filter((p,i)=>!i||dist(p,points[i-1])>.001);if(clean.length<2)return clean;let lengths=[0];for(let i=1;i<clean.length;i++)lengths.push(lengths.at(-1)+dist(clean[i-1],clean[i]));let total=lengths.at(-1),n=Math.max(1,Math.ceil(total/step)),out=[],j=1;
 for(let i=0;i<=n;i++){let d=total*i/n;while(j<lengths.length-1&&lengths[j]<d)j++;out.push(lerp(clean[j-1],clean[j],(d-lengths[j-1])/(lengths[j]-lengths[j-1]||1)))}
 // Local low-pass smoothing, retaining endpoints; does not change source geometry.
 for(let pass=0;pass<2;pass++)out=out.map((p,i)=>i===0||i===out.length-1?p:[(out[i-1][0]+2*p[0]+out[i+1][0])*.25,(out[i-1][1]+2*p[1]+out[i+1][1])*.25]);
 return out;
}
function featureMask(f){return f.properties?.source==='DWELL Lab project map'?(f.properties?.Trail_Name==='Vernal Pool Path'?2:1):4}
function paths(f){return f.geometry.type==='MultiLineString'?f.geometry.coordinates:[f.geometry.coordinates]}
const key=p=>p.map(v=>v.toFixed(5)).join(',');
export function buildNetwork(features){let edges=[],blue=[],sourceLength=0;const radius=1.35;
 for(const f of features){let mask=featureMask(f);for(const line of paths(f)){const pts=smoothPath(line.map(project));if(pts.length<2)continue;if(mask===1&&!blue.length)blue=pts;const old=edges.slice(),matches=[];
  for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mid=lerp(a,b,.5),len=dist(a,b);sourceLength+=len;let best=null,score=Infinity;for(const e of old){const el=dist(e.a,e.b);if(el<.001)continue;const dot=((b[0]-a[0])*(e.b[0]-e.a[0])+(b[1]-a[1])*(e.b[1]-e.a[1]))/(len*el||1);if(Math.abs(dot)<.72)continue;const d=distanceToEdge(mid,e.a,e.b);if(d>radius||distanceToEdge(a,e.a,e.b)>radius+.45||distanceToEdge(b,e.a,e.b)>radius+.45)continue;const s=d+.3*(1-Math.abs(dot));if(s<score){score=s;best={edge:e,forward:dot>0}}}matches.push(best)}
  // Do not collapse a single isolated close/crossing segment. Require a sustained near-parallel overlap.
  for(let i=0;i<matches.length;){if(!matches[i]){i++;continue}let end=i+1;while(end<matches.length&&matches[end])end++;if(end-i<3)for(let k=i;k<end;k++)matches[k]=null;i=end}
  for(let i=0;i<matches.length;i++){const m=matches[i];if(m){m.edge.mask|=mask;continue}let a=pts[i],b=pts[i+1];if(matches[i-1]){const q=matches[i-1];a=q.forward?q.edge.b:q.edge.a}if(matches[i+1]){const q=matches[i+1];b=q.forward?q.edge.a:q.edge.b}if(dist(a,b)>.015)edges.push({a,b,mask})}
 }}
 // Rejoin edges of equal membership into contiguous chains, stopping at junctions.
 const adj=new Map();edges.forEach((e,i)=>{for(const p of [e.a,e.b]){let k=key(p);if(!adj.has(k))adj.set(k,[]);adj.get(k).push(i)}});const used=new Set(),runs=[];
 function next(p,mask){const a=adj.get(key(p))||[];if(a.length!==2)return null;return a.find(i=>!used.has(i)&&edges[i].mask===mask)??null}
 function grow(run,front,mask){for(;;){const p=front?run[0]:run.at(-1),i=next(p,mask);if(i===null)return;used.add(i);const e=edges[i],q=key(e.a)===key(p)?e.b:e.a;if(front)run.unshift(q);else run.push(q)}}
 for(let i=0;i<edges.length;i++){if(used.has(i))continue;used.add(i);const e=edges[i],points=[e.a,e.b];grow(points,false,e.mask);grow(points,true,e.mask);runs.push({points,mask:e.mask})}
 return {edges,runs,blue,sourceLength,length:edges.reduce((s,e)=>s+dist(e.a,e.b),0)};
}
