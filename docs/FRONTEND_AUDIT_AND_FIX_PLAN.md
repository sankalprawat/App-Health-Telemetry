# Frontend Audit & Step-by-Step Remediation Plan — AppHealthTele

> **Purpose:** Self-contained, living tracker of all verified frontend issues found in `frontend/` and a low-risk, 6-step remediation plan (`Step F1` → `Step F6`).
> **Cross-Chat Handoff Protocol:** To continue in a fresh chat, simply instruct the agent:
> *"Read `AGENTS.md` and `docs/FRONTEND_AUDIT_AND_FIX_PLAN.md`, explain the next unchecked step (`Step Fx`), wait for my approval, implement it, run its verification gate, and update both `docs/FRONTEND_AUDIT_AND_FIX_PLAN.md` and `docs/CHANGELOG_AND_PROGRESS.md`."*
> **Mandatory Update Rule:** After completing each step, check off the step & its resolved `FE-xx` IDs in this file, record verification output in the Step Progress Log below, and append a corresponding entry to `docs/CHANGELOG_AND_PROGRESS.md`.

---

## Live Progress Dashboard

### Step Checklist
- [x] **Step F1:** Core Client Infrastructure, `AbortSignal`, Formatter Singletons & Hydration Fix (`FE-07` core, `FE-08`, `FE-11` context, `FE-19`)
- [x] **Step F2:** Charts Overhaul, Multi-Day Dates, Single-Point Dots, Legends & Lazy Loading (`FE-02`, `FE-03`, `FE-04`, `FE-09`, `FE-11` charts, `FE-13`, `FE-21` keys)
- [x] **Step F3:** Layout Shell, `min-w-0` Overflow Fixes, Responsive Nav, Theme Persistence & Server Layout (`FE-01`, `FE-14`, `FE-16`, `FE-18` forms, `FE-21` layout)
- [x] **Step F4:** Loading Skeletons, `AbortController` Wiring, Smart Refetches & Stale-Project Guards (`FE-06`, `FE-07` pages, `FE-10`, `FE-12`)
- [x] **Step F5:** Action Safety, Double-Submit Guards, Destructive Confirmations & Copy UX (`FE-05`, `FE-18` diagnostics validation, `FE-20` copy/empty-events, `FE-21` `deleteProject` wired in Settings Danger Zone)
- [x] **Step F6:** Overflow/Truncation Polish, `tabular-nums`, Contrast & Full Accessibility Pass (`FE-15`, `FE-17`, `FE-20` design system, `FE-21` ARIA)

### Issue Resolution Matrix (21 / 21 Resolved)

| ID | Severity | Category | Short Summary | Target Step | Status |
|---|---|---|---|---|---|
| `FE-01` | High | `[UI/Layout]` | Missing `min-w-0` on flex column & grid wrappers causes page-wide overflow | Step F3 | `[x]` Resolved |
| `FE-02` | High | `[Chart]` | Deploy marker labels clip/overlap; `snapCommitsToMarkers` snaps out-of-range commits | Step F2 | `[x]` Resolved |
| `FE-03` | High | `[Chart]` | `7d`/`30d` X-axis ticks & tooltips drop dates (duplicate `"12:00 AM"` labels) | Step F2 | `[x]` Resolved |
| `FE-04` | High | `[Chart]` | Single-data-point `<Area>` charts render completely blank | Step F2 | `[x]` Resolved |
| `FE-05` | High | `[UX/A11y]` | Missing loading/disabled guards & destructive confirmations on keys/BYOK/incidents | Step F5 | `[x]` Resolved |
| `FE-06` | High | `[UX/A11y]` | Missing loading states flash false empty states, cause CLS, swallow incident detail errors | Step F4 | `[x]` Resolved |
| `FE-07` | High | `[Network/Bundle]` | No `AbortSignal` in `api.ts` leaves stale SQL queries running on rapid filter/project switches | Step F1 + F4 | `[x]` Resolved |
| `FE-08` | High | `[Perf]` | SSR hydration mismatch in Settings TS snippet + hardcoded URL in Python snippet | Step F1 | `[x]` Resolved |
| `FE-09` | Medium | `[Network/Bundle]` | Eager static Recharts imports bloat initial chunks & pull unused chart modules | Step F2 | `[x]` Resolved |
| `FE-10` | Medium | `[Network/Bundle]` | Redundant refetches on Git `304` and incident status updates; no tab caching | Step F4 | `[x]` Resolved (smart refetches; no external cache lib added) |
| `FE-11` | Medium | `[Perf]` | Unmemoized charts/inline props replay animations; `bootstrap()` lacks cleanup; context over-subscribes | Step F1 + F2 | `[x]` Resolved |
| `FE-12` | Medium | `[Perf]` | Slow in-flight RAG responses, `ChaosControls.lastResult`, and `syncNotice` leak across project switches | Step F4 | `[x]` Resolved |
| `FE-13` | Medium | `[Chart]` | Y-axis tick clipping, fractional request counts, and missing chart legends | Step F2 | `[x]` Resolved |
| `FE-14` | Medium | `[UI/Layout]` | Crushed KPI/BYOK grids at 1024px–1280px; uncollapsible mobile sidebar; non-sticky desktop sidebar | Step F3 | `[x]` Resolved |
| `FE-15` | Medium | `[UI/Layout]` | Flex/grid text overflow & truncation bugs across header, sidebar, incidents, diagnostics, settings | Step F6 | `[x]` Resolved |
| `FE-16` | Medium | `[UX/A11y]` | Theme toggle desyncs after client navigation and fails to persist across reloads | Step F3 | `[x]` Resolved |
| `FE-17` | Medium | `[UX/A11y]` | Unassociated `<label>`s, missing `aria-label` on icon buttons, missing `focus-visible` & Escape dismissal | Step F6 | `[x]` Resolved |
| `FE-18` | Medium | `[UX/A11y]` | Shared form state between sidebar & empty-state project forms; incomplete session BYOK validation | Step F3 + F5 | `[x]` Resolved |
| `FE-19` | Low | `[Perf]` | Per-call `Intl.NumberFormat` instantiation; leaked `copyRawKey` timeout & unhandled clipboard error | Step F1 | `[x]` Resolved |
| `FE-20` | Low | `[UI/Layout]` | Container width drift, missing `tabular-nums`, left-aligned numeric columns, low contrast, missing copy buttons | Step F5 + F6 | `[x]` Resolved |
| `FE-21` | Low | `[Network/Bundle]` | Unused `api.deleteProject`, `"use client"` on `dashboard/layout.tsx`, index keys, missing ARIA states | Step F2, F3, F5, F6 | `[x]` Resolved (`api.deleteProject` wired in Settings Danger Zone) |

