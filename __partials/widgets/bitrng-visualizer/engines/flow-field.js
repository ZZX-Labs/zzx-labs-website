import {TAU,dot,line,particles,fade,color} from './common.js';
// Flow Field: deterministic animation state from visual-only seed.
export function create(r,p){const a=particles(r,p.density);let last=0;return(c,w,h,t)=>{fade(c,w,h,p);const dt=Math.min(.1,t-last||.03);last=t;for(let i=0;i<a.length;i++){const q=a[i],x=q.x,y=q.y,f=Math.sin(x*11+t*.45)+Math.cos(y*10-t*.37);q.x=(x+Math.cos(f*3)*dt*.12*p.speed+1)%1;q.y=(y+Math.sin(f*3)*dt*.12*p.speed+1)%1;if(Math.abs(q.x-x)<.5&&Math.abs(q.y-y)<.5)line(c,x*w,y*h,q.x*w,q.y*h,color(p,i),1+q.s);}};}
