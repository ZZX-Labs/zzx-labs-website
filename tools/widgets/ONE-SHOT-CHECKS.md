# ZZX one-shot checks

Install this delta in the website repository, retaining the preceding inventory tools at tools/widgets/sync-widget-inventory.py and tools/widgets/widget-inventory-92.json. It adds .github/workflows/zzx-widget-checks.yml and a shared check runner. It updates the two supplied Python smoke/browser scripts and adds browser-based price tests; the legacy Node price file is retained for other consumers but replaced in this workflow by the browser test.

## GitHub Actions: one button

Commit the workflow and its files to the repository's default branch. Open Actions, select **ZZX one-shot widget checks**, then **Run workflow**. It is manually triggered: this patch adds no push, pull-request or scheduled triggers. The selected event commit is checked out with Git using read-only contents permission.

Leave **apply_inventory** unchecked for validation. Checking it runs additive inventory reconciliation in the disposable runner checkout, then re-audits. It does not commit, push, publish or deploy. The final step prints any resulting inventory diff for review, even when checks fail.

The hosted job uses ubuntu-24.04's installed Python, Chrome and matching ChromeDriver. It does not invoke Node, npm, npx, Playwright or Node-backed Actions. There are no third-party `uses:` steps and no required package installation. The GitHub-hosted image may contain Node for unrelated tooling; this workflow does not run it.

## Same run locally

From the website checkout root:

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
| JavaScript syntax | Chrome compiles classic HUD scripts without executing widget code. ES-module source needs a dedicated registered checker; it is not silently accepted by the classic-script compiler. |
| HTTP asset smoke | Required controllers/styles/wrapper plus enabled widget HTML/CSS/JS served under root and /repo paths. |
| Offline browser regressions | Real DOM, actual local assets, synthetic $90,000 market fixture, root/project prefixes, 390/1280px widths, manifest-derived enabled mount count, HUD modes, no non-ticker visibility leaks, denomination ladder and FX panel controls. External HTTP/WebSocket data is blocked/substituted. |
| Shared price regression | Seven original price-mode/precedence assertions now executed in Chrome rather than Node. |
| Discovered Python test files | tests/**/test_*.py, tests/**/*_test.py and equivalent tools/ paths, using unittest discovery per file. A zero-test collection fails. |
| Additional registered tools | Commands in tools/widgets/checks.json, run with argv arrays, timeouts and no shell interpolation. |

The browser suite derives mount expectations from the current enabled manifest entries rather than hard-coding 62 or assuming every expected ID is enabled. Inventory validation separately identifies missing implementations. Mount success does not certify real providers, chart interactions or all 92 widgets' individual behavior. Offline checks are deterministic regression checks, not live-provider monitoring.

## Extend this to other tests and tools

Edit tools/widgets/checks.json. Add an entry to commands with a name, argv array and timeout. `{python}` is replaced by the running Python executable and `{root}` by the checkout root. Every configured command runs even after a previous check fails.

For a pytest-based suite, register its actual command and dependency setup, then exclude those files from default unittest discovery to avoid duplicate or empty collection. The runner does not install guessed requirements or execute every utility: a build, migration or mutating tool must be explicitly registered with its intended arguments.

Common JavaScript/shell test suites and verification/*.cjs files that are not configured or explicitly mapped to a replacement are reported as unregistered and fail the run. Other tools are listed in the report for review. The supplied legacy tests/price.test.cjs is mapped explicitly to tests/test_price_modes.py. Additional archived VM-based suites need their own registered equivalent; they are not silently claimed as covered by this new browser suite.

## Validation of this patch

Six runner regression tests passed, covering continued execution after failure, opt-in repair, malformed JSON, discovered tests and zero collection, unregistered suites, and timeout handling. Three WebDriver protocol-client tests passed. Workflow structure and Python compilation were checked; embedded browser JavaScript syntax was checked during development.

An aggregate integration run against the supplied source plus prior corrections passed JSON/Python checks, root/project HTTP asset smoke and both non-browser regression suites. It correctly failed inventory because 30 expected widget implementations are absent from the supplied old archive. Chrome-dependent checks correctly failed because this development environment has no ChromeDriver. Real browser execution and the hosted GitHub Actions run remain unverified here; the files have not been installed or run in the remote repository.

## Primary references

- [GitHub workflow syntax and manual-dispatch rules](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [GitHub Ubuntu 24.04 runner software](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md)
- [ChromeDriver documentation](https://developer.chrome.com/docs/chromedriver)
