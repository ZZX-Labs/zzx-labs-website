#!/usr/bin/env python3
"""Validate exact registry, wrapper, layout and switchboard alignment."""
import json,re,sys
from pathlib import Path
root=Path(sys.argv[1] if len(sys.argv)>1 else '.')
w=root/'__partials/widgets'
m=json.loads((w/'manifest.json').read_text(encoding='utf-8'))
items=m['widgets']; ids=[x['id'] for x in items]
html=(root/'__partials/bitcoin-ticker-widget.html').read_text(encoding='utf-8')
assert len(ids)==len(set(ids))==92
assert re.findall(r'data-widget="([\w-]+)"',html)==ids
assert [x['priority'] for x in items]==list(range(92))
wide=set('bitcoin-ticker mempool-visualizer bitrng bitrng-visualizer videoplayer lava-rng worldfactbook-widget cyberchef-widget zzx-oscs bitmonreadout speciedex-terminal cmatrix zmatrix'.split())
assert {x['id'] for x in items if x['span']=='full'}==wide
for x in items:
    assert f'data-widget="{x["id"]}" data-widget-span="{x["span"]}"' in html,x['id']
    assert all((w/x['id']/f'widget.{ext}').is_file() for ext in ('html','css','js')),x['id']
r=json.loads((w/'bitcoin-ticker/widget-integrations.json').read_text(encoding='utf-8'))
assert [x['id'] for x in r['widgets']]==ids[1:]
print('PASS: 92 widget triplets, 92 manifest/slot IDs, 13 full-width, 79 compact, 91 switch entries.')
