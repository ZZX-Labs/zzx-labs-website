/* Terminal rain renderer. The visual PRNG is independent of cryptographic output. */
const sets = {
  ascii: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz@#$%&*+-=<>:;[]{}',
  binary: '01', hex: '0123456789ABCDEF',
  kana: 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789'
};
const mod = (n,m) => ((n % m) + m) % m;
function mix(n) { n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return (n^(n>>>16))>>>0; }
export function createRain(preset, random, profile) {
  // Precompute column identities so density or size changes do not consume fresh entropy per frame.
  const columns = Array.from({length:160},()=>({phase:random(),rate:.55+random()*1.4,seed:Math.floor(random()*4294967296),length:.65+random()*.65,gate:random()}));
  const chars=Array.from(sets[profile.chars]);
  return {draw(ctx,w,h,time,settings) {
    const font=Math.max(8,Math.round(15*settings.scale));
    const cell=Math.max(6,Math.round(font*.73)), row=Math.max(9,Math.round(font*1.12));
    const rows=Math.ceil(h/row), count=Math.min(columns.length,Math.ceil(w/cell));
    ctx.globalAlpha=1;ctx.fillStyle=preset.background;ctx.fillRect(0,0,w,h);
    ctx.font=`${settings.bold?'bold ':''}${font}px "IBMPlexMono", monospace`;
    ctx.textBaseline='top';ctx.textAlign='center';
    for(let x=0;x<count;x++) {
      const c=columns[x];if(c.gate>settings.density/100)continue;
      const direction=profile.direction==='up'||(profile.direction==='alternate'&&x%2)?-1:1;
      const len=Math.max(4,Math.min(rows+3,Math.round(preset.trail*c.length)));
      const cycle=rows+len+3;
      const speed=7*settings.speed*(profile.asynchronous?c.rate:1);
      const pos=c.phase*cycle+time*speed;
      const head=Math.floor(mod(pos,cycle))-3;
      const pass=Math.floor(pos/cycle);
      const flicker=Math.floor(time*settings.speed*3);
      for(let j=0;j<len;j++) {
        const y=head-j;if(y<0||y>=rows)continue;
        const ry=direction===1?y:rows-1-y;
        const index=mix(c.seed^Math.imul(y+pass*rows,0x9e3779b1)^(j===0?flicker:0));
        const fade=1-j/len;
        ctx.fillStyle=j===0&&settings.head?preset.palette[2]:fade>.38?preset.palette[1]:preset.palette[0];
        ctx.globalAlpha=j===0&&settings.head?1:Math.max(.14,fade*(profile.pulse?.7+.3*Math.sin(time*2+x*.22):1));
        ctx.fillText(chars[index%chars.length],x*cell+cell/2,ry*row);
      }
    }
    if(profile.scan){const y=mod(time*row*settings.speed*4,h);ctx.globalAlpha=.16;ctx.fillStyle=preset.palette[1];ctx.fillRect(0,y,w,Math.max(2,row/3));}
    ctx.globalAlpha=1;
  }};
}
