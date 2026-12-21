import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { db } from "@/lib/db";
import { presetStores, presetWebsiteId } from "@/lib/store-presets";

export async function POST() {
  try {
    await db.$transaction(async (tx) => {
      await tx.website.upsert({
        where: { id: presetWebsiteId },
        create: { id: presetWebsiteId, name: "Regional stores" },
        update: {},
      });
      await tx.region.createMany({
        data: presetStores.map((store) => ({ ...store, websiteId: presetWebsiteId })),
        skipDuplicates: true,
      });
    });
    return NextResponse.json({ websiteId: presetWebsiteId });
  } catch (error) {
    return apiError(error);
  }
}
