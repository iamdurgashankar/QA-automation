ALTER TABLE "TestPage" ADD COLUMN "sectionContent" TEXT;

ALTER TABLE "Screenshot" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'FULL_PAGE';
DROP INDEX "Screenshot_pageId_key";
CREATE UNIQUE INDEX "Screenshot_pageId_kind_key" ON "Screenshot"("pageId", "kind");
