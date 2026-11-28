export const TAU=Math.PI*2;
export function dot(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,Math.max(.2,r),0,TAU);c.fill();}
export function line(c,x,y,X,Y,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();}
export function particles(r,n){return Array.from({length:n},()=>({x:r(),y:r(),a:r()*TAU,b:r(),s:.2+r()*.8,k:r()}));}
export function fade(c,w,h,p){c.globalAlpha=p.trail;c.fillStyle=p.background;c.fillRect(0,0,w,h);c.globalAlpha=1;}
export function color(p,i){return p.palette[i%p.palette.length];}
