/* Shared rotary ranges: native keyboard controls and relative pointer adjustment. */
const bindings=new WeakMap();
function bounds(input){const min=Number(input.min||0),max=Number(input.max||100),raw=input.step==='any'?(max-min)/1000:Number(input.step||1);return {min,max,step:raw>0?raw:1};}
export function paintRotary(input,label){if(!input)return;const {min,max}=bounds(input),t=max>min?Math.max(0,Math.min(1,(Number(input.value)-min)/(max-min))):0;const dial=input.closest('.mp-dial')||input.parentElement;dial?.style.setProperty('--dial-angle',`${-135+t*270}deg`);dial?.style.setProperty('--dial-fill',`${t*270}deg`);if(label!==undefined)input.setAttribute('aria-valuetext',String(label));}
export function bindRotary(input){
 if(!input||bindings.has(input))return bindings.get(input);let drag=null;const life=new AbortController(),on=(type,fn)=>input.addEventListener(type,fn,{signal:life.signal});
 function finish(e){if(!drag||drag.id!==e.pointerId)return;const changed=drag.changed;drag=null;delete input.dataset.adjusting;try{input.releasePointerCapture(e.pointerId);}catch(_){}if(changed)input.dispatchEvent(new Event('change',{bubbles:true}));}
 on('pointerdown',e=>{if(input.disabled||e.button!==0)return;e.preventDefault();input.focus();try{input.setPointerCapture(e.pointerId);}catch(_){}input.dataset.adjusting='1';drag={id:e.pointerId,x:e.clientX,y:e.clientY,value:Number(input.value),changed:false};});
 on('pointermove',e=>{if(!drag||drag.id!==e.pointerId||input.disabled)return;const {min,max,step}=bounds(input),raw=drag.value+(e.clientX-drag.x+drag.y-e.clientY)*(max-min)/(e.shiftKey?1200:180),value=Math.max(min,Math.min(max,min+Math.round((raw-min)/step)*step));if(value===Number(input.value))return;input.value=String(Number(value.toPrecision(12)));drag.changed=true;paintRotary(input);input.dispatchEvent(new Event('input',{bubbles:true}));});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(event,finish);on('input',()=>paintRotary(input));on('change',()=>paintRotary(input));paintRotary(input);
 const dispose=()=>{life.abort();delete input.dataset.adjusting;bindings.delete(input);};bindings.set(input,dispose);return dispose;
}
