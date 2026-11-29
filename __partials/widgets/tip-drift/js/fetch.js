(function(){"use strict";const W=window;if(W.ZZXTipDriftFetch?.__version>=5)return;async function text(url,options={}){return {value:await W.ZZXWidgetSessionV1.request(url,"text",options),transport:"direct"};}
 async function json(url,options={}){return {value:await W.ZZXWidgetSessionV1.request(url,"json",options),transport:"direct"};}
 W.ZZXTipDriftFetch=Object.freeze({__version:5,text,json});})();
