// Visual-only entropy. No private BitRNG output is consumed.
export { freshSeed, visualRandom } from '../../bitrng-visualizer/engines/entropy.js';
export const TAU = Math.PI * 2;
export const clamp = (v, lo=0, hi=1) => Math.max(lo,Math.min(hi,v));
export function colors(p) {
  const stops=[p.background,...p.palette].map(hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)));
  const lut=new Uint8ClampedArray(256*4);
  for(let i=0;i<256;i++) { const x=i/255*(stops.length-1),j=Math.min(stops.length-2,Math.floor(x)),f=x-j;
    for(let k=0;k<3;k++)lut[i*4+k]=stops[j][k]*(1-f)+stops[j+1][k]*f;
    lut[i*4+3]=255;
  } return lut;
}
export function blobs(random,n) {return Array.from({length:n},()=>({x:random(),y:random(),r:.035+random()*.12,phase:random()*TAU,s:.3+random()*.8}));}
export function field(p,random,evaluate,setup=()=>null) {
  const state=setup(random),lut=colors(p);let image;
  return { draw(ctx,w,h,t,controls) {
    if(!image||image.width!==w||image.height!==h)image=ctx.createImageData(w,h);
    const a=image.data, scale=controls.scale, phase=t*controls.speed;
    const sample=evaluate(state,p,phase,controls);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      const u=(x/w-.5)/scale+.5,v=(y/h-.5)/scale+.5;
      const v0=clamp(sample(u,v));const j=Math.round(v0*255)*4;
      a[i]=lut[j];a[i+1]=lut[j+1];a[i+2]=lut[j+2];a[i+3]=255;
    }ctx.putImageData(image,0,0);
  }};
}
export function phases(r,n=8){return Array.from({length:n},()=>r()*TAU);}
