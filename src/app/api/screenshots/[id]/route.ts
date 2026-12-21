import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const screenshot = await db.screenshot.findUnique({ where: { id: (await params).id } });
    if (!screenshot) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(screenshot.data, { headers: { "Content-Type": screenshot.mimeType, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return apiError(error); }
}
