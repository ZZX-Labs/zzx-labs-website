# ZZX-Labs Widget System

`__partials/widgets/` is the shared widget layer for the ZZX-Labs R&D website. It contains the reusable Bitcoin, Lightning, mining, node, market, intelligence, project, and visualization components embedded throughout the site.

The expanded HUD inventory contains **92 expected widget IDs**: the 65 original wrapper slots and 27 additions. The shared `_core/` and `_shared/` infrastructure, `hud-state.js`, and `manifest.json` are separate from that widget count. The main Bitcoin Ticker retains its HUD controls; the other 91 expected modules belong in its Widget Modules switchboard.

The earlier 62-widget source snapshot does not establish that all 92 implementations are present. Use the inventory audit below against the current checkout to verify manifest records, wrapper slots, switch entries and required assets. File presence and registration do not certify live provider or browser behavior.

> This README documents the widget layer as a reusable subsystem. Widget-specific implementation details remain authoritative in each widget directory and in the root `manifest.json`.

## Architecture

The widget layer is organized around four concerns:

1. **Core runtime** — `_core/` contains shared widget runtime behavior. The current repository history specifically identifies `widget-core.js` as the integration point for the shared-price widget/runtime.
2. **Shared resources** — `_shared/` is reserved for resources consumed by multiple widgets rather than duplicated into individual widget directories.
3. **Independent widget modules** — each named widget directory owns the presentation and logic for one widget surface.
4. **Root state and registry** — `hud-state.js` coordinates cross-widget HUD/display state, while `manifest.json` provides the root machine-readable widget registry.

This separation is intentional: presentation state and widget visibility should remain independent from data-provider state. Collapsing or hiding a widget must not silently disable the underlying canonical provider unless that behavior is explicitly part of the provider contract.

## Core files

### `_core/`

Shared widget runtime and common controller behavior belong here. Shared primitives should be centralized here when multiple widgets need identical lifecycle or state behavior.

The current code history identifies the shared Bitcoin price runtime as part of this layer. Price-consuming widgets should prefer the canonical shared price state rather than independently producing conflicting market snapshots.

### `_shared/`

Reusable assets, helper modules, formatting logic, shared styles, and other common widget dependencies belong here when they are not part of the runtime core.

A helper belongs in `_shared/` when it is reusable but does not itself control the widget lifecycle.

### `hud-state.js`

`hud-state.js` is the root HUD/render-state layer. It should coordinate interface state such as widget visibility/collapse without coupling those controls to independent data providers.

The practical rule is:

```text
display OFF  != provider OFF
display ON   != provider restart
```

A switchboard toggle controls whether its corresponding widget is rendered. Provider lifecycle is managed separately unless a provider explicitly defines another contract.

### `manifest.json`

`manifest.json` is the widget registry. It should be treated as the canonical inventory for discoverable widget metadata and titles.

When adding, renaming, moving, or retiring a widget, update the manifest in the same change as the widget files.

## Shared Bitcoin price contract

Price-sensitive widgets should consume one canonical site-wide Bitcoin market state rather than fetching and interpreting unrelated snapshots independently.

The shared state should support the site's current price-source modes:

| Mode key | Display / meaning |
|---|---|
| `off` | None / Unweighted quote. |
| `bpi` | Local BPI weighted quote. |
| `global-bpi` | Global BPI weighted quote. |

The BPI/Global-BPI price and volume infrastructure targets a normal refresh cadence of approximately **2.5–5 seconds**. A consumer may render less frequently for UX reasons, but it should not invent a conflicting price snapshot.

Canonical denomination labels and ordering are:

```text
KBTC → BTC → mBTC → Ksat → μBTC → sat → msat → μsat
```

Widgets that display Bitcoin denominations should use those labels consistently.

## Widget module convention

The current manifest mounter and inventory audit expect `widget.html`, `widget.css` and `widget.js` for each standard widget directory. Additional provider/model/telemetry modules are optional. A custom asset contract needs matching loader and audit support rather than a guessed exception. The common modular pattern is:

```text
widget.html
widget.js
widget.css
provider.js
model.js
telemetry.js
```

Their intended separation is:

