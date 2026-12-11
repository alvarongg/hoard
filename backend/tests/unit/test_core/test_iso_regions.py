"""Validators for ISO countries/languages and the canonical region vocabulary.

Also checks parity between the Python constants and the TypeScript ones.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from pydantic import BaseModel, ValidationError

from api.schemas._types import CountryCode, LanguageCode, RegionCode
from api.schemas.catalog import CatalogItemCreate, CatalogItemCreateApi
from api.schemas.collection_item import VALID_CONDITIONS
from api.schemas.quick_add import SupplierQuickAdd
from core.iso import ISO_639_1, ISO_3166_ALPHA2, normalize_country, normalize_language_list
from core.regions import CANONICAL_REGIONS, LEGACY_REGION_ALIASES, normalize_region

FRONTEND_SRC = Path(__file__).resolve().parents[4] / "frontend" / "src"


class _Model(BaseModel):
    country: CountryCode = None
    language: LanguageCode = None
    region: RegionCode = None


def _ts_codes(filename: str) -> set[str]:
    text = (FRONTEND_SRC / "lib" / filename).read_text()
    block = re.search(r"\(\s*((?:\"[^\"]*\"\s*\+?\s*)+)\)\.split", text)
    assert block, filename
    return set("".join(re.findall(r'"([^"]*)"', block.group(1))).split())


class TestParity:
    def test_countries_match_frontend(self) -> None:
        assert _ts_codes("countries.ts") == set(ISO_3166_ALPHA2)

    def test_languages_match_frontend(self) -> None:
        assert _ts_codes("languages.ts") == set(ISO_639_1)

    def test_regions_match_frontend(self) -> None:
        text = (FRONTEND_SRC / "lib" / "regions.ts").read_text()
        listed = re.search(r"CANONICAL_REGIONS[^=]*=\s*\[(.*?)\]", text, re.S)
        assert listed
        assert tuple(re.findall(r'"([^"]+)"', listed.group(1))) == CANONICAL_REGIONS
        aliases = re.search(r"LEGACY_REGION_ALIASES[^=]*=\s*\{(.*?)\}", text, re.S)
        assert aliases
        pairs = dict(re.findall(r'"([^"]+)":\s*"([^"]+)"', aliases.group(1)))
        assert pairs == LEGACY_REGION_ALIASES

    def test_conditions_match_frontend(self) -> None:
        text = (FRONTEND_SRC / "lib" / "conditions.ts").read_text()
        listed = re.search(r"CONDITION_OPTIONS[^=]*=\s*\[(.*?)\n\];", text, re.S)
        assert listed
        assert tuple(re.findall(r'value:\s*"([^"]+)"', listed.group(1))) == VALID_CONDITIONS.__args__


class TestCountry:
    def test_lowercase_is_upper_cased(self) -> None:
        assert normalize_country(" jp ") == "JP"

    def test_unknown_code_raises_clear_message(self) -> None:
        with pytest.raises(ValueError, match="ISO 3166-1"):
            normalize_country("XX")

    def test_blank_becomes_none(self) -> None:
        assert _Model(country="  ").country is None

    def test_model_rejects_unknown(self) -> None:
        with pytest.raises(ValidationError):
            _Model(country="ZZ")


class TestLanguage:
    def test_list_is_normalized_to_catalog_format(self) -> None:
        assert normalize_language_list("en, FR,de,en") == "En,Fr,De"

    def test_single_lowercase_is_title_cased(self) -> None:
        assert normalize_language_list("es") == "Es"

    def test_unknown_language_raises(self) -> None:
        with pytest.raises(ValueError, match="ISO 639-1"):
            normalize_language_list("English")


class TestRegion:
    def test_combination_is_sorted_canonically(self) -> None:
        assert normalize_region("PAL/na") == "NA/PAL"

    def test_legacy_aliases_are_mapped(self) -> None:
        assert normalize_region("NTSC-U") == "NA"
        assert normalize_region("Region free") == "WORLD"

    def test_duplicates_collapse(self) -> None:
        assert normalize_region("JP,JP/ASIA") == "JP/ASIA"

    def test_unknown_region_raises(self) -> None:
        with pytest.raises(ValueError, match="not a valid region"):
            normalize_region("MARS")

    def test_model_blank_is_none(self) -> None:
        assert _Model(region="").region is None


class TestSchemas:
    def test_quick_add_supplier_upper_cases_country(self) -> None:
        assert SupplierQuickAdd(name="X", country="ar").country == "AR"

    def test_quick_add_supplier_rejects_bad_country(self) -> None:
        with pytest.raises(ValidationError):
            SupplierQuickAdd(name="X", country="XX")

    def test_api_catalog_item_validates_vocabulary(self) -> None:
        item = CatalogItemCreateApi(
            catalog_id="c", title="T", region="pal/na", language="en,fr", country="es"
        )
        assert (item.region, item.language, item.country) == ("NA/PAL", "En,Fr", "ES")
        with pytest.raises(ValidationError):
            CatalogItemCreateApi(catalog_id="c", title="T", region="NTSC")

    def test_importer_schema_stays_tolerant(self) -> None:
        item = CatalogItemCreate(catalog_id="c", title="T", region="NTSC", language="English")
        assert (item.region, item.language) == ("NTSC", "English")


class TestCanonicalOrderMatchesCatalog:
    def test_order_follows_the_existing_catalog_combinations(self) -> None:
        assert normalize_region("NA/JP") == "JP/NA"
        assert normalize_region("PAL/BR") == "PAL/BR"
        assert normalize_region("BR/PAL") == "PAL/BR"
        assert normalize_region("KR/ASIA") == "ASIA/KR"
