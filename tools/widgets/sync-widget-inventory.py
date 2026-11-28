#!/usr/bin/env python3
"""Additively reconcile the expected widget inventory with a website checkout."""
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
import stat
import tempfile

class Wrapper(HTMLParser):
    VOID = {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.lines = text.splitlines(keepends=True)
        self.ids = []
        self.depth = 0
        self.end = None
        self.roots = 0
        self.feed(text)
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'data-hud-root' in attrs:
            self.roots += 1
            if self.depth:
                raise ValueError('Nested HUD roots are not supported')
            self.depth = 1
        elif self.depth and tag not in self.VOID:
            self.depth += 1
        if self.depth and attrs.get('data-widget'):
            self.ids.append(attrs['data-widget'])
    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.handle_endtag(tag)
    def handle_endtag(self, tag):
        if self.depth and tag not in self.VOID:
            self.depth -= 1
            if not self.depth:
                line, col = self.getpos()
                self.end = sum(map(len, self.lines[:line-1])) + col

def indexed(rows, label):
    if not isinstance(rows, list):
        raise ValueError(f'{label}: widgets must be an array')
    out = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('id'), str) or not row['id']:
            raise ValueError(f'{label}: invalid widget entry')
        if row['id'] in out:
            raise ValueError(f'{label}: duplicate widget ID {row["id"]}')
        out[row['id']] = row
    return out

def plan(root, catalog):
    expected = indexed(catalog['widgets'], 'inventory')
    if len(expected) != catalog['expected_count']:
        raise ValueError('Inventory count mismatch')
    wrapper_path = root/'__partials/bitcoin-ticker-widget.html'
    manifest_path = root/'__partials/widgets/manifest.json'
    switches_path = root/'__partials/widgets/bitcoin-ticker/widget-integrations.json'
    text = wrapper_path.read_text(encoding='utf-8')
    wrapper = Wrapper(text)
    if wrapper.roots != 1 or wrapper.end is None:
        raise ValueError('Expected exactly one complete data-hud-root')
    if len(wrapper.ids) != len(set(wrapper.ids)):
        raise ValueError('Wrapper has duplicate widget IDs; no files changed')
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    switches = json.loads(switches_path.read_text(encoding='utf-8'))
    records = indexed(manifest['widgets'], 'manifest')
    controls = indexed(switches['widgets'], 'switches')
    present = set(wrapper.ids)
    missing_slots = [id for id in expected if id not in present]
    # Existing metadata, enabled flags, order and extra widgets are preserved.
    required = {'html','css','js'}
    missing_assets = {}
    for id in expected:
        absent = [f'__partials/widgets/{id}/widget.{ext}' for ext in sorted(required)
                  if not (root/f'__partials/widgets/{id}/widget.{ext}').is_file()]
        if absent:
            missing_assets[id] = absent
    missing_records = [id for id in expected if id not in records]
    missing_controls = [id for id in expected if id != 'bitcoin-ticker' and id not in controls]
    for id in missing_records:
        spec = expected[id]
        manifest['widgets'].append({'id':id, 'title':spec['title'],
                                    'enabled':id not in missing_assets, 'priority':spec['priority']})
    for id in missing_controls:
        spec = expected[id]
        switches['widgets'].append({'id':id, 'label':spec['title'], 'group':spec['group'],
                                    'default':True})
    if missing_slots:
        addition = '\n  <!-- Additive inventory reconciliation -->\n' + ''.join(
            f'  <div class="btc-slot" data-widget="{id}"></div>\n' for id in missing_slots)
        text = text[:wrapper.end] + addition + text[wrapper.end:]
    payloads = {wrapper_path:text,
                manifest_path:json.dumps(manifest, indent=2, ensure_ascii=False)+'\n',
                switches_path:json.dumps(switches, indent=2, ensure_ascii=False)+'\n'}
    report = {'expected_widgets':len(expected), 'expected_switches':len(expected)-1,
              'wrapper_slots_before':len(present), 'manifest_records_before':len(records),
              'switches_before':len(controls), 'missing_slots':missing_slots,
              'missing_manifest_records':missing_records, 'missing_switches':missing_controls,
              'missing_assets':missing_assets, 'preserved_extra_slots':sorted(present-set(expected)),
              'preserved_extra_manifest_ids':sorted(set(records)-set(expected)),
              'complete_local_asset_sets':len(expected)-len(missing_assets),
              'existing_disabled_ids':[id for id in expected if id in records and records[id].get('enabled') is False],
              'new_records_disabled_due_to_missing_assets':[id for id in missing_records if id in missing_assets]}
    # Avoid rewriting unchanged JSON merely to change indentation.
    if not missing_records: payloads.pop(manifest_path)
    if not missing_controls: payloads.pop(switches_path)
    if not missing_slots: payloads.pop(wrapper_path)
    return payloads, report

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path('.'))
    parser.add_argument('--apply', action='store_true', help='Back up and apply additive changes')
    args = parser.parse_args()
    root = args.root.resolve()
    try:
        catalog = json.loads(Path(__file__).with_name('widget-inventory-92.json').read_text(encoding='utf-8'))
        payloads, report = plan(root, catalog)
        changed = []
        if args.apply:
            for target, value in payloads.items():
                original = target.read_bytes()
                data = value.encode('utf-8')
                if data == original:
                    continue
                backup = root/'widget-inventory-backups'/target.relative_to(root)
                backup = backup.with_name(backup.name+'.'+hashlib.sha256(original).hexdigest()[:16]+'.bak')
                backup.parent.mkdir(parents=True, exist_ok=True)
                if not backup.exists():
                    backup.write_bytes(original)
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as temp:
                    temporary = Path(temp.name)
                    temp.write(data)
                temporary.chmod(stat.S_IMODE(target.stat().st_mode))
                temporary.replace(target)
                changed.append(target.relative_to(root).as_posix())
            _, after = plan(root, catalog)
            report['after'] = after
        report['changed_files'] = changed
        report['mode'] = 'apply' if args.apply else 'audit'
        print(json.dumps(report, indent=2, ensure_ascii=False))
        result = report.get('after', report)
        return int(bool(result['missing_slots'] or result['missing_manifest_records'] or
                        result['missing_switches'] or result['missing_assets']))
    except (ValueError, KeyError, OSError) as error:
        print(f'Inventory reconciliation failed: {error}', file=sys.stderr)
        return 2

if __name__ == '__main__':
    raise SystemExit(main())
