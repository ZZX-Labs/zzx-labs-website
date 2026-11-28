import {TAU,dot,line,particles,fade,color} from './common.js';
// Ribbons: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,Math.max(4,p.density>>4));return(c,w,h,t)=>{fade(c,w,h,p);for(let j=0;j<a.length;j++){const q=a[j];c.strokeStyle=color(p,j);c.lineWidth=1+q.s*3;c.beginPath();for(let i=0;i<=100;i++){const x=i*w/100,y=h/2+Math.sin(i*.08*p.scale+q.a+t*p.speed*q.s)*h*.23+Math.cos(i*.04+q.b*7-t*.5)*h*.13;i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();}};}
