"""Local SQLite persistence for the single-user/local demo."""
from __future__ import annotations
import json
import sqlite3
from pathlib import Path

def _connect(db_path: str | Path):
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS app_state (
            state_key TEXT PRIMARY KEY,
            state_json TEXT NOT NULL
        )
    """)
    return conn

def load_state(db_path: str | Path) -> dict:
    with _connect(db_path) as conn:
        rows = conn.execute("SELECT state_key, state_json FROM app_state").fetchall()
    state = {}
    for key, raw in rows:
        try:
            state[key] = json.loads(raw)
        except json.JSONDecodeError:
            state[key] = []
    return {
        "messages": state.get("messages", []),
        "saved_answers": state.get("saved_answers", [])
    }

def save_state(db_path: str | Path, messages: list, saved_answers: list) -> None:
    payload = {
        "messages": json.dumps(messages, ensure_ascii=False),
        "saved_answers": json.dumps(saved_answers, ensure_ascii=False)
    }
    with _connect(db_path) as conn:
        conn.executemany(
            "INSERT INTO app_state(state_key, state_json) VALUES (?, ?) "
            "ON CONFLICT(state_key) DO UPDATE SET state_json=excluded.state_json",
            list(payload.items())
        )
