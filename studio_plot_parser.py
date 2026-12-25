"""Data parsing, column inference, palettes, and metadata for Studio Matplotlib plots."""

from __future__ import annotations

import csv
import io
import json
import math
from typing import Any


PALETTES: dict[str, dict[str, Any]] = {
    "editorial": {
        "ink": "#1f2e2e",
        "muted": "#5c6d6d",
        "grid": "#d7e3df",
        "accent": "#15995b",
        "negative": "#bc4165",
        "series": ["#15995b", "#1e56a0", "#d97706", "#bc4165", "#6d4aff", "#0f766e"],
    },
    "mint-rose": {
        "ink": "#163c36",
        "muted": "#536b65",
        "grid": "#d2e4dc",
        "accent": "#19745c",
        "negative": "#b84762",
        "series": ["#19745c", "#286ca5", "#d97706", "#b84762", "#7c3aed", "#0d9488"],
    },
    "ocean-amber": {
        "ink": "#172d4a",
        "muted": "#52657c",
        "grid": "#d5e0ec",
        "accent": "#286ca5",
        "negative": "#c25e1a",
        "series": ["#286ca5", "#d97706", "#15995b", "#bc4165", "#4f46e5", "#0284c7"],
    },
    "coastal": {
        "ink": "#242954",
        "muted": "#606480",
        "grid": "#d4d7ec",
        "accent": "#237de2",
        "negative": "#c6427e",
        "series": ["#237de2", "#514c9d", "#15995b", "#c6427e", "#d97706", "#0891b2"],
    },
    "festive": {
        "ink": "#fff1a4",
        "muted": "#d3b8ed",
        "grid": "#57418a",
        "accent": "#ef47ad",
        "negative": "#f59e0b",
        "series": ["#ef47ad", "#38bdf8", "#fbbf24", "#34d399", "#a78bfa", "#fb7185"],
    },
}

PLOT_TYPES: list[dict[str, Any]] = [
    {"id": "bar", "label": "Column Bar", "minSeries": 1, "maxSeries": 1, "category": "categorical"},
    {"id": "horizontal-bar", "label": "Horizontal Bar", "minSeries": 1, "maxSeries": 1, "category": "categorical"},
    {"id": "grouped-bar", "label": "Grouped Bars", "minSeries": 1, "maxSeries": 6, "category": "categorical"},
    {"id": "stacked-bar", "label": "Stacked Bars", "minSeries": 1, "maxSeries": 6, "category": "categorical"},
    {"id": "waterfall", "label": "Waterfall Bridge", "minSeries": 1, "maxSeries": 1, "category": "financial"},
    {"id": "lollipop", "label": "Lollipop Stem", "minSeries": 1, "maxSeries": 1, "category": "categorical"},
    {"id": "line", "label": "Line Trend", "minSeries": 1, "maxSeries": 1, "category": "series"},
    {"id": "multi-line", "label": "Multi-Line Compare", "minSeries": 1, "maxSeries": 6, "category": "series"},
    {"id": "area", "label": "Area Fill", "minSeries": 1, "maxSeries": 3, "category": "series"},
    {"id": "stacked-area", "label": "Stacked Area Mix", "minSeries": 1, "maxSeries": 6, "category": "series"},
    {"id": "dual-axis", "label": "Dual Y-Axis", "minSeries": 2, "maxSeries": 2, "category": "series"},
    {"id": "candlestick", "label": "Candlestick (OHLC)", "minSeries": 4, "maxSeries": 5, "category": "financial"},
    {"id": "donut", "label": "Donut Allocation", "minSeries": 1, "maxSeries": 1, "category": "proportion"},
    {"id": "heatmap", "label": "Matrix Heatmap", "minSeries": 1, "maxSeries": 8, "category": "matrix"},
    {"id": "histogram", "label": "Distribution Histogram", "minSeries": 1, "maxSeries": 1, "category": "distribution"},
    {"id": "scatter", "label": "Scatter / Bubble", "minSeries": 1, "maxSeries": 2, "category": "series"},
]

SUPPORTED_PLOT_TYPE_IDS = {item["id"] for item in PLOT_TYPES}

