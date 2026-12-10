export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <section className="rounded-xl border border-[#b48a48]/30 bg-[#f1e3cf]/35 p-8 shadow-sm">
        <p className="text-xs font-semibold tracking-widest text-[#741f3d] uppercase">
          Private Workspace
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-[#1f1d20]">
          Wedding Gift Management System
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#1f1d20]/80">
          Authenticated event-scoped operations shell. Authentication, role navigation, and event
          modules are scheduled in Sprint 2 onward; no public guest registration or unverified data
          is exposed here.
        </p>
      </section>
    </main>
  );
}
