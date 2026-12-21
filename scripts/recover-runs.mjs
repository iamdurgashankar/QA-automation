import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

try {
  const running = await db.testRun.findMany({ where: { status: "RUNNING" }, select: { id: true } });
  if (running.length) {
    const ids = running.map((run) => run.id);
    await db.$transaction([
      db.testPage.updateMany({ where: { runId: { in: ids }, status: { in: ["PENDING", "RUNNING"] } }, data: { status: "SKIPPED" } }),
      db.testRun.updateMany({ where: { id: { in: ids } }, data: { status: "CANCELED", endedAt: new Date() } }),
    ]);
    console.log(`Recovered ${running.length} interrupted validation run(s).`);
  }
} finally {
  await db.$disconnect();
}
