#!/usr/bin/env python3
"""One-shot inventory, syntax, configured tools and discovered Python tests."""
import argparse
import fnmatch
import json
import os
from pathlib import Path
import subprocess
import signal
import sys
import time

IGNORE={'__pycache__','.git','.venv','venv','node_modules','widget-inventory-backups','validation-results'}
def files(root,patterns,excludes=()):
    return sorted({p for pattern in patterns for p in root.glob(pattern) if p.is_file()
                   and not IGNORE.intersection(p.relative_to(root).parts)
                   and not any(fnmatch.fnmatch(p.relative_to(root).as_posix(),pat) for pat in excludes)})

def execute(argv,root,timeout,log):
    start=time.monotonic()
    try:
        with log.open('w',encoding='utf-8') as output:
            process=subprocess.Popen(argv,cwd=root,stdout=output,stderr=subprocess.STDOUT,
                                     text=True,start_new_session=os.name!='nt',
                                     env={**os.environ,'PYTHONUNBUFFERED':'1'})
            try:
                code=process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                if os.name!='nt':os.killpg(process.pid,signal.SIGKILL)
                else:process.kill()
                process.wait();raise
        detail=log.read_text(encoding='utf-8',errors='replace')
    except (OSError,subprocess.TimeoutExpired) as error:
        code=124 if isinstance(error,subprocess.TimeoutExpired) else 127
        detail=(log.read_text(encoding='utf-8',errors='replace') if log.exists() else '')+'\n'+str(error)
        log.write_text(detail,encoding='utf-8')
    # unittest's discovery command exits zero even when a file collected no tests.
    if code==0 and 'unittest' in argv and 'Ran 0 tests' in detail:
        code=1;detail+='\nNo tests collected; register the correct runner in checks.json.\n';log.write_text(detail)
    print(detail,end='' if detail.endswith('\n') else '\n')
    return code,round(time.monotonic()-start,3)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path('.'))
    parser.add_argument('--config',type=Path)
    parser.add_argument('--apply-inventory',action='store_true')
    args=parser.parse_args();root=args.root.resolve()
    config_path=args.config or Path(__file__).with_name('checks.json')
    config=json.loads(config_path.read_text(encoding='utf-8'))
    out=root/'validation-results';out.mkdir(exist_ok=True)
    checks=[]
    def record(name,code,seconds=0,detail='',argv=None,log=None):
        item={'name':name,'status':'passed' if code==0 else 'failed','exit_code':code,
              'seconds':seconds,'detail':detail,'argv':argv,'log':log}
        checks.append(item);print(f"[{item['status'].upper()}] {name}",flush=True)
    def run(name,argv,timeout=180):
        log=out/f'{len(checks)+1:03d}.log'
        code,seconds=execute(argv,root,timeout,log)
        record(name,code,seconds,argv=argv,log=log.relative_to(root).as_posix())
    inventory=[sys.executable,str(root/config['inventory']),'--root',str(root)]
    if args.apply_inventory:run('Reconcile inventory in working copy',inventory+['--apply'])
    run('Inventory audit',inventory)
    for key,patterns,excludes in [('JSON syntax',config.get('json_globs',[]),config.get('json_excludes',[])),
                                  ('Python syntax',config.get('python_globs',[]),config.get('python_excludes',[]))]:
        selected=files(root,patterns,excludes);errors=[]
        for path in selected:
            try:
                source=path.read_text(encoding='utf-8-sig')
                if key=='JSON syntax':json.loads(source)
                else:compile(source,str(path),'exec')
            except (ValueError,SyntaxError,OSError) as error:
                errors.append(f'{path.relative_to(root)}: {error}')
        detail='\n'.join(errors) or f'{len(selected)} files checked'
        print(detail);record(key,int(bool(errors)),detail=detail)
    for command in config.get('commands',[]):
        argv=[str(x).replace('{python}',sys.executable).replace('{root}',str(root)) for x in command['argv']]
        run(command['name'],argv,int(command.get('timeout',180)))
    tests=files(root,config.get('test_globs',[]),config.get('test_excludes',[]))
    for test in tests:
        run('Python tests: '+test.relative_to(root).as_posix(),
            [sys.executable,'-m','unittest','discover','-s',str(test.parent),'-p',test.name,'-v'],240)
    registered_paths={arg for command in config.get('commands',[]) for arg in command['argv']}
    legacy=files(root,['tests/**/*.test.cjs','tests/**/*.test.js','tests/**/*.test.mjs','tests/**/test_*.sh','verification/**/*.cjs'])
    unregistered=[p.relative_to(root).as_posix() for p in legacy
                  if p.relative_to(root).as_posix() not in registered_paths
                  and p.relative_to(root).as_posix() not in config.get('notes',{})]
    if unregistered:record('Unregistered test suites',1,detail='Register these checks: '+', '.join(unregistered))
    configured={arg for command in config.get('commands',[]) for arg in command['argv']}
    discovered_tools=[p.relative_to(root).as_posix() for p in files(root,['tools/**/*.py'])
                      if p.relative_to(root).as_posix() not in configured and p.name!='run-checks.py'
                      and p.relative_to(root).as_posix()!=config['inventory']]
    result={'passed':sum(c['exit_code']==0 for c in checks),'failed':sum(c['exit_code']!=0 for c in checks),
            'apply_inventory':args.apply_inventory,'checks':checks,
            'python_test_files':len(tests),'other_tool_files':discovered_tools,
            'notes':config.get('notes',{}),'unregistered_tests':unregistered}
    (out/'report.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    summary=['# ZZX one-shot widget checks','',f"Passed: {result['passed']} · Failed: {result['failed']}",'',
             '| Check | Result | Exit |','|---|---|---|']
    for c in checks:
        name=c['name'].replace('|','\\|').replace('\n',' ')
        summary.append(f"| {name} | {c['status']} | {c['exit_code']} |")
    summary+=['','Detailed logs: validation-results/*.log; JSON: validation-results/report.json.','',
              'Other tool files are inventoried, not executed as mutation/build tools without a configured command.']
    summary+=['- `'+p+'`' for p in discovered_tools]
    for path,note in config.get('notes',{}).items():summary.append(f'- {path}: {note}')
    text='\n'.join(summary)+'\n';(out/'summary.md').write_text(text,encoding='utf-8')
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as output:output.write(text)
    print(json.dumps(result,indent=2))
    return int(bool(result['failed']))
if __name__=='__main__':raise SystemExit(main())
