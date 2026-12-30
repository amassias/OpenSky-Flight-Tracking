import pytest

from backend.type_index import aircraft_of, types_of
from scripts.build_type_index import build


def test_the_index_matches_the_airframe_shards():
    index = build()
    assert set(aircraft_of("A388")) == set(index["A388"][1].split())


def test_a_common_start_and_a_maker_cover_several_types():
    assert {"A359", "A35K"} <= set(aircraft_of("A35").values())
    assert {"A320", "A388"} <= set(aircraft_of("AIRBUS").values())


@pytest.mark.parametrize("bad", ["", "../x", "A" * 20, ",".join(["A320"] * 13)])
def test_refuses_anything_that_is_not_a_type(bad):
    with pytest.raises(ValueError):
        aircraft_of(bad)


def test_types_of_reads_the_index_the_other_way():
    airframe, code = next(iter(aircraft_of("A388").items()))
    assert types_of([airframe, "zzzzzz"]) == {airframe: code}
