import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export function apiError(error: unknown) {
  if (error instanceof ZodError) return NextResponse.json({ error: error.issues.map((issue) => issue.message).join(" ") }, { status: 400 });
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return NextResponse.json({ error: "That value already exists." }, { status: 409 });
    if (error.code === "P2025") return NextResponse.json({ error: "Record not found." }, { status: 404 });
    if (error.code === "P2003") return NextResponse.json({ error: "This record is referenced by validation history and cannot be deleted." }, { status: 409 });
  }
  console.error(error);
  return NextResponse.json({ error: "The operation failed. Check server logs and database connectivity." }, { status: 500 });
}