> **Note:** The 7 frontend bugs already fixed in Audit Hardening Batch 4 (422 error formatting, 401 redirect, Settings effect reset, Incidents stale detail race, Diagnostics project-switch reset, Layout hidden `createError`, and LLM page redundant `getOverviewMetrics` fetch) are intentionally excluded from this tracker.

---

## Full Issue Catalog (Verified Findings)

### High Impact

#### `FE-01` `[UI/Layout]` Missing `min-w-0` on Dashboard Flex Column and Grid Wrappers
- **Locations:**
  - `frontend/src/app/dashboard/layout.tsx:271`
  - `frontend/src/app/dashboard/page.tsx:243-279`
  - `frontend/src/app/dashboard/settings/page.tsx:557-574`
- **Issue:** `<div className="flex flex-1 flex-col">` (`layout.tsx:271`) omits `min-w-0`. Because flex items default to `min-width: auto`, wide children (tables, `<pre>` code blocks in `settings/page.tsx:558,566`, and Recharts SVGs in `dashboard/page.tsx:244,262` whose grid items also lack `min-w-0`) force the main column wider than the viewport, causing page-wide horizontal overflow and preventing `ResponsiveContainer` from shrinking smoothly.
- **Fix:** Add `min-w-0` to the main flex wrapper (`flex min-w-0 flex-1 flex-col`), both chart `<section>` grid items in `dashboard/page.tsx`, and both SDK snippet `<div>` grid items in `settings/page.tsx`.

#### `FE-02` `[Chart]` Deploy Markers Clip, Overlap, and Snap Out-of-Range Commits
- **Locations:**
  - `frontend/src/components/charts/TelemetryCharts.tsx:91,124-137,180,203-216`
  - `frontend/src/app/dashboard/page.tsx:36-70`
- **Issue:** `LatencyChart` and `TrafficErrorsChart` use `margin={{ top: 10, right: 12, left: 0, bottom: 0 }}` with `<ReferenceLine label={{ position: "top", fontSize: 10 }} />`. Top labels clip against the 10px margin; adjacent markers collide horizontally; rightmost markers clip past `right: 12`. In `snapCommitsToMarkers`, commits are snapped to the nearest bucket with no maximum distance threshold, plotting old commits onto the first bucket of a sparse/recent series.
- **Fix:** Increase top/right margins (`top: 24, right: 24`), stagger or cap crowded marker labels, and skip commits outside the timeseries window bounds (or farther than one bucket interval from the nearest bucket).

#### `FE-03` `[Chart]` Multi-Day Windows (`7d`, `30d`) Drop Dates on X-Axis and Tooltips
- **Locations:**
  - `frontend/src/components/charts/TelemetryCharts.tsx:46-48,103-109,183-189,265-271`
  - `frontend/src/lib/formatters.ts:23-27`
  - `frontend/src/app/dashboard/llm/page.tsx:190`
- **Issue:** `formatShortTime` renders `HH:MM` only. On `7d` and `30d` windows, every daily bucket displays identical `"12:00 AM"` ticks and tooltips without month or day.
- **Fix:** Add `formatBucketTime(iso, window)` and `formatDateTime(iso)` in `formatters.ts`; pass `window` to charts so `7d`/`30d` axes display `MMM d` and tooltips/span tables show date + time when appropriate.

#### `FE-04` `[Chart]` Single-Data-Point Area Charts Render Completely Blank
- **Locations:** `frontend/src/components/charts/TelemetryCharts.tsx:138-153,298-315`
- **Issue:** `<Area>` leaves `dot` unset (`false` by default in Recharts). When `data.length === 1`, no line or area polygon can be drawn, leaving an empty grid canvas until hovered.
- **Fix:** Set `dot={data.length === 1 ? { r: 4 } : false}` and `activeDot={{ r: 4 }}` on all `<Area>` components.

#### `FE-05` `[UX/A11y]` Missing In-Flight Guards and Destructive Confirmations
- **Locations:**
  - `frontend/src/app/dashboard/settings/page.tsx:145-173,207-227,365-371,421-428,530-538`
  - `frontend/src/app/dashboard/incidents/page.tsx:86-97,197-226`
