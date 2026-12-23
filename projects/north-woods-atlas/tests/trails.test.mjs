import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildNetwork,trailColor,smoothPath} from '../trails.js';
const dwell=JSON.parse(fs.readFileSync(new URL('../data/dwell-trails.geojson',import.meta.url))).features;
const reference=buildNetwork(dwell),blue=dwell[0];
const copy={geometry:blue.geometry,properties:{}};
const exact=buildNetwork([...dwell,copy]);
assert.equal(exact.edges.length,reference.edges.length);
assert(exact.edges.some(e=>e.mask===5));
for(const reverse of [false,true]){
 const coords=blue.geometry.coordinates.map(([lon,lat])=>[lon+.00005,lat]);
 if(reverse)coords.reverse();
 const offset=buildNetwork([...dwell,{geometry:{type:'LineString',coordinates:coords},properties:{}}]);
 assert(offset.length<reference.length+20);
 assert(offset.edges.some(e=>e.mask===5));
 assert(offset.runs.every(r=>r.points.length>=2));
}
const bend=smoothPath([[0,0],[1,0],[1,1],[2,1]]);
assert.deepEqual(bend[0],[0,0]);assert.deepEqual(bend.at(-1),[2,1]);
assert.equal(trailColor(5,1),trailColor(1,1));assert.equal(trailColor(5,4),trailColor(4,4));
console.log('Trail merge, smoothing and highlight tests passed');
