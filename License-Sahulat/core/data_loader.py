"""Load and validate the competition knowledge-base CSV."""
from pathlib import Path
import pandas as pd

REQUIRED_COLUMNS = ["id", "title", "text", "source_url", "last_updated", "language"]


def load_knowledge_base(path: str | Path) -> pd.DataFrame:
    csv_path = Path(path)
    if not csv_path.exists():
        raise FileNotFoundError(
            f"Knowledge base not found: {csv_path}. Place license_kb.csv inside the data folder."
        )

    df = pd.read_csv(csv_path, dtype=str).fillna("")
    missing = [column for column in REQUIRED_COLUMNS if column not in df.columns]
    if missing:
        raise ValueError(f"Knowledge-base CSV is missing required columns: {', '.join(missing)}")

    # Keep only complete passages with an identifier and searchable text.
    df["id"] = df["id"].astype(str).str.strip()
    df["title"] = df["title"].astype(str)
    df["text"] = df["text"].astype(str)
    df["source_url"] = df["source_url"].astype(str).str.strip()
    df = df[(df["id"] != "") & (df["text"].str.strip() != "")].copy()
    return df.reset_index(drop=True)
