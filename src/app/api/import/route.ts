import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get("content-length"));
    if (!length || length > 2_100_000) return NextResponse.json({ error: "File must be no larger than 2 MB." }, { status: 413 });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size > 2_000_000) return NextResponse.json({ error: "Choose a CSV or XLSX file under 2 MB." }, { status: 400 });
    const name = file.name.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let rows: string[];
    if (name.endsWith(".csv")) {
      const parsed = parse(buffer.toString("utf8"), { skip_empty_lines: true, relax_column_count: true, bom: true, max_record_size: 4096 }) as string[][];
      rows = parsed.map((row) => row[0] ?? "");
    } else if (name.endsWith(".xlsx")) {
      // Check the ZIP's advertised uncompressed size before ExcelJS expands it.
      const { default: yauzl } = await import("yauzl");
      await new Promise<void>((resolve, reject) => {
        yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
          if (error || !zip) return reject(new Error("Invalid XLSX file."));
          let total = 0;
          let entries = 0;
          zip.readEntry();
          zip.on("entry", (entry) => {
            total += entry.uncompressedSize;
            entries++;
            if (total > 20_000_000 || entries > 1000) { zip.close(); reject(new Error("XLSX expands beyond the allowed size.")); }
            else zip.readEntry();
          });
          zip.on("end", resolve);
          zip.on("error", reject);
        });
      });
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet || sheet.rowCount > 5000) return NextResponse.json({ error: "The first worksheet must contain at most 5,000 rows." }, { status: 400 });
      rows = [];
      sheet.eachRow((row) => { rows.push(row.getCell(1).text); });
    } else return NextResponse.json({ error: "Only CSV and XLSX files are supported." }, { status: 400 });
    if (rows.length > 5000) return NextResponse.json({ error: "The file must contain at most 5,000 rows." }, { status: 400 });
    if (rows[0]?.trim().toLowerCase() === "slug") rows.shift();
    return NextResponse.json({ slugs: rows.map((row) => row.trim()).filter(Boolean) });
  } catch (error) {
    console.error("Import failed:", error);
    return NextResponse.json({ error: "Could not read the file. Ensure it is a valid CSV or XLSX within the size limits." }, { status: 400 });
  }
}