- **Issue:**
  - `Generate Key` has no `creatingKey` disabled state; double-submit creates duplicate keys and overwrites `newlyCreatedKey`, permanently losing the first one-time raw key.
  - `Revoke key` and `Remove Key` (BYOK) execute irreversible `DELETE` calls in one click with no confirmation and no disabled state.
  - Incident `Resolve` / `Ignore` / `Reopen` buttons have no `updatingStatus` disabled state.
- **Fix:** Add per-action loading flags (`creatingKey`, `revokingKeyId`, `deletingAi`, `updatingStatus`) wired to `disabled`, and add inline two-step confirmation (or modal confirm) for `Revoke key` and `Remove Key`.

#### `FE-06` `[UX/A11y]` Missing Loading States Flash False Empty States and Cause Severe CLS
- **Locations:**
  - `frontend/src/app/dashboard/page.tsx:256-278,352-362,427-434`
  - `frontend/src/app/dashboard/llm/page.tsx:16-43,99,151-160,224-233`
  - `frontend/src/app/dashboard/incidents/page.tsx:28-84,173-178,298-302`
  - `frontend/src/app/dashboard/settings/page.tsx:76-118,434-438,450-454`
- **Issue:** `LlmUsagePage`, `IncidentsPage`, and `ProjectSettingsPage` lack `loading` state; `DashboardOverviewPage` displays empty-state text during initial fetch. All pages flash misleading `"No data"` banners before snapping to populated content. `incidents/page.tsx:75-77` silently swallows detail fetch errors into `setDetail(null)`.
- **Fix:** Add `loading` (plus `detailLoading` and `detailError` in `incidents/page.tsx`), render height-matched skeletons while loading initial data, keep existing data dimmed/badged during background refreshes, and display inline errors when detail fetch fails.

#### `FE-07` `[Network/Bundle]` No `AbortSignal` Support in API Client
- **Locations:**
  - `frontend/src/lib/api.ts:272-291,337-488`
  - `frontend/src/app/dashboard/{page,llm/page,incidents/page,diagnostics/page,settings/page}.tsx`
- **Issue:** `api.*` helpers never pass `signal?: AbortSignal` to `fetch()`. Cleanup sets `cancelled = true` only, leaving abandoned SQL queries running concurrently on the backend during rapid window/project switches.
- **Fix:** Accept optional `options?: { signal?: AbortSignal }` on GET methods in `api.ts`, create an `AbortController` inside each data-fetching `useEffect`, abort on cleanup, and ignore `AbortError` in `catch`.

#### `FE-08` `[Perf]` SSR Hydration Mismatch in Settings SDK Snippet
- **Locations:** `frontend/src/app/dashboard/settings/page.tsx:229-261`
- **Issue:** `tsSnippet` checks `typeof window !== "undefined"` to decide whether to read `process.env.NEXT_PUBLIC_API_URL`, causing SSR (`"http://localhost:8000"`) and client hydration (`NEXT_PUBLIC_API_URL`) to diverge in non-local deployments; `pySnippet` (`line 252`) hardcodes `"http://localhost:8000"`.
- **Fix:** Define `const API_ENDPOINT = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";` at module scope and use it in both `tsSnippet` and `pySnippet`.

---

### Medium Impact

#### `FE-09` `[Network/Bundle]` Eager Static Recharts Imports
- **Locations:**
  - `frontend/src/app/dashboard/page.tsx:14-18`
  - `frontend/src/app/dashboard/llm/page.tsx:5`
  - `frontend/src/components/charts/TelemetryCharts.tsx:1-14`
- **Issue:** All 3 charts live in one statically imported module. Recharts (~150KB+ with D3) loads synchronously in initial route chunks, and `llm/page.tsx` pulls in `ComposedChart`/`Bar` unused by `LlmSpendChart`.
- **Fix:** Split charts into dedicated modules (`LatencyChart.tsx`, `TrafficErrorsChart.tsx`, `LlmSpendChart.tsx`, shared `ChartTooltip.tsx`) and load them with `next/dynamic(..., { ssr: false, loading: ... })`.

#### `FE-10` `[Network/Bundle]` Redundant Refetches on Git `304` and Incident Status Updates
- **Locations:**
  - `frontend/src/app/dashboard/page.tsx:134-141`
  - `frontend/src/app/dashboard/incidents/page.tsx:33-97`
- **Issue:** `handleSyncGitNow` calls `triggerRefresh()` (3 GETs) even when `res.not_modified` is `true`, and re-fetches overview/routes even when `res.commits` is already returned. `handleStatusChange` calls `triggerRefresh()` causing 2–3 GETs when `api.updateIncidentStatus` already returns the updated `IncidentRead`.
- **Fix:** Skip refresh on `res.not_modified` and update `commits` directly from `res.commits` (or fetch `listGitCommits` only); patch `incidents` and `detail.incident` in local state using the `PATCH` response (respecting the active `filter`).

#### `FE-11` `[Perf]` Unmemoized Recharts Components, Inline Props, `bootstrap()` Cleanup & Context Over-Subscription
- **Locations:**
  - `frontend/src/components/charts/TelemetryCharts.tsx:73-320`
  - `frontend/src/components/dashboard/DashboardContext.tsx:23-42,76-106,142-178`
  - `frontend/src/app/dashboard/layout.tsx:39-52`
