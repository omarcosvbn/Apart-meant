# Nature, infrastructure, comfort (d3)

1. `python prepare_data.py` (reads ../simulations_clean.csv and ../locations_clean.csv, writes data.js)
2. Open `index.html` in a browser (needs internet for d3 and the font).

Each dot is a building. Click a dot to open its radars; click it again or empty space to close. Sub-scores are 0-1 percentile ranks across buildings.

- Nature: greenery (view_greenery_mean), mountains (sum of view_mountains_class_2..6 means), water (view_water_mean)
- Infrastructure: walkshed_* category counts from locations_clean.csv (aerialway is dropped: it is 0 for every building)
- Comfort: light (mean of all sun_*_mean), sound (inverted mean of the four noise_* columns, so higher = quieter), temperature (climate_tnorm_year, warmer = higher)

Dashed ring in each radar = dataset median. Dot positions are stretched around the dataset average once at load, because raw shares sit close to the centre. Hovering the plot shows a magnifying lens; scroll over the plot to change its power (×1.5 to ×6). Dots are grey by default. Click an axis name on any radar (e.g. Shops) to colour every dot in that radar's colour, with opacity following that sub-score (low = faint, high = solid); click it again or Reset to go back to grey. "Compare two dots" lets you pick two buildings: both show in the radars (building 2 as a dashed outline) and a table compares their scores.
Axis definitions and the residential-only filter are at the top of prepare_data.py.
