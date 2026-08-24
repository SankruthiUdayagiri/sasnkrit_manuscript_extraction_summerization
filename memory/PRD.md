# Vidyā — Sanskrit Manuscript OCR & Translator

## Original Problem Statement
> "a web app when user uploads manuscipts or image it should extract text from sanskrit manuscripts and coverts to english if user needs"

## User Choices
- OCR + Translation engine: **Gemini 3 Flash** (via emergentintegrations, EMERGENT_LLM_KEY)
- Uploads: **Images (JPG/PNG/WEBP) + PDF** (multi-page)
- Auth: **No login** (public tool)
- Extras: Download .txt & PDF, side-by-side Sanskrit↔English view, local-storage history
- Design: **Scholarly / manuscript-inspired** (parchment, serifs, warm tones)

## Architecture
- **Backend**: FastAPI + MongoDB (`/app/backend/server.py`)
  - `GET /api/health` – health + LLM key check
  - `POST /api/extract` – multipart upload → Gemini 3 Flash → `{ sanskrit, english, translated, ... }`
  - `POST /api/translate` – Devanagari text → English translation
  - Uses `emergentintegrations.LlmChat` with `gemini-3-flash-preview`
  - Light MongoDB log of extractions (no PII)
- **Frontend**: React + Tailwind + shadcn/ui + framer-motion (`/app/frontend/src/App.js`)
  - Hero, "How it works", Workspace (dropzone → staged file → results), History strip
  - Fonts: Cormorant Garamond (display), EB Garamond (body), Tiro Devanagari Sanskrit (OCR text), Inter (UI labels)
  - Parchment palette (#F6F4EE bg, #2C2A28 ink, #B25E29 terracotta accent) — no gradients
  - Local-storage history (max 12 recent readings)
  - Download .txt (blob) and PDF (print-to-PDF popup)

## User Personas
1. **Scholar / student of Sanskrit** – uploads folio photos, needs faithful Devanagari + English.
2. **Museum / archive volunteer** – batches of manuscript images or scanned PDFs.
3. **Curious layperson** – snaps a photo of a temple inscription, wants English meaning.

## Core Requirements (static)
- Accept image + PDF uploads
- Extract Devanagari text with high fidelity
- Optional English translation on user demand
- Side-by-side result view
- Download extracted content (.txt / PDF)
- No login required; ephemeral local history

## Implemented (2026-02-XX)
- ✅ Backend endpoints: /api/health, /api/extract, /api/translate (verified end-to-end w/ real Devanagari)
- ✅ Gemini 3 Flash OCR + translation via emergentintegrations
- ✅ Full scholarly UI: hero, method, workspace with dropzone, staged-file preview, side-by-side result panels, translate-later button, history strip
- ✅ Copy-to-clipboard, download .txt, print-to-PDF
- ✅ Local-storage history (12 items) with reopen + clear
- ✅ Sonner toasts for feedback
- ✅ All interactive elements have data-testid; test suite (pytest + Playwright) verified 100% pass

## Backlog / P1
- Multi-page PDF: show per-page thumbnails and per-page extraction
- IAST / Roman transliteration alongside Devanagari
- Grammar analysis (padas, sandhi split, morphology) per line
- Shareable read-only permalinks (would require DB storage)
- User accounts to save unlimited history + tag manuscripts
- Batch upload with queue

## Backlog / P2
- Dark mode toggle (variables already defined)
- Export as annotated PDF (side-by-side layout)
- Font size / spacing controls for accessibility
- Additional Indic scripts (Grantha, Sharada, Brahmi) via prompt tuning

## Next Action Items
- Await user feedback on real manuscript uploads
- If satisfied → offer multi-page PDF per-page thumbnails and IAST transliteration
