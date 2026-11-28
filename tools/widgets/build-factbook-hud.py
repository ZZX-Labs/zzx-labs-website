#!/usr/bin/env python3
"""Publish already normalized Factbook records; no scraping or fact inference."""
import argparse, json, pathlib, re, tempfile, os
from collections import defaultdict

def write_atomic(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    text=json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n'
    if len(text.encode('utf-8'))>12*1024*1024: raise ValueError(f'{path.name}: exceeds 12 MiB limit')
    with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=path.parent,delete=False) as f:
        f.write(text); tmp=pathlib.Path(f.name)
    try: os.replace(tmp,path)
    finally: tmp.unlink(missing_ok=True)

def build(records, output):
    if not isinstance(records,list): raise ValueError('Expected list of normalized source records')
    grouped=defaultdict(list); seen=set()
    for r in records:
        if not isinstance(r,dict): raise ValueError('Record must be an object')
        c=r.get('country'); y=r.get('edition_year'); cat=r.get('category'); field=r.get('field')
        if not isinstance(c,str) or not re.fullmatch('[A-Z]{2}',c) or type(y) is not int or not 1900<=y<=2200 or not isinstance(cat,str) or not cat.strip() or not isinstance(field,str) or not field.strip() or 'value' not in r: raise ValueError(f'Invalid record key: {c!r}, {y!r}, {cat!r}, {field!r}')
        if (c,y,cat,field) in seen: raise ValueError(f'Duplicate record: {c}, {y}, {cat}, {field}')
        seen.add((c,y,cat,field)); grouped[c].append(r)
    # Validate all serialized sizes before publishing any records.
    documents={c:{'schema':'zzx-worldfactbook-hud-country-v1','country':c,'records':sorted(rs,key=lambda r:(-r['edition_year'],r['category'],r['field']))} for c,rs in grouped.items()}
    for c,d in documents.items():
        if len((json.dumps(d,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode())>12*1024*1024: raise ValueError(f'{c}: exceeds 12 MiB limit')
    for c,d in sorted(documents.items()): write_atomic(output/'hud'/f'{c}.json',d)
    write_atomic(output/'hud-index.json',{'schema':'zzx-worldfactbook-hud-index-v1','countries':sorted(documents),'record_count':len(records)})
    return len(documents),len(records)

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=pathlib.Path,help='JSON array or object with records array');p.add_argument('--output',type=pathlib.Path,default=pathlib.Path('worldfactbook/api'));args=p.parse_args()
    d=json.loads(args.input.read_text(encoding='utf-8-sig')); n,m=build(d.get('records') if isinstance(d,dict) else d,args.output);print(f'Published {m} source records for {n} countries/territories')
if __name__=='__main__':main()
