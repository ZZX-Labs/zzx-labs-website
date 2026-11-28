import {field,phases,TAU} from './common.js';
// Spiral flow with radial modulation and drifting center.
export function create(p,r){return field(p,r,(s,p,t,c)=>{const cx=.5+.13*Math.sin(t*.16+s[0]),cy=.5+.13*Math.cos(t*.19+s[1]);const n=2+Math.floor(c.density/20);return(x,y)=>{const dx=(x-cx)*1.5,dy=y-cy,a=Math.atan2(dy,dx),d=Math.hypot(dx,dy);const f=Math.sin(a*n+d*TAU*3-t*.65+s[2]);const g=Math.cos(d*TAU*4+t*.2+s[3]);return .5+.35*f+.12*g;};},phases);}
