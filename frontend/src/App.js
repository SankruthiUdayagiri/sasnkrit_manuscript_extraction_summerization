import { useEffect, useState, useRef, useCallback } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  Feather,
  ScrollText,
  Upload,
  Loader2,
  FileDown,
  ClipboardCopy,
  Trash2,
  BookOpen,
  Languages,
  X,
  History,
  Sparkles,
  Info,
  Gauge,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const HISTORY_KEY = "vidya_history_v1";
const MAX_HISTORY = 12;

const ACCEPTED_MIME = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
];

function readHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function pushHistory(item) {
  const list = readHistory();
  const next = [item, ...list].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Quota exceeded — drop the largest previews and retry
    const trimmed = next.map((it) => ({ ...it, previewDataUrl: "" }));
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
      return trimmed;
    } catch {
      /* give up silently */
    }
  }
  return next;
}

function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

function downloadText(filename, text) {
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

function downloadPdf(filename, sanskrit, english) {
  // Print-to-PDF via a hidden window (no library needed)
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
      h2 { font-family:'Cormorant Garamond', serif; font-weight:600; font-size: 20px; margin: 32px 0 8px; }
      .sanskrit { font-family:'Tiro Devanagari Sanskrit', serif; font-size: 18px; line-height: 2; white-space: pre-wrap; }
      .english { font-size: 17px; line-height: 1.75; white-space: pre-wrap; }
      hr { border: none; border-top: 1px solid #D8D2C4; margin: 24px 0; }
    </style>`;
  win.document.write(`<!doctype html><html><head><title>${filename}</title>${style}</head><body>
    <h1>Vidyā — Manuscript Extraction</h1>
    <div class="meta">${filename} · ${new Date().toLocaleString()}</div>
    <hr />
    <h2>Sanskrit (Devanagari)</h2>
    <div class="sanskrit">${escapeHtml(sanskrit || "—")}</div>
    ${english ? `<hr /><h2>English Translation</h2><div class="english">${escapeHtml(english)}</div>` : ""}
    <script>window.onload = () => { setTimeout(() => window.print(), 300); };</script>
  </body></html>`);
  win.document.close();
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// Read a File as data URL
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Downscale an image file to a smaller JPEG data URL for storing in history
async function makeImageThumbnail(file, maxDim = 900, quality = 0.72) {
  const dataUrl = await fileToDataUrl(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      try {
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function Header() {
  return (
    <header className="relative z-10 border-b border-border/70 backdrop-blur-sm bg-background/70 sticky top-0">
      <div className="max-w-7xl mx-auto px-6 md:px-10 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3" data-testid="brand">
          <Feather strokeWidth={1.25} className="w-5 h-5 text-primary" />
          <div className="font-display text-2xl tracking-tight leading-none">
            Vidyā
          </div>
          <span className="font-ui text-[10px] uppercase tracking-[0.24em] text-muted-foreground ml-2 hidden sm:inline">
            Sanskrit · OCR · Translation
          </span>
        </div>
        <a
          href="#workspace"
          data-testid="header-cta"
          className="font-ui text-xs uppercase tracking-[0.2em] text-foreground/80 hover:text-primary transition-colors"
        >
          Begin →
        </a>
      </div>
    </header>
  );
}

function Hero({ onStart }) {
  return (
    <section className="relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-6 md:px-10 pt-16 md:pt-24 pb-14 md:pb-20 grid md:grid-cols-12 gap-10 items-end">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
          className="md:col-span-7"
        >
          <div className="font-ui text-[11px] uppercase tracking-[0.32em] text-muted-foreground mb-6 flex items-center gap-3">
            <span className="inline-block w-6 h-px bg-border" />
            An instrument for scholars
          </div>
          <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl leading-[1.02] tracking-tight text-foreground">
            Read the <span className="italic text-primary">Devanagari.</span>
            <br />
            Understand the <span className="italic">Sanskrit.</span>
          </h1>
          <p className="mt-8 font-serif text-lg md:text-xl text-foreground/80 max-w-xl leading-relaxed">
            Upload a manuscript photograph or PDF. Vidyā extracts the original
            Sanskrit in Devanagari script and, on your command, translates it
            faithfully into English — powered by Gemini 3 Flash.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button
              size="lg"
              onClick={onStart}
              data-testid="hero-start-btn"
              className="rounded-sm px-7 py-6 font-ui uppercase tracking-[0.18em] text-xs"
            >
              <Upload strokeWidth={1.5} className="w-4 h-4 mr-2" />
              Upload Manuscript
            </Button>
            <a
              href="#how"
              data-testid="hero-how-link"
              className="font-ui text-xs uppercase tracking-[0.22em] text-foreground/70 hover:text-primary transition-colors underline underline-offset-[6px] decoration-border"
            >
              How it works
            </a>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 1.0, delay: 0.15, ease: "easeOut" }}
          className="md:col-span-5 relative"
        >
          <div className="relative border border-border paper-card overflow-hidden">
            <img
              src="https://images.pexels.com/photos/15235034/pexels-photo-15235034.jpeg?auto=compress&cs=tinysrgb&w=1200"
              alt="Ancient manuscript in hand"
              className="w-full h-[380px] md:h-[460px] object-cover"
              loading="lazy"
            />
            <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_bottom,transparent_40%,rgba(44,42,40,0.35))]" />
            <div className="absolute bottom-0 left-0 right-0 px-5 py-4 border-t border-border bg-card/85 backdrop-blur-sm">
              <div className="font-ui text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                Folio · circa 12th c.
              </div>
              <div className="font-display text-lg italic">
                “यत्र नार्यस्तु पूज्यन्ते…”
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <div className="max-w-7xl mx-auto px-6 md:px-10">
        <div className="ink-rule" />
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    {
      n: "I",
      title: "Upload",
      body: "Drop a photograph, scan, or PDF of your Sanskrit manuscript. JPG, PNG, WEBP or PDF.",
      icon: Upload,
    },
    {
      n: "II",
      title: "Extract",
      body: "Vidyā reads the folio and returns clean Devanagari text — line by line, preserving the flow.",
      icon: ScrollText,
    },
    {
      n: "III",
      title: "Translate",
      body: "Toggle translation to receive a faithful English rendering alongside the original.",
      icon: Languages,
    },
  ];
  return (
    <section id="how" className="max-w-7xl mx-auto px-6 md:px-10 py-20">
      <div className="grid md:grid-cols-12 gap-10">
        <div className="md:col-span-4">
          <div className="font-ui text-[11px] uppercase tracking-[0.32em] text-muted-foreground mb-4">
            The Method
          </div>
          <h2 className="font-display text-4xl md:text-5xl tracking-tight">
            Three deliberate motions.
          </h2>
        </div>
        <div className="md:col-span-8 grid md:grid-cols-3 gap-6">
          {steps.map((s, i) => (
            <motion.div
              key={s.n}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.7, delay: i * 0.12 }}
              className="paper-card p-7"
              data-testid={`how-step-${s.n.toLowerCase()}`}
            >
              <div className="flex items-center justify-between mb-6">
                <div className="font-display text-2xl italic text-primary">
                  {s.n}
                </div>
                <s.icon strokeWidth={1.25} className="w-5 h-5 text-foreground/70" />
              </div>
              <div className="font-display text-2xl mb-2">{s.title}</div>
              <p className="font-serif text-foreground/75 leading-relaxed">
                {s.body}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Dropzone({ onFile, disabled }) {
  const inputRef = useRef(null);
  const [active, setActive] = useState(false);

  const validate = (f) => {
    if (!f) return false;
    if (!ACCEPTED_MIME.includes(f.type)) {
      toast.error("Unsupported file. Use JPG, PNG, WEBP or PDF.");
      return false;
    }
    if (f.size > 20 * 1024 * 1024) {
      toast.error("File too large. Maximum 20MB.");
      return false;
    }
    return true;
  };

  const onDrop = (e) => {
    e.preventDefault();
    setActive(false);
    if (disabled) return;
    const f = e.dataTransfer.files?.[0];
    if (validate(f)) onFile(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={onDrop}
      className={`relative border border-dashed transition-colors ${
        active ? "drop-active" : "border-border bg-card"
      } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
      data-testid="upload-dropzone"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        data-testid="file-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (validate(f)) onFile(f);
          e.target.value = "";
        }}
      />
      <div className="p-10 md:p-16 text-center flex flex-col items-center gap-5">
        <ScrollText strokeWidth={1.25} className="w-10 h-10 text-primary" />
        <div>
          <div className="font-display text-3xl md:text-4xl">
            Place your manuscript here.
          </div>
          <div className="font-serif text-foreground/70 mt-2">
            Drag a folio into the frame, or choose from your device.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 justify-center">
          <Button
            onClick={() => inputRef.current?.click()}
            data-testid="choose-file-btn"
            className="rounded-sm font-ui uppercase tracking-[0.18em] text-[11px] px-6 py-5"
          >
            Choose file
          </Button>
          <span className="font-ui text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
            JPG · PNG · WEBP · PDF · up to 20MB
          </span>
        </div>
      </div>
    </div>
  );
}

