import { createHash } from "crypto";
import path from "path";
import { fetchWithTimeout, sanitizeDocumentText } from "../research/sanitizer";

export type RagSourceKind = "pdf" | "docx" | "txt" | "research_paper" | "web_api";

export interface ExtractedPage {
  pageNumber?: number;
  sectionTitle?: string;
  text: string;
}

export interface ParsedDocumentResult {
  title: string;
  filename: string;
  mimeType: string;
  sourceType: RagSourceKind;
  sourceUrl?: string;
  domain?: string;
  pageCount: number;
  pages: ExtractedPage[];
  injectionsNeutralized: number;
  checksumSha256: string;
  fileSizeBytes: number;
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const PAGE_MARKER_PREFIX = "<<<KNOWORA_PAGE_";
const PAGE_MARKER_SUFFIX = ">>>";

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  if (/^192\.168\./.test(host)) return true;
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function splitMarkdownSections(text: string): ExtractedPage[] {
  const lines = text.split("\n");
  const sections: ExtractedPage[] = [];
  let currentTitle: string | undefined;
  let buffer: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const body = buffer.join("\n").trim();
      if (body.length > 0) {
        sections.push({ sectionTitle: currentTitle, text: body });
      }
      currentTitle = headingMatch[1].trim().slice(0, 120);
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  const trailing = buffer.join("\n").trim();
  if (trailing.length > 0) {
    sections.push({ sectionTitle: currentTitle, text: trailing });
  }
  if (sections.length === 0 && text.trim().length > 0) {
    sections.push({ text: text.trim() });
  }
  return sections;
}

export async function parseUploadedDocument(params: {
  buffer: Buffer;
  filename: string;
  mimeType?: string;
  title?: string;
}): Promise<ParsedDocumentResult> {
  if (params.buffer.byteLength === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (params.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 12 MB upload size limit.");
  }

  const safeFilename = path.basename(params.filename || "document.txt");
  const ext = path.extname(safeFilename).toLowerCase();
  const mime = (params.mimeType || "").toLowerCase();
  const checksumSha256 = createHash("sha256").update(params.buffer).digest("hex");
  const baseTitle =
    params.title?.trim() ||
    safeFilename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");

  // 1. PDF (preserves exact 1..N page numbers)
  if (ext === ".pdf" || mime === "application/pdf") {
    type PdfParseFn = (
      dataBuffer: Buffer,
      options?: {
        pagerender?: (pageData: {
          pageIndex: number;
          getTextContent: () => Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }>;
        }) => Promise<string>;
      }
    ) => Promise<{ text: string; numpages: number }>;

    const mod = (await import(
      // @ts-expect-error internal entrypoint bypasses pdf-parse index debug test harness
      "pdf-parse/lib/pdf-parse.js"
    )) as { default?: PdfParseFn } | PdfParseFn;
    const pdfParse: PdfParseFn =
      typeof mod === "function" ? mod : (mod.default as PdfParseFn);

    let pageCounter = 0;
    const parsed = await pdfParse(params.buffer, {
      pagerender: async (pageData) => {
        pageCounter += 1;
        const pageNum =
          typeof pageData.pageIndex === "number"
            ? pageData.pageIndex + 1
            : pageCounter;
        const textContent = await pageData.getTextContent();
        let lastY: number | null = null;
        let out = `\n${PAGE_MARKER_PREFIX}${pageNum}${PAGE_MARKER_SUFFIX}\n`;
        for (const rawItem of textContent.items) {
          const item = rawItem as { str?: string; transform?: number[] };
          const y = item.transform?.[5] ?? null;
          if (lastY !== null && y !== null && Math.abs(lastY - y) > 4) {
            out += "\n";
          } else if (out.length > 0 && !out.endsWith("\n") && !out.endsWith(" ")) {
            out += " ";
          }
          out += item.str ?? "";
          lastY = y;
        }
        return out;
      },
    });

    const pages: ExtractedPage[] = [];
    let totalInjections = 0;
    const markerRegex = new RegExp(
      `${PAGE_MARKER_PREFIX}(\\d+)${PAGE_MARKER_SUFFIX}\\s*([\\s\\S]*?)(?=${PAGE_MARKER_PREFIX}\\d+${PAGE_MARKER_SUFFIX}|$)`,
      "g"
    );

    let match: RegExpExecArray | null;
    while ((match = markerRegex.exec(parsed.text)) !== null) {
      const pageNum = Number(match[1]);
      const rawPageText = match[2] || "";
      const { text, injectionsNeutralized } = sanitizeDocumentText(rawPageText);
      totalInjections += injectionsNeutralized;
      if (text.length > 10) {
        pages.push({ pageNumber: pageNum, text });
      }
    }

    if (pages.length === 0) {
      const { text, injectionsNeutralized } = sanitizeDocumentText(parsed.text);
      totalInjections += injectionsNeutralized;
      if (!text) {
        throw new Error(
          "No selectable text could be extracted from this PDF (it may be a scanned image without OCR)."
        );
      }
      pages.push({ pageNumber: 1, text });
    }

    return {
      title: baseTitle,
      filename: safeFilename,
      mimeType: "application/pdf",
      sourceType: "pdf",
      pageCount: Math.max(parsed.numpages || pages.length, pages.length),
      pages,
      injectionsNeutralized: totalInjections,
      checksumSha256,
      fileSizeBytes: params.buffer.byteLength,
    };
  }

  // 2. DOCX (Word OpenXML)
  if (
    ext === ".docx" ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: params.buffer });
    const { text, injectionsNeutralized } = sanitizeDocumentText(
      result.value || ""
    );
    if (!text) {
      throw new Error("The uploaded DOCX document contains no readable text.");
    }
    const sections = splitMarkdownSections(text);
    const pages = sections.map((sec, idx) => ({
      ...sec,
      pageNumber: idx + 1,
    }));

