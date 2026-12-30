"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bookmark,
  FileText,
  History,
  LogOut,
  Network,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { apiFetch, apiUrl } from "@/lib/apiClient";
import type { AnswerMode, ReadingLevel } from "@/lib/types";

interface UserProfile {
  id: string;
  email?: string | null;
  emailVerified?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;
  authProvider?: string;
  isVerified?: boolean;
  name: string;
  avatarUrl?: string | null;
  preferences?: {
    defaultMode: AnswerMode;
    readingLevel: ReadingLevel;
    theme: string;
  } | null;
}

interface HistoryItem {
  id: string;
  query: string;
  category: string;
  answerMode: string;
  sourcesCount: number;
  createdAt: string;
}

interface SavedItem {
  id: string;
  query: string;
  category: string;
  answerMode: string;
  sourcesCount: number;
  shareSlug?: string | null;
  createdAt: string;
}

interface BookmarkItem {
  id: string;
  topic: string;
  category: string;
  description?: string | null;
}

interface RagDocItem {
  id: string;
  title: string;
  filename?: string | null;
  sourceType: string;
  scope: string;
  pageCount: number;
  chunkCount: number;
  fileSizeBytes: number;
  createdAt: string;
}

interface GraphNodeItem {
  id: string;
  slug: string;
  label: string;
  subtitle: string;
  updatedAt: string;
}

