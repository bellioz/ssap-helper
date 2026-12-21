"""Сборка версий по поколениям: серии 1–8, X, Z4, i и M."""

from __future__ import annotations

from dataclasses import replace

from .trans_alts import ALT_NOTES, ALT_TRANS
from .trim_model import BmwTrim
from .trims_m import GROUPS as M_GROUPS
from .trims_series import GROUPS as SERIES_GROUPS
from .trims_x import GROUPS as X_GROUPS

GROUPS = SERIES_GROUPS + X_GROUPS + M_GROUPS

TRIMS_BY_KEY: dict[tuple[str, str, str], tuple[BmwTrim, ...]] = {}
_unused_alts = dict(ALT_TRANS)
_unused_notes = dict(ALT_NOTES)
for _key, _trims in GROUPS:
    if _key in TRIMS_BY_KEY:
        raise RuntimeError(f"Дублирующийся ключ поколения: {_key}")
    _resolved: list[BmwTrim] = []
    for _trim in _trims:
        _alt_key = (_key[0], _trim.model, _trim.years)
        _alt = _unused_alts.pop(_alt_key, None)
        if _alt is not None:
            _trans2, _gears2, _code2 = _alt
            _trim = replace(_trim, trans2=_trans2, gears2=_gears2, code2=_code2)
        _note_extra = _unused_notes.pop(_alt_key, None)
        if _note_extra is not None:
            _extra_ru, _extra_en = _note_extra
            _trim = replace(
                _trim,
                note_ru=(_trim.note_ru + " " + _extra_ru).strip(),
                note_en=(_trim.note_en + " " + _extra_en).strip(),
            )
        _resolved.append(_trim)
    TRIMS_BY_KEY[_key] = tuple(_resolved)
if _unused_alts:
    raise RuntimeError(f"Не найденные версии для ALT_TRANS: {sorted(_unused_alts)}")
if _unused_notes:
    raise RuntimeError(f"Не найденные версии для ALT_NOTES: {sorted(_unused_notes)}")

__all__ = ["GROUPS", "TRIMS_BY_KEY"]
