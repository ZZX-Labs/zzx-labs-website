#!/usr/bin/env python3
"""Publish a bounded, commit-pinned catalog from a trusted local bitcoin/bips Git checkout."""
import argparse, hashlib, json, pathlib, re, subprocess, tempfile, os
FILE=re.compile(r'^bip-(\d{4,8})\.(mediawiki|md|txt)$',re.I)
MAX_DOC=2*1024*1024; MAX_ARCHIVE=24*1024*1024

def build(repo, ref):
    def git(*args):
        return subprocess.check_output(['git','-C',str(repo),*args])
    commit=git('rev-parse','--verify','--end-of-options',ref+'^{commit}').decode().strip()
    date=git('show','-s','--format=%cI',commit).decode().strip()
    items=[]; seen=set(); total=0
    for line in git('ls-tree','-z',commit).split(b'\0'):
        if not line: continue
        meta,path=line.split(b'\t',1); path=path.decode('utf-8'); m=FILE.fullmatch(path)
        if not m: continue
        mode,kind,sha=meta.decode().split(); n=int(m[1])
        if mode not in ('100644','100755') or kind!='blob': raise ValueError('Non-regular proposal: '+path)
        if n in seen: raise ValueError('Duplicate proposal number: '+str(n))
        seen.add(n); size=int(git('cat-file','-s',sha)); total+=size
        if size>MAX_DOC or total>MAX_ARCHIVE: raise ValueError('Archive size limit exceeded')
        raw=git('cat-file','blob',sha)
        if len(sha)!=40 or hashlib.sha1(f'blob {len(raw)}\0'.encode()+raw).hexdigest()!=sha: raise ValueError('Git blob mismatch')
        items.append({'path':path,'number':n,'sha':sha,'body':raw.decode('utf-8')})
    if not items: raise ValueError('No numbered proposal files found')
    if len(items)>5000: raise ValueError('Too many proposals')
    return {'schema':1,'revision':commit,'generated':date,'items':sorted(items,key=lambda r:r['number'])}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('checkout',type=pathlib.Path);p.add_argument('--ref',default='HEAD');p.add_argument('--output',type=pathlib.Path,default=pathlib.Path('bipee/api/hud-catalog.json'));a=p.parse_args()
    data=json.dumps(build(a.checkout,a.ref),ensure_ascii=False,separators=(',',':')).encode('utf-8')
    if len(data)>MAX_ARCHIVE: raise ValueError('Serialized archive exceeds 24 MiB')
    a.output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=a.output.parent,delete=False) as f: f.write(data); name=f.name
    try: os.replace(name,a.output)
    finally:
        if os.path.exists(name): os.unlink(name)
    print('Published',len(json.loads(data)['items']),'proposals to',a.output)
if __name__=='__main__': main()
