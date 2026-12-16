// Placeholder until Phase 1 adds admin sign-in and the portal shell.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">Shift &amp; Thrive Admin</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Phase 0: database foundations. Admin sign-in and the portal arrive in Phase 1.
      </p>
      <a className="text-blue-600 underline" href="/api/health">
        Database status (/api/health)
      </a>
    </main>
  );
}
