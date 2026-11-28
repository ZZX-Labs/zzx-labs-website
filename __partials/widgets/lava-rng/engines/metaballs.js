import {field,blobs,TAU} from './common.js';
// Smooth implicit surfaces; rising and falling buoyant wax masses.
export function create(p,r) {return field(p,r,(b,p,t,c)=>{
 const q=b.slice(0,Math.max(3,Math.round(c.density/7))).map(o=>({x:.5+.32*Math.sin(o.phase+t*.22*o.s),y:((o.y-t*.045*o.s)%1+1)%1,r:o.r}));
 return (x,y)=>{let f=0;for(const o of q){const dx=(x-o.x)*1.5,dy=Math.min(Math.abs(y-o.y),Math.abs(y-o.y+1),Math.abs(y-o.y-1));f+=o.r*o.r/(dx*dx+dy*dy+.004);}const wax=1/(1+Math.exp(-(f-1.05)*5));const glow=f/(f+1.6);return .04+.67*wax+.28*glow;};
},r=>blobs(r,16));}
