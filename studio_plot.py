"""Thread-safe Matplotlib plotting engine for Doom Studios and MCP agents.

Uses Matplotlib's object-oriented Figure + FigureCanvasAgg API (never pyplot)
under a render lock to generate transparent 300 DPI charts that float cleanly
over DOOM pastel canvases without enclosing container boxes.
"""

from __future__ import annotations

import base64
import io
import math
import re
import threading
import uuid
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.colors as mcolors  # noqa: E402
from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.collections import LineCollection  # noqa: E402
from matplotlib.patches import PathPatch, Polygon, Rectangle  # noqa: E402
from matplotlib.path import Path as MplPath  # noqa: E402
import numpy as np  # noqa: E402

from studio_plot_parser import (  # noqa: E402
    PALETTES,
    PLOT_TYPES,
    SAMPLE_DATASETS,
    SUPPORTED_PLOT_TYPE_IDS,
    PlotSpecError,
    _parse_rows_from_spec,
    _resolve_columns,
    _to_float,
    inspect_data,
)

_RENDER_LOCK = threading.Lock()
_FONT_FAMILIES = ["Segoe UI", "DejaVu Sans", "Arial"]
_HTTP_URL_RE = re.compile(r"^https?://\S+$", re.IGNORECASE)


def get_plot_options() -> dict[str, Any]:
    """Return UI and MCP discovery metadata with Matplotlib version."""
    from studio_plot_parser import get_plot_options as _base_opts
    opts = _base_opts()
    opts["matplotlibVersion"] = matplotlib.__version__
    return opts


def _parse_int(raw: Any, name: str, default: int, lo: int, hi: int) -> int:
    if raw is None or raw == "":
        return default
    if isinstance(raw, bool):
        raise PlotSpecError(f"{name} must be an integer between {lo} and {hi}.")
    try:
        val = int(raw) if isinstance(raw, int) else int(float(raw)) if float(raw).is_integer() else None
    except (TypeError, ValueError) as exc:
        raise PlotSpecError(f"{name} must be an integer between {lo} and {hi}.") from exc
    if val is None or val < lo or val > hi:
        raise PlotSpecError(f"{name} must be between {lo} and {hi}.")
    return val


def _fmt_number(value: float, decimals: int, prefix: str, suffix: str, signed: bool) -> str:
    val = 0.0 if abs(value) < 1e-10 else value
    sign = "+" if signed and val > 0 else ("-" if val < 0 else "")
    return f"{sign}{prefix}{abs(val):,.{decimals}f}{suffix}"


def _rgba_hex(color_hex: str, alpha: float) -> tuple[float, float, float, float]:
    r, g, b = mcolors.to_rgb(color_hex)
    return (r, g, b, max(0.0, min(1.0, alpha)))


def _luminance(color_val: Any) -> float:
    r, g, b = mcolors.to_rgb(color_val)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _disable_mathtext(ax: Any) -> None:
    for artist in list(ax.get_xticklabels()) + list(ax.get_yticklabels()):
        artist.set_parse_math(False)
    leg = ax.get_legend()
    if leg:
        for txt in leg.get_texts():
            txt.set_parse_math(False)


def _monotone_curve(x: np.ndarray, y: np.ndarray, samples_per_seg: int = 24) -> tuple[np.ndarray, np.ndarray]:
    """Fritsch-Carlson monotone cubic Hermite interpolation (no overshoot)."""
    n = len(x)
    if n < 2:
        return x, y
    dx = np.diff(x)
    if np.any(dx <= 0):
        return x, y
    d = np.diff(y) / dx
    m = np.zeros(n, dtype=float)
    m[0] = d[0]
    m[-1] = d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            m[i] = 2.0 / (1.0 / d[i - 1] + 1.0 / d[i])
    xs, ys = [], []
    t = np.linspace(0.0, 1.0, samples_per_seg, endpoint=False)
    h00 = 2 * t**3 - 3 * t**2 + 1
    h10 = t**3 - 2 * t**2 + t
    h01 = -2 * t**3 + 3 * t**2
    h11 = t**3 - t**2
    for i in range(n - 1):
        xs.append(x[i] + t * dx[i])
        ys.append(h00 * y[i] + h10 * dx[i] * m[i] + h01 * y[i + 1] + h11 * dx[i] * m[i + 1])
    xs.append(np.array([x[-1]]))
    ys.append(np.array([y[-1]]))
    return np.concatenate(xs), np.concatenate(ys)


def _draw_gradient_area(
    ax: Any,
    x_vals: np.ndarray,
    y_vals: np.ndarray,
    y_base: float,
    col_hex: str,
    top_alpha: float = 0.28,
    bottom_alpha: float = 0.0,
    zorder: int = 2,
    mid_col: str | None = None,
    mid_alpha: float | None = None,
    end_col: str | None = None,
) -> None:
    if len(x_vals) < 2:
        return
    ymax = float(np.max(y_vals))
    ymin = min(float(y_base), float(np.min(y_vals)))
    if ymax <= ymin:
        return
    r0, g0, b0 = mcolors.to_rgb(col_hex)
    r2, g2, b2 = mcolors.to_rgb(end_col or col_hex)
    grad = np.zeros((256, 1, 4), dtype=float)
    if mid_col or mid_alpha is not None:
        rm, gm, bm = mcolors.to_rgb(mid_col or col_hex)
        am = ((top_alpha + bottom_alpha) * 0.5) if mid_alpha is None else mid_alpha
        grad[:128, 0, 0] = np.linspace(r0, rm, 128)
        grad[:128, 0, 1] = np.linspace(g0, gm, 128)
        grad[:128, 0, 2] = np.linspace(b0, bm, 128)
        grad[:128, 0, 3] = np.linspace(top_alpha, am, 128)
        grad[128:, 0, 0] = np.linspace(rm, r2, 128)
        grad[128:, 0, 1] = np.linspace(gm, g2, 128)
        grad[128:, 0, 2] = np.linspace(bm, b2, 128)
        grad[128:, 0, 3] = np.linspace(am, bottom_alpha, 128)
    else:
        grad[:, 0, 0] = np.linspace(r0, r2, 256)
        grad[:, 0, 1] = np.linspace(g0, g2, 256)
        grad[:, 0, 2] = np.linspace(b0, b2, 256)
        grad[:, 0, 3] = np.linspace(top_alpha, bottom_alpha, 256)
    verts = np.column_stack([
        np.concatenate([[x_vals[0]], x_vals, [x_vals[-1]]]),
        np.concatenate([[y_base], y_vals, [y_base]]),
    ])
    patch = PathPatch(MplPath(verts), facecolor="none", edgecolor="none")
    ax.add_patch(patch)
    im = ax.imshow(
        grad,
        extent=(float(x_vals[0]), float(x_vals[-1]), ymin, ymax),
        origin="upper",
        aspect="auto",
        zorder=zorder,
    )
    im.set_clip_path(patch)