- `widget.html` — mounted widget markup;
- `widget.js` — DOM/render/controller behavior local to the widget;
- `widget.css` — widget-local presentation and responsive layout;
- `provider.js` — data acquisition, normalization, fallback, and freshness handling;
- `model.js` — derived state, transformations, chart-ready structures, and domain calculations;
- `telemetry.js` — optional output/telemetry adaptation where the widget requires it.

Shared behavior should not be copied into every widget when it can live safely in `_core/` or `_shared/`.

## Data-provider rules

Widget providers should be deterministic about where data came from and when it was observed. A widget that cannot obtain valid data should expose an explicit offline/unavailable/stale state rather than silently rendering zeroes or fabricated values.

Price consumers should prefer the shared canonical price state. Mempool, mining, node, Lightning, and repository widgets may use their own domain-specific providers while following the same principles:

- normalize source data before presentation;
- preserve source/freshness metadata where available;
- distinguish missing data from a true numeric zero;
- avoid blocking the rest of the widget system when one provider fails;
- use local/static JSON snapshots where appropriate for mirrored/static deployments;
- keep rendering logic separate from acquisition logic.

## Styling contract

Widgets should visually behave as members of one system rather than standalone microsites.

The house style uses the site's existing dark tactical interface, locally hosted fonts, compact information density, and shared spacing/typographic conventions. Widget CSS should remain scoped enough that loading one widget does not restyle unrelated site content.

Chart widgets such as `price-24h`, `volume-24h`, and `high-low-24h` should share the same visual grammar—frame, labels, spacing, typography, loading/error states, and responsive behavior—even though their data models differ.

## Entry points, shared files and inventory tools

| Path | Responsibility |
|---|---|
| [`../script.js`](../script.js) | Page entry point; delegates HUD mounting to the orchestrator. |
| [`../../static/js/modules/ticker-loader.js`](../../static/js/modules/ticker-loader.js) | Prefix-aware fonts, CSS, wrapper, HUD-state and core startup. |
| [`../bitcoin-ticker-widget.html`](../bitcoin-ticker-widget.html) | Wrapper containing the expected 92 widget slots. |
| [`../bitcoin-ticker-widget.css`](../bitcoin-ticker-widget.css) | Rail geometry, recovery handle, display modes and initial card primitives. |
| [`../bitcoin-ticker-widget.js`](../bitcoin-ticker-widget.js) | CSS-first compatibility shim; delegates to the orchestrator. |
| [`_core/widget-core.js`](./_core/widget-core.js) | Manifest-driven mounting and widget registration. |
| [`_core/widget-core.css`](./_core/widget-core.css) | Common widget controls and visual primitives. |
| [`_shared/`](./_shared/) | Shared providers, history, charts and other reusable helpers. |
| [`hud-state.js`](./hud-state.js) | Full, ticker-only and hidden HUD states. |
| [`manifest.json`](./manifest.json) | Current discoverable widget registry. |
| [`bitcoin-ticker/widget-integrations.json`](./bitcoin-ticker/widget-integrations.json) | Ticker switch labels and groups. |
| [`../../tools/widgets/sync-widget-inventory.py`](../../tools/widgets/sync-widget-inventory.py) | Read-only audit or additive reconciliation of the current checkout. |
| [`../../tools/widgets/widget-inventory-92.json`](../../tools/widgets/widget-inventory-92.json) | Expected 92-widget catalog, read beside the synchronizer. |

The following index describes expected directory identities and purposes. A link in the index is not a claim that its implementation is installed or production-validated.

## Widget index — 92 expected modules

