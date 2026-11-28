import {TAU,dot,line,particles,fade,color} from './common.js';
// Plasma: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,4);return(c,w,h,t)=>{const step=Math.max(8,Math.ceil(Math.max(w,h)/120));for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const z=Math.sin(x/w*12*p.scale+t*p.speed+a[0].a)+Math.cos(y/h*13-t*.8+a[1].a)+Math.sin(Math.hypot(x/w-.5,y/h-.5)*22+t*.7+a[2].a);const f=(z+3)/6;c.fillStyle=color(p,Math.min(2,Math.floor(f*3)));c.globalAlpha=.35+.65*f;c.fillRect(x,y,step,step);}c.globalAlpha=1;};}