def _draw_gradient_curve(
    ax: Any,
    x_vals: np.ndarray,
    y_vals: np.ndarray,
    start_col: str,
    end_col: str | None = None,
    mid_col: str | None = None,
    direction: str = "horizontal",
    lw: float = 2.8,
    glow: bool = False,
    zorder: float = 4,
    label: str | None = None,
) -> None:
    if len(x_vals) < 2:
        return
    use_grad = bool(end_col) and (end_col.lower() != start_col.lower() or bool(mid_col))
    if not use_grad:
        if glow:
            ax.plot(x_vals, y_vals, color=_rgba_hex(start_col, 0.15), linewidth=lw * 2.5, solid_capstyle="round", zorder=zorder - 0.4)
            ax.plot(x_vals, y_vals, color=_rgba_hex(start_col, 0.06), linewidth=lw * 4.2, solid_capstyle="round", zorder=zorder - 0.5)
        ax.plot(x_vals, y_vals, color=start_col, linewidth=lw, solid_capstyle="round", label=label, zorder=zorder)
        return
    pts = np.column_stack([x_vals, y_vals]).reshape(-1, 1, 2)
    segs = np.concatenate([pts[:-1], pts[1:]], axis=1)
    if direction == "vertical":
        mids = 0.5 * (y_vals[:-1] + y_vals[1:])
        lo, hi = float(np.min(y_vals)), float(np.max(y_vals))
    else:
        mids = 0.5 * (x_vals[:-1] + x_vals[1:])
        lo, hi = float(x_vals[0]), float(x_vals[-1])
    span = (hi - lo) or 1.0
    t_vals = np.clip((mids - lo) / span, 0.0, 1.0)
    stops = [start_col, mid_col, end_col] if mid_col else [start_col, end_col]
    cmap = mcolors.LinearSegmentedColormap.from_list("curve_grad", stops)
    seg_cols = cmap(t_vals)
    if glow:
        g1 = seg_cols.copy()
        g1[:, 3] = 0.15
        g2 = seg_cols.copy()
        g2[:, 3] = 0.06
        ax.add_collection(LineCollection(segs, colors=g2, linewidths=lw * 4.2, capstyle="round", joinstyle="round", zorder=zorder - 0.5))
        ax.add_collection(LineCollection(segs, colors=g1, linewidths=lw * 2.5, capstyle="round", joinstyle="round", zorder=zorder - 0.4))
    ax.add_collection(LineCollection(segs, colors=seg_cols, linewidths=lw, capstyle="round", joinstyle="round", zorder=zorder))
    if label:
        ax.plot([], [], color=end_col, linewidth=lw, label=label)


def _sparse_xtick_indices(labels: list[str], max_auto: int = 8) -> list[int]:
    non_empty = [i for i, lbl in enumerate(labels) if lbl != ""]
    if 0 < len(non_empty) < len(labels):
        if len(non_empty) <= 9:
            return non_empty
        return sorted({non_empty[round(i * (len(non_empty) - 1) / 7)] for i in range(8)})
    step = max(1, math.ceil(len(labels) / max_auto))
    return list(range(0, len(labels), step))


def _parse_ref_line(raw: Any) -> dict[str, Any] | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        return {"value": val, "label": "", "color": None} if math.isfinite(val) else None
    if not isinstance(raw, dict):
        raise PlotSpecError("Invalid referenceLine specification.")
    val = _to_float(raw.get("value"), "referenceLine.value")
    lbl = str(raw.get("label") or "").strip()[:60]
    col = raw.get("color")
    if col is not None and (not isinstance(col, str) or not mcolors.is_color_like(col)):
        raise PlotSpecError("Invalid referenceLine color.")
    align = str(raw.get("align") or "auto").strip().lower()
    if align not in {"left", "right", "auto"}:
        raise PlotSpecError("referenceLine.align must be left, right, or auto.")
    return {"value": val, "label": lbl, "color": col, "align": align}


def _apply_grid_style(ax: Any, grid_color: str, grid_style: str, vertical_grid: bool, axis: str = "y") -> None:
    if grid_style == "none":
        ax.grid(False)
        return
    ls = (0, (4, 4)) if grid_style == "dashed" else "-"
    if axis in {"y", "both"}:
        ax.yaxis.grid(True, color=grid_color, linestyle=ls, linewidth=0.85, alpha=0.82, zorder=1)
    if vertical_grid or axis == "both":
        ax.xaxis.grid(True, color=grid_color, linestyle=ls, linewidth=0.85, alpha=0.7, zorder=1)


