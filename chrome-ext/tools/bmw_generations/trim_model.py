"""Модель данных для версий (trim) внутри поколения BMW.

Версия описывает конкретную модификацию для рынка США: двигатель,
мощность (американские hp, SAE net), крутящий момент и трансмиссию. Фаза ``pre``/``lci`` задаётся
вручную, потому что LCI у разных кузовов наступает в разные годы и не
всегда совпадает с первым модельным годом версии.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

YEAR_RE = re.compile(r"(\d{4})")

PHASE_PRE = "pre"
PHASE_LCI = "lci"
PHASE_ALL = "all"

FUEL_LABELS = {
    "gas": ("бензин", "gasoline"),
    "diesel": ("дизель", "diesel"),
    "phev": ("подключаемый гибрид", "plug-in hybrid"),
    "ev": ("электро", "electric"),
}

ASPIRATION_LABELS = {
    "na": ("безнаддувный", "naturally aspirated"),
    "turbo": ("турбо", "turbocharged"),
    "tt": ("битурбо", "twin-turbo"),
    "sc": ("компрессор", "supercharged"),
}

TRANS_LABELS = {
    "at": ("АКПП", "AT"),
    "mt": ("МКПП", "MT"),
    "dct": ("РКПП", "DCT"),
}


@dataclass(frozen=True)
class BmwTrim:
    """Одна версия модели с основными техническими характеристиками."""

    model: str
    years: str
    phase: str
    engine: str
    fuel: str
    aspiration: str
    hp: int
    torque_nm: int | None
    trans: str
    gears: int
    code: str = ""
    note_ru: str = ""
    note_en: str = ""
    trans2: str = ""
    gears2: int = 0
    code2: str = ""

    @property
    def start_year(self) -> int:
        match = YEAR_RE.search(self.years)
        return int(match.group(1)) if match else 0

    @property
    def end_year(self) -> int:
        matches = YEAR_RE.findall(self.years)
        return int(matches[-1]) if matches else 0

    def engine_text(self, locale: str) -> str:
        """Двигатель, топливо и тип наддува для выбранного языка."""
        if self.fuel == "ev":
            return "Электромотор" if locale == "ru" else "Electric motor"
        fuel = FUEL_LABELS.get(self.fuel, ("", ""))[0 if locale == "ru" else 1]
        aspiration = ASPIRATION_LABELS.get(self.aspiration, ("", ""))[0 if locale == "ru" else 1]
        parts = [self.engine, fuel, aspiration]
        return ", ".join(part for part in parts if part)

    @property
    def kw(self) -> int:
        # hp в данных — американские SAE net (1 hp = 0.7457 кВт).
        return round(self.hp * 0.7457)

    @property
    def torque_lbft(self) -> int | None:
        return round(self.torque_nm * 0.7376) if self.torque_nm is not None else None

    def power_text(self, locale: str, units: str | None = None) -> str:
        """Мощность и момент; ``units`` — metric или imperial."""
        if units is None:
            units = "metric" if locale == "ru" else "imperial"
        hp_label = "hp"
        kw_label = "кВт" if locale == "ru" else "kW"
        text = f"{self.hp} {hp_label} ({self.kw} {kw_label})"
        if self.torque_nm:
            if units == "imperial":
                text += f" · {self.torque_lbft} lb-ft"
            else:
                torque_label = "Н·м" if locale == "ru" else "Nm"
                text += f" · {self.torque_nm} {torque_label}"
        return text

    def _trans_one(self, trans: str, gears: int, code: str, locale: str) -> str:
        if trans == "ev":
            return "Одноступенчатый редуктор" if locale == "ru" else "Single-speed reduction gear"
        label = TRANS_LABELS.get(trans, ("", ""))[0 if locale == "ru" else 1]
        if not gears:
            return f"{label} {code}".strip()
        sep = "-" if locale == "ru" else ""
        text = f"{gears}{sep}{label}"
        if code:
            text = f"{text} {code}"
        return text

    def trans_text(self, locale: str) -> str:
        """Коробка передач: число ступеней, тип и код; при наличии — вторая КПП."""
        text = self._trans_one(self.trans, self.gears, self.code, locale)
        if self.trans2:
            alt = self._trans_one(self.trans2, self.gears2, self.code2, locale)
            text = f"{text} / {alt}"
        return text

    def note(self, locale: str) -> str:
        return self.note_en if locale == "en" else self.note_ru

    @property
    def search_text(self) -> str:
        """Строка для клиентского поиска (оба языка и годы)."""
        fuel_ru, fuel_en = FUEL_LABELS.get(self.fuel, ("", ""))
        parts = (
            self.model,
            self.years,
            self.engine,
            self.code,
            fuel_ru,
            fuel_en,
            self.note_ru,
            self.note_en,
        )
        return " ".join(part for part in parts if part).lower()


def T(
    model: str,
    years: str,
    phase: str,
    engine: str,
    fuel: str,
    aspiration: str,
    hp: int,
    torque_nm: int | None,
    trans: str,
    gears: int,
    code: str = "",
    note_ru: str = "",
    note_en: str = "",
    trans2: str = "",
    gears2: int = 0,
    code2: str = "",
) -> BmwTrim:
    """Компактный конструктор версии: порядок аргументов фиксирован."""
    return BmwTrim(
        model=model,
        years=years,
        phase=phase,
        engine=engine,
        fuel=fuel,
        aspiration=aspiration,
        hp=hp,
        torque_nm=torque_nm,
        trans=trans,
        gears=gears,
        code=code,
        note_ru=note_ru,
        note_en=note_en,
        trans2=trans2,
        gears2=gears2,
        code2=code2,
    )
