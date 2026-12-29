import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

export async function GET() {
  return NextResponse.json({
    serverFallbackConfigured: Boolean(
      process.env.OPENAI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim()
    ),
    providers: {
      openaiWhisper: Boolean(process.env.OPENAI_API_KEY?.trim()),
      geminiAudio: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
  });
}

/**
 * Server-side speech-to-text fallback when browser SpeechRecognition is unavailable.
 * Processes audio strictly in memory (never saved to disk) and requires an authorized
 * OPENAI_API_KEY or GEMINI_API_KEY in .env.
 */
export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`voice-stt:${ip}`, 12, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many voice transcription requests. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!openaiKey && !geminiKey) {
      return NextResponse.json(
        {
          error:
            "Browser SpeechRecognition is unavailable and server-side transcription requires OPENAI_API_KEY or GEMINI_API_KEY in .env.",
        },
        { status: 503 }
      );
    }

    const formData = await req.formData();
    const audioFile = formData.get("audio");
    const language = (formData.get("language")?.toString() || "en-IN").trim();

    if (!(audioFile instanceof File) || audioFile.size === 0) {
      return NextResponse.json(
        { error: "No audio recording received." },
        { status: 400 }
      );
    }

    if (audioFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Audio clip exceeds 10 MB limit." },
        { status: 413 }
      );
    }

    // 1. OpenAI Whisper transcription
    if (openaiKey) {
      const whisperForm = new FormData();
      whisperForm.append("file", audioFile, audioFile.name || "speech.webm");
      whisperForm.append("model", "whisper-1");
      const isoLang = language.split("-")[0];
      if (isoLang && isoLang.length === 2) {
        whisperForm.append("language", isoLang);
      }

      const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: whisperForm,
      });

      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        const transcript = data.text?.trim() || "";
        if (!transcript) {
          return NextResponse.json(
            { error: "No speech detected in the audio clip." },
            { status: 422 }
          );
        }
        return NextResponse.json({
          transcript,
          provider: "OpenAI Whisper",
          language,
        });
      }
    }

    // 2. Gemini Multimodal Audio transcription
    if (geminiKey) {
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
      const arrayBuf = await audioFile.arrayBuffer();
      const base64Audio = Buffer.from(arrayBuf).toString("base64");
      const mimeType = audioFile.type || "audio/webm";

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Transcribe the spoken question in ${language} accurately. Return ONLY the transcribed text with no commentary or quotes. If there is no intelligible speech, return EMPTY.`,
                },
                {
                  inlineData: {
                    mimeType,
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const raw =
          data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        if (!raw || raw.toUpperCase() === "EMPTY") {
          return NextResponse.json(
            { error: "No speech detected in the audio clip." },
            { status: 422 }
          );
        }
        return NextResponse.json({
          transcript: raw,
          provider: `Gemini (${model})`,
          language,
        });
      }
    }

    return NextResponse.json(
      { error: "Speech transcription provider failed to transcribe audio." },
      { status: 502 }
    );
  } catch (err) {
    console.error("[Knowora /api/v1/voice/transcribe error]", err);
    return NextResponse.json(
      { error: "Unable to process voice transcription." },
      { status: 500 }
    );
  }
}
