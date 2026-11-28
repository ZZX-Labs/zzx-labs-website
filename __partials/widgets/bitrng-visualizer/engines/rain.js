import {TAU,dot,line,particles,fade,color} from './common.js';
// Entropy Rain: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);return(c,w,h,t)=>{fade(c,w,h,p);c.font='12px monospace';for(let i=0;i<a.length;i++){const q=a[i],y=((q.y+t*.12*p.speed*q.s)%1)*h;c.fillStyle=color(p,i);c.fillText(((Math.floor(t*6)+Math.floor(q.k*65536))%16).toString(16),q.x*w,y);}};}
