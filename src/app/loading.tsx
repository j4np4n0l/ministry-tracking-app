export default function Loading() {
  return (
    <main
      className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950"
      aria-busy="true"
    >
      <div role="status" className="flex flex-col items-center gap-4 text-center">
        <span
          aria-hidden="true"
          className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[var(--accent-color,#2563eb)] motion-reduce:animate-none dark:border-slate-800 dark:border-t-[var(--accent-color,#2563eb)]"
        />
        <p className="text-lg font-semibold text-slate-700 dark:text-slate-200">
          Happy Preaching!
        </p>
      </div>
    </main>
  );
}
