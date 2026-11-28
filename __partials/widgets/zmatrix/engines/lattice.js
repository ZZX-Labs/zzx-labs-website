import {TAU,mod,particles,character,alphabets,frame,finish,project} from './common.js';
// Three stacked binary planes, with independent phase and a rotating wave envelope.
export function create(p,random){const nodes=particles(random,3*20*12);return {draw(ctx,w,h,time,s){const glyph=frame(ctx,w,h,p,s),t=time*s.speed;
 for(let i=nodes.length-1;i>=0;i--){const a=nodes[i];if(a.gate>s.density/100)continue;const layer=Math.floor(i/240),c=i%20,r=Math.floor(i/20)%12;
  const z=.18+layer*.42+s.depth*.08*Math.sin(t+layer);const x=(c/19-.5)*2.15+Math.sin(t*.5+layer)*.18;const y=(r/11-.5)*1.8+Math.cos(t*.5+layer)*.12;
  const [px,py,f]=project(w,h,x,y,z,s.depth);const wave=mod((c+r)*.07-t*.35+layer*.2,1);if(wave>s.trail/32+.18)continue;
  glyph(px,py,9+f*7,(1-wave)*(.9-layer*.18),character(alphabets.binary,a.seed,Math.floor(t*3)+layer),wave<.06);
 }finish(ctx);}};}
