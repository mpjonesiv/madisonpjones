import {buildings} from './campus.js';
import {decoratePanel} from './experiences/openar-adapter.js';
import {decorateRelated} from './content-registry.js';
import * as T from './vendor/three.module.js';
import {project,height,bounds,featureAt,noTrees,panels,panelSize,features,inside,landColors} from './landscape.js';
import {buildNetwork,fetchPublished,trailColor} from './trails.js';
import {fetchWalls,wallSamples} from './heritage.js';
const $=s=>document.querySelector(s),world=$('#world'),nodes=await fetch('./data/experiences.json').then(r=>r.json()),routes=await fetch('./data/dwell-trails.geojson').then(r=>r.json()).then(j=>j.features);
const rand=i=>{let x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)};
const [published,wallLines]=await Promise.all([fetchPublished(3500),fetchWalls(3500)]),network=buildNetwork([...routes,...published]),trail=network.blue;
let trailFocus=0,wallsVisible=false;$('#wallToggle').disabled=!wallLines.length;$('#trailFocus option[value="4"]').disabled=!published.length;
const start=trail[0],heading=(a,b)=>Math.atan2(b[0]-a[0],-(b[1]-a[1]));
let season=['Spring','Summer','Autumn','Winter'].includes(new URLSearchParams(location.search).get('season'))?new URLSearchParams(location.search).get('season'):'Summer',selected=null;
const colors={Spring:[0x739f70,0xb4e594,0xe1f0b2],Summer:[0x4c896f,0xa0d48c,0xd3efad],Autumn:[0xa47b4f,0xd8aa64,0xf5ddad],Winter:[0x789fa5,0xc4dcd6,0xe5f6ee]};
const hasLocation=n=>Number.isFinite(n.lon)&&Number.isFinite(n.lat);
const dropdown=$('#jump');for(const n of nodes){const o=document.createElement('option');o.value=n.id;o.textContent=n.title+(n.published?'':n.planned?(hasLocation(n)?' · Planned':' · Not mapped'):' · Demo');dropdown.append(o)}
let renderer,canvasMode=false;
function canvasRenderer(){const domElement=document.createElement('canvas'),g=domElement.getContext('2d');let dpr=1,w=1,h=1,lastDraw=0;return {domElement,setPixelRatio(v){dpr=Math.min(v,1.35)},getPixelRatio(){return dpr},setClearColor(){},setSize(ww,hh){w=ww;h=hh;domElement.width=Math.round(w*dpr);domElement.height=Math.round(h*dpr)},render(scene,camera){const now=performance.now();if(now-lastDraw<30)return;lastDraw=now;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);const m=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements,ptr=uniforms.uPointer.value,click=uniforms.uClick.value,age=uniforms.uTime.value-uniforms.uClickTime.value,base=colors[season],rgb=c=>[(c>>16)&255,(c>>8)&255,c&255],cols=base.map(rgb);for(let i=0;i<types.length;i+=(types[i]>=3?1:3)){if(types[i]===15&&!wallsVisible)continue;let xx=p[i*3],yy=p[i*3+1],zz=p[i*3+2],cw=m[3]*xx+m[7]*yy+m[11]*zz+m[15];if(cw<.2||cw>150)continue;let nx=(m[0]*xx+m[4]*yy+m[8]*zz+m[12])/cw,ny=(m[1]*xx+m[5]*yy+m[9]*zz+m[13])/cw;if(Math.abs(nx)>1.05||Math.abs(ny)>1.05)continue;let dx=(nx-ptr.x)*camera.aspect,dy=ny-ptr.y,hover=Math.exp(-(dx*dx+dy*dy)*22)*uniforms.uActive.value;let wave=age>=0&&age<2.8?Math.exp(-Math.pow((Math.hypot((nx-click.x)*camera.aspect,ny-click.y)-age*.4)*16,2))*Math.exp(-age*1.5):0,fx=Math.max(hover,wave);if(!uniforms.uReduced.value)ny+=fx*.45/cw;let sx=(nx*.5+.5)*w,sy=(-ny*.5+.5)*h,r=Math.min(5,Math.max(1.1,60/cw))*sizes[i]*(1+fx*.8),c=types[i]===15?[190,184,162]:types[i]===17?[125,139,144]:types[i]===18?[155,174,177]:types[i]===16?rgb(parseInt(landColors[season].pool.slice(1),16)):types[i]>7?rgb(parseInt(trailColor(types[i]-7,trailFocus).slice(1),16)):types[i]===3?[110,207,215]:types[i]===4?[74,153,192]:types[i]===5?[173,153,96]:types[i]===6?[102,147,195]:cols[Math.min(2,types[i])],glow=cols[2];g.fillStyle='rgba('+c.map((v,j)=>Math.round(v+(glow[j]-v)*fx)).join(',')+','+Math.min(1,.24+.66*Math.exp(-cw*.015)+fx*.35)+')';g.beginPath();g.arc(sx,sy,r,0,Math.PI*2);g.fill()}}}};
try{if(new URLSearchParams(location.search).get('render')==='canvas')throw Error('Canvas mode');renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'high-performance'});}catch(e){canvasMode=true;renderer=canvasRenderer();document.querySelector('footer span:first-child').textContent='Compatibility view · illustrative terrain';}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setClearColor(0,0);world.prepend(renderer.domElement);
if(!canvasMode)renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();const u=new URL(location.href);u.searchParams.set('render','canvas');location.replace(u.href)});
const camera=new T.PerspectiveCamera(61,1,.15,240),scene=new T.Scene(),clock=new T.Clock();
const uniforms={uWallVisible:{value:0},uPoolColor:{value:new T.Color(landColors[season].pool).convertLinearToSRGB()},uTrailFocus:{value:0},uTime:{value:0},uPointer:{value:new T.Vector2(4,4)},uClick:{value:new T.Vector2(4,4)},uClickTime:{value:-50},uActive:{value:0},uAspect:{value:1},uDpr:{value:renderer.getPixelRatio()},uGround:{value:new T.Color(colors[season][0]).convertLinearToSRGB()},uPlant:{value:new T.Color(colors[season][1]).convertLinearToSRGB()},uGlow:{value:new T.Color(colors[season][2]).convertLinearToSRGB()},uReduced:{value:matchMedia('(prefers-reduced-motion: reduce)').matches?1:0}};
const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,blending:T.NormalBlending,uniforms,
vertexShader:`
attribute float aType; attribute float aSeed; attribute float aScale;
uniform float uTime,uActive,uAspect,uDpr,uClickTime,uReduced,uTrailFocus,uWallVisible; uniform vec3 uPoolColor; uniform vec2 uPointer,uClick; uniform vec3 uGround,uPlant,uGlow;
varying vec3 vColor; varying float vAlpha,vType,vHover;
void main(){
 vec3 p=position; vec4 mv=modelViewMatrix*vec4(p,1.);vec4 clip=projectionMatrix*mv;
 vec2 ndc=clip.xy/max(clip.w,.01);vec2 dist=ndc-uPointer;dist.x*=uAspect;
 float hover=exp(-dot(dist,dist)*22.)*uActive*step(0.,clip.w);
 vec2 rd=ndc-uClick;rd.x*=uAspect;float age=uTime-uClickTime;float wave=exp(-pow((length(rd)-age*.40)*16.,2.))*exp(-age*1.5)*step(0.,age)*step(age,2.8)*step(0.,clip.w);
 float effect=max(hover,wave*.9);p.y+=effect*(.23+.65*aSeed)*(1.-uReduced);
 if(aType>1.5&&aType<2.5)p.y+=sin(uTime*.9+aSeed*31.)*.09*(1.-uReduced);
 mv=modelViewMatrix*vec4(p,1.);clip=projectionMatrix*mv;gl_Position=clip;
 float depth=max(1.,-mv.z);float fog=exp(-depth*.014);
 float size=clamp((112./depth)*aScale,2.0,10.)*uDpr;gl_PointSize=size*(1.+effect*.9);
 vec3 base=mix(uGround,uPlant,step(.5,aType));if(aType>2.5)base=vec3(.42,.80,.83);if(aType>3.5&&aType<4.5)base=vec3(.29,.60,.75);if(aType>4.5&&aType<5.5)base=vec3(.67,.60,.38);if(aType>5.5)base=vec3(.40,.58,.77);
 if(aType>7.5&&aType<14.5){float mask=aType-7.;vec3 blue=vec3(.57,.79,1.),teal=vec3(.55,.85,.74),gold=vec3(.92,.84,.64);base=mask==1.?blue:mask==2.?teal:mask==4.?gold:vec3(.72,.8,.82);if(uTrailFocus>.5){float has=mod(floor(mask/uTrailFocus),2.);base=has>.5?(uTrailFocus==1.?blue:uTrailFocus==2.?teal:gold):vec3(.39,.47,.42);}}

 if(aType>1.5&&aType<2.5)base=mix(uPlant,uGlow,.55);
 if(aType>14.5&&aType<15.5)base=vec3(.75,.72,.64);if(aType>15.5&&aType<16.5)base=uPoolColor;if(aType>16.5&&aType<17.5)base=vec3(.49,.55,.57);if(aType>17.5)base=vec3(.61,.68,.69);base*=.77+aSeed*.3;vColor=mix(base,uGlow,effect);vAlpha=clamp((.36+.64*fog)*(aType>2.5?1.:.91)+effect*.25,0.,1.)*(1.-smoothstep(65.,152.,depth));if(aType>14.5&&aType<15.5)vAlpha*=uWallVisible;vType=aType;vHover=effect;
}`,
fragmentShader:`
varying vec3 vColor;varying float vAlpha,vType,vHover;
void main(){vec2 p=gl_PointCoord-.5;float r=length(p);if(r>.5)discard;float core=1.-smoothstep(.16,.46,r);float ring=(1.-smoothstep(.035,.10,abs(r-.33)))*vHover*.65;float a=max(core,ring);gl_FragColor=vec4(vColor*(1.+vHover*.45),a*vAlpha);}
`});
const p=[],types=[],seeds=[],sizes=[];
function add(x,y,z,type,k,size=1){p.push(x,y,z);types.push(type);seeds.push(rand(k));sizes.push(size)}
// Regular, gently jittered sample lattice, using the same terrain function as the overview.
let k=0;for(let z=-bounds.z;z<=bounds.z;z+=.76)for(let x=-bounds.x;x<=bounds.x;x+=.76){let xx=x+(rand(k+3)-.5)*.13,zz=z+(rand(k+4)-.5)*.13;const f=featureAt(xx,zz);add(xx,['water','pool'].includes(f?.type)?f.level+.05:height(xx,zz)+.03,zz,f?.type==='water'?4:f?.type==='pool'?16:f?.type==='road'||f?.type==='parking'?17:f?5:0,k++,1.0);}
// Scatter vertical point clusters to evoke trunks and canopies without representing a survey.
for(let i=0;i<1020;i++){let x=(rand(i*7+800)-.5)*(bounds.x*2-4),z=(rand(i*7+801)-.5)*(bounds.z*2-4),y=height(x,z),h=1.9+rand(i*7+802)*3.9;if(noTrees(x,z,2.1))continue;for(let j=0;j<10;j++)add(x+(rand(i*31+j)-.5)*.16,y+j*h/10,z,1,i*20+j,.8);
 for(let j=0;j<19;j++){let a=rand(i*47+j+100)*Math.PI*2,r=Math.sqrt(rand(i*37+j+200))*(.65+h*.19),yy=h*.68+rand(i*53+j+350)*h*.45;add(x+Math.cos(a)*r,y+yy,z+Math.sin(a)*r,1,i*40+j,.83);}
}
// Low floating seeds are atmospheric decorative points, not wildlife data.
for(let i=0;i<260;i++){let x=(rand(i*5+4000)-.5)*(bounds.x*2-4),z=(rand(i*5+4001)-.5)*(bounds.z*2-4);if(noTrees(x,z))continue;add(x,height(x,z)+.35+rand(i*5+4002)*2.8,z,2,i+3000,.78)}
// Point-sampled panel surfaces and posts preserve the interactive style while distinguishing the built landscape.
for(let i=0;i<panels.length;i++){let [x,z]=panels[i],y=height(x,z);for(let dx=-panelSize[0]/2;dx<=panelSize[0]/2+.001;dx+=.27)for(let dz=-panelSize[1]/2;dz<=panelSize[1]/2+.001;dz+=.18)add(x+dx,y+.48+Math.sin(.28)*dz,z+dz,6,i*50+k++,.86);for(let q=0;q<3;q++)add(x,y+.13*q,z,6,k++, .6)}
// Schematic campus buildings in the interactive point style.
for(const b of buildings){let y=height(b.x,b.z);for(let dx=-b.w/2;dx<=b.w/2;dx+=.28)for(let dz=-b.d/2;dz<=b.d/2;dz+=.28){let xx=b.x+dx*Math.cos(b.rotation)+dz*Math.sin(b.rotation),zz=b.z-dx*Math.sin(b.rotation)+dz*Math.cos(b.rotation);add(xx,y+b.h,zz,18,k++,1);if(Math.abs(dx+b.w/2)<.3||Math.abs(dx-b.w/2)<.3||Math.abs(dz+b.d/2)<.3||Math.abs(dz-b.d/2)<.3)for(let dy=.25;dy<b.h;dy+=.3)add(xx,y+dy,zz,18,k++,1)}}
// One shared dotted trail centerline with route membership encoded in the point type.
for(const run of network.runs){const line=run.points;for(let i=1;i<line.length;i++){let a=line[i-1],b=line[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.max(1,Math.ceil(d/.29));for(let j=0;j<count;j++){let t=j/count,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;for(const side of [-.28,0,.28]){let nx=-(b[1]-a[1])/(d||1)*side,nz=(b[0]-a[0])/(d||1)*side;add(x+nx,height(x+nx,z+nz)+.12,z+nz,7+run.mask,i*17+j,1.2)}}}}
for(const f of features.filter(f=>f.type==='pool'))for(let x=f.box[0];x<=f.box[2];x+=.15)for(let z=f.box[1];z<=f.box[3];z+=.15)if(inside(x,z,f.points))add(x,f.level+.05,z,16,k++,1.05);
for(const [x,z,a] of wallSamples(wallLines,.43)){let y=height(x,z);for(let j=0;j<3;j++)add(x+(rand(k)-.5)*.19,y+.13+j*.14,z+(rand(k+1)-.5)*.20,15,k++,1.1)}
const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('aType',new T.Float32BufferAttribute(types,1));geo.setAttribute('aSeed',new T.Float32BufferAttribute(seeds,1));geo.setAttribute('aScale',new T.Float32BufferAttribute(sizes,1));scene.add(new T.Points(geo,mat));
// World markers have quiet vertical beacons; the DOM buttons link to the same registry.
const markers=nodes.filter(hasLocation).map(n=>{const [x,z]=project([n.lon,n.lat]),y=height(x,z),b=document.createElement('button');b.className='marker';b.style.setProperty('--c',n.color);b.innerHTML='<i></i><span></span>';b.querySelector('i').textContent=n.symbol;b.querySelector('span').textContent=n.title;b.setAttribute('aria-label',n.title+(n.published?' · published location':n.planned?' · planned story, area reference':' · illustrative location'));b.onclick=()=>choose(n,false);$('#markers').append(b);const points=[new T.Vector3(x,y+.3,z),new T.Vector3(x,y+3,z)],line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:n.color,transparent:true,opacity:.8}));scene.add(line);return{n,x,z,y,b,line}});
let x=start[0],z=start[1],yaw=heading(start,trail[Math.min(12,trail.length-1)]),pitch=.04,eye=2.9,follow=false,trailIndex=1,drag=null,last=performance.now(),pointerTime=0,pointerType='mouse';
const keys=new Set(),moveFor={w:'forward',arrowup:'forward',s:'back',arrowdown:'back',a:'left',arrowleft:'left',d:'right',arrowright:'right'};
const vectors={forward:[0,1],back:[0,-1],left:[-1,0],right:[1,0]};
function setWalls(on){wallsVisible=on;uniforms.uWallVisible.value=Number(on);$('#wallToggle').setAttribute('aria-pressed',String(on));$('#wallToggle').textContent=on?'Hide stone walls':'Show stone walls'}
$('#wallToggle').onclick=()=>setWalls(!wallsVisible);
function setTrailFocus(mask){trailFocus=mask;uniforms.uTrailFocus.value=mask;$('#trailFocus').value=String(mask)}
$('#trailFocus').onchange=e=>setTrailFocus(Number(e.target.value));
function toggleFollow(on){follow=on;if(on)setTrailFocus(1);$('#follow').setAttribute('aria-pressed',String(on));$('#follow').textContent=on?'Pause trail walk':'Follow the Blue Trail';if(on){let best=Infinity;for(let i=0;i<trail.length;i++){let d=Math.hypot(x-trail[i][0],z-trail[i][1]);if(d<best){best=d;trailIndex=i}}if(trailIndex>=trail.length-1)trailIndex=0;}}
function reset(){x=start[0];z=start[1];yaw=heading(start,trail[Math.min(12,trail.length-1)]);pitch=.04;eye=2.9;toggleFollow(false);close();dropdown.value='';}
function close(){selected=null;$('#encounter').hidden=true;dropdown.value=''}
function choose(n,jump){if(n.id==='walls'&&wallLines.length)setWalls(true);selected=n.id;toggleFollow(false);dropdown.value=n.id;if(jump&&hasLocation(n)){let [nx,nz]=project([n.lon,n.lat]);x=nx-1.5;z=nz+8;yaw=heading([x,z],[nx,nz]);pitch=.01}$('#encounter').hidden=false;$('#status').textContent=n.status;$('#name').textContent=n.title;$('#description').textContent=n.description;$('#launch').textContent=n.wayfinding?'NRS contact & address':n.planned?'Read planned story':'Open experience';$('#launch').href=n.published||n.planned?n.url:n.url+'&season='+encodeURIComponent(season);decoratePanel($('#encounter'),n.id,season);decorateRelated($('#encounter'),n.id)}
dropdown.onchange=()=>{const n=nodes.find(n=>n.id===dropdown.value);if(n)choose(n,true);else close()};$('#closeEncounter').onclick=close;$('#home').onclick=reset;$('#follow').onclick=()=>toggleFollow(!follow);
function updateSeason(s){season=s;for(let b of $('#seasons').children)b.setAttribute('aria-pressed',String(b.dataset.season===s));uniforms.uPoolColor.value.set(landColors[s].pool).convertLinearToSRGB();uniforms.uGround.value.set(colors[s][0]).convertLinearToSRGB();uniforms.uPlant.value.set(colors[s][1]).convertLinearToSRGB();uniforms.uGlow.value.set(colors[s][2]).convertLinearToSRGB();if(selected){const n=nodes.find(n=>n.id===selected);$('#launch').textContent=n.wayfinding?'NRS contact & address':n.planned?'Read planned story':'Open experience';$('#launch').href=n.published||n.planned?n.url:n.url+'&season='+encodeURIComponent(s)}}
$('#seasons').onclick=e=>{if(e.target.dataset.season)updateSeason(e.target.dataset.season)};updateSeason(season);
$('#info').onclick=()=>$('#help').showModal();$('#closeHelp').onclick=()=>$('#help').close();
const cv=renderer.domElement,cursor=$('#cursor'),dots=[...cursor.querySelectorAll('i')];let cx=0,cy=0;
function pointer(e,click=false){const r=cv.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*2-1,py=-(e.clientY-r.top)/r.height*2+1;uniforms.uPointer.value.set(px,py);uniforms.uActive.value=1;pointerTime=performance.now();pointerType=e.pointerType||'mouse';cx=e.clientX;cy=e.clientY;cursor.style.display='block';cursor.style.left=cx+'px';cursor.style.top=cy+'px';if(click){uniforms.uClick.value.copy(uniforms.uPointer.value);uniforms.uClickTime.value=uniforms.uTime.value}}
cv.addEventListener('pointermove',e=>{pointer(e);if(drag&&drag.id===e.pointerId){yaw-=(e.clientX-drag.x)*.0048;pitch=T.MathUtils.clamp(pitch+(e.clientY-drag.y)*.0038,-.65,.65);drag.x=e.clientX;drag.y=e.clientY;toggleFollow(false)}});
cv.addEventListener('pointerdown',e=>{pointer(e,true);drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId)});cv.addEventListener('pointerup',()=>drag=null);cv.addEventListener('pointercancel',()=>drag=null);cv.addEventListener('pointerleave',()=>{cursor.style.display='none';uniforms.uActive.value=0});
cv.addEventListener('wheel',e=>{e.preventDefault();toggleFollow(false);let d=T.MathUtils.clamp(e.deltaY*.018,-2.5,2.5);x+=Math.sin(yaw)*d*-1;z+=Math.cos(yaw)*d;},{passive:false});
window.addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)||$('#help').open)return;const m=moveFor[e.key.toLowerCase()];if(m){e.preventDefault();keys.add(m);toggleFollow(false)}});window.addEventListener('keyup',e=>{const m=moveFor[e.key.toLowerCase()];if(m)keys.delete(m)});window.addEventListener('blur',()=>keys.clear());
for(const b of document.querySelectorAll('[data-move]')){let m=b.dataset.move;b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(m);b.classList.add('active');toggleFollow(false)};const end=()=>{keys.delete(m);b.classList.remove('active')};b.onpointerup=end;b.onpointercancel=end;b.onlostpointercapture=end;b.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();keys.add(m);toggleFollow(false)}};b.onkeyup=e=>{if(e.key===' '||e.key==='Enter')end()};}
function resize(){renderer.setSize(world.clientWidth,world.clientHeight);camera.aspect=world.clientWidth/world.clientHeight;camera.fov=camera.aspect<1?75:61;camera.updateProjectionMatrix();uniforms.uAspect.value=camera.aspect;}new ResizeObserver(resize).observe(world);resize();
const dir=new T.Vector3(),v=new T.Vector3();let displayCounter=0;
function loop(now){requestAnimationFrame(loop);let dt=Math.min(.05,(now-last)/1000||.016);last=now;uniforms.uTime.value=clock.getElapsedTime();
 if(follow){let remain=5.0*dt;while(remain>0&&trailIndex<trail.length){let t=trail[trailIndex],dx=t[0]-x,dz=t[1]-z,d=Math.hypot(dx,dz);if(d<.001){trailIndex++;continue}let target=heading([x,z],t),diff=Math.atan2(Math.sin(target-yaw),Math.cos(target-yaw));yaw+=diff*Math.min(1,dt*5);if(d<remain){x=t[0];z=t[1];remain-=d;trailIndex++}else{x+=dx/d*remain;z+=dz/d*remain;remain=0}}if(trailIndex>=trail.length)toggleFollow(false);}
 let ax=0,az=0;for(let m of keys){ax+=vectors[m][0];az+=vectors[m][1]}if(ax||az){let len=Math.hypot(ax,az),speed=8*dt;x+=(Math.cos(yaw)*ax+Math.sin(yaw)*az)*speed/len;z+=(Math.sin(yaw)*ax-Math.cos(yaw)*az)*speed/len}
 x=T.MathUtils.clamp(x,-bounds.x+1,bounds.x-1);z=T.MathUtils.clamp(z,-bounds.z+1,bounds.z-1);const y=height(x,z)+eye;camera.position.set(x,y,z);dir.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));camera.lookAt(camera.position.clone().add(dir));
 if(pointerType!=='mouse'&&now-pointerTime>1600&&drag===null){uniforms.uActive.value*=.94;cursor.style.display='none'}for(let i=0;i<dots.length;i++){let a=i/dots.length*6.283+(uniforms.uReduced.value?0:uniforms.uTime.value*.28),r=17+Math.sin(i*2.3+uniforms.uTime.value*2)*4;dots[i].style.left=Math.cos(a)*r+'px';dots[i].style.top=Math.sin(a)*r+'px'}
 camera.updateMatrixWorld();let occupied=[];for(const m of markers.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))){let dist=Math.hypot(m.x-x,m.z-z);v.set(m.x,m.y+3.4,m.z).project(camera);let px=(v.x*.5+.5)*world.clientWidth,py=(-v.y*.5+.5)*world.clientHeight;let show=dist<60&&v.z>0&&v.z<1&&Math.abs(v.x)<.95&&Math.abs(v.y)<.9;if(show&&occupied.some(o=>Math.abs(px-o[0])<135&&Math.abs(py-o[1])<38)&&m.n.id!==selected)show=false;m.b.style.display=show?'flex':'none';m.line.visible=show;if(show){occupied.push([px,py]);m.b.style.left=px+'px';m.b.style.top=py+'px';m.b.setAttribute('aria-pressed',String(selected===m.n.id))}}
 if(displayCounter++%10===0){let near=markers.reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<Math.hypot(b.x-x,b.z-z)?a:b);$('#location').textContent=follow?'Walking the Blue Trail':Math.hypot(near.x-x,near.z-z)<12?near.n.title:'Exploring North Woods';$('#coords').textContent=follow?'DWELL mapped route':Math.hypot(near.x-x,near.z-z)<12?near.n.status:'Illustrative ground-level view';$('#needle').style.transform='rotate('+(-yaw)+'rad)'}
 renderer.render(scene,camera);}
requestAnimationFrame(loop);
// Deep link: ground.html?poi=<registry id> jumps to that POI. Unknown ids are ignored.
{const q=new URLSearchParams(location.search).get('poi'),n=q&&nodes.find(x=>x.id===q);if(n)choose(n,true)}