function ResultPanels({ result, onCopy, onDownloadTxt, onDownloadPdf, onClear }) {
  const isImage = result.previewMime && result.previewMime.startsWith("image/");
  const hasPreview = Boolean(result.previewDataUrl);
  const conf = typeof result.confidence === "number" ? result.confidence : 0;
  const confTone =
    conf >= 80 ? "text-emerald-700" : conf >= 55 ? "text-amber-700" : "text-destructive";

  return (
    <div className="paper-card">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-wrap gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BookOpen strokeWidth={1.25} className="w-4 h-4 text-primary shrink-0" />
          <div className="font-display text-xl truncate">{result.filename}</div>
          <span className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground hidden md:inline">
            {new Date(result.created_at).toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="paper-card px-3 py-1.5 flex items-center gap-2"
            data-testid="confidence-badge"
            title={result.notes || "OCR confidence"}
          >
            <Gauge strokeWidth={1.5} className={`w-3.5 h-3.5 ${confTone}`} />
            <span className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              OCR
            </span>
            <span className={`font-display text-lg leading-none ${confTone}`}>
              {conf}
            </span>
            <span className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              /100
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            data-testid="download-txt-btn"
            onClick={onDownloadTxt}
            className="rounded-sm font-ui text-[10px] uppercase tracking-[0.2em]"
          >
            <FileDown strokeWidth={1.5} className="w-3.5 h-3.5 mr-1.5" />
            .txt
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-testid="download-pdf-btn"
            onClick={onDownloadPdf}
            className="rounded-sm font-ui text-[10px] uppercase tracking-[0.2em]"
          >
            <FileDown strokeWidth={1.5} className="w-3.5 h-3.5 mr-1.5" />
            PDF
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-testid="close-result-btn"
            onClick={onClear}
            className="rounded-sm"
            aria-label="Close"
          >
            <X strokeWidth={1.5} className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {result.notes && (
        <div className="px-6 py-2.5 border-b border-border bg-muted/40 font-ui text-[11px] uppercase tracking-[0.2em] text-muted-foreground flex items-center gap-2">
          <Info strokeWidth={1.5} className="w-3.5 h-3.5" />
          <span className="normal-case tracking-normal font-serif text-sm text-foreground/75 italic">
            {result.notes}
          </span>
        </div>
      )}

      <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
        <div className="p-6 md:p-8" data-testid="manuscript-panel">
          <div className="flex items-center justify-between mb-4">
            <div className="font-ui text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              Folio · Original
            </div>
            {hasPreview && isImage && (
              <a
                href={result.previewDataUrl}
                target="_blank"
                rel="noreferrer"
                data-testid="open-original-link"
                className="font-ui text-[10px] uppercase tracking-[0.22em] text-foreground/70 hover:text-primary transition-colors"
              >
                Open full ↗
              </a>
            )}
          </div>
          {hasPreview && isImage ? (
            <div className="border border-border overflow-hidden bg-muted/30">
              <img
                src={result.previewDataUrl}
                alt="manuscript"
                className="w-full h-auto max-h-[520px] object-contain bg-[hsl(var(--muted))]"
                data-testid="manuscript-image"
              />
            </div>
          ) : (
            <div className="border border-border p-10 flex flex-col items-center gap-3 bg-muted/40 min-h-[220px] justify-center">
              <ScrollText strokeWidth={1.25} className="w-8 h-8 text-primary" />
              <div className="font-display text-lg text-center">
                {result.filename}
              </div>
              <div className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground text-center">
                {result.previewMime === "application/pdf"
                  ? "PDF document"
                  : "Preview unavailable"}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 md:p-8" data-testid="sanskrit-panel">
          <div className="flex items-center justify-between mb-4">
            <div className="font-ui text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              Sanskrit · Devanagari
            </div>
            <button
              onClick={() => onCopy(result.sanskrit, "Sanskrit")}
              data-testid="copy-sanskrit-btn"
              className="font-ui text-[10px] uppercase tracking-[0.22em] text-foreground/70 hover:text-primary transition-colors inline-flex items-center gap-1.5"
            >
              <ClipboardCopy strokeWidth={1.5} className="w-3.5 h-3.5" />
              Copy
            </button>
          </div>
          <div className="sanskrit-body whitespace-pre-wrap text-foreground">
            {result.sanskrit || (
              <span className="text-muted-foreground italic">
                No Devanagari detected.
              </span>
            )}
          </div>
        </div>

        <div className="p-6 md:p-8" data-testid="english-panel">
          <div className="flex items-center justify-between mb-4">
            <div className="font-ui text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              English · Translation
            </div>
            {result.english && (
              <button
                onClick={() => onCopy(result.english, "English")}
                data-testid="copy-english-btn"
                className="font-ui text-[10px] uppercase tracking-[0.22em] text-foreground/70 hover:text-primary transition-colors inline-flex items-center gap-1.5"
              >
                <ClipboardCopy strokeWidth={1.5} className="w-3.5 h-3.5" />
                Copy
              </button>
            )}
          </div>
          <div className="font-serif text-lg leading-relaxed whitespace-pre-wrap text-foreground">
            {result.english ? (
              result.english
            ) : (
              <span className="text-muted-foreground italic">
                Translation not requested. Toggle it on and re-upload, or use
                the Translate button below.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function HistoryStrip({ items, onOpen, onClear }) {
  if (!items.length) return null;
  return (
    <div className="paper-card mt-10">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <History strokeWidth={1.25} className="w-4 h-4 text-primary" />
          <div className="font-display text-xl">Recent readings</div>
          <span className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground ml-2">
            saved locally
          </span>
        </div>
        <button
          onClick={onClear}
          data-testid="clear-history-btn"
          className="font-ui text-[10px] uppercase tracking-[0.22em] text-foreground/70 hover:text-destructive transition-colors inline-flex items-center gap-1.5"
        >
          <Trash2 strokeWidth={1.5} className="w-3.5 h-3.5" />
          Clear
        </button>
      </div>
      <ul className="divide-y divide-border">
        {items.map((it) => (
          <li
            key={it.id}
            className="px-6 py-4 flex items-center justify-between hover:bg-muted/60 transition-colors cursor-pointer"
            onClick={() => onOpen(it)}
            data-testid="history-item"
          >
            <div className="flex-1 min-w-0">
              <div className="font-display text-lg truncate">{it.filename}</div>
              <div className="font-sanskrit text-foreground/70 truncate mt-1 text-base">
                {(it.sanskrit || "").slice(0, 80) || "—"}
              </div>
            </div>
            <div className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground ml-6 shrink-0">
              {new Date(it.created_at).toLocaleDateString()}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Workspace() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [translate, setTranslate] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(() => readHistory());
  const [translating, setTranslating] = useState(false);
  const workspaceRef = useRef(null);

  const scrollHere = useCallback(() => {
    workspaceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(null);
  }, [file]);

  const handleFile = (f) => {
    setFile(f);
    setResult(null);
  };

  const submit = async () => {
    if (!file) return;
    setLoading(true);

    // Prepare a lightweight preview for result + history
    let previewDataUrl = "";
    try {
      if (file.type.startsWith("image/")) {
        previewDataUrl = await makeImageThumbnail(file);
      }
    } catch {
      previewDataUrl = "";
    }

    const form = new FormData();
    form.append("file", file);
    form.append("translate", translate ? "true" : "false");
    try {
      const { data } = await axios.post(`${API}/extract`, form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 180000,
      });
      const enriched = {
        ...data,
        previewDataUrl,
        previewMime: file.type,
      };
      setResult(enriched);
      const hist = pushHistory(enriched);
      setHistory(hist);
      toast.success("Manuscript read successfully.");
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Extraction failed. Please try again.";
      toast.error(String(msg));
    } finally {
      setLoading(false);
    }
  };

  const translateOnly = async () => {
    if (!result?.sanskrit) return;
    setTranslating(true);
    try {
      const { data } = await axios.post(`${API}/translate`, {
        sanskrit: result.sanskrit,
      });
      const updated = { ...result, english: data.english, translated: true };
      setResult(updated);
      const hist = pushHistory(updated);
      setHistory(hist);
      toast.success("Translation complete.");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Translation failed.");
    } finally {
      setTranslating(false);
    }
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text || "");
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Copy failed.");
    }
  };

  return (
    <section
      id="workspace"
      ref={workspaceRef}
      className="max-w-7xl mx-auto px-6 md:px-10 py-16"
    >
      <div className="grid md:grid-cols-12 gap-8 items-end mb-8">
        <div className="md:col-span-8">
          <div className="font-ui text-[11px] uppercase tracking-[0.32em] text-muted-foreground mb-4">
            The Reading Desk
          </div>
          <h2 className="font-display text-4xl md:text-5xl tracking-tight">
            Bring a folio to the light.
          </h2>
        </div>
        <div className="md:col-span-4 flex md:justify-end items-center gap-4">
          <Label
            htmlFor="translate-toggle"
            className="font-ui text-[11px] uppercase tracking-[0.22em] text-foreground/80 cursor-pointer flex items-center gap-2"
          >
            <Languages strokeWidth={1.5} className="w-4 h-4" />
            Translate to English
          </Label>
          <Switch
            id="translate-toggle"
            checked={translate}
            onCheckedChange={setTranslate}
            data-testid="translate-toggle"
          />
        </div>
      </div>

      {!file && !result && (
        <Dropzone onFile={handleFile} disabled={loading} />
      )}

      {file && !result && (
        <div className="paper-card p-6 md:p-8" data-testid="staged-file">
          <div className="grid md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5">
              {preview ? (
                <img
                  src={preview}
                  alt="preview"
                  className="w-full h-auto border border-border"
                />
              ) : (
                <div className="border border-border p-10 flex flex-col items-center gap-3 bg-muted/40">
                  <ScrollText strokeWidth={1.25} className="w-8 h-8 text-primary" />
                  <div className="font-display text-xl text-center">
                    {file.name}
                  </div>
                  <div className="font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                    PDF · {(file.size / 1024 / 1024).toFixed(2)} MB
                  </div>
                </div>
              )}
            </div>
            <div className="md:col-span-7">
              <div className="font-display text-3xl leading-tight">
                Ready to be read.
              </div>
              <p className="font-serif text-foreground/75 mt-3 leading-relaxed">
                Vidyā will inspect{" "}
                <span className="italic text-foreground">{file.name}</span> and
                return the Devanagari text
                {translate ? " with an English translation" : ""}.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button
                  onClick={submit}
                  disabled={loading}
                  data-testid="extract-btn"
                  className="rounded-sm font-ui uppercase tracking-[0.18em] text-[11px] px-6 py-5"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Reading…
                    </>
                  ) : (
                    <>
                      <Sparkles strokeWidth={1.5} className="w-4 h-4 mr-2" />
                      Extract
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setFile(null);
                    scrollHere();
                  }}
                  disabled={loading}
                  data-testid="cancel-file-btn"
                  className="rounded-sm font-ui uppercase tracking-[0.18em] text-[11px] px-6 py-5"
                >
                  Choose another
                </Button>
              </div>
              <div className="mt-6 font-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground inline-flex items-center gap-2">
                <Info strokeWidth={1.5} className="w-3.5 h-3.5" />
                Extraction may take 10–40 seconds for complex folios.
              </div>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
            className="space-y-6"
          >
            <ResultPanels
              result={result}
              onCopy={copy}
              onDownloadTxt={() =>
                downloadText(
                  `${(result.filename || "manuscript").replace(/\.[^.]+$/, "")}.txt`,
                  `${result.sanskrit}${
                    result.english ? "\n\n---\nEnglish:\n" + result.english : ""
                  }`,
                )
              }
              onDownloadPdf={() =>
                downloadPdf(
                  result.filename || "manuscript",
                  result.sanskrit,
                  result.english,
                )
              }
              onClear={() => {
                setResult(null);
                setFile(null);
                scrollHere();
              }}
            />

            {!result.english && (
              <div className="flex justify-end">
                <Button
                  onClick={translateOnly}
                  disabled={translating}
                  data-testid="translate-only-btn"
                  className="rounded-sm font-ui uppercase tracking-[0.18em] text-[11px] px-6 py-5"
                >
                  {translating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Translating…
                    </>
                  ) : (
                    <>
                      <Languages strokeWidth={1.5} className="w-4 h-4 mr-2" />
                      Translate to English
                    </>
                  )}
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <HistoryStrip
        items={history}
        onOpen={(it) => {
          setResult(it);
          scrollHere();
        }}
        onClear={() => {
          clearHistory();
          setHistory([]);
          toast.success("History cleared.");
        }}
      />
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border/70 mt-10">
      <div className="max-w-7xl mx-auto px-6 md:px-10 py-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Feather strokeWidth={1.25} className="w-4 h-4 text-primary" />
          <span className="font-display text-lg">Vidyā</span>
          <Separator orientation="vertical" className="h-4 mx-3" />
          <span className="font-ui text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            A scholar’s companion
          </span>
        </div>
        <div className="font-ui text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
          Powered by Gemini 3 Flash · Emergent
        </div>
      </div>
    </footer>
  );
}

const Home = () => {
  const startRef = useRef(null);
  const scrollToStart = () =>
    document
      .getElementById("workspace")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div ref={startRef} data-testid="home">
      <Header />
      <Hero onStart={scrollToStart} />
      <HowItWorks />
      <Workspace />
      <Footer />
    </div>
  );
};

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
    </div>
  );
}

export default App;
