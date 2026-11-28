import Link from "next/link";
import { Activity, ArrowRight, GitCommitHorizontal, KeyRound, Sparkles } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-6 py-12">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <Activity className="h-4 w-4 text-emerald-500" />
          </div>
          <span className="text-sm font-semibold tracking-tight">AppHealthTele</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Link
            href="/login"
            className="rounded-md px-3 py-1.5 text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-md bg-zinc-900 px-3.5 py-1.5 font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            Get started
          </Link>
        </div>
      </header>

      <section className="my-16 space-y-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Multi-tenant HTTP, OpenTelemetry GenAI &amp; Git Observability
        </div>

        <div className="max-w-3xl space-y-4">
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-950 sm:text-5xl dark:text-zinc-50">
            Pinpoint API regressions and LLM cost spikes in seconds.
          </h1>
          <p className="text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400">
            Non-blocking push telemetry for Next.js, Express, and FastAPI. Correlate
            p95 latency and clustered stack traces with Git commits—and optionally
            attach your own LLM key for Incident-First RAG diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500"
          >
            Launch Live Demo &amp; Dashboard
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Create Account
          </Link>
        </div>

        <div className="grid gap-4 pt-6 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <KeyRound className="mb-3 h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-medium">Zero-Overhead Push</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Project-scoped SHA-256 API keys receive batched RAM flushes without
              blocking host app requests.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <GitCommitHorizontal className="mb-3 h-4 w-4 text-sky-500" />
            <h2 className="text-sm font-medium">ETag Commit Correlation</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Conditional GitHub polling tracks new commits and plots deploy markers
              across latency and error charts.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <Sparkles className="mb-3 h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-medium">100% Usable Without AI</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Deterministic SQL metrics and incident clusters work standalone; add BYOK
              via LiteLLM anytime.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-zinc-900">
        AppHealthTele · Built-in Seeded Demo &amp; Chaos Mode Showcase
      </footer>
    </main>
  );
}
