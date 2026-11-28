# ZZX one-shot checks

Install this delta in the website repository, retaining the preceding inventory tools at tools/widgets/sync-widget-inventory.py and tools/widgets/widget-inventory-92.json. It adds .github/workflows/zzx-widget-checks.yml and a shared check runner. It updates the two supplied Python smoke/browser scripts and adds browser-based price tests; the legacy Node price file is retained for other consumers but replaced in this workflow by the browser test.

## GitHub Actions: one button

Commit the workflow and its files to the repository's default branch. Open Actions, select **ZZX one-shot widget checks**, then **Run workflow**. It is manually triggered: this patch adds no push, pull-request or scheduled triggers. The selected event commit is checked out with Git using read-only contents permission.

Leave **apply_inventory** unchecked for validation. Checking it runs additive inventory reconciliation in the disposable runner checkout, then re-audits. It does not commit, push, publish or deploy. The final step prints any resulting inventory diff for review, even when checks fail.

The hosted job uses ubuntu-24.04's installed Python, Chrome and matching ChromeDriver. It creates .venv and installs the pinned Python test dependencies in tools/widgets/checks-requirements.txt: Pillow for the discovered Factbook tests, Tree-sitter plus the JavaScript grammar for syntax checks, and websocket-client for native browser request interception. It does not invoke Node, npm, npx, Playwright or Node-backed Actions. There are no third-party uses steps. The GitHub-hosted image may contain Node for unrelated tooling; this workflow does not run it.

## Same run locally

Install the test dependencies once in a virtual environment. In Git Bash on Windows, or Bash on Linux/macOS, from the checkout root:

```bash
python -m venv .venv
widget_python=.venv/bin/python
if [ -x .venv/Scripts/python.exe ]; then
  widget_python=.venv/Scripts/python.exe
fi
"$widget_python" -m pip install -r tools/widgets/checks-requirements.txt
"$widget_python" tools/widgets/run-checks.py --root .
```

When your current Python environment already has these dependencies, the original one-command entry point also works:

```bash
python tools/widgets/run-checks.py --root .
```

To reconcile inventory first:

```bash
python tools/widgets/run-checks.py --root . --apply-inventory
```

Reports are written to validation-results/report.json, validation-results/summary.md and numbered log files. In Actions, the same summary is appended to the job summary, complete check output appears in step logs, and GitHub retains the job logs normally. No standalone Actions artifact-upload step is included. Exit 1 means at least one check failed; missing prerequisites are failures rather than silent skips.

For local browser checks, install matching Chrome/ChromeDriver through their normal official distributions. Set CHROMEDRIVER to the driver executable if it is not on PATH; CHROME_BIN or CHROMIUM can select the Chrome/Chromium executable. Python-only checks still finish when browser checks cannot start, and the aggregate run reports those failures.

## What runs

| Check | Coverage |
|---|---|
| Inventory audit | Expected IDs, slots, current manifest, ticker switches and required asset paths. |
| JSON syntax | Widget data/configuration JSON and tool configuration JSON. |
| Python syntax | In-memory compilation of configured tools/tests/widget Python paths. |
| JavaScript syntax | Tree-sitter parses classic scripts, ES modules and hashbang/CommonJS files, with path/line diagnostics. Parsing executes no source and does not run CommonJS selftests or validate module resolution. |
| HTTP asset smoke | Required controllers/styles/wrapper plus enabled widget HTML/CSS/JS served under root and /repo paths. |
| Offline browser regressions | Native script, ES-module and stylesheet loading through Chrome request interception; real DOM, synthetic $90,000 market fixture, root/project prefixes, 390/1280px widths, manifest-derived enabled mount count, HUD modes, visibility, denominations and FX controls. Missing/blocked requests are reported in diagnostics. |
| Shared price regression | Seven original price-mode/precedence assertions now executed in Chrome rather than Node. |
| Discovered Python test files | tests/**/test_*.py, tests/**/*_test.py and equivalent tools/ paths, using unittest discovery per file. A zero-test collection fails. |
| Additional registered tools | Commands in tools/widgets/checks.json, run with argv arrays, timeouts and no shell interpolation. |

The browser suite derives mount expectations from the current enabled manifest entries rather than hard-coding 62 or assuming every expected ID is enabled. Inventory validation separately identifies missing implementations. Mount success does not certify real providers, chart interactions or all 92 widgets' individual behavior. Offline checks are deterministic regression checks, not live-provider monitoring.

## Extend this to other tests and tools

Edit tools/widgets/checks.json. Add an entry to commands with a name, argv array and timeout. `{python}` is replaced by the running Python executable and `{root}` by the checkout root. Every configured command runs even after a previous check fails.

For a pytest-based suite, register its actual command and dependency setup, then exclude those files from default unittest discovery to avoid duplicate or empty collection. The runner does not install guessed requirements or execute every utility: a build, migration or mutating tool must be explicitly registered with its intended arguments.

Common JavaScript/shell test suites and verification/*.cjs files that are not configured or explicitly mapped to a replacement are reported as unregistered and fail the run. Other tools are listed in the report for review. The supplied legacy tests/price.test.cjs is mapped explicitly to tests/test_price_modes.py. Additional archived VM-based suites need their own registered equivalent; they are not silently claimed as covered by this new browser suite.

## Validation of the failure correction

The reported CI run did reach the runner. It exposed valid ES-module/hashbang files misclassified by the old classic-script compiler, undeclared Pillow dependencies, a browser-fixture timeout and the old shared price-precedence bug. Those are addressed in this correction. The current checkout also lacks 30 expected widget asset sets and 30 manifest entries; this remains a real failing audit until the implementation files are restored and reconciliation is applied.

On the supplied full 62-widget source with this correction: all 343 HUD JavaScript files parsed, including six modules and two hashbang/CommonJS test files. Five parser regression tests passed and reject malformed syntax/JSX. The seven shared-price assertions passed in a real Chrome engine. Native browser regressions passed at 390px and 1280px for both root and /repo paths: 62 enabled widgets mounted, the synthetic quote was 90000, HUD/FX controls passed and no page errors were captured. JSON/Python checks, HTTP smoke, the three client tests and the six runner tests also passed.

The complete local aggregate run had nine passing checks and one failed check: Inventory audit. No missing implementations were synthesized and no audit was weakened to make this green. Local browser testing used official Chrome-for-Testing headless-shell and matching ChromeDriver 158, attached over TCP because this development container blocks full Chrome's singleton Unix socket. The production workflow keeps its existing normal ChromeDriver launch path. The corrected workflow has not yet been rerun in your remote repository. Factbook test sources were not included in the supplied widget archive, so their full assertions still need that hosted rerun; Pillow installation/import and PNG support were checked locally.

## Primary references

- [GitHub workflow syntax and manual-dispatch rules](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [GitHub Ubuntu 24.04 runner software](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md)
- [ChromeDriver documentation](https://developer.chrome.com/docs/chromedriver)
- [Python Tree-sitter bindings](https://github.com/tree-sitter/py-tree-sitter)
