import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { websiteSchema } from "@/validators/schemas";

export async function GET() {
  try { return NextResponse.json(await db.website.findMany({ include: { regions: { orderBy: { name: "asc" } } }, orderBy: { name: "asc" } })); }
  catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try { return NextResponse.json(await db.website.create({ data: websiteSchema.parse(await request.json()) }), { status: 201 }); }
  catch (error) { return apiError(error); }
}
