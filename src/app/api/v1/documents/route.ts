import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getActiveEmbeddingModelName } from "@/lib/rag/embeddings";
import {
  parsePublicUrlOrResearchText,
  parseUploadedDocument,
} from "@/lib/rag/parser";
import {
  indexParsedDocument,
  listAccessibleDocuments,
} from "@/lib/rag/vectorStore";
import { checkRateLimit } from "@/lib/rateLimit";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    const includeWebCache =
      req.nextUrl.searchParams.get("includeWebCache") === "true";

    const documents = await listAccessibleDocuments({
      userId: user?.id ?? null,
      includeWebCache,
    });

    return NextResponse.json({
      documents,
      embeddingModel: getActiveEmbeddingModelName(),
      authenticated: Boolean(user),
    });
  } catch (err) {
    console.error("[Knowora /api/v1/documents GET error]", err);
    return NextResponse.json(
      { error: "Unable to list knowledge documents." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        {
          error:
            "Please sign in to upload or index private documents into your Knowora Knowledge Library.",
        },
        { status: 401 }
      );
    }

    const rate = checkRateLimit(`doc-upload:${user.id}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Upload rate limit exceeded. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    let parsed;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const titleField = formData.get("title");
      const customTitle =
        typeof titleField === "string" ? titleField.trim() : undefined;

      if (!file || typeof (file as File).arrayBuffer !== "function") {
        return NextResponse.json(
          { error: "Please select a valid PDF, DOCX, or TXT file to upload." },
          { status: 400 }
        );
      }

      const uploaded = file as File;
      const buffer = Buffer.from(await uploaded.arrayBuffer());
      parsed = await parseUploadedDocument({
        buffer,
        filename: uploaded.name || "document.txt",
        mimeType: uploaded.type,
        title: customTitle,
      });
    } else {
      const body = await req.json();
      const url = typeof body?.url === "string" ? body.url.trim() : undefined;
      const text = typeof body?.text === "string" ? body.text.trim() : undefined;
      const title =
        typeof body?.title === "string" ? body.title.trim() : undefined;

      if (!url && !text) {
        return NextResponse.json(
          {
            error:
              "Provide either a multipart file (PDF, DOCX, TXT), a public HTTP/HTTPS URL, or research text.",
          },
          { status: 400 }
        );
      }

      parsed = await parsePublicUrlOrResearchText({
        url,
        text,
        title,
        sourceType: url ? "web_api" : "research_paper",
      });
    }

    const indexed = await indexParsedDocument({
      parsed,
      userId: user.id,
      scope: "private",
    });

    console.info(
      `[Knowora RAG Upload] user=${user.id} doc=${indexed.id} chunks=${indexed.chunkCount} pages=${indexed.pageCount} sanitizedInjections=${parsed.injectionsNeutralized}`
    );

    return NextResponse.json(
      {
        document: {
          ...indexed,
          sourceType: parsed.sourceType,
          filename: parsed.filename,
          injectionsNeutralized: parsed.injectionsNeutralized,
          embeddingModel: getActiveEmbeddingModelName(),
        },
      },
      { status: indexed.deduplicated ? 200 : 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process uploaded document.";
    const status =
      /empty|limit|unsupported|no selectable|no readable|invalid url|blocked|at least 40/i.test(
        message
      )
        ? 400
        : 500;
    console.error("[Knowora /api/v1/documents POST error]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
