"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Square, Volume2 } from "lucide-react";
import type { StructuredAnswer } from "@/lib/types";
import { VOICE_LANGUAGES } from "@/lib/voiceLanguages";

interface AnswerVoicePlayerProps {
  query: string;
  answer: StructuredAnswer;
  initialLanguage?: string;
}

function stripCitationTags(text: string): string {
  return text.replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim();
}

function splitIntoSpeechChunks(text: string, maxLen = 190): string[] {
  const sentences = text.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    const clean = s.trim();
    if (!clean) continue;
    if (current.length + clean.length + 1 <= maxLen) {
      current = current ? `${current} ${clean}` : clean;
    } else {
      if (current) chunks.push(current);
      current = clean.length > maxLen ? clean.slice(0, maxLen) : clean;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function AnswerVoicePlayer({
  query,
  answer,
  initialLanguage = "en-IN",
}: AnswerVoicePlayerProps) {
  const [supported, setSupported] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [language, setLanguage] = useState(initialLanguage);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState("");
  const [rate, setRate] = useState(1);
  const [status, setStatus] = useState<"idle" | "playing" | "paused">("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const spokenChunks = useMemo(() => {
    const parts = [
      `Answer for ${query}.`,
      stripCitationTags(answer.directAnswer),
      stripCitationTags(answer.detailedExplanation),
    ];
    if (answer.importantPoints.length > 0) {
      parts.push(
        `Important points: ${answer.importantPoints
          .slice(0, 4)
          .map(stripCitationTags)
          .join(". ")}`
      );
    }
    if (answer.conclusion) {
      parts.push(stripCitationTags(answer.conclusion));
    }
    return splitIntoSpeechChunks(parts.filter(Boolean).join(" "));
  }, [query, answer]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0) {
        const langPrefix = language.split("-")[0].toLowerCase();
        const exact = list.find(
          (v) => v.lang.toLowerCase() === language.toLowerCase()
        );
        const partial = list.find((v) =>
          v.lang.toLowerCase().startsWith(langPrefix)
        );
        const pick = exact || partial || list[0];
        if (pick) setSelectedVoiceUri(pick.voiceURI);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      cancelledRef.current = true;
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [language]);

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    setNotice(null);
    if (voices.length > 0) {
      const prefix = nextLang.split("-")[0].toLowerCase();
      const match =
        voices.find((v) => v.lang.toLowerCase() === nextLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (match) {
        setSelectedVoiceUri(match.voiceURI);
      } else {
        setNotice(
          `No dedicated ${nextLang} system voice installed; using browser default voice.`
        );
      }
    }
  };

  const speakChunkAt = (index: number) => {
    if (cancelledRef.current || index >= spokenChunks.length) {
      setStatus("idle");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(spokenChunks[index]);
    utterance.lang = language;
    utterance.rate = rate;

    const chosen = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (chosen) {
      utterance.voice = chosen;
    }

    utterance.onstart = () => {
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      setStatus("playing");
    };

    utterance.onend = () => {
      if (!cancelledRef.current) {
        speakChunkAt(index + 1);
      }
    };

    utterance.onerror = (ev) => {
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      if (cancelledRef.current) return;
      setStatus("idle");
      if (ev.error !== "interrupted" && ev.error !== "canceled") {
        setNotice(
          `Browser speech synthesis reported an error (${ev.error || "unavailable"}).`
        );
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  const handlePlay = () => {
    if (!supported || spokenChunks.length === 0) return;
    setNotice(null);

    if (status === "paused") {
      window.speechSynthesis.resume();
      setStatus("playing");
      return;
    }

    cancelledRef.current = false;
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }

    setStatus("playing");
    speakChunkAt(0);

    if (watchdogRef.current) clearTimeout(watchdogRef.current);
    watchdogRef.current = setTimeout(() => {
      if (
        !cancelledRef.current &&
        !window.speechSynthesis.speaking &&
        !window.speechSynthesis.pending
      ) {
        setStatus("idle");
        setNotice(
          "Browser speech audio engine is unavailable or muted in this environment."
        );
      }
    }, 1800);
  };

  const handlePause = () => {
    if (!supported || status !== "playing") return;
    window.speechSynthesis.pause();
    setStatus("paused");
  };

  const handleStop = () => {
    if (!supported) return;
    cancelledRef.current = true;
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    window.speechSynthesis.cancel();
    setStatus("idle");
  };

  if (!supported) {
    return (
      <div className="mt-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3.5 py-2 text-xs text-slate-500">
        Text-to-Speech playback is not supported in this browser.
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {status !== "playing" ? (
            <button
              type="button"
              onClick={handlePlay}
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition shadow-xs"
            >
              {status === "paused" ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Resume Answer
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Play Answer
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 hover:bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white transition"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          )}

          {status !== "idle" && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1 rounded-full border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}

          {status === "playing" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
              <span className="h-2 w-2 rounded-full bg-blue-600 animate-ping" />
              Speaking...
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            aria-label="Playback language"
            className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>

          {voices.length > 0 && (
            <select
              value={selectedVoiceUri}
              onChange={(e) => setSelectedVoiceUri(e.target.value)}
              aria-label="Select speech voice"
              className="max-w-[180px] truncate rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}

          <select
            value={rate}
            onChange={(e) => setRate(parseFloat(e.target.value))}
            aria-label="Speaking speed"
            className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="0.75">0.75x</option>
            <option value="1">1.0x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
          </select>
        </div>
      </div>

      {notice && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">{notice}</p>
      )}
    </div>
  );
}