SAMPLE_DATASETS: dict[str, dict[str, Any]] = {
    "stock_movers": {
        "label": "Sample: Stock Movers (%)",
        "type": "horizontal-bar",
        "preset": "mint-rose",
        "title": "Illustrative sample stock movers",
        "subtitle": "Day change (%) across selected large-cap names",
        "suffix": "%",
        "decimals": 2,
        "signed": True,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Company,Return\nHCLTech,6.42\nTCS,4.89\nInfosys,4.69\nAsian Paints,-2.98\nWipro,2.14",
    },
    "multi_line": {
        "label": "Sample: Two-Series Trend",
        "type": "multi-line",
        "preset": "ocean-amber",
        "title": "Illustrative weekly index vs IT index",
        "subtitle": "Rebased to 100 at session start",
        "suffix": "",
        "decimals": 1,
        "signed": False,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Session,Benchmark,TechIndex\nMon,100.0,100.0\nTue,100.8,101.6\nWed,100.4,102.9\nThu,101.3,104.2\nFri,101.6,106.1",
    },
    "grouped_quarters": {
        "label": "Sample: Quarterly Revenue",
        "type": "grouped-bar",
        "preset": "editorial",
        "title": "Illustrative quarterly segments",
        "subtitle": "Comparative values across quarters",
        "prefix": "",
        "suffix": "",
        "decimals": 0,
        "signed": False,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Quarter,Retail,Institutional,Advisory\nQ1,42,58,19\nQ2,48,61,23\nQ3,55,67,29\nQ4,62,74,34",
    },
    "allocation_donut": {
        "label": "Sample: Portfolio Mix",
        "type": "donut",
        "preset": "coastal",
        "title": "Illustrative portfolio mix",
        "subtitle": "Weight across asset classes",
        "suffix": "%",
        "decimals": 0,
        "signed": False,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Asset,Allocation\nLarge Cap,45\nMid Cap,25\nBonds,20\nCash,10",
    },
    "ohlc_candles": {
        "label": "Sample: Price Candles",
        "type": "candlestick",
        "preset": "editorial",
        "title": "Illustrative 5-day OHLC candles",
        "subtitle": "Open, High, Low, Close price action",
        "suffix": "",
        "decimals": 1,
        "signed": False,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Day,Open,High,Low,Close\nMon,2410,2445,2398,2438\nTue,2438,2462,2420,2426\nWed,2426,2450,2405,2444\nThu,2444,2488,2440,2481\nFri,2481,2502,2468,2495",
    },
    "smallcase_curve": {
        "label": "Sample: Weekly Curve",
        "type": "area",
        "preset": "editorial",
        "interpolation": "monotone",
        "gridStyle": "dashed",
        "title": "Illustrative weekly index trend",
        "subtitle": "Smooth area curve with sparse day ticks",
        "suffix": "",
        "decimals": 1,
        "signed": False,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Session,Index\nMON,25240\n,25210\nTUE,25390\n,25465\nWED,25295\n,25180\nTHU,25310\n,25490\nFRI,25690\n,25795",
    },
    "waterfall_bridge": {
        "label": "Sample: Waterfall Bridge",
        "type": "waterfall",
        "preset": "mint-rose",
        "title": "Illustrative return attribution (%)",
        "subtitle": "Contribution by driver",
        "suffix": "%",
        "decimals": 1,
        "signed": True,
        "source": "Illustrative sample dataset",
        "asOf": "Sample preview",
        "dataText": "Step,Impact\nCore Equity,4.2\nRate Drag,-1.1\nIT Rally,2.3\nFees,-0.4",
    },
}


class PlotSpecError(ValueError):
    """Raised when chart data or styling parameters are invalid."""


def get_plot_options() -> dict[str, Any]:
    """Return UI and MCP discovery metadata for Matplotlib plotting."""
    return {
        "engine": "matplotlib",
        "chartTypes": PLOT_TYPES,
        "palettes": {
            name: {
                "ink": val["ink"],
                "accent": val["accent"],
                "negative": val["negative"],
                "series": val["series"],
            }
            for name, val in PALETTES.items()
        },
        "samples": SAMPLE_DATASETS,
        "limits": {
            "maxRows": 500,
            "maxColumns": 12,
            "minWidth": 320,
            "maxWidth": 2400,
            "minHeight": 240,
            "maxHeight": 2400,
            "minDpi": 72,
            "maxDpi": 400,
            "maxPixels": 40_000_000,
            "maxBytes": 200_000,
        },
    }


