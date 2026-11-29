import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  GitCommitHorizontal,
  KeyRound,
  Sparkles,
} from "lucide-react";

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#151021] text-[#F6F5FA]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(124,92,255,0.14)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[760px] -translate-x-1/2 rounded-full bg-[#7C5CFF]/15 blur-[120px]"
      />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 text-[#7C5CFF]">
              <Activity className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#F6F5FA]">
              AppHealthTele
            </span>
          </Link>

          <div className="flex items-center gap-2.5 text-xs">
            <Link
              href="/login"
              className="rounded-lg px-3 py-1.5 font-medium text-[#A69BBF] transition-colors duration-150 ease-out hover:bg-[#281F3D] hover:text-[#F6F5FA]"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg border border-[#564380] bg-[#1E172E] px-3.5 py-1.5 font-medium text-[#F6F5FA] transition-colors duration-150 ease-out hover:border-[#7C5CFF] hover:bg-[#281F3D]"
            >
              Get started
            </Link>
          </div>
        </header>

        <section className="my-12 grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#33274D] bg-[#1E172E] px-3 py-1 text-[11px] font-medium text-[#A69BBF]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              HTTP Telemetry · OTel GenAI · Git Deploy Correlation
            </div>

            <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-[#F6F5FA] sm:text-5xl">
              Pinpoint API regressions and LLM cost spikes in seconds.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[#A69BBF] sm:text-base">
              Non-blocking push SDKs for Next.js, Express, and FastAPI. Correlate
              p95 latency jumps and clustered stack traces with exact Git
              commits—plus optional BYOK Incident-First RAG diagnostics.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg bg-[#7C5CFF] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all duration-150 ease-out hover:brightness-110"
              >
                Launch Dashboard &amp; Live Demo
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-lg border border-[#33274D] bg-[#1E172E] px-4 py-2.5 text-xs font-semibold text-[#F6F5FA] transition-colors duration-150 ease-out hover:border-[#564380] hover:bg-[#281F3D]"
              >
                Create Workspace
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[#33274D] bg-[#1E172E] shadow-2xl transition-colors duration-150 ease-out hover:border-[#564380]">
              <div className="flex items-center justify-between border-b border-[#33274D] bg-[#110D1B] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#33274D]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#33274D]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#33274D]" />
                  </span>
                  <span className="ml-1 font-mono text-[11px] text-[#A69BBF]">
                    prod-checkout-api · 24h
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#7C5CFF]/30 bg-[#7C5CFF]/15 px-2 py-0.5 font-mono text-[10px] font-medium text-[#A78BFA]">
                  <GitCommitHorizontal className="h-3 w-3" />
                  a3f8c21
                </span>
              </div>

              <div className="space-y-4 p-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-lg border border-[#33274D] bg-[#281F3D]/70 p-2.5">
                    <p className="text-[10px] text-[#A69BBF]">p95 Latency</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F59E42]">
                      412ms
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#33274D] bg-[#281F3D]/70 p-2.5">
                    <p className="text-[10px] text-[#A69BBF]">Error Rate</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#E8458B]">
                      3.42%
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#33274D] bg-[#281F3D]/70 p-2.5">
                    <p className="text-[10px] text-[#A69BBF]">LLM Spend</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#A78BFA]">
                      $4.82
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#33274D] bg-[#151021] p-3">
                  <div className="mb-2 flex items-center justify-between text-[10.5px] text-[#A69BBF]">
                    <span>Latency (p50 / p95) + Deploy Marker</span>
                    <span className="font-mono text-[#22C55E]">
                      deploy @ 14:20
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 360 90"
                    className="h-24 w-full overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="heroP95" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F59E42" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#F59E42" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line
                      x1="0"
                      y1="30"
                      x2="360"
                      y2="30"
                      stroke="#33274D"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="0"
                      y1="60"
                      x2="360"
                      y2="60"
                      stroke="#33274D"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="215"
                      y1="6"
                      x2="215"
                      y2="86"
                      stroke="#22C55E"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <path
                      d="M0 64 C40 62, 80 65, 130 60 C175 56, 200 62, 215 48 C235 16, 265 18, 300 22 C330 25, 345 20, 360 18 L360 88 L0 88 Z"
                      fill="url(#heroP95)"
                    />
                    <path
                      d="M0 64 C40 62, 80 65, 130 60 C175 56, 200 62, 215 48 C235 16, 265 18, 300 22 C330 25, 345 20, 360 18"
                      fill="none"
                      stroke="#F59E42"
                      strokeWidth="2"
                    />
                    <path
                      d="M0 76 C55 75, 110 74, 165 73 C215 72, 260 66, 360 64"
                      fill="none"
                      stroke="#6C5FC7"
                      strokeWidth="1.75"
                    />
                    <circle cx="215" cy="48" r="3.5" fill="#22C55E" />
                  </svg>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E8458B]/25 bg-[#E8458B]/10 px-3 py-2 text-[11px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FB7185]" />
                      <span className="truncate font-mono font-medium text-[#F6F5FA]">
                        503 ServiceUnavailableError · /api/checkout
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[#FB7185]">
                      42x
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#33274D] bg-[#281F3D]/70 px-3 py-2 text-[11px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <Cpu className="h-3.5 w-3.5 shrink-0 text-[#A78BFA]" />
                      <span className="truncate font-mono text-[#A69BBF]">
                        openai/gpt-4o-mini · 18.4k tok linked
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[#4ADE80]">
                      ok
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#33274D] bg-[#1E172E] p-5 transition-colors duration-150 ease-out hover:border-[#564380]">
            <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[#7C5CFF]/30 bg-[#7C5CFF]/15 text-[#A78BFA]">
              <KeyRound className="h-4 w-4" />
            </div>
            <h2 className="text-xs font-semibold text-[#F6F5FA]">
              Zero-Overhead Push SDKs
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A69BBF]">
              Project-scoped SHA-256 API keys ingest batched RAM flushes from
              TypeScript &amp; Python apps without blocking host requests.
            </p>
          </div>

          <div className="rounded-xl border border-[#33274D] bg-[#1E172E] p-5 transition-colors duration-150 ease-out hover:border-[#564380]">
            <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/15 text-[#4ADE80]">
              <GitCommitHorizontal className="h-4 w-4" />
            </div>
            <h2 className="text-xs font-semibold text-[#F6F5FA]">
              ETag Commit Correlation
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A69BBF]">
              Conditional GitHub polling tracks new SHAs and plots deploy
              markers directly across latency and error time-series.
            </p>
          </div>

          <div className="rounded-xl border border-[#33274D] bg-[#1E172E] p-5 transition-colors duration-150 ease-out hover:border-[#564380]">
            <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[#F59E42]/30 bg-[#F59E42]/15 text-[#FBBF24]">
              <Sparkles className="h-4 w-4" />
            </div>
            <h2 className="text-xs font-semibold text-[#F6F5FA]">
              100% Usable Without AI
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A69BBF]">
              Deterministic SQL rollups and stack-trace clustering stand alone;
              attach an encrypted or session-only BYOK key anytime.
            </p>
          </div>
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-[#33274D] pt-5 text-[11px] text-[#72668E]">
          <span>AppHealthTele · AI-Native App &amp; LLM Observability Hub</span>
          <span className="font-mono">
            Built-in Seeded Demo &amp; Chaos Studio
          </span>
        </footer>
      </div>
    </main>
  );
}
