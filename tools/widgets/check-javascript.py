#!/usr/bin/env python3
"""Parse HUD classic scripts, ES modules and hashbang test scripts without executing them."""
import argparse
from collections import Counter
import json
from pathlib import Path
from tree_sitter import Language,Parser
import tree_sitter_javascript

PARSER=Parser(Language(tree_sitter_javascript.language()))

def check_source(source,path='source.js'):
    tree=PARSER.parse(source.encode('utf-8'))
    root=tree.root_node
    module=any(n.type in {'import_statement','export_statement'} for n in root.named_children)
    kind='module' if module or str(path).endswith('.mjs') else 'commonjs' if source.startswith('#!') and 'node' in source.splitlines()[0] or str(path).endswith('.cjs') else 'classic'
    errors=[];pending=[root]
    while pending:
        node=pending.pop()
        if node.type=='ERROR' or node.is_missing:
            errors.append({'line':node.start_point.row+1,'column':node.start_point.column+1,
                           'error':'Missing '+node.type if node.is_missing else 'JavaScript parse error',
                           'excerpt':node.text[:120].decode('utf-8',errors='replace')})
            continue
        if node.type in {'jsx_element','jsx_self_closing_element','jsx_fragment'}:
            errors.append({'line':node.start_point.row+1,'column':node.start_point.column+1,
                           'error':'Uncompiled JSX is not browser JavaScript'})
            continue
        if node.has_error or not errors:pending.extend(reversed(node.children))
    return kind,errors

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path('.'))
    args=parser.parse_args();root=args.root.resolve()
    paths=sorted({p for pattern in ['__partials/**/*.js','__partials/**/*.mjs','__partials/**/*.cjs','static/js/modules/ticker-loader.js']
                  for p in root.glob(pattern) if p.is_file()})
    if not paths:raise SystemExit('No HUD JavaScript files found')
    failures=[];kinds=Counter()
    for path in paths:
        try:
            kind,errors=check_source(path.read_text(encoding='utf-8-sig'),path)
            kinds[kind]+=1
            for error in errors:failures.append({'path':path.relative_to(root).as_posix(),**error})
        except (OSError,UnicodeError) as error:failures.append({'path':str(path),'error':str(error)})
    print(json.dumps({'checked':len(paths),'kinds':dict(kinds),'failures':failures},indent=2))
    return int(bool(failures))
if __name__=='__main__':raise SystemExit(main())