- **Issue:** Chart components recreate `<Tooltip content={...} />`, `margin`, `tick`, and `formatter` every render, re-triggering animations on unrelated parent state updates; `DashboardContext` `bootstrap()` lacks a cleanup guard under StrictMode; `DashboardShell` re-renders on every `refreshTick` change despite not reading `refreshTick`.
- **Fix:** `React.memo` each chart component, hoist constant config objects and formatters, disable repeat animations (`isAnimationActive={false}`), add a `cancelled`/`AbortController` guard to `bootstrap()`, and keep `DashboardShell` lean (or isolate `refreshTick` if needed).

#### `FE-12` `[Perf]` Slow In-Flight RAG Requests & Banners Leak Across Project Switches
- **Locations:**
  - `frontend/src/app/dashboard/diagnostics/page.tsx:84-132`
  - `frontend/src/components/chaos/ChaosControls.tsx:13-31`
  - `frontend/src/app/dashboard/page.tsx:85,88-121`
- **Issue:** Switching projects while `handlePinpoint`/`handleAsk` is in flight writes Project A's diagnosis into Project B's view; `ChaosControls` keeps `lastResult`/`error` across project switches; `DashboardOverviewPage` keeps `syncNotice` across project switches.
- **Fix:** Guard `handlePinpoint`/`handleAsk` against `selectedProjectId` changes via a `ref` (and optional `AbortController`), and reset `lastResult`/`error` in `ChaosControls` and `syncNotice` in `DashboardOverviewPage` on `selectedProjectId` change.

#### `FE-13` `[Chart]` Y-Axis Tick Clipping, Fractional Counts, and Missing Legends
- **Locations:** `frontend/src/components/charts/TelemetryCharts.tsx:110-116,190-195,217-234,272-288`
- **Issue:** `LatencyChart` clips `>= 10000ms` at `width={52}`; `TrafficErrorsChart` emits fractional Y ticks (`0.25`, `0.5`) and clips `>= 10,000` at `width={40}`; `LlmSpendChart` clips `>= 100,000` tokens at `width={56}`; none of the 3 charts have a legend.
- **Fix:** Use `formatLatency` for Latency Y-axis, `allowDecimals={false}` + `formatCompactNumber` (`1.2k`, `1.5M`) for count/token axes (`width={56}`–`64`), and render compact color-coded legend swatches in each chart card header.

#### `FE-14` `[UI/Layout]` Responsive Crushing at 1024px–1280px and Sidebar Usability
- **Locations:**
  - `frontend/src/app/dashboard/page.tsx:160-204`
  - `frontend/src/app/dashboard/diagnostics/page.tsx:195`
  - `frontend/src/app/dashboard/layout.tsx:116-117,253-269`
- **Issue:** `lg:grid-cols-5` squeezes 5 KPI cards into ~131px each at `1024px` (wrapping `p50 / p95 Latency`); `sm:grid-cols-4` squeezes BYOK inputs into ~115px at `640px`; mobile sidebar stacks ~550px vertically above content with no drawer; desktop sidebar is not sticky, pushing `Sign out` down tall pages.
- **Fix:** Use `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5` for KPIs (`text-xl xl:text-2xl`), `sm:grid-cols-2 lg:grid-cols-4` for session BYOK inputs, `md:sticky md:top-0 md:h-screen md:shrink-0 md:overflow-y-auto` on desktop sidebar, and a toggleable mobile navigation drawer below `md`.

#### `FE-15` `[UI/Layout]` Text-Overflow & Flex-Truncation Bugs Across Cards, Headers, and Lists
- **Locations:**
  - `frontend/src/app/dashboard/layout.tsx:233-243,273-286`
  - `frontend/src/app/dashboard/page.tsx:316-321`
  - `frontend/src/app/dashboard/llm/page.tsx:192-200`
  - `frontend/src/app/dashboard/incidents/page.tsx:165-170,184-194,246-267,277-293`
  - `frontend/src/app/dashboard/diagnostics/page.tsx:165-169,304-349,370`
  - `frontend/src/app/dashboard/settings/page.tsx:379-395,400-433`
  - `frontend/src/components/chaos/ChaosControls.tsx:89-99`
- **Issue:** Long routes, model IDs, branch names, incident titles, raw API keys, and vector excerpts overflow cards or crush adjacent badges/timestamps due to missing `min-w-0`, `truncate`/`break-words`, `gap-*`, and `shrink-0`.
- **Fix:** Systematically apply `min-w-0 flex-1` + `truncate` (or `break-words` for multi-line blocks) to text containers and `shrink-0` + `gap-2`/`gap-3` to metadata/action siblings.

#### `FE-16` `[UX/A11y]` Theme Toggle Desyncs After Client Navigation and Fails to Persist
- **Locations:**
  - `frontend/src/app/dashboard/layout.tsx:54,79-83`
  - `frontend/src/app/layout.tsx:23`
- **Issue:** `darkMode` always initializes to `true` ignoring DOM state and `localStorage`, causing inverted icons after client navigation from `/` or `/login` and losing preference on reload.
- **Fix:** Sync initial theme from `localStorage` (falling back to DOM `.dark` class) on mount and persist toggles to `localStorage`.

#### `FE-17` `[UX/A11y]` Unassociated Labels, Missing `aria-label`, Focus-Visible & Escape Dismissal
- **Locations:**
  - `frontend/src/app/(auth)/login/page.tsx:41-64`
  - `frontend/src/app/(auth)/signup/page.tsx:46-82`
  - `frontend/src/app/dashboard/layout.tsx:168-175,194-225`
  - `frontend/src/app/dashboard/diagnostics/page.tsx:197-272`
  - `frontend/src/app/dashboard/settings/page.tsx:279-326,357,421-428,459-525`
  - `frontend/src/app/globals.css:1-9`
