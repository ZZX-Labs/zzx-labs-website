/* Shared, bounded catalog views. JSON remains {projects:[...]}; routes stay canonical. */
(() => {
  'use strict';
  const D=document, W=window, script=D.currentScript;
  const base=new URL('../../',script.src), prefix=base.pathname.replace(/\/$/,'');
  const fallback=new URL('static/logos/project-placeholder.png',base).href;
  const names={software:'Software',apps:'Applications',web:'Web',firmware:'Firmware',hardware:'Hardware',engineering:'Engineering',bitcoin:'Bitcoin',ai:'AI',ml:'Machine Learning',osint:'OSINT','cyber-investigation':'Cyber Investigation','cyber-security':'Cyber Security','cyber-warfare':'Cyber Warfare',adult:'Adult Technology'};
  const node=(tag,cls,text)=>{const n=D.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
  function url(value,other=false) {
    try {
      let s=String(value||'');
      if(s.startsWith('/')&&!s.startsWith('//')&&prefix&&!s.startsWith(prefix+'/'))s=prefix+s;
      const u=new URL(s,base);
      return /^https?:$/.test(u.protocol)&&(other||u.origin===base.origin)&&!u.username&&!u.password?u.href:base.href;
    } catch(_){return base.href;}
  }
  function link(label,href,cls='btn') {const a=node('a',cls,label);a.href=url(href,true);if(new URL(a.href).origin!==base.origin){a.target='_blank';a.rel='noopener noreferrer';}return a;}
  function card(p,index) {
    const art=node('article','card project-card');art.dataset.projectSlug=p.slug;
    art.append(node('div','card-count',String(index+1).padStart(4,'0')));
    const media=link('',p.href,'card-media');media.setAttribute('aria-label',p.title);
    const image=new Image(120,120);image.className='card-logo';image.alt=p.title+' project artwork';image.loading='lazy';image.decoding='async';
    const artwork=[p.logo,p.thumb].find(value=>typeof value==='string'&&value.trim())?.trim();
    // Also upgrade cached manifests that still name the former SVG placeholder.
    const source=!artwork||/(?:^|\/)project-placeholder\.svg(?:[?#].*)?$/i.test(artwork)?fallback:artwork;
    image.addEventListener('error',()=>{if(image.src!==fallback)image.src=fallback;},{once:true});
    image.src=source===fallback?fallback:typeof W.ZZXAssets?.url==='function'?W.ZZXAssets.url(source):url(source);media.append(image);art.append(media);
    const body=node('div','card-body'), heading=node('h3','card-title');heading.append(link(p.display_title||p.title,p.href,''));
    body.append(heading,node('p','card-blurb',p.blurb||''));
    body.append(node('p','catalog-status',[p.status||'development',p.visibility==='internal'?'Internal':null,p.version?'Source '+p.version:null].filter(Boolean).join(' · ')));
    const tags=node('div','catalog-tags');for(const c of p.categories||[])if(names[c])tags.append(link(names[c],'/projects/'+c+'/','catalog-tag'));
    body.append(tags);const actions=node('div','catalog-actions');actions.append(link('Open',p.href));
    if(p.platforms?.length)body.append(node('p','catalog-platforms',p.platforms.join(' · ')));
    if(p.aliases?.length)body.append(node('p','catalog-aliases','Also known as '+p.aliases.join(', ')));
    if(p.github||p.github_url)actions.append(link('Repository',p.github_url||p.github,'btn ghost'));
    if(p.external_url)actions.append(link('Website',p.external_url,'btn ghost'));
    body.append(actions);art.append(body);return art;
  }
  function controls(host,rows,onChange) {
    const form=node('form','catalog-controls');form.setAttribute('role','search');form.addEventListener('submit',e=>e.preventDefault());
    const searchLabel=node('label','','Search projects'),input=node('input');input.type='search';input.autocomplete='off';input.placeholder='Title, tags, category or platform';searchLabel.append(input);
    const categoryLabel=node('label','','Category'),category=node('select');category.append(new Option('All categories',''));
    for(const [id,label]of Object.entries(names))if(rows.some(p=>(p.categories||[]).includes(id)))category.append(new Option(label,id));categoryLabel.append(category);
    const params=new URLSearchParams(location.search);
    input.value=params.get('q')||'';category.value=params.get('category')||'';
    const platformLabel=node('label','','Platform'),platform=node('select');platform.append(new Option('All platforms',''));
    for(const value of [...new Set(rows.flatMap(p=>p.platforms||[]))].sort())platform.append(new Option(value,value));platform.value=params.get('platform')||'';platformLabel.append(platform);
    const sortLabel=node('label','','Sort'),sort=node('select');sort.append(new Option('Featured and recent','featured'),new Option('Catalog order','index'),new Option('Title A–Z','title'),new Option('Status','status'));sort.value=params.get('sort')||'featured';sortLabel.append(sort);
    const count=node('p','catalog-count');count.setAttribute('role','status');count.setAttribute('aria-live','polite');
    form.append(searchLabel,categoryLabel,platformLabel,sortLabel,count);host.append(form);
    function change(){const query=new URLSearchParams();for(const [key,value]of [['q',input.value.trim()],['category',category.value],['platform',platform.value],['sort',sort.value]])if(value)query.set(key,value);history.replaceState(null,'',location.pathname+'?'+query+location.hash);onChange();}
    let timer;input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(change,120);});category.addEventListener('change',change);platform.addEventListener('change',change);sort.addEventListener('change',change);
    return {count,filter:()=>{
      const terms=input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const result=rows.filter(p=>(!category.value||(p.categories||[]).includes(category.value))&&(!platform.value||(p.platforms||[]).includes(platform.value))&&terms.every(t=>p._search.includes(t)));
      if(sort.value==='featured')result.sort((a,b)=>(a.featured_rank||999)-(b.featured_rank||999)||String(b.provenance?.date||'').localeCompare(String(a.provenance?.date||''))||a._index-b._index);
      else if(sort.value!=='index')result.sort((a,b)=>String(a[sort.value]||'').localeCompare(String(b[sort.value]||'')));
      return result;
    }};
  }
  function prepare(raw){return raw.filter(p=>p&&typeof p.slug==='string').map((p,i)=>({...p,title:String(p.title||p.slug),_index:i,_search:[p.title,p.display_title,p.slug,p.blurb,p.status,...p.tags||[],...p.categories||[],...p.platforms||[],...p.aliases||[]].join(' ').toLowerCase()}));}
  function listing(host,rows) {
    host.replaceChildren();let page=0,ui;const grid=node('div','cards-grid catalog-grid'),nav=node('nav','catalog-pagination');nav.setAttribute('aria-label','Catalog pages');
    const previous=node('button','btn ghost','Previous'),next=node('button','btn ghost','Next'),label=node('span');previous.type=next.type='button';nav.append(previous,label,next);
    function draw(){const result=ui.filter(),pages=Math.max(1,Math.ceil(result.length/24));page=Math.min(page,pages-1);grid.replaceChildren();
      const frag=D.createDocumentFragment();for(const p of result.slice(page*24,page*24+24))frag.append(card(p,p._index));
      if(!result.length)frag.append(node('p','catalog-empty','No matching projects.'));grid.append(frag);
      ui.count.textContent=result.length+' of '+rows.length+' catalog records';label.textContent='Page '+(page+1)+' of '+pages;previous.disabled=page===0;next.disabled=page>=pages-1;nav.hidden=result.length<=24;
    }
    ui=controls(host,rows,()=>{page=0;draw();});host.append(grid,nav);
    previous.addEventListener('click',()=>{page--;draw();});next.addEventListener('click',()=>{page++;draw();});draw();
  }
  function root(rows) {
    const first=D.querySelector('main > section.container');const host=node('section','container');host.id='proj-search-wrap';first.after(host);
    const ui=controls(host,rows,draw);
    for(const [id,title]of Object.entries(names))if(!D.getElementById('proj-'+id)){
      const section=node('section','container');section.append(node('h2','',title));const mount=node('div');mount.id='proj-'+id;section.append(mount,link('Explore '+title,'/projects/'+id+'/'));host.parentNode.insertBefore(section,D.querySelector('main .cta')||null);
    }
    function draw(){const result=ui.filter();ui.count.textContent=result.length+' of '+rows.length+' catalog records across '+Object.keys(names).length+' categories';
      for(const [id]of Object.entries(names)){const mount=D.getElementById('proj-'+id),section=mount.closest('section'),items=result.filter(p=>(p.categories||[]).includes(id));section.hidden=!items.length;
        const heading=section.querySelector('h2');heading.querySelector('.cat-count')?.remove();heading.append(node('span','cat-count',' ('+String(items.length).padStart(4,'0')+')'));
        const grid=node('div','catalog-grid');for(const p of items.slice(0,6))grid.append(card(p,p._index));mount.replaceChildren(grid);
      }
    }draw();
  }
  async function boot(){const host=D.getElementById('projects-list')||D.getElementById('portfolio-list'),isRoot=!host&&D.getElementById('proj-software');if(!host&&!isRoot)return;
    D.body.classList.add('zzx-catalog-page');
    const target=isRoot?new URL('projects/manifest.json',base):new URL('manifest.json',location.href.endsWith('/')?location.href:new URL('./',location.href));
    try {const response=await fetch(target,{cache:'no-cache'});if(!response.ok)throw Error('Catalog HTTP '+response.status);const data=await response.json();if(!Array.isArray(data.projects))throw Error('Invalid catalog');const rows=prepare(data.projects);if(isRoot)root(rows);else listing(host,rows);}
    catch(error){const place=host||D.getElementById('proj-software');place.replaceChildren(node('p','catalog-empty','The catalog could not be loaded. Reload this page to retry.'));console.warn('[ZZX catalog]',error);}
  }
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
