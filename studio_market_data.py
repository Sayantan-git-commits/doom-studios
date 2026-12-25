"""Live market data fetcher for Doom Studios and MCP plotting tools.

Fetches public market series (NSE/BSE indices and equities via Yahoo Finance
chart endpoints) and formats verified CSV datasets with exact IST timestamps
and provenance metadata. Never fabricates data on network or validation failure.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import math
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

IST = dt.timezone(dt.timedelta(hours=5, minutes=30), "IST")
_TICKER_RE = re.compile(r"^[A-Za-z0-9^._=-]{1,24}$")
_VALID_RANGES = {"1d", "5d", "1mo", "3mo", "6mo", "1y", "ytd"}
_VALID_INTERVALS = {"5m", "15m", "30m", "1h", "1d", "1wk"}
_VALID_MODES = {"series", "rebase100", "pct_change", "movers", "ohlc"}

DEFAULT_INTERVAL_FOR_RANGE = {
    "1d": "15m",
    "5d": "1h",
    "1mo": "1d",
    "3mo": "1d",
    "6mo": "1d",
    "1y": "1wk",
    "ytd": "1d",
}

FRIENDLY_NAMES: dict[str, str] = {
    "^NSEI": "Nifty 50",
    "^BSESN": "Sensex",
    "^NSEBANK": "Nifty Bank",
    "^CNXIT": "Nifty IT",
    "^CNXAUTO": "Nifty Auto",
    "^CNXREALTY": "Nifty Realty",
    "^CNXFMCG": "Nifty FMCG",
    "^CNXMETAL": "Nifty Metal",
    "^CNXPHARMA": "Nifty Pharma",
    "^NSEMDCP50": "Nifty Midcap 50",
    "RELIANCE.NS": "Reliance",
    "TCS.NS": "TCS",
    "HDFCBANK.NS": "HDFC Bank",
    "ICICIBANK.NS": "ICICI Bank",
    "INFY.NS": "Infosys",
    "HCLTECH.NS": "HCLTech",
    "SBIN.NS": "SBI",
    "ASIANPAINT.NS": "Asian Paints",
    "LT.NS": "L&T",
    "BHARTIARTL.NS": "Bharti Airtel",
    "WIPRO.NS": "Wipro",
}

MARKET_PRESETS: dict[str, dict[str, Any]] = {
    "nifty_5d_curve": {
        "label": "Nifty 50 · 5-Day Curve",
        "symbols": ["^NSEI"],
        "range": "5d",
        "interval": "1h",
        "mode": "series",
        "title": "Nifty 50 Index",
    },
    "sensex_5d_curve": {
        "label": "Sensex · 5-Day Curve",
        "symbols": ["^BSESN"],
        "range": "5d",
        "interval": "1h",
        "mode": "series",
        "title": "BSE Sensex",
    },
    "nifty_intraday": {
        "label": "Nifty 50 · Today Intraday",
        "symbols": ["^NSEI"],
        "range": "1d",
        "interval": "15m",
        "mode": "series",
        "title": "Nifty 50 · Today",
    },
    "indices_compare": {
        "label": "Nifty vs Bank vs IT (Base 100)",
        "symbols": ["^NSEI", "^NSEBANK", "^CNXIT"],
        "range": "5d",
        "interval": "1d",
        "mode": "rebase100",
        "title": "Benchmark vs Bank & IT (Base 100)",
    },
    "nse_sectors": {
        "label": "NSE Sectors · 1D Move (%)",
        "symbols": ["^CNXIT", "^NSEBANK", "^CNXFMCG", "^BSESN", "^NSEI", "^CNXREALTY", "^CNXMETAL", "^CNXAUTO"],
        "range": "1d",
        "interval": "1d",
        "mode": "movers",
        "title": "NSE Sector Performance (%)",
    },
    "nifty_movers": {
        "label": "Large-Cap Stocks · 1D Move (%)",
        "symbols": ["HCLTECH.NS", "TCS.NS", "INFY.NS", "HDFCBANK.NS", "ICICIBANK.NS", "SBIN.NS", "RELIANCE.NS", "ASIANPAINT.NS"],
        "range": "1d",
        "interval": "1d",
        "mode": "movers",
        "title": "Selected Large-Cap Moves (%)",
    },
    "nifty_ohlc": {
        "label": "Nifty 50 · 1M OHLC Candles",
        "symbols": ["^NSEI"],
        "range": "1mo",
        "interval": "1d",
        "mode": "ohlc",
        "title": "Nifty 50 Daily Candles",
    },
}


class MarketDataError(ValueError):
    """Raised when live market data inputs or responses are invalid or unavailable."""


def get_market_options() -> dict[str, Any]:
    return {
        "presets": [
            {
                "id": pid,
                "label": cfg["label"],
                "symbols": cfg["symbols"],
                "range": cfg["range"],
                "interval": cfg["interval"],
                "mode": cfg["mode"],
            }
            for pid, cfg in MARKET_PRESETS.items()
        ],
        "ranges": ["1d", "5d", "1mo", "3mo", "6mo", "1y", "ytd"],
        "intervals": ["5m", "15m", "30m", "1h", "1d", "1wk"],
        "modes": sorted(_VALID_MODES),
    }


def _display_name(symbol: str, meta: dict[str, Any] | None = None) -> str:
    if symbol in FRIENDLY_NAMES:
        return FRIENDLY_NAMES[symbol]
    if meta:
        name = str(meta.get("shortName") or meta.get("longName") or "").strip()
        if name and len(name) <= 24:
            return name
    return symbol.removesuffix(".NS").removesuffix(".BO").lstrip("^")


def _fetch_yahoo_chart(symbol: str, range_str: str, interval: str, opener: Any = None) -> dict[str, Any]:
    encoded = urllib.parse.quote(symbol, safe="")
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?range={urllib.parse.quote(range_str)}&interval={urllib.parse.quote(interval)}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) DOOM-Studio/1.0",
            "Accept": "application/json",
        },
    )
    open_fn = opener or urllib.request.urlopen
    try:
        with open_fn(req, timeout=12) as resp:
            raw = resp.read(2_000_000)
    except urllib.error.HTTPError as exc:
        raise MarketDataError(f"Market feed HTTP {exc.code} for {symbol}.") from exc
    except Exception as exc:
        raise MarketDataError(f"Could not reach live market feed for {symbol}: {exc}") from exc
    try:
        payload = json.loads(raw.decode("utf-8"))
        chart_obj = payload.get("chart") or {}
        if chart_obj.get("error"):
            err_msg = chart_obj["error"].get("description") or str(chart_obj["error"])
            raise MarketDataError(f"Feed rejected {symbol}: {err_msg}")
        results = chart_obj.get("result") or []
        if not results:
            raise MarketDataError(f"No chart result returned for {symbol}.")
        return results[0]
    except MarketDataError:
        raise
    except Exception as exc:
        raise MarketDataError(f"Invalid market response for {symbol}: {exc}") from exc


def _extract_points(result: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    meta = result.get("meta") or {}
    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []
    pts: list[dict[str, Any]] = []
    seen_ts: set[int] = set()
    for idx, ts in enumerate(timestamps):
        if ts is None or idx >= len(closes):
            continue
        ts_int = int(ts)
        c = closes[idx]
        if c is None or not isinstance(c, (int, float)) or not math.isfinite(float(c)):
            continue
        o = opens[idx] if idx < len(opens) and isinstance(opens[idx], (int, float)) else c
        h = highs[idx] if idx < len(highs) and isinstance(highs[idx], (int, float)) else max(float(o), float(c))
        l = lows[idx] if idx < len(lows) and isinstance(lows[idx], (int, float)) else min(float(o), float(c))
        v = volumes[idx] if idx < len(volumes) and isinstance(volumes[idx], (int, float)) else 0
        h_val = max(float(h), float(o), float(c))
        l_val = min(float(l), float(o), float(c))
        item = {
            "ts": ts_int,
            "dt": dt.datetime.fromtimestamp(ts_int, IST),
            "open": round(float(o), 2),
            "high": round(h_val, 2),
            "low": round(l_val, 2),
            "close": round(float(c), 2),
            "volume": int(max(0, round(float(v)))) if math.isfinite(float(v)) else 0,
        }
        if ts_int in seen_ts and pts and pts[-1]["ts"] == ts_int:
            pts[-1] = item
        elif ts_int not in seen_ts:
            seen_ts.add(ts_int)
            pts.append(item)
    if not pts:
        raise MarketDataError("No valid price observations returned for symbol.")
    return meta, pts


def _to_csv(headers: list[str], rows: list[list[Any]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(headers)
    writer.writerows(rows)
    return buf.getvalue().strip()


def _format_as_of(meta: dict[str, Any], pts: list[dict[str, Any]]) -> tuple[str, str]:
    reg_ts = meta.get("regularMarketTime")
    last_dt = dt.datetime.fromtimestamp(int(reg_ts), IST) if isinstance(reg_ts, (int, float)) else pts[-1]["dt"]
    state = str(meta.get("marketState") or "").upper()
    session_tag = "Market closed" if state == "CLOSED" else ("Intraday" if state == "REGULAR" else "Latest")
    return f"{last_dt.strftime('%d %b %Y, %H:%M IST')} ({session_tag})", state or "UNKNOWN"


def _sparse_series_labels(pts: list[dict[str, Any]], range_str: str, interval: str) -> list[str]:
    if interval in {"1d", "1wk"}:
        fmt = "%d %b"
        if len(pts) <= 10:
            return [p["dt"].strftime(fmt) for p in pts]
        stride = max(1, math.ceil(len(pts) / 7))
        return [p["dt"].strftime(fmt) if (i % stride == 0 or i == len(pts) - 1) else "" for i, p in enumerate(pts)]
    if range_str == "1d":
        seen_slots: set[str] = set()
        labels: list[str] = []
        stride = max(1, math.ceil(len(pts) / 6))
        for i, p in enumerate(pts):
            tag = p["dt"].strftime("%H:%M")
            if (i % stride == 0 or i == len(pts) - 1) and tag not in seen_slots:
                labels.append(tag)
                seen_slots.add(tag)
            else:
                labels.append("")
        return labels
    seen_days: set[str] = set()
    labels = []
    for p in pts:
        day_key = p["dt"].strftime("%Y-%m-%d")
        if day_key not in seen_days:
            seen_days.add(day_key)
            labels.append(p["dt"].strftime("%a").upper() if len(pts) <= 60 else p["dt"].strftime("%d %b"))
        else:
            labels.append("")
    return labels


def fetch_market_data(spec: dict[str, Any] | None = None, opener: Any = None) -> dict[str, Any]:
    """Fetch live real market data and format as an Doom Studios chart dataset."""
    cfg = dict(spec or {})
    preset_id = str(cfg.get("preset") or "").strip()
    preset_cfg = MARKET_PRESETS.get(preset_id, {}) if preset_id else {}
    if preset_id and not preset_cfg:
        raise MarketDataError(f"Unknown market data preset: {preset_id}")

    raw_syms = cfg.get("symbols") if cfg.get("symbols") is not None else preset_cfg.get("symbols", ["^NSEI"])
    if isinstance(raw_syms, str):
        symbols = [s.strip() for s in re.split(r"[\s,;]+", raw_syms) if s.strip()]
    elif isinstance(raw_syms, list):
        symbols = [str(s).strip() for s in raw_syms if str(s).strip()]
    else:
        raise MarketDataError("symbols must be a ticker string or list of ticker strings.")
    if not symbols or len(symbols) > 10:
        raise MarketDataError("Provide 1 to 10 valid ticker symbols.")
    for sym in symbols:
        if not _TICKER_RE.match(sym):
            raise MarketDataError(f"Invalid ticker symbol: {sym}")

    range_str = str(cfg.get("range") or preset_cfg.get("range") or "5d").strip()
    if range_str not in _VALID_RANGES:
        raise MarketDataError(f"Unsupported range '{range_str}'. Use: {', '.join(sorted(_VALID_RANGES))}")
    interval = str(cfg.get("interval") or preset_cfg.get("interval") or DEFAULT_INTERVAL_FOR_RANGE[range_str]).strip()
    if interval not in _VALID_INTERVALS:
        raise MarketDataError(f"Unsupported interval '{interval}'. Use: {', '.join(sorted(_VALID_INTERVALS))}")

    mode = str(cfg.get("mode") or preset_cfg.get("mode") or ("rebase100" if len(symbols) > 1 else "series")).strip().lower()
    if mode not in _VALID_MODES:
        raise MarketDataError(f"Unsupported mode '{mode}'. Use: {', '.join(sorted(_VALID_MODES))}")

    if mode == "movers":
        fetch_range, fetch_interval = ("5d", "1d") if range_str in {"1d", "5d"} else (range_str, "1d")
        entries = []
        latest_meta, latest_pts = {}, []
        for sym in symbols:
            res = _fetch_yahoo_chart(sym, fetch_range, fetch_interval, opener=opener)
            meta, pts = _extract_points(res)
            latest_meta, latest_pts = meta, pts
            cur = float(meta.get("regularMarketPrice") or pts[-1]["close"])
            if range_str == "1d":
                prev = float(pts[-2]["close"]) if len(pts) >= 2 else float(meta.get("chartPreviousClose") or pts[0]["open"])
            else:
                prev = float(meta.get("chartPreviousClose") or pts[0]["open"])
            pct = ((cur - prev) / prev * 100.0) if prev else 0.0
            entries.append((_display_name(sym, meta), round(pct, 2), round(cur, 2), round(prev, 2)))
        entries.sort(key=lambda item: item[1], reverse=True)
        headers = ["Name", "ChangePct"]
        csv_rows = [[name, f"{pct:.2f}"] for name, pct, _, _ in entries]
        rows = [{"Name": name, "ChangePct": pct, "Latest": cur, "Base": prev} for name, pct, cur, prev in entries]
        as_of, market_state = _format_as_of(latest_meta, latest_pts)
        period_lbl = "1-day move vs previous close" if range_str == "1d" else f"{range_str} return"
        return {
            "status": "ok",
            "preset": preset_id or None,
            "mode": mode,
            "symbols": symbols,
            "recommendedType": "horizontal-bar",
            "recommendedEngine": "svg",
            "interpolation": "linear",
            "gridStyle": "solid",
            "title": preset_cfg.get("title") or f"Market movers ({range_str.upper()})",
            "subtitle": f"{period_lbl} (%)",
            "prefix": "",
            "suffix": "%",
            "decimals": 2,
            "signed": True,
            "referenceLine": None,
            "source": "Yahoo Finance (NSE/BSE market feed)",
            "sourceUrl": f"https://finance.yahoo.com/quote/{urllib.parse.quote(symbols[0], safe='')}",
            "asOf": as_of,
            "marketState": market_state,
            "headers": headers,
            "rows": rows,
            "dataText": _to_csv(headers, csv_rows),
            "summary": {"count": len(entries), "topGainer": entries[0][0], "topGainerPct": entries[0][1], "topLaggard": entries[-1][0], "topLaggardPct": entries[-1][1]},
        }

    if mode == "ohlc":
        sym = symbols[0]
        res = _fetch_yahoo_chart(sym, range_str, interval, opener=opener)
        meta, pts = _extract_points(res)
        pts = pts[-60:]
        headers = ["Date", "Open", "High", "Low", "Close", "Volume"]
        csv_rows = [[p["dt"].strftime("%d %b" if interval in {"1d", "1wk"} else "%d %b %H:%M"), p["open"], p["high"], p["low"], p["close"], p["volume"]] for p in pts]
        rows = [dict(zip(headers, r)) for r in csv_rows]
        as_of, market_state = _format_as_of(meta, pts)
        name = _display_name(sym, meta)
        return {
            "status": "ok",
            "preset": preset_id or None,
            "mode": mode,
            "symbols": [sym],
            "recommendedType": "candlestick",
            "recommendedEngine": "matplotlib",
            "interpolation": "linear",
            "gridStyle": "dashed",
            "title": preset_cfg.get("title") or f"{name} OHLC Candles",
            "subtitle": f"{range_str.upper()} ({interval} interval)",
            "prefix": "",
            "suffix": "",
            "decimals": 1,
            "signed": False,
            "referenceLine": None,
            "source": "Yahoo Finance (NSE/BSE market feed)",
            "sourceUrl": f"https://finance.yahoo.com/quote/{urllib.parse.quote(sym, safe='')}",
            "asOf": as_of,
            "marketState": market_state,
            "headers": headers,
            "rows": rows,
            "dataText": _to_csv(headers, csv_rows),
            "summary": {"symbol": sym, "name": name, "latest": pts[-1]["close"], "high": max(p["high"] for p in pts), "low": min(p["low"] for p in pts), "points": len(pts)},
        }

    if mode in {"rebase100", "pct_change"} or len(symbols) > 1:
        fetched = []
        for sym in symbols:
            res = _fetch_yahoo_chart(sym, range_str, interval, opener=opener)
            meta, pts = _extract_points(res)
            fetched.append((sym, _display_name(sym, meta), meta, pts))
        common_ts = sorted(set.intersection(*(set(p["ts"] for p in pts) for _, _, _, pts in fetched)))
        if len(common_ts) < 2:
            # Align by trading date when intraday clocks differ across exchanges
            by_date = [{p["dt"].strftime("%Y-%m-%d"): p for p in pts} for _, _, _, pts in fetched]
            common_dates = sorted(set.intersection(*(set(m.keys()) for m in by_date)))
            if len(common_dates) < 2:
                raise MarketDataError("Selected tickers do not share at least 2 overlapping observations.")
            aligned_labels = [dt.datetime.strptime(d, "%Y-%m-%d").strftime("%d %b") for d in common_dates]
            series_cols = {name: [date_map[d]["close"] for d in common_dates] for (_, name, _, _), date_map in zip(fetched, by_date)}
        else:
            ts_maps = [{p["ts"]: p for p in pts} for _, _, _, pts in fetched]
            fake_pts = [ts_maps[0][t] for t in common_ts]
            aligned_labels = _sparse_series_labels(fake_pts, range_str, interval)
            series_cols = {name: [m[t]["close"] for t in common_ts] for (_, name, _, _), m in zip(fetched, ts_maps)}

        names = list(series_cols.keys())
        is_pct = mode == "pct_change"
        base_vals = {name: series_cols[name][0] for name in names}
        norm_cols = {
            name: [round(((v / base_vals[name] - 1.0) * 100.0) if is_pct else (v / base_vals[name] * 100.0), 2) for v in vals]
            for name, vals in series_cols.items()
        }
        headers = ["Session", *names]
        csv_rows = [[aligned_labels[i], *[f"{norm_cols[n][i]:.2f}" for n in names]] for i in range(len(aligned_labels))]
        rows = [{headers[0]: r[0], **{n: norm_cols[n][i] for n in names}} for i, r in enumerate(csv_rows)]
        as_of, market_state = _format_as_of(fetched[0][2], fetched[0][3])
        return {
            "status": "ok",
            "preset": preset_id or None,
            "mode": mode,
            "symbols": symbols,
            "recommendedType": "multi-line",
            "recommendedEngine": "matplotlib",
            "interpolation": "monotone",
            "gridStyle": "dashed",
            "title": preset_cfg.get("title") or ("Cumulative % change" if is_pct else "Rebased comparison (Base 100)"),
            "subtitle": f"{range_str.upper()} comparison ({interval} interval)",
            "prefix": "",
            "suffix": "%" if is_pct else "",
            "decimals": 2 if is_pct else 1,
            "signed": is_pct,
            "referenceLine": {"value": 0.0 if is_pct else 100.0, "label": "0% Start" if is_pct else "Base 100"},
            "source": "Yahoo Finance (NSE/BSE market feed)",
            "sourceUrl": f"https://finance.yahoo.com/quote/{urllib.parse.quote(symbols[0], safe='')}",
            "asOf": as_of,
            "marketState": market_state,
            "headers": headers,
            "rows": rows,
            "dataText": _to_csv(headers, csv_rows),
            "summary": {n: norm_cols[n][-1] for n in names},
        }

    # Single-symbol Smallcase-style series
    sym = symbols[0]
    res = _fetch_yahoo_chart(sym, range_str, interval, opener=opener)
    meta, pts = _extract_points(res)
    if range_str == "1d":
        day_str = pts[-1]["dt"].strftime("%Y-%m-%d")
        today_pts = [p for p in pts if p["dt"].strftime("%Y-%m-%d") == day_str]
        if len(today_pts) >= 2:
            pts = today_pts
    labels = _sparse_series_labels(pts, range_str, interval)
    name = _display_name(sym, meta)
    headers = ["Session", name]
    csv_rows = [[labels[i], f"{p['close']:.2f}"] for i, p in enumerate(pts)]
    rows = [{"Session": labels[i], name: p["close"], "Timestamp": p["dt"].isoformat()} for i, p in enumerate(pts)]
    first_val = float(meta.get("chartPreviousClose") or pts[0]["close"])
    if range_str == "1d":
        try:
            d_res = _fetch_yahoo_chart(sym, "5d", "1d", opener=opener)
            _, d_pts = _extract_points(d_res)
            if len(d_pts) >= 2:
                first_val = float(d_pts[-2]["close"])
        except MarketDataError:
            pass
    last_val = float(pts[-1]["close"])
    diff = last_val - first_val
    pct = (diff / first_val * 100.0) if first_val else 0.0
    as_of, market_state = _format_as_of(meta, pts)
    return {
        "status": "ok",
        "preset": preset_id or None,
        "mode": "series",
        "symbols": [sym],
        "recommendedType": "area",
        "recommendedEngine": "svg",
        "interpolation": "monotone",
        "gridStyle": "dashed",
        "strokeGradient": True,
        "lineEndColor": "#0d9488",
        "lineGlow": True,
        "title": preset_cfg.get("title") or f"{name}",
        "subtitle": f"{pts[0]['dt'].strftime('%d %b')} – {pts[-1]['dt'].strftime('%d %b %Y')} ({pct:+.2f}% / {diff:+.2f} pts)",
        "prefix": "",
        "suffix": "",
        "decimals": 2,
        "signed": False,
        "referenceLine": {"value": round(first_val, 2), "label": f"Prev {first_val:,.2f}"},
        "source": "Yahoo Finance (NSE/BSE market feed)",
        "sourceUrl": f"https://finance.yahoo.com/quote/{urllib.parse.quote(sym, safe='')}",
        "asOf": as_of,
        "marketState": market_state,
        "headers": headers,
        "rows": rows,
        "dataText": _to_csv(headers, csv_rows),
        "summary": {
            "symbol": sym,
            "name": name,
            "startRef": round(first_val, 2),
            "startPoint": round(pts[0]["close"], 2),
            "latest": round(last_val, 2),
            "change": round(diff, 2),
            "changePct": round(pct, 2),
            "high": round(max(p["high"] for p in pts), 2),
            "low": round(min(p["low"] for p in pts), 2),
            "points": len(pts),
        },
    }
