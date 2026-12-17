#!/usr/bin/env python3
"""Generate chrome-ext/generations-data.js from SSAP-Tools bmw_generations data.

Usage (from repository root):
    python chrome-ext/tools/generate_generations.py
    python chrome-ext/tools/generate_generations.py --source ../SSAP-Tools/src

The generated file is committed and bundled into the extension; run this script
again after changing SSAP-Tools bmw_generations data.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT.parents[1] / "SSAP-Tools" / "src"
DEFAULT_OUT = ROOT / "generations-data.js"


def build_payload(source: str | Path) -> dict:
    source_path = Path(source).resolve()
    sys.path.insert(0, str(source_path))
    from ssap_tools.tools.bmw_generations.data import GENERATIONS, MAX_YEAR, MIN_YEAR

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
                        "engineEn": trim.engine_text("en"),
                        "transRu": trim.trans_text("ru"),
                        "transEn": trim.trans_text("en"),
                        "hp": trim.hp,
                        "kw": trim.kw,
                        "torqueNm": trim.torque_nm,
                        "torqueLbft": trim.torque_lbft,
                        "noteRu": trim.note_ru,
                        "noteEn": trim.note_en,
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
                "firstYear": gen.first_year,
                "lastYear": gen.last_year,
                "lciYear": gen.lci_year,
                "usYears": gen.us_years,
                "noteRu": gen.note_ru,
                "noteEn": gen.note_en,
                "groups": groups,
            }
        )
    return {
        "source": "SSAP-Tools/src/ssap_tools/tools/bmw_generations/data.py",
        "minYear": MIN_YEAR,
        "maxYear": MAX_YEAR,
        "generationCount": len(generations),
        "trimCount": total_trims,
        "generations": generations,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default=str(DEFAULT_SOURCE), help="SSAP-Tools/src path")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="output generations-data.js path")
    args = parser.parse_args()

    payload = build_payload(args.source)
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    out = Path(args.out)
    text = (
        "/* Generated from SSAP-Tools bmw_generations data by tools/generate_generations.py"
        " — do not edit by hand. */\n"
        f"self.__ROE_BMW_GENERATIONS = {body};\n"
    )
    out.write_text(text, encoding="utf-8", newline="\n")
    print(
        f"{out.name}: {payload['generationCount']} generations, "
        f"{payload['trimCount']} trims, {len(text.encode('utf-8'))} bytes"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
