// Radix-2 FFT, one-sided peak amplitude spectrum with coherent-gain correction.
export function spectrum(input,rate,window='hann',reference=1){
 const n=input.length;if(n<4||(n&(n-1)))throw Error('FFT size must be a power of two');
 const re=new Float64Array(n),im=new Float64Array(n);let gain=0;
 for(let i=0;i<n;i++){const w=window==='hann'?.5-.5*Math.cos(2*Math.PI*i/(n-1)):1;re[i]=input[i]*w;gain+=w;}
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j)[re[i],re[j]]=[re[j],re[i]];}
 for(let len=2;len<=n;len*=2){const a=-2*Math.PI/len;for(let i=0;i<n;i+=len)for(let j=0;j<len/2;j++){const k=i+j,l=k+len/2,c=Math.cos(a*j),s=Math.sin(a*j),r=re[l]*c-im[l]*s,m=re[l]*s+im[l]*c;re[l]=re[k]-r;im[l]=im[k]-m;re[k]+=r;im[k]+=m;}}
 const db=new Float64Array(n/2+1);let peak=1;
 for(let i=0;i<db.length;i++){const v=Math.hypot(re[i],im[i])*(i===0||i===n/2?1:2)/gain/reference;db[i]=20*Math.log10(Math.max(v,1e-8));if(i>0&&db[i]>db[peak])peak=i;}
 return {db,binHz:rate/n,peakHz:peak*rate/n,peakDb:db[peak]};
}