    return {
      title: baseTitle,
      filename: safeFilename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sourceType: "docx",
      pageCount: pages.length,
      pages,
      injectionsNeutralized,
      checksumSha256,
      fileSizeBytes: params.buffer.byteLength,
    };
  }

  // 3. TXT / Markdown / CSV
  if (
    ext === ".txt" ||
    ext === ".md" ||
    ext === ".markdown" ||
    ext === ".csv" ||
    mime.startsWith("text/")
  ) {
    const rawText = params.buffer.toString("utf8");
    const { text, injectionsNeutralized } = sanitizeDocumentText(rawText);
    if (!text) {
      throw new Error("The uploaded text file contains no readable content.");
    }
    const sections = splitMarkdownSections(text);
    return {
      title: baseTitle,
      filename: safeFilename,
      mimeType: mime || "text/plain",
      sourceType: "txt",
      pageCount: Math.max(1, sections.length),
      pages: sections,
      injectionsNeutralized,
      checksumSha256,
      fileSizeBytes: params.buffer.byteLength,
    };
  }

  throw new Error(
    `Unsupported file type "${ext || mime}". Supported formats: PDF, DOCX, TXT, MD.`
  );
}

export async function parsePublicUrlOrResearchText(params: {
  url?: string;
  text?: string;
  title?: string;
  sourceType?: RagSourceKind;
}): Promise<ParsedDocumentResult> {
  if (params.url) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(params.url);
    } catch {
      throw new Error("Invalid URL format.");
    }
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Only HTTP and HTTPS knowledge URLs are permitted.");
    }
    if (isPrivateOrBlockedHost(parsedUrl.hostname)) {
      throw new Error("Private or internal network URLs are blocked for security.");
    }

    const res = await fetchWithTimeout(parsedUrl.toString(), {
      timeoutMs: 12000,
      retries: 1,
      headers: {
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
      },
    });

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("application/pdf")) {
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const parsed = await parseUploadedDocument({
        buffer,
        filename: path.basename(parsedUrl.pathname) || "research-paper.pdf",
        mimeType: "application/pdf",
        title: params.title,
      });
      return {
        ...parsed,
        sourceType: params.sourceType ?? "research_paper",
        sourceUrl: parsedUrl.toString(),
        domain: parsedUrl.hostname.replace(/^www\./, ""),
      };
    }

    const htmlOrText = await res.text();
    const titleMatch = htmlOrText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const extractedTitle =
      params.title?.trim() ||
      (titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : parsedUrl.hostname);

    const stripped = htmlOrText
      .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, " ")
      .replace(/<\s*style[^>]*>[\s\S]*?<\s*\/\s*style\s*>/gi, " ")
      .replace(/<\s*(nav|footer|aside|header)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
      .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " ");

    const { text, injectionsNeutralized } = sanitizeDocumentText(stripped);
    if (text.length < 60) {
      throw new Error(
        "Insufficient readable knowledge text could be extracted from that URL."
      );
    }

    const checksumSha256 = createHash("sha256").update(text).digest("hex");
    const sections = splitMarkdownSections(text);
    return {
      title: extractedTitle.slice(0, 180),
      filename: parsedUrl.hostname,
      mimeType: "text/plain",
      sourceType: params.sourceType ?? "web_api",
      sourceUrl: parsedUrl.toString(),
      domain: parsedUrl.hostname.replace(/^www\./, ""),
      pageCount: Math.max(1, sections.length),
      pages: sections,
      injectionsNeutralized,
      checksumSha256,
      fileSizeBytes: Buffer.byteLength(text, "utf8"),
    };
  }

  const raw = params.text?.trim() || "";
  if (raw.length < 40) {
    throw new Error("Please provide at least 40 characters of research text.");
  }
  const { text, injectionsNeutralized } = sanitizeDocumentText(raw);
  const checksumSha256 = createHash("sha256").update(text).digest("hex");
  const sections = splitMarkdownSections(text);

  return {
    title: params.title?.trim() || "Research Notes",
    filename: "research-notes.txt",
    mimeType: "text/plain",
    sourceType: params.sourceType ?? "research_paper",
    pageCount: Math.max(1, sections.length),
    pages: sections,
    injectionsNeutralized,
    checksumSha256,
    fileSizeBytes: Buffer.byteLength(text, "utf8"),
  };
}
