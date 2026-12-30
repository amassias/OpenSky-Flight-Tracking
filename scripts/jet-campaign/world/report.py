"""Reads the bench's journals. usage: python3 report.py JOURNAL.jsonl [--all]"""
import json, sys
from collections import Counter

rows = [json.loads(line) for line in open(sys.argv[1])]
total = Counter(row["verdict"] for row in rows)
print(len(rows), "answers:", dict(total), "| same on both screens:", f"{sum(row['same'] for row in rows)}/{len(rows)}", "| paid pages:", [row["q"] for row in rows if row["paid"]])
seen = set()
for row in sorted(rows, key=lambda row: (row["verdict"], row["id"])):
    if (row["verdict"] == "right" and row["same"] and "--all" not in sys.argv) or (row["id"], row["q"]) in seen: continue
    seen.add((row["id"], row["q"]))
    print(f"{row['verdict']}{'' if row['same'] else ' (differs)'} #{row['id']} {row['q']} | expected {json.dumps(row['right'], ensure_ascii=False)[:90]} | {row['said'][:190]}")