| Widget ID / directory | Area | Purpose |
|---|---|---|
| [`bitcoin-ticker`](./bitcoin-ticker/) | Price, Markets & Conversion | Primary live Bitcoin ticker and denomination display. |
| [`currency-converter`](./currency-converter/) | Price, Markets & Conversion | BTC/fiat and supported-unit conversion interface. |
| [`bitavg`](./bitavg/) | Price, Markets & Conversion | Global weighted Bitcoin price/index presentation surface. |
| [`bitbilling`](./bitbilling/) | Application / Project Widgets | Fiat → BTC invoice snapshot and billing presentation. |
| [`iching`](./iching/) | Application / Project Widgets | I-Ching project widget with canonical Bitcoin price integration. |
| [`price-24h`](./price-24h/) | Price, Markets & Conversion | 24-hour Bitcoin price chart. |
| [`volume-24h`](./volume-24h/) | Price, Markets & Conversion | 24-hour Bitcoin market-volume chart. |
| [`high-low-24h`](./high-low-24h/) | Price, Markets & Conversion | 24-hour BTC high/low visualization. |
| [`mining-stats`](./mining-stats/) | Mining & Energy | Bitcoin mining statistics overview. |
| [`mining-rewards`](./mining-rewards/) | Mining & Energy | Mining subsidy/reward/fee metrics. |
| [`hashrate`](./hashrate/) | Mining & Energy | Bitcoin network hashrate display. |
| [`hashrate-by-nation`](./hashrate-by-nation/) | Mining & Energy | Geographic hashrate distribution by nation. |
| [`global-power-grid`](./global-power-grid/) | Mining & Energy | Global power-grid dataset visualization used by the broader research/Bitcoin stack. |
| [`difficulty-adjustment`](./difficulty-adjustment/) | Blocks, Supply, Fees & Chain State | Bitcoin difficulty-adjustment state and projection. |
| [`nodes`](./nodes/) | Bitcoin Nodes & Network | Primary Bitcoin node/Bitnodes-style overview. |
| [`nodes-by-nation`](./nodes-by-nation/) | Bitcoin Nodes & Network | Bitcoin nodes grouped by nation. |
| [`nodes-by-city`](./nodes-by-city/) | Bitcoin Nodes & Network | Bitcoin nodes grouped by city. |
| [`nodes-by-county`](./nodes-by-county/) | Bitcoin Nodes & Network | Bitcoin nodes grouped by county. |
| [`nodes-by-asn`](./nodes-by-asn/) | Bitcoin Nodes & Network | Bitcoin nodes grouped by ASN. |
| [`nodes-by-version`](./nodes-by-version/) | Bitcoin Nodes & Network | Bitcoin nodes grouped by software/version. |
| [`knots-vs-core`](./knots-vs-core/) | Bitcoin Nodes & Network | Bitcoin Knots vs Bitcoin Core comparison surface. |
| [`node-network-mix`](./node-network-mix/) | Bitcoin Nodes & Network | Bitcoin node network/transport mix. |
| [`node-latency`](./node-latency/) | Bitcoin Nodes & Network | Bitcoin node/network latency metrics. |
| [`node-health`](./node-health/) | Bitcoin Nodes & Network | Bitcoin node health status. |
| [`fees`](./fees/) | Blocks, Supply, Fees & Chain State | Bitcoin fee-rate and fee-estimation display. |
| [`mempool`](./mempool/) | Mempool | Primary mempool metrics widget. |
| [`mempool-stats`](./mempool-stats/) | Mempool | Mempool statistics view. |
| [`mempool-specs`](./mempool-specs/) | Mempool | Detailed mempool metrics/specification view. |
| [`mempool-tiles`](./mempool-tiles/) | Mempool | Tile-based mempool visualization. |
| [`mempool-mosaic`](./mempool-mosaic/) | Mempool | Mosaic-style mempool visualization. |
| [`mempool-goggles`](./mempool-goggles/) | Mempool | Alternative mempool visualization surface. |
| [`mempool-visualizer`](./mempool-visualizer/) | Mempool | ZZX-Labs mempool visualizer surface. |
| [`themarketbtccreated`](./themarketbtccreated/) | Price, Markets & Conversion | Bitcoin-created market/value research widget. |
| [`deadopop`](./deadopop/) | Experimental / Specialized | Specialized project widget surface; canonical behavior belongs to its widget files/manifest. |
| [`lightning`](./lightning/) | Lightning Network | Primary Lightning Network overview. |
| [`lightning-detail`](./lightning-detail/) | Lightning Network | Detailed Lightning Network metrics. |
| [`block-clock`](./block-clock/) | Blocks, Supply, Fees & Chain State | Block-height and Bitcoin network clock display. |
| [`tip`](./tip/) | Blocks, Supply, Fees & Chain State | Bitcoin chain-tip state. |
| [`drift`](./drift/) | Blocks, Supply, Fees & Chain State | Drift metric/widget surface. |
| [`clock-drift`](./clock-drift/) | Blocks, Supply, Fees & Chain State | Clock/drift metric presentation. |
| [`tip-drift`](./tip-drift/) | Blocks, Supply, Fees & Chain State | Chain-tip drift metric surface. |
| [`bitage`](./bitage/) | Blocks, Supply, Fees & Chain State | Bitcoin block-interval / chain-age presentation surface. |
| [`block-stats`](./block-stats/) | Blocks, Supply, Fees & Chain State | Current block/network statistics. |
| [`intel`](./intel/) | Repositories, News & Intelligence | General intelligence/source aggregation widget. |
| [`btc-intel`](./btc-intel/) | Repositories, News & Intelligence | Bitcoin intelligence aggregation surface. |
| [`btc-repo`](./btc-repo/) | Repositories, News & Intelligence | Bitcoin repository activity/provider surface. |
| [`btc-prs`](./btc-prs/) | Repositories, News & Intelligence | Bitcoin-related pull-request activity. |
| [`btc-commits`](./btc-commits/) | Repositories, News & Intelligence | Bitcoin-related repository commit activity. |
| [`btc-news`](./btc-news/) | Repositories, News & Intelligence | Bitcoin news/feed surface. |
| [`satoshi-quote`](./satoshi-quote/) | Repositories, News & Intelligence | Satoshi quotation/content widget. |
| [`btc-gif`](./btc-gif/) | Price, Markets & Conversion | BTC GIF rendering/output surface. |
| [`btc-gif-price`](./btc-gif-price/) | Price, Markets & Conversion | Price-aware BTC GIF output/telemetry surface. |
| [`btc-halving-suite`](./btc-halving-suite/) | Blocks, Supply, Fees & Chain State | Halving-related Bitcoin metrics and countdown suite. |
| [`btc-mined`](./btc-mined/) | Blocks, Supply, Fees & Chain State | Mined/circulating Bitcoin supply surface. |
| [`btc-to-mine`](./btc-to-mine/) | Blocks, Supply, Fees & Chain State | Remaining Bitcoin issuance / BTC-to-mine surface. |
| [`spp`](./spp/) | Blocks, Supply, Fees & Chain State | SPP project widget surface; canonical behavior belongs to its widget files/manifest. |
| [`btc-blockexplorer`](./btc-blockexplorer/) | Blocks, Supply, Fees & Chain State | Compact Bitcoin block explorer interface. |
| [`bittrackit`](./bittrackit/) | Application / Project Widgets | BitTrackIt project/widget surface. |
| [`btc-notabletxs`](./btc-notabletxs/) | Blocks, Supply, Fees & Chain State | Notable Bitcoin transaction presentation. |
| [`btc-stolen`](./btc-stolen/) | Blocks, Supply, Fees & Chain State | Stolen-Bitcoin research/data surface. |
| [`btc-tainted`](./btc-tainted/) | Accounting / Events | Reported transaction provenance labels and their source context. |
| [`btc-burned`](./btc-burned/) | Blocks, Supply, Fees & Chain State | Burned/unspendable BTC dataset visualization. |
| [`btc-lost`](./btc-lost/) | Blocks, Supply, Fees & Chain State | Lost-Bitcoin research/estimate surface. |
| [`bitrng`](./bitrng/) | Application / Project Widgets | BitRNG project widget surface. |
| [`bitrng-visualizer`](./bitrng-visualizer/) | Tools / Visualizers | BitRNG visualization surface. |
| [`audio-alert`](./audio-alert/) | Audio / Visual | Configurable HUD audio-alert surface. |
| [`lava-rng`](./lava-rng/) | Audio / Visual | LavaRNG visualizer and preset surface. |
| [`zzx-blog`](./zzx-blog/) | Publishing | ZZX-BLOG post/feed integration surface. |
| [`zzx-brief`](./zzx-brief/) | Publishing | Editorial, Cyber, Bitcoin and OSINT brief feeds. |
| [`cyberchef-widget`](./cyberchef-widget/) | Research Tools | CyberChef data-transformation tool integration. |
| [`worldfactbook-widget`](./worldfactbook-widget/) | Research Tools | WorldFactbook reference and archive integration. |
| [`randpassphrase-gen-widget`](./randpassphrase-gen-widget/) | Security Tools | Random passphrase generation interface. |
| [`diceware-gen-widget`](./diceware-gen-widget/) | Security Tools | Diceware passphrase generation interface. |
| [`bipee`](./bipee/) | Research Tools | Bitcoin BIP archive and development-reference interface. |
| [`gitee`](./gitee/) | Research Tools | GitHub service status and incident interface. |
| [`brahma`](./brahma/) | Research Tools | CERT-In advisory and vulnerability-research interface. |
| [`beefalo`](./beefalo/) | Research Tools | Vulnerability and malware-research reference interface. |
| [`zzx-oscs`](./zzx-oscs/) | Research Tools | Oscilloscope and signal-analysis interface. |
| [`zzx-arty`](./zzx-arty/) | Research Tools | Reporting and technical-analysis interface. |
| [`zzx-osi`](./zzx-osi/) | Research Tools | Public-source intelligence research interface. |
| [`bean`](./bean/) | AI Agents | Bean chat, speech-input and speech-output interface. |
| [`sprout`](./sprout/) | AI Agents | Sprout chat, speech-input and speech-output interface. |
| [`zira-ai`](./zira-ai/) | AI Agents | ZIRA AI chat, speech-input and speech-output interface. |
| [`aipdabe`](./aipdabe/) | AI Agents | Bitcoin exploration, transaction and mempool research assistant. |
| [`musicplayer`](./musicplayer/) | Media | Audio and MP3/M3U playlist interface. |
| [`videoplayer`](./videoplayer/) | Media | Video and MP4/M3U playlist interface. |
| [`bitmonreadout`](./bitmonreadout/) | Media | Bitmon project readout interface. |
| [`speciedex-terminal`](./speciedex-terminal/) | Research Tools | Speciedex terminal-style reference interface. |
| [`cmatrix`](./cmatrix/) | Audio / Visual | cmatrix visualization surface. |
| [`zmatrix`](./zmatrix/) | Audio / Visual | zmatrix visualization surface. |
| [`gif-war-chest`](./gif-war-chest/) | Media | GIFWarChest media-library interface. |
| [`meme-war-chest`](./meme-war-chest/) | Media | memeWarChest media-library interface. |

