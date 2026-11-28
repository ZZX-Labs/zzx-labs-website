import {field,phases,TAU} from './common.js';
// Layered viscous ribbons, folded by coupled oscillations.
export function create(p,r){return field(p,r,(s,p,t,c)=>{const n=3+c.density/12;return(x,y)=>{const u=y+.12*Math.sin(x*TAU*1.8+t*.28+s[0])+.06*Math.sin(x*TAU*4-t*.13+s[1]);const f=Math.sin(u*TAU*n+Math.cos(x*TAU+s[2])*1.8);return .12+.86*Math.pow(.5+.5*f,3);};},phases);}
