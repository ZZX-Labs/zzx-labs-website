import {mod,hash,particles,character,alphabets,frame,finish,project} from './common.js';
// Tilted glyph grid with moving depth planes and a traveling scan front.
export function create(p,random){const points=particles(random,28*18);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 const cols=28,rows=18;
 for(let i=0;i<points.length;i++){const a=points[i];if(a.gate>s.density/100)continue;const c=i%cols,r=Math.floor(i/cols),z=mod(r/rows-t*.18,1),scan=mod(c/cols+z-t*.4,1);if(scan>s.trail/32+.18)continue;
  const [x,y,f]=project(w,h,(c/(cols-1)-.5)*2.0,(z-.4)*1.55,z,s.depth);const wave=Math.sin(c*.45+t+a.y)*h*.025;
  glyph(x,y+wave,8+f*8,(1-scan)*(.4+f*.4),character(alphabets.binary,a.seed,Math.floor(t*4)+r),scan<.07);
 }finish(ctx);}};}
