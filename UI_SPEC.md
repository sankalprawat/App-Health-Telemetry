# AppHealthTele — Dual-Theme UI Redesign Spec

## 1. Dual-Theme Token System (CSS Variables)
Wire all surfaces, borders, text, inputs, and charts to CSS variables toggled by the existing Light/Dark switch (`data-theme="light" | "dark"`). Eliminate all hardcoded dark backgrounds (especially form inputs in Settings and chart tooltips).

### Light Mode (Default or Toggle — Sentry Web Vitals Aesthetic)
- `--bg-canvas`: `#F7F6FA` (soft cool off-white)
- `--bg-surface`: `#FFFFFF` (cards, sidebar, header, inputs)
- `--bg-subtle`: `#F0EEF6` (hover rows, segmented controls, code blocks)
- `--border-subtle`: `#E4E0EE` (1px hairline card/table dividers)
- `--border-strong`: `#CFC8E0` (inputs, active hover borders)
- `--text-primary`: `#1F192E`
- `--text-secondary`: `#655C7A`
- `--text-muted`: `#8C83A3`
- `--accent-primary`: `#6C5FC7` (active nav bar, active tabs, focus rings)
- `--accent-secondary`: `#E8458B` (critical spikes, error highlights)

### Dark Mode (Sentry Deep Plum-Obsidian Aesthetic)
- `--bg-canvas`: `#151021` (deep plum-obsidian, replacing flat black)
- `--bg-surface`: `#1E172E` (cards, sidebar, inputs)
- `--bg-subtle`: `#281F3D` (hover rows, segmented controls, secondary buttons)
- `--bg-terminal`: `#110D1B` (stack traces, RAG output, code blocks)
- `--border-subtle`: `#33274D` (1px hairline borders)
- `--border-strong`: `#564380` (hover glow / focus borders)
- `--text-primary`: `#F6F5FA`
- `--text-secondary`: `#A69BBF`
- `--text-muted`: `#72668E`
- `--accent-primary`: `#7C5CFF` (active nav, active tabs, primary actions)
- `--accent-secondary`: `#E8458B` (critical errors, 5xx spikes)

### Shared Semantic & Chart Tokens (Both Themes)
- **Chart Series Palette:** `#6C5FC7` (violet / p50 or tokens), `#3C2273` (indigo), `#E8458B` (magenta / 5xx), `#F59E42` (amber / p95 or 4xx), `#22C55E` (emerald / healthy or deploys).
- **Tinted Status Pills (Translucent bg + crisp text):**
  - Healthy / `2xx` / `Good`: bg `rgba(34, 197, 94, 0.14)`, text `#16A34A` (light) / `#4ADE80` (dark)
  - Warning / `4xx` / `Meh`: bg `rgba(245, 158, 66, 0.15)`, text `#D97706` (light) / `#FBBF24` (dark)
  - Critical / `5xx` / `Error`: bg `rgba(232, 69, 139, 0.15)`, text `#E11D48` (light) / `#FB7185` (dark)
- **Typography:** `Inter` (400 body at 16px, 600–700 headings) for UI; `JetBrains Mono` with `font-variant-numeric: tabular-nums` for all latencies, error rates, token counts, SHAs, and timestamps.

## 2. App Shell & Navigation
- **Left Sidebar:** Keep AppHealthTele branding, Project Switcher (`ChatApp / master`), and 5 nav items (`Overview`, `LLM Usage`, `Incidents`, `Diagnostics`, `Settings`), plus user profile and Light/Dark toggle at bottom.
  - Style active nav item with a 3px solid `var(--accent-primary)` left indicator bar + subtle tinted background (`rgba(124, 92, 255, 0.12)`).
- **Sticky Top Bar:** Page title on the left, compact bordered pill for repo/branch (`sankalprawat/Chat-App@master`), segmented bordered time-range selector (`1h | 6h | 24h | 7d | 30d` in a single joined pill bar like Sentry's filter bar), distinct `Chaos Studio` button, and `Refresh` button.

## 3. Page-by-Page Layout Upgrades
1. **Overview Page (Match Sentry Web Vitals Density):**
   - **Asymmetric Hero Chart Row (1fr : 2fr split instead of 50/50):**
     - Left (1/3): Health/Error Breakdown or Traffic & Errors summary card (compact donut/ring or stacked summary with centered headline metric).
     - Right (2/3): `Latency (p50 & p95) + Deploy Markers` wide time-series chart with inline color-dot legend above the plot, subtle horizontal gridlines only, and styled theme-aware tooltips.
   - **5-Column Compact KPI Strip (Directly below Hero Charts):**
     - `Total Requests`, `Error Rate`, `p95 Latency`, `Open Incidents`, `LLM Spend`.
     - Compact 2-row card height (like Sentry's 5 Web Vitals cards): metric title + `?` tooltip on row 1; bold monospace value + tinted status pill (`20.54%`, `1 4xx / 22 5xx`) + muted sub-chip on row 2.
   - **Route Breakdown Table:**
     - Full-width rounded search input (`Filter routes or method...`) + `SDK Setup` button above a crisp bordered table.
     - Uppercase `11px` letter-spaced headers, compact row padding, monospace method badges (`GET`, `POST`), right-aligned tabular numbers, tinted error % pills, and sleek inline latency bars.
   - **Recent Deploys & Git Commits:** Compact bordered list card with monospace SHA pills, commit message, author/file count, relative timestamp, and `Sync Now` action.
2. **LLM Usage Page:** Same 4-column compact KPI strip + wide `Token Burn & Cost Over Time` chart + dense `Provider & Model Breakdown` table.
3. **Incidents Page:** Keep the master-detail split; tighten left incident cards with clear active violet border and tinted status pills (`Resolved`, `Open`); style the right `SAMPLE STACK TRACE` panel with `--bg-terminal` and syntax-highlighted lines.
4. **Diagnostics (RAG) & Settings Pages:** Ensure all inputs, dropdowns, prompt chips, and BYOK fields strictly inherit `--bg-surface`, `--border-strong`, and `--text-primary` in both themes (fix dark inputs leaking into Light Mode).
5. **Landing Page:** Keep the existing hero copy, right-side live telemetry preview card, and 3 feature cards intact; align its dark surfaces and borders to the Dark Mode plum-obsidian tokens (`#151021` / `#1E172E` / `#33274D`) with crisp hover border transitions (150ms `ease-out`).