"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  History,
  Info,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnswerVoicePlayer } from "@/components/AnswerVoicePlayer";
import { CitationText } from "@/components/CitationText";
import { SearchBar } from "@/components/SearchBar";
import { apiFetch } from "@/lib/apiClient";
import type {
  AnswerMode,
  CategoryId,
  RagCitationChunk,
  ReadingLevel,
  SearchResponsePayload,
} from "@/lib/types";

interface RagChatTurn {
  role: "user" | "assistant";
  content: string;
  citations?: RagCitationChunk[];
  insufficientEvidence?: boolean;
}

function SearchResultsInner() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const q = searchParams.get("q") || "";
  const urlMode = (searchParams.get("mode") as AnswerMode) || "detailed";
  const urlLevel = (searchParams.get("level") as ReadingLevel) || "simple";
  const urlCat = (searchParams.get("cat") as CategoryId) || undefined;
  const followUpContext = searchParams.get("ctx") || undefined;
  const urlVoiceLang = searchParams.get("vlang") || "en-IN";
  const urlScope = (searchParams.get("scope") as "hybrid" | "documents" | "web") || "hybrid";
  const urlDocsParam = searchParams.get("docs") || "";
  const urlDocIds = urlDocsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const [data, setData] = useState<SearchResponsePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState("");
  const [chatTurns, setChatTurns] = useState<RagChatTurn[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);

  const runSearch = useCallback(
    async (opts?: { bypassCache?: boolean; mode?: AnswerMode; level?: ReadingLevel }) => {
      if (!q.trim()) return;
      setLoading(true);
      setError(null);
      setShareUrl(null);
      setSavedNotice(null);

      try {
        const res = await apiFetch("/api/v1/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            answerMode: opts?.mode ?? urlMode,
            complexity: opts?.level ?? urlLevel,
            category: urlCat,
            followUpContext,
            bypassCache: opts?.bypassCache ?? false,
            searchScope: urlScope,
            selectedDocumentIds: urlDocIds.length > 0 ? urlDocIds : undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Search failed");
          setData(null);
        } else {
          setData(json);
        }
      } catch {
        setError("Network error while reaching Knowora search service.");
      } finally {
        setLoading(false);
      }
    },
    [q, urlMode, urlLevel, urlCat, followUpContext]
  );

  useEffect(() => {
    setChatTurns([]);
    runSearch();
  }, [runSearch]);

  const handleModeOrLevelChange = (
    nextMode: AnswerMode,
    nextLevel: ReadingLevel
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("mode", nextMode);
    params.set("level", nextLevel);
    router.push(`/search?${params.toString()}`);
  };

  const handleCopy = async () => {
    if (!data) return;
    const text = [
      `Question: ${data.query}`,
      `Category: ${data.categoryName}`,
      "",
      `Direct Answer:\n${data.answer.directAnswer}`,
      "",
      `Detailed Explanation:\n${data.answer.detailedExplanation}`,
      "",
      `Important Points:\n${data.answer.importantPoints.map((p) => `- ${p}`).join("\n")}`,
      "",
      `Sources:\n${data.sources.map((s) => `[${s.id}] ${s.title} — ${s.url}`).join("\n")}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!data) return;
    setSavedNotice(null);
    const res = await apiFetch("/api/user/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: data.query,
        category: data.category,
        answerMode: data.answerMode,
        complexity: data.complexity,
        answerJson: data,
        sourcesCount: data.sourcesConsulted,
      }),
    });
    const json = await res.json();
    if (res.status === 401) {
      setSavedNotice("Sign in with Google on the Account page to save answers.");
    } else if (res.ok) {
      setSavedNotice("Saved to your library!");
    } else {
      setSavedNotice(json.error || "Could not save answer.");
    }
  };

  const handleShare = async () => {
    if (!data) return;
    const res = await apiFetch("/api/user/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        createShareLink: true,
        query: data.query,
        category: data.category,
        answerMode: data.answerMode,
        complexity: data.complexity,
        answerJson: data,
        sourcesCount: data.sourcesConsulted,
      }),
    });
    const json = await res.json();
    if (res.ok && json.shareSlug) {
      const link = `${window.location.origin}/share/${json.shareSlug}`;
      setShareUrl(link);
      await navigator.clipboard.writeText(link).catch(() => {});
    }
  };

  const handleBookmarkTopic = async () => {
    if (!data) return;
    const res = await apiFetch("/api/user/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic: data.normalizedQuery || data.query,
        category: data.category,
        description: data.answer.directAnswer.slice(0, 180),
      }),
    });
    if (res.status === 401) {
      setSavedNotice("Sign in with Google to bookmark topics.");
      return;
    }
    if (res.ok) {
      setBookmarked(true);
      setSavedNotice("Topic bookmarked!");
    }
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = followUp.trim();
    if (!trimmed || !data || chatLoading) return;

    setFollowUp("");
    setChatTurns((prev) => [...prev, { role: "user", content: trimmed }]);
    setChatLoading(true);
    try {
      const threadId = `search:${(data.normalizedQuery || data.query).slice(0, 48)}`;
      const res = await apiFetch("/api/v1/rag/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          threadId,
          searchScope: urlScope,
          selectedDocumentIds: urlDocIds.length > 0 ? urlDocIds : undefined,
          followUpContext: data.normalizedQuery || data.query,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setChatTurns((prev) => [
          ...prev,
          { role: "assistant", content: json.error || "Unable to answer follow-up." },
        ]);
      } else {
        setChatTurns((prev) => [
          ...prev,
          {
            role: "assistant",
            content: json.reply,
            citations: json.citations,
            insufficientEvidence: json.insufficientEvidence,
          },
        ]);
      }
    } catch {
      setChatTurns((prev) => [
        ...prev,
        { role: "assistant", content: "Network error reaching Knowora RAG chat." },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <SearchBar
          initialQuery={q}
          initialMode={urlMode}
          initialComplexity={urlLevel}
          initialCategory={urlCat ?? ""}
          initialScope={urlScope}
          initialDocumentIds={urlDocIds}
          compact
        />
      </div>

      {!q && (
        <div className="glass-card rounded-3xl p-8 text-center">
          <p className="text-base text-slate-600 dark:text-slate-300">
            Enter a question above to search multiple live authoritative sources.
          </p>
        </div>
      )}

      {loading && (
        <div className="glass-card rounded-3xl p-8 space-y-4 animate-pulse">
          <div className="flex items-center gap-3 text-sm font-medium text-blue-600 dark:text-blue-400">
            <RefreshCw className="h-4 w-4 animate-spin" />
            <span>
              Consulting multiple authoritative sources in parallel and comparing findings...
            </span>
          </div>
          <div className="h-6 w-2/3 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-24 w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="h-20 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-20 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-20 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
      )}

      {error && !loading && (
        <div className="rounded-3xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 text-rose-800 dark:text-rose-200">
          <p className="font-semibold">Unable to complete search</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      )}

      {data && !loading && (
        <div className="space-y-6 animate-fade-up">
          {/* Header & Controls */}
          <div className="glass-card rounded-3xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/topics#${data.category}`}
                  className="rounded-full bg-blue-600/10 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300"
                >
                  {data.categoryName}
                </Link>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {data.sourcesConsulted} sources consulted
                </span>
                {data.ragMetadata && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    Hybrid RAG • {data.ragMetadata.chunksSelected}/{data.ragMetadata.chunksEvaluated} chunks
                    {data.ragMetadata.uploadedDocsUsed > 0
                      ? ` • ${data.ragMetadata.uploadedDocsUsed} doc(s)`
                      : ""}
                  </span>
                )}
                {data.cached && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
                    <History className="h-3 w-3" />
                    Cached
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(["short", "detailed", "expert"] as AnswerMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeOrLevelChange(m, data.complexity)}
                    className={`rounded-full px-3 py-1 font-medium capitalize transition ${
                      data.answerMode === m
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {m}
                  </button>
                ))}
                <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>
                {(["simple", "advanced"] as ReadingLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleModeOrLevelChange(data.answerMode, lvl)}
                    className={`rounded-full px-3 py-1 font-medium capitalize transition ${
                      data.complexity === lvl
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {lvl === "simple" ? "Simple English" : "Advanced"}
                  </button>
                ))}
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {data.query}
            </h1>
            {data.followUpContext && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Follow-up context: <span className="font-medium">{data.followUpContext}</span>
              </p>
            )}

            {/* Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy Answer"}
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share Answer
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Save Answer
              </button>
              <button
                type="button"
                onClick={handleBookmarkTopic}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {bookmarked ? (
                  <BookmarkCheck className="h-3.5 w-3.5 text-blue-600" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Bookmark Topic
              </button>
              <button
                type="button"
                onClick={() => runSearch({ bypassCache: true })}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Search Again
              </button>
            </div>

            <AnswerVoicePlayer
              query={data.query}
              answer={data.answer}
              initialLanguage={urlVoiceLang}
            />

            {savedNotice && (
              <p className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                {savedNotice}
              </p>
            )}
            {shareUrl && (
              <div className="mt-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                Share link copied to clipboard:{" "}
                <Link href={shareUrl.replace(window.location.origin, "")} className="underline font-medium">
                  {shareUrl}
                </Link>
              </div>
            )}
          </div>

          {/* Epistemic / Health / Recency Notice */}
          {data.answer.epistemicNotice && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{data.answer.epistemicNotice}</span>
            </div>
          )}

          {/* Conflicts / Comparison Alert */}
          {data.conflicts.length > 0 && (
            <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                <AlertTriangle className="h-4 w-4" />
                Source Comparison & Nuances Detected
              </div>
              {data.conflicts.map((c, i) => (
                <div key={i} className="text-xs sm:text-sm text-indigo-950 dark:text-indigo-100">
                  <span className="font-semibold">{c.topic}:</span> {c.description}{" "}
                  <span className="text-xs text-indigo-600 dark:text-indigo-300">
                    (Sources: {c.sourcesInvolved.map((n) => `[${n}]`).join(", ")})
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Main 9-Section Structured Answer */}
          <article className="glass-card rounded-3xl p-6 sm:p-8 space-y-7">
            <section>
              <h2 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-2">
                1. Direct Answer
              </h2>
              <p className="text-base sm:text-lg leading-relaxed text-slate-900 dark:text-slate-100 font-medium">
                <CitationText text={data.answer.directAnswer} sources={data.sources} />
              </p>
            </section>

            <section>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                2. Detailed Explanation
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300">
                <CitationText
                  text={data.answer.detailedExplanation}
                  sources={data.sources}
                />
              </p>
            </section>

            {data.answer.importantPoints.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                  3. Important Points
                </h2>
                <ul className="space-y-2 list-disc pl-5 text-sm sm:text-base text-slate-700 dark:text-slate-300">
                  {data.answer.importantPoints.map((pt, i) => (
                    <li key={i} className="leading-relaxed">
                      <CitationText text={pt} sources={data.sources} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.answer.examples.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                  4. Examples & Key References
                </h2>
                <div className="space-y-2">
                  {data.answer.examples.map((ex, i) => (
                    <div
                      key={i}
                      className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3.5 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <CitationText text={ex} sources={data.sources} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.answer.historicalBackground && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  5. Historical Background
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300">
                  <CitationText
                    text={data.answer.historicalBackground}
                    sources={data.sources}
                  />
                </p>
              </section>
            )}

            {data.answer.advantagesDisadvantages && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                  6. Advantages & Considerations
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
                    <h3 className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300 mb-2">
                      Advantages / Strengths
                    </h3>
                    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {data.answer.advantagesDisadvantages.advantages.map((a, i) => (
                        <li key={i}>
                          <CitationText text={a} sources={data.sources} />
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl border border-orange-200/70 dark:border-orange-900/40 bg-orange-50/50 dark:bg-orange-950/20 p-4">
                    <h3 className="text-xs font-bold uppercase text-orange-700 dark:text-orange-300 mb-2">
                      Disadvantages / Challenges
                    </h3>
                    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {data.answer.advantagesDisadvantages.disadvantages.map((d, i) => (
                        <li key={i}>
                          <CitationText text={d} sources={data.sources} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {data.answer.interestingFacts.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                  7. Interesting Facts & Cross-Source Notes
                </h2>
                <ul className="space-y-2 list-disc pl-5 text-sm sm:text-base text-slate-700 dark:text-slate-300">
                  {data.answer.interestingFacts.map((fact, i) => (
                    <li key={i}>
                      <CitationText text={fact} sources={data.sources} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.answer.conclusion && (
              <section className="border-t border-slate-200/70 dark:border-slate-800 pt-5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  8. Conclusion
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-slate-800 dark:text-slate-200">
                  <CitationText text={data.answer.conclusion} sources={data.sources} />
                </p>
              </section>
            )}

            {data.answer.uncertaintyNote && (
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold">Evidence Note:</span>{" "}
                {data.answer.uncertaintyNote}
              </div>
            )}
          </article>

          {/* 9. Sources & References */}
          <section className="glass-card rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                9. Sources & References ({data.sourcesConsulted})
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={`https://www.britannica.com/search?query=${encodeURIComponent(
                    data.normalizedQuery || data.query
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition"
                >
                  <span>Read on Britannica</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Engine: {data.synthesisEngine}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {data.sources.map((src) => (
                <div
                  key={src.id}
                  id={`source-${src.id}`}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 p-4 transition target:ring-2 target:ring-blue-500"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                        {src.id}
                      </span>
                      <span className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {src.domain} • {src.provider}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Trust {src.credibilityScore}%
                    </span>
                  </div>

                  {src.url.startsWith("/") ? (
                    <Link
                      href={src.url}
                      className="mt-2 inline-flex items-start gap-1 text-sm font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    </Link>
                  ) : (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-start gap-1 text-sm font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    </a>
                  )}

                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-3">
                    {src.snippet}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span className="capitalize">Type: {src.sourceType}</span>
                    {src.pageNumber && (
                      <span className="rounded bg-blue-500/10 px-1.5 py-0.5 font-semibold text-blue-600 dark:text-blue-300">
                        Page {src.pageNumber}
                      </span>
                    )}
                    {src.sectionTitle && <span>• Section: {src.sectionTitle}</span>}
                    {src.publishedAt && <span>• Published: {src.publishedAt}</span>}
                    <span>• Retrieved: {src.retrievedAt.slice(0, 10)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Provider transparency & limitations */}
            <div className="mt-6 border-t border-slate-200/70 dark:border-slate-800 pt-4 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {data.providerStatuses.map((st) => (
                  <span
                    key={st.provider}
                    title={st.note || `${st.count} results in ${st.latencyMs}ms`}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      st.status === "ok"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : st.status === "skipped"
                        ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {st.provider}:{" "}
                    {st.status === "ok"
                      ? `${st.count} hits (${st.latencyMs}ms)`
                      : st.status}
                  </span>
                ))}
              </div>
              {data.limitations.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {data.limitations[0]}
                </p>
              )}
            </div>
          </section>

          {/* Follow-up & Related Questions */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleFollowUpSubmit}
              className="glass-card rounded-3xl p-6 flex flex-col justify-between space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">
                  Knowora RAG Research Assistant
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ask multi-turn follow-up questions grounded in retrieved chunks and uploaded documents for “{data.normalizedQuery || data.query}”.
                </p>
              </div>

              {chatTurns.length > 0 && (
                <div className="max-h-72 overflow-y-auto space-y-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 text-xs sm:text-sm">
                  {chatTurns.map((turn, idx) => (
                    <div
                      key={idx}
                      className={
                        turn.role === "user"
                          ? "ml-6 rounded-2xl bg-blue-600 px-3.5 py-2 text-white"
                          : "mr-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-slate-800 dark:text-slate-200 whitespace-pre-line"
                      }
                    >
                      <p>{turn.content}</p>
                      {turn.citations && turn.citations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-200/70 dark:border-slate-800 pt-2">
                          {turn.citations.map((c) => (
                            <span
                              key={`${idx}-${c.chunkId}`}
                              className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
                            >
                              [{c.citationId}] {c.title}
                              {c.pageNumber ? ` (p.${c.pageNumber})` : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {chatLoading && (
                    <p className="text-xs text-blue-600 dark:text-blue-400">
                      Retrieving and reranking relevant evidence...
                    </p>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={followUp}
                  onChange={(e) => setFollowUp(e.target.value)}
                  placeholder="Ask a follow-up question..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                <button
                  type="submit"
                  disabled={chatLoading}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition"
                >
                  <Send className="h-4 w-4" />
                  Ask
                </button>
              </div>
            </form>

            <div className="glass-card rounded-3xl p-6">
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
                Related Questions
              </h2>
              <div className="space-y-2">
                {data.relatedQuestions.map((rq) => (
                  <Link
                    key={rq}
                    href={`/search?q=${encodeURIComponent(rq)}&mode=${data.answerMode}&level=${data.complexity}`}
                    className="block rounded-2xl border border-slate-200/70 dark:border-slate-800 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition"
                  >
                    {rq}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-slate-500">
          Loading Knowora research view...
        </div>
      }
    >
      <SearchResultsInner />
    </Suspense>
  );
}
