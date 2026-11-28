// Ideal laboratory signal model. Values are simulated volts, not physical measurements.
export const waves=['Sine','Square','Triangle','Sawtooth','Pulse','Noise','DC'];
export const frequencies=[1,2,5,10,20,50,60,100,200,440,500,1000,2000,5000,10000];
export const timebases=[.00005,.0001,.0002,.0005,.001,.002,.005,.01,.02,.05,.1];
export const gains=[.01,.02,.05,.1,.2,.5,1,2,5,10];
export const ratios=[.25,.5,1,2,4];
export function sample(t,s,channel=0){
 const f=frequencies[s.frequency]*(channel?ratios[s.ratio]:1), p=((t*f+(channel?s.phase/360:0))%1+1)%1;
 let v=0;switch(waves[s.wave]){
 case 'Sine':v=Math.sin(2*Math.PI*p);break;
 case 'Square':v=p<.5?1:-1;break;
 case 'Triangle':v=1-4*Math.abs(p-.5);break;
 case 'Sawtooth':v=2*p-1;break;
 case 'Pulse':v=p<s.duty/100?1:-1;break;
 case 'Noise':{let x=(Math.floor(t*48000)+(channel?173:0))|0;x=Math.imul(x^0x91e10da5,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);v=((x^(x>>>16))>>>0)/2147483648-1;break;}
 case 'DC':v=1;break;
 }
 return s.offset+(s.amplitude/2)*(channel?.65:1)*v;
}
export function acquire(s,channel,start,rate,count){return Float64Array.from({length:count},(_,i)=>sample(start+i/rate,s,channel));}
export function acCouple(a){const mean=a.reduce((x,y)=>x+y,0)/a.length;return Float64Array.from(a,x=>x-mean);}
