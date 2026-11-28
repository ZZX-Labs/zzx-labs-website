import {TAU,dot,line,particles,fade,color} from './common.js';
// Nebula: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);return(c,w,h,t)=>{fade(c,w,h,p);for(let i=0;i<a.length;i++){const q=a[i],angle=q.a+t*.22*q.s*p.speed,rad=q.b*Math.min(w,h)*.46*p.scale;const x=w/2+Math.cos(angle)*rad,y=h/2+Math.sin(angle*1.3+t*.16)*rad*.66; c.globalAlpha=.15+q.k*.5;dot(c,x,y,1+q.s*3,color(p,i));}c.globalAlpha=1;};}
