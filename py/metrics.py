"""Soundprint metrics engine. Output shape is defined in docs/CONTRACT.md.

A "stream" is a real listen (real_listen == 1, i.e. >= 30s). Every metric
except completion() counts streams only. All dates, hours, months and quarters
come from ts_local (Europe/London), never ts_utc.

Metric functions are pure: they take the `streams` table as a DataFrame and
return JSON-serialisable values. Ties are broken alphabetically.
"""
import sqlite3
from pathlib import Path

import pandas as pd

BUCKETS = [("1", 1, 1), ("2-5", 2, 5), ("6-10", 6, 10), ("11-25", 11, 25),
           ("26-50", 26, 50), ("51+", 51, float("inf"))]
MS_PER_HOUR = 3_600_000


def _streams(df):
    """Real listens only, oldest first."""
    return df[df["real_listen"] == 1].sort_values("ts_utc", kind="stable")


def _local(df):
    return pd.to_datetime(df["ts_local"], format="%Y-%m-%d %H:%M:%S")


def _rate(part, whole):
    return round(float(part) / float(whole), 4) if whole else 0.0


def _hours(ms):
    return round(float(ms) / MS_PER_HOUR, 2)


def _track_key(df):
    """Track identity is track_uri (name + artist only if the URI is missing)."""
    return df["track_uri"].fillna(df["artist"] + "\x1f" + df["track"])


def _months(df):
    """Every calendar month from the first to the last row of the history."""
    if df.empty:
        return pd.PeriodIndex([], freq="M")
    local = _local(df)
    return pd.period_range(local.min().to_period("M"), local.max().to_period("M"), freq="M")


def _ranked(names):
    """[(name, count)] by count descending, then name."""
    counts = names.value_counts()
    return sorted(((str(n), int(c)) for n, c in counts.items()), key=lambda x: (-x[1], x[0]))


def meta(df, is_sample):
    """start/end span all rows; warm-up is the first 3 calendar months."""
    local = _local(df)
    return {
        "is_sample": bool(is_sample),
        "start": "" if df.empty else local.min().strftime("%Y-%m-%d"),
        "end": "" if df.empty else local.max().strftime("%Y-%m-%d"),
        "warmup_months": [str(m) for m in _months(df)[:3]],
    }


def volume(df):
    s = _streams(df)
    days = int(_local(s).dt.date.nunique())
    return {
        "total_streams": len(s),
        "total_hours": _hours(s["ms_played"].sum()),
        "active_days": days,
        "streams_per_active_day": _rate(len(s), days),
    }


def discovery(df):
    """Per month, the share of streams that are the first-ever stream of that
    track (new_track_rate) or artist (new_artist_rate). Months with no streams
    are included with zeros."""
    s = _streams(df)
    month = _local(s).dt.to_period("M")
    new_track = ~_track_key(s).duplicated()
    new_artist = ~s["artist"].duplicated()
    out = []
    for m in _months(df):
        in_month = month == m
        n = int(in_month.sum())
        out.append({
            "month": str(m),
            "streams": n,
            "new_track_rate": _rate(new_track[in_month].sum(), n),
            "new_artist_rate": _rate(new_artist[in_month].sum(), n),
        })
    return out


def gini(counts):
    """Gini coefficient of per-artist stream counts.

    With counts sorted ascending x_1 <= ... <= x_n:

        G = sum_{i=1..n} (2i - n - 1) * x_i / (n * sum_i x_i)

    0 means every artist has the same number of streams; the maximum for n
    artists is (n - 1) / n. No small-sample correction. Returns 0.0 if there
    are no counts or they sum to zero.
    """
    x = sorted(counts)
    n, total = len(x), sum(x)
    if not n or not total:
        return 0.0
    return float(sum((2 * i - n - 1) * v for i, v in enumerate(x, 1)) / (n * total))


def concentration(df):
    s = _streams(df)
    ranked = _ranked(s["artist"])
    top = ranked[:10]
    return {
        "top10_share": _rate(sum(c for _, c in top), len(s)),
        "gini": round(gini([c for _, c in ranked]), 4),
        "artist_count": len(ranked),
        "top_artists": [{"artist": a, "streams": c, "share": _rate(c, len(s))} for a, c in top],
    }


