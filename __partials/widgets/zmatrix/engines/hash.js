import {mod,particles,character,alphabets,frame,finish,count,tail} from './common.js';
// Synthetic hex words on staggered depth planes, not actual hashes of private material.
export function create(p,random){const words=particles(random,94);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 for(let i=0;i<count(s,words.length);i++){const a=words[i],z=.48+a.z*s.depth,cell=10*s.scale*z,len=tail(s,16),y=mod(a.y+t*.095*a.rate*(i%3===0?-1:1),1.14)*h-h*.07;
  const x=mod(a.x+Math.sin(t*.3+a.phase*6)*.035,1)*w;const pass=Math.floor((a.y+t*.095*a.rate)*4);
  for(let j=0;j<len;j++){glyph(x+j*cell,y,12*z,(.4+.6*z)*(1-j/(len+2)),character(alphabets.hex,a.seed,pass*32+j),j===0);}
 }finish(ctx);}};}
