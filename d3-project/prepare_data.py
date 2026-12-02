"""Build data.js for the d3 project from simulations_clean.csv + locations_clean.csv.

Streams the (large) simulations file with the standard library only, averages the
chosen columns per building, turns every sub-score into a 0-1 percentile rank across
buildings, and writes data.js next to this script.

Usage:  python prepare_data.py [simulations_clean.csv] [locations_clean.csv]
Defaults: both files are looked up in the parent folder of this script.
"""
import csv
import json
import math
import sys
from pathlib import Path

csv.field_size_limit(2**31 - 1)
HERE = Path(__file__).resolve().parent
SIM = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "simulations_clean.csv"
LOC = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE.parent / "locations_clean.csv"
OUT = HERE / "data.js"

# ---- what each axis is built from (edit here) ---------------------------------
MOUNTAIN_COLS = [f"view_mountains_class_{k}_mean" for k in range(2, 7)]   # summed
NOISE_COLS = ["noise_traffic_day", "noise_traffic_night", "noise_train_day", "noise_train_night"]
INFRA_COLS = ["walkshed_shop", "walkshed_amenity", "walkshed_tourism", "walkshed_leisure",
              "walkshed_healthcare", "walkshed_historic", "walkshed_aerialway"]
INFRA_LABELS = ["Shops", "Amenities", "Tourism", "Leisure", "Healthcare", "Historic", "Aerialway"]
TEMP_COL = "climate_tnorm_year"          # warmer yearly mean temperature = more comfortable
RESIDENTIAL_ONLY = True                  # use unit_usage == residential rows when present
# --------------------------------------------------------------------------------