def _draw_bars(ax: Any, plot_type: str, labels: list[str], series: dict[str, list[float]], value_cols: list[str], pal: dict[str, Any], fmt: Any, show_values: bool, grid_style: str, rows: list[dict[str, Any]]) -> None:
    ink, muted, grid, accent, negative, colors = pal["ink"], pal["muted"], pal["grid"], pal["accent"], pal["negative"], pal["series"]
    fopts = {"fontfamily": _FONT_FAMILIES, "parse_math": False}

    if plot_type in {"horizontal-bar", "lollipop"}:
        vals = series[value_cols[0]]
        y_pos = np.arange(len(labels))
        row_cols = [negative if v < 0 else accent for v in vals]
        if plot_type == "lollipop":
            ax.hlines(y_pos, 0, vals, color=row_cols, linewidth=2.6, zorder=3)
            ax.scatter(vals, y_pos, s=85, color=row_cols, zorder=4)
        else:
            ax.barh(y_pos, vals, height=0.56, color=row_cols, edgecolor="none", zorder=3)
        ax.set_yticks(y_pos, labels=labels, fontsize=11, color=ink, fontweight="bold")
        ax.invert_yaxis()
        ax.axvline(0, color=muted, linewidth=1.1, zorder=2)
        _apply_grid_style(ax, grid, grid_style if grid_style != "dashed" else "solid", True, axis="x")
        ax.spines["left"].set_visible(False)
        vmin, vmax = min(0.0, *vals), max(0.0, *vals)
        span = abs(vmax - vmin) or max(abs(vmax), 1.0)
        ax.set_xlim(vmin - (0.20 * span if vmin < 0 else 0.02 * span), vmax + 0.22 * span)
        if show_values:
            for idx, v in enumerate(vals):
                off = 0.025 * span if v >= 0 else -0.025 * span
                ax.text(v + off, idx, fmt(v), va="center", ha="left" if v >= 0 else "right", fontsize=10.5, fontweight="bold", color=negative if v < 0 else accent, **fopts)
        return

    x_pos = np.arange(len(labels))
    if plot_type == "waterfall":
        vals = series[value_cols[0]]
        starts, ends, bar_cols = [], [], []
        run = 0.0
        for idx, v in enumerate(vals):
            is_tot = bool(rows[idx].get("isTotal")) if idx < len(rows) else False
            s_val = 0.0 if is_tot else run
            e_val = v if is_tot else run + v
            if not is_tot:
                run = e_val
            starts.append(s_val)
            ends.append(e_val)
            bar_cols.append(ink if is_tot else (negative if v < 0 else accent))
        vmin = min(0.0, *starts, *ends)
        vmax = max(0.0, *starts, *ends)
        span = abs(vmax - vmin) or 1.0
        ax.set_ylim(vmin - (0.14 * span if vmin < 0 else 0.02 * span), vmax + 0.16 * span)
        for i in range(len(labels)):
            bot = min(starts[i], ends[i])
            h_bar = max(abs(ends[i] - starts[i]), span * 0.004)
            ax.bar(x_pos[i], h_bar, bottom=bot, width=0.56, color=bar_cols[i], edgecolor="none", zorder=3)
            if i < len(labels) - 1:
                ax.plot([x_pos[i] + 0.28, x_pos[i + 1] - 0.28], [ends[i], ends[i]], color=muted, linestyle=":", linewidth=1.1, zorder=2)
            if show_values:
                top_y = max(starts[i], ends[i])
                bot_y = min(starts[i], ends[i])
                up = ends[i] >= starts[i]
                ax.text(x_pos[i], (top_y + 0.02 * span) if up else (bot_y - 0.02 * span), fmt(vals[i]), ha="center", va="bottom" if up else "top", fontsize=9.8, fontweight="bold", color=bar_cols[i], **fopts)
        ax.set_xticks(x_pos, labels=labels, fontsize=10.5, color=ink)
        ax.axhline(0, color=muted, linewidth=1.1, zorder=2)
        _apply_grid_style(ax, grid, grid_style, False, axis="y")
        return

    if plot_type == "bar":
        vals = series[value_cols[0]]
        bars = ax.bar(x_pos, vals, width=0.54, color=[negative if v < 0 else accent for v in vals], edgecolor="none", zorder=3)
        ax.set_xticks(x_pos, labels=labels, fontsize=10.5, color=ink)
        ax.axhline(0, color=muted, linewidth=1.1, zorder=2)
        _apply_grid_style(ax, grid, grid_style, False, axis="y")
        vmin, vmax = min(0.0, *vals), max(0.0, *vals)
        span = abs(vmax - vmin) or max(abs(vmax), 1.0)
        ax.set_ylim(vmin - (0.15 * span if vmin < 0 else 0.0), vmax + 0.16 * span)
        if show_values:
            for bar, v in zip(bars, vals):
                dy = 0.02 * span if v >= 0 else -0.02 * span
                ax.text(bar.get_x() + bar.get_width() / 2, v + dy, fmt(v), ha="center", va="bottom" if v >= 0 else "top", fontsize=10, fontweight="bold", color=ink, **fopts)
        return

    n_ser = len(value_cols)
    if plot_type == "grouped-bar":
        bar_w = 0.72 / max(1, n_ser)
        all_vals = [v for col in value_cols for v in series[col]]
        vmin, vmax = min(0.0, *all_vals), max(0.0, *all_vals)
        span = abs(vmax - vmin) or max(abs(vmax), 1.0)
        ax.set_ylim(vmin - (0.12 * span if vmin < 0 else 0.0), vmax + 0.16 * span)
        for idx, col in enumerate(value_cols):
            offset = (idx - (n_ser - 1) / 2.0) * bar_w
            bars = ax.bar(x_pos + offset, series[col], width=bar_w * 0.9, color=colors[idx % len(colors)], label=col, zorder=3)
            if show_values and len(labels) * n_ser <= 18:
                for bar, v in zip(bars, series[col]):
                    ax.text(bar.get_x() + bar.get_width() / 2, v + (0.018 * span if v >= 0 else -0.018 * span), fmt(v), ha="center", va="bottom" if v >= 0 else "top", fontsize=8.5, fontweight="bold", color=ink, **fopts)
    else:
        pos_bot, neg_bot = np.zeros(len(labels)), np.zeros(len(labels))
        for idx, col in enumerate(value_cols):
            arr = np.array(series[col], dtype=float)
            pos, neg = np.where(arr >= 0, arr, 0.0), np.where(arr < 0, arr, 0.0)
            labeled = False
            if np.any(pos > 0) or not np.any(neg < 0):
                ax.bar(x_pos, pos, bottom=pos_bot, width=0.54, color=colors[idx % len(colors)], label=col, zorder=3)
                pos_bot += pos
                labeled = True
            if np.any(neg < 0):
                ax.bar(x_pos, neg, bottom=neg_bot, width=0.54, color=colors[idx % len(colors)], label=None if labeled else col, zorder=3)
                neg_bot += neg
        y_top = max(float(np.max(pos_bot)) * 1.15, 0.05) if float(np.max(pos_bot)) > 0 else 1.0
        ax.set_ylim(float(np.min(neg_bot)) * 1.15 if np.min(neg_bot) < 0 else 0.0, y_top)
    ax.set_xticks(x_pos, labels=labels, fontsize=10.5, color=ink)
    ax.axhline(0, color=muted, linewidth=1.0, zorder=2)
    _apply_grid_style(ax, grid, grid_style, False, axis="y")
    ax.legend(frameon=False, loc="upper left", ncol=min(4, n_ser), fontsize=9.5, labelcolor=ink)


