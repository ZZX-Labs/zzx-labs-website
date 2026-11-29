// Accessible rotary behavior for native range inputs; no external dependency.
export function paintRotary(input,label){
 const min=Number(input.min)||0,max=Number(input.max)||0,value=Number(input.value)||0,t=max>min?Math.max(0,Math.min(1,(value-min)/(max-min))):0;
 input.parentElement?.style.setProperty('--dial-angle',(-135+t*270)+'deg');input.parentElement?.style.setProperty('--dial-fill',(t*270)+'deg');
 input.setAttribute('aria-valuetext',String(label??input.value));
}
export function bindRotary(input,{signal}={}){
 let dragging=false,startY=0,start=0;
 const opts=signal?{signal}:undefined;
 input.addEventListener('pointerdown',event=>{if(input.disabled||event.button!==0)return;event.preventDefault();input.focus();dragging=true;startY=event.clientY;start=Number(input.value);input.dataset.adjusting='1';input.setPointerCapture?.(event.pointerId);},opts);
 input.addEventListener('pointermove',event=>{if(!dragging)return;const min=Number(input.min),max=Number(input.max),step=Number(input.step)||1;const value=Math.max(min,Math.min(max,Math.round((start+(startY-event.clientY)/12*step)/step)*step));if(value!==Number(input.value)){input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));}},opts);
 const finish=()=>{if(!dragging)return;dragging=false;delete input.dataset.adjusting;input.dispatchEvent(new Event('change',{bubbles:true}));};
 input.addEventListener('pointerup',finish,opts);input.addEventListener('pointercancel',finish,opts);input.addEventListener('lostpointercapture',finish,opts);
}
