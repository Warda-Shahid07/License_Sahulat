# License Sahulat backend

This is a retrieval-only FastAPI backend for the existing License Sahulat Netlify frontend. It implements the frontend's current contract: `POST /chat`, request body `{"query":"..."}`, and a JSON response with `answer`, `sources`, `abstained`, `conflict`, `warning`, `reason`, and `title`.

It does not call an LLM or another answer-generation API. Answers are copied from the included knowledge-base passages, and unsupported questions receive the required refusal text. The bundled `license_kb_v2.csv` has 178 records and is tab-separated despite its `.csv` extension; the loader detects tab or comma delimiters. Replacing it with a newer compatible file is supported through `LICENSE_KB_PATH`.

## Run locally

Use Python 3.11 or newer. In PowerShell, from this folder:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

The API is then available at `http://127.0.0.1:8000`; `/health` reports whether the knowledge base loaded. The supplied Netlify site cannot call a localhost URL from its hosted page, so local use requires a local frontend or a deployed HTTPS backend.

## Deploy on Render

1. Upload this folder to a Git repository, or create a Render web service from it.
2. Use the included `render.yaml` settings (build: `pip install -r requirements.txt`; start: `uvicorn main:app --host 0.0.0.0 --port $PORT`).
3. After Render gives the service an HTTPS URL, update the existing frontend's `config.js` so `API_URL` is that URL, with no trailing slash. Keep `CHAT_PATH` as `/chat` and `MESSAGE_FIELD` as `query`.
4. Publish the frontend change on Netlify. Check `https://YOUR-BACKEND-HOST/health` first; it should return `{"status":"ok",...}`.

The backend allows the production origin `https://licencesahulat.netlify.app` by default. Add an exact custom frontend origin to `CORS_ORIGINS` if needed. Do not use `*` for production CORS. `.env.example` documents the optional local variables; never publish a real `.env`.

## API

`POST /chat`

Request:

```json
{"query":"How do I get a driving licence in Punjab?"}
```

Response shape:

```json
{
  "answer": "Passage text from the knowledge base.",
  "sources": [
    {"id":"L02","title":"The path to a licence","url":"https://example.gov.pk/source","score":0.42,"last_updated":"2026-01-01"}
  ],
  "abstained": false,
  "conflict": false,
  "warning": null,
  "reason": null,
  "title": "The path to a licence"
}
```

The frontend itself displays the source ID, title, URL, score and update date from `sources`. Input is limited to 500 characters after markup removal. The API does not store or log question text. CORS is restricted to the Netlify site and local development origins by default.

## Notes

- Passages `L19` and `L48` are excluded from retrieval.
- TF-IDF word and character retrieval supports English, Urdu-script terms, and common Roman Urdu variants. It is retrieval only; it does not translate an answer.
- Conflict warnings are heuristic. Evaluate the bundled knowledge base and tune `MIN_RETRIEVAL_SCORE` before relying on it for live licensing decisions.
- Chat-history persistence, user accounts, admin tools, and an external hosting account are outside this API folder. The frontend must be pointed to the deployed API URL before the screenshot error disappears.
