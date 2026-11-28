import {TAU,dot,line,particles,fade,color} from './common.js';
// Lissajous: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,4);return(c,w,h,t)=>{fade(c,w,h,p);for(let j=0;j<a.length;j++){const q=a[j],f=2+Math.floor(q.b*6),g=2+Math.floor(q.k*6);c.strokeStyle=color(p,j);c.beginPath();for(let i=0;i<=240;i++){const z=i/240*TAU,x=w/2+Math.sin(z*f+t*.28*p.speed+q.a)*w*.4*p.scale,y=h/2+Math.cos(z*g-t*.19*p.speed)*h*.4;i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();}};}
