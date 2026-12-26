"""Independent, headless analysis of FieldLab cavity and Fresnel CSV exports."""
from __future__ import annotations

import argparse
import csv
import json
import math
import tempfile
from pathlib import Path

import numpy as np
from scipy import fft, optimize, signal

C, S = 299.792458, 0.68  # speed in mm/ns, Courant number
MODES = ("11", "21", "12", "22")
GRIDS = (16, 32, 64, 128)
HEADERS = {
    "cavity": ["step", "time_ns", *("Ez_" + mode for mode in MODES)],
    "fresnel": ["eps_r", "ppw", "step", "time_periods",
                "incident_left", "reflected_left", "total_right"],
}


def _check_clock(data, start, spacing):
    steps = np.arange(start, start + len(data))
    if not np.array_equal(data[:, 0], steps):
        raise ValueError("missing, repeated or out-of-order steps")
    if not np.allclose(data[:, 1], steps * spacing, rtol=1e-10, atol=1e-12):
        raise ValueError("time column does not match the FieldLab time step")


def _load(path):
    with Path(path).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        header = next(reader, [])
        kind = next((k for k, fields in HEADERS.items() if header == fields), None)
        if not kind:
            raise ValueError("unrecognized FieldLab CSV header")
        count = 1800 if kind == "cavity" else sum(math.ceil(10*p/S) for p in GRIDS)
        data = np.empty((count, len(header)))
        n = 0
        for n, row in enumerate(reader, 1):
            if n > count or len(row) != len(header):
                raise ValueError(f"unexpected row or column count at line {n+1}")
            try:
                data[n-1] = [float(v) for v in row]
            except ValueError as exc:
                raise ValueError(f"expected numbers at line {n+1}") from exc
        if n != count:
            raise ValueError(f"expected {count} samples, found {n}")
        if not np.isfinite(data).all():
            raise ValueError("non-finite samples")
    if kind == "cavity":
        _check_clock(data, 1, S/C)
    else:
        eps = data[0, 0]
        if not (1 <= eps <= 9 and np.all(data[:, 0] == eps)):
            raise ValueError("expected a single eps_r in [1, 9]")
        offset = 0
        for ppw in GRIDS:
            end = offset + math.ceil(10*ppw/S)
            block = data[offset:end]
            if not np.all(block[:, 1] == ppw):
                raise ValueError(f"invalid sample block for ppw={ppw}")
            _check_clock(block[:, 2:4], 0, S/ppw)
            offset = end
    return kind, data


def _spectrum(values):
    """Relative Hann amplitude, padded for peak localization only."""
    window = signal.windows.hann(len(values), sym=False)
    nfft = 16384
    mag = np.abs(fft.rfft((values - values.mean()) * window, n=nfft))
    if not mag.max() > 1e-12:
        raise ValueError("constant or empty cavity probe")
    return fft.rfftfreq(nfft, d=S/C), mag / mag.max()


def _cavity(data):
    time = data[:, 1]
    rows = []
    for mode, channel in zip(MODES, data[:, 2:].T):
        scale = np.max(np.abs(channel))
        if not scale:
            raise ValueError(f"empty cavity mode {mode}")
        values = channel / scale
        freq, amplitude = _spectrum(values)
        peak = int(np.argmax(amplitude))
        if peak <= 1 or peak >= len(freq)-1:
            raise ValueError(f"unresolved spectral peak for mode {mode}")

        # At each candidate frequency, solve amplitude, phase and DC linearly.
        # The optimizer never sees the analytical frequency.
        def mse(f):
            phase = 2*np.pi*f*time
            basis = np.column_stack((np.sin(phase), np.cos(phase), np.ones(len(time))))
            coeff = np.linalg.lstsq(basis, values, rcond=None)[0]
            return np.mean((basis @ coeff - values)**2)

        fit = optimize.minimize_scalar(mse, method="bounded",
                                      bounds=(freq[peak-1], freq[peak+1]),
                                      options={"xatol": 1e-12})
        if not fit.success:
            raise ValueError(f"frequency refinement failed for mode {mode}")
        m, n = map(int, mode)
        theory = C / 2 * math.hypot(m/48, n/32)
        rows.append(dict(mode=mode, theory_ghz=theory, measured_ghz=float(fit.x),
                         error_percent=float(100*(fit.x/theory-1)),
                         fit_rmse=math.sqrt(fit.fun)))
    return rows


