"""Сборка версий по поколениям: серии 1–8, X, Z4, i и M."""

from __future__ import annotations

from .trim_model import BmwTrim
from .trims_m import GROUPS as M_GROUPS
from .trims_series import GROUPS as SERIES_GROUPS
from .trims_x import GROUPS as X_GROUPS

GROUPS = SERIES_GROUPS + X_GROUPS + M_GROUPS

TRIMS_BY_KEY: dict[tuple[str, str, str], tuple[BmwTrim, ...]] = {}
for _key, _trims in GROUPS:
    if _key in TRIMS_BY_KEY:
        raise RuntimeError(f"Дублирующийся ключ поколения: {_key}")
    TRIMS_BY_KEY[_key] = _trims

__all__ = ["GROUPS", "TRIMS_BY_KEY"]
