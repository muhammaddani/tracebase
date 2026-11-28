"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type Mode = "login" | "register";

function safeRedirectPath(raw: string | null): string {
  if (!raw) return "/app";
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/app";
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [demoPending, setDemoPending] = useState<"owner" | "viewer" | null>(null);
  const isRegister = mode === "register";
  const nextPath = safeRedirectPath(searchParams.get("next"));
  const prefillEmail = searchParams.get("email") ?? "";
  const demoLoginEnabled = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const response = await fetch(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Something went wrong.");
      router.push(nextPath);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setPending(false);
    }
  }

  async function signInDemo(persona: "owner" | "viewer") {
    setError(null);
    setDemoPending(persona);
    try {
      const response = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Demo login unavailable.");
      router.push(result.redirectTo ?? "/app");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Demo login unavailable.");
      setDemoPending(null);
    }
  }

  const alternateHref = `${isRegister ? "/login" : "/register"}${
    searchParams.toString() ? `?${searchParams.toString()}` : ""
  }`;

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-white">
            T
          </span>
          Tracebase
        </Link>
        <p className="mt-8 text-sm font-semibold text-indigo-600">
          {isRegister ? "START YOUR WORKSPACE" : "WELCOME BACK"}
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">
          {isRegister ? "Build a source of truth." : "Sign in to Tracebase."}
        </h1>
        <p className="mt-3 text-slate-600">
          {isRegister
            ? "Create your secure knowledge workspace in a few seconds."
            : "Continue to your workspace and trusted sources."}
        </p>
        <form onSubmit={submit} className="mt-7 space-y-4">
          {isRegister && (
            <>
              <label className="block text-sm font-medium">
                Your name
                <input
                  required
                  name="name"
                  autoComplete="name"
                  minLength={2}
                  maxLength={80}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none ring-indigo-200 focus:ring-4"
                />
              </label>
              <label className="block text-sm font-medium">
                Workspace name
                <input
                  required
                  name="workspaceName"
                  minLength={2}
                  maxLength={80}
                  placeholder="e.g. Acme Inc."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none ring-indigo-200 focus:ring-4"
                />
              </label>
            </>
          )}
          <label className="block text-sm font-medium">
            Email
            <input
              required
              name="email"
              type="email"
              defaultValue={prefillEmail}
              autoComplete="email"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none ring-indigo-200 focus:ring-4"
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              required
              name="password"
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              minLength={isRegister ? 12 : 1}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none ring-indigo-200 focus:ring-4"
            />
            {isRegister && (
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Use at least 12 characters.
              </span>
            )}
          </label>
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}
          <button
            disabled={pending || demoPending !== null}
            className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? "Please wait…" : isRegister ? "Create workspace" : "Sign in"}
          </button>
        </form>

        {!isRegister && demoLoginEnabled && (
          <div className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">
              Quick Demo Access
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Explore Acme Demo Workspace immediately with pre-seeded policies and RBAC roles.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending || demoPending !== null}
                onClick={() => signInDemo("owner")}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
              >
                {demoPending === "owner" ? "Signing in…" : "Demo Owner"}
              </button>
              <button
                type="button"
                disabled={pending || demoPending !== null}
                onClick={() => signInDemo("viewer")}
                className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50"
              >
                {demoPending === "viewer" ? "Signing in…" : "Demo Viewer"}
              </button>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          {isRegister ? "Already have an account?" : "New to Tracebase?"}{" "}
          <Link className="font-semibold text-indigo-600 hover:text-indigo-700" href={alternateHref}>
            {isRegister ? "Sign in" : "Create a workspace"}
          </Link>
        </p>
      </section>
    </main>
  );
}
