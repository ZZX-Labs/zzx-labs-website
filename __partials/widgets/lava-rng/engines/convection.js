import {field,phases,TAU} from './common.js';
// Rolling thermal cells with moving boundaries.
export function create(p,r){return field(p,r,(s,p,t,c)=>{const n=2+c.density/24;return(x,y)=>{const u=x+ .09*Math.sin(y*TAU*2+t*.3+s[0]);const a=Math.sin(u*TAU*n+s[1])*Math.cos(y*TAU*1.6-t*.35+s[2]);const b=Math.cos((u+y)*TAU*2+t*.19+s[3]);return .5+.36*a+.12*b;};},phases);}
