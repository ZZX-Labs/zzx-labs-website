export function measure(a,rate){
 if(!a.length)return null;
 let min=Infinity,max=-Infinity,sum=0,sq=0;
 for(const v of a){min=Math.min(min,v);max=Math.max(max,v);sum+=v;sq+=v*v;}
 const mean=sum/a.length,rms=Math.sqrt(sq/a.length),acRms=Math.sqrt(Math.max(0,rms*rms-mean*mean));
 const crossings=[];if(max-min>1e-8)for(let i=1;i<a.length;i++)if(a[i-1]<mean&&a[i]>=mean)crossings.push(i-1+(mean-a[i-1])/(a[i]-a[i-1]));
 const hz=crossings.length>=2?(crossings.length-1)*rate/(crossings.at(-1)-crossings[0]):null;
 return {min,max,mean,rms,acRms,pp:max-min,hz};
}
export function triggerIndex(a,level,slope,from,to){
 for(let i=Math.max(1,from);i<Math.min(a.length,to);i++){
  if(slope==='rising'?a[i-1]<level&&a[i]>=level:a[i-1]>level&&a[i]<=level)return i;
 }return -1;
}
