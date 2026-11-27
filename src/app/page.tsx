import Link from "next/link";

const capabilities = [
  ["Grounded answers", "Every response links back to the source that supports it."],
  ["Private by design", "Workspace boundaries and role-based access keep knowledge in context."],
  ["Ready for real teams", "Turn scattered policies, playbooks, and PDFs into useful answers."],
];

export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#f8fafc] text-slate-900">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <a className="flex items-center gap-3 font-semibold tracking-tight" href="#top">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-lg text-white shadow-lg shadow-indigo-200">T</span>
          Tracebase
        </a>
        <div className="hidden items-center gap-7 text-sm font-medium text-slate-600 sm:flex">
          <a className="hover:text-indigo-600" href="#how-it-works">How it works</a>
          <a className="hover:text-indigo-600" href="#security">Security</a>
          <Link className="hover:text-indigo-600" href="/workspace">Workspace demo</Link>
        </div>
        <div className="flex items-center gap-3">
          <Link className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition hover:text-indigo-600" href="/login">Sign in</Link>
          <Link className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700" href="/register">Create workspace</Link>
        </div>
      </nav>

      <section id="top" className="relative mx-auto max-w-6xl px-6 pb-24 pt-14 text-center sm:pt-24">
        <div className="absolute left-1/2 top-0 -z-0 h-80 w-80 -translate-x-1/2 rounded-full bg-indigo-200/50 blur-3xl" />
        <div className="relative">
          <p className="mx-auto mb-6 w-fit rounded-full border border-indigo-100 bg-white px-3 py-1 text-sm font-medium text-indigo-700 shadow-sm">AI knowledge, with evidence</p>
          <h1 className="mx-auto max-w-4xl text-5xl font-bold tracking-[-0.045em] text-slate-950 sm:text-7xl">
            Your team&apos;s knowledge.<br /><span className="text-indigo-600">Finally answerable.</span>
          </h1>
          <p className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-slate-600">
            Tracebase turns your trusted documents into a secure, cited AI workspace—so every team can find the right answer without the scavenger hunt.
          </p>
          <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <Link className="rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white shadow-xl shadow-indigo-200 transition hover:bg-indigo-700" href="/register">Create your workspace <span aria-hidden>→</span></Link>
            <a className="rounded-xl border border-slate-200 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:border-indigo-200 hover:text-indigo-700" href="#how-it-works">See how it works</a>
          </div>
        </div>

        <div className="relative mx-auto mt-16 max-w-5xl rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-2xl shadow-slate-200/70">
          <div className="rounded-xl bg-slate-950 p-5 sm:p-8">
            <div className="mb-8 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /><span className="ml-3 text-xs text-slate-500">Tracebase · Acme workspace</span></div>
            <div className="grid gap-6 md:grid-cols-[0.72fr_1.28fr]">
              <aside className="rounded-xl border border-white/10 bg-white/[.04] p-4 text-sm text-slate-400">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Sources</p>
                {['Employee handbook.pdf', 'Support playbook.md', '2026 benefits guide.pdf'].map((file, index) => <div key={file} className={`mb-2 rounded-lg px-3 py-2 ${index === 0 ? 'bg-indigo-500/20 text-indigo-200' : ''}`}>▧ &nbsp;{file}</div>)}
              </aside>
              <div>
                <p className="text-sm text-slate-400">Ask Acme&apos;s knowledge</p>
                <h2 className="mt-2 text-xl font-semibold text-white">What is our parental leave policy?</h2>
                <div className="mt-5 rounded-xl bg-white p-5 text-sm leading-6 text-slate-700">
                  Primary caregivers receive <strong>16 weeks</strong> of paid leave; secondary caregivers receive <strong>8 weeks</strong>. Leave can begin up to two weeks before the expected arrival date.
                  <p className="mt-3 text-xs font-medium text-indigo-600">↗ Employee handbook.pdf · Page 24</p>
                </div>
                <div className="mt-4 rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-500">Ask a follow-up question… <span className="float-right text-indigo-300">Send ↑</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-slate-200 bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-indigo-600">Built for confidence</p>
          <h2 className="mt-3 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">Answers your team can act on.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">{capabilities.map(([title, body], index) => <article key={title} className="rounded-2xl border border-slate-200 p-6"><span className="grid h-10 w-10 place-items-center rounded-lg bg-indigo-50 font-bold text-indigo-600">0{index + 1}</span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className="mt-2 leading-7 text-slate-600">{body}</p></article>)}</div>
        </div>
      </section>

      <section id="security" className="mx-auto max-w-6xl px-6 py-20"><div className="rounded-3xl bg-slate-950 px-7 py-12 text-white sm:px-12"><p className="text-sm font-bold uppercase tracking-[0.18em] text-indigo-300">Security is a feature</p><div className="mt-4 flex flex-col justify-between gap-8 md:flex-row md:items-end"><div><h2 className="max-w-xl text-3xl font-bold tracking-tight">Knowledge stays in the right hands.</h2><p className="mt-4 max-w-xl leading-7 text-slate-300">Designed around workspace isolation, role-aware access, traceable source citations, and audit-ready activity records.</p></div><Link className="w-fit rounded-xl bg-white px-5 py-3 font-semibold text-slate-900 hover:bg-slate-100" href="/workspace">Try the demo</Link></div></div></section>
      <footer className="border-t border-slate-200 px-6 py-8 text-center text-sm text-slate-500">Tracebase · Source-grounded AI knowledge workspace</footer>
    </main>
  );
}
