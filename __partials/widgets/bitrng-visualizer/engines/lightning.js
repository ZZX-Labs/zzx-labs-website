import {TAU,dot,line,particles,fade,color} from './common.js';
// Lightning: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,Math.max(5,p.density>>3));return(c,w,h,t)=>{fade(c,w,h,p);for(let j=0;j<a.length;j++){const q=a[j];c.globalAlpha=.15+.65*(.5+.5*Math.sin(t*1.2*p.speed+q.a));c.strokeStyle=color(p,j);c.lineWidth=1+q.s*2;c.beginPath();let x=q.x*w;c.moveTo(x,0);for(let i=1;i<=12;i++){x+=Math.sin(i*12.7+q.a*23+t*9)*w*.045*p.scale;c.lineTo(x,i*h/12);}c.stroke();}c.globalAlpha=1;};}
