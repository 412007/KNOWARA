import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { deleteOwnedDocument } from "@/lib/rag/vectorStore";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const deleted = await deleteOwnedDocument({
      documentId: id,
      userId: user.id,
    });

    if (!deleted) {
      return NextResponse.json(
        { error: "Document not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[Knowora /api/v1/documents/[id] DELETE error]", err);
    return NextResponse.json(
      { error: "Unable to delete document." },
      { status: 500 }
    );
  }
}
