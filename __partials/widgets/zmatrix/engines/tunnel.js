import {TAU,mod,particles,character,alphabets,frame,finish,project,count,tail} from './common.js';
// Project multiple longitudinal glyph streams through a perspective tunnel.
export function create(p,random){
 const streams=particles(random,112);
 return {draw(ctx,w,h,time,s){
  const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
  for(let i=0;i<count(s,streams.length);i++){
   const a=streams[i],angle=a.x*TAU+t*.09*(a.y>.5?1:-1),radius=.12+a.y*1.22;
   const len=tail(s,16);
   for(let j=len-1;j>=0;j--){
    const z=mod(a.z-t*.16*a.rate+j*.071,1.3);
    const [x,y,f]=project(w,h,Math.cos(angle)*radius,Math.sin(angle)*radius*1.1,z,s.depth);
    glyph(x,y,8+f*7,(.22+.78*(1-j/len))*Math.min(1,.45+f*.7),character(alphabets.hex,a.seed,Math.floor(z*31)+j),j===0);
   }
  }finish(ctx);
 }};
}