def _to_float(raw: Any, field_name: str) -> float:
    if isinstance(raw, bool):
        raise PlotSpecError(f"Expected numeric value for '{field_name}', got boolean.")
    if isinstance(raw, (int, float)):
        val = float(raw)
        if not math.isfinite(val):
            raise PlotSpecError(f"Non-finite value for '{field_name}'.")
        return val
    text = "" if raw is None else str(raw).strip()
    if not text:
        raise PlotSpecError(f"Missing numeric value in column '{field_name}'.")
    cleaned = text.replace(",", "").replace("%", "").replace("₹", "").replace("$", "").strip()
    try:
        val = float(cleaned)
    except ValueError as exc:
        raise PlotSpecError(f"Non-numeric value '{text}' in column '{field_name}'.") from exc
    if not math.isfinite(val):
        raise PlotSpecError(f"Non-finite value '{text}' in column '{field_name}'.")
    return val


def _looks_numeric(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, (int, float)):
        return math.isfinite(float(value))
    text = "" if value is None else str(value).strip()
    if not text:
        return False
    cleaned = text.replace(",", "").replace("%", "").replace("₹", "").replace("$", "").strip()
    try:
        return math.isfinite(float(cleaned))
    except ValueError:
        return False


def _reject_json_constant(token: str) -> Any:
    raise PlotSpecError(f"Invalid non-finite JSON token: {token}")


def _detect_delimiter(first_line: str) -> str:
    in_quote = False
    counts = {"\t": 0, ";": 0, ",": 0}
    for ch in first_line:
        if ch == '"':
            in_quote = not in_quote
        elif not in_quote and ch in counts:
            counts[ch] += 1
    if counts["\t"] > 0:
        return "\t"
    if counts[";"] > counts[","]:
        return ";"
    return ","


def _parse_rfc_delimited(text: str, sep: str) -> list[list[str]]:
    records: list[list[str]] = []
    row: list[str] = []
    cell: list[str] = []
    quoted = False
    closed = False
    n = len(text)
    i = 0
    while i <= n:
        ch = "\n" if i == n else text[i]
        if quoted:
            if ch == '"':
                if i + 1 < n and text[i + 1] == '"':
                    cell.append('"')
                    i += 1
                else:
                    quoted = False
                    closed = True
            else:
                cell.append(ch)
        elif ch == '"':
            if cell or closed:
                raise PlotSpecError("Malformed CSV quote.")
            quoted = True
        elif ch == sep or ch in ("\n", "\r"):
            row.append("".join(cell))
            cell = []
            closed = False
            if ch != sep:
                if any(v.strip() for v in row):
                    records.append(row)
                row = []
                if ch == "\r" and i + 1 < n and text[i + 1] == "\n":
                    i += 1
        else:
            if closed and not ch.isspace():
                raise PlotSpecError("Malformed CSV characters after closing quote.")
            cell.append(ch)
        i += 1
    if quoted:
        raise PlotSpecError("Unclosed CSV quote.")
    return records


