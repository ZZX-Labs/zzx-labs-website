#!/usr/bin/env python3
"""Compile classic HUD JavaScript in Chrome without executing widget code."""
import argparse
import json
from pathlib import Path
from browser_driver import Browser

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path('.'))
    args=parser.parse_args();root=args.root.resolve()
    paths=sorted({p for pattern in ['__partials/**/*.js','static/js/modules/ticker-loader.js']
                  for p in root.glob(pattern) if p.is_file()})
    if not paths:raise SystemExit('No HUD JavaScript files found')
    failures=[]
    with Browser() as browser:
        for start in range(0,len(paths),30):
            payload=[{'path':p.relative_to(root).as_posix(),'source':p.read_text(encoding='utf-8-sig')} for p in paths[start:start+30]]
            failures.extend(browser.execute('''return arguments[0].flatMap(file=>{
                try{new Function(file.source);return []}
                catch(error){return [{path:file.path,error:String(error)}]}
            });''',payload))
    print(json.dumps({'checked':len(paths),'failures':failures},indent=2))
    return int(bool(failures))
if __name__=='__main__':raise SystemExit(main())
