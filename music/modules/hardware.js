// Shared hardware control primitives. Native ranges retain keyboard and AT semantics.
// A drag is relative (like a hardware encoder); changes commit on release.
export function paintRotary(input, label) {
    if (!input) return;
    const min = Number(input.min),
        max = Number(input.max),
        value = Number(input.value);
    const fraction = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
    const dial = input.closest('.mp-dial');
    dial.style.setProperty('--dial-angle', `${-135 + 270*fraction}deg`);
    dial.style.setProperty('--dial-fill', `${270*fraction}deg`);
    dial.classList.toggle('is-disabled', input.disabled);
    input.setAttribute('aria-valuetext', String(label));
}
export function bindRotary(input) {
    let drag = null;
    const emit = type => input.dispatchEvent(new Event(type, {
        bubbles: true
    }));
    const apply = value => {
        const min = Number(input.min),
            max = Number(input.max),
            step = Number(input.step) || 1;
        const next = Math.max(min, Math.min(max, min + Math.round((value - min) / step) * step));
        const previous = input.value;
        input.value = String(next);
        if (input.value !== previous) emit('input');
    };
    input.addEventListener('pointerdown', e => {
        if (input.disabled || e.button !== 0 || drag) return;
        e.preventDefault();
        input.focus({
            preventScroll: true
        });
        drag = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            value: Number(input.value)
        };
        input.dataset.adjusting = '1';
        input.setPointerCapture(e.pointerId);
    });
    input.addEventListener('pointermove', e => {
        if (drag?.id !== e.pointerId) return;
        const span = Number(input.max) - Number(input.min);
        apply(drag.value + ((drag.y - e.clientY) + (e.clientX - drag.x)) * span / 140);
    });

    function finish(e, cancel = false) {
        if (drag?.id !== e.pointerId) return;
        const previous = drag.value;
        drag = null;
        delete input.dataset.adjusting;
        if (cancel) apply(previous);
        else if (Number(input.value) !== previous) emit('change');
    }
    input.addEventListener('pointerup', e => finish(e));
    input.addEventListener('pointercancel', e => finish(e, true));
    input.addEventListener('lostpointercapture', e => finish(e, true));
    // Native arrow, Home, End and Page keys work without custom keyboard handling.
}
