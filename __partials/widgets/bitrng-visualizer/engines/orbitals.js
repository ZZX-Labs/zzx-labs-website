import {TAU,dot,line,particles,fade,color} from './common.js';
// Orbitals: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);return(c,w,h,t)=>{fade(c,w,h,p);const m=Math.min(w,h);for(let i=0;i<a.length;i++){const q=a[i],an=q.a+t*p.speed*q.s,rad=m*(.08+q.b*.36)*p.scale,tilt=q.k*TAU;let x=Math.cos(an)*rad,y=Math.sin(an)*rad*(.2+.5*q.k);dot(c,w/2+x*Math.cos(tilt)-y*Math.sin(tilt),h/2+x*Math.sin(tilt)+y*Math.cos(tilt),1.5,color(p,i));}};}
