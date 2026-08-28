// Utility helpers shared across pages
import { toast } from "sonner";

export const HISTORY_KEY = "vidya_history_v1";
export const MAX_HISTORY = 12;

export const ACCEPTED_MIME = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export function readHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function pushHistory(item) {
  const list = readHistory();
  const slim = {
    id: item.id,
    filename: item.filename,
    created_at: item.created_at,
    confidence: item.confidence,
    readable: item.readable,
    sanskrit: (item.sanskrit || "").slice(0, 240),
  };
  const next = [slim, ...list.filter((x) => x.id !== item.id)].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function clearLocalHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

export function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function buildTextDump(result) {
  const parts = [];
  (result.pages || []).forEach((p) => {
    if (result.pages.length > 1) parts.push(`--- Page ${p.page_number} ---`);
    if (p.sanskrit) parts.push(p.sanskrit);
    if (p.iast) parts.push(`\nIAST:\n${p.iast}`);
    if (p.english) parts.push(`\nEnglish:\n${p.english}`);
    parts.push("");
  });
  if (result.summary) parts.push(`\n=== Summary ===\n${result.summary}`);
  return parts.join("\n");
}

export function downloadPdf(result) {
  const win = window.open("", "_blank", "width=800,height=1000");
  if (!win) {
    toast.error("Popup blocked. Please allow popups to download PDF.");
    return;
  }
  const style = `
    <style>
      @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400;600&family=Tiro+Devanagari+Sanskrit&family=Cormorant+Garamond:wght@500;700&display=swap');
      * { box-sizing: border-box; }
      body { font-family: 'EB Garamond', serif; color:#2C2A28; background:#F6F4EE; padding: 48px; }
      h1 { font-family:'Cormorant Garamond', serif; font-weight:600; font-size: 32px; margin: 0 0 4px; }
      .meta { color:#78726A; font-size: 12px; letter-spacing:.08em; text-transform:uppercase; margin-bottom: 24px; }
      h2 { font-family:'Cormorant Garamond', serif; font-weight:600; font-size: 22px; margin: 24px 0 6px; }
      h3 { font-family:'Cormorant Garamond', serif; font-weight:500; font-size: 15px; margin: 18px 0 4px; color:#78726A; text-transform:uppercase; letter-spacing:0.14em; }
      .sanskrit { font-family:'Tiro Devanagari Sanskrit', serif; font-size: 18px; line-height: 2; white-space: pre-wrap; }
      .iast { font-style: italic; font-size: 15px; line-height: 1.7; white-space: pre-wrap; color:#4a4642; }
      .english { font-size: 17px; line-height: 1.75; white-space: pre-wrap; }
      .summary { font-size: 16px; line-height: 1.75; padding: 16px; border-left: 3px solid #B25E29; background: #EBE7DD; }
      hr { border: none; border-top: 1px solid #D8D2C4; margin: 20px 0; }
      .page { page-break-after: always; }
    </style>`;
  const pagesHtml = (result.pages || [])
    .map(
      (p) => `
      <div class="page">
        <h2>${result.pages.length > 1 ? `Page ${p.page_number}` : "Manuscript"}</h2>
        <h3>Sanskrit · Devanagari</h3>
        <div class="sanskrit">${escapeHtml(p.sanskrit || "—")}</div>
        ${p.iast ? `<h3>IAST · Roman</h3><div class="iast">${escapeHtml(p.iast)}</div>` : ""}
        ${p.english ? `<h3>English</h3><div class="english">${escapeHtml(p.english)}</div>` : ""}
      </div>`,
    )
    .join("");
  const summaryHtml = result.summary
    ? `<h2>Summary</h2><div class="summary">${escapeHtml(result.summary)}</div>`
    : "";
  win.document.write(`<!doctype html><html><head><title>${escapeHtml(result.filename)}</title>${style}</head><body>
    <h1>Vidyā — Manuscript Extraction</h1>
    <div class="meta">${escapeHtml(result.filename)} · ${new Date().toLocaleString()}</div>
    <hr />
    ${pagesHtml}
    ${summaryHtml}
    <script>window.onload = () => { setTimeout(() => window.print(), 400); };</script>
  </body></html>`);
  win.document.close();
}

export function normalizeResult(data) {
  if (Array.isArray(data.pages) && data.pages.length > 0) return data;
  return {
    ...data,
    pages: [
      {
        page_number: 1,
        sanskrit: data.sanskrit || "",
        iast: data.iast || "",
        english: data.english || "",
        confidence: data.confidence || 0,
        notes: data.notes || "",
        image_data_url: data.previewDataUrl || data.image_data_url || "",
      },
    ],
  };
}

export function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso || "";
  }
}
