import csv
import io

from scripts.build_runways import cell_name, runway_cells

HEADER = ["airport_ident", "closed", "le_ident", "le_latitude_deg", "le_longitude_deg", "he_ident", "he_latitude_deg", "he_longitude_deg"]


def rows(*values):
    text = io.StringIO()
    writer = csv.writer(text)
    writer.writerow(HEADER)
    writer.writerows(values)
    text.seek(0)
    return csv.DictReader(text)


def test_open_runways_with_both_ends_are_grouped_by_area_and_airport():
    cells = runway_cells(rows(["LFPG", "0", "09L", "49.02", "2.51", "27R", "49.03", "2.57"]))
    assert cells == {"4_0": {"LFPG": [["09L/27R", 2.51, 49.02, 2.57, 49.03]]}}


def test_closed_incomplete_or_out_of_range_rows_are_dropped():
    assert runway_cells(rows(
        ["LFPG", "1", "09", "49", "2", "27", "49.1", "2.1"],
        ["00A", "0", "H1", "", "", "", "", ""],
        ["BAD", "0", "09", "949", "2", "27", "49", "2"],
        ["../x", "0", "09", "49", "2", "27", "49.1", "2.1"],
    )) == {}


def test_cells_are_ten_degree_squares_on_both_sides_of_zero():
    assert cell_name(49.0, 2.5) == "4_0"
    assert cell_name(-33.9, -151.2) == "-4_-16"
