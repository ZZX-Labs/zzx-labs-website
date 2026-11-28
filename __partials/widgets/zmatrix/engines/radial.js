import {TAU,mod,particles,character,alphabets,frame,finish,count,tail} from './common.js';
export function create(p,random){
 const rays=particles(random,64);
 return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 for(let i=0;i<count(s,rays.length);i++){const a=rays[i],angle=a.x*TAU+t*.07*(a.y-.5),len=tail(s,14);
  for(let j=len-1;j>=0;j--){const r=mod(a.phase+t*.24*a.rate-j*.035,1.12);const bend=angle+r*s.depth*.95;
  glyph(w/2+Math.cos(bend)*r*w*.59,h/2+Math.sin(bend)*r*h*.62,8+12*r*s.depth,(1-j/len)*(.3+r*.7),character(alphabets.ascii,a.seed,Math.floor(t*3)+j),j===0);}
 }finish(ctx);}};
}
