import Link from "next/link";
import { ArrowUpRight, Info } from "lucide-react";
import { CategoryIcon } from "@/components/CategoryIcon";
import { SearchBar } from "@/components/SearchBar";
import { KNOWLEDGE_CATEGORIES } from "@/lib/categories";

export default function TopicsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl mb-10">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Universal Knowledge Directory
        </h1>
        <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
          Knowora supports every major domain of human knowledge—combining encyclopedias, peer-reviewed research, medical registries, geographic databases, and dated news reports.
        </p>
        <div className="mt-6">
          <SearchBar compact />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {KNOWLEDGE_CATEGORIES.map((cat) => (
          <section
            key={cat.id}
            id={cat.id}
            className="glass-card rounded-3xl p-6 scroll-mt-24 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
                    <CategoryIcon name={cat.iconName} className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Category {cat.code}
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {cat.name}
                    </h2>
                  </div>
                </div>
                {cat.id === "mythology" && (
                  <Link
                    href="/mythology"
                    className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition"
                  >
                    Explorer →
                  </Link>
                )}
              </div>

              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {cat.description}
              </p>

              {cat.specialNotice && (
                <div className="mt-3 flex items-start gap-2 rounded-2xl bg-slate-100/90 dark:bg-slate-800/70 p-3 text-xs text-slate-600 dark:text-slate-300">
                  <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <span>{cat.specialNotice}</span>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-1.5">
                {cat.subtopics.map((sub) => (
                  <span
                    key={sub}
                    className="rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300"
                  >
                    {sub}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200/70 dark:border-slate-800 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Explore Sample Questions
              </p>
              <div className="space-y-1.5">
                {cat.sampleQuestions.map((q) => (
                  <Link
                    key={q}
                    href={`/search?q=${encodeURIComponent(q)}&cat=${cat.id}`}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
                  >
                    <span>{q}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
