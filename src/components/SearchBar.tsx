"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  FileText,
  Mic,
  Network,
  Paperclip,
  Search,
  SlidersHorizontal,
  Square,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { KNOWLEDGE_CATEGORIES } from "@/lib/categories";
import type { AnswerMode, CategoryId, ReadingLevel } from "@/lib/types";
import { VOICE_LANGUAGES } from "@/lib/voiceLanguages";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface AccessibleRagDoc {
  id: string;
  title: string;
  filename?: string | null;
  sourceType: string;
  scope: string;
  pageCount: number;
  chunkCount: number;
}

interface SearchBarProps {
  initialQuery?: string;
  initialMode?: AnswerMode;
  initialComplexity?: ReadingLevel;
  initialCategory?: CategoryId | "";
  initialScope?: "hybrid" | "documents" | "web";
  initialDocumentIds?: string[];
  compact?: boolean;
  showExploreButton?: boolean;
  onSearchSubmit?: (params: {
    query: string;
    mode: AnswerMode;
    complexity: ReadingLevel;
    category?: CategoryId;
    searchScope?: "hybrid" | "documents" | "web";
    selectedDocumentIds?: string[];
  }) => void;
}

export function SearchBar({
  initialQuery = "",
  initialMode = "detailed",
  initialComplexity = "simple",
  initialCategory = "",
  initialScope = "hybrid",
  initialDocumentIds = [],
  compact = false,
  showExploreButton = false,
  onSearchSubmit,
}: SearchBarProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<AnswerMode>(initialMode);
  const [complexity, setComplexity] = useState<ReadingLevel>(initialComplexity);
  const [category, setCategory] = useState<CategoryId | "">(initialCategory);
  const [showOptions, setShowOptions] = useState(false);

  // RAG document scope & upload drawer state
  const [showDocsDrawer, setShowDocsDrawer] = useState(false);
  const [searchScope, setSearchScope] = useState<"hybrid" | "documents" | "web">(
    initialScope
  );
  const [accessibleDocs, setAccessibleDocs] = useState<AccessibleRagDoc[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(initialDocumentIds);
  const [docsAuthenticated, setDocsAuthenticated] = useState<boolean>(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  const [docUrlInput, setDocUrlInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice search state
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const [voiceState, setVoiceState] = useState<
    "idle" | "requesting" | "listening" | "transcribing"
  >("idle");
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [autoSearchAfterVoice, setAutoSearchAfterVoice] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognizedTextRef = useRef("");

  const stopAllMediaTracks = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopAllMediaTracks();
    };
  }, []);

  const loadDocsList = async () => {
    try {
      const res = await apiFetch("/api/v1/documents");
      if (!res.ok) return;
      const json = await res.json();
      setAccessibleDocs(Array.isArray(json.documents) ? json.documents : []);
      setDocsAuthenticated(Boolean(json.authenticated));
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    if (showDocsDrawer) {
      loadDocsList();
    }
  }, [showDocsDrawer]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setDocNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/api/v1/documents", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setDocNotice(json.error || "Upload failed.");
      } else if (json.document?.id) {
        setDocNotice(
          `Indexed "${json.document.title}" (${json.document.chunkCount} chunks, ${json.document.pageCount} pages).`
        );
        setSelectedDocIds((prev) =>
          prev.includes(json.document.id) ? prev : [...prev, json.document.id]
        );
        await loadDocsList();
      }
    } catch {
      setDocNotice("Network error while uploading document.");
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleUrlIndex = async () => {
    const clean = docUrlInput.trim();
    if (!clean) return;
    setUploadingDoc(true);
    setDocNotice(null);
    try {
      const res = await apiFetch("/api/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDocNotice(json.error || "Could not index URL.");
      } else if (json.document?.id) {
        setDocNotice(
          `Indexed "${json.document.title}" (${json.document.chunkCount} chunks).`
        );
        setDocUrlInput("");
        setSelectedDocIds((prev) =>
          prev.includes(json.document.id) ? prev : [...prev, json.document.id]
        );
        await loadDocsList();
      }
    } catch {
      setDocNotice("Network error while indexing URL.");
    } finally {
      setUploadingDoc(false);
    }
  };

  const navigateOrSubmit = (textToSearch: string) => {
    const trimmed = textToSearch.trim();
    if (!trimmed) return;

    if (onSearchSubmit) {
      onSearchSubmit({
        query: trimmed,
        mode,
        complexity,
        category: category || undefined,
        searchScope,
        selectedDocumentIds:
          selectedDocIds.length > 0 ? selectedDocIds : undefined,
      });
      return;
    }

    const params = new URLSearchParams({
      q: trimmed,
      mode,
      level: complexity,
      vlang: voiceLang,
    });
    if (category) params.set("cat", category);
    if (searchScope !== "hybrid") params.set("scope", searchScope);
    if (selectedDocIds.length > 0) params.set("docs", selectedDocIds.join(","));
    router.push(`/search?${params.toString()}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateOrSubmit(query);
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    stopAllMediaTracks();
  };

  const startServerFallbackRecording = async (stream: MediaStream) => {
    if (typeof MediaRecorder === "undefined") {
      stopAllMediaTracks();
      setVoiceState("idle");
      setVoiceError(
        "Voice recognition is not supported in this browser. Please type your question."
      );
      return;
    }

    audioChunksRef.current = [];
    const recorder = new MediaRecorder(stream);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
    };

    recorder.onstop = async () => {
      stopAllMediaTracks();
      const blob = new Blob(audioChunksRef.current, {
        type: recorder.mimeType || "audio/webm",
      });
      audioChunksRef.current = [];
      if (blob.size < 400) {
        setVoiceState("idle");
        setVoiceError("No speech recorded. Please try again.");
        return;
      }

      setVoiceState("transcribing");
      setVoiceStatus("Transcribing speech on server...");
      try {
        const fd = new FormData();
        fd.append("audio", blob, "voice-query.webm");
        fd.append("language", voiceLang);
        const res = await apiFetch("/api/v1/voice/transcribe", {
          method: "POST",
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) {
          setVoiceError(json.error || "Unable to transcribe audio.");
          setVoiceStatus(null);
          return;
        }
        const transcript = String(json.transcript || "").trim();
        if (!transcript) {
          setVoiceError("No intelligible speech detected. Please try again.");
          setVoiceStatus(null);
          return;
        }
        setQuery(transcript);
        setVoiceStatus("Recognized speech ready — edit if needed or press Search.");
        if (autoSearchAfterVoice) {
          navigateOrSubmit(transcript);
        }
      } catch {
        setVoiceError("Network error while transcribing voice input.");
        setVoiceStatus(null);
      } finally {
        setVoiceState("idle");
      }
    };

    recorder.start();
    setVoiceState("listening");
    const langMeta = VOICE_LANGUAGES.find((l) => l.code === voiceLang);
    setVoiceStatus(
      `Listening (${langMeta?.label || voiceLang}) via audio capture... Click Stop when finished.`
    );
  };

  const handleStartVoice = async () => {
    if (voiceState === "listening" || voiceState === "requesting") {
      stopRecording();
      return;
    }

    setVoiceError(null);
    setVoiceStatus(null);
    recognizedTextRef.current = "";

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    // Explicitly request microphone permission on user click only
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        "Microphone access is unavailable in this browser or requires HTTPS."
      );
      return;
    }

    setVoiceState("requesting");
    setVoiceStatus("Requesting microphone permission...");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
    } catch (err) {
      setVoiceState("idle");
      setVoiceStatus(null);
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceError(
          "Microphone permission was denied. Allow microphone access in your browser site settings and try again."
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setVoiceError("No microphone was detected on this device.");
      } else {
        setVoiceError("Could not access the microphone. Check browser permissions.");
      }
      return;
    }

    // If browser has native SpeechRecognition, release the raw mic stream cleanly before SpeechRecognition opens it, or fallback to MediaRecorder
    if (!SpeechRec) {
      await startServerFallbackRecording(stream);
      return;
    }

    // Stop our permission-check stream immediately so SpeechRecognition owns the mic cleanly
    stopAllMediaTracks();

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      recognition.lang = voiceLang;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setVoiceState("listening");
        const langMeta = VOICE_LANGUAGES.find((l) => l.code === voiceLang);
        setVoiceStatus(`Listening in ${langMeta?.label || voiceLang}... Speak clearly.`);
      };

      recognition.onresult = (event) => {
        let interim = "";
        let finalText = "";
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) finalText += text + " ";
          else interim += text;
        }
        const combined = `${finalText}${interim}`.trim();
        if (combined) {
          recognizedTextRef.current = combined;
          setQuery(combined);
        }
      };

      recognition.onerror = (event) => {
        stopAllMediaTracks();
        setVoiceState("idle");
        setVoiceStatus(null);
        switch (event.error) {
          case "not-allowed":
          case "service-not-allowed":
            setVoiceError(
              "Microphone permission denied. Please enable microphone access in browser settings."
            );
            break;
          case "no-speech":
            setVoiceError(
              "No speech detected. Check background noise or speak closer to the microphone."
            );
            break;
          case "audio-capture":
            setVoiceError("No microphone found or audio capture failed.");
            break;
          case "network":
            setVoiceError(
              "Browser speech recognition network error. You can type or edit your query manually."
            );
            break;
          case "aborted":
            break;
          default:
            setVoiceError(`Voice recognition error (${event.error}).`);
        }
      };

      recognition.onend = () => {
        stopAllMediaTracks();
        setVoiceState("idle");
        const captured = recognizedTextRef.current.trim();
        if (captured) {
          setVoiceStatus(
            "Recognized speech ready — edit the text above if needed or click Search."
          );
          if (autoSearchAfterVoice) {
            navigateOrSubmit(captured);
          }
        } else if (!voiceError) {
          setVoiceStatus(null);
        }
      };

      recognition.start();
    } catch {
      stopAllMediaTracks();
      setVoiceState("idle");
      setVoiceError("Failed to start browser speech recognition.");
    }
  };

  const isListening =
    voiceState === "listening" || voiceState === "requesting";

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div
        className={`glass-card rounded-3xl transition-all focus-within:ring-2 focus-within:ring-blue-500/40 ${
          compact ? "p-2 sm:p-2.5" : "p-2.5 sm:p-3.5"
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400">
            <Search className="h-5 w-5" />
          </div>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What would you like to know today?"
            aria-label="Ask any question across all categories of knowledge"
            className={`w-full min-w-0 bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none ${
              compact ? "text-sm sm:text-base" : "text-base sm:text-lg"
            }`}
          />

          {/* Voice Language Quick Selector */}
          <select
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value)}
            aria-label="Voice search language"
            title="Voice Recognition Language"
            className="hidden sm:block h-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.shortLabel} — {l.label}
              </option>
            ))}
          </select>

          {/* Microphone / Stop Button */}
          <button
            type="button"
            onClick={handleStartVoice}
            aria-label={isListening ? "Stop voice recording" : "Start voice search"}
            title={isListening ? "Stop recording" : "Search by voice"}
            className={`relative flex h-10 shrink-0 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition ${
              isListening
                ? "bg-rose-600 text-white shadow-sm hover:bg-rose-700"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-slate-700"
            }`}
          >
            {isListening ? (
              <>
                <span className="absolute -inset-0.5 rounded-2xl bg-rose-500/30 animate-ping pointer-events-none" />
                <Square className="h-3.5 w-3.5 fill-current relative" />
                <span className="hidden sm:inline relative">Stop</span>
              </>
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowDocsDrawer((v) => !v)}
            title="Attach PDF, DOCX, TXT or choose RAG scope"
            aria-label="Documents and RAG Sources"
            className={`flex h-10 shrink-0 items-center gap-1 rounded-2xl px-2.5 text-xs font-medium transition ${
              showDocsDrawer || selectedDocIds.length > 0
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Paperclip className="h-4 w-4" />
            <span className="hidden lg:inline">
              {selectedDocIds.length > 0 ? `Docs (${selectedDocIds.length})` : "Docs"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            title="Answer Mode & Reading Level"
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-2xl px-2.5 sm:px-3 text-xs font-medium transition ${
              showOptions
                ? "bg-blue-600/10 text-blue-600 dark:text-blue-400"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden md:inline capitalize">{mode}</span>
          </button>

          <button
            type="submit"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-slate-900 dark:bg-white px-3.5 sm:px-5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 transition shadow-sm"
          >
            <span className="hidden sm:inline">Search</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {/* Live Listening Animation & Recording Status */}
        {(voiceState !== "idle" || voiceStatus || voiceError) && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800 pt-2.5 px-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {voiceState === "listening" && (
                <span className="inline-flex items-end gap-0.5 h-3.5" aria-hidden="true">
                  <span className="w-1 h-2 bg-rose-500 rounded-full animate-bounce" />
                  <span className="w-1 h-3.5 bg-rose-500 rounded-full animate-pulse" />
                  <span className="w-1 h-2.5 bg-rose-500 rounded-full animate-bounce" />
                </span>
              )}
              {voiceError ? (
                <span className="text-rose-600 dark:text-rose-400 font-medium">
                  {voiceError}
                </span>
              ) : (
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  {voiceStatus}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <select
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                aria-label="Mobile voice language"
                className="sm:hidden rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px]"
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSearchAfterVoice}
                  onChange={(e) => setAutoSearchAfterVoice(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Auto-search
              </label>
            </div>
          </div>
        )}

        {showOptions && (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-200/70 dark:border-slate-800 pt-3 px-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                Answer Mode:
              </span>
              {(["short", "detailed", "expert"] as AnswerMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-full px-2.5 py-1 font-medium capitalize transition ${
                    mode === m
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {m === "short"
                    ? "Short Answer"
                    : m === "detailed"
                    ? "Detailed Answer"
                    : "Deep Research"}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                Style:
              </span>
              {(["simple", "advanced"] as ReadingLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setComplexity(lvl)}
                  className={`rounded-full px-2.5 py-1 font-medium capitalize transition ${
                    complexity === lvl
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {lvl === "simple" ? "Simple English" : "Advanced"}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                Category:
              </span>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as CategoryId | "")
                }
                aria-label="Filter category"
                className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="">Auto-detect</option>
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                Voice Language:
              </span>
              <select
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                aria-label="Select voice language"
                className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {showDocsDrawer && (
          <div className="mt-3 space-y-3 border-t border-slate-200/70 dark:border-slate-800 pt-3 px-2 text-left text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  RAG Scope:
                </span>
                {(
                  [
                    { id: "hybrid", label: "Hybrid (Docs + Web)" },
                    { id: "documents", label: "Uploaded Docs" },
                    { id: "web", label: "Live Web Only" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSearchScope(s.id)}
                    className={`rounded-full px-2.5 py-1 font-medium transition ${
                      searchScope === s.id
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingDoc}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 dark:bg-white px-3 py-1 font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingDoc ? "Indexing..." : "Upload PDF / DOCX / TXT"}
                </button>
              </div>
            </div>

            {docsAuthenticated && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={docUrlInput}
                  onChange={(e) => setDocUrlInput(e.target.value)}
                  placeholder="Or paste an approved knowledge URL / research paper PDF URL..."
                  className="flex-1 min-w-[220px] rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={uploadingDoc || !docUrlInput.trim()}
                  onClick={handleUrlIndex}
                  className="rounded-full border border-slate-300 dark:border-slate-700 px-3 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Index URL
                </button>
              </div>
            )}

            {!docsAuthenticated && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Sign in on the Account page to upload and protect private PDF, DOCX, or TXT files in your personal RAG library.
              </p>
            )}

            {docNotice && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {docNotice}
              </p>
            )}

            {accessibleDocs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {accessibleDocs.slice(0, 8).map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() =>
                        setSelectedDocIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== doc.id)
                            : [...prev, doc.id]
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition ${
                        checked
                          ? "border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <FileText className="h-3 w-3" />
                      <span className="max-w-[160px] truncate">{doc.title}</span>
                      <span className="opacity-70">({doc.pageCount}p)</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {showExploreButton && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Search className="h-4 w-4" />
            Search Knowora
          </button>
          <button
            type="button"
            onClick={() => router.push("/knowledge-graph")}
            className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-6 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <Network className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Knowledge Graph
          </button>
          <button
            type="button"
            onClick={() => router.push("/topics")}
            className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-6 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <Compass className="h-4 w-4" />
            Explore Topics
          </button>
        </div>
      )}
    </form>
  );
}
