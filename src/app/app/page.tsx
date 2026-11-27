import Link from "next/link";
import { redirect } from "next/navigation";
import { CreateWorkspaceForm } from "@/components/create-workspace-form";
import { SignOutButton } from "@/components/sign-out-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// This page reads the authenticated session and workspace data at request time.
export const instant = false;

export default async function AppPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const memberships = await prisma.membership.findMany({
    where: { userId: session.userId },
    include: {
      workspace: {
        include: {
          _count: { select: { documents: true, conversations: true, memberships: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            T
          </span>
          Tracebase
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-slate-500 sm:inline">{session.email}</span>
          <SignOutButton />
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Your Workspaces
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Welcome back.</h1>
        <p className="mt-2 text-slate-600">
          Choose a workspace to upload trusted sources, ask cited questions, and manage team access.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {memberships.map(({ workspace, role }) => (
            <Link
              href={`/app/${workspace.slug}`}
              key={workspace.id}
              className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-lg font-bold text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
                  {workspace.name.charAt(0).toUpperCase()}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">
                  {role.toLowerCase()}
                </span>
              </div>
              <h2 className="mt-5 text-lg font-bold text-slate-900">{workspace.name}</h2>
              <p className="mt-2 text-sm text-slate-500">
                {workspace._count.documents} sources · {workspace._count.conversations} chats ·{" "}
                {workspace._count.memberships} members
              </p>
            </Link>
          ))}
        </div>

        <CreateWorkspaceForm />
      </section>
    </main>
  );
}
