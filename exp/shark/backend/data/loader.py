from pathlib import Path
import hashlib

import pandas as pd

from db.database import upsert_dataset


REQUIRED_COLUMNS = ["timestamp", "open", "high", "low", "close", "volume"]


def sample_data_dir() -> Path:
    return Path(__file__).resolve().parents[2] / "sample_data"


def list_data_files():
    root = sample_data_dir()
    root.mkdir(parents=True, exist_ok=True)
    files = []
    for path in sorted(root.glob("*.csv")):
        parts = path.stem.split("_")
        files.append(
            {
                "file": path.name,
                "symbol": parts[0].upper() if parts else path.stem.upper(),
                "timeframe": parts[1] if len(parts) > 1 else "unknown",
                "source_hash": file_hash(path),
            }
        )
    return files


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def infer_metadata(path: Path, df: pd.DataFrame):
    parts = path.stem.split("_")
    symbol = parts[0].upper() if parts else path.stem.upper()
    timeframe = parts[1] if len(parts) > 1 else "unknown"
    return {
        "filename": path.name,
        "provider": "local_csv",
        "asset_class": "unknown",
        "symbols": [symbol],
        "timeframe": timeframe,
        "timezone": "UTC",
        "adjusted_policy": "as_provided",
        "source_hash": file_hash(path),
        "row_count": int(len(df)),
        "start_timestamp": df["timestamp"].iloc[0].isoformat(),
        "end_timestamp": df["timestamp"].iloc[-1].isoformat(),
    }


def load_csv(file_name: str) -> pd.DataFrame:
    df, _dataset = load_csv_with_registry(file_name)
    return df


def load_csv_with_registry(file_name: str):
    root = sample_data_dir().resolve()
    path = (root / file_name).resolve()
    if root not in path.parents and path != root:
        raise ValueError("Data file must live inside sample_data")
    if not path.exists() or path.suffix.lower() != ".csv":
        raise FileNotFoundError(f"CSV not found: {file_name}")

    df = pd.read_csv(path)
    missing = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    if missing:
        raise ValueError(f"CSV missing required columns: {', '.join(missing)}")
    df = df[REQUIRED_COLUMNS].copy()
    df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True, errors="raise")
    for col in ["open", "high", "low", "close", "volume"]:
        df[col] = pd.to_numeric(df[col], errors="raise")
    df = df.sort_values("timestamp").reset_index(drop=True)
    dataset = upsert_dataset(infer_metadata(path, df))
    return df, dataset
