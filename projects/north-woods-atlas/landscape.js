import {campusLand,roadZ,campusColors} from './campus.js';
// Approximate manually interpreted landscape footprints, not cadastral, surveyed, or navigational data.
// Screenshot: user-supplied satellite view, Dec 21 2026. Approximate two-axis alignment using
// Compass School reference and Flagg Road/DWELL mapped route context. No imagery embedded.
export const center=[-71.5249,41.49475],scale=.105;
export const project=([lon,lat])=>[(lon-center[0])*111320*Math.cos(center[1]*Math.PI/180)*scale,(center[1]-lat)*111320*scale];
export const bounds={x:116,z:84};
const imageToWorld=([x,y])=>project([-71.516384+(x-1218)*.0000172,41.494249+(538-y)*.0000129]);
const definitions=[
 ['solar-northwest','Solar array','solar',[[204,55],[270,55],[258,118],[174,116]]],
 ['solar-northeast','Solar array','solar',[[291,77],[342,81],[344,100],[318,149],[267,138]]],
 ['solar-west','Solar array','solar',[[164,141],[224,153],[207,206],[180,274],[115,275],[137,203]]],
 ['solar-south','Solar array','solar',[[108,301],[166,306],[206,322],[217,346],[201,385],[174,403],[96,401],[94,353]]],
 ['pond-north','Water body · identity to verify','water',[[332,192],[338,210],[333,231],[315,252],[303,256],[296,239],[298,219],[317,205]]],
 ['pond-south','Water body · identity to verify','water',[[253,350],[265,348],[268,362],[262,384],[252,391],[243,379],[240,367]]],
 ['field-southwest','Large open field','field',[[81,475],[137,481],[173,505],[209,519],[246,535],[228,617],[218,676],[140,666],[41,650],[57,569]]],
 ['clearing-northeast','Open ground beside solar field','field',[[353,79],[387,87],[422,106],[420,134],[396,179],[333,155]]],
 ['clearing-central','Open ground and access clearing','field',[[259,146],[289,149],[329,162],[356,171],[347,188],[311,208],[289,232],[267,216],[264,184]]],
 ['clearing-east','Open clearing','field',[[476,134],[490,143],[487,158],[514,174],[526,195],[517,222],[495,246],[525,269],[535,309],[502,325],[475,317],[469,282],[462,254],[435,252],[424,239],[448,226],[477,213],[490,186],[468,170],[464,151]]]
];
const relief=(x,z)=>2.6*Math.sin(x*.057)+1.9*Math.cos(z*.09)+1.7*Math.sin((x+z)*.045)+1.3*Math.cos((x-z)*.055)+8;
export function inside(x,z,points){let c=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const [a,b]=points[i],[u,v]=points[j];if((b>z)!==(v>z)&&x<(u-a)*(z-b)/(v-b)+a)c=!c}return c}
function edgeDistance(x,z,p){let d=Infinity;for(let i=0,j=p.length-1;i<p.length;j=i++){let [a,b]=p[j],[u,v]=p[i],dx=u-a,dz=v-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));d=Math.min(d,Math.hypot(x-a-t*dx,z-b-t*dz))}return d}
export const firstPool=[-71.5247994715076,41.4913082557648]; // Public ArcGIS point corroborated by supplied mapped green loop.
const [poolX,poolZ]=project(firstPool);
const poolOutline=Array.from({length:18},(_,i)=>{const a=i/18*Math.PI*2,r=.68*(1+.10*Math.sin(i*2.4));return [poolX+Math.cos(a)*r,poolZ+Math.sin(a)*r*.86]});
export const features=[...definitions.map(([id,name,type,polygon])=>[id,name,type,polygon.map(imageToWorld)]),['vernal-pool-1','Vernal pool 1 · illustrative basin','pool',poolOutline],...campusLand.slice().reverse()].map(([id,name,type,points])=>{let xs=points.map(p=>p[0]),zs=points.map(p=>p[1]),box=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)],cx=(box[0]+box[2])/2,cz=(box[1]+box[3])/2;return{id,name,type,points,box,level:relief(cx,cz)}});
function withinBox(x,z,f,pad=0){return x>=f.box[0]-pad&&z>=f.box[1]-pad&&x<=f.box[2]+pad&&z<=f.box[3]+pad}
export function featureAt(x,z){return features.find(f=>withinBox(x,z,f)&&inside(x,z,f.points))}
export function noTrees(x,z,pad=1.4){return features.some(f=>withinBox(x,z,f,pad)&&(inside(x,z,f.points)||edgeDistance(x,z,f.points)<pad))}
export function height(x,z){let h=relief(x,z);const blend=Math.max(0,Math.min(1,(z-roadZ(x)+2)/5));h=h*(1-blend)+relief(x,roadZ(x))*blend;for(const f of features){if(!['water','pool'].includes(f.type)||!withinBox(x,z,f,2.5))continue;const d=inside(x,z,f.points)?0:edgeDistance(x,z,f.points);if(d<2.5){let t=Math.min(1,Math.max(0,(d-.6)/1.9));t=t*t*(3-2*t);h=(f.level-.18)*(1-t)+h*t}}return h}
export const panelSize=[1.85,.72];
// Individual rows aligned east–west as in reference; layout is stylized, not a panel inventory.
export const panels=features.filter(f=>f.type==='solar').flatMap(f=>{let out=[];for(let z=f.box[1]+1;z<f.box[3]-1;z+=1.38)for(let x=f.box[0]+1;x<f.box[2]-1;x+=2.05){if([[-.95,-.4],[-.95,.4],[.95,-.4],[.95,.4]].every(([dx,dz])=>inside(x+dx,z+dz,f.points)))out.push([x,z])}return out})
export const landColors={Spring:{field:'#9f9e62',solar:'#a29c70',water:'#337c8c',pool:'#65b9bd'},Summer:{field:'#a69b59',solar:'#9b9663',water:'#2d7787',pool:'#77734d'},Autumn:{field:'#af975c',solar:'#a5976a',water:'#316c80',pool:'#8c805d'},Winter:{field:'#b9b6a3',solar:'#b5b3a0',water:'#587c8d',pool:'#a3c5c7'}};

for(const season of Object.keys(landColors))Object.assign(landColors[season],campusColors);
