# AppHealthTele — Landing Page Spec (Sentry-Inspired)

## 1. Visual Language (Dark Plum Only)
- **Canvas:** `#181225` with a subtle 24px dot/grid texture and soft radial plum glow behind hero elements.
- **Surfaces:** `#211933` cards with `1px solid #362952` borders; `#130E1E` for embedded terminal/code frames.
- **Accents:**
  - Highlight Text & Critical Spikes: `#E8458B` (magenta)
  - Interactive Borders & Pills: `#7C5CFF` (violet)
  - Primary Action / Live Status: `#FFFFFF` solid CTA button (dark text) + subtle magenta/violet outlined secondary CTA; `#22C55E` / `#C8E635` strictly for live telemetry status & Root Cause card highlights.
- **Typography:** `Inter` (`700–800` tight-tracked `-0.03em` display headings, `400` 16px body); `JetBrains Mono` for all code, SHAs, and telemetry numbers.
- **No Cartoons / Custom Mascot SVGs:** Use real coded UI mockups, terminal frames, and CSS glow accents instead.

## 2. Section-by-Section Architecture (Top to Bottom)
1. **Sticky Navbar:**
   - Left: AppHealthTele logo + wordmark.
   - Center: Clean uppercase `12px` links (`FEATURES`, `SDK`, `DIAGNOSTICS`, `LIVE DEMO`).
   - Right: `Sign in` link + outlined `Create Workspace` button (`border: 1px solid #E8458B`) + solid white `Launch Dashboard` button.
2. **Hero Section (Centered Stack + Live Showcase Below):**
   - Top Announcement Pill: `HTTP Telemetry · OTel GenAI · Git Deploy Correlation →` (translucent violet `#7C5CFF/20` pill).
   - Display H1 (56–68px): `Pinpoint API ` + `<span class="text-[#E8458B]">regressions</span>` + ` and LLM cost spikes in seconds.`
   - Subtitle: `Non-blocking push SDKs for Next.js, Express, and FastAPI. Correlate p95 latency jumps and clustered stack traces with exact Git commits—plus optional BYOK Incident-First RAG diagnostics.`
   - Dual CTAs: Solid white `Launch Dashboard & Live Demo →` + outlined `Create Workspace`.
   - **Below-Hero Telemetry Showcase:** Center the existing `prod-checkout-api · 24h` interactive preview card (p95 Latency, Error Rate, LLM Spend, Latency + Deploy Marker chart), flanked by 2 subtle angled/floating mini-cards:
     - Left: `503 ServiceUnavailableError · /api/checkout (42x)` stack preview.
     - Right: `BYOK Root Cause` card with `#C8E635` lime border showing 3 reasoning bullets + offending Git SHA `a3f8c21`.
3. **2×2 Interactive Bento Grid (`Developer first.` / `Always.` in Magenta):**
   - Each card has an inner dark frame with a `1px dashed #4E3A78` border that brightens on hover:
     - **Card 1 — Zero-Overhead Push SDKs:** Mini terminal showing batched RAM flush init in 5 lines.
     - **Card 2 — Incident-First BYOK RAG:** Mini `Root Cause` card highlighting the exact failing line + `100% usable without AI` badge.
     - **Card 3 — OTel GenAI & LLM Spend:** Mini horizontal trace bars (`openai/gpt-4o-mini`, `18.4k tok`, `$4.82`) showing token burn.
     - **Card 4 — ETag Commit Correlation:** Mini latency chart with a glowing vertical `deploy @ 14:20 (a3f8c21)` pin.
4. **Interactive Walkthrough (`Go from Issue → Context → Fix`):**
   - **Left Column (3 interactive steps):** Clicking a step highlights it in crisp white (others muted `#6E6385`):
     1. *Detect 500s, trace p95 regressions, and catch LLM cost spikes in real time.*
     2. *Correlate every spike directly to the exact Git commit SHA via ETag polling.*
     3. *Trigger deterministic SQL rollups—or attach a BYOK key for instant RAG root-cause analysis.*
   - **Right Column (Product Mockup + Glowing Loupe):** Static dark dashboard preview card with a circular `220px` magnified callout ring (`border: 2px solid #7C5CFF`, subtle purple box-shadow) that smoothly translates to focus on (1) the error spike, (2) the deploy marker, or (3) the Root Cause panel depending on the active step.
5. **Quickstart Terminal (`Get started` / `in minutes` in Magenta):**
   - Centered dark terminal card with interactive framework switcher pills (`Next.js` | `Express` | `FastAPI`), syntax-highlighted install/init snippet, and a working one-click copy button.
6. **Minimal Multi-Column Footer:**
   - 3–4 columns with magenta column titles (`Product`, `SDKs`, `Resources`) and crisp muted-to-white links.