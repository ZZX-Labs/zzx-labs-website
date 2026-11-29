(function(){"use strict";const W=window,D=document,ID="mempool-stats";const entry=D.currentScript?.src;

  async function ensurePublic(core){
    if(window.ZZXMempoolPublic?.__version>=1)return;
    if(!window.__zzxMempoolPublicLoading){
      const raw="/__partials/widgets/_shared/zzx-mempool-public-v1.js",url=window.ZZXAPI?.url?window.ZZXAPI.url(raw):raw;
      const task=new Promise((resolve,reject)=>{const s=document.createElement("script");let timer;
        function done(error){clearTimeout(timer);s.onload=s.onerror=null;if(error){s.remove();reject(error);}else resolve();}
        s.src=url;s.async=true;s.onload=()=>done(window.ZZXMempoolPublic?null:new Error("Public mempool transport did not initialize"));
        s.onerror=()=>done(new Error("Install the shared public-mempool support files"));timer=setTimeout(()=>done(new Error("Public mempool transport loading timed out")),12000);
        (document.head||document.documentElement).appendChild(s);
      });window.__zzxMempoolPublicLoading=task;task.catch(()=>{if(window.__zzxMempoolPublicLoading===task)window.__zzxMempoolPublicLoading=null;});
    }
    await window.__zzxMempoolPublicLoading;
  }

 async function boot(root,core){
  if(!root)return;await ensurePublic(core);root.__mempoolStatsMount?.destroy();root.__zzxPublicGuard?.destroy();
  const panel=root.matches?.('.zzx-mempool-stats')?root:root.querySelector('.zzx-mempool-stats');if(!panel)return;
  const base=entry?new URL('.',entry):new URL('/__partials/widgets/mempool-stats/',D.baseURI);
  try{const {mountMempoolStats}=await import(new URL('controller.js?repair=20261129-2',base));
   const mounted=mountMempoolStats(panel,core);root.__mempoolStatsMount=mounted;panel.dataset.mounted='1';
   W.ZZXMempoolPublic.guard(root,{destroy(){mounted.destroy();}});
  }catch(e){delete panel.dataset.mounted;panel.querySelector('[data-ms=status]').textContent='Initialization failed: '+e.message;throw e;}
 }
 if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);else W.ZZXWidgetsCore?.onMount?.(ID,boot);
})();
