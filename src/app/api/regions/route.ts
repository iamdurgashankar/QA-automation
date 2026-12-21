import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { regionSchema } from "@/validators/schemas";

export async function POST(request: Request) {
  try { return NextResponse.json(await db.region.create({ data: regionSchema.parse(await request.json()) }), { status: 201 }); }
  catch (error) { return apiError(error); }
}
