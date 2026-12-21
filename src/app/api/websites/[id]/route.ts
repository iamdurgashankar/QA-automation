import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { websiteSchema } from "@/validators/schemas";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return NextResponse.json(await db.website.update({ where: { id: (await params).id }, data: websiteSchema.parse(await request.json()) })); }
  catch (error) { return apiError(error); }
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await db.website.delete({ where: { id: (await params).id } }); return new NextResponse(null, { status: 204 }); }
  catch (error) { return apiError(error); }
}
