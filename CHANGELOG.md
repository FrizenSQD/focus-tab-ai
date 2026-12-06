# Changelog

All notable changes to **FocusTab AI** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-04-15

### Added
- **Smart Local Tab Classifier (`src/core/classifier.ts`)**: 100% offline rule, subdomain-prefix, and weighted keyword engine classifying open tabs into 8 categories (*AI & Research*, *Code & Dev*, *Docs & Reading*, *Comms*, *Media*, *Finance & Admin*, *Shopping*, *Other*) with Chrome Tab Groups auto-coloring and custom domain/path override rules.
- **Canonical URL Normalizer & Duplicate Finder (`src/core/dedupe.ts`)**: Strips 35+ tracking query parameters (`utm_*`, `fbclid`, `gclid`, `si`, `mc_*`, etc.), preserves SPA hash routes (`#/...`), detects exact and canonical duplicate tabs, and prioritizes keeping pinned > active > leftmost tabs.
- **Named Local Workspaces (`src/core/workspaces.ts`)**: Save, restore, tag, search, diff against live browser windows, and serialize/validate JSON workspace backups stored strictly in `chrome.storage.local`.
- **Obsidian & Notion Exporter (`src/core/exporter.ts`)**: Generates Markdown grouped by category with YAML frontmatter, optional task checkboxes, and top-domain summaries, alongside JSON backups and deduplicated plain URL lists.
- **Focus Pomodoro Engine & MV3 Blocker (`src/core/focus.ts`, `src/background.ts`)**: Configurable Pomodoro focus sessions (15 / 25 / 50 / 90 / custom 1–240 min), live action badge countdown via `chrome.alarms`, distraction blocking via Manifest V3 `declarativeNetRequest` dynamic rules, and multi-day focus streak tracking.
- **Dark Slate/Glass Popup UI (`src/popup.html`, `src/popup.css`, `src/popup.ts`)**: Compact 380px four-tab interface (*Smart Group*, *Workspaces*, *Focus Timer*, *Export & Clean*) with zero external fonts or network requests.
- **Zero-Dependency Node 24 Build & Test Pipeline (`scripts/build.mjs`, `scripts/generate-icons.mjs`)**: Compiles TypeScript via native `module.stripTypeScriptTypes`, generates crisp anti-aliased PNG icons using `node:zlib`, and ships 31 automated unit & integration tests via `node --test`.
