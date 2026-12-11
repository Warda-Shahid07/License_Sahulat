# License Sahulat — final local demo

## Run on Windows (PowerShell)

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
streamlit run app.py
```

## Knowledge base
- `data/license_kb_v2.csv` is the active knowledge base (178 records).
- The app prefers `license_kb_v2.csv`; it falls back to `license_kb.csv` only if v2 is absent.
- Retrieval returns passages from the CSV and displays their source links. It does not invent official answers.

## Local persistence
Chat history and saved answers are stored in `data/license_sahulat.db` using SQLite and survive app restarts on this machine.

**Important:** This is a single-local-instance demo. Do not deploy it for multiple public users as-is: history is shared in the same local database and there is no user authentication or per-user access control. For a public deployment, add authenticated accounts and isolate each user's records before storing personal conversations.

## Notes
- Keep `.env` and API keys out of ZIP uploads and Git.
- Do not upload `.venv`, `__pycache__`, or the SQLite database when sharing source code.
- Verify changing fees and legal requirements with the official Punjab DLIMS/traffic police source before relying on them.
