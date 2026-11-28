import {mod,particles,character,alphabets,frame,finish,count,tail} from './common.js';
// Staggered horizontal packet lanes. Hex symbols are synthetic, not decoded data.
export function create(p,random){const lanes=particles(random,48);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 const n=count(s,lanes.length),height=h/n;
 for(let i=0;i<n;i++){const a=lanes[i],dir=i%2?1:-1,depth=.55+a.z*s.depth*.7,len=tail(s,16),cell=Math.max(8,12*s.scale*depth);
  const y=(i+.5)*height+Math.sin(t*.7+a.phase*6)*height*.2;
  for(let j=len-1;j>=0;j--){const x=mod(a.x*(w+cell*len)+dir*(t*90*a.rate-j*cell),w+cell*len)-cell*len/2;
   glyph(x,y,12*depth,(1-j/len)*(.6+a.z*.4),character(alphabets.hex,a.seed,j+Math.floor(t*2)),j===0);}
 }finish(ctx);}};}
