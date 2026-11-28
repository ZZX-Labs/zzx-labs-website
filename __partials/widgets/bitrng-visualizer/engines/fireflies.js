import {TAU,dot,line,particles,fade,color} from './common.js';
// Fireflies: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);return(c,w,h,t)=>{fade(c,w,h,p);for(let i=0;i<a.length;i++){const q=a[i],x=w*(.5+.46*Math.sin(q.a+t*.31*p.speed*q.s)),y=h*(.5+.45*Math.cos(q.b*TAU+t*.27*p.speed));c.globalAlpha=.1+.9*Math.pow(.5+.5*Math.sin(t*2+q.a),3);dot(c,x,y,1+q.s*4*p.scale,color(p,i));}c.globalAlpha=1;};}