def repeat(df):
    """A track is labelled with the name and artist of its latest stream."""
    s = _streams(df)
    s = s.assign(key=_track_key(s))
    counts = s["key"].value_counts()
    names = s.drop_duplicates("key", keep="last").set_index("key")
    tracks = sorted(
        ((str(names.at[k, "track"]), str(names.at[k, "artist"]), int(c), k) for k, c in counts.items()),
        key=lambda t: (-t[2], t[0], t[1], t[3]),
    )
    return {
        "unique_tracks": len(tracks),
        "avg_plays_per_track": _rate(len(s), len(tracks)),
        "distribution": [{"bucket": label, "tracks": int(counts.between(lo, hi).sum())}
                         for label, lo, hi in BUCKETS],
        "top_tracks": [{"track": t, "artist": a, "streams": c} for t, a, c, _ in tracks[:10]],
    }


def completion(df):
    """Over all rows, including plays under 30s."""
    n = len(df)
    skipped = (df["skipped"] == 1) | (df["reason_end"] == "fwdbtn")
    return {
        "total_plays": n,
        "real_listen_rate": _rate((df["real_listen"] == 1).sum(), n),
        "skip_rate": _rate(skipped.sum(), n),
        "completion_rate": _rate((df["reason_end"] == "trackdone").sum(), n),
    }


def clock(df):
    """7 rows (Monday..Sunday) x 24 local hours, by the time the play ended."""
    local = _local(_streams(df))
    grid = [[0] * 24 for _ in range(7)]
    for day, hour in zip(local.dt.day_of_week, local.dt.hour):
        grid[int(day)][int(hour)] += 1
    return grid


def taste_drift(df, genres=None):
    """Top 5 artists per calendar quarter, compared with the quarter before.

    Every quarter in the history is listed. There is no comparison (empty
    lists, overlap None) for the first quarter, for a quarter with no streams,
    or for the quarter right after one. overlap is always shared / 5.

    genres: optional DataFrame (artist, genre). A stream counts once towards
    each genre of its artist; top 5 genres per quarter.
    """
    if df.empty:
        return []
    s = _streams(df)
    quarter = _local(s).dt.to_period("Q")
    every = _local(df).dt.to_period("Q")
    if genres is not None:
        genres = genres.dropna().drop_duplicates()
    out, previous = [], []
    for q in pd.period_range(every.min(), every.max(), freq="Q"):
        rows = s[quarter == q]
        top = _ranked(rows["artist"])[:5]
        names = [a for a, _ in top]
        comparable = bool(previous) and bool(names)
        top_genres = []
        if genres is not None:
            joined = rows[["artist"]].merge(genres, on="artist")
            top_genres = [{"genre": g, "streams": c} for g, c in _ranked(joined["genre"])[:5]]
        out.append({
            "quarter": f"{q.year}-Q{q.quarter}",
            "top_artists": [{"artist": a, "streams": c} for a, c in top],
            "new_in_top": [a for a in names if a not in previous] if comparable else [],
            "dropped_from_top": [a for a in previous if a not in names] if comparable else [],
            "overlap": len(set(names) & set(previous)) / 5 if comparable else None,
            "top_genres": top_genres,
        })
        previous = names
    return out


def seasonality(df):
    """Hours of real listens for every calendar month in range."""
    s = _streams(df)
    ms = s.groupby(_local(s).dt.to_period("M"))["ms_played"].sum()
    return [{"month": str(m), "hours": _hours(ms.get(m, 0))} for m in _months(df)]


def _longest_run(dates):
    """Longest run of consecutive dates; the earliest one if tied."""
    best = run = None
    for d in dates:
        run = (run[0], d) if run and (d - run[1]).days == 1 else (d, d)
        if best is None or run[1] - run[0] > best[1] - best[0]:
            best = run
    return {"days": (best[1] - best[0]).days + 1, "start": str(best[0]), "end": str(best[1])}


