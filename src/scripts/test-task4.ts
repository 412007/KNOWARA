import { classifyQuery } from "../lib/research/classifier";
import { executeKnoworaSearch } from "../lib/research/engine";

const TASK4_QUESTIONS = [
  {
    q: "What is meant by AI?",
    mustContain: /artificial intelligence|computational|intelligence|machine/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is AI?",
    mustContain: /artificial intelligence|computational|intelligence|machine/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is machine learning?",
    mustContain: /machine learning|data|algorithm|statistical/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is Python?",
    mustContain: /programming|language|guido|software|code/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is photosynthesis?",
    mustContain: /light|plant|chlorophyll|carbon dioxide|oxygen|biological/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is democracy?",
    mustContain: /government|people|citizens|election|power|political/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is quantum computing?",
    mustContain: /quantum|qubit|superposition|computation|computer/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is the history of India?",
    mustContain: /india|indus|subcontinent|ancient|civilization|history/i,
    forbidCategory: "mythology",
  },
  {
    q: "What is Ramayana?",
    mustContain: /ramayana|rama|epic|valmiki|sanskrit/i,
    forbidCategory: "science-tech",
  },
];

async function run() {
  console.log("Running Knowora Task 4 Verification Suite...\n");
  let passed = 0;

  for (let i = 0; i < TASK4_QUESTIONS.length; i++) {
    const t = TASK4_QUESTIONS[i];
    const cls = classifyQuery(t.q);
    const res = await executeKnoworaSearch({
      rawQuery: t.q,
      answerMode: "detailed",
      complexity: "simple",
      bypassCache: true,
    });

    const relevanceOk = t.mustContain.test(res.answer.directAnswer);
    const subjectOk = res.category !== t.forbidCategory;
    const sourcesOk = res.sourcesConsulted >= 3;
    const ok = relevanceOk && subjectOk && sourcesOk;
    if (ok) passed++;

    console.log(
      `[${i + 1}/${TASK4_QUESTIONS.length}] ${ok ? "PASS" : "FAIL"} | ${t.q}\n` +
        `   Normalized: "${res.normalizedQuery}" | Subject: ${res.categoryName} (${res.category}) | Sources: ${res.sourcesConsulted}\n` +
        `   Providers OK: ${res.providerStatuses
          .filter((p) => p.status === "ok")
          .map((p) => `${p.provider}(${p.count})`)
          .join(", ")}\n` +
        `   Issues: ${res.providerStatuses
          .filter((p) => p.status === "failed" || p.status === "timeout")
          .map((p) => `${p.provider}:${p.status}`)
          .join(", ") || "None"}\n` +
        `   Direct: ${res.answer.directAnswer.slice(0, 160)}\n`
    );
  }

  console.log(`\nTASK 4 SUMMARY: ${passed}/${TASK4_QUESTIONS.length} passed.`);
  if (passed !== TASK4_QUESTIONS.length) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
