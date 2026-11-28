"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AcceptInviteCard({
  token,
  workspaceName,
  role,
}: {
  token: string;
  workspaceName: string;
  role: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/invites/${token}/accept`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not accept invite.");
      router.push(`/app/${data.workspace.slug}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not accept invite.");
      setPending(false);
    }
  }

  return (
    <div className="mt-6">
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={accept}
        className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Joining workspace…" : `Join ${workspaceName} as ${role.toLowerCase()}`}
      </button>
    </div>
  );
}