- **Issue:** `<label>` elements lack `htmlFor`/`id`; icon-only buttons (`+` New Project, Trash Revoke Key) and standalone inputs lack `aria-label`; inputs strip outlines via `outline-none` without `focus-visible:ring-2`; sidebar create-project form lacks Escape-key dismissal and a Cancel button.
- **Fix:** Pair every `<label>` with `htmlFor`/`id` (plus `autoComplete` on auth forms), add `aria-label` + `aria-expanded`, add Escape/Cancel handling on the sidebar form, and add a global `:focus-visible` ring rule in `globals.css`.

#### `FE-18` `[UX/A11y]` Shared Project Form State & Incomplete Session BYOK Validation
- **Locations:**
  - `frontend/src/app/dashboard/layout.tsx:56-60,195-225,328-349`
  - `frontend/src/app/dashboard/diagnostics/page.tsx:84-116,230-246`
- **Issue:** Sidebar `+` form and empty-state onboarding form share the same `newProjectName` and `createError` state. `DiagnosticsPage` validates only `!sessionKey.trim()`, skipping empty `sessionModel` and required `sessionBaseUrl` for `custom` presets.
- **Fix:** Extract a self-contained `<CreateProjectForm />` component so each instance isolates its own state; add client-side validation for `sessionModel` and custom `sessionBaseUrl` in `DiagnosticsPage`.

---

### Low / Polish

#### `FE-19` `[Perf]` Per-Call `Intl.NumberFormat` & Leaked Clipboard Timeout
- **Locations:**
  - `frontend/src/lib/formatters.ts:1-3,23-27`
  - `frontend/src/app/dashboard/settings/page.tsx:175-180`
- **Issue:** `new Intl.NumberFormat("en-US")` is re-created on every call; `copyRawKey` leaks its `setTimeout` handle on unmount/rapid clicks and lacks `try/catch` around `navigator.clipboard.writeText`.
- **Fix:** Hoist `Intl` formatter singletons to module scope; guard `clipboard.writeText` with `try/catch` and store/clear timeout IDs in a `useRef` cleaned up on unmount.

#### `FE-20` `[UI/Layout]` Design System Drift, Missing `tabular-nums`, Contrast & Missing Copy Buttons
- **Locations:**
  - `frontend/src/app/dashboard/{page,llm/page,incidents/page,diagnostics/page,settings/page}.tsx`
- **Issue:** Container max-width jumps across tabs (`max-w-6xl` vs `max-w-5xl` vs `max-w-4xl`); `tabular-nums` is missing on all KPIs/tables/timestamps; numeric table columns are left-aligned except the last column; LLM tables lack row hover states; `text-zinc-500` on dark cards and `text-zinc-400` on white fail WCAG AA contrast; `<pre>` blocks lack dark-mode borders and Copy buttons; `incidents/page.tsx:245-268` renders an empty bordered line when `recent_events` is empty.
- **Fix:** Standardize on `max-w-6xl`, add `tabular-nums` and right-align numeric table columns, add row hover styling on LLM tables, lift muted text contrast (`text-zinc-600 dark:text-zinc-400`), add Copy buttons + `dark:border dark:border-zinc-800` on `<pre>` blocks, and render an empty-state row when `recent_events.length === 0`.

#### `FE-21` `[Network/Bundle]` Dead `api.deleteProject`, Client-Boundary Layout, Index Keys & Missing ARIA States
- **Locations:**
  - `frontend/src/lib/api.ts:380-381`
  - `frontend/src/app/dashboard/layout.tsx:1,147,229,290`
  - `frontend/src/components/charts/TelemetryCharts.tsx:54`
  - `frontend/src/app/dashboard/diagnostics/page.tsx:311,325,342`
  - `frontend/src/app/dashboard/incidents/page.tsx:110,136`
- **Issue:** `api.deleteProject` is unused; `"use client"` on `dashboard/layout.tsx` prevents segment `metadata` export; index keys are used in `TelemetryTooltip` and diagnostic lists; nav/filter/window toggles lack `aria-current`/`aria-pressed` and error banners lack `role="alert"`.
- **Fix:** Move `DashboardShell` to its own client component so `dashboard/layout.tsx` is a Server Component with `metadata`; replace index keys with stable keys; add `aria-current`, `aria-pressed`, and `role="alert"`; decide during Step F5 approval whether to wire `deleteProject` (with confirmation in Settings) or remove the dead method.

---

## Step-by-Step Remediation Plan (Low-Risk Batches)

> **Operating Rule (per `AGENTS.md`):** Before coding ANY step below, present a plain-English explanation of *what*, *how*, and *why* for that step and wait for explicit user approval. Never execute two steps in one turn unless explicitly instructed.

---

### Step F1 — Core Client Infrastructure, `AbortSignal`, Formatter Singletons & Hydration Fix
- **Issues Covered:** `FE-07` (API client layer), `FE-08`, `FE-11` (`bootstrap()` cleanup), `FE-19`
- **Files to Modify (4 files):**
  1. `frontend/src/lib/api.ts`
  2. `frontend/src/lib/formatters.ts`
  3. `frontend/src/components/dashboard/DashboardContext.tsx`
  4. `frontend/src/app/dashboard/settings/page.tsx` *(only lines 175–180 and 229–261)*
