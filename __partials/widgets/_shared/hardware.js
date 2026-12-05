/* ZZX hardware v2 — native range-backed rotary instruments.
 * ES module; no extra polling, markup replacement or synthetic slider role.
 * The browser is authoritative for step alignment and value sanitization.
 */
const bindings = new WeakMap();
const DRAG_PIXELS = 120;
const FINE_FACTOR = 10;
const SWEEP = 270;
const KEYS = Object.freeze({ArrowUp:1, ArrowRight:1, ArrowDown:-1, ArrowLeft:-1, PageUp:10, PageDown:-10});
const clamp = (n, min, max) => Math.min(max, Math.max(min,n));
const isRange = input => !!input && input.localName === 'input' && input.type === 'range';
const numeric = (raw, fallback) => typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : fallback;
function bounds(input) {
  const min = numeric(input.min,0);
  const max = Math.max(min,numeric(input.max,100));
  const span = max-min;
  const any = input.step === 'any';
  const step = any ? span/1000 : numeric(input.step,1);
  return {min,max,span,any,step:Number.isFinite(step)&&step>0?step:1};
}
function usable(input) {
  const {span} = bounds(input);
  return isRange(input) && input.isConnected && !input.matches(':disabled') && Number.isFinite(span) && span>0;
}
function read(input) { return input.valueAsNumber; }
function paintProperty(element,key,value) {
  if (element && element.style.getPropertyValue(key)!==value) element.style.setProperty(key,value);
}
export function paintRotary(input,label) {
  if (!isRange(input)) return;
  const {min,span} = bounds(input);
  const value = read(input);
  const t = span>0 && Number.isFinite(span) && Number.isFinite(value) ? clamp((value-min)/span,0,1) : 0;
  const dial = input.closest('.mp-dial') || input.parentElement;
  paintProperty(dial,'--dial-angle',`${-135+t*SWEEP}deg`);
  paintProperty(dial,'--dial-fill',`${t*SWEEP}deg`);
  paintProperty(dial,'--zzx-knob-value',String(t));
  const modern = input.closest('.zzx-knob');
  if (modern !== dial) paintProperty(modern,'--zzx-knob-value',String(t));
  // Application-specific units remain owned by the caller, not this module.
  if (label !== undefined && input.getAttribute('aria-valuetext')!==String(label)) input.setAttribute('aria-valuetext',String(label));
}
export function bindRotary(input) {
  if (!isRange(input)) return undefined;
  if (bindings.has(input)) return bindings.get(input);
  const doc = input.ownerDocument, win = doc.defaultView;
  if (!win) return undefined;
  const life = new win.AbortController();
  const opts = {signal:life.signal};
  const on = (type,fn) => input.addEventListener(type,fn,opts);
  const oldTouch = input.style.getPropertyValue('touch-action');
  const oldPriority = input.style.getPropertyPriority('touch-action');
  input.style.setProperty('touch-action','none');
  let drag = null;
  function emit(type) { if (!life.signal.aborted) input.dispatchEvent(new win.Event(type,{bubbles:true})); }
  function finish(commit=true) {
    const active = drag;
    if (!active) return;
    drag = null;
    active.events.abort();
    delete input.dataset.adjusting;
    try { if (input.hasPointerCapture(active.id)) input.releasePointerCapture(active.id); } catch (_) {}
    if (commit && active.changed) emit('change');
  }
  function assign(raw,active=null) {
    if (!Number.isFinite(raw)) return false;
    const before = input.value;
    // Assign directly: native range sanitization uses the HTML step base
    // (min, then value attribute, then zero), avoiding floating-point drift.
    input.valueAsNumber = raw;
    const changed = input.value !== before;
    if (active) { active.last = input.value; if (changed) active.changed = true; }
    paintRotary(input);
    if (changed) emit('input');
    return changed;
  }
  function move(e) {
    const active = drag;
    if (!active || active.id !== e.pointerId) return;
    if (!usable(input)) { finish(); return; }
    if (!Number.isFinite(e.clientY)) return;
    if (e.cancelable) e.preventDefault();
    const {min,max,span} = bounds(input);
    const delta = active.y-e.clientY;
    active.y=e.clientY;
    // Preserve fractional movement until it crosses a native step. Rebase
    // only if an external controller has changed the visible value or bounds.
    if (active.last!==input.value || active.min!==min || active.max!==max) active.raw=read(input);
    active.min=min; active.max=max;
    active.raw=clamp(active.raw+delta*(span/DRAG_PIXELS)/(e.shiftKey?FINE_FACTOR:1),min,max);
    assign(active.raw,active);
  }
  function pointerEnd(e) { if (drag?.id===e.pointerId) finish(); }
  on('pointerdown',e=>{
    if (drag || !usable(input) || e.button!==0 || e.isPrimary===false || !Number.isFinite(e.clientY)) return;
    e.preventDefault();
    input.focus({preventScroll:true});
    if (life.signal.aborted || !usable(input)) return;
    const {min,max}=bounds(input), events=new win.AbortController();
    drag={id:e.pointerId,y:e.clientY,raw:read(input),last:input.value,min,max,changed:false,events};
    input.dataset.adjusting='1';
    // Window listeners are installed only during a drag, so loss of pointer
    // capture or leaving the element does not strand the adjustment state.
    const activeOpts={signal:events.signal,capture:true,passive:false};
    win.addEventListener('pointermove',move,activeOpts);
    win.addEventListener('pointerup',pointerEnd,activeOpts);
    win.addEventListener('pointercancel',pointerEnd,activeOpts);
    win.addEventListener('blur',()=>finish(),{signal:events.signal});
    win.addEventListener('pagehide',()=>finish(),{signal:events.signal});
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)finish();},{signal:events.signal});
    try { input.setPointerCapture(e.pointerId); } catch (_) {}
  });
  on('lostpointercapture',pointerEnd);
  on('blur',()=>finish());
  on('keydown',e=>{
    if (!usable(input) || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const direction=Object.hasOwn(KEYS,e.key)?KEYS[e.key]:0;
    if (!direction && e.key!=='Home' && e.key!=='End') return;
    e.preventDefault();
    if (drag) finish();
    if (life.signal.aborted || !usable(input)) return;
    const {min,max,any,step}=bounds(input);
    let changed=false;
    if (e.key==='Home' || e.key==='End') changed=assign(e.key==='Home'?min:max);
    else {
      const count=direction*(e.shiftKey&&Math.abs(direction)===1?10:1);
      if (any) changed=assign(clamp(read(input)+count*step,min,max));
      else {
        const before=input.value;
        // Native stepping also handles nonzero/attribute-defined step bases.
        try { if(count>0)input.stepUp(count); else input.stepDown(-count); }
        catch (_) { return; }
        changed=input.value!==before;
        paintRotary(input);
        if(changed)emit('input');
      }
    }
    if(changed)emit('change');
  });
  on('input',()=>paintRotary(input));
  on('change',()=>paintRotary(input));
  // Reflect live constraint changes without a polling loop. Form resets
  // change value properties after the reset event's default action.
  const observer=new win.MutationObserver(()=>{
    if(drag&&!usable(input))finish();
    paintRotary(input);
  });
  observer.observe(input,{attributes:true,attributeFilter:['min','max','step','value','disabled','type']});
  if(input.form)input.form.addEventListener('reset',()=>{
    win.setTimeout(()=>{if(!life.signal.aborted){finish(false);paintRotary(input);}},0);
  },opts);
  paintRotary(input);
  const dispose=()=>{
    if(life.signal.aborted)return;
    finish(false);
    life.abort();observer.disconnect();
    if(input.style.getPropertyValue('touch-action')==='none' && !input.style.getPropertyPriority('touch-action')){
      if(oldTouch)input.style.setProperty('touch-action',oldTouch,oldPriority);else input.style.removeProperty('touch-action');
    }
    if(bindings.get(input)===dispose)bindings.delete(input);
  };
  bindings.set(input,dispose);
  return dispose;
}
