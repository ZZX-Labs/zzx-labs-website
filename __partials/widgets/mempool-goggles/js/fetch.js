(function(){"use strict";const W=window;if(W.ZZXMempoolGogglesFetch?.__version>=3)return;
 async function json(url,opts={}){
  const target=new URL(url,document.baseURI),local=target.origin===new URL(document.baseURI).origin&&target.pathname.includes("/__partials/widgets/");
  const value=await(local?W.ZZXMempoolPublic.assetJSON(url):W.ZZXMempoolPublic.json(url,opts));
  return value;}
 async function text(url,opts={}){const value=await W.ZZXMempoolPublic.text(url,opts);return value;}
 W.ZZXMempoolGogglesFetch=Object.freeze({__version:3,json,text});
})();
