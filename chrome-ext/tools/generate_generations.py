#!/usr/bin/env python3
"""Generate chrome-ext/generations-data.js from the vendored generations data.

Usage (from repository root):
    python chrome-ext/tools/generate_generations.py
    python chrome-ext/tools/generate_generations.py --check

The source data lives in chrome-ext/tools/bmw_generations/ so the repository
is self-contained. The generated file is committed and bundled into the
extension; re-run this script after changing the dataset.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
ROOT = TOOLS_DIR.parent
DEFAULT_OUT = ROOT / "generations-data.js"
SOURCE_LABEL = "chrome-ext/tools/bmw_generations/data.py"

sys.dont_write_bytecode = True
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from bmw_generations.data import GENERATIONS, MAX_YEAR, MIN_YEAR


def build_payload() -> dict:
    generations = []
    total_trims = 0
    for gen in GENERATIONS:
        groups = []
        for phase, phase_years, trims in gen.phase_sections():
            rows = []
            for trim in trims:
                rows.append(
                    {
                        "model": trim.model,
                        "years": trim.years,
                        "phase": trim.phase,
                        "startYear": trim.start_year,
                        "endYear": trim.end_year,
                        "search": trim.search_text,
                        "engineRu": trim.engine_text("ru"),
                        "transRu": trim.trans_text("ru"),
                        "hp": trim.hp,
                        "kw": trim.kw,
                        "torqueNm": trim.torque_nm,
                        "torqueLbft": trim.torque_lbft,
                        "noteRu": trim.note_ru,
                    }
                )
                total_trims += 1
            groups.append({"phase": phase, "years": phase_years, "trims": rows})
        generations.append(
            {
                "series": gen.series,
                "modelRu": gen.model_ru,
                "modelEn": gen.model_en,
                "bodyRu": gen.body_ru,
                "bodyEn": gen.body_en,
                "chassis": gen.chassis,
                "usYears": gen.us_years,
                "groups": groups,
            }
        )
    return {
        "source": SOURCE_LABEL,
        "minYear": MIN_YEAR,
        "maxYear": MAX_YEAR,
        "generationCount": len(generations),
        "trimCount": total_trims,
        "generations": generations,
    }


def render(payload: dict) -> str:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return (
        "/* Generated from tools/bmw_generations data by tools/generate_generations.py"
        " - do not edit by hand. */\n"
        f"self.__ROE_BMW_GENERATIONS = {body};\n"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="output generations-data.js path")
    parser.add_argument("--check", action="store_true", help="verify --out is up to date without writing")
    args = parser.parse_args()

    payload = build_payload()
    text = render(payload)
    out = Path(args.out)

    if args.check:
        existing = out.read_text(encoding="utf-8") if out.exists() else None
        if existing != text:
            print(f"{out.name}: stale; run tools/generate_generations.py")
            return 1
        print(
            f"{out.name}: up to date ({payload['generationCount']} generations, "
            f"{payload['trimCount']} trims)"
        )
        return 0

    out.write_text(text, encoding="utf-8", newline="\n")
    print(
        f"{out.name}: {payload['generationCount']} generations, "
        f"{payload['trimCount']} trims, {len(text.encode('utf-8'))} bytes"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
