// Original schematic geometry inferred from the user's campus screenshots. Not surveyed.
export const trailhead=[-71.525255,41.490416];
export const roadZ=x=>51.38+.18*(x+3.11)+.00055*(x+3.11)**2;
const roadXs=Array.from({length:59},(_,i)=>-116+i*4);
const strip=(half)=>[...roadXs.map(x=>[x,roadZ(x)-half]),...roadXs.slice().reverse().map(x=>[x,roadZ(x)+half])];
export const campusLand=[
 ['campus-edge','Northern campus margin','campus',[...roadXs.map(x=>[x,Math.min(83,roadZ(x)+.72)]),[116,84],[-116,84]]],
 ['flagg-road','Flagg Road','road',strip(.67)],
 ['science-quad','Science Quad','lawn',[[-23,53],[-13,54],[-14,64],[-24,63]]],
 ['greenhouse-road','Greenhouse Road','road',[[-10.3,roadZ(-10.3)+.6],[-9.3,roadZ(-9.3)+.6],[-10.5,72],[-11.5,72]]],
 ['coastal-lot','Campus parking','parking',[[-8.7,54.4],[2.1,55.9],[2.9,58.9],[1,60.4],[-9.2,59.5]]],
 ['greenhouse-apron','Greenhouse access','parking',[[-8.5,61],[-.1,62],[.2,63.2],[-8.7,62.6]]],
];
export const buildings=[
 {name:'Coastal Institute',x:-12,z:58.7,w:2.7,d:8.2,h:1.7,rotation:.12,roof:'#51788f'},
 {name:'College of Pharmacy',x:-19.3,z:67.7,w:13.5,d:3.8,h:2.4,rotation:-.13,roof:'#718c96'},
 {name:'Center for Biotechnology and Life Sciences',x:-31,z:57,w:4,d:8.5,h:2.7,rotation:.1,roof:'#9caaab'},
 {name:'Greenhouse',x:-6.4,z:65.8,w:1.4,d:5.1,h:.85,rotation:.12,roof:'#b4c8ba'},
 {name:'Greenhouse',x:-4.5,z:65.8,w:1.4,d:5.1,h:.85,rotation:.12,roof:'#b4c8ba'},
 {name:'Greenhouse',x:-2.6,z:66,w:1.4,d:5.1,h:.85,rotation:.12,roof:'#b4c8ba'},
];
export const campusColors={campus:'#747b61',road:'#475357',lawn:'#acaa6a',parking:'#9d9f96'};
