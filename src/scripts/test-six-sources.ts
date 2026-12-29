import { classifyQuery } from "../lib/research/classifier";
import { executeKnoworaSearch } from "../lib/research/engine";
import { gdeltProvider } from "../lib/research/providers/gdelt";
import { meaIndiaProvider } from "../lib/research/providers/mea";
import { theHinduProvider } from "../lib/research/providers/thehindu";
import { wikipediaProvider } from "../lib/research/providers/wikipedia";

const TEN_QUESTIONS = [
  "What is Artificial Intelligence?",
  "What is the meaning of democracy?",
  "Explain the history of India.",
  "What is climate change?",
  "What is India's foreign policy?",
  "Explain international relations.",
  "What are the latest developments in international affairs?",
  "Explain the role of the Ministry of External Affairs.",
  "What is the GDELT Project?",
  "Explain the difference between political science and international relations.",
];

async function testConnectorsIndependently() {
  console.log("=== INDEPENDENT SOURCE CONNECTOR TESTS ===");
  const wikiHits = await wikipediaProvider.search(
    "What is Artificial Intelligence?",
    classifyQuery("What is Artificial Intelligence?")
  );
  console.log(`Wikipedia independent hits: ${wikiHits.length} | Top: ${wikiHits[0]?.url}`);

  const hinduHits = await theHinduProvider.search(
    "What are the latest Indian government policies and affairs?",
    classifyQuery("What are the latest Indian government policies and affairs?")
  );
  console.log(
    `The Hindu RSS independent hits: ${hinduHits.length} | Top: ${hinduHits[0]?.title} (${hinduHits[0]?.publishedAt}) -> ${hinduHits[0]?.url}`
  );

  const meaHits = await meaIndiaProvider.search(
    "What is India's foreign policy?",
    classifyQuery("What is India's foreign policy?")
  );
  console.log(
    `MEA India independent hits: ${meaHits.length} | Top: ${meaHits[0]?.title} (${meaHits[0]?.publishedAt}) -> ${meaHits[0]?.url}`
  );

  try {
    const gdeltHits = await gdeltProvider.search(
      "international relations diplomacy",
      classifyQuery("What are the latest developments in international affairs?")
    );
    console.log(
      `GDELT DOC API independent hits: ${gdeltHits.length} | Top: ${gdeltHits[0]?.title} -> ${gdeltHits[0]?.url}`
    );
  } catch (err) {
    console.log(
      `GDELT DOC API independent test: handled error (${err instanceof Error ? err.message : String(err)})`
    );
  }
}

async function testTenQuestions() {
  console.log("\n=== 10-QUESTION END-TO-END ROUTING & ANSWER SUITE ===");
  let passed = 0;

  for (let i = 0; i < TEN_QUESTIONS.length; i++) {
    const q = TEN_QUESTIONS[i];
    const res = await executeKnoworaSearch({
      rawQuery: q,
      answerMode: "detailed",
      complexity: "simple",
      bypassCache: true,
    });

    const ok =
      res.sourcesConsulted >= 2 &&
      res.answer.directAnswer.length > 35 &&
      res.sources.every((s) => /^https?:\/\//.test(s.url));
    if (ok) passed++;

    const activeProviders = res.providerStatuses
      .filter((p) => p.status === "ok")
      .map((p) => `${p.provider}(${p.count})`)
      .join(", ");
    const skippedProviders = res.providerStatuses
      .filter((p) => p.status === "skipped")
      .map((p) => p.provider)
      .join(", ");
    const failedProviders = res.providerStatuses
      .filter((p) => p.status === "failed" || p.status === "timeout")
      .map((p) => `${p.provider}[${p.note || p.status}]`)
      .join(", ");

    console.log(
      `\n[${i + 1}/10] ${ok ? "PASS" : "FAIL"} | ${q}\n` +
        `  Subject: ${res.categoryName} (${res.category}) | Normalized: "${res.normalizedQuery}" | Sources: ${res.sourcesConsulted}\n` +
        `  OK: ${activeProviders}\n` +
        `  Skipped: ${skippedProviders || "None (not routed or all keyed)"}\n` +
        `  Errors handled: ${failedProviders || "None"}\n` +
        `  Direct: ${res.answer.directAnswer.slice(0, 160)}\n` +
        `  Top Source URLs: ${res.sources
          .slice(0, 3)
          .map((s) => `[${s.id}] ${s.provider}: ${s.url}`)
          .join(" | ")}`
    );
  }

  console.log(`\nSUMMARY: ${passed}/10 passed.`);
  if (passed !== 10) process.exitCode = 1;
}

async function main() {
  await testConnectorsIndependently();
  await testTenQuestions();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
