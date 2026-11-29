"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Activity, ArrowLeft } from "lucide-react";
import { Button, FormLabel, inputClassName, Panel } from "@/components/ui";
import { api } from "@/services/api";
import { setStoredToken } from "@/services/http";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login({ email, password });
      setStoredToken(res.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-bg-canvas px-4">
      <div
        aria-hidden="true"
        className="bg-telemetry-grid pointer-events-none fixed inset-0 [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_75%)]"
      />
      <div className="relative w-full max-w-sm space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary transition hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to overview
        </Link>

        <Panel className="p-6 shadow-xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent-primary/30 bg-[var(--nav-active-bg)] text-accent-primary">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-text-primary">
                Sign in
              </h1>
              <p className="text-[11px] text-text-secondary">
                Access your AppHealthTele workspaces
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <FormLabel htmlFor="login-email">Email</FormLabel>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dev@company.com"
                className={inputClassName}
              />
            </div>

            <div>
              <FormLabel htmlFor="login-password">Password</FormLabel>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inputClassName}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-3 py-2 text-xs text-[var(--status-crit-text)]"
              >
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={loading}
              className="w-full"
            >
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-text-secondary">
            Need an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-accent-primary hover:underline"
            >
              Create workspace
            </Link>
          </p>
        </Panel>
      </div>
    </main>
  );
}
