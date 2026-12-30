import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { CitationText } from "@/components/CitationText";
import { prisma } from "@/lib/db";
import type { SearchResponsePayload } from "@/lib/types";

export default async function SharedAnswerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");

  let data: SearchResponsePayload | null = null;
  if (apiBase) {
    try {
      const res = await fetch(
        `${apiBase}/api/share/${encodeURIComponent(slug)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as { payload?: SearchResponsePayload };
        data = json.payload ?? null;
      }
    } catch {
      data = null;
    }
  } else {
    const record = await prisma.savedAnswer.findUnique({
      where: { shareSlug: slug },
    });
    if (record) {
      data = JSON.parse(record.answerJson) as SearchResponsePayload;
    }
  }

  if (!data) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <div className="glass-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Shared Knowora Research • {data.sourcesConsulted} sources
          </span>
          <Link
            href={`/search?q=${encodeURIComponent(data.query)}`}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Run Fresh Search →
          </Link>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          {data.query}
        </h1>
        <p className="mt-1 text-xs text-slate-500">{data.categoryName}</p>
      </div>

      <article className="glass-card rounded-3xl p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-blue-600 mb-1.5">
            Direct Answer
          </h2>
          <p className="text-base leading-relaxed text-slate-900 dark:text-white">
            <CitationText text={data.answer.directAnswer} sources={data.sources} />
          </p>
        </div>
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Detailed Explanation
          </h2>
          <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300">
            <CitationText
              text={data.answer.detailedExplanation}
              sources={data.sources}
            />
          </p>
        </div>
        {data.answer.importantPoints.length > 0 && (
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Important Points
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
              {data.answer.importantPoints.map((p, i) => (
                <li key={i}>
                  <CitationText text={p} sources={data.sources} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>

      <section className="glass-card rounded-3xl p-6">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
          Verified Sources
        </h2>
        <div className="space-y-2">
          {data.sources.map((s) => (
            <a
              key={s.id}
              id={`source-${s.id}`}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs sm:text-sm text-blue-700 dark:text-blue-400 hover:underline"
            >
              <span>
                [{s.id}] {s.title} ({s.domain})
              </span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 ml-2" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
