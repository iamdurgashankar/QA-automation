import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api";
import { activeRun, allowRequest, attachRun, beginRun, endRun } from "@/lib/rate-limit";
import { withValidationBrowser, validatePage } from "@/services/validation";
import { runSchema } from "@/validators/schemas";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET() {
  return NextResponse.json({ run: activeRun() });
}

export async function POST(request: Request) {
  if (!allowRequest("local")) return NextResponse.json({ error: "Rate limit exceeded. Try again in a minute." }, { status: 429 });
  if (!beginRun()) return NextResponse.json({ error: "A validation is already running. Please wait." }, { status: 429 });
  let runId: string | undefined;
  let handedOff = false;
  try {
    const body = await request.text();
    if (body.length > 100000) return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    const input = runSchema.parse(JSON.parse(body));
    const regions = await db.region.findMany({ where: { websiteId: input.websiteId, id: { in: input.pages.map((page) => page.regionId) }, active: true } });
    const byId = new Map(regions.map((region) => [region.id, region]));
    if (input.pages.some((page) => !byId.has(page.regionId))) return NextResponse.json({ error: "All pages must belong to active regions of the selected website." }, { status: 400 });
    const run = await db.testRun.create({
      data: {
        websiteId: input.websiteId,
        status: "RUNNING",
        pages: {
          create: input.pages.map((page) => ({
            regionId: page.regionId,
            regionName: byId.get(page.regionId)!.name,
            slug: page.slug,
            requestedUrl: page.url,
            status: "PENDING",
          })),
        },
      },
      include: { pages: true },
    });
    runId = run.id;
    const signal = attachRun(run.id);
    void executeRun(run.id, run.pages, input.sectionCode, input.expectedText, signal);
    handedOff = true;
    runId = undefined;
    return NextResponse.json({ id: run.id }, { status: 202 });
  } catch (error) {
    if (runId) {
      try { await db.testRun.update({ where: { id: runId }, data: { status: "FAILED", endedAt: new Date() } }); }
      catch (updateError) { console.error("Could not update failed run:", updateError); }
    }
    return apiError(error);
  } finally { if (!handedOff) endRun(runId); }
}

async function executeRun(runId: string, pages: { id: string; requestedUrl: string }[], sectionCode?: string, expectedText?: string, signal?: AbortSignal) {
  try {
    await withValidationBrowser(async (context) => {
      for (const page of pages) {
        if (signal?.aborted) return;
        await db.testPage.update({ where: { id: page.id }, data: { status: "RUNNING" } });
        const result = await validatePage(context, page.requestedUrl, sectionCode, expectedText);
        if (signal?.aborted) return;
        await db.testPage.update({
          where: { id: page.id },
          data: {
            finalUrl: result.finalUrl, httpStatus: result.httpStatus,
            redirectStatus: result.redirectStatus, title: result.title, h1: result.h1,
            loadTimeMs: result.loadTimeMs, sectionContent: result.sectionContent, status: result.status,
            issues: { create: result.issues },
            ...(result.screenshot || result.sectionScreenshot ? {
              screenshots: {
                create: [
                  ...(result.screenshot ? [{ kind: "FULL_PAGE", mimeType: "image/png", data: new Uint8Array(result.screenshot) }] : []),
                  ...(result.sectionScreenshot ? [{ kind: "SECTION", mimeType: "image/png", data: new Uint8Array(result.sectionScreenshot) }] : []),
                ],
              },
            } : {}),
          },
        });
      }
    }, signal);
    if (!signal?.aborted) await db.testRun.update({ where: { id: runId }, data: { status: "COMPLETED", endedAt: new Date() } });
  } catch (error) {
    if (signal?.aborted) return;
    console.error(`Background validation ${runId} failed:`, error);
    try { await db.testRun.update({ where: { id: runId }, data: { status: "FAILED", endedAt: new Date() } }); }
    catch (updateError) { console.error("Could not update failed run:", updateError); }
  } finally { endRun(runId); }
}