- **Concrete Implementation Checklist:**
  - [x] In `api.ts`: Add optional `options?: { signal?: AbortSignal }` parameter to all GET helpers (`me`, `listProjects`, `listApiKeys`, `getOverviewMetrics`, `getRouteMetrics`, `getLlmMetrics`, `listIncidents`, `getIncidentDetail`, `listGitCommits`, `getAiConfig`) and forward `signal` to `request(...)`. Also export a small `isAbortError(err: unknown): boolean` helper.
  - [x] In `formatters.ts`: Hoist module-level `Intl.NumberFormat` (`en-US` standard + `compact` notation `formatCompactNumber`) and `Intl.DateTimeFormat` singletons; add `formatBucketTime(iso, window)` (`HH:mm` for `1h`/`6h`/`24h`, `MMM d` for `7d`/`30d`) and `formatDateTime(iso)` (`MMM d, HH:mm`) for tooltips and span rows.
  - [x] In `DashboardContext.tsx`: Wire an `AbortController` into the `bootstrap()` `useEffect` so StrictMode double-mounts abort the first request cleanly and never call `setUser`/`setProjects`/`router.replace` after unmount.
  - [x] In `settings/page.tsx`: Fix the SSR hydration mismatch in `tsSnippet` + hardcoded URL in `pySnippet` using a module-level `API_ENDPOINT`; wrap `copyRawKey` in `try/catch` and store/clean up the `setTimeout` ID in a `useRef`.
- **Guardrails (Do NOT Change in Step F1):** Do not refactor charts, layouts, loading skeletons, or Settings buttons yet.
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — must pass with **0 errors**.
  - Update checkboxes in this file and log Step F1 in `docs/CHANGELOG_AND_PROGRESS.md`.

---

### Step F2 — Charts Overhaul, Multi-Day Dates, Single-Point Dots, Legends & Lazy Loading
- **Issues Covered:** `FE-02`, `FE-03`, `FE-04`, `FE-09`, `FE-11` (charts memo/props/animations), `FE-13`, `FE-21` (tooltip keys)
- **Files to Add / Modify (6 files):**
  1. `frontend/src/components/charts/ChartTooltip.tsx` *(new — shared memoized tooltip with date+time formatting & stable keys)*
  2. `frontend/src/components/charts/LatencyChart.tsx` *(new — extracted, `React.memo`)*
  3. `frontend/src/components/charts/TrafficErrorsChart.tsx` *(new — extracted, `React.memo`)*
  4. `frontend/src/components/charts/LlmSpendChart.tsx` *(new — extracted, `React.memo`)*
  5. `frontend/src/components/charts/TelemetryCharts.tsx` *(keep as thin re-export barrel or remove once imports are migrated)*
  6. `frontend/src/app/dashboard/page.tsx` & `frontend/src/app/dashboard/llm/page.tsx` *(dynamic imports + `snapCommitsToMarkers` distance guard + chart legends + `formatDateTime` on LLM spans)*
- **Concrete Implementation Checklist:**
  - [x] Split Recharts components so `llm/page.tsx` only loads `LlmSpendChart` (`AreaChart`) and both pages lazy-load charts via `next/dynamic(..., { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/50" /> })`.
  - [x] Pass `window: TimeWindow` to all 3 charts and use `formatBucketTime(ts, window)` for `XAxis` and `formatDateTime(ts)` for tooltips.
  - [x] Set `dot={data.length === 1 ? { r: 4 } : false}` and `activeDot={{ r: 4 }}` on `<Area>` components; set `isAnimationActive={false}` and hoist static `margin`/`tick`/formatter definitions.
  - [x] Fix deploy marker clipping/overlap: set `margin={{ top: 24, right: 24, left: 0, bottom: 0 }}`, stagger or hide colliding marker labels, and add range/interval filtering in `snapCommitsToMarkers` (`dashboard/page.tsx`).
  - [x] Fix Y-axis formatting: `formatLatency` on `LatencyChart` (`width={56}`), `allowDecimals={false}` + `formatCompactNumber` on `TrafficErrorsChart` (`width={48}`), `formatCompactNumber` on `LlmSpendChart` tokens (`width={56}`), and add color-coded legend badges in each chart section header.
  - [x] Use `key={entry.name ?? idx}` in `ChartTooltip.tsx` and `useId()` for SVG `<linearGradient>` IDs.
- **Guardrails (Do NOT Change in Step F2):** Keep Overview/LLM page data fetching and layout shell unchanged (handled in F3/F4).
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — verify 0 errors and confirm Recharts is no longer in non-chart chunks.
  - Visually check charts on `1h`, `24h`, `7d`, `30d`, empty data, 1-point data, and Chaos spikes.
  - Update this file + `docs/CHANGELOG_AND_PROGRESS.md`.

---

### Step F3 — Layout Shell, `min-w-0` Overflow Fixes, Responsive Nav, Theme Persistence & Server Layout
- **Issues Covered:** `FE-01`, `FE-14`, `FE-16`, `FE-18` (shared project form state), `FE-21` (Server Component layout + metadata)
- **Files to Add / Modify (6 files):**
  1. `frontend/src/components/dashboard/CreateProjectForm.tsx` *(new — isolated form state for sidebar vs empty-state onboarding)*
  2. `frontend/src/components/dashboard/DashboardShell.tsx` *(new — extracted client shell from `dashboard/layout.tsx`)*
  3. `frontend/src/app/dashboard/layout.tsx` *(converted to Server Component exporting `metadata` and wrapping `<DashboardProvider><DashboardShell>`)*
  4. `frontend/src/app/dashboard/page.tsx` *(`min-w-0` on chart grid items + `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5` KPI grid)*
  5. `frontend/src/app/dashboard/diagnostics/page.tsx` *(`sm:grid-cols-2 lg:grid-cols-4` on session BYOK grid)*
  6. `frontend/src/app/dashboard/settings/page.tsx` *(`min-w-0` on `lg:grid-cols-2` SDK snippet grid items)*
