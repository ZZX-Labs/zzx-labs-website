import {field,blobs} from './common.js';
// Voronoi-like glowing fractures between moving crustal plates.
export function create(p,r){return field(p,r,(b,p,t,c)=>{const q=b.slice(0,Math.max(4,Math.round(c.density/5))).map(o=>[o.x+.07*Math.sin(t*.17+o.phase),o.y+.07*Math.cos(t*.21+o.phase)]);return(x,y)=>{let a=9,d=9;for(const o of q){const z=(x-o[0])**2+(y-o[1])**2;if(z<a){d=a;a=z;}else if(z<d)d=z;}const edge=Math.sqrt(d)-Math.sqrt(a);return .08+.9*Math.exp(-edge*32);};},r=>blobs(r,24));}