## Mempool family

The mempool widgets are separate views over related Bitcoin mempool state:

```text
mempool
├── mempool-stats
├── mempool-goggles
├── mempool-mosaic
├── mempool-specs
├── mempool-tiles
└── mempool-visualizer
```

They should be able to coexist without each one becoming a separate source of truth for shared price or common network state.

`mempool-visualizer` is the ZZX-Labs visualization surface, while the other mempool widgets provide alternate summary, metric, tile, mosaic, or specialized views.

## Node / Bitnodes family

The node widgets separate aggregate network state from focused dimensions:

```text
nodes
├── node-health
├── node-latency
├── node-network-mix
├── nodes-by-asn
├── nodes-by-city
├── nodes-by-county
├── nodes-by-nation
└── nodes-by-version
```

This allows the main `nodes` surface to remain concise while detailed widgets handle filtering, grouping, and geographic/version analysis.

## Market chart family

The three primary 24-hour chart widgets are:

```text
price-24h
volume-24h
high-low-24h
```

They are independent renderers but should use the same canonical market state, common widget CSS language, synchronized freshness semantics, and consistent axis/label behavior.

## Lightning family

`lightning` provides the primary Lightning Network overview. `lightning-detail` is the expanded metrics view. Shared Lightning data should be normalized before either renderer consumes it.

