"""The documents an agent reads first must not point at things that no longer exist."""
import json
import re
from pathlib import Path

from backend import server

ROOT = Path(__file__).resolve().parent.parent
DOCS = ["AGENTS.md", "ARCHITECTURE.md", "README.md", "docs/README.md", "docs/BEHAVIOUR.md", "docs/REPOSITORY.md"]
TOP = ("src/", "backend/", "api/", "docs/", "scripts/", "e2e/", "tests/", "data/", "public/", ".github/")
# Named in the guides but not files of this checkout: a build output and the data branch.
GENERATED = ("dist/", "data/global-snapshot")


def references(name):
    text = (ROOT / name).read_text(encoding="utf-8")
    links = [
        (ROOT / name).parent / target.split("#")[0]
        for target in re.findall(r"\]\(([^)\s]+)\)", text)
        if "://" not in target and not target.startswith("#")
    ]
    paths = [ROOT / code for code in re.findall(r"`([^`\s*<>]+)`", text) if code.startswith(TOP) and not code.startswith(GENERATED)]
    return links + paths


def test_paths_and_links_in_the_guides_exist():
    missing = [f"{name}: {path}" for name in DOCS for path in references(name) if not path.exists()]
    assert not missing, missing


def test_every_api_route_is_served_on_vercel_too():
    rewrites = {rule["source"] for rule in json.loads((ROOT / "vercel.json").read_text())["rewrites"]}
    entry = (ROOT / "api/index.py").read_text()
    for path in server.API_ROUTES:
        assert path in rewrites, f"{path} has no rewrite in vercel.json"
        assert f'"{path}"' in entry, f"{path} has no route in api/index.py"
