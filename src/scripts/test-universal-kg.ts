import { prisma } from "../lib/db";
import { parseUploadedDocument } from "../lib/rag/parser";
import { deleteOwnedDocument, indexParsedDocument } from "../lib/rag/vectorStore";
import {
  expandKnowledgeGraphNode,
  generateKnowledgeGraph,
} from "../lib/research/knowledgeGraph";

function assert(cond: boolean, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

const TEN_QUESTIONS = [
  "What is Artificial Intelligence?",
  "How does the human brain work?",
  "Explain the Roman Empire.",
  "What is quantum physics?",
  "How does the global economy work?",
  "Explain Hindu mythology.",
  "How does photosynthesis work?",
  "What is the relationship between cricket and physics?",
  "How do countries trade with each other?",
  "Explain the history of music.",
];

async function main() {
  console.log("=== KNOWORA UNIVERSAL KNOWLEDGE GRAPH – 10-DOMAIN & LIVE TESTS ===\n");

  const seenRootIds = new Set<string>();
  let aiGraphFirstChild: string | null = null;

  for (let i = 0; i < TEN_QUESTIONS.length; i++) {
    const q = TEN_QUESTIONS[i];
    const start = Date.now();
    const g = await generateKnowledgeGraph(q);
    const ms = Date.now() - start;

    assert(g.nodes.length >= 5, `Too few nodes (${g.nodes.length}) for "${q}"`);
    assert(g.edges.length >= 4, `Too few edges (${g.edges.length}) for "${q}"`);
    assert(g.rootNode.sources.length >= 1, `Expected verified sources for "${q}"`);
    assert(g.persistedInDb === true, `Expected DB persistence for "${q}"`);
    assert(
      !seenRootIds.has(g.rootNode.id),
      `Duplicate static graph returned for "${q}": ${g.rootNode.id}`
    );
    seenRootIds.add(g.rootNode.id);

    if (i === 0 && g.nodes[1]) {
      aiGraphFirstChild = g.nodes[1].label;
    }

    if (/cricket and physics/i.test(q)) {
      const labels = g.nodes.map((n) => n.label.toLowerCase());
      assert(
        labels.some((l) => l.includes("cricket")) &&
          labels.some((l) => l.includes("physics")),
        `Expected relational Cricket + Physics nodes, got: ${labels.slice(0, 8).join(", ")}`
      );
      assert(
        g.clusters.length >= 2,
        `Expected >= 2 subject clusters for relational Sports+Physics graph`
      );
    }

    console.log(
      `[PASS ${i + 1}/10] (${ms}ms) "${q}"\n` +
        `   Root: ${g.rootNode.label} [${g.rootNode.domain}] | Nodes: ${g.nodes.length} | Edges: ${g.edges.length} | Clusters: ${g.clusters.length}\n` +
        `   Sample nodes: ${g.nodes.slice(1, 6).map((n) => n.label).join(", ")}\n` +
        `   Sources: ${g.rootNode.sources.slice(0, 2).map((s) => s.domain).join(", ")} | LearningPath: ${g.intelligence.learningPath.length} steps`
    );
  }

  // Verify dynamic expansion on a child node
  if (aiGraphFirstChild) {
    console.log(`\nTesting dynamic node expansion on "${aiGraphFirstChild}"...`);
    const expanded = await expandKnowledgeGraphNode(aiGraphFirstChild);
    assert(expanded.nodes.length >= 4, "Expansion returned too few child nodes");
    console.log(
      `   PASS: Expanded "${expanded.rootNode.label}" -> ${expanded.nodes.length - 1} connected concepts (${expanded.edges.length} typed edges).`
    );
  }

  // Verify unfamiliar/emerging topic without any static template
  console.log('\nTesting unfamiliar topic ("CRISPR gene editing")...');
  const crispr = await generateKnowledgeGraph("CRISPR gene editing");
  assert(
    crispr.nodes.length >= 5 && crispr.rootNode.sources.length >= 1,
    "Unfamiliar topic graph failed"
  );
  console.log(
    `   PASS: CRISPR graph generated dynamically (${crispr.nodes.length} nodes, domain=${crispr.rootNode.domain}).`
  );

  // Verify RAG Document Upload -> Universal Knowledge Graph provenance integration
  console.log("\nTesting Knowledge Graph + Uploaded RAG Document provenance...");
  const tempUser = await prisma.user.create({
    data: { name: "KG RAG Verifier", authProvider: "email" },
  });
  try {
    const parsedDoc = await parseUploadedDocument({
      buffer: Buffer.from(
        "# Helios Perovskite Solar Cell\nPerovskite tandem solar cells convert sunlight into electricity with higher photovoltaic efficiency through halide crystal lattices.",
        "utf8"
      ),
      filename: "helios-perovskite.md",
      mimeType: "text/markdown",
      title: "Helios Perovskite Solar Cell",
    });
    const indexed = await indexParsedDocument({
      parsed: parsedDoc,
      userId: tempUser.id,
      scope: "private",
    });
    const ragKg = await generateKnowledgeGraph(
      "Helios Perovskite Solar Cell",
      tempUser.id,
      [indexed.id]
    );
    assert(
      Boolean(ragKg.rootNode.ragSnippets && ragKg.rootNode.ragSnippets.length >= 1),
      "Expected RAG snippets inside generated Knowledge Graph node"
    );
    console.log(
      `   PASS: KG surfaced ${ragKg.rootNode.ragSnippets?.length} RAG passage(s) from uploaded document.`
    );
    await deleteOwnedDocument({ documentId: indexed.id, userId: tempUser.id });
  } finally {
    await prisma.user.deleteMany({ where: { id: tempUser.id } });
  }

  console.log("\nALL 10 UNIVERSAL KNOWLEDGE GRAPH & RAG/EXPANSION TESTS PASSED!");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("UNIVERSAL KG TEST FAILED:", err);
  process.exit(1);
});
