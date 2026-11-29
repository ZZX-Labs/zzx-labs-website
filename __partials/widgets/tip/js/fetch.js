(function(){"use strict";const W=window;if(W.ZZXTipFetch?.__version>=5)return;async function text(url,options={}){return {value:await W.ZZXWidgetSessionV1.request(url,"text",options),transport:"direct"};}
 W.ZZXTipFetch=Object.freeze({__version:5,text});})();