def _year(rows, s, warmup, is_first):
    """One entry of years(). rows: every play in the year; s: its streams, with
    the helper columns added by years()."""
    year = int(rows["when"].iloc[0].year)
    start, end = rows["when"].min().date(), rows["when"].max().date()
    days = pd.date_range(start, end, freq="D")
    months = pd.period_range(pd.Period(start, "M"), pd.Period(end, "M"), freq="M")
    n = len(s)

    by_day = s.groupby("date").agg(streams=("ms_played", "size"), ms=("ms_played", "sum"))
    top_day = by_day.sort_index().sort_values("streams", ascending=False, kind="stable").iloc[0]
    by_month = s.groupby("month").agg(streams=("ms_played", "size"), ms=("ms_played", "sum"))
    first = s.iloc[0]

    names = s.drop_duplicates("key", keep="last").set_index("key")
    track_counts = s["key"].value_counts()
    tracks = sorted(
        ((str(names.at[k, "track"]), str(names.at[k, "artist"]), int(c), k) for k, c in track_counts.items()),
        key=lambda t: (-t[2], t[0], t[1], t[3]))
    artists = _ranked(s["artist"])

    top_artists = []
    for name, count in artists[:5]:
        own = s[s["artist"] == name]
        best_track = next(t for t in tracks if t[3] in set(own["key"]))
        per_month = own.groupby("month").size()
        running, cumulative = 0, []
        for m in months:
            running += int(per_month.get(m, 0))
            cumulative.append(running)
        top_artists.append({
            "artist": name, "streams": count, "minutes": int(own["ms_played"].sum()) // 60000,
            "share": _rate(count, n), "top_track": best_track[0],
            "first_heard": str(own["artist_first"].iloc[0]), "cumulative": cumulative,
        })

    settled = s[~s["month"].astype(str).isin(warmup)]
    hour = s["when"].dt.hour
    return {
        "year": year,
        "start": str(start),
        "end": str(end),
        "partial_start": (start.month, start.day) > (1, 7),
        "partial_end": (end.month, end.day) < (12, 25),
        "is_first_year": bool(is_first),
        "total_streams": n,
        "total_minutes": int(s["ms_played"].sum()) // 60000,
        "active_days": len(by_day),
        "artist_count": len(artists),
        "track_count": len(tracks),
        "tracks_played_once": int((track_counts == 1).sum()),
        "new_artists": None if is_first else int(s["new_artist"].sum()),
        "new_track_rate": _rate(settled["new_track"].sum(), len(settled))
        if settled["month"].nunique() >= 3 else None,
        "top10_share": _rate(sum(c for _, c in artists[:10]), n),
        "night_share": _rate(((hour >= 18) | (hour < 6)).sum(), n),
        "daily": [{"date": str(d.date()), "streams": int(by_day["streams"].get(d.date(), 0))} for d in days],
        "first_stream": {"date": str(first["date"]), "time": first["when"].strftime("%H:%M"),
                         "track": str(first["track"]), "artist": str(first["artist"])},
        "top_day": {"date": str(top_day.name), "streams": int(top_day["streams"]),
                    "minutes": int(top_day["ms"]) // 60000},
        "longest_run": _longest_run(sorted(by_day.index)),
        "top_tracks": [{"track": t, "artist": a, "streams": c,
                        "first_heard": str(names.at[k, "track_first"])} for t, a, c, k in tracks[:5]],
        "top_artists": top_artists,
        "monthly": [{"month": str(m), "minutes": int(by_month["ms"].get(m, 0)) // 60000,
                     "streams": int(by_month["streams"].get(m, 0))} for m in months],
        "clock": clock(rows),
        "completion": completion(rows),
    }


def years(df):
    """One summary per local calendar year with at least one stream, for the
    story. "First ever" always means first in the whole history, not the year.
    Fields are defined in docs/CONTRACT.md."""
    s = _streams(df)
    if s.empty:
        return []
    when = _local(s)
    s = s.assign(when=when, date=when.dt.date, month=when.dt.to_period("M"), key=_track_key(s),
                 new_artist=~s["artist"].duplicated())
    s["new_track"] = ~s["key"].duplicated()
    s["track_first"] = s.groupby("key")["date"].transform("first")
    s["artist_first"] = s.groupby("artist")["date"].transform("first")
    df = df.assign(when=_local(df))
    warmup = [str(m) for m in _months(df)[:3]]
    found = sorted(when.dt.year.unique())
    return [_year(df[df["when"].dt.year == y], s[when.dt.year == y], warmup, y == found[0])
            for y in found]


def load(db_path):
    """Return (streams, genres); genres is None if enrichment has not run."""
    if not Path(db_path).is_file():
        raise FileNotFoundError(f"No database at {db_path}")
    con = sqlite3.connect(db_path)
    try:
        df = pd.read_sql_query("SELECT * FROM streams", con)
        has_genres = con.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='artist_genres'").fetchone()
        genres = pd.read_sql_query("SELECT artist, genre FROM artist_genres", con) if has_genres else None
    finally:
        con.close()
    return df, genres


def build(db_path, is_sample):
    """Compute the full metrics.json dict from the SQLite database."""
    df, genres = load(db_path)
    return {
        "meta": meta(df, is_sample),
        "volume": volume(df),
        "discovery": discovery(df),
        "concentration": concentration(df),
        "repeat": repeat(df),
        "completion": completion(df),
        "clock": clock(df),
        "taste_drift": taste_drift(df, genres),
        "seasonality": seasonality(df),
        "years": years(df),
    }
