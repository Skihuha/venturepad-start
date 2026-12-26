import fs from 'fs';import {feature} from 'topojson-client';import {geoContains} from 'd3-geo';
const w=JSON.parse(fs.readFileSync('node_modules/world-atlas/land-110m.json'));const land=feature(w,w.objects.land);
const o=[];for(let la=-56;la<=78;la+=2.1){const n=Math.round(360/2.1*Math.cos(la*Math.PI/180));for(let i=0;i<n;i++){const lo=-180+i*360/n;if(geoContains(land,[lo,la]))o.push([+lo.toFixed(1),+la.toFixed(1)])}}
fs.writeFileSync('land.json',JSON.stringify(o));console.log(o.length)
