"""ISO 3166-1 alpha-2 country and ISO 639-1 language codes (validation allow-lists).

Mirrors frontend/src/lib/{countries,languages}.ts; a parity test keeps both in sync.
"""

from __future__ import annotations

ISO_3166_ALPHA2: frozenset[str] = frozenset(
    """
    AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN
    BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
    DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL
    GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM
    JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME
    MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP
    NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD
    SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO
    TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
    """.split()
)

ISO_639_1: frozenset[str] = frozenset(
    """
    aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs
    cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha
    he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn
    ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb
    nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd
    se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw
    ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu
    """.split()
)


def normalize_country(code: str) -> str:
    """Upper-case an ISO 3166-1 alpha-2 code or raise ``ValueError``."""
    clean = code.strip().upper()
    if clean not in ISO_3166_ALPHA2:
        raise ValueError(f"'{code}' is not a valid ISO 3166-1 alpha-2 country code (e.g. AR, JP)")
    return clean


def normalize_language_list(value: str) -> str:
    """Canonicalize a comma separated ISO 639-1 list to the catalog format ('En,Fr,De').

    Accepts any letter case and surrounding spaces; duplicates are dropped and the
    given order is kept. Raises ``ValueError`` for an unknown code.
    """
    tokens = [t.strip().lower() for t in value.split(",") if t.strip()]
    for token in tokens:
        if token not in ISO_639_1:
            raise ValueError(f"'{token}' is not a valid ISO 639-1 language code (e.g. en, es)")
    unique = list(dict.fromkeys(tokens))
    return ",".join(t.title() for t in unique)
