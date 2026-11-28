import {field,blobs} from './common.js';
// Ascending hollow rings and refraction-like highlights.
export function create(p,r){return field(p,r,(b,p,t,c)=>{const q=b.slice(0,Math.max(4,Math.round(c.density/4))).map(o=>[o.x+.04*Math.sin(t*.5+o.phase),((o.y-t*.055*o.s)%1+1)%1,o.r*.65]);return(x,y)=>{let f=0;for(const [u,v,r] of q){const dx=(x-u)*1.5,dy=y-v;const d=Math.sqrt(dx*dx+dy*dy);f=Math.max(f,Math.exp(-(((d-r)/.012)**2))*(.65+.35*Math.cos(Math.atan2(dy,dx)+2)));}return .08+.9*f;};},r=>blobs(r,28));}
