(function(){"use strict";const W=window;if(W.ZZXMempoolSpecsFetch?.__version>=5)return;
 async function fetchJSON(url,opts={}){
  const target=new URL(url,document.baseURI),local=target.origin===new URL(document.baseURI).origin&&target.pathname.includes("/__partials/widgets/");
  const value=await(local?W.ZZXMempoolPublic.assetJSON(url):W.ZZXMempoolPublic.json(url,opts));
  return {ok:true,json:value,from:"shared-public"};}
 async function fetchText(url,opts={}){const value=await W.ZZXMempoolPublic.text(url,opts);return {ok:true,text:value,from:"shared-public"};}
 W.ZZXMempoolSpecsFetch=Object.freeze({__version:5,fetchJSON,fetchText});
})();
