import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ preferences: null, authenticated: false });
  }
  return NextResponse.json({
    preferences: user.preferences,
    authenticated: true,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Google to save preferences." },
      { status: 401 }
    );
  }
  const body = await req.json();

  const defaultMode =
    body?.defaultMode === "short" ||
    body?.defaultMode === "detailed" ||
    body?.defaultMode === "expert"
      ? body.defaultMode
      : undefined;

  const readingLevel =
    body?.readingLevel === "simple" || body?.readingLevel === "advanced"
      ? body.readingLevel
      : undefined;

  const theme =
    body?.theme === "system" ||
    body?.theme === "light" ||
    body?.theme === "dark"
      ? body.theme
      : undefined;

  const favoriteCategories = Array.isArray(body?.favoriteCategories)
    ? JSON.stringify(body.favoriteCategories.map(String))
    : undefined;

  const prefs = await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: {
      ...(defaultMode ? { defaultMode } : {}),
      ...(readingLevel ? { readingLevel } : {}),
      ...(theme ? { theme } : {}),
      ...(favoriteCategories !== undefined ? { favoriteCategories } : {}),
    },
    create: {
      userId: user.id,
      defaultMode: defaultMode ?? "detailed",
      readingLevel: readingLevel ?? "simple",
      theme: theme ?? "system",
      favoriteCategories: favoriteCategories ?? "[]",
    },
  });

  return NextResponse.json({ preferences: prefs });
}