def _parse_rows_from_spec(spec: dict[str, Any]) -> tuple[list[str], list[dict[str, Any]]]:
    raw_data = spec.get("data")
    data_text = spec.get("dataText")

    if isinstance(raw_data, str) and not data_text:
        data_text = raw_data
        raw_data = None

    if isinstance(raw_data, list):
        if not raw_data:
            raise PlotSpecError("Enter at least 1 data row before plotting.")
        if len(raw_data) > 500:
            raise PlotSpecError("At most 500 rows are supported per plot.")
        if not all(isinstance(row, dict) for row in raw_data):
            raise PlotSpecError("JSON data must be a list of row objects.")
        headers: list[str] = []
        seen: set[str] = set()
        for row in raw_data:
            for key, val in row.items():
                k = str(key).strip()
                if not k:
                    raise PlotSpecError("JSON rows contain an empty column name.")
                if isinstance(val, (int, float)) and not isinstance(val, bool) and not math.isfinite(float(val)):
                    raise PlotSpecError(f"Non-finite number in column '{k}'.")
                if k not in seen:
                    seen.add(k)
                    headers.append(k)
        if not headers:
            raise PlotSpecError("Rows contain no columns.")
        if len(headers) > 12:
            raise PlotSpecError("At most 12 columns are supported per plot.")
        return headers, [{str(k).strip(): v for k, v in row.items()} for row in raw_data]

    if not isinstance(data_text, str) or not data_text.strip():
        raise PlotSpecError("Enter table data or paste CSV / Excel TSV / JSON before plotting.")
    if len(data_text.encode("utf-8")) > 200_000:
        raise PlotSpecError("Table data exceeds the 200 KB limit.")

    trimmed = data_text.lstrip("\ufeff").strip()
    if trimmed.startswith("["):
        try:
            parsed = json.loads(trimmed, parse_constant=_reject_json_constant)
        except json.JSONDecodeError as exc:
            raise PlotSpecError(f"Invalid JSON data: {exc.msg}") from exc
        if not isinstance(parsed, list):
            raise PlotSpecError("JSON data must be an array of objects.")
        return _parse_rows_from_spec({**spec, "data": parsed, "dataText": None})

    first_nl = trimmed.find("\n")
    first_line = trimmed if first_nl == -1 else trimmed[:first_nl]
    sep = _detect_delimiter(first_line)
    records = _parse_rfc_delimited(trimmed, sep)
    if len(records) < 2:
        raise PlotSpecError("Include a header row and at least 1 data row.")
    headers = [h.strip() for h in records[0]]
    if not headers or any(not h for h in headers):
        raise PlotSpecError("Header row contains an empty column name.")
    if len(set(headers)) != len(headers):
        raise PlotSpecError("Column headers must be unique.")
    if len(headers) > 12:
        raise PlotSpecError("At most 12 columns are supported per plot.")

    rows: list[dict[str, Any]] = []
    for idx, values in enumerate(records[1:], start=2):
        if len(values) != len(headers):
            raise PlotSpecError(f"Row {idx} has {len(values)} columns, expected {len(headers)}.")
        rows.append({headers[i]: values[i].strip() for i in range(len(headers))})
    if len(rows) > 500:
        raise PlotSpecError("At most 500 rows are supported per plot.")
    return headers, rows


def _resolve_columns(
    plot_type: str,
    headers: list[str],
    rows: list[dict[str, Any]],
    label_col: Any,
    value_cols: Any,
) -> tuple[str | None, list[str]]:
    if label_col is not None and label_col != "" and label_col not in headers:
        raise PlotSpecError(f"Label column not found: {label_col}")
    if value_cols is not None:
        if not isinstance(value_cols, list):
            raise PlotSpecError("valueColumns must be a list of column names.")
        missing = [c for c in value_cols if c not in headers]
        if missing:
            raise PlotSpecError(f"Column not found: {missing[0]}")

    numeric_cols = [h for h in headers if all(_looks_numeric(r.get(h)) for r in rows)]

    if plot_type == "histogram":
        chosen = value_cols if value_cols else numeric_cols[:1]
        if not chosen:
            raise PlotSpecError("Histogram needs at least 1 numeric column.")
        return None, [chosen[0]]

    if plot_type == "candlestick":
        if value_cols and len(value_cols) >= 4:
            series = list(dict.fromkeys(value_cols[:5]))
        else:
            by_lower = {h.lower(): h for h in headers}
            ohlc = [by_lower.get(k) for k in ("open", "high", "low", "close")]
            if all(ohlc):
                series = [c for c in ohlc if c]
                if "volume" in by_lower and by_lower["volume"] not in series:
                    series.append(by_lower["volume"])
            elif len(numeric_cols) >= 4:
                series = numeric_cols[:5] if len(numeric_cols) >= 5 else numeric_cols[:4]
            else:
                raise PlotSpecError("Candlestick needs 4 numeric columns: Open, High, Low, Close.")
        chosen_label = label_col if label_col else next((h for h in headers if h not in series), None)
        return chosen_label, series

    if plot_type == "scatter" and not value_cols and len(numeric_cols) >= 2 and not label_col:
        non_num = [h for h in headers if h not in numeric_cols]
        return (non_num[0] if non_num else None), numeric_cols[:2]

    chosen_label = label_col if label_col else None
    if not chosen_label:
        non_num = [h for h in headers if h not in numeric_cols]
        preferred = next(
            (h for h in headers if h.lower() in {"label", "category", "name", "date", "day", "month", "quarter", "x"}),
            None,
        )
        chosen_label = non_num[0] if non_num else (preferred or headers[0])

    if value_cols:
        chosen_values = list(dict.fromkeys(value_cols))
    else:
        chosen_values = [h for h in numeric_cols if h != chosen_label] or [h for h in headers if h != chosen_label]

    if not chosen_values:
        raise PlotSpecError("Need at least 1 numeric column to plot.")
    if plot_type == "dual-axis" and len(chosen_values) < 2:
        raise PlotSpecError("Dual Y-Axis requires at least 2 numeric columns.")
    return chosen_label, chosen_values


