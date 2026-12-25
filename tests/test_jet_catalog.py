import json

import pytest

from scripts.jet_catalog import DATA, OUTPUT, operator_catalog

CATALOG = operator_catalog()


def test_generated_file_is_current():
    assert CATALOG == json.loads(OUTPUT.read_text(encoding="utf-8"))


@pytest.mark.parametrize("code, country", [
    # A short or renamed brand is still the same company.
    ("KLM", "NL"), ("SWR", "CH"), ("IBE", "ES"), ("VLG", "ES"), ("TAP", "PT"), ("AUA", "AT"), ("THY", "TR"), ("SAS", "SE"),
    ("AFR", "FR"), ("TVF", "FR"), ("CCM", "FR"), ("CRL", "FR"), ("FWI", "FR"), ("FBU", "FR"), ("HOP", "FR"),
    ("DLH", "DE"), ("CFG", "DE"), ("EJU", "AT"), ("TRA", "NL"), ("ASA", "US"), ("JBU", "US"),
    # These codes belonged to someone else in the old catalogue.
    ("TUI", "DE"), ("ASL", "RS"), ("OCN", "DE"),
])
def test_country_of_the_operator(code, country):
    assert CATALOG[code][0] == country


def test_every_listed_operator_has_a_name_and_a_country():
    listed = json.loads((DATA / "airline-operator-countries.json").read_text(encoding="utf-8"))
    assert set(listed) <= set(CATALOG)
    assert all(len(country) == 2 and name for country, name in CATALOG.values())
