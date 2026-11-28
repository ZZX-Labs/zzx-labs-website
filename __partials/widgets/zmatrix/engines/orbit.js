import {TAU,particles,character,alphabets,frame,finish,count,tail} from './common.js';
export function create(p,random){const rings=particles(random,32);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 for(let i=0;i<count(s,rings.length);i++){const a=rings[i],r=.12+a.x*.9,len=tail(s,16),rot=a.y*TAU+t*.11;
 for(let j=len-1;j>=0;j--){const angle=a.phase*TAU+t*.7*a.rate-j*.14*(i%2?1:-1);const x=Math.cos(angle)*w*r*.46,y=Math.sin(angle)*h*r*(.12+.32*(1-s.depth*a.z));
  glyph(w/2+x*Math.cos(rot)-y*Math.sin(rot),h/2+x*Math.sin(rot)+y*Math.cos(rot),9+5*(Math.sin(angle)+1)*s.depth,(1-j/len)*(.55+.45*Math.sin(angle)**2),character(alphabets.base32,a.seed,j+Math.floor(t)),j===0);}
 }finish(ctx);}};}
