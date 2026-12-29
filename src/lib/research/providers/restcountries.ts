import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface CountryEntry {
  name?: { common?: string; official?: string };
  capital?: string[];
  region?: string;
  subregion?: string;
  population?: number;
  area?: number;
  languages?: Record<string, string>;
  currencies?: Record<string, { name?: string; symbol?: string }>;
  maps?: { openStreetMaps?: string };
}

export const restCountriesProvider: SearchProvider = {
  name: "REST Countries Reference",
  isConfigured: () => true,
  shouldRun: (c) => c.isGeography,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const tokens = (classification.searchKeywords || query)
      .replace(/[^\w\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const candidate = tokens[tokens.length - 1] || tokens[0];
    if (!candidate) return [];

    let data: CountryEntry[] = [];
    try {
      data = await fetchJsonWithTimeout<CountryEntry[]>(
        `https://restcountries.com/v3.1/name/${encodeURIComponent(
          candidate
        )}?fullText=true&fields=name,capital,region,subregion,population,area,languages,currencies,maps`,
        { timeoutMs: 6000 }
      );
    } catch {
      data = await fetchJsonWithTimeout<CountryEntry[]>(
        `https://restcountries.com/v3.1/name/${encodeURIComponent(
          candidate
        )}?fields=name,capital,region,subregion,population,area,languages,currencies,maps`,
        { timeoutMs: 6000 }
      );
    }
    if (!Array.isArray(data) || data.length === 0) return [];
    const country = data[0];
    const commonName = country.name?.common;
    if (!commonName) return [];

    const capital = country.capital?.join(", ") || "N/A";
    const langs = country.languages
      ? Object.values(country.languages).join(", ")
      : "N/A";
    const pop = country.population
      ? country.population.toLocaleString("en-US")
      : "N/A";
    const area = country.area ? `${country.area.toLocaleString("en-US")} km²` : "N/A";
    const summary = `${commonName} (official: ${
      country.name?.official ?? commonName
    }) has its capital at ${capital}. Region: ${
      country.subregion || country.region || "N/A"
    }. Population: ~${pop}. Area: ${area}. Official languages: ${langs}.`;

    return [
      {
        title: `${commonName} Country Profile — REST Countries`,
        url:
          country.maps?.openStreetMaps ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(commonName)}`,
        domain: "restcountries.com",
        provider: "REST Countries",
        snippet: sanitizeExternalText(summary, 320),
        fullExtract: sanitizeExternalText(summary, 800),
        publishedAt: null,
        sourceType: "reference",
        retrievedAt: new Date().toISOString(),
        baseAuthority: 95,
      },
    ];
  },
};
