import { createHash } from "crypto";
import Link from "next/link";
import { AcceptInviteCard } from "@/components/accept-invite-card";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const instant = false;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const [invite, session] = await Promise.all([
    prisma.workspaceInvite.findUnique({
      where: { tokenHash },
      include: {
        workspace: { select: { name: true, slug: true } },
        invitedBy: { select: { name: true, email: true } },
      },
    }),
    getSession(),
  ]);

  const invalid = !invite || Boolean(invite.acceptedAt) || invite.expiresAt <= new Date();
  const nextPath = `/invite/${encodeURIComponent(token)}`;

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-5 py-12 text-slate-900">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-white">
            T
          </span>
          Tracebase
        </Link>

        {invalid ? (
          <>
            <p className="mt-8 text-xs font-bold uppercase tracking-[0.16em] text-rose-600">
              Invite unavailable
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">
              This invitation has expired or was already used.
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Ask a workspace admin to generate a fresh invite link for your email address.
            </p>
            <Link
              href="/app"
              className="mt-6 inline-block w-full rounded-xl bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              Go to your workspaces
            </Link>
          </>
        ) : (
          <>
            <p className="mt-8 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
              Workspace invitation
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">
              Join {invite.workspace.name}
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              <strong>{invite.invitedBy.name ?? invite.invitedBy.email}</strong> invited{" "}
              <strong>{invite.email}</strong> to join as{" "}
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold capitalize text-indigo-700">
                {invite.role.toLowerCase()}
              </span>
              .
            </p>

            {session ? (
              session.email.toLowerCase() === invite.email.toLowerCase() ? (
                <AcceptInviteCard
                  token={token}
                  workspaceName={invite.workspace.name}
                  role={invite.role}
                />
              ) : (
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  You are signed in as <strong>{session.email}</strong>, but this invite belongs to{" "}
                  <strong>{invite.email}</strong>. Sign out and sign in with the invited account to
                  continue.
                </div>
              )
            ) : (
              <div className="mt-6 space-y-2.5">
                <Link
                  href={`/login?next=${encodeURIComponent(nextPath)}&email=${encodeURIComponent(invite.email)}`}
                  className="block w-full rounded-xl bg-indigo-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Sign in to accept
                </Link>
                <Link
                  href={`/register?next=${encodeURIComponent(nextPath)}&email=${encodeURIComponent(invite.email)}`}
                  className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Create account &amp; join
                </Link>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
