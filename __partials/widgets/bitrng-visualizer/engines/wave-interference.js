import {TAU,dot,line,particles,fade,color} from './common.js';
// Wave Interference: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,5);return(c,w,h,t)=>{const step=Math.max(8,Math.ceil(Math.max(w,h)/120));for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){let f=0;for(const q of a)f+=Math.sin(Math.hypot(x/w-q.x,y/h-q.y)*28*p.scale-t*2*p.speed+q.a);f=(f/a.length+1)/2;c.fillStyle=color(p,Math.min(2,Math.floor(f*3)));c.globalAlpha=.2+.8*f;c.fillRect(x,y,step,step);}c.globalAlpha=1;};}
