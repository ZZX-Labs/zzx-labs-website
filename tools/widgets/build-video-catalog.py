#!/usr/bin/env python3
"""Build a static-site catalog; never publish one-byte placeholders or symlinks."""
import argparse, json
from pathlib import Path
from urllib.parse import quote

EXTENSIONS={'.mp4','.m4v','.webm','.ogv','.mov','.mkv','.avi','.mpg','.mpeg','.m3u','.m3u8','.pls'}
def build(root):
    root=Path(root).resolve(); items=[]
    for path in sorted(root.rglob('*')):
        if not path.is_file() or path.suffix.lower() not in EXTENSIONS or path.stat().st_size<=1:continue
        if any(p.is_symlink() for p in [path,*path.parents] if p!=root and p.is_relative_to(root)):continue
        rel=path.relative_to(root)
        if any(p.startswith('.') for p in rel.parts):continue
        items.append({'title':path.stem,'url':quote(rel.as_posix(),safe='/'),'bytes':path.stat().st_size})
    return {'schema':1,'items':items}
def main():
    p=argparse.ArgumentParser();p.add_argument('--root',type=Path,default=Path('static/video'));a=p.parse_args();a.root.mkdir(parents=True,exist_ok=True)
    target=a.root/'manifest.json';temp=a.root/'.manifest.tmp';temp.write_text(json.dumps(build(a.root),indent=2)+'\n',encoding='utf8');temp.replace(target);print(target)
if __name__=='__main__':main()
