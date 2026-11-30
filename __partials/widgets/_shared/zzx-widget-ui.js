/* Shared presentation, without cloning canvases or replacing module controllers. */
(function () {
  'use strict';
  const W = window, D = document;
  if (W.ZZXWidgetUI) return;
  const source = D.currentScript.src, managed = new Map(), macroMenus = new WeakSet();
  const stages = {
    'bitcoin-ticker':'.bitcoin-ticker__chart-stage',
    'price-24h':'[data-price24-stage]', 'volume-24h':'[data-volume24-stage]', 'high-low-24h':'[data-hl24-stage]',
    'mempool':'.mempool__chart', 'mempool-goggles':'[data-mg-block]', 'mempool-specs':'[data-ms-block]',
    'mempool-tiles':'[data-mt-stage]', 'mempool-mosaic':'[data-mm-block]', 'mempool-visualizer':'[data-mv-stage]',
    'cmatrix':'[data-cm="screen"]', 'zmatrix':'[data-zm="screen"]', 'lava-rng':'[data-lr="screen"]',
    'zzx-oscs':'[data-os="screen"]', 'bitrng-visualizer':'.brv-stage', 'videoplayer':'[data-v="stage"]',
    'btc-gif':'.btc-gif__stage', 'btc-gif-price':'.btc-gif-price__stage', 'gif-war-chest':'.gw-stage', 'meme-war-chest':'.mw-stage',
    'nodes':'.nodes__chart', 'hashrate':'[data-hr-chart]', 'hashrate-by-nation':'[data-hbn-rank-chart]',
    'global-power-grid':'[data-gpg-profile-chart],.gpg__history-chart,[data-gpg-timezone-chart]'
  };
  const moduleSlots = () => [...D.querySelectorAll('[data-hud-root] .btc-slot[data-widget]')];
  const rootOf = slot => [...slot.children].find(e => e.hasAttribute('data-widget-root'));
  const barOf = slot => [...slot.children].find(e => e.hasAttribute('data-widget-chrome'));
  let hardware = null, hardwareTask = null, scheduled = false;
  function rotaryModule() {
    if (!hardwareTask) hardwareTask = import(new URL('hardware.js',source).href).then(m => hardware = m).catch(e => { hardwareTask = null; console.warn('[Widget knobs]',e); return null; });
    return hardwareTask;
  }
  function resize(slot) {
    W.requestAnimationFrame(() => {
      W.dispatchEvent(new Event('resize'));
      slot.dispatchEvent(new CustomEvent('zzx:widget-resize',{bubbles:true,detail:{id:slot.dataset.widget}}));
    });
  }
  function button(label, action) {
    const b = D.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.widgetViewAction = action; return b;
  }
  function notice(slot,text) {
    const bar = barOf(slot); if (!bar) return;
    let node = bar.querySelector('[data-widget-view-status]');
    if (!node) { node = D.createElement('span'); node.dataset.widgetViewStatus = ''; node.setAttribute('role','status'); node.className = 'zzx-view-status'; bar.append(node); }
    node.textContent = text;
  }
  function visualStages(root,id) {
    let nodes = stages[id] ? [...root.querySelectorAll(stages[id])] : [];
    if (!nodes.length) {
      for (const graphic of root.querySelectorAll('canvas,video')) {
        const host = graphic.closest('[data-widget-visual-stage], [class$="__stage"], [class$="-stage"], [class$="__chart"], [class$="-screen"]') || graphic.parentElement;
        if (host !== root && !host.matches('label,button') && !nodes.includes(host)) nodes.push(host);
      }
    }
    return nodes;
  }
  function styleTables(root) {
    for (const table of root.querySelectorAll('table,[role="table"]')) {
      let wrap = table.parentElement;
      if (wrap === root || wrap.matches('.btc-card,.zzx-card') || wrap.hasAttribute('data-widget-root')) {
        const node = D.createElement('div'); table.before(node); node.append(table); wrap = node;
      }
      wrap.classList.add('zzx-data-scroll');
      if (!wrap.hasAttribute('tabindex')) wrap.tabIndex = 0;
      if (!wrap.hasAttribute('aria-label')) wrap.setAttribute('aria-label',table.getAttribute('aria-label') || 'Scrollable widget data');
      if (!wrap.hasAttribute('role')) wrap.setAttribute('role','region');
      table.classList.add('zzx-data-table');
    }
    for (const list of root.querySelectorAll('[data-bl="list"],[data-br="list"],[data-bp="list"],[data-gt="list"],[data-bh="list"],[data-bf="list"],[data-osi="list"],[data-arty="list"],[data-sp="list"],[data-bm="list"]')) {
      list.classList.add('zzx-data-list');
      if (!list.hasAttribute('tabindex')) list.tabIndex = 0;
    }
  }
  function wrapKnobs(root) {
    const knobs = [...root.querySelectorAll('.mp-dial input[type="range"]')];
    for (const input of knobs) {
      const label = input.closest('label'), group = label?.parentElement;
      if (!group || group === root || group.closest('[data-widget-macro-menu]')) continue;
      const allLabels = [...group.children].filter(e => e.matches('label'));
      const homogeneous = allLabels.length && allLabels.every(e => e.querySelector('.mp-dial')) && allLabels.length === group.children.length;
      const target = homogeneous ? group : label;
      if (target.closest('details') || macroMenus.has(target)) continue;
      const menu = D.createElement('details'), summary = D.createElement('summary');
      menu.dataset.widgetMacroMenu = ''; menu.className = 'zzx-macro-menu'; summary.textContent = homogeneous ? 'Macro knobs' : input.getAttribute('aria-label') || 'Macro knob';
      target.before(menu); menu.append(summary,target); macroMenus.add(target);
      menu.addEventListener('toggle',() => { if (menu.open) resize(root.closest('.btc-slot')); });
    }
    if (knobs.length) void rotaryModule().then(m => { if (m && root.isConnected) for (const input of knobs) m.bindRotary(input); });
  }
  function visualMode(slot,value) {
    const root = rootOf(slot); if (!root) return;
    for (const node of root.querySelectorAll('[data-widget-visual-path],[data-widget-visual-stage]')) { delete node.dataset.widgetVisualPath; delete node.dataset.widgetVisualStage; }
    delete root.dataset.widgetVisualPath;
    const selected = visualStages(root,slot.dataset.widget);
    value = !!value && selected.length > 0;
    if (value && slot.dataset.widget === 'bitcoin-ticker') {
      const panel = root.querySelector('[data-panel="charts"]');
      if (panel?.hidden) {
        if (W.ZZXBitcoinTickerPanels) W.ZZXBitcoinTickerPanels.setPanel(root,'charts',true);
        else { panel.hidden = false; for (const b of root.querySelectorAll('[data-open-panel="charts"]')) b.setAttribute('aria-expanded','true'); }
      }
    }
    for (const stage of selected) {
      stage.dataset.widgetVisualStage = '';
      for (let node = stage.parentElement; node && root.contains(node); node = node.parentElement) node.dataset.widgetVisualPath = '';
    }
    const changed = slot.dataset.widgetVisualOnly !== String(value); slot.dataset.widgetVisualOnly = String(value);
    const toggle = barOf(slot)?.querySelector('[data-widget-view-action="visual"]');
    if (toggle) { toggle.setAttribute('aria-pressed',String(value)); toggle.textContent = value ? 'Show data' : 'Visualizer only'; }
    if (changed) resize(slot);
  }
  function refreshButton(root) {
    return [...root.querySelectorAll('button')].find(b => [...b.attributes].some(a => a.name.endsWith('-refresh') || a.name === 'data-action' && a.value === 'refresh' || a.name.startsWith('data-') && a.value === 'refresh'));
  }
  function refresh(slot) {
    const root = rootOf(slot); if (!root) return;
    const native = refreshButton(root);
    if (native) { if (!native.disabled) { native.click(); notice(slot,'Refresh requested'); } else notice(slot,'Refresh is already running or unavailable'); return; }
    const names = {'cmatrix':'cm','zmatrix':'zm','lava-rng':'lr'};
    const seed = names[slot.dataset.widget] && root.querySelector('[data-' + names[slot.dataset.widget] + '="seed"]');
    if (seed) { if (!seed.disabled) seed.click(); notice(slot,'Visualizer seed refreshed'); return; }
    // Resize tells existing renderers to repaint; it does not create a second poller.
    resize(slot);
    root.dispatchEvent(new CustomEvent('zzx:widget-refresh',{bubbles:true,detail:{id:slot.dataset.widget}}));
    notice(slot,'Display redraw requested');
  }
  function enhance(slot) {
    const id = slot.dataset.widget, root = rootOf(slot), bar = barOf(slot);
    if (!root || !bar) return;
    managed.set(id,slot); styleTables(root); wrapKnobs(root);
    const tray = bar.querySelector('.zzx-module__tray');
    if (tray && !tray.querySelector('[data-widget-font-controls]')) {
      const fonts = D.createElement('div'); fonts.dataset.widgetFontControls = ''; fonts.className = 'zzx-font-controls'; tray.append(fonts); W.ZZXWidgetConfig?.fontControls(fonts,id);
    }
    if (visualStages(root,id).length) {
      let tools = bar.querySelector('[data-widget-view-tools]');
      if (!tools) {
        tools = D.createElement('div'); tools.dataset.widgetViewTools = ''; tools.className = 'zzx-view-tools';
        tools.append(button('Refresh','refresh'),button('Visualizer only','visual'),button('Full screen','fullscreen')); bar.append(tools);
        const full = tools.querySelector('[data-widget-view-action="fullscreen"]');
        if (typeof slot.requestFullscreen !== 'function') { full.disabled = true; full.title = 'Full screen is unavailable in this browser'; }
      }
      visualMode(slot,W.ZZXWidgetLayout?.state().visualOnly?.[id] === true);
    }
    W.ZZXWidgetConfig?.restoreMounted();
  }
  function scan() {
    scheduled = false;
    for (const [id,slot] of managed) if (!slot.isConnected) managed.delete(id);
    for (const slot of moduleSlots()) enhance(slot);
    for (const host of D.querySelectorAll('[data-widget-groups]')) if (host.children.length) W.ZZXWidgetConfig?.mountToolbar(host);
  }
  function schedule() { if (!scheduled) { scheduled = true; W.requestAnimationFrame(scan); } }
  D.addEventListener('click',async e => {
    const b = e.target.closest?.('[data-widget-view-action]'); if (!b) return;
    const slot = b.closest('.btc-slot[data-widget]'); if (!slot) return;
    if (b.dataset.widgetViewAction === 'refresh') return refresh(slot);
    if (b.dataset.widgetViewAction === 'visual') {
      const value = slot.dataset.widgetVisualOnly !== 'true';
      if (value) {
        W.ZZXWidgetLayout?.setCollapsed(slot.dataset.widget,false);
        if (slot.dataset.widget === 'bitcoin-ticker') W.ZZXBitcoinTickerPanels?.setPanel(rootOf(slot),'charts',true);
      }
      W.ZZXWidgetLayout?.setVisualOnly(slot.dataset.widget,value); visualMode(slot,value); return;
    }
    try {
      W.ZZXWidgetLayout?.setCollapsed(slot.dataset.widget,false);
      if (D.fullscreenElement === slot) await D.exitFullscreen();
      else await slot.requestFullscreen();
      resize(slot);
    } catch (error) { notice(slot,'Full screen unavailable: ' + error.message); }
  });
  D.addEventListener('fullscreenchange',() => {
    for (const slot of managed.values()) {
      const b = barOf(slot)?.querySelector('[data-widget-view-action="fullscreen"]');
      if (b) { const active = D.fullscreenElement === slot; b.textContent = active ? 'Exit full screen' : 'Full screen'; b.setAttribute('aria-pressed',String(active)); }
      resize(slot);
    }
  });
  W.addEventListener('zzx:widget-status',schedule); W.addEventListener('zzx:widget-layout',schedule); W.addEventListener('zzx:widget-config-loaded',schedule);
  const observer = new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-widget-root],[data-widget-chrome],canvas,table,.mp-dial') || n.querySelector?.('canvas,table,.mp-dial,[data-widget-root]'))) || [...r.removedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-widget-root]') || n.querySelector?.('[data-widget-root]'))))) schedule();
  });
  observer.observe(D.documentElement,{childList:true,subtree:true});
  W.ZZXWidgetUI = Object.freeze({enhance,schedule,refresh,visualMode,visualStages}); schedule();
})();
