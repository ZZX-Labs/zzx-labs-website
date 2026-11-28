#!/usr/bin/env python3
"""Generate a public static/audio/alerts catalog without exposing other directories."""
import argparse, json, os
from pathlib import Path
EXT={'.wav','.mp3','.ogg','.oga','.opus','.m4a','.aac','.flac'}
def catalog(root):
    root=root.resolve();items=[]
    for p in sorted(root.rglob('*')):
        rel=p.relative_to(root)
        if any(x.startswith('.') for x in rel.parts) or p.suffix.lower() not in EXT or not p.is_file() or any(q.is_symlink() for q in [p,*p.parents] if q!=root and q.is_relative_to(root)) or not p.resolve().is_relative_to(root):continue
        size=p.stat().st_size
        if size<=1:continue
        items.append({'path':rel.as_posix(),'title':p.stem.replace('_',' ').replace('-',' '),'bytes':size})
    return {'schema':1,'items':items}
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--root',type=Path,default=Path('static/audio/alerts'));a=ap.parse_args();a.root.mkdir(parents=True,exist_ok=True);data=catalog(a.root);tmp=a.root/'manifest.json.tmp';tmp.write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8');os.replace(tmp,a.root/'manifest.json');print(f'{len(data["items"])} alert sound files indexed (not codec-validated)')
if __name__=='__main__':main()
