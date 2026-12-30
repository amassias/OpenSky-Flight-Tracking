"""The first result of an airport search is the one a visitor means."""
import pytest

from backend.api_handlers import POPULAR_AIRPORTS
from backend.data_loader import search_airports


def codes(query, limit=12):
    return [icao for icao, _ in search_airports(query, limit=limit, popular=POPULAR_AIRPORTS)]


@pytest.mark.parametrize("query, expected", [
    ("ORY", "LFPO"), ("nce", "LFMN"), ("FRA", "EDDF"), ("LIS", "LPPT"), ("IST", "LTFM"), ("ORD", "KORD"), ("LFLL", "LFLL"),
    ("Orly", "LFPO"), ("Nice", "LFMN"), ("Lyon", "LFLL"), ("New York", "KJFK"), ("Rome", "LIRF"), ("Milan", "LIMC"),
    ("montreal", "CYUL"), ("Paris", "LFPG"), ("Tokyo", "RJTT"), ("London Heathrow", "EGLL"), ("singapore", "WSSS"),
    ("Londres", "EGLL"), ("Barcelone", "LEBL"), ("Bruxelles", "EBBR"), ("Genève", "LSGG"), ("Lisbonne", "LPPT"), ("Francfort", "EDDF"),
    ("Chicago", "KORD"), ("nic", "LFMN"),
])
def test_the_expected_airport_comes_first(query, expected):
    assert codes(query)[0] == expected


def test_partial_words_and_countries_still_match_after_the_better_ones():
    assert "LIPZ" in codes("enice")
    assert codes("NZ")
    assert codes("no such place") == []
    assert len(codes("a", limit=5)) == 5


def test_a_partial_match_says_so():
    found = dict(search_airports("nic", limit=12, popular=POPULAR_AIRPORTS))
    assert found["LFMN"] == "partial"
    assert dict(search_airports("nce"))["LFMN"] == "code"
    assert dict(search_airports("nice"))["LFMN"] == "name"


def test_french_city_names_find_their_airport():
    from backend.data_loader import CITY_ALIASES, search_airports

    assert search_airports("Marrakech", limit=1) == [("GMMX", "name")]
    missed = [name for name in CITY_ALIASES if not (hits := search_airports(name, limit=1)) or hits[0][1] == "partial"]
    assert missed == []


@pytest.mark.parametrize("typed, icao", [
    ("chales de gaulles", "LFPG"), ("charledegaule", "LFPG"), ("charle degaule", "LFPG"), ("barcelonne", "LEBL"), ("heatrow", "EGLL"),
    ("munick", "EDDM"), ("istambul", "LTFM"), ("new yrok", "KJFK"), ("marsielle", "LFML"), ("kopenhagen", "EKCH"), ("bruxelle", "EBBR"), ("bordeau", "LFBD"), ("bordo", "LFBD"), ("lion", "LFLL"), ("nise", "LFMN"),
])
def test_understands_a_mistyped_name(typed, icao):
    assert search_airports(typed, limit=1, popular=POPULAR_AIRPORTS) == [(icao, "close")]


def test_does_not_choose_between_two_cities():
    found = search_airports("valensia", limit=4, popular=POPULAR_AIRPORTS)
    assert {"LEVC", "SVVA"} <= dict(found).keys()
    assert "close" not in dict(found).values()


@pytest.mark.parametrize("words", ["demain", "bonjour", "merci beaucoup", "cette semaine", "hello there", "air france", "le plus rapide", "quelque chose"])
def test_ordinary_words_are_no_airport(words):
    assert not {match for _, match in search_airports(words)} & {"close", "similar", "name", "code"}
