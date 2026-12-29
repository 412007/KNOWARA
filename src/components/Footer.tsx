import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/60 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-wider text-slate-900 dark:text-white">
              KNOWORA
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Explore Everything. Understand Anything.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-sm text-slate-600 dark:text-slate-400">
            <Link href="/" className="hover:text-slate-900 dark:hover:text-white">
              Search
            </Link>
            <Link
              href="/topics"
              className="hover:text-slate-900 dark:hover:text-white"
            >
              12 Knowledge Categories
            </Link>
            <Link
              href="/mythology"
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Mythology Explorer
            </Link>
            <Link
              href="/profile"
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Profile & Saved
            </Link>
          </div>
        </div>
        <div className="mt-6 border-t border-slate-200/60 dark:border-slate-800/60 pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Every answer is synthesized exclusively from live retrieved sources with direct URLs. Never fabricated citations.
          </p>
          <p>One Question. Multiple Sources. Better Answers.</p>
        </div>
      </div>
    </footer>
  );
}
