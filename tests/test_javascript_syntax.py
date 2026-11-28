from pathlib import Path
import importlib.util
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('zzx_javascript_check',ROOT/'tools/widgets/check-javascript.py')
checker=importlib.util.module_from_spec(spec);spec.loader.exec_module(checker)

class JavaScriptGrammar(unittest.TestCase):
    def test_classic_script(self):
        kind,errors=checker.check_source('(()=>{const value=globalThis?.value??0;})();')
        self.assertEqual(kind,'classic');self.assertEqual(errors,[])
    def test_es_module_import_export(self):
        kind,errors=checker.check_source('import { engine } from "./engine.js"; export const next=engine;')
        self.assertEqual(kind,'module');self.assertEqual(errors,[])
    def test_hashbang_commonjs(self):
        kind,errors=checker.check_source('#!/usr/bin/env node\nconst assert=require("assert");')
        self.assertEqual(kind,'commonjs');self.assertEqual(errors,[])
    def test_broken_javascript_is_rejected(self):
        _,errors=checker.check_source('const broken = ;')
        self.assertTrue(errors);self.assertEqual(errors[0]['line'],1)
    def test_jsx_is_not_silently_accepted(self):
        _,errors=checker.check_source('export const view=<div>Hello</div>;')
        self.assertTrue(errors);self.assertIn('JSX',errors[0]['error'])
if __name__=='__main__':unittest.main()
