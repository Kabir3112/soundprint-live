"""Load a Spotify Extended Streaming History export into SQLite."""
import json
import sqlite3
from pathlib import Path

import pandas as pd

PATTERN = "Streaming_History_Audio_*.json"

# Export field -> column. Only these are read, so ip_addr, username and
# other identifying fields never get past loading.
FIELDS = {
    "ts": "ts_utc",
    "ms_played": "ms_played",
    "master_metadata_track_name": "track",
    "master_metadata_album_artist_name": "artist",
    "master_metadata_album_album_name": "album",
    "spotify_track_uri": "track_uri",
    "reason_start": "reason_start",
    "reason_end": "reason_end",
    "shuffle": "shuffle",
    "skipped": "skipped",
    "platform": "platform",
    "conn_country": "country",
}

COLUMNS = [
    "ts_utc", "ts_local", "ms_played", "track", "artist", "album", "track_uri",
    "reason_start", "reason_end", "shuffle", "skipped", "platform", "country",
    "real_listen",
]

SCHEMA = """
CREATE TABLE streams (
    ts_utc TEXT, ts_local TEXT, ms_played INTEGER, track TEXT, artist TEXT,
    album TEXT, track_uri TEXT, reason_start TEXT, reason_end TEXT,
    shuffle INTEGER, skipped INTEGER, platform TEXT, country TEXT,
    real_listen INTEGER
)
"""


def find_files(input_dir: Path) -> list[Path]:
    return sorted(Path(input_dir).rglob(PATTERN))


def load(files: list[Path]) -> pd.DataFrame:
    records = []
    for path in files:
        for row in json.loads(path.read_text(encoding="utf-8")):
            records.append({column: row.get(field) for field, column in FIELDS.items()})
    return pd.DataFrame(records, columns=list(FIELDS.values()), dtype=object)


def clean(df: pd.DataFrame) -> pd.DataFrame:
    df = df.drop_duplicates()
    df = df[df["track"].notna() & (df["track"] != "")].copy()

    ts = pd.to_datetime(df["ts_utc"], utc=True, format="ISO8601")
    df["ts_utc"] = ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    df["ts_local"] = ts.dt.tz_convert("Europe/London").dt.strftime("%Y-%m-%d %H:%M:%S")
    df["ms_played"] = df["ms_played"].fillna(0).astype(int)
    df["shuffle"] = df["shuffle"].map(lambda v: int(bool(v)))
    df["skipped"] = df["skipped"].map(lambda v: None if pd.isna(v) else int(bool(v)), na_action=None)
    df["real_listen"] = (df["ms_played"] >= 30000).astype(int)
    df = df[COLUMNS].sort_values("ts_utc", kind="stable")
    # object dtype so missing values reach SQLite as NULL, not NaN
    return df.astype(object).where(df.notna(), None)


def ingest(input_dir: Path, db_path: Path) -> int:
    files = find_files(input_dir)
    if not files:
        raise FileNotFoundError(f"No {PATTERN} files in {input_dir}")
    df = clean(load(files))

    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db_path)
    try:
        with con:
            con.execute("DROP TABLE IF EXISTS streams")
            con.execute(SCHEMA)
            con.executemany(
                f"INSERT INTO streams VALUES ({','.join('?' * len(COLUMNS))})",
                df.itertuples(index=False, name=None),
            )
    finally:
        con.close()
    return len(df)
