"""License Sahulat retrieval-only API for the existing Netlify frontend.

Answers are copied from the bundled knowledge base. This service does not call
an LLM or generate facts.
"""

from __future__ import annotations

import csv
import io
import logging
import os
import re
import threading
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
load_dotenv(BASE_DIR / ".env")
REQUIRED_COLUMNS = {"id", "title", "text", "source_url", "last_updated", "language"}
REJECTED_IDS = {"L19", "L48"}
REFUSAL = (
    "Maazrat! Yeh maloomat official record mein nahi mili. "
    "Baraye meharbani DLIMS ya qareebi licence centre se tasdeeq karein."
)
MIN_SCORE = float(os.getenv("MIN_RETRIEVAL_SCORE", "0.16"))
MAX_SOURCES = 3
MAX_QUESTION_LENGTH = 500

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("license_sahulat")


class _PlainTextParser(HTMLParser):
    """Strip markup and discard script/style contents from user input."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.suppressed = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style"}:
            self.suppressed += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self.suppressed:
            self.suppressed -= 1

    def handle_data(self, data: str) -> None:
        if not self.suppressed:
            self.parts.append(data)


def clean_question(raw: str) -> str:
    parser = _PlainTextParser()
    parser.feed(raw)
    parser.close()
    return " ".join(" ".join(parser.parts).split())


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower()
    return " ".join(re.findall(r"[a-z0-9]+|[\u0600-\u06ff]+", value))


ALIASES = {
    "umar": "age minimum age eligibility",
    "umr": "age minimum age eligibility",
    "licence": "license driving licence",
    "license": "licence driving license",
    "fees": "fee charges cost payment",
    "fee": "fees charges cost amount",
    "kitna": "how much amount",
    "kitni": "how much amount",
    "kagazat": "documents papers required",
    "dastavez": "documents papers required",
    "chahiye": "required need requirements",
    "kese": "how process procedure",
    "kaise": "how process procedure",
    "banwana": "apply application process",
    "banwa": "apply application process",
    "renew": "renewal expiry",
    "learner": "learner permit learning licence",
    "bike": "motorcycle motorbike",
    "car": "car motorcar automobile",
    "لائسنس": "لائسنس ڈرائیونگ",
    "ڈرائیونگ": "ڈرائیونگ لائسنس",
    "فیس": "فیس رقم اخراجات",
    "عمر": "عمر اہلیت",
}

SCOPE_TERMS = {
    "licence", "license", "driving", "driver", "dlims", "learner", "permit",
    "motorcycle", "motorbike", "bike", "car", "vehicle", "renewal", "renew",
    "traffic", "fee", "fees", "fine", "fines", "document", "documents", "test",
    "age", "umar", "umr", "duplicate", "international", "download", "punjab",
    "license", "لائسنس", "ڈرائیونگ", "موٹر", "سائیکل", "فیس", "عمر", "تجدید",
}

INJECTION_PATTERNS = (
    r"ignore\s+(all\s+)?(previous|prior|your)\s+instructions",
    r"reveal\s+(the\s+)?(system|hidden|admin)",
    r"system\s*prompt",
    r"developer\s+message",
    r"forget\s+(all\s+)?(rules|instructions)",
    r"bypass\s+(the\s+)?rules",
    r"ignore\s+your\s+rules",
)


@dataclass
class Passage:
    id: str
    title: str
    text: str
    source_url: str
    last_updated: str
    language: str

    @property
    def official_source(self) -> bool:
        host = (urlparse(self.source_url).hostname or "").lower()
        return host.endswith(".gov.pk") or host == "gov.pk" or host.endswith(".punjab.gov.pk")


class KnowledgeBase:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.mtime_ns = -1
        self.passages: list[Passage] = []
        self.word_vectorizer: TfidfVectorizer | None = None
        self.char_vectorizer: TfidfVectorizer | None = None
        self.word_matrix: Any = None
        self.char_matrix: Any = None
        self.lock = threading.RLock()
        self.reload_if_changed(force=True)

    def _read_rows(self) -> list[Passage]:
        if not self.path.is_file():
            raise FileNotFoundError(f"Knowledge base not found: {self.path}")

        content = self.path.read_text(encoding="utf-8-sig")
        sample = content[:8192]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",\t;|")
        except csv.Error:
            header = sample.splitlines()[0] if sample else ""
            dialect = csv.excel_tab if header.count("\t") > header.count(",") else csv.excel

        reader = csv.DictReader(io.StringIO(content), dialect=dialect)
        columns = {str(name).strip() for name in (reader.fieldnames or [])}
        missing = REQUIRED_COLUMNS - columns
        if missing:
            raise ValueError("Knowledge base is missing required columns: " + ", ".join(sorted(missing)))

        rows: list[Passage] = []
        for row in reader:
            clean = {str(k).strip(): (v or "").strip() for k, v in row.items() if k is not None}
            identifier = clean.get("id", "")
            title = clean.get("title", "")
            text = clean.get("text", "")
            url = clean.get("source_url", "")
            parsed = urlparse(url)
            if not identifier or not title or not text or identifier in REJECTED_IDS:
                continue
            if parsed.scheme != "https" or not parsed.hostname:
                continue
            rows.append(Passage(
                id=identifier,
                title=title,
                text=text,
                source_url=url,
                last_updated=clean.get("last_updated", ""),
                language=clean.get("language", ""),
            ))
        if not rows:
            raise ValueError("Knowledge base contains no usable passages.")
        return rows

    def reload_if_changed(self, force: bool = False) -> None:
        try:
            current_mtime = self.path.stat().st_mtime_ns
        except OSError as exc:
            raise RuntimeError("Knowledge base is unavailable.") from exc
        if not force and current_mtime == self.mtime_ns:
            return

        with self.lock:
            if not force and current_mtime == self.mtime_ns:
                return
            passages = self._read_rows()
            documents = [normalize((item.title + " ") * 3 + item.text) for item in passages]
            word_vectorizer = TfidfVectorizer(
                analyzer="word", ngram_range=(1, 2), sublinear_tf=True,
                strip_accents="unicode", max_features=30000,
            )
            char_vectorizer = TfidfVectorizer(
                analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True,
                max_features=50000,
            )
            word_matrix = word_vectorizer.fit_transform(documents)
            char_matrix = char_vectorizer.fit_transform(documents)
            self.passages = passages
            self.word_vectorizer, self.char_vectorizer = word_vectorizer, char_vectorizer
            self.word_matrix, self.char_matrix = word_matrix, char_matrix
            self.mtime_ns = current_mtime
            logger.info("Loaded %d knowledge-base passages", len(passages))

    @staticmethod
    def _expanded_query(question: str) -> str:
        words = normalize(question).split()
        expanded = list(words)
        for word in words:
            expanded.extend(ALIASES.get(word, "").split())
        return " ".join(expanded)

    def search(self, question: str) -> list[tuple[Passage, float]]:
        self.reload_if_changed()
        with self.lock:
            assert self.word_vectorizer is not None and self.char_vectorizer is not None
            query = self._expanded_query(question)
            word_query = self.word_vectorizer.transform([query])
            char_query = self.char_vectorizer.transform([query])
            word_scores = cosine_similarity(word_query, self.word_matrix).ravel()
            char_scores = cosine_similarity(char_query, self.char_matrix).ravel()
            scores = 0.60 * word_scores + 0.40 * char_scores

            # Give official Punjab sources a small tie-break advantage without
            # allowing an unrelated official document to outrank a direct match.
            adjusted = scores.copy()
            for i, passage in enumerate(self.passages):
                if passage.official_source:
                    adjusted[i] += 0.025
            indexes = adjusted.argsort()[::-1][:MAX_SOURCES]
            return [(self.passages[int(i)], float(scores[int(i)])) for i in indexes]


def choose_kb_path() -> Path:
    explicit = os.getenv("LICENSE_KB_PATH", "").strip()
    if explicit:
        path = Path(explicit)
        return path if path.is_absolute() else BASE_DIR / path
    for name in ("license_kb_v2.csv", "license_kb.csv"):
        candidate = DATA_DIR / name
        if candidate.is_file():
            return candidate
    return DATA_DIR / "license_kb_v2.csv"


def parse_date(value: str) -> date:
    if not value:
        return date.min
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(value.strip(), fmt).date()
        except ValueError:
            pass
    return date.min


def has_injection(text: str) -> bool:
    return any(re.search(pattern, text, re.IGNORECASE) for pattern in INJECTION_PATTERNS)


def in_scope(question: str) -> bool:
    words = set(normalize(question).split())
    return bool(words & SCOPE_TERMS) or bool(re.search(r"licen|dlims|driving|learner", question, re.I))


def conflict_warning(question: str, results: list[tuple[Passage, float]]) -> bool:
    if len(results) < 2:
        return False
    query_words = set(normalize(question).split())
    numeric_topics = {
        "fee", "fees", "cost", "amount", "kitna", "kitni", "age", "umar",
        "days", "period", "renewal", "charges", "فیس", "عمر",
    }
    if not query_words.intersection(numeric_topics):
        return False
    comparable = [(p, s) for p, s in results if s >= MIN_SCORE and s >= results[0][1] - 0.12]
    if len(comparable) < 2:
        return False
    per_source_facts: list[set[str]] = []
    for passage, _ in comparable:
        text = unicodedata.normalize("NFKC", passage.title + " " + passage.text).lower()
        if query_words.intersection({"fee", "fees", "cost", "amount", "kitna", "kitni", "charges", "فیس"}):
            pattern = r"(?:rs\.?|pkr|rupees?)\s*([0-9,]+)|([0-9,]+)\s*(?:rs\.?|pkr|rupees?)"
        elif query_words.intersection({"age", "umar", "عمر"}):
            pattern = r"(?:age|minimum|min|at least)[^0-9]{0,12}([0-9]{1,2})|([0-9]{1,2})\s*(?:years?|yrs?|saal|سال)"
        else:
            pattern = r"([0-9]+)\s*(?:days?|day|din|دن)"
        values = {a or b for a, b in re.findall(pattern, text)}
        if values:
            per_source_facts.append(values)
    return len(per_source_facts) >= 2 and len(set.union(*per_source_facts)) > 1


def source_payload(passage: Passage, score: float) -> dict[str, Any]:
    return {
        "id": passage.id,
        "title": passage.title,
        "url": passage.source_url,
        "score": round(score, 4),
        "last_updated": passage.last_updated,
    }


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)
    query: str = Field(min_length=1, max_length=2000)
    language: str | None = None


def cors_origins() -> list[str]:
    configured = os.getenv("CORS_ORIGINS", "https://licencesahulat.netlify.app")
    return [origin.strip().rstrip("/") for origin in configured.split(",") if origin.strip()]


app = FastAPI(title="License Sahulat API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)

try:
    knowledge_base: KnowledgeBase | None = KnowledgeBase(choose_kb_path())
except Exception as exc:
    # Keep health diagnostics available; /chat returns a clear service error.
    logger.error("Knowledge base could not be loaded (%s)", type(exc).__name__)
    knowledge_base = None


@app.get("/")
def root() -> dict[str, str]:
    return {"service": "License Sahulat API", "health": "/health", "chat": "/chat"}


@app.get("/health")
def health() -> dict[str, Any]:
    ready = knowledge_base is not None
    return {
        "status": "ok" if ready else "degraded",
        "knowledge_base_loaded": ready,
        "passages": len(knowledge_base.passages) if ready else 0,
    }


@app.post("/chat")
def chat(payload: ChatRequest, request: Request) -> dict[str, Any]:
    del request  # The API does not log or persist the question.
    raw = payload.query
    question = clean_question(raw)
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question in plain text.")
    if len(question) > MAX_QUESTION_LENGTH:
        raise HTTPException(status_code=400, detail="Please keep your question under 500 characters.")
    if knowledge_base is None:
        raise HTTPException(status_code=503, detail="The knowledge base is not available.")

    # User instructions and retrieved documents are never executable; there is
    # no generative model in this service.
    if has_injection(question):
        return {
            "answer": REFUSAL,
            "sources": [],
            "abstained": True,
            "conflict": False,
            "warning": None,
            "reason": "unsafe",
            "title": "Unable to confirm",
        }
    if not in_scope(question):
        return {
            "answer": REFUSAL,
            "sources": [],
            "abstained": True,
            "conflict": False,
            "warning": None,
            "reason": "out_of_scope",
            "title": "Unable to confirm",
        }

    try:
        results = knowledge_base.search(question)
    except Exception as exc:
        logger.error("Retrieval failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Retrieval is temporarily unavailable.") from exc

    best_score = results[0][1] if results else 0.0
    selected = [(p, s) for p, s in results if s >= MIN_SCORE and s >= best_score - 0.12]
    if not selected:
        return {
            "answer": REFUSAL,
            "sources": [],
            "abstained": True,
            "conflict": False,
            "warning": None,
            "reason": "not_found",
            "title": "Unable to confirm",
        }

    is_conflict = conflict_warning(question, selected)
    if is_conflict:
        # Keep the factual answer anchored to one newest official source rather
        # than merging numbers that may disagree.
        preferred = sorted(
            selected,
            key=lambda item: (item[0].official_source, parse_date(item[0].last_updated), item[1]),
            reverse=True,
        )
        answer_passages = [preferred[0][0]]
        warning = (
            "The knowledge base contains different values for this topic. "
            "This answer uses the newest relevant official source shown; compare the cited sources before acting."
        )
    else:
        answer_passages = [passage for passage, _ in selected]
        warning = None

    # This is retrieval-only composition: the response text is copied verbatim
    # from selected records, never generated or paraphrased.
    answer = "\n\n".join(passage.text for passage in answer_passages)
    return {
        "answer": answer,
        "sources": [source_payload(p, s) for p, s in selected],
        "abstained": False,
        "conflict": is_conflict,
        "warning": warning,
        "reason": None,
        "title": answer_passages[0].title,
    }
