"""Extrai os recortes agregados do XLS-004 e constrói mapas de macrorregiões."""

import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
from itertools import chain
import json
from math import cos, radians
from pathlib import Path
import re

from openpyxl import load_workbook
from shapely import make_valid, union_all
from shapely.geometry import shape

from preparar_dados import ASSETS, ROOT, SOURCES, norm, rings, save


MACROS = {
    "5206": "Sudoeste", "5207": "Nordeste", "5208": "Centro-Oeste",
    "5209": "Centro-Norte", "5210": "Centro-Sudeste",
}
PALETTES = {
    "falciforme": ["#f7e5f2", "#eabbdc", "#d488b9", "#a94a8b", "#73265f"],
    "fibrose": ["#e2f4f1", "#b2dfd6", "#73c1b2", "#339786", "#0d5c51"],
    "anomalias": ["#f0eaff", "#d7c5fa", "#b396ec", "#865ec8", "#532b93"],
}
MONTHS = "Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro".split()
YEARS = list(range(2018, 2027))
# Colunas de rótulo, valor e participação (quando informada), linhas e linha de total.
LAYOUTS = {
    "falciforme": {"ano": ("B", "C", "D", 10, 18, 20), "mes": ("G", "H", "I", 10, 21, 23),
                   "macro": ("B", "C", "D", 31, 36, 38)},
    "fibrose": {"ano": ("B", "C", None, 25, 33, 34), "mes": ("B", "C", None, 45, 56, 57),
                "macro": ("B", "C", None, 8, 12, 13)},
    "anomalias": {"ano": ("A", "B", None, 18, 26, 27), "mes": ("A", "B", None, 35, 46, 47),
                  "macro": ("A", "B", None, 5, 9, 10), "idade": ("A", "B", None, 55, 62, 63)},
}
TOPICS = {
    "falciforme": ("Transtorno falciforme", "Óbitos por residência", "SIM", "D57"),
    "fibrose": ("Fibrose cística", "Óbitos por residência", "SIM", "E84"),
    "anomalias": ("Anomalias congênitas", "Nascidos vivos com anomalia registrada", "SINASC", None),
}
AGE_GROUPS = [f"{start} a {start + 4} anos" for start in range(10, 50, 5)]


def checked(condition, message):
    if not condition:
        raise ValueError(message)


def read_distribution(sheet, dimension, layout):
    label_col, value_col, percent_col, first, last, total_row = layout
    total = sheet[f"{value_col}{total_row}"].value
    checked(type(total) is int and total > 0, f"Total inválido em {sheet.title} · {dimension}")
    rows = []
    for number in range(first, last + 1):
        label, count = (sheet[f"{col}{number}"].value for col in (label_col, value_col))
        checked(label is not None and type(count) is int and count >= 0, f"Linha inválida em {sheet.title}!{number}")
        source_percent = sheet[f"{percent_col}{number}"].value if percent_col else None
        if percent_col:
            checked(isinstance(source_percent, (int, float)) and abs(source_percent - count / total) <= .000051,
                    f"Percentual divergente em {sheet.title}!{percent_col}{number}")
        row = {"label": str(label).strip(), "count": count, "cells": f"{label_col}{number}:{percent_col or value_col}{number}"}
        if dimension == "ano":
            year = int(row["label"][:4])
            row.update(label=str(year), year=year)
        elif dimension == "mes":
            row["label"] = row["label"].capitalize()
        elif dimension == "macro":
            lookup = {norm(name).replace("-", " "): code for code, name in MACROS.items()}
            code = row["label"][:4] if row["label"][:4].isdigit() else lookup.get(norm(row["label"]).replace("-", " "))
            if code is not None:
                checked(code in MACROS and norm(MACROS[code]).replace("-", " ") in norm(row["label"]).replace("-", " "),
                        f"Macrorregião divergente em {sheet.title}!{label_col}{number}")
                row.update(label=MACROS[code], code=code)
            else:
                checked(row["label"] == "Ignorado", f"Macrorregião desconhecida em {sheet.title}!{label_col}{number}")
        if source_percent is not None:
            row["share"] = source_percent
        rows.append(row)
    checked(sum(row["count"] for row in rows) == total, f"Soma divergente em {sheet.title} · {dimension}")
    if dimension == "macro":
        checked(Counter(row.get("code") for row in rows if "code" in row) == Counter(MACROS.keys()),
                f"Macrorregiões incompletas em {sheet.title}")
    else:
        labels = {"ano": [str(year) for year in YEARS], "mes": MONTHS, "idade": AGE_GROUPS}[dimension]
        checked([row["label"] for row in rows] == labels, f"Categorias inesperadas em {sheet.title} · {dimension}")
    return {"rows": rows, "total": total, "totalCell": f"{value_col}{total_row}"}


