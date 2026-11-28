import {TAU,dot,line,particles,fade,color} from './common.js';
// Terrain: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,12);return(c,w,h,t)=>{c.fillStyle=p.background;c.fillRect(0,0,w,h);for(let j=0;j<a.length;j++){const q=a[j];c.strokeStyle=color(p,j);c.globalAlpha=.35+j/a.length*.65;c.beginPath();for(let i=0;i<=80;i++){const x=i/80*w,y=h*(.14+j*.064)+Math.sin(i*.12*p.scale+q.a+t*.35*p.speed)*h*.07+Math.cos(i*.29+q.b*7)*h*.025;i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();}c.globalAlpha=1;};}
