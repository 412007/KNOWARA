import { classifyQuery } from "../lib/research/classifier";
import { executeKnoworaSearch } from "../lib/research/engine";

const TEST_QUESTIONS = [
  { q: "What is Artificial Intelligence?", expected: ["science-tech", "education"] },
  { q: "Who is Lord Rama in the Ramayana?", expected: ["mythology"] },
  { q: "What is the historical background of the Mahabharata?", expected: ["mythology", "history"] },
  { q: "Who invented the telephone?", expected: ["general-knowledge", "science-tech", "history"] },
  { q: "What is the capital of Japan?", expected: ["geography"] },
  { q: "Explain quantum physics.", expected: ["science-tech"] },
  { q: "What is the Indian Constitution?", expected: ["government-civics"] },
  { q: "Who won the latest Cricket World Cup?", expected: ["sports", "current-affairs"] },
  { q: "How does the human digestive system work?", expected: ["health-wellness"] },
  { q: "What caused the French Revolution?", expected: ["history"] },
  { q: "What is machine learning?", expected: ["education", "science-tech"] },
  { q: "Explain Greek mythology.", expected: ["mythology"] },
  { q: "What is blockchain?", expected: ["science-tech", "business-economics"] },
  { q: "How does photosynthesis work?", expected: ["science-tech"] },
  { q: "What are the planets in our solar system?", expected: ["science-tech"] },
];

async function runTests() {
  console.log("Running Knowora 15-Category End-to-End Verification...\n");
  let passed = 0;

  for (let i = 0; i < TEST_QUESTIONS.length; i++) {
    const item = TEST_QUESTIONS[i];
    const start = Date.now();
    const cls = classifyQuery(item.q);
    const catOk = item.expected.includes(cls.primary);

    const res = await executeKnoworaSearch({
      rawQuery: item.q,
      answerMode: "detailed",
      complexity: "simple",
      bypassCache: true,
    });

    const elapsed = Date.now() - start;
    const sourcesOk = res.sourcesConsulted >= 2;
    const urlsValid = res.sources.every((s) => /^https?:\/\//.test(s.url));
    const hasAnswer =
      res.answer.directAnswer.length > 30 &&
      res.answer.detailedExplanation.length > 30;

    const ok = catOk && sourcesOk && urlsValid && hasAnswer;
    if (ok) passed++;

    console.log(
      `[${i + 1}/15] ${ok ? "PASS" : "WARN"} | ${item.q}\n` +
        `   Category: ${res.category} (expected one of: ${item.expected.join(", ")}) | ` +
        `Sources: ${res.sourcesConsulted} | Latency: ${elapsed}ms\n` +
        `   Providers OK: ${res.providerStatuses
          .filter((p) => p.status === "ok")
          .map((p) => `${p.provider}(${p.count})`)
          .join(", ")}\n` +
        `   Direct: ${res.answer.directAnswer.slice(0, 120)}...\n`
    );
  }

  console.log(`\nSummary: ${passed}/${TEST_QUESTIONS.length} passed all strict checks.`);
  if (passed < 12) {
    process.exitCode = 1;
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