function ProfileInner() {
  const searchParams = useSearchParams();
  const oauthStatus = searchParams.get("oauth");
  const { theme, setTheme } = useTheme();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [ragDocs, setRagDocs] = useState<RagDocItem[]>([]);
  const [graphNodes, setGraphNodes] = useState<GraphNodeItem[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [docUploading, setDocUploading] = useState(false);
  const [docMessage, setDocMessage] = useState<string | null>(null);
  const [defaultMode, setDefaultMode] = useState<AnswerMode>("detailed");
  const [readingLevel, setReadingLevel] = useState<ReadingLevel>("simple");
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await apiFetch("/api/auth/me");
      const meJson = await meRes.json();
      setOauthConfigured(Boolean(meJson.googleOAuthConfigured));
      setUser(meJson.user ?? null);

      if (meJson.user) {
        if (meJson.user.preferences) {
          setDefaultMode(meJson.user.preferences.defaultMode || "detailed");
          setReadingLevel(meJson.user.preferences.readingLevel || "simple");
        }
        const libRes = await apiFetch("/api/library");
        const libJson = await libRes.json();
        if (!libRes.ok) {
          setLibraryError(libJson.error || "Unable to load your library right now.");
        } else {
          setLibraryError(null);
          setHistory(libJson.history ?? []);
          setSaved(libJson.saved ?? []);
          setBookmarks(libJson.bookmarks ?? []);
          setRagDocs(libJson.documents ?? []);
          setGraphNodes(libJson.graphNodes ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setHistory([]);
    setSaved([]);
    setBookmarks([]);
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefSavedMsg(null);
    const res = await apiFetch("/api/user/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        defaultMode,
        readingLevel,
        theme,
      }),
    });
    if (res.ok) {
      setPrefSavedMsg("Preferences saved to your account.");
    }
  };

  const deleteHistoryItem = async (id: string) => {
    await apiFetch(`/api/user/history?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setHistory((prev) => prev.filter((x) => x.id !== id));
  };

  const deleteSavedItem = async (id: string) => {
    await apiFetch(`/api/user/saved?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setSaved((prev) => prev.filter((x) => x.id !== id));
  };

  const deleteBookmark = async (id: string) => {
    await apiFetch(`/api/user/bookmarks?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setBookmarks((prev) => prev.filter((x) => x.id !== id));
  };

  const handleProfileDocUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocUploading(true);
    setDocMessage(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/api/documents/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setDocMessage(json.error || "Upload failed.");
      } else {
        setDocMessage(
          `Indexed "${json.document.title}" (${json.document.chunkCount} chunks, ${json.document.pageCount} pages).`
        );
        await loadAccount();
      }
    } catch {
      setDocMessage("Network error during upload.");
    } finally {
      setDocUploading(false);
    }
  };

  const deleteRagDoc = async (id: string) => {
    const res = await apiFetch(`/api/v1/documents/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setRagDocs((prev) => prev.filter((d) => d.id !== id));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-slate-500">
        Loading account...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6">
      {oauthStatus && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            {oauthStatus === "not_configured" ? (
              <p>
                <strong>Google OAuth is not configured yet.</strong> Add{" "}
                <code>GOOGLE_CLIENT_ID</code> and{" "}
                <code>GOOGLE_CLIENT_SECRET</code> to your backend environment
                variables (redirect URI:{" "}
                <code>{apiUrl("/api/auth/google/callback")}</code>) and restart
                the backend service.
              </p>
            ) : (
              <p>Google Sign-In could not complete ({oauthStatus}). Please try again.</p>
            )}
          </div>
        </div>
      )}

      {!user ? (
        <div className="glass-card rounded-3xl p-8 sm:p-10 text-center max-w-2xl mx-auto">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 mb-4">
            <User className="h-7 w-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Sign in to Knowora
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Save verified research answers, sync your search history, bookmark topics, and customize your default reading style across Email, Phone OTP, Apple, or Google.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition"
            >
              Log in (Email / Phone / Google / Apple)
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Create Account
            </Link>
            {oauthConfigured && (
              <a
                href={apiUrl("/api/auth/google")}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Continue with Google
              </a>
            )}
          </div>

          {!oauthConfigured && (
            <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 text-left text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Developer Setup Note:
              </p>
              <p>
                Set <code>GOOGLE_CLIENT_ID</code> and{" "}
                <code>GOOGLE_CLIENT_SECRET</code> in <code>.env</code> to enable
                live Google OAuth 2.0 sign-in. You can still search all public
                knowledge sources and share answers without signing in.
              </p>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Signed-in Profile Header */}
          <div className="glass-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-14 w-14 rounded-2xl object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white text-xl font-bold">
                  {user.name[0]?.toUpperCase()}
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  {user.name}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {user.email || user.phone || "Signed-in account"}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-blue-700 dark:text-blue-300 capitalize">
                    Provider: {user.authProvider || "email"}
                  </span>
                  {user.emailVerified && (
                    <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                      Email Verified
                    </span>
                  )}
                  {user.phoneVerified && (
                    <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                      Phone Verified
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>

          {/* Personalized Preferences */}
          <form onSubmit={handleSavePrefs} className="glass-card rounded-3xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="h-4 w-4 text-blue-600" />
              Personalized Research Preferences
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Default Answer Mode
                </label>
                <select
                  value={defaultMode}
                  onChange={(e) => setDefaultMode(e.target.value as AnswerMode)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="short">Short Answer</option>
                  <option value="detailed">Detailed Answer</option>
                  <option value="expert">Expert Research</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Reading Style
                </label>
                <select
                  value={readingLevel}
                  onChange={(e) =>
                    setReadingLevel(e.target.value as ReadingLevel)
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="simple">Simple English</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Appearance Theme
                </label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as "light" | "dark")}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="rounded-full bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition"
              >
                Save Preferences
              </button>
              {prefSavedMsg && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400">
                  {prefSavedMsg}
                </span>
              )}
            </div>
          </form>

          {/* Saved Answers & Bookmarks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="glass-card rounded-3xl p-6">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
                <Bookmark className="h-4 w-4 text-blue-600" />
                Saved Answers ({saved.length})
              </h2>
              {saved.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No saved answers yet. Click &quot;Save Answer&quot; on any search result.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {saved.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5"
                    >
                      <Link
                        href={`/search?q=${encodeURIComponent(item.query)}&mode=${item.answerMode}`}
                        className="min-w-0 flex-1"
                      >
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.query}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.sourcesCount} sources • {item.answerMode}
                        </p>
                      </Link>
                      <button
                        type="button"
                        onClick={() => deleteSavedItem(item.id)}
                        aria-label="Delete saved answer"
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-card rounded-3xl p-6">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Bookmarked Topics ({bookmarks.length})
              </h2>
              {bookmarks.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No bookmarked topics yet. Click &quot;Bookmark Topic&quot; on any search result.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {bookmarks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5"
                    >
                      <Link
                        href={`/search?q=${encodeURIComponent(b.topic)}&cat=${b.category}`}
                        className="min-w-0 flex-1"
                      >
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {b.topic}
                        </p>
                        {b.description && (
                          <p className="text-[11px] text-slate-500 truncate">
                            {b.description}
                          </p>
                        )}
                      </Link>
                      <button
                        type="button"
                        onClick={() => deleteBookmark(b.id)}
                        aria-label="Delete bookmark"
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* RAG Uploaded Documents Library */}
          <section className="glass-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  RAG Document Library ({ragDocs.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload private PDF, DOCX, or TXT files for hybrid vector &amp; citation-backed answers.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 transition">
                <Upload className="h-3.5 w-3.5" />
                {docUploading ? "Indexing..." : "Upload Document"}
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv"
                  disabled={docUploading}
                  onChange={handleProfileDocUpload}
                  className="hidden"
                />
              </label>
            </div>

            {libraryError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {libraryError}
              </p>
            )}
            {docMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {docMessage}
              </p>
            )}

            {ragDocs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No private documents indexed yet. Upload a PDF, DOCX, or TXT file to query it alongside Knowora.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ragDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-3"
                  >
                    <Link
                      href={`/search?q=${encodeURIComponent(doc.title)}&scope=documents&docs=${encodeURIComponent(doc.id)}`}
                      className="min-w-0 flex-1"
                    >
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {doc.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {doc.sourceType.toUpperCase()} • {doc.pageCount} pages • {doc.chunkCount} chunks
                      </p>
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteRagDoc(doc.id)}
                      aria-label="Delete uploaded document"
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Knowledge Graph Nodes */}
          {graphNodes.length > 0 && (
            <section className="glass-card rounded-3xl p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Network className="h-4 w-4 text-blue-600" />
                Explored Knowledge Graph Concepts ({graphNodes.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {graphNodes.map((gn) => (
                  <Link
                    key={gn.id}
                    href={`/knowledge-graph?q=${encodeURIComponent(gn.label)}`}
                    className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition"
                  >
                    {gn.label}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Search History */}
          <section className="glass-card rounded-3xl p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
              <History className="h-4 w-4 text-indigo-500" />
              Search History ({history.length})
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">
                Your search history will appear here once you search while signed in.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/70 dark:border-slate-800 px-4 py-2.5"
                  >
                    <Link
                      href={`/search?q=${encodeURIComponent(h.query)}&mode=${h.answerMode}`}
                      className="min-w-0 flex-1"
                    >
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                        {h.query}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {h.category} • {h.sourcesCount} sources •{" "}
                        {new Date(h.createdAt).toLocaleDateString()}
                      </p>
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteHistoryItem(h.id)}
                      aria-label="Remove history entry"
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-slate-500">
          Loading profile...
        </div>
      }
    >
      <ProfileInner />
    </Suspense>
  );
}
