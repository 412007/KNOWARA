import type { ClassificationResult } from "../classifier";
import type { SourceItem } from "../../types";

export type RawSourceCandidate = Omit<SourceItem, "id" | "credibilityScore"> & {
  baseAuthority: number;
};

export interface ProviderSearchResult {
  provider: string;
  candidates: RawSourceCandidate[];
  status: "ok" | "skipped" | "failed" | "timeout";
  latencyMs: number;
  note?: string;
}

export interface SearchProvider {
  name: string;
  isConfigured: () => boolean;
  shouldRun?: (classification: ClassificationResult) => boolean;
  search: (
    query: string,
    classification: ClassificationResult
  ) => Promise<RawSourceCandidate[]>;
}