def _draw_series_or_special(ax: Any, plot_type: str, labels: list[str], series: dict[str, list[float]], value_cols: list[str], pal: dict[str, Any], fmt: Any, spec: dict[str, Any], grid_style: str, vertical_grid: bool, ref_line: dict[str, Any] | None) -> None:
    ink, muted, grid, accent, negative, colors = pal["ink"], pal["muted"], pal["grid"], pal["accent"], pal["negative"], pal["series"]
    show_values = True if spec.get("showValues") is None else bool(spec.get("showValues"))
    interp = str(spec.get("interpolation") or "linear").strip().lower()
    use_smooth = interp == "monotone"
    x_label = str(spec.get("xLabel") or "").strip()
    y_label = str(spec.get("yLabel") or "").strip()
    fopts = {"fontfamily": _FONT_FAMILIES, "parse_math": False}

    if plot_type in {"line", "multi-line", "area", "stacked-area"}:
        cols_to_draw = value_cols[:1] if plot_type == "line" else value_cols
        x_pos = np.arange(len(labels), dtype=float)
        all_v = [v for col in cols_to_draw for v in series[col]]
        if ref_line:
            all_v.append(ref_line["value"])
        vmin_a, vmax_a = min(all_v), max(all_v)
        span_a = (vmax_a - vmin_a) or abs(vmax_a) or 1.0
        area_base = 0.0 if (vmin_a <= 0 or vmin_a < 0.25 * vmax_a) else (vmin_a - 0.12 * span_a)

        if plot_type == "stacked-area":
            cum = np.zeros(len(labels), dtype=float)
            for idx, col in enumerate(cols_to_draw):
                arr = np.maximum(0.0, np.array(series[col], dtype=float))
                nxt = cum + arr
                col_hex = colors[idx % len(colors)]
                xs_d, y0_d = _monotone_curve(x_pos, cum) if use_smooth else (x_pos, cum)
                _, y1_d = _monotone_curve(x_pos, nxt) if use_smooth else (x_pos, nxt)
                ax.fill_between(xs_d, y0_d, y1_d, color=_rgba_hex(col_hex, 0.35), zorder=2)
                ax.plot(xs_d, y1_d, color=col_hex, linewidth=2.2, label=col, zorder=3)
                cum = nxt
            ax.set_ylim(0, max(float(np.max(cum)) * 1.12, 1.0))
        else:
            endpoints: list[tuple[float, str, str]] = []
            stroke_grad = bool(spec.get("strokeGradient")) or bool(spec.get("lineEndColor"))
            line_end_col = str(spec.get("lineEndColor") or "").strip() or None
            line_mid_col = str(spec.get("lineMidColor") or "").strip() or None
            fill_mid_col = str(spec.get("fillMidColor") or "").strip() or None
            fill_end_col = str(spec.get("fillEndColor") or "").strip() or None
            stroke_dir = str(spec.get("strokeGradientDirection") or "horizontal").strip().lower()
            line_glow = bool(spec.get("lineGlow", False))
            for idx, col in enumerate(cols_to_draw):
                vals = np.array(series[col], dtype=float)
                col_hex = colors[idx % len(colors)]
                xs_d, ys_d = _monotone_curve(x_pos, vals) if use_smooth else (x_pos, vals)
                use_curve_grad = stroke_grad and idx == 0
                end_c = (line_end_col or col_hex) if use_curve_grad else None
                mid_c = line_mid_col if use_curve_grad else None
                tip_c = end_c or col_hex
                _draw_gradient_curve(
                    ax,
                    xs_d,
                    ys_d,
                    col_hex,
                    end_col=end_c,
                    mid_col=mid_c,
                    direction=stroke_dir,
                    lw=2.8,
                    glow=line_glow,
                    zorder=4,
                    label=col,
                )
                if len(labels) <= 14:
                    ax.scatter(x_pos[:-1], vals[:-1], s=26, color=col_hex if not use_curve_grad else _rgba_hex(tip_c, 0.72), zorder=4)
                ax.scatter([x_pos[-1]], [vals[-1]], s=240, color=_rgba_hex(tip_c, 0.20), edgecolor="none", zorder=4.2)
                ax.scatter([x_pos[-1]], [vals[-1]], s=72, color=tip_c, edgecolor="#ffffff", linewidth=1.6, zorder=5)
                if plot_type == "area":
                    _draw_gradient_area(
                        ax,
                        xs_d,
                        ys_d,
                        area_base,
                        col_hex,
                        top_alpha=0.30 if idx == 0 else 0.14,
                        bottom_alpha=0.0,
                        zorder=2,
                        mid_col=fill_mid_col if idx == 0 else None,
                        end_col=fill_end_col if idx == 0 else None,
                    )
                endpoints.append((float(vals[-1]), fmt(float(vals[-1])), tip_c))
            y_lo = min(area_base if plot_type == "area" else vmin_a - 0.08 * span_a, vmin_a - 0.06 * span_a)
            y_hi = vmax_a + 0.09 * span_a
            ax.set_ylim(y_lo, y_hi)
            if show_values and len(cols_to_draw) <= 4:
                endpoints.sort(key=lambda item: item[0])
                min_gap = (y_hi - y_lo) * 0.08
                placed_y: list[float] = []
                for val_y, text_v, col_hex in endpoints:
                    target_y = val_y
                    if placed_y and target_y - placed_y[-1] < min_gap:
                        target_y = placed_y[-1] + min_gap
                    placed_y.append(target_y)
                    ax.annotate(text_v, xy=(x_pos[-1], target_y), xytext=(10, 0), textcoords="offset points", va="center", fontsize=9.8, fontweight="bold", color=col_hex, **fopts)

        if ref_line:
            rcol = ref_line["color"] or muted
            ax.axhline(ref_line["value"], color=rcol, linestyle=(0, (6, 4)), linewidth=1.3, zorder=2.5)
            if ref_line["label"]:
                side = ref_line.get("align", "auto")
                first_y = series[cols_to_draw[0]][0]
                last_y = series[cols_to_draw[0]][-1]
                if side == "auto":
                    end_close = abs(last_y - ref_line["value"]) < span_a * 0.16
                    start_close = abs(first_y - ref_line["value"]) < span_a * 0.16
                    side = "left" if (end_close and not start_close) else "right"
                if side == "left":
                    ax.text(-0.15, ref_line["value"], f"{ref_line['label']} ", va="top" if first_y > ref_line["value"] else "bottom", ha="left", fontsize=8.8, fontweight="bold", color=rcol, **fopts)
                else:
                    ax.text(len(labels) - 0.55, ref_line["value"], f" {ref_line['label']}", va="bottom", ha="right", fontsize=8.8, fontweight="bold", color=rcol, **fopts)

        idx_shown = _sparse_xtick_indices(labels)
        ax.set_xticks(idx_shown, labels=[labels[i] for i in idx_shown], fontsize=10, color=muted)
        _apply_grid_style(ax, grid, grid_style, vertical_grid, axis="both" if vertical_grid else "y")
        right_pad = 0.85 if (show_values and plot_type != "stacked-area") else 0.35
        ax.set_xlim(-0.3, len(labels) - 1 + right_pad)
        if len(cols_to_draw) > 1:
            ax.legend(frameon=False, loc="upper left", ncol=min(4, len(cols_to_draw)), fontsize=9.5, labelcolor=ink)

    elif plot_type == "dual-axis":
        x_pos = np.arange(len(labels), dtype=float)
        c1, c2 = colors[0], colors[1 % len(colors)]
        col1, col2 = value_cols[0], value_cols[1]
        y1 = np.array(series[col1], dtype=float)
        y2 = np.array(series[col2], dtype=float)
        xs1, ys1 = _monotone_curve(x_pos, y1) if use_smooth else (x_pos, y1)
        xs2, ys2 = _monotone_curve(x_pos, y2) if use_smooth else (x_pos, y2)
        ax.plot(xs1, ys1, color=c1, linewidth=2.8, label=col1, zorder=4)
        ax.scatter(x_pos, y1, s=26, color=c1, zorder=4)
        ax.set_ylabel(col1, color=c1, fontsize=10.5, fontweight="bold", **fopts)
        ax.tick_params(axis="y", colors=c1)
        _apply_grid_style(ax, grid, grid_style, vertical_grid, axis="y")
        ax2 = ax.twinx()
        ax2.set_facecolor((0, 0, 0, 0))
        for sp in ("top", "left", "bottom"):
            ax2.spines[sp].set_visible(False)
        ax2.spines["right"].set_color(c2)
        ax2.plot(xs2, ys2, color=c2, linewidth=2.6, linestyle="--", label=col2, zorder=4)
        ax2.scatter(x_pos, y2, s=22, marker="s", color=c2, zorder=4)
        ax2.set_ylabel(col2, color=c2, fontsize=10.5, fontweight="bold", **fopts)
        ax2.tick_params(axis="y", colors=c2, length=0, pad=7, labelsize=10)
        for tlbl in ax2.get_yticklabels():
            tlbl.set_parse_math(False)
            tlbl.set_fontfamily(_FONT_FAMILIES)
        idx_shown = _sparse_xtick_indices(labels)
        ax.set_xticks(idx_shown, labels=[labels[i] for i in idx_shown], fontsize=10, color=muted)
        h1, l1 = ax.get_legend_handles_labels()
        h2, l2 = ax2.get_legend_handles_labels()
        ax.legend(h1 + h2, l1 + l2, frameon=False, loc="upper left", ncol=2, fontsize=9.5, labelcolor=ink)

    elif plot_type == "candlestick":
        opens, highs, lows, closes = (series[value_cols[k]] for k in range(4))
        has_vol = len(value_cols) >= 5
        yrange = max(highs) - min(lows) or 1.0
        for i in range(len(labels)):
            o, h_val, l_val, c = opens[i], highs[i], lows[i], closes[i]
            if h_val < max(o, c) or l_val > min(o, c):
                raise PlotSpecError(f"Candle row '{labels[i]}' has invalid High/Low range.")
            color = accent if c >= o else negative
            ax.vlines(i, l_val, h_val, color=color, linewidth=1.8, zorder=3)
            ax.add_patch(Rectangle((i - 0.26, min(o, c)), 0.52, max(abs(c - o), yrange * 0.006 or 0.5), facecolor=color, edgecolor=color, zorder=4))
        if has_vol:
            vols = series[value_cols[4]]
            vmax = max(vols) or 1.0
            ax_v = ax.twinx()
            ax_v.set_axis_off()
            ax_v.set_ylim(0, vmax * 4.5)
            v_cols = [_rgba_hex(accent if closes[i] >= opens[i] else negative, 0.24) for i in range(len(labels))]
            ax_v.bar(np.arange(len(labels)), vols, width=0.58, color=v_cols, zorder=1)
            ax.set_ylim(min(lows) - yrange * 0.24, max(highs) + yrange * 0.06)
        idx_shown = _sparse_xtick_indices(labels)
        ax.set_xticks(idx_shown, labels=[labels[i] for i in idx_shown], fontsize=10, color=muted)
        _apply_grid_style(ax, grid, grid_style, False, axis="y")
        ax.set_xlim(-0.6, len(labels) - 0.4)

    elif plot_type == "donut":
        vals = series[value_cols[0]]
        if any(v < 0 for v in vals) or sum(vals) <= 0:
            raise PlotSpecError("Donut chart requires non-negative values with a positive total.")
        total = sum(vals)
        wedges, _ = ax.pie(vals, colors=[colors[i % len(colors)] for i in range(len(vals))], center=(-0.22, 0), radius=0.86, startangle=90, counterclock=False, wedgeprops={"width": 0.38, "edgecolor": "none"})
        ax.set_aspect("equal")
        dec = _parse_int(spec.get("decimals"), "decimals", 1, 0, 6)
        ax.text(-0.22, 0.06, _fmt_number(total, dec, str(spec.get("prefix") or "")[:8], str(spec.get("suffix") or "")[:12], False), ha="center", va="center", fontsize=16, fontweight="bold", color=ink, **fopts)
        ax.text(-0.22, -0.16, str(spec.get("centerLabel") or "TOTAL")[:20], ha="center", va="center", fontsize=8.5, fontweight="bold", color=muted, **fopts)
        # The list starts just right of the ring. Values that already are shares of 100% need no second percentage.
        shares = str(spec.get("suffix") or "").strip() == "%" and abs(total - 100) < 0.5
        ax.legend(wedges, [f"{lbl}  {fmt(val)}" + ("" if shares else f" ({val / total * 100:.0f}%)") for lbl, val in zip(labels, vals)], frameon=False,
                  loc="center left", bbox_to_anchor=(0.74, 0), bbox_transform=ax.transData, fontsize=9.2, labelcolor=ink)

    elif plot_type == "heatmap":
        matrix = np.array([[series[col][r] for col in value_cols] for r in range(len(labels))], dtype=float)
        cmap = mcolors.LinearSegmentedColormap.from_list("doom_heat", [negative, "#f5f7f6", accent])
        vmin_m = -float(np.max(np.abs(matrix)) or 1.0) if float(np.min(matrix)) < 0 else float(np.min(matrix))
        vmax_m = float(np.max(np.abs(matrix)) or 1.0) if float(np.min(matrix)) < 0 else float(np.max(matrix))
        if vmin_m == vmax_m:
            vmax_m = vmin_m + 1.0
        ax.imshow(matrix, cmap=cmap, aspect="auto", vmin=vmin_m, vmax=vmax_m)
        ax.set_xticks(np.arange(len(value_cols)), labels=value_cols, fontsize=10, color=ink, fontweight="bold")
        ax.set_yticks(np.arange(len(labels)), labels=labels, fontsize=10, color=ink, fontweight="bold")
        for s_name in ax.spines.values():
            s_name.set_visible(False)
        for r_i in range(len(labels)):
            for c_i in range(len(value_cols)):
                val = matrix[r_i, c_i]
                cell_rgba = cmap((val - vmin_m) / (vmax_m - vmin_m))
                txt_col = "#16222a" if _luminance(cell_rgba[:3]) > 0.52 else "#ffffff"
                ax.text(c_i, r_i, fmt(val), ha="center", va="center", fontsize=9.5, fontweight="bold", color=txt_col, **fopts)

    elif plot_type == "histogram":
        vals = series[value_cols[0]]
        bins = _parse_int(spec.get("bins"), "bins", min(15, max(5, round(math.sqrt(len(vals))))), 1, 100)
        ax.hist(vals, bins=bins, color=accent, edgecolor="#ffffff", alpha=0.9, zorder=3)
        mean_val = float(np.mean(vals))
        ax.axvline(mean_val, color=negative, linestyle="--", linewidth=1.8, zorder=4, label=f"Mean: {fmt(mean_val)}")
        _apply_grid_style(ax, grid, grid_style, False, axis="y")
        ax.set_ylabel("Count", color=muted, fontsize=10, **fopts)
        ax.legend(frameon=False, loc="upper right", fontsize=9.5, labelcolor=ink)

    elif plot_type == "scatter":
        xs = series[value_cols[0]] if len(value_cols) >= 2 else list(range(1, len(labels) + 1))
        ys = series[value_cols[1]] if len(value_cols) >= 2 else series[value_cols[0]]
        xlabel_eff = x_label or (value_cols[0] if len(value_cols) >= 2 else "Index")
        ylabel_eff = y_label or (value_cols[1] if len(value_cols) >= 2 else value_cols[0])
        ax.scatter(xs, ys, s=95, color=[negative if y < 0 else accent for y in ys], alpha=0.9, edgecolors="none", zorder=4)
        _apply_grid_style(ax, grid, grid_style, True, axis="both")
        if len(labels) <= 18:
            for lbl, xv, yv in zip(labels, xs, ys):
                ax.annotate(lbl, (xv, yv), xytext=(6, 4), textcoords="offset points", fontsize=8.5, color=ink, **fopts)
        if not x_label:
            ax.set_xlabel(xlabel_eff, color=muted, fontsize=10, **fopts)
        if not y_label:
            ax.set_ylabel(ylabel_eff, color=muted, fontsize=10, **fopts)