def extract(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheets = {norm(sheet.title): sheet for sheet in workbook}
        topics = {}
        for key, (title, indicator, source, cid) in TOPICS.items():
            sheet = sheets[norm(title)]
            distributions = {dimension: read_distribution(sheet, dimension, layout)
                             for dimension, layout in LAYOUTS[key].items()}
            totals = {distribution["total"] for distribution in distributions.values()}
            checked(len(totals) == 1, f"Totais por recorte divergem em {sheet.title}")
            max_count = max(row["count"] for row in distributions["macro"]["rows"])
            step = 1
            while max_count > step * 5:
                step = next(candidate for candidate in (2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000)
                            if candidate > step)
            topics[key] = {"title": title, "indicator": indicator, "source": source, "cid": cid, "sheet": sheet.title,
                           "total": totals.pop(), "mapStep": step, "colors": PALETTES[key], "distributions": distributions}
        return {"sourceFile": "XLS-004", "sha256": sha256(path.read_bytes()).hexdigest(), "period": "2018–2026",
                "periodStatus": {"2025": "Preliminar", "2026": "Parcial · 2ª prévia"}, "topics": topics}
    finally:
        workbook.close()


def polygons(geometry):
    if geometry.geom_type == "Polygon":
        yield geometry
    elif geometry.geom_type in ("MultiPolygon", "GeometryCollection"):
        for element in geometry.geoms:
            yield from polygons(element)


def macro_map(municipalities, state, memberships):
    features = json.loads(municipalities.read_bytes())["features"]
    state_feature = json.loads(state.read_bytes())["features"][0]["geometry"]
    with memberships.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file, delimiter=";"))
    codes = [row["codigo_ibge"] for row in rows]
    checked(len(codes) == len(set(codes)) == len(features) == 246, "Vínculos municipais incompletos ou duplicados")
    checked(set(codes) == {feature["properties"]["codarea"] for feature in features}, "Códigos do IBGE divergentes")
    membership = {row["codigo_ibge"]: row["macrorregiao"] for row in rows}
    checked(Counter(membership.values()) == Counter({"5206": 28, "5207": 31, "5208": 72, "5209": 60, "5210": 55}),
            "Cobertura territorial divergente")
    groups = defaultdict(list)
    for item in features:
        land = make_valid(shape(item["geometry"]))
        groups[membership[item["properties"]["codarea"]]].extend(polygons(land))
    merged = {code: union_all(group) for code, group in groups.items()}
    expected_area = union_all(list(merged.values())).area
    checked(abs(sum(land.area for land in merged.values()) - expected_area) < .00001, "Sobreposição de macrorregiões")

    main = rings(state_feature)
    points = list(chain.from_iterable(main))
    west, east = min(p[0] for p in points), max(p[0] for p in points)
    south, north = min(p[1] for p in points), max(p[1] for p in points)
    width, height = 600, 475
    lon = cos(radians((north + south) / 2))
    scale = min((width - 130) / ((east - west) * lon), (height - 54) / (north - south))
    x_offset = (width - (east - west) * lon * scale) / 2
    y_offset = (height - (north - south) * scale) / 2

    def project(x, y):
        return round(x_offset + (x - west) * lon * scale, 1), round(y_offset + (north - y) * scale, 1)

    def svg_path(land):
        return "".join("M" + "L".join(f"{x:g},{y:g}" for x, y in (project(*p) for p in ring)) + "Z" for ring in land)

    regions = {}
    for code, land in merged.items():
        parts = list(polygons(land))
        land_rings = [ring.coords for poly in parts for ring in [poly.exterior, *poly.interiors]]
        label = max(parts, key=lambda part: part.area).representative_point()
        regions[code] = {"path": svg_path(land_rings), "labelPosition": project(label.x, label.y),
                         "municipalities": sum(value == code for value in membership.values())}
    return {"width": width, "height": height, "state": svg_path(main), "regions": regions}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--planilha", type=Path, default=SOURCES / "Book 4.xlsx")
    options = parser.parse_args()
    data = extract(options.planilha)
    geometry = macro_map(SOURCES / "ibge-municipios-goias.geojson", SOURCES / "ibge-goias.geojson",
                         ROOT / "fontes" / "macrorregioes-saude.csv")
    save(ASSETS / "dados-saude.json", data)
    save(ASSETS / "mapa-saude.json", geometry)


if __name__ == "__main__":
    main()