- **Concrete Implementation Checklist:**
  - [x] Add `min-w-0` to the main dashboard flex wrapper (`DashboardShell.tsx`), chart `<section>` wrappers (`dashboard/page.tsx`), and SDK snippet wrappers (`settings/page.tsx`).
  - [x] Make desktop sidebar sticky (`md:sticky md:top-0 md:h-screen md:shrink-0 md:overflow-y-auto`) and add a collapsible mobile navigation toggle/drawer for `<md` viewports.
  - [x] Fix theme toggle in `DashboardShell.tsx`: sync `darkMode` on mount from `localStorage` (`aht_theme`) / DOM `.dark` class, and persist updates to `localStorage`.
  - [x] Replace duplicated sidebar & empty-state project forms with isolated `<CreateProjectForm />` instances so typing/errors never cross-contaminate.
  - [x] Fix responsive grids: KPI cards `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5` (`text-xl xl:text-2xl`), session BYOK grid `sm:grid-cols-2 lg:grid-cols-4`.
  - [x] Keep `dashboard/layout.tsx` as a Server Component exporting route-segment `metadata` (`title: "Dashboard — AppHealthTele"`).
- **Guardrails (Do NOT Change in Step F3):** Do not alter fetch effects, loading skeletons, or action handlers yet.
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — 0 errors.
  - Visually test viewports at `375px` (mobile drawer), `1024px`, `1280px`, and `1440px` (zero horizontal scrollbar; theme toggle survives `/dashboard → / → /dashboard` and reload).
  - Update this file + `docs/CHANGELOG_AND_PROGRESS.md`.

---

### Step F4 — Loading Skeletons, `AbortController` Wiring, Smart Refetches & Stale-Project Guards
- **Issues Covered:** `FE-06`, `FE-07` (all 5 pages), `FE-10`, `FE-12`
- **Files to Modify (6 files):**
  1. `frontend/src/components/chaos/ChaosControls.tsx`
  2. `frontend/src/app/dashboard/page.tsx`
  3. `frontend/src/app/dashboard/llm/page.tsx`
  4. `frontend/src/app/dashboard/incidents/page.tsx`
  5. `frontend/src/app/dashboard/diagnostics/page.tsx`
  6. `frontend/src/app/dashboard/settings/page.tsx`
- **Concrete Implementation Checklist:**
  - [x] Wire `AbortController` + `isAbortError` into every data-fetching `useEffect` across all 5 dashboard pages.
  - [x] Add explicit `loading` states + height-matched skeleton placeholders on Overview (initial load), LLM Usage, Incidents (list + `detailLoading` + `detailError` banner), and Settings (keys + AI config) so empty states never flash during initial load.
  - [x] In `dashboard/page.tsx`: Clear `syncNotice` when `selectedProjectId` changes; in `handleSyncGitNow`, do NOT call `triggerRefresh()` when `res.not_modified` is `true`, and update `commits` directly from `res.commits` (or fetch `listGitCommits` only) without re-fetching overview/routes.
  - [x] In `incidents/page.tsx`: In `handleStatusChange`, update `incidents` and `detail.incident` directly from the `PATCH` response (removing from list if it no longer matches `filter`) instead of triggering 2–3 redundant GETs via `triggerRefresh()`.
  - [x] In `diagnostics/page.tsx`: Track `activeProjectIdRef` (and/or an `AbortController` ref aborted on project switch) so slow in-flight `handlePinpoint`/`handleAsk` responses are discarded if the user switched projects mid-flight.
  - [x] In `ChaosControls.tsx`: Clear `lastResult` and `error` whenever `selectedProjectId` changes.
- **Guardrails (Do NOT Change in Step F4):** Keep destructive confirmation UX and ARIA/typography polish for Steps F5 and F6.
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — 0 errors.
  - Verify rapid `1h → 6h → 24h → 7d → 30d` clicking aborts prior requests in DevTools Network tab, no false `"No data"` flashes occur on initial load, and switching projects mid-request or after Chaos injection never leaks stale banners.
  - Update this file + `docs/CHANGELOG_AND_PROGRESS.md`.

---

### Step F5 — Action Safety, Double-Submit Guards, Destructive Confirmations & Copy UX
- **Issues Covered:** `FE-05`, `FE-18` (diagnostics validation), `FE-20` (copy buttons & empty `recent_events`), `FE-21` (`api.deleteProject` decision)
- **Files to Modify (3–4 files):**
  1. `frontend/src/app/dashboard/settings/page.tsx`
  2. `frontend/src/app/dashboard/incidents/page.tsx`
  3. `frontend/src/app/dashboard/diagnostics/page.tsx`
  4. `frontend/src/lib/api.ts` *(only if user chooses to remove unused `deleteProject` rather than wire it in Settings)*
