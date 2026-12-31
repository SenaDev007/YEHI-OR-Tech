// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require("pdfkit") as any;

/**
 * PDF serveur depuis le Markdown (décision DECISIONS #10) — pdfkit, sans
 * navigateur. Logo texte, référence, version, date, pagination. Les diagrammes
 * Mermaid restent en annexe bloc de code (outillage Railway sans Chromium).
 */

type RenderOptions = {
  title: string;
  reference: string;
  version: number;
  date: Date;
  markdown: string;
};

const MARGIN = 56;
const PAGE_W = 595.28; // A4 pt
const PAGE_H = 841.89;
const CONTENT_W = PAGE_W - MARGIN * 2;

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\");
}

/** Transforme un Markdown simple en séquence de blocs typographiés. */
function parseBlocks(md: string): Array<{ type: string; text: string; level?: number }> {
  const blocks: Array<{ type: string; text: string; level?: number }> = [];
  const lines = md.split("\n");
  let inCode = false;
  let codeBuf: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`(.+?)`/g, "$1");
    if (line.trim().startsWith("```")) {
      if (inCode) {
        blocks.push({ type: "code", text: codeBuf.join("\n") });
        codeBuf = [];
        inCode = false;
      } else inCode = true;
      continue;
    }
    if (inCode) { codeBuf.push(raw); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { blocks.push({ type: "h", text: h[2], level: h[1].length }); continue; }
    if (/^\s*[-*]\s+/.test(line)) { blocks.push({ type: "li", text: line.replace(/^\s*[-*]\s+/, "") }); continue; }
    if (/^\s*\|\s*.*\|\s*$/.test(line)) { blocks.push({ type: "table", text: line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()).join("  ·  ") }); continue; }
    if (line.trim() === "") continue;
    blocks.push({ type: "p", text: line });
  }
  if (inCode && codeBuf.length) blocks.push({ type: "code", text: codeBuf.join("\n") });
  return blocks;
}

export function renderPdf(stream: NodeJS.WritableStream, opts: RenderOptions): void {
  const doc = new PDFDocument({ size: "A4", margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }, bufferPages: true });
  doc.pipe(stream);

  // En-tête de la première page
  doc.rect(MARGIN, MARGIN - 16, 26, 26).fill("#C8A04B");
  doc.fill("#0D1117").font("Helvetica-Bold").fontSize(15).text("YEHI OR Tech", MARGIN + 34, MARGIN - 12);
  doc.font("Helvetica").fontSize(8).fillColor("#666");
  doc.text(`Référence ${opts.reference} · Version v${opts.version} · ${opts.date.toLocaleDateString("fr-FR")}`, MARGIN + 34, MARGIN + 4);
  doc.fillColor("#000");

  let y = MARGIN + 34;
  const blocks = parseBlocks(opts.markdown);

  for (const b of blocks) {
    if (b.type === "h") {
      const size = (b.level ?? 3) <= 1 ? 16 : (b.level ?? 3) === 2 ? 13 : 11;
      doc.font("Helvetica-Bold").fontSize(size).fillColor("#0D1117");
      const h = doc.heightOfString(b.text, { width: CONTENT_W });
      if (y + h > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; }
      doc.text(b.text, MARGIN, y, { width: CONTENT_W });
      doc.moveTo(MARGIN, y + h + 4).lineTo(MARGIN + CONTENT_W, y + h + 4).lineWidth(0.7).strokeColor("#C8A04B").stroke();
      doc.lineWidth(1);
      y = y + h + 16;
      doc.font("Helvetica").fontSize(10).fillColor("#000");
    } else if (b.type === "li") {
      doc.font("Helvetica").fontSize(10).fillColor("#000");
      const text = "•  " + b.text;
      const h = doc.heightOfString(text, { width: CONTENT_W - 10 });
      if (y + h > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; }
      doc.text(text, MARGIN + 10, y, { width: CONTENT_W - 10 });
      y += h + 4;
    } else if (b.type === "table") {
      doc.font("Helvetica").fontSize(9).fillColor("#333");
      const h = doc.heightOfString(b.text, { width: CONTENT_W });
      if (y + h > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; }
      doc.text(b.text, MARGIN, y, { width: CONTENT_W });
      y += h + 6;
    } else if (b.type === "code") {
      doc.font("Courier").fontSize(8).fillColor("#333");
      const h = doc.heightOfString(esc(b.text), { width: CONTENT_W - 16 });
      if (y + h + 16 > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; }
      doc.save().rect(MARGIN, y - 2, CONTENT_W, h + 10).fill("#F3F1EA").restore();
      doc.fillColor("#222").text(esc(b.text), MARGIN + 8, y, { width: CONTENT_W - 16 });
      y += h + 16;
    } else {
      doc.font("Helvetica").fontSize(10).fillColor("#000");
      const h = doc.heightOfString(b.text, { width: CONTENT_W });
      if (y + h > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; }
      doc.text(b.text, MARGIN, y, { width: CONTENT_W });
      y += h + 8;
    }
  }

  // Annexe : les blocs Mermaid ont déjà été affichés en code — mention
  doc.font("Helvetica").fontSize(7).fillColor("#999");
  doc.text("Diagrammes Mermaid conservés en annexe code (sans rendu image — décision DECISIONS #10).", MARGIN, PAGE_H - MARGIN + 4);

  // Pagination
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.font("Helvetica").fontSize(8).fillColor("#999");
    doc.text(`Page ${i - range.start + 1} / ${range.count}`, MARGIN, PAGE_H - 34, { width: CONTENT_W, align: "right" });
    doc.text("YEHI OR Tech — Document confidentiel", MARGIN, PAGE_H - 34, { width: CONTENT_W, align: "left" });
  }
  doc.end();
}
