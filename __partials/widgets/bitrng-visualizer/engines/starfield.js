import {TAU,dot,line,particles,fade,color} from './common.js';
// Starfield: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);return(c,w,h,t)=>{fade(c,w,h,p);for(let i=0;i<a.length;i++){const q=a[i],z=1-((q.b+t*.13*p.speed*q.s)%1),rad=(1-z)*Math.min(w,h)*.75*p.scale;const x=w/2+Math.cos(q.a)*rad,y=h/2+Math.sin(q.a)*rad;line(c,x,y,w/2+Math.cos(q.a)*(rad-12*(1-z)),h/2+Math.sin(q.a)*(rad-12*(1-z)),color(p,i),1+2*(1-z));}};}
