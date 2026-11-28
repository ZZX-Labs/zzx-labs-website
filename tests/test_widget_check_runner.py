"""Regression checks for the standard-library one-shot check runner."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

RUNNER=Path(__file__).resolve().parents[1]/'tools/widgets/run-checks.py'

class CheckRunner(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        (self.root/'tools/widgets').mkdir(parents=True)
        (self.root/'tests').mkdir()
        (self.root/'tools/widgets/sync-widget-inventory.py').write_text(
            "import json,sys\nfrom pathlib import Path\np=Path('inventory-invocations.json')\n"
            "rows=json.loads(p.read_text()) if p.exists() else []\nrows.append(sys.argv[1:])\np.write_text(json.dumps(rows))\n")
        self.config={'inventory':'tools/widgets/sync-widget-inventory.py','commands':[],
                     'json_globs':[],'python_globs':[],'test_globs':[]}
    def tearDown(self):self.temp.cleanup()
    def run_checks(self,*args):
        config=self.root/'checks.json';config.write_text(json.dumps(self.config))
        result=subprocess.run([sys.executable,str(RUNNER),'--root',str(self.root),'--config',str(config),*args],
                              capture_output=True,text=True,timeout=20)
        return result,json.loads((self.root/'validation-results/report.json').read_text())
    def test_continues_and_fails_when_a_tool_fails(self):
        self.config['commands']=[{'name':'broken','argv':['{python}','-c','raise SystemExit(7)']},
                                 {'name':'later','argv':['{python}','-c',"from pathlib import Path;Path('later.txt').write_text('ran')"]}]
        result,report=self.run_checks()
        self.assertEqual(result.returncode,1)
        self.assertEqual(report['failed'],1)
        self.assertTrue((self.root/'later.txt').exists())
        self.assertTrue((self.root/'validation-results/summary.md').exists())
    def test_default_audit_and_opt_in_apply(self):
        result,_=self.run_checks();self.assertEqual(result.returncode,0)
        rows=json.loads((self.root/'inventory-invocations.json').read_text())
        self.assertEqual(len(rows),1);self.assertNotIn('--apply',rows[0])
        result,_=self.run_checks('--apply-inventory');self.assertEqual(result.returncode,0)
        rows=json.loads((self.root/'inventory-invocations.json').read_text())
        self.assertEqual(sum('--apply' in row for row in rows),1)
        self.assertEqual(len(rows),3)
    def test_invalid_json_fails_without_stopping_the_run(self):
        (self.root/'broken.json').write_text('{bad')
        self.config['json_globs']=['*.json']
        result,report=self.run_checks();self.assertEqual(result.returncode,1)
        self.assertTrue(any(c['name']=='JSON syntax' and c['status']=='failed' for c in report['checks']))
    def test_test_discovery_runs_and_rejects_zero_collection(self):
        (self.root/'tests/test_example.py').write_text('import unittest\nclass Example(unittest.TestCase):\n def test_ok(self):self.assertTrue(True)\n')
        self.config['test_globs']=['tests/test_*.py']
        result,report=self.run_checks();self.assertEqual(result.returncode,0,result.stdout)
        self.assertEqual(report['python_test_files'],1)
        (self.root/'tests/test_empty.py').write_text('def test_example():pass\n')
        result,report=self.run_checks();self.assertEqual(result.returncode,1)
        self.assertTrue(any(c['name'].endswith('test_empty.py') and c['status']=='failed' for c in report['checks']))
    def test_unregistered_javascript_suite_is_reported(self):
        (self.root/'tests/example.test.cjs').write_text('throw Error("test")')
        result,report=self.run_checks();self.assertEqual(result.returncode,1)
        self.assertEqual(report['unregistered_tests'],['tests/example.test.cjs'])
    def test_timeout_is_a_failure_and_later_checks_run(self):
        self.config['commands']=[{'name':'timeout','argv':['{python}','-c','import time;time.sleep(5)'],'timeout':1},
                                 {'name':'later','argv':['{python}','-c','pass']}]
        result,report=self.run_checks();self.assertEqual(result.returncode,1)
        self.assertEqual(next(c['exit_code'] for c in report['checks'] if c['name']=='timeout'),124)
        self.assertEqual(next(c['status'] for c in report['checks'] if c['name']=='later'),'passed')
if __name__=='__main__':unittest.main()
