"use strict";
const fs=require("fs"),path=require("path"),assert=require("assert");
const root=path.resolve(__dirname,"..");
const site=path.resolve(root,"../../..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const html=read("widget.html"),css=read("widget.css"),js=read("widget.js");
const themes=JSON.parse(read("themes.json")),presets=JSON.parse(read("presets.json"));

assert(html.includes('data-widget-root="mempool-visualizer"'));
assert(html.includes("data-mv-canvas"));
assert(html.includes("data-mv-reader"));
assert(css.includes("aspect-ratio:2/1"));
assert(css.includes("grid-column")===false,"Widget CSS must not own the parent grid");
assert(js.includes("IntersectionObserver"));
assert(js.includes("requestAnimationFrame"));
assert(js.includes("ZZXMempoolPublic"));
assert(js.includes("fillRect(x,y,s+.65,s+.65)"),"Particle primitive must remain square");
assert(themes.themes.length>=32,`Expected at least 32 themes, found ${themes.themes.length}`);
assert(new Set(themes.themes.map(t=>t.id)).size===themes.themes.length,"Theme IDs must be unique");
assert(presets.presets.length>=8);
assert(presets.macros.length>=6);
const required=["__partials/widgets/manifest.json","__partials/bitcoin-ticker-widget.html","__partials/bitcoin-ticker-widget.css"];
if(required.every(p=>fs.existsSync(path.join(site,p)))){
 const manifest=JSON.parse(fs.readFileSync(path.join(site,required[0]),"utf8"));
 assert(manifest.widgets.some(w=>w.id==="mempool-visualizer"&&w.enabled===true));
 assert(fs.readFileSync(path.join(site,required[1]),"utf8").includes('data-widget="mempool-visualizer"'));
 assert(fs.readFileSync(path.join(site,required[2]),"utf8").includes('.btc-slot[data-widget="mempool-visualizer"]'));
}else process.stdout.write("SKIP full-site manifest/ticker checks: not supplied in module ZIPs\n");
process.stdout.write(`mempool-visualizer selftest OK: ${themes.themes.length} themes, ${presets.presets.length} presets, ${presets.macros.length} macros\n`);