def _fresnel(data):
    eps = float(data[0, 0])
    index = math.sqrt(eps)
    theory = (1-index)/(1+index)
    rows = []
    for ppw in GRIDS:
        block = data[data[:, 1] == ppw]
        fields = block[:, 4:]
        scale = np.max(np.abs(fields))
        if not scale:
            raise ValueError(f"empty probes at ppw={ppw}")
        # Project the full record at the exact carrier, not an FFT bin.
        incident, reflected, transmitted = np.exp(-2j*np.pi*block[:, 3]) @ (fields / scale)
        if abs(incident) < 1e-12*len(block):
            raise ValueError(f"no incident carrier at ppw={ppw}")

        # Remove propagation to and from the interface using Yee dispersion.
        def k(n):
            return 2*math.asin(n*math.sin(math.pi*S/ppw)/S)

        r = reflected/incident * np.exp(1j*ppw*k(1))
        t = transmitted/incident * np.exp(0.5j*ppw*(k(1)+k(index)))
        error = float(abs(r-theory))
        order = None
        if rows and error > 0 and rows[-1]["error"] > 0:
            order = math.log2(rows[-1]["error"]) - math.log2(error)
        rows.append(dict(ppw=ppw, eps_r=eps, r=float(r.real), ri=float(r.imag),
                         t=float(t.real), ti=float(t.imag), R=float(abs(r)**2),
                         T=float(index*abs(t)**2), error=error, order=order))
    return rows


def _report(kind, data):
    return {"kind": kind, "rows": (_cavity if kind == "cavity" else _fresnel)(data)}


def analyze(path):
    """Read one FieldLab export and return JSON-compatible metrics."""
    return _report(*_load(path))


# Shared visual language for both printable reports.
INK, MUTED, GRID = "#eff5fa", "#a9bfd0", "#293846"
COLORS = ("#73e5ce", "#f2b06a", "#91bfff", "#d8aaff")


