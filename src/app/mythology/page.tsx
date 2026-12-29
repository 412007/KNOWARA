"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  GitBranch,
  Info,
  Search,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type { MythologyProfile } from "@/lib/types";

const TRADITION_FILTERS = [
  "All Traditions",
  "Indian Mythology",
  "Greek & Roman Mythology",
  "Norse Mythology",
  "Egyptian Mythology",
  "Buddhist & Jain Traditions",
];

export default function MythologyExplorerPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("All Traditions");
  const [profiles, setProfiles] = useState<MythologyProfile[]>([]);
  const [selected, setSelected] = useState<MythologyProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfiles = async (searchQuery = "") => {
    setLoading(true);
    try {
      const url = searchQuery
        ? `/api/mythology?q=${encodeURIComponent(searchQuery)}`
        : "/api/mythology";
      const res = await apiFetch(url);
      const data = await res.json();
      const list: MythologyProfile[] = data.profiles ?? [];
      setProfiles(list);
      setSelected(list[0] ?? null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, []);

  const filteredProfiles =
    activeFilter === "All Traditions"
      ? profiles
      : profiles.filter((p) => p.category === activeFilter);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadProfiles(query.trim());
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Header */}
      <div className="glass-card rounded-3xl p-6 sm:p-8 mb-8 border-amber-200/70 dark:border-amber-900/40">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 mb-3">
          <Sparkles className="h-3.5 w-3.5" />
          Special Research Mode
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Knowora Mythology Explorer
        </h1>
        <p className="mt-2 max-w-3xl text-sm sm:text-base text-slate-600 dark:text-slate-300">
          Search gods, epic heroes, sacred texts, and ancient civilizations. Compare parallel versions across traditions, inspect character relationships, and review historical scholarship.
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/40 p-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong>Epistemic Standard:</strong> Knowora never presents mythology, faith-based traditions, or legendary events as scientifically verified history. Each narrative is attributed to its tradition and primary text alongside scholarly context.
          </span>
        </div>

        <form onSubmit={handleSearch} className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Rama, Krishna, Zeus, Odin, Isis, Buddha, Mahabharata..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>
          <button
            type="submit"
            className="rounded-2xl bg-amber-600 hover:bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition"
          >
            Search Traditions
          </button>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                loadProfiles("");
              }}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm text-slate-600 dark:text-slate-300"
            >
              Reset
            </button>
          )}
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {TRADITION_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setActiveFilter(f)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                activeFilter === f
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="glass-card rounded-3xl p-8 text-sm text-slate-500">
          Loading mythological traditions and live references...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left selector list */}
          <div className="lg:col-span-4 space-y-3">
            {filteredProfiles.map((p) => {
              const isSelected = selected?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelected(p)}
                  className={`w-full text-left rounded-2xl p-4 border transition ${
                    isSelected
                      ? "glass-card border-amber-500 ring-2 ring-amber-500/20"
                      : "glass-card border-transparent hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    {p.category}
                  </span>
                  <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                    {p.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {p.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right detailed explorer */}
          <div className="lg:col-span-8">
            {selected ? (
              <div className="glass-card rounded-3xl p-6 sm:p-8 space-y-6 animate-fade-up">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      {selected.tradition}
                    </span>
                    <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                      {selected.name}
                    </h2>
                  </div>
                  <Link
                    href={`/search?q=${encodeURIComponent(selected.name)}&cat=mythology`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 transition"
                  >
                    Full Multi-Source Research
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300">
                  {selected.summary}
                </p>

                {/* Ancient Texts */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4" />
                    Primary Texts & Literary Sources
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {selected.sacredTexts.map((txt) => (
                      <span
                        key={txt}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        {txt}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Comparative Versions */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                    Comparative Story Versions Across Traditions
                  </h3>
                  <div className="space-y-3">
                    {selected.versions.map((v, i) => (
                      <div
                        key={i}
                        className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            {v.tradition}
                          </h4>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {v.textSource}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">
                          {v.summary}
                        </p>
                        <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
                          <strong>Key Distinction:</strong> {v.keyDifference}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Character Relationships */}
                {selected.relationships.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center gap-1.5">
                      <GitBranch className="h-4 w-4" />
                      Character & Narrative Relationships
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selected.relationships.map((rel, i) => (
                        <Link
                          key={i}
                          href={`/search?q=${encodeURIComponent(rel.name)}&cat=mythology`}
                          className="flex items-center justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 text-xs sm:text-sm hover:border-amber-400 transition"
                        >
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {rel.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {rel.relation}
                            </p>
                          </div>
                          <ArrowUpRight className="h-4 w-4 text-slate-400" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {/* Historical & Cultural Context */}
                <div className="rounded-2xl bg-slate-100/90 dark:bg-slate-800/70 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Historical, Archaeological & Cultural Scholarship
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {selected.historicalScholarship}
                  </p>
                </div>

                {/* Live Sources if present */}
                {selected.liveSources.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Live Retrieved References
                    </h3>
                    <div className="space-y-2">
                      {selected.liveSources.map((src) => (
                        <a
                          key={src.id}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 ml-2" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-card rounded-3xl p-8 text-sm text-slate-500">
                Select a mythological figure or tradition on the left, or search above.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
