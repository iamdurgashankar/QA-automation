import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { regionSchema } from "@/validators/schemas";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return NextResponse.json(await db.region.update({ where: { id: (await params).id }, data: regionSchema.parse(await request.json()) })); }
  catch (error) { return apiError(error); }
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await db.region.delete({ where: { id: (await params).id } }); return new NextResponse(null, { status: 204 }); }
  catch (error) { return apiError(error); }
}