## Repository and intelligence widgets

`btc-commits`, `btc-prs`, and `btc-repo` expose Bitcoin-related repository activity. `btc-news`, `btc-intel`, and `intel` provide news/intelligence-facing surfaces. Their provider logic should preserve source attribution and timestamps rather than merging unrelated observations into an unattributed result.

## Inventory audit and reconciliation

Run from the website repository root, using the standard library only:

```bash
python tools/widgets/sync-widget-inventory.py --root .
```

The default operation is read-only. It checks the 92 expected IDs against the wrapper, current manifest, ticker switches and each standard HTML/CSS/JavaScript asset set. It reports missing paths, extra IDs and existing disabled entries.

To add missing records and slots while preserving current metadata, enabled flags, order and extra widgets:

```bash
python tools/widgets/sync-widget-inventory.py --root . --apply
```

The synchronizer backs up changed files in `widget-inventory-backups/`, preserves their permissions, and refuses duplicate IDs before edits. Newly registered modules with missing assets start disabled; existing enabled/disabled states are retained. After installing the actual assets, enable the intended records in `manifest.json`.

| Exit status | Meaning |
|---|---|
| `0` | Expected slots, manifest records, switch entries and asset files are present. Existing disabled entries remain disabled. |
| `1` | Inventory or asset gaps remain; inspect the JSON report. |
| `2` | Invalid inputs or an execution error prevented successful reconciliation. |

