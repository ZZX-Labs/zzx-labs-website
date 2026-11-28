import {TAU,dot,line,particles,fade,color} from './common.js';
// Tessellation: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,64);return(c,w,h,t)=>{c.fillStyle=p.background;c.fillRect(0,0,w,h);const s=Math.max(12,36/p.scale);for(let y=0,j=0;y<h+s;y+=s,j++)for(let x=0,i=0;x<w+s;x+=s,i++){const q=a[(i+j*13)%a.length];c.globalAlpha=.15+.8*(.5+.5*Math.sin(q.a+t*p.speed+Math.hypot(i,j)*.3));c.fillStyle=color(p,i+j+Math.floor(q.b*3));c.beginPath();c.moveTo(x,y);c.lineTo(x+s,y);c.lineTo(x+(i+j)%2*s,y+s);c.fill();}c.globalAlpha=1;};}
