import {TAU,dot,line,particles,fade,color} from './common.js';
// Kaleidoscope: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,Math.max(8,p.density>>2));return(c,w,h,t)=>{fade(c,w,h,p);const m=Math.min(w,h)*.44;for(let i=0;i<a.length;i++){const q=a[i],rad=m*q.b*p.scale*(.7+.3*Math.sin(t*p.speed+q.a));for(let j=0;j<p.symmetry;j++){const an=j*TAU/p.symmetry+(j%2?-1:1)*(q.a+t*.2*p.speed);line(c,w/2+Math.cos(an)*rad*.6,h/2+Math.sin(an)*rad*.6,w/2+Math.cos(an+.2)*rad,h/2+Math.sin(an+.2)*rad,color(p,i),1+q.s);}}};}