- **Decision Point Before Starting Step F5:** Ask user whether to **(A) wire `api.deleteProject` as a confirmed Danger Zone section in Settings** or **(B) remove the unused `api.deleteProject` export**.
- **Concrete Implementation Checklist:**
  - [x] In `settings/page.tsx`: Add `creatingKey`, `revokingKeyId`, and `deletingAi` loading/disabled states; add inline two-step confirmation (`Confirm` / `Cancel` and `Confirm Remove` / `Cancel`) before revoking an API key or deleting saved BYOK credentials.
  - [x] In `settings/page.tsx`: Add Copy-to-Clipboard buttons (with `Copied` feedback + cleaned-up timeout) to both TypeScript and Python SDK Quickstart `<pre>` blocks.
  - [x] In `incidents/page.tsx`: Add `updatingStatus` loading/disabled state on `Resolve` / `Ignore` / `Reopen`; add a Copy button on the Sample Stack Trace `<pre>` block; render an explicit empty-state message when `detail.recent_events.length === 0`.
  - [x] In `diagnostics/page.tsx`: Validate `sessionModel.trim()` and (when `sessionPreset === "custom"`) `sessionBaseUrl.trim()` before calling `pinpointWeakPoints` or `askDiagnostics`.
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — 0 errors.
  - Test double-clicking `Generate Key`, `Resolve`, two-step cancel & confirm for `Revoke Key` and `Remove BYOK Key`, and Copy buttons on stack trace and SDK snippets.
  - Update this file + `docs/CHANGELOG_AND_PROGRESS.md`.

---

### Step F6 — Overflow/Truncation Polish, `tabular-nums`, Contrast & Full Accessibility Pass
- **Issues Covered:** `FE-15`, `FE-17`, `FE-20` (design system consistency), `FE-21` (ARIA states & diagnostic list keys)
- **Files to Modify (9 files):**
  1. `frontend/src/app/globals.css`
  2. `frontend/src/app/(auth)/login/page.tsx`
  3. `frontend/src/app/(auth)/signup/page.tsx`
  4. `frontend/src/components/dashboard/DashboardShell.tsx`
  5. `frontend/src/app/dashboard/page.tsx`
  6. `frontend/src/app/dashboard/llm/page.tsx`
  7. `frontend/src/app/dashboard/incidents/page.tsx`
  8. `frontend/src/app/dashboard/diagnostics/page.tsx`
  9. `frontend/src/app/dashboard/settings/page.tsx`
- **Concrete Implementation Checklist:**
  - [x] **Overflow & Truncation (`FE-15`):** Add `min-w-0`, `truncate`/`break-words`, `gap-*`, and `shrink-0` across header title/subtitle, sidebar branch badges, route/LLM table cells, incident cards & detail header/rows, diagnostic 3-column cards & `src.excerpt` (with `max-h-48 overflow-y-auto`), newly created API key `<code>`, API key rows, and `ChaosControls` commit message.
  - [x] **Design System & Contrast (`FE-20`):** Standardize dashboard page wrappers to `max-w-6xl`; add `tabular-nums` on all KPIs, latencies, costs, timestamps, and numeric table cells; right-align numeric table columns in Overview & LLM Usage; add row hover styling to LLM tables; raise muted text contrast (`text-zinc-600 dark:text-zinc-400`); add `dark:border dark:border-zinc-800` on `<pre>` code blocks; normalize border-radius (`rounded-lg`) on Ask input/button.
  - [x] **Accessibility (`FE-17`, `FE-21`):**
    - Add a clean global `:focus-visible` ring style in `globals.css` and replace bare `outline-none` inputs with `focus-visible:ring-2 focus-visible:ring-emerald-500/40`.
    - Pair every `<label>` with `htmlFor`/`id` across Login, Signup (with `autoComplete`), Diagnostics, and Settings.
    - Add `aria-label` on `+` New Project button (`+ aria-expanded`), Trash Revoke Key button, Ask input, New API Key input, and sidebar inputs; add Escape-key dismissal + Cancel button on the sidebar create popover.
    - Add `aria-current` on active nav links/selected project/selected incident, `aria-pressed` on time-window and incident filter toggles, `role="alert"` on all error banners, and stable keys on diagnostic lists.
- **Verification Gate:**
  - Run `cd frontend && npx tsc --noEmit && npm run build` — 0 errors.
  - Keyboard-only Tab walkthrough across Login, Signup, Sidebar, Header, Overview, LLM, Incidents, Diagnostics, and Settings (visible focus rings, labels focus inputs, Escape closes popover, zero horizontal overflow in both Light and Dark modes).
  - Mark all 6 steps & 21 issues `[x]` in this file and log final completion in `docs/CHANGELOG_AND_PROGRESS.md`.

---

## Step Progress Log

| Date | Step | Status | Verification Summary |
|---|---|---|---|
| 2026-11-28 | Audit & Plan Creation | Completed | Read-only audit of all 16 `frontend/src/**` files + configs; logged 21 concrete issues (`FE-01`–`FE-21`) and structured 6-step plan (`Step F1`–`Step F6`). |
| 2026-11-28 | Steps F1–F6 Execution | Completed | Implemented all 6 remediation steps (`FE-01`–`FE-21`). `npx tsc --noEmit` passed (0 errors); `npm run build` (Next.js 16.4.6 Turbopack) compiled & prerendered all 10 routes cleanly (`api.deleteProject` left in `api.ts` pending user choice). |
| 2026-11-28 | Danger Zone `deleteProject` | Completed | Wired `api.deleteProject` into `DashboardContext` and `settings/page.tsx` with exact project-name confirmation; `npx tsc --noEmit` + `npm run build` passed (0 errors, 10/10 routes). |
