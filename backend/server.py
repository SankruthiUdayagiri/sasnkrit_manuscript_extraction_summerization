from fastapi import FastAPI, APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import tempfile
import uuid
import json
import re
from pathlib import Path
from pydantic import BaseModel
from datetime import datetime, timezone

from emergentintegrations.llm.chat import (
    LlmChat,
    UserMessage,
    FileContentWithMimeType,
)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# MongoDB (kept for history/log persistence if needed later)
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")

app = FastAPI(title="Sanskrit Manuscript OCR")
api_router = APIRouter(prefix="/api")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
ALLOWED_PDF_TYPES = {"application/pdf": ".pdf"}


def _build_prompt(translate: bool) -> str:
    common_tail = (
        'Also include a "confidence" integer between 0 and 100 indicating how confident '
        "you are in the accuracy of the Devanagari extraction (100 = perfectly legible, "
        "0 = unreadable), and a one-sentence \"notes\" string describing legibility issues "
        "(e.g., faded ink, damaged folio, unclear akshara). "
        "No markdown fences, no commentary outside JSON."
    )
    if translate:
        return (
            "You are an expert Sanskrit paleographer and translator. "
            "Carefully examine the attached manuscript or image. "
            "Perform these tasks:\n"
            "1) SANSKRIT: Extract every visible Sanskrit / Devanagari character as accurately as possible, "
            "preserving line breaks. If the script is unclear, provide your best reading. "
            "Output the Sanskrit in the original Devanagari script.\n"
            "2) ENGLISH: Provide a faithful, readable English translation of that extracted text.\n"
            "3) CONFIDENCE + NOTES as described below.\n\n"
            'Respond STRICTLY as a JSON object with keys: "sanskrit", "english", "confidence", "notes". '
            + common_tail
        )
    return (
        "You are an expert Sanskrit paleographer. Carefully examine the attached manuscript or image. "
        "Extract every visible Sanskrit / Devanagari character as accurately as possible, preserving line breaks. "
        "If the script is unclear, provide your best reading in Devanagari.\n\n"
        'Respond STRICTLY as a JSON object with keys: "sanskrit" (Devanagari), "english" (empty string ""), '
        '"confidence" (0-100 integer), "notes" (short legibility note). ' + common_tail
    )


def _parse_llm_json(raw: str) -> dict:
    """Robustly parse the LLM's JSON reply."""
    if not raw:
        return {"sanskrit": "", "english": ""}
    text = raw.strip()
    # Strip common markdown fences
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except Exception:
        # Try to find JSON object substring
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            try:
                return json.loads(m.group(0))
            except Exception:
                pass
    # Fallback: put raw into sanskrit
    return {"sanskrit": text, "english": ""}


class ExtractResponse(BaseModel):
    id: str
    sanskrit: str
    english: str
    translated: bool
    filename: str
    created_at: str
    confidence: int = 0
    notes: str = ""


@api_router.get("/")
async def root():
    return {"message": "Sanskrit Manuscript OCR API"}


@api_router.get("/health")
async def health():
    return {"status": "ok", "llm_configured": bool(EMERGENT_LLM_KEY)}


@api_router.post("/extract", response_model=ExtractResponse)
async def extract_manuscript(
    file: UploadFile = File(...),
    translate: bool = Form(False),
):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key not configured on server.")

    content_type = (file.content_type or "").lower()
    is_image = content_type in ALLOWED_IMAGE_TYPES
    is_pdf = content_type in ALLOWED_PDF_TYPES

    if not (is_image or is_pdf):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: {content_type}. Allowed: JPG, PNG, WEBP, PDF.",
        )

    ext = ALLOWED_IMAGE_TYPES.get(content_type) or ALLOWED_PDF_TYPES.get(content_type)
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file.")

    # Persist temp file for Gemini FileContentWithMimeType
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=ext)
    tmp.write(data)
    tmp.flush()
    tmp.close()
    tmp_path = tmp.name

    try:
        session_id = str(uuid.uuid4())
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=session_id,
            system_message=(
                "You are a scholarly assistant specialized in reading historical "
                "Sanskrit manuscripts written in Devanagari script and translating them into English."
            ),
        ).with_model("gemini", "gemini-3-flash-preview")

        file_content = FileContentWithMimeType(
            file_path=tmp_path,
            mime_type=content_type if is_image else "application/pdf",
        )

        prompt = _build_prompt(translate)
        user_message = UserMessage(text=prompt, file_contents=[file_content])

        raw = await chat.send_message(user_message)
        parsed = _parse_llm_json(raw if isinstance(raw, str) else str(raw))

        sanskrit_text = (parsed.get("sanskrit") or "").strip()
        english_text = (parsed.get("english") or "").strip()
        try:
            confidence = int(parsed.get("confidence") or 0)
        except (TypeError, ValueError):
            confidence = 0
        confidence = max(0, min(100, confidence))
        notes = (parsed.get("notes") or "").strip()

        record_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()

        # Optional: persist a lightweight log (no personal data)
        try:
            await db.extractions.insert_one({
                "id": record_id,
                "filename": file.filename,
                "content_type": content_type,
                "translated": bool(translate),
                "created_at": created_at,
                "chars_sanskrit": len(sanskrit_text),
                "chars_english": len(english_text),
            })
        except Exception as e:
            logger.warning(f"DB log insert failed (non-fatal): {e}")

        return ExtractResponse(
            id=record_id,
            sanskrit=sanskrit_text,
            english=english_text,
            translated=bool(translate) and bool(english_text),
            filename=file.filename or "manuscript",
            created_at=created_at,
            confidence=confidence,
            notes=notes,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Extraction failed")
        raise HTTPException(status_code=500, detail=f"Extraction failed: {e}")
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


class TranslateOnlyRequest(BaseModel):
    sanskrit: str


@api_router.post("/translate")
async def translate_only(payload: TranslateOnlyRequest):
    """Translate already-extracted Sanskrit text into English."""
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key not configured on server.")
    text = (payload.sanskrit or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Sanskrit text is empty.")

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=str(uuid.uuid4()),
            system_message=(
                "You are a scholarly Sanskrit-to-English translator. "
                "Return faithful, readable English translations of Devanagari Sanskrit."
            ),
        ).with_model("gemini", "gemini-3-flash-preview")

        prompt = (
            "Translate the following Sanskrit (Devanagari) text into readable, faithful English. "
            'Respond STRICTLY as JSON: {"english": "..."} with no markdown.\n\n'
            f"SANSKRIT:\n{text}"
        )
        raw = await chat.send_message(UserMessage(text=prompt))
        parsed = _parse_llm_json(raw if isinstance(raw, str) else str(raw))
        return {"english": (parsed.get("english") or "").strip()}
    except Exception as e:
        logger.exception("Translate failed")
        raise HTTPException(status_code=500, detail=f"Translate failed: {e}")


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