The expected total is 92 modules and 91 switch entries, with the main ticker controlled through the existing HUD controls. Additional future widgets are preserved and reported rather than deleted to force a fixed count. An audit success is a registration/asset check; each widget still requires provider, freshness, accessibility, interaction and responsive-rendering validation.

## Display and integration contract

The main ticker exposes individual module On/Off controls and bulk visibility controls. Hidden widgets remain mounted and retain provider state unless their own documented provider contract specifies otherwise. Shell hidden/disabled states remain authoritative in ticker-only mode.

The expanded UI requirements include persistent local ordering/customizations, draggable widgets and 256 color/font/layout theme definitions, with the first 16 themes following the site's brands. These are requirements to validate against the installed implementation; inventory registration does not implement or certify them. The canonical market cadence remains independently controlled by the shared provider.

## Adding a widget

A new widget should be added as an independent directory and registered in `manifest.json`.

Recommended workflow:

```text
1. Create __partials/widgets/<widget>/
2. Add the widget's local render/style/provider files as required.
3. Reuse _core/ and _shared/ behavior instead of cloning it.
4. Add the widget to manifest.json.
5. Add switchboard/HUD integration when the widget is user-toggleable and update tools/widgets/widget-inventory-92.json when extending the expected inventory.
6. Test load, render, resize, collapse, restore, offline, stale-data, and recovery states.
7. Confirm the widget does not alter unrelated providers or DOM outside its own surface.
```

Do not make a widget depend on Node.js/npm/npx/React or Node-backed GitHub Actions. Browser-side JavaScript should remain lightweight and limited to functionality that actually belongs in the browser.

## Debugging checklist

When a widget appears broken, check the layers in this order:

```text
manifest registration
        ↓
partial/widget loader
        ↓
shared/core dependencies
        ↓
provider / source availability
        ↓
model normalization
        ↓
widget.js render lifecycle
        ↓
widget.css layout / visibility
        ↓
hud-state / switchboard state
```

Common failure classes include stale source URLs, invalid JSON, a provider returning an unexpected schema, a model treating missing data as zero, duplicate event listeners, stale cached JavaScript, CSS collapsing the widget body, and a switchboard state being incorrectly coupled to the provider.

## Validation expectations

Before merging a widget change, verify at minimum that:

- the widget is present in `manifest.json`;
- all local imports and asset paths resolve from the deployed page context;
- no console exception occurs during initial load;
- a failed provider produces an explicit recoverable state;
- the widget survives repeated hide/show operations;
- its event listeners do not multiply after repeated renders;
- responsive layout works at narrow and wide widths;
- canonical price consumers agree on the same price source and timestamp;
- denomination labels use the site-wide canonical spelling;
- the change does not require Node-based tooling.

## Repository location

```text
zzx-labs-website/
└── __partials/
    └── widgets/
```

GitHub:

<https://github.com/ZZX-Labs/zzx-labs-website/tree/main/__partials/widgets>

## Maintenance rule

The root widget manifest, expected inventory catalog, wrapper, switch registry, this README, and deployed widget directories should be reconciled together. Preserve additional future IDs rather than removing them to match a historical count.

When the directory changes, update documentation in the same commit. Do not rely on GitHub's automatically generated directory listing as the only human-readable documentation for the widget subsystem.


