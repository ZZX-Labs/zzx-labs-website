import {field,blobs,TAU} from './common.js';
// Thermal columns taper toward the top and bend as they rise.
export function create(p,r){return field(p,r,(b,p,t,c)=>{const q=b.slice(0,Math.max(2,Math.round(c.density/15)));return(x,y)=>{let sum=0;for(const o of q){const center=o.x+.09*Math.sin((1-y)*TAU+t*.4+o.phase);const width=.025+o.r*(.3+y);const z=(x-center)/width;sum+=Math.exp(-z*z)*(.35+.65*y)*(.7+.3*Math.cos(y*TAU*2+t*.5+o.phase));}return 1-Math.exp(-sum*1.7);};},r=>blobs(r,8));}
