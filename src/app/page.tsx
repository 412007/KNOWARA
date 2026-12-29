"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clock,
  Flame,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { CategoryIcon } from "@/components/CategoryIcon";
import { SearchBar } from "@/components/SearchBar";
import { apiFetch } from "@/lib/apiClient";
import {
  KNOWLEDGE_CATEGORIES,
  POPULAR_SEARCHES,
  TRENDING_QUESTIONS,
} from "@/lib/categories";

interface RecentTopic {
  query: string;
  category: string;
  sourcesCount: number;
  createdAt: string;
}

export default function HomePage() {
  const [recentTopics, setRecentTopics] = useState<RecentTopic[]>([]);

  useEffect(() => {
    apiFetch("/api/v1/search")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.recent)) {
          setRecentTopics(data.recent);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="relative overflow-hidden">
      {/* Subtle ambient background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 -z-10 flex justify-center overflow-hidden blur-3xl"
      >
        <div className="h-96 w-[700px] rounded-full bg-gradient-to-tr from-blue-400/20 via-indigo-400/15 to-emerald-300/15 dark:from-blue-600/20 dark:via-indigo-600/15 dark:to-teal-500/10" />
      </div>

      {/* Hero Section */}
      <section className="mx-auto max-w-4xl px-4 pt-14 pb-12 sm:px-6 sm:pt-20 sm:pb-16 text-center animate-fade-up">
        <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 shadow-xs mb-6">
          <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>Multi-Source Verified Research • Zero Fabricated Citations</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          KNOWORA
        </h1>
        <p className="mt-3 text-lg sm:text-2xl font-medium text-slate-700 dark:text-slate-200">
          One Question. Multiple Sources. Better Answers.
        </p>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Explore Everything. Understand Anything.
        </p>

        <div className="mt-8 sm:mt-10">
          <SearchBar showExploreButton />
        </div>

        {/* Popular Searches */}
        <div className="mt-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center justify-center gap-1.5">
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            Popular Searches
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {POPULAR_SEARCHES.map((q) => (
              <Link
                key={q}
                href={`/search?q=${encodeURIComponent(q)}`}
                className="rounded-full border border-slate-200/90 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 px-3.5 py-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition shadow-2xs"
              >
                {q}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Special Mythology Explorer Banner */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 mb-12">
        <div className="glass-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border-amber-200/70 dark:border-amber-900/40 bg-gradient-to-r from-amber-50/70 via-white/80 to-orange-50/60 dark:from-amber-950/20 dark:via-slate-900/80 dark:to-slate-900/80">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Special Research Mode
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Dedicated Mythology & Ancient Civilizations Explorer
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Compare different textual versions of the Ramayana, Mahabharata, Greek, Roman, Egyptian, Norse, and Buddhist traditions—with character relationships and clear separation between sacred narratives and historical scholarship.
            </p>
          </div>
          <Link
            href="/mythology"
            className="shrink-0 inline-flex items-center gap-2 rounded-full bg-amber-600 hover:bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition"
          >
            Open Mythology Explorer
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Explore Categories (All 12) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 mb-14">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Explore Categories
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              12 universal domains of human knowledge—from ancient epics to quantum science.
            </p>
          </div>
          <Link
            href="/topics"
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            View all details →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {KNOWLEDGE_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              href={`/topics#${cat.id}`}
              className="glass-card group rounded-2xl p-5 transition-all hover:-translate-y-0.5 hover:border-blue-400/50"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                  <CategoryIcon name={cat.iconName} className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Category {cat.code}
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {cat.name}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                {cat.description}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {cat.subtopics.slice(0, 3).map((sub) => (
                  <span
                    key={sub}
                    className="rounded-md bg-slate-100/80 dark:bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
                  >
                    {sub}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Trending Questions & Recently Explored Topics */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-3xl p-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            Trending Questions
          </h2>
          <div className="space-y-2.5">
            {TRENDING_QUESTIONS.map((q) => (
              <Link
                key={q}
                href={`/search?q=${encodeURIComponent(q)}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 px-4 py-3 text-sm font-medium text-slate-800 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition"
              >
                <span>{q}</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
              </Link>
            ))}
          </div>
        </div>

        <div className="glass-card rounded-3xl p-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Clock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Recently Explored Topics
          </h2>
          {recentTopics.length > 0 ? (
            <div className="space-y-2.5">
              {recentTopics.map((item, idx) => (
                <Link
                  key={`${item.query}-${idx}`}
                  href={`/search?q=${encodeURIComponent(item.query)}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 px-4 py-3 text-sm hover:border-blue-400 transition"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {item.query}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.sourcesCount} verified sources consulted
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              <p>No live searches recorded yet in this workspace.</p>
              <p className="mt-1">
                Try asking any question above—Knowora will search live sources and track your recent discoveries here.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