def num(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else v


def bid(x):
    v = num(x)
    return None if v is None else int(v)


def find(names, suffix):
    for i, n in enumerate(names):
        if n.endswith(suffix):
            return i
    raise SystemExit(f"column ending in '{suffix}' not found")


class Acc:
    __slots__ = ("s", "c")

    def __init__(self):
        self.s = {}
        self.c = {}

    def add(self, k, v):
        if v is not None:
            self.s[k] = self.s.get(k, 0.0) + v
            self.c[k] = self.c.get(k, 0) + 1

    def mean(self, k):
        c = self.c.get(k, 0)
        return self.s[k] / c if c else None


def stream_simulations():
    allb, resb = {}, {}
    with open(SIM, newline="", encoding="utf-8-sig") as f:
        rd = csv.reader(f)
        names = [h.strip().lower() for h in next(rd)]
        ix = {n: i for i, n in enumerate(names)}
        i_b = find(names, "building_id")
        i_u = ix.get("unit_usage")
        i_green, i_water = ix["view_greenery_mean"], ix["view_water_mean"]
        i_mount = [ix[c] for c in MOUNTAIN_COLS]
        i_sun = [i for i, n in enumerate(names) if n.startswith("sun_") and n.endswith("_mean")]
        i_noise = {c: ix[c] for c in NOISE_COLS}
        print(f"{len(i_sun)} sun columns, {len(i_mount)} mountain columns")
        n = 0
        for row in rd:
            b = bid(row[i_b])
            if b is None:
                continue
            n += 1
            if n % 200000 == 0:
                print(f"  {n:,} rows")
            targets = [allb.setdefault(b, Acc())]
            if i_u is not None and row[i_u].strip().lower().startswith("resid"):
                targets.append(resb.setdefault(b, Acc()))
            g, w = num(row[i_green]), num(row[i_water])
            m = [num(row[i]) for i in i_mount]
            m = [v for v in m if v is not None]
            sun = [num(row[i]) for i in i_sun]
            sun = [v for v in sun if v is not None]
            vals = {"green": g, "water": w,
                    "mount": sum(m) if m else None,
                    "sun": sum(sun) / len(sun) if sun else None}
            for c, i in i_noise.items():
                vals[c] = num(row[i])
            for t in targets:
                for k, v in vals.items():
                    t.add(k, v)
        print(f"{n:,} rows, {len(allb)} buildings ({len(resb)} with residential rows)")
    return allb, resb if (RESIDENTIAL_ONLY and resb) else {}


def ranks(values):
    """Mid-rank percentile in [0, 1]; ties share the same value."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        r = ((i + j) / 2) / max(1, len(values) - 1)
        for k in range(i, j + 1):
            out[order[k]] = r
        i = j + 1
    return out


def main():
    allb, resb = stream_simulations()
    with open(LOC, newline="", encoding="utf-8-sig") as f:
        rd = csv.reader(f)
        names = [h.strip().lower() for h in next(rd)]
        i_b = find(names, "building_id")
        i_inf = [names.index(c) for c in INFRA_COLS]
        i_t = names.index(TEMP_COL)
        loc = {}
        for row in rd:
            b = bid(row[i_b])
            if b is not None:
                loc[b] = ([num(row[i]) or 0.0 for i in i_inf], num(row[i_t]))

    def get(b, k):
        a = resb.get(b)
        v = a.mean(k) if a else None
        return v if v is not None else allb[b].mean(k)

    ids = sorted(b for b in loc if b in allb)
    print(f"{len(ids)} buildings in both files")
    noise_cols = {}
    for b in ids:
        vs = [get(b, c) for c in NOISE_COLS]
        vs = [v for v in vs if v is not None]
        noise_cols[b] = sum(vs) / len(vs) if vs else None
    known = [v for v in noise_cols.values() if v is not None]
    quiet_fill = min(known) if known else 0.0       # no noise value = treated as quiet

    def col(fn, fill=None):
        raw = [fn(b) for b in ids]
        ok = [v for v in raw if v is not None]
        f = fill if fill is not None else (min(ok) if ok else 0.0)
        return [f if v is None else v for v in raw]

    raw = {
        "greenery": col(lambda b: get(b, "green")),
        "mountains": col(lambda b: get(b, "mount")),
        "water": col(lambda b: get(b, "water")),
        "light": col(lambda b: get(b, "sun")),
        "noise": [quiet_fill if noise_cols[b] is None else noise_cols[b] for b in ids],
        "temp": col(lambda b: loc[b][1]),
    }
    for j in range(len(INFRA_COLS)):
        raw[f"i{j}"] = [loc[b][0][j] for b in ids]

    keep_inf = [j for j in range(len(INFRA_COLS)) if len(set(raw[f"i{j}"])) > 1]
    dropped = [INFRA_LABELS[j] for j in range(len(INFRA_COLS)) if j not in keep_inf]
    if dropped:
        print("dropped constant infrastructure axes:", dropped)

    pct = {k: ranks(v) for k, v in raw.items()}
    pct["quiet"] = [1 - x for x in pct["noise"]]
    r3 = lambda x: round(x, 3)
    rows = []
    for n, b in enumerate(ids):
        rows.append({
            "id": b,
            "n": [r3(pct["greenery"][n]), r3(pct["mountains"][n]), r3(pct["water"][n])],
            "i": [r3(pct[f"i{j}"][n]) for j in keep_inf],
            "c": [r3(pct["light"][n]), r3(pct["quiet"][n]), r3(pct["temp"][n])],
            "r": {"n": [r3(raw["greenery"][n]), r3(raw["mountains"][n]), r3(raw["water"][n])],
                  "i": [raw[f"i{j}"][n] for j in keep_inf],
                  "c": [r3(raw["light"][n]), r3(raw["noise"][n]), r3(raw["temp"][n])]},
        })
    meta = {"axes": {"n": ["Greenery", "Mountains", "Water"],
                     "i": [INFRA_LABELS[j] for j in keep_inf],
                     "c": ["Light", "Sound (quiet)", "Temperature"]},
            "count": len(rows)}
    OUT.write_text("window.DATA = " + json.dumps({"meta": meta, "rows": rows}, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
