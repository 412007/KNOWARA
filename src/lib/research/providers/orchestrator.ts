import type { ClassificationResult } from "../classifier";
import type { ProviderStatus } from "../../types";
import { arxivProvider } from "./arxiv";
import { britannicaProvider } from "./britannica";
import { crossRefProvider } from "./crossref";
import { duckDuckGoProvider } from "./duckduckgo";
import { gdeltProvider } from "./gdelt";
import { meaIndiaProvider } from "./mea";
import { openAlexProvider } from "./openalex";
import { openLibraryProvider } from "./openlibrary";
import { pubmedProvider } from "./pubmed";
import { restCountriesProvider } from "./restcountries";
import { reutersProvider } from "./reuters";
import { semanticScholarProvider } from "./semanticscholar";
import { theHinduProvider } from "./thehindu";
import type { RawSourceCandidate, SearchProvider } from "./types";
import {
  bingSearchProvider,
  googleCseProvider,
  tavilySearchProvider,
} from "./webApis";
import { wikidataProvider } from "./wikidata";
import { wikipediaProvider } from "./wikipedia";

const ALL_PROVIDERS: SearchProvider[] = [
  wikipediaProvider,
  britannicaProvider,
  meaIndiaProvider,
  theHinduProvider,
  reutersProvider,
  gdeltProvider,
  duckDuckGoProvider,
  wikidataProvider,
  openAlexProvider,
  semanticScholarProvider,
  crossRefProvider,
  arxivProvider,
  pubmedProvider,
  restCountriesProvider,
  openLibraryProvider,
  googleCseProvider,
  bingSearchProvider,
  tavilySearchProvider,
];

export interface OrchestrationOutput {
  candidates: RawSourceCandidate[];
  statuses: ProviderStatus[];
  limitations: string[];
}

export async function runParallelSourceSearch(
  query: string,
  classification: ClassificationResult
): Promise<OrchestrationOutput> {
  const statuses: ProviderStatus[] = [];
  const limitations: string[] = [];

  const activeProviders: SearchProvider[] = [];
  for (const p of ALL_PROVIDERS) {
    // Intelligent subject routing: skip irrelevant domain providers so we don't query all sources unnecessarily
    if (p.shouldRun && !p.shouldRun(classification)) {
      continue;
    }
    if (!p.isConfigured()) {
      statuses.push({
        provider: p.name,
        status: "skipped",
        count: 0,
        latencyMs: 0,
        note: "Authorized API key not configured",
      });
      continue;
    }
    activeProviders.push(p);
  }

  type ProviderAttempt = {
    provider: string;
    status: "ok" | "timeout" | "failed";
    items: RawSourceCandidate[];
    latencyMs: number;
    note?: string;
  };

  const results: ProviderAttempt[] = await Promise.all(
    activeProviders.map(async (provider): Promise<ProviderAttempt> => {
      const start = Date.now();
      try {
        const items = await provider.search(query, classification);
        const latencyMs = Date.now() - start;
        return {
          provider: provider.name,
          status: "ok",
          items,
          latencyMs,
        };
      } catch (err) {
        const latencyMs = Date.now() - start;
        const msg = err instanceof Error ? err.message : "Unknown error";
        const isTimeout = /abort|timeout/i.test(msg);
        return {
          provider: provider.name,
          status: isTimeout ? "timeout" : "failed",
          items: [],
          latencyMs,
          note: msg,
        };
      }
    })
  );

  const candidates: RawSourceCandidate[] = [];
  for (const res of results) {
    statuses.push({
      provider: res.provider,
      status: res.status,
      count: res.items.length,
      latencyMs: res.latencyMs,
      note: res.note,
    });
    if (res.status === "ok") {
      candidates.push(...res.items);
    } else {
      limitations.push(
        `${res.provider} could not be reached (${res.note ?? res.status}); other available sources were used.`
      );
    }
  }

  const webSearchConfigured =
    googleCseProvider.isConfigured() ||
    bingSearchProvider.isConfigured() ||
    tavilySearchProvider.isConfigured();

  if (!webSearchConfigured) {
    limitations.push(
      "Authorized general/paywalled web search APIs (Tavily / Google CSE / Bing — required for Britannica & Reuters live indexing) are not configured in .env; Knowora retrieved results from accessible public APIs and official feeds."
    );
  }

  return { candidates, statuses, limitations };
}
