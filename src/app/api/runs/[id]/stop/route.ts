import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { cancelRun, endRun } from "@/lib/rate-limit";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const run = await db.testRun.findUnique({ where: { id } });
    if (!run) return NextResponse.json({ error: "Validation run not found." }, { status: 404 });
    if (run.status !== "RUNNING") return NextResponse.json({ id, stopped: false, status: run.status });

    cancelRun(id);
    await db.$transaction([
      db.testPage.updateMany({ where: { runId: id, status: { in: ["PENDING", "RUNNING"] } }, data: { status: "SKIPPED" } }),
      db.testRun.update({ where: { id }, data: { status: "CANCELED", endedAt: new Date() } }),
    ]);
    endRun(id);
    return NextResponse.json({ id, stopped: true, status: "CANCELED" });
  } catch (error) {
    return apiError(error);
  }
}
