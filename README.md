# FocusTab AI

[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](./LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave-Manifest%20V3-818cf8.svg)](#installation-load-unpacked)
[![Node.js 24+](https://img.shields.io/badge/Build-Node.js%2024%20Zero--Dep-34d399.svg)](#building-from-source)
[![Privacy](https://img.shields.io/badge/Telemetry-Zero%20Cloud%20Tracking-0ea5e9.svg)](#privacy--permissions)

**FocusTab AI** is a local-first Chrome, Edge, and Brave **Manifest V3** browser extension for engineers, researchers, and knowledge workers. It automatically organizes chaotic tab windows into color-coded groups, snapshots searchable workspaces with live diffs, strips click-tracking parameters, removes canonical duplicates, exports clean Markdown for **Obsidian / Notion**, and enforces distraction-free **Pomodoro Focus** sessions using native `declarativeNetRequest` rules.

---

## Why FocusTab AI in 2026?

Modern browser workflows routinely juggle AI assistants, documentation tabs, pull requests, dashboards, and reading lists across 40+ open tabs. Most commercial "AI tab managers" upload your browsing URLs and page titles to remote servers or require paid cloud accounts.

**FocusTab AI** takes the opposite approach:
- **100% Local-First**: Every classification heuristic, workspace snapshot, Markdown export, and site-blocking rule runs entirely on your device. Zero analytics, zero remote API calls, zero account walls.
- **Zero External Dependencies**: Built strictly in TypeScript and compiled with Node.js 24's native `module.stripTypeScriptTypes` into clean ES modules for Chrome MV3 — fast, auditable, and reproducible offline.

---

## Features

- **Smart Auto-Grouper**: Local multi-stage classifier (custom domain/path override rules → curated domain table → subdomain prefixes → weighted title/path keyword scoring) grouping tabs into 8 color-coded Chrome Tab Groups:
  - *AI & Research*, *Code & Dev*, *Docs & Reading*, *Comms*, *Media*, *Finance & Admin*, *Shopping*, and *Other*.
- **Named Tab Workspaces**: Save your active window with tags, search across workspace titles, tags, and saved tab URLs, restore tabs in one click, and **diff** any saved workspace against your currently open tabs (`+added / -removed / =same`).
- **Duplicate Finder & Tracking-Param Cleaner**:
  - Normalizes URLs by stripping 35+ tracking parameters (`utm_*`, `fbclid`, `gclid`, `mc_*`, `li_fat_id`, YouTube/Spotify `si`, etc.), canonicalizing trailing slashes, `www.`, default ports, and query ordering while preserving SPA hash routes (`#/...`).
  - Finds exact and canonical duplicates while preserving pinned → active → leftmost tabs.
  - One-click live tracker cleaner updates dirty open tab URLs in place.
- **Obsidian & Notion Exporter**: Export the current window or any workspace into YAML-frontmatter Markdown grouped by category (with optional task checkboxes `- [ ]` and top-domain summary table), structured JSON backups, or deduplicated plain URL lists.
- **Focus Pomodoro Blocker**:
  - 15 / 25 / 50 / 90 min presets or custom 1–240 min focus sessions.
  - Real-time countdown badge on the extension icon powered by `chrome.alarms`.
  - Dynamic `declarativeNetRequest` rules (`||domain^`) that block distracting sites while a session is running and automatically lift when paused, stopped, or completed.
  - Local streak counter, daily history, and total focus minutes.

---

## Installation (Load Unpacked)

### Option 1: Prebuilt Release ZIP
1. Download `focus-tab-ai-v1.0.0-chrome-mv3.zip` from the [Releases](../../releases) page and extract it to a folder on your computer.
2. Open your browser's extensions page:
   - **Chrome**: `chrome://extensions`
   - **Edge**: `edge://extensions`
   - **Brave**: `brave://extensions`
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).
5. Pin **FocusTab AI** to your toolbar and click the icon to launch.

### Option 2: Build from Source
Requires **Node.js 24.0.0+** (no `npm install` needed):

```bash
git clone https://github.com/FrizenSQD/focus-tab-ai.git
cd focus-tab-ai
node scripts/build.mjs
```

Then click **Load unpacked** and select the generated `dist/` directory.

---

## Architecture Overview

```text
focus-tab-ai/
├── manifest.json                # Chrome Manifest V3 manifest
├── scripts/
│   ├── build.mjs                # Zero-dep TS->JS compiler (Node 24 stripTypeScriptTypes)
│   └── generate-icons.mjs       # Pure node:zlib SDF icon renderer (16/48/128px PNG + SVG)
├── src/
│   ├── types/
│   │   ├── models.ts            # Shared domain TypeScript interfaces & types
│   │   └── chrome-env.d.ts      # Minimal ambient Chrome MV3 type declarations
│   ├── core/                    # Pure, browser-agnostic domain modules
│   │   ├── classifier.ts        # Local domain/subdomain/keyword/custom-rule tab classifier
│   │   ├── dedupe.ts            # URL normalizer, tracker cleaner & duplicate detector
│   │   ├── workspaces.ts        # Workspace CRUD, canonical diffing, search & backup parser
│   │   ├── exporter.ts          # Obsidian/Notion Markdown, JSON & URL list exporters
│   │   └── focus.ts             # Pomodoro state machine, DNR rule builder & streak engine
│   ├── chrome/
│   │   └── storage.ts           # Typed chrome.storage.local adapter with safe defaults
│   ├── background.ts            # MV3 ES module service worker (alarms, badge, DNR sync)
│   ├── popup.html               # 4-tab 380px dark glass/slate extension popup
│   ├── popup.css                # Offline-only styling (zero external font/CDN requests)
│   └── popup.ts                 # UI controller connecting popup to core + Chrome APIs
└── tests/                       # Node 24 native test runner suite (31 tests)
```

---

## Privacy & Permissions

FocusTab AI intentionally requests **no `host_permissions` (`<all_urls>`)** and makes **zero outbound network requests**. Every permission in `manifest.json` maps directly to a local feature:

| Permission | Why it is needed |
| --- | --- |
| `tabs` | Read current window tab titles/URLs to classify, deduplicate, clean tracking params, export, and restore workspaces. |
| `tabGroups` | Create and label color-coded browser tab groups when you click **Auto-Group Window**. |
| `storage` | Persist your workspaces, custom domain rules, blocklist, and Focus stats locally in `chrome.storage.local`. |
| `alarms` | Drive reliable Pomodoro countdown completion and toolbar badge updates inside the MV3 service worker. |
| `declarativeNetRequest` | Register local dynamic block rules (`||domain^`) during active Focus sessions and remove them automatically when done. |

---

## Running Tests & Verification

```bash
# Build dist/ (compiles TypeScript to ESM JS and generates PNG/SVG icons)
node scripts/build.mjs

# Run all 31 unit, integration, and compiled-bundle smoke tests
node --test tests/*.test.ts
```

---

## License

MIT License © 2026 [Timur Tugarin (FrizenSQD)](./LICENSE)
