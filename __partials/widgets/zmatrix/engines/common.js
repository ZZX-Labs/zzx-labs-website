/* Visual-only glyph primitives. No private keys, transaction data or external APIs. */
export const TAU = Math.PI * 2;
export const mod = (x,n) => ((x%n)+n)%n;
export const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
export const alphabets = {
  ascii:'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz@#$%&*+-=<>:;[]{}',
  hex:'0123456789ABCDEF', binary:'01', base32:'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  kana:'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789'
};
export function hash(n) {
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return (n^(n>>>16))>>>0;
}
export function particles(random,n) {
  return Array.from({length:n},()=>({x:random(),y:random(),z:random(),phase:random(),rate:.55+random()*1.25,seed:Math.floor(random()*4294967296),gate:random()}));
}
export function character(set,seed,index) {return set[hash(seed^Math.imul(index,0x9e3779b1))%set.length];}
export function frame(ctx,w,h,p,s) {
  ctx.globalAlpha=1;ctx.fillStyle=p.background;ctx.fillRect(0,0,w,h);
  ctx.textAlign='center';ctx.textBaseline='middle';
  let previousFont='';
  return (x,y,size,alpha,char,head=false)=>{
    if(x<-24||y<-24||x>w+24||y>h+24||alpha<=0)return;
    const n=Math.round(clamp(size*s.scale,6,32));
    const font=`${s.bold?'bold ':''}${n}px "IBMPlexMono", monospace`;
    if(previousFont!==font){ctx.font=font;previousFont=font;}
    ctx.globalAlpha=clamp(alpha,.06,1);
    ctx.fillStyle=head&&s.head?p.palette[2]:alpha>.25?p.palette[1]:p.palette[0];
    ctx.fillText(char,x,y);
  };
}
export function finish(ctx){ctx.globalAlpha=1;}
export function project(w,h,x,y,z,depth) {
  const f=1/(.55+z*(1+depth*2.5));
  return [w*.5+x*w*.5*f,h*.5+y*h*.5*f,f];
}
export const count = (s,n) => Math.max(1,Math.round(n*s.density/100));
export const tail = (s,n) => Math.max(2,Math.min(n,Math.round(s.trail/2)));
