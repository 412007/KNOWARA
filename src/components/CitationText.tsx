"use client";

import React from "react";
import type { SourceItem } from "@/lib/types";

interface CitationTextProps {
  text: string;
  sources: SourceItem[];
}

export function CitationText({ text, sources }: CitationTextProps) {
  const parts = text.split(/(\[\d+\])/g);

  return (
    <>
      {parts.map((part, idx) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (!match) {
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        }
        const num = parseInt(match[1], 10);
        const src = sources.find((s) => s.id === num);
        if (!src) {
          return (
            <span
              key={idx}
              className="mx-0.5 inline-flex items-center rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              {part}
            </span>
          );
        }
        return (
          <a
            key={idx}
            href={`#source-${num}`}
            title={`${src.title} (${src.domain})`}
            className="mx-0.5 inline-flex items-center rounded-md bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/80 transition align-baseline"
          >
            [{num}]
          </a>
        );
      })}
    </>
  );
}