def render_plot(spec: dict[str, Any]) -> dict[str, Any]:
    """Validate spec and render a high-DPI transparent Matplotlib chart PNG."""
    if not isinstance(spec, dict):
        raise PlotSpecError("Plot spec must be an object.")
    plot_type = str(spec.get("type") or "horizontal-bar").strip()
    if plot_type not in SUPPORTED_PLOT_TYPE_IDS:
        raise PlotSpecError(f"Unsupported Matplotlib chart type: {plot_type}")

    preset_name = str(spec.get("preset") or "mint-rose").strip()
    if preset_name not in PALETTES:
        raise PlotSpecError(f"Unknown palette preset: {preset_name}")
    palette = dict(PALETTES[preset_name])
    palette["series"] = list(palette["series"])
    if isinstance(spec.get("style"), dict):
        for k in ("ink", "muted", "grid", "accent", "negative"):
            v = spec["style"].get(k)
            if isinstance(v, str) and mcolors.is_color_like(v):
                palette[k] = v
                if k == "accent":
                    palette["series"][0] = v

    width = _parse_int(spec.get("w"), "Width", 980, 320, 2400)
    height = _parse_int(spec.get("h"), "Height", 600, 240, 2400)
    dpi = _parse_int(spec.get("dpi"), "DPI", 300, 72, 400)
    pixel_w, pixel_h = round(width * dpi / 100.0), round(height * dpi / 100.0)
    if pixel_w * pixel_h > 40_000_000:
        raise PlotSpecError("Requested render exceeds Studio 40 MP maximum resolution.")

    decimals = _parse_int(spec.get("decimals"), "decimals", 1, 0, 6)
    prefix = str(spec.get("prefix") or "")[:8]
    suffix = str(spec.get("suffix") or "")[:12]
    signed = bool(spec.get("signed", False))
    show_values = True if spec.get("showValues") is None else bool(spec.get("showValues"))
    transparent = True if spec.get("transparent") is None else bool(spec.get("transparent"))
    bg_color = str(spec.get("backgroundColor") or "#ffffff").strip()
    if not mcolors.is_color_like(bg_color):
        raise PlotSpecError(f"Invalid backgroundColor: {bg_color}")
    source_url = str(spec.get("sourceUrl") or "").strip()
    if source_url and (not _HTTP_URL_RE.match(source_url) or len(source_url) > 2000):
        raise PlotSpecError("sourceUrl must be an HTTP(S) link at most 2000 characters long.")

    default_grid = "dashed" if plot_type in {"line", "multi-line", "area", "stacked-area", "dual-axis", "candlestick", "waterfall"} else "solid"
    grid_style = str(spec.get("gridStyle") or default_grid).strip().lower()
    if grid_style not in {"dashed", "solid", "none"}:
        raise PlotSpecError("gridStyle must be dashed, solid, or none.")
    vertical_grid = bool(spec.get("verticalGrid")) if spec.get("verticalGrid") is not None else (plot_type in {"line", "multi-line", "area", "stacked-area"})
    interpolation = str(spec.get("interpolation") or "linear").strip().lower()
    if interpolation not in {"linear", "monotone"}:
        raise PlotSpecError("interpolation must be linear or monotone.")
    stroke_grad_dir = str(spec.get("strokeGradientDirection") or "horizontal").strip().lower()
    if stroke_grad_dir not in {"horizontal", "vertical"}:
        raise PlotSpecError("strokeGradientDirection must be horizontal or vertical.")
    for c_key in ("lineEndColor", "lineMidColor", "fillMidColor", "fillEndColor"):
        c_val = spec.get(c_key)
        if c_val is not None and str(c_val).strip() != "" and (not isinstance(c_val, str) or not mcolors.is_color_like(c_val)):
            raise PlotSpecError(f"Invalid {c_key}: {c_val}")
    stroke_gradient = bool(spec.get("strokeGradient")) or bool(spec.get("lineEndColor"))
    line_glow = bool(spec.get("lineGlow", False))
    line_end_color = str(spec.get("lineEndColor")).strip() if spec.get("lineEndColor") else None
    line_mid_color = str(spec.get("lineMidColor")).strip() if spec.get("lineMidColor") else None
    fill_mid_color = str(spec.get("fillMidColor")).strip() if spec.get("fillMidColor") else None
    fill_end_color = str(spec.get("fillEndColor")).strip() if spec.get("fillEndColor") else None
    ref_line = _parse_ref_line(spec.get("referenceLine"))

    headers, rows = _parse_rows_from_spec(spec)
    label_col, value_cols = _resolve_columns(plot_type, headers, rows, spec.get("labelColumn"), spec.get("valueColumns"))
    sparse_series = plot_type in {"line", "multi-line", "area", "stacked-area", "dual-axis", "candlestick"}
    has_any_lbl = any((r.get(label_col) is not None and str(r.get(label_col)).strip() != "") for r in rows) if label_col else False

    def _cell_label(row: dict[str, Any], idx: int) -> str:
        raw_lbl = row.get(label_col) if label_col else None
        s = "" if raw_lbl is None else str(raw_lbl).strip()
        if s != "":
            return s
        return "" if (sparse_series and has_any_lbl) else f"#{idx + 1}"

    labels = [_cell_label(r, idx) for idx, r in enumerate(rows)]
    series_data = {col: [_to_float(r.get(col), col) for r in rows] for col in value_cols}

    title, subtitle = str(spec.get("title") or "").strip(), str(spec.get("subtitle") or "").strip()
    source, as_of = str(spec.get("source") or "").strip(), str(spec.get("asOf") or "").strip()
    x_label, y_label = str(spec.get("xLabel") or "").strip(), str(spec.get("yLabel") or "").strip()
    warnings: list[str] = []
    if len(labels) > 20 and plot_type in {"bar", "horizontal-bar", "grouped-bar", "stacked-bar", "donut", "waterfall", "lollipop"}:
        warnings.append(f"{len(labels)} categories may look crowded; 3-12 categories work best.")

    fmt = lambda v: _fmt_number(v, decimals, prefix, suffix, signed)  # noqa: E731
    fopts = {"fontfamily": _FONT_FAMILIES, "parse_math": False}

    with _RENDER_LOCK:
        fig = Figure(figsize=(width / 100.0, height / 100.0), dpi=dpi)
        canvas = FigureCanvasAgg(fig)
        fig.patch.set_alpha(0.0 if transparent else 1.0)
        if not transparent:
            fig.patch.set_facecolor(bg_color)
        ax = fig.add_subplot(111)
        ax.set_facecolor((0, 0, 0, 0) if transparent else bg_color)
        for sp in ("top", "right"):
            ax.spines[sp].set_visible(False)
        for sp in ("left", "bottom"):
            ax.spines[sp].set_color(palette["grid"])
            ax.spines[sp].set_linewidth(1.0)
        ax.tick_params(colors=palette["muted"], labelsize=10, length=0, pad=7)

        if plot_type in {"horizontal-bar", "bar", "grouped-bar", "stacked-bar", "waterfall", "lollipop"}:
            _draw_bars(ax, plot_type, labels, series_data, value_cols, palette, fmt, show_values, grid_style, rows)
        else:
            _draw_series_or_special(ax, plot_type, labels, series_data, value_cols, palette, fmt, {**spec, "interpolation": interpolation}, grid_style, vertical_grid, ref_line)

        if x_label and plot_type not in {"donut", "heatmap"}:
            ax.set_xlabel(x_label, color=palette["muted"], fontsize=10, labelpad=8, **fopts)
        if y_label and plot_type not in {"donut", "heatmap", "dual-axis"}:
            ax.set_ylabel(y_label, color=palette["muted"], fontsize=10, labelpad=8, **fopts)

        top_margin = 0.90
        if title and subtitle:
            fig.text(0.05, 0.95, title, fontsize=15.5, fontweight="bold", color=palette["ink"], va="top", **fopts)
            fig.text(0.05, 0.89, subtitle, fontsize=10.5, color=palette["muted"], va="top", **fopts)
            top_margin = 0.81
        elif title:
            fig.text(0.05, 0.95, title, fontsize=15.5, fontweight="bold", color=palette["ink"], va="top", **fopts)
            top_margin = 0.85

        bottom_margin = 0.14
        footer = [p for p in (f"Source: {source}" if source else "", as_of) if p]
        if footer:
            fig.text(0.05, 0.025, "  •  ".join(footer), fontsize=8.5, color=palette["muted"], va="bottom", **fopts)
            bottom_margin = 0.17

        _disable_mathtext(ax)
        for artist in ax.get_xticklabels() + ax.get_yticklabels():
            artist.set_fontfamily(_FONT_FAMILIES)
        if plot_type == "donut":
            fig.subplots_adjust(left=0.04, right=0.66, top=top_margin, bottom=bottom_margin - 0.02)
        else:
            fig.tight_layout(rect=(0.03, bottom_margin - 0.04, 0.97, top_margin))
        buf = io.BytesIO()
        canvas.print_png(buf)
        png_bytes = buf.getvalue()

    data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
    saved_spec = {
        "engine": "matplotlib",
        "type": plot_type,
        "preset": preset_name,
        "style": {k: palette[k] for k in ("ink", "muted", "grid", "accent", "negative")},
        "title": title,
        "subtitle": subtitle,
        "source": source,
        "sourceUrl": source_url,
        "asOf": as_of,
        "prefix": prefix,
        "suffix": suffix,
        "decimals": decimals,
        "signed": signed,
        "showValues": show_values,
        "transparent": transparent,
        "backgroundColor": bg_color,
        "interpolation": interpolation,
        "strokeGradient": stroke_gradient,
        "strokeGradientDirection": stroke_grad_dir,
        "lineGlow": line_glow,
        "lineEndColor": line_end_color,
        "lineMidColor": line_mid_color,
        "fillMidColor": fill_mid_color,
        "fillEndColor": fill_end_color,
        "gridStyle": grid_style,
        "verticalGrid": vertical_grid,
        "referenceLine": ref_line,
        "xLabel": x_label,
        "yLabel": y_label,
        "labelColumn": label_col,
        "valueColumns": value_cols,
        "w": width,
        "h": height,
        "dpi": dpi,
        "dataText": spec.get("dataText") if isinstance(spec.get("dataText"), str) else None,
        "data": rows,
    }
    if plot_type == "histogram" and spec.get("bins") is not None:
        saved_spec["bins"] = _parse_int(spec.get("bins"), "bins", 10, 1, 100)

    return {
        "status": "ok",
        "engine": "matplotlib",
        "width": width,
        "height": height,
        "pixelWidth": pixel_w,
        "pixelHeight": pixel_h,
        "dpi": dpi,
        "columns": headers,
        "labelColumn": label_col,
        "valueColumns": value_cols,
        "warnings": warnings,
        "imageDataUrl": data_url,
        "spec": saved_spec,
    }


def create_plot_layer(spec: dict[str, Any]) -> dict[str, Any]:
    """Build a Studio-ready image layer with embedded Matplotlib PNG and plotSpec."""
    rendered = render_plot(spec)
    layer_id = f"mpl-plot-{uuid.uuid4().hex[:10]}"
    x = _parse_int(spec.get("x"), "x", 70, -300, 8000)
    y = _parse_int(spec.get("y"), "y", 310, -300, 8000)
    title = rendered["spec"]["title"] or rendered["spec"]["type"].replace("-", " ").title()
    layer = {
        "id": layer_id,
        "type": "image",
        "name": f"Plot: {title[:48]}",
        "x": x,
        "y": y,
        "w": rendered["width"],
        "h": rendered["height"],
        "rotation": 0,
        "opacity": 1,
        "visible": True,
        "locked": False,
        "src": rendered["imageDataUrl"],
        "plotSpec": rendered["spec"],
    }
    return {"status": "ok", "engine": "matplotlib", "layer": layer, **{k: rendered[k] for k in ("imageDataUrl", "columns", "labelColumn", "valueColumns", "width", "height", "pixelWidth", "pixelHeight", "warnings", "spec")}}