def _figure(report, data, folder, svg):
    import matplotlib as mpl
    from matplotlib.figure import Figure
    from matplotlib.ticker import NullLocator

    kind, rows = report["kind"], report["rows"]
    cavity = kind == "cavity"
    fig = Figure(figsize=(13, 5.8), facecolor="#0c141e")
    left, right = fig.subplots(1, 2, gridspec_kw={"width_ratios": [1.65, 1]})
    fig.subplots_adjust(left=.067, right=.955, top=.716, bottom=.21, wspace=.27)
    fig.text(.067, .91, "FIELDLAB     /     2D TMz", color=COLORS[0], weight="bold", size=11)
    headline = "Cavity resonances" if cavity else "Normal-incidence reflection"
    fig.text(.067, .812, headline, color=INK, size=24, weight="bold")
    info = ("48 × 32 mm   /   1,800 samples per mode" if cavity else
            f"Relative permittivity {rows[0]['eps_r']:g}   /   4 grids")
    fig.text(.955, .82, info, color=MUTED, size=12, ha="right")

    for ax in [left, right]:
        ax.set_facecolor("none")
        ax.spines[:].set_visible(False)
        ax.tick_params(colors=MUTED, length=0, pad=8, labelsize=11)
        ax.grid(True, color=GRID, lw=.8)
        ax.set_axisbelow(True)
        ax.yaxis.label.set_color(MUTED)
        ax.xaxis.label.set_color(MUTED)
        ax.yaxis.labelpad = ax.xaxis.labelpad = 10
        ax.xaxis.label.set_size(11)
        ax.yaxis.label.set_size(11)

    if cavity:
        measured = [r["measured_ghz"] for r in rows]
        for color, values, row in zip(COLORS, data[:, 2:].T, rows):
            freq, mag = _spectrum(values / np.max(np.abs(values)))
            mask = (freq >= min(measured)-1.2) & (freq <= max(measured)+1.2)
            left.plot(freq[mask], mag[mask], color=color, lw=2)
            left.text(row["measured_ghz"], 1.06, row["mode"], color=color,
                      ha="center", size=11, weight="bold")
        left.set(xlim=(min(measured)-1, max(measured)+1), ylim=(0, 1.19),
                 xlabel="Frequency (GHz)", ylabel="Relative amplitude")
        errors = [r["error_percent"] for r in rows]
        pos = np.arange(len(rows))
        right.barh(pos, errors, height=.4, color=COLORS)
        right.set_yticks(pos, MODES)
        right.invert_yaxis()
        right.set_xlabel("Frequency bias vs. theory (%)")
        right.axvline(0, color=MUTED, lw=1)
        span = max(max(map(abs, errors)), 1e-4)
        right.set_xlim(min(0, min(errors))-.43*span, max(0, max(errors))+.04*span)
        for i, v in enumerate(errors):
            right.annotate(f"{v:+.4f}", (min(0, v), i), xytext=(-6, 0),
                           textcoords="offset points", ha="right", va="center",
                           color=INK, size=10)
        note = "Hann spectra locate each peak. Sinusoidal least squares estimates its frequency from the raw probe samples."
    else:
        block = data[data[:, 1] == GRIDS[-1]]
        for i, name in enumerate(("Incident", "Reflected", "Transmitted")):
            left.plot(block[:, 3], block[:, i+4], color=COLORS[i], lw=2, label=name)
        left.set(xlim=(2, 9), xlabel="Time (carrier periods)", ylabel="Electric field (a.u.)")
        left.legend(loc="upper left", labelcolor=INK, frameon=False)
        errors = [r["error"] for r in rows]
        if min(errors) > 0:
            right.set_yscale("log")
            right.set_xscale("log", base=2)
            right.yaxis.set_minor_locator(NullLocator())
            right.xaxis.set_minor_locator(NullLocator())
        right.plot(GRIDS, errors, "o-", ms=7, color=COLORS[0], lw=2)
        right.set_xticks(GRIDS, list(map(str, GRIDS)))
        right.set(xlabel="Cells per vacuum wavelength", ylabel="Absolute reflection error")
        right.margins(.13, .15)
        order = rows[-1]["order"]
        summary = f"Final order  {order:.3f}" if order is not None else "Order undefined"
        right.text(.95, .91, summary, transform=right.transAxes, ha="right",
                   color=INK, size=11)
        note = "Traces use the finest grid. The error compares the complex reflection coefficient at the carrier with Fresnel theory."
    fig.text(.067, .045, note, color=MUTED, size=11)
    fig.savefig(folder / f"{kind}.png", dpi=150)
    if svg:
        with mpl.rc_context({"svg.fonttype": "none", "svg.hashsalt": "fieldlab"}):
            fig.savefig(folder / f"{kind}.svg", metadata={"Date": None})


def export(paths, out, svg=False):
    """Validate the entire batch before replacing files in the output directory."""
    folder = Path(out)
    paths = [Path(p) for p in paths]
    reports = {}
    for path in paths:
        kind, data = _load(path)
        if kind in reports:
            raise ValueError(f"duplicate {kind} export; process one case per directory")
        reports[kind] = (_report(kind, data), data)
    formats = ["csv", "json", "png"] + (["svg"] if svg else [])
    names = [f"{kind}.{ext}" for kind in reports for ext in formats]
    for name in names:
        target = folder / name
        if target.resolve() in {p.resolve() for p in paths}:
            raise ValueError(f"output would overwrite input {target}; use another --out")
        if target.exists() and not target.is_file():
            raise ValueError(f"expected a file at {target}")
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as scratch:
        stage = Path(scratch)
        for kind, (report, data) in reports.items():
            rows = report["rows"]
            with (stage / f"{kind}.csv").open("w", encoding="utf-8", newline="") as file:
                writer = csv.DictWriter(file, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            text = json.dumps(report, indent=2, allow_nan=False)
            (stage / f"{kind}.json").write_text(text + "\n", encoding="utf-8")
            _figure(report, data, stage, svg)
        for name in names:
            (stage / name).replace(folder / name)
    return [folder / name for name in names]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", nargs="+", type=Path, help="one export per experiment")
    parser.add_argument("--out", type=Path, default=Path("reports"),
                        help="output directory (default reports; replaces existing reports)")
    parser.add_argument("--svg", action="store_true", help="also write scalable vector figures")
    args = parser.parse_args(argv)
    try:
        for path in export(args.inputs, args.out, args.svg):
            print(path)
    except (OSError, ValueError, csv.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
