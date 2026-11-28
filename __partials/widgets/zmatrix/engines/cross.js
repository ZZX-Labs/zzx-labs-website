import {mod,particles,character,alphabets,frame,finish,count,tail} from './common.js';
export function create(p,random){const streams=particles(random,100);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 for(let i=0;i<count(s,streams.length);i++){const a=streams[i],dir=i%2?1:-1,layer=.55+a.z*s.depth,len=tail(s,12),cell=12*s.scale*layer;
 for(let j=len-1;j>=0;j--){const u=t*a.rate*.14-j*cell/w, x=mod(a.x+dir*u,1.12)*w-w*.06, y=mod(a.y+u*(i%3===0?-1:1)*w/h*.52,1.12)*h-h*.06;
  glyph(x,y,11*layer,(1-j/len)*Math.min(1,layer),character(alphabets.kana,a.seed,j+Math.floor(t*2)),j===0);}
 }finish(ctx);}};}
