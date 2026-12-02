"""Clean simulations.csv: drop the columns listed in DROP_COLUMNS (all rows are kept).

Streams the file, so the size is not a problem. The original is never modified:
output goes to simulations_clean.csv in the same folder (open THAT file).

Usage:  python filter_simulations_residential.py [path/to/simulations.csv]
"""
import csv
import sys
from pathlib import Path

csv.field_size_limit(2**31 - 1)
DROP_COLUMNS = {
    "layout_is_navigable", "layout_mean_walllengths", "layout_area", "layout_net_area",
    "layout_room_count", "layout_std_walllengths", "layout_area_type", "layout_number_of_doors",
    "layout_number_of_windows", "layout_has_sink", "layout_has_shower", "layout_has_bathtub",
    "layout_has_stairs", "layout_has_entrance_door", "layout_has_toilet", "layout_perimeter",
    "layout_door_perimeter", "layout_window_perimeter", "layout_open_perimeter",
    "layout_railing_perimeter", "layout_connects_to_bathroom",
    "layout_connects_to_private_outdoor", "floor_number", "floor_has_elevator",
}
VIEW_PREFIXES = [
    "view_ground", "view_isovist", "view_railway_tracks", "view_site",
    "view_tertiary_streets", "view_secondary_streets", "view_primary_streets",
]
STATS = ["max", "mean", "median", "min", "p20", "p80", "stddev"]
CONNECTIVITY_PREFIXES = [
    "connectivity_eigen_centrality", "connectivity_entrance_door_distance",
    "connectivity_betweenness_centrality", "connectivity_closeness_centrality",
    "connectivity_room_distance", "connectivity_living_dining_distance",
    "connectivity_bathroom_distance", "connectivity_kitchen_distance",
    "connectivity_balcony_distance", "connectivity_loggia_distance",
]
DROP_COLUMNS |= {f"{p}_{s}" for p in VIEW_PREFIXES + CONNECTIVITY_PREFIXES for s in STATS}
DROP_COLUMNS |= {"layout_biggest_rectangle_length", "layout_biggest_rectangle_width"}


def norm(name):
    return name.strip().lower()


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "simulations.csv"
    dst = src.with_name(src.stem + "_clean.csv")
    drop = {norm(c) for c in DROP_COLUMNS}
    rows = 0
    # utf-8-sig strips a BOM, which would otherwise hide the first column name
    with open(src, newline="", encoding="utf-8-sig") as fin, open(dst, "w", newline="", encoding="utf-8") as fout:
        reader = csv.reader(fin)
        writer = csv.writer(fout)
        header = next(reader)
        print(f"Read {len(header)} columns from {src.name}")
        names = [norm(h) for h in header]
        keep_idx = [i for i, n in enumerate(names) if n not in drop]
        missing = sorted(drop - set(names))
        print(f"Dropping {len(header) - len(keep_idx)} of {len(drop)} requested columns")
        if missing:
            print(f"NOT in the file: {missing}")
        writer.writerow([header[i] for i in keep_idx])
        for row in reader:
            writer.writerow([row[i] for i in keep_idx])
            rows += 1
    print(f"wrote {rows} rows, {len(keep_idx)} columns -> {dst}")


if __name__ == "__main__":
    main()
