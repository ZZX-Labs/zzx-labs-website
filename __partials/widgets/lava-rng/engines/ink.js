import {field,phases,TAU} from './common.js';
// Warped interference bands, resembling pigment diffusing in liquid.
export function create(p,r){return field(p,r,(s,p,t,c)=>{const n=2+c.density/30;return(x,y)=>{const u=x+.16*Math.sin(y*TAU*n+t*.17+s[0]);const v=y+.18*Math.cos(x*TAU*2-t*.23+s[1]);const f=Math.sin((u+v)*TAU*n+s[2]+Math.sin(v*TAU*2+s[3])*2);return .1+.88*Math.pow(.5+.5*f,2);};},phases);}