def inspect_data(spec: dict[str, Any] | str, preview_limit: int | None = 100) -> dict[str, Any]:
    """Parse CSV/TSV/JSON data and suggest column mappings without rendering an image."""
    payload = {"dataText": spec} if isinstance(spec, str) else dict(spec or {})
    plot_type = str(payload.get("type") or "horizontal-bar").strip()
    if plot_type not in SUPPORTED_PLOT_TYPE_IDS:
        plot_type = "horizontal-bar"
    headers, rows = _parse_rows_from_spec(payload)
    numeric_cols = [h for h in headers if all(_looks_numeric(r.get(h)) for r in rows)]
    label_col, value_cols = _resolve_columns(
        plot_type, headers, rows, payload.get("labelColumn"), payload.get("valueColumns")
    )
    return {
        "status": "ok",
        "headers": headers,
        "rowCount": len(rows),
        "numericColumns": numeric_cols,
        "suggestedLabelColumn": label_col,
        "suggestedValueColumns": value_cols,
        "rows": rows if preview_limit is None else rows[:preview_limit],
    }


def convert_to_svg_spec(spec: dict[str, Any]) -> dict[str, Any]:
    """Normalize a chart spec (converting tabular dataText to SVG chart data)."""
    out = {k: v for k, v in spec.items() if k != "engine"}
    if isinstance(out.get("dataText"), str) and not isinstance(out.get("data"), list):
        chart_type = out.get("type") or "horizontal-bar"
        parsed_info = inspect_data(out, preview_limit=None)
        label_k = out.get("labelColumn") or parsed_info["suggestedLabelColumn"]
        val_cols_raw = out.get("valueColumns")
        val_cols = (
            [val_cols_raw]
            if isinstance(val_cols_raw, str)
            else (
                list(val_cols_raw)
                if isinstance(val_cols_raw, list) and val_cols_raw
                else list(parsed_info["suggestedValueColumns"] or [])
            )
        )
        if not val_cols:
            raise PlotSpecError("Could not detect a numeric value column.")
        if chart_type in {"multi-line", "grouped-bar", "stacked-bar"}:
            rows_out = []
            for idx, r in enumerate(parsed_info["rows"]):
                raw_lbl = r.get(label_k)
                lbl = "" if raw_lbl is None else str(raw_lbl).strip()
                item: dict[str, Any] = {"label": lbl if lbl != "" else f"#{idx + 1}"}
                if chart_type == "multi-line":
                    item["label"] = lbl
                    item["x"] = _to_float(raw_lbl, label_k) if _looks_numeric(raw_lbl) else float(idx)
                for c in val_cols:
                    item[c] = _to_float(r.get(c), c)
                rows_out.append(item)
            out["data"] = rows_out
            out["labelColumn"] = "label"
            out["valueColumns"] = val_cols
            return out

        val_k = val_cols[0]
        is_cat = chart_type in {"bar", "horizontal-bar", "lollipop", "proportion", "donut", "waterfall"}
        rows_out = []
        has_any_lbl = any((r.get(label_k) is not None and str(r.get(label_k)).strip() != "") for r in parsed_info["rows"])
        for idx, r in enumerate(parsed_info["rows"]):
            num_v = _to_float(r.get(val_k), val_k)
            raw_lbl = r.get(label_k)
            lbl = "" if raw_lbl is None else str(raw_lbl).strip()
            if is_cat:
                rows_out.append({"label": lbl if lbl != "" else f"#{idx + 1}", "value": num_v})
            else:
                x_num = _to_float(raw_lbl, label_k) if _looks_numeric(raw_lbl) else float(idx)
                rows_out.append({"x": x_num, "y": num_v, "label": lbl if has_any_lbl else (lbl or f"#{idx + 1}")})
        out["data"] = rows_out
    return out
