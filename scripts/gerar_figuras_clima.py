"""Gera mapas para slides e tabelas de conferência das fontes do GAT 1."""

import argparse
from collections import Counter
import csv
from datetime import datetime
from hashlib import file_digest
import json
from math import cos, radians
from pathlib import Path
import re

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import patheffects
from matplotlib.font_manager import fontManager
from matplotlib.path import Path as MapPath
from matplotlib.patches import PathPatch, Rectangle
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "site/assets"
SOURCE = ROOT / "fontes/originais"
ATLAS_URL = "https://atlasdigital.mdr.gov.br/arquivos/2026/BD_Atlas_1991_2025_v1.1_2026.08.06_Consolidado.csv"
ATLAS_SHA = "78f7efd2d853021678ff4af891e938375b9fd0ce77026cbe052a53dae12bf425"
PAPER, INK, MUTED, LINE = "#f5f6f2", "#182922", "#4d6058", "#a9bab2"
EMPTY, NEUTRAL = "#e2e6e3", "#f0f2ef"
DPI = 150
MONTHS = "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split()
OFFSETS = {
    "goiania": (-15, -12, "right"), "luziania": (16, -3, "left"),
    "posse": (16, 5, "left"), "sao-miguel": (-15, -4, "right"),
    "catalao": (15, -1, "left"), "mineiros": (-15, 0, "right"), "rio-verde": (0, 27, "center"),
}
REPORT_TYPES = {"13210", "13211", "13212", "13213", "13214", "13215"}
STORMS = {"bounds": [0, 2, 4], "labels": ["Sem registro no Atlas", "1 registro", "2 a 3 registros", "4 ou mais"], "colors": [NEUTRAL, "#e5dff4", "#a68bc8", "#623d97"]}
CLIMATE = {"bounds": [1300, 1400, 1500, 1600, 1700], "labels": ["<1.300", "1.300 a <1.400", "1.400 a <1.500", "1.500 a <1.600", "1.600 a <1.700", "1.700 ou mais"], "colors": ["#eff5fb", "#cfe5fb", "#8ac1ee", "#438ecb", "#235b9c", "#163761"]}


def data_file(path):
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def numeric(value):
    return f"{value:,.1f}".replace(",", "_").replace(".", ",").replace("_", ".").removesuffix(",0")


def color(value, palette):
    if value is None:
        return EMPTY
    levels = palette["bounds"]
    index = sum(value > edge if edge == 0 else value >= edge for edge in levels)
    return palette["colors"][index]


def map_path(rings):
    points, codes = [], []
    for ring in rings:
        points.extend(ring)
        codes.extend([MapPath.MOVETO, *([MapPath.LINETO] * (len(ring) - 2)), MapPath.CLOSEPOLY])
    return MapPath(points, codes)


def svg_path(text):
    return map_path([
        [tuple(map(float, xy.split(","))) for xy in ring.strip("M").split("L")]
        for ring in text.split("Z") if ring
    ])


def geo_path(feature):
    geometry = feature["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    return map_path(ring for polygon in polygons for ring in polygon)


def patch(ax, path, fill, edge=LINE, width=.42, hatch=None, level=1):
    item = PathPatch(path, facecolor=fill, edgecolor=edge, linewidth=width, hatch=hatch, zorder=level)
    ax.add_patch(item)
    return item


def canvas(title, subtitle, number, footnote):
    fig = plt.figure(figsize=(16, 9), dpi=DPI, facecolor=PAPER)
    fig.text(.045, .947, "PET-SAÚDE CLIMA UEG  /  GAT 1", color="#27614b", fontsize=16, weight="bold")
    fig.text(.955, .947, number, color=MUTED, fontsize=13, ha="right")
    fig.text(.045, .871, title, color=INK, fontsize=42, weight="bold")
    fig.text(.047, .818, subtitle, color=MUTED, fontsize=18)
    fig.add_artist(plt.Line2D([.045, .955], [.116, .116], transform=fig.transFigure, color=LINE, linewidth=.75))
    fig.text(.045, .077, footnote, color=MUTED, fontsize=13, va="top", linespacing=1.45)
    return fig


def legend(fig, x, y, title, entries):
    fig.text(x, y, title, fontsize=18, weight="bold", color=INK)
    for index, (label, swatch, hatch) in enumerate(entries, 1):
        row = y - index * .047
        fig.add_artist(Rectangle((x, row - .009), .026, .025, transform=fig.transFigure,
                                 facecolor=swatch, edgecolor=LINE, linewidth=.6, hatch=hatch))
        fig.text(x + .035, row, label, va="center", fontsize=15, color=INK)


def legend_entries(palette):
    return [(label, swatch, None) for label, swatch in zip(palette["labels"], palette["colors"])]


def write(fig, output, filename):
    fig.savefig(output / filename, dpi=DPI, facecolor=PAPER)
    plt.close(fig)


def period_label(period):
    return f"{MONTHS[int(period[5:]) - 1].capitalize()} de {period[:4]}"


def monthly_figure(data, geometry, palette, metric, dates, output, filename, number):
    unit = palette["unit"]
    rainfall = metric == "rain"
    title = "Chuva acumulada no mês" if rainfall else "Dias de baixa umidade do ar"
    subtitle = "Goiás  ·  municípios do levantamento do GAT 1"
    criteria = "Soma de precipitação no mês, em mm." if rainfall else "Dias com umidade relativa média diária abaixo de 40%, conforme a planilha."
    availability = "As cores representam os registros municipais disponíveis." if rainfall else "Catalão, ago/2026: cobertura parcial informada."
    fig = canvas(title, subtitle, number,
                 f"{criteria} {availability}\n"
                 "Fontes: planilha do GAT 1 (XLS-003, aba global; referências INMET) e malha municipal do IBGE.")
    base = svg_path(geometry["state"])
    mesh = svg_path(geometry["mesh"])
    for x, period in zip((.035, .397), dates):
        values = {key: (city["months"].get(period, {}).get("weather") or {}).get("values", {}).get(metric)
                  for key, city in data["municipalities"].items()}
        count = sum(value is not None for value in values.values())
        fig.text(x + .179, .751, period_label(period), ha="center", color=INK, fontsize=21, weight="bold")
        fig.text(x + .179, .721, f"{count} de 7 municípios com dados", ha="center", color=MUTED, fontsize=13)
        ax = fig.add_axes([x, .154, .357, .533], xlim=(10, 592), ylim=(461, 10), aspect="equal")
        ax.set_axis_off()
        patch(ax, base, "#eef1ee", "#82948b", .8)
        patch(ax, mesh, "none", "#c5cec9", .34)
        for key, city in data["municipalities"].items():
            item = geometry["municipalities"][key]
            value = values[key]
            fill = color(value, palette)
            patch(ax, svg_path(item["path"]), fill, "#6e8076", .7, "///" if value is None else None, 2)
            px, py = item["position"]
            ax.scatter(px, py, s=26, c=fill, edgecolors="#283d34", linewidth=.85, zorder=3)
            dx, dy, align = OFFSETS[key]
            name = "São Miguel do\nAraguaia" if key == "sao-miguel" else city["name"]
            label = name if value is None else f"{name}\n{numeric(value)} {unit}"
            ax.annotate(label, (px, py), xytext=(px + dx, py + dy), ha=align, va="center",
                        color=INK if value is not None else MUTED, fontsize=10.7,
                        arrowprops={"arrowstyle": "-", "color": "#778981", "linewidth": .48},
                        path_effects=[patheffects.withStroke(linewidth=2.3, foreground=PAPER)], zorder=4)
    legend(fig, .766, .721, f"Faixas em {unit}", legend_entries(palette) +
           [("Sem dado numérico", EMPTY, "///"), ("Fora da amostra", "#eef1ee", None)])
    write(fig, output, filename)


def atlas_records(path):
    if digest(path) != ATLAS_SHA:
        raise ValueError("A versão do CSV oficial do Atlas não coincide com o SHA-256 registrado.")
    records = {}
    with path.open(encoding="cp1252", newline="") as stream:
        for row in csv.DictReader(stream, delimiter=";"):
            code = row["Cod_Cobrade"].replace(".", "")
            if row["Sigla_UF"] != "GO" or code not in REPORT_TYPES:
                continue
            occurred = datetime.strptime(row["Data_Evento"], "%d/%m/%Y").date()
            if not 2017 <= occurred.year <= 2025:
                continue
            protocol = row["Protocolo_S2iD"].strip()
            record = (occurred.isoformat(), row["Cod_IBGE_Mun"], row["Nome_Municipio"], code, row["descricao_tipologia"], protocol)
            key = (protocol, record[1], code)
            if key in records and records[key] != record:
                raise ValueError(f"Registros conflitantes no protocolo {protocol}")
            records[key] = record
    return sorted(records.values())


def storm_figure(records, state, cities, output):
    counts = Counter(record[1] for record in records)
    years = Counter(int(record[0][:4]) for record in records)
    if not counts.keys() <= cities.keys():
        raise ValueError(f"Municípios sem geometria: {counts.keys() - cities.keys()}")
    fig = canvas("Desastres associados a tempestades", "Goiás  ·  registros municipais de 2017 a 2025", "03 / 04",
                 "Fonte complementar: Atlas Digital de Desastres no Brasil (S2iD / Sedec–MIDR), base 1991–2025 v1.1; malha do IBGE.\n"
                 "Contagem de registros administrativos do grupo COBRADE 1.3.2. Áreas claras podem ter tido tempestades sem registro no Atlas.")
    ax = geographic_axes(fig, state, [.04, .15, .6, .61])
    for code, feature in cities.items():
        patch(ax, feature, color(counts[code], STORMS), "#a9b3ad", .33)
    patch(ax, state, "none", "#5b7066", .7, level=2)
    legend(fig, .652, .731, "Registros por município", legend_entries(STORMS))
    fig.text(.652, .483, f"{len(records)} registros · {len(counts)} municípios", color=INK, fontsize=17, weight="bold")
    chart = fig.add_axes([.664, .189, .286, .245], facecolor=PAPER)
    sequence = list(range(2017, 2026))
    heights = [years[year] for year in sequence]
    bars = chart.bar(sequence, heights, color="#8056ad", width=.69)
    chart.bar_label(bars, padding=3, fontsize=10, color=INK)
    chart.set_ylim(0, max(heights) * 1.2)
    chart.set_xticks(sequence, [str(year)[2:] for year in sequence], color=MUTED, fontsize=10)
    chart.set_yticks([])
    chart.tick_params(length=0)
    chart.spines[:].set_visible(False)
    chart.set_title("Registros por ano", loc="left", color=INK, fontsize=14)
    write(fig, output, "03_tempestades_registros_oficiais.png")


def geographic_axes(fig, path, extent):
    box = path.get_extents()
    latitude = (box.y0 + box.y1) / 2
    ax = fig.add_axes(extent, xlim=(box.x0 - .12, box.x1 + .12), ylim=(box.y0 - .12, box.y1 + .12),
                      aspect=1 / cos(radians(latitude)))
    ax.set_axis_off()
    return ax


def climate_figure(path, state, page_data, output):
    from netCDF4 import Dataset, num2date

    source = page_data["metrics"]["rain"]["source"]
    if digest(path) != source["sha256"]:
        raise ValueError("O arquivo CRU não confere com a fonte do painel.")
    fig = canvas("Chuva anual média em Goiás", "Comparação de dois períodos de 30 anos  ·  estimativa em grade de 0,5°", "04 / 04",
                 "Cada cor representa a média do acumulado anual na célula, em mm/ano. O recorte usa os limites do estado.\n"
                 "Fontes: CRU TS 4.09 via Climate Change Knowledge Portal (CCKP) e malha estadual do IBGE.")
    with Dataset(path) as dataset:
        time = dataset["time"]
        years = np.array([date.year for date in num2date(time[:], time.units, time.calendar)])
        lat = np.asarray(dataset["lat_bnds"][:])
        lon = np.asarray(dataset["lon_bnds"][:])
        box = state.get_extents()
        rows = np.flatnonzero((lat[:, 1] > box.y0) & (lat[:, 0] < box.y1))
        columns = np.flatnonzero((lon[:, 1] > box.x0) & (lon[:, 0] < box.x1))
        field = dataset["timeseries-pr-annual-mean"]
        if field.units != "mm" or field.annual_calculation != "sum":
            raise ValueError("O arquivo CRU não está em mm de precipitação acumulada anual.")
        for x, (first, last) in zip((.042, .398), ((1961, 1990), (1991, 2020))):
            ax = geographic_axes(fig, state, [x, .151, .352, .558])
            limit = patch(ax, state, "none", "#425e52", .95, level=3)
            times = np.flatnonzero((years >= first) & (years <= last))
            assert len(times) == 30
            means = np.ma.mean(field[times, rows, columns], axis=0)
            for i, row in enumerate(rows):
                for j, column in enumerate(columns):
                    value = means[i, j]
                    if np.ma.is_masked(value):
                        continue
                    left, right = lon[column]
                    bottom, top = lat[row]
                    cell = ax.add_patch(Rectangle((left, bottom), right-left, top-bottom,
                                                  facecolor=color(value, CLIMATE), linewidth=0))
                    cell.set_clip_path(limit)
            average = page_data["metrics"]["rain"]["baselines"][f"{first}-{last}"]
            fig.text(x + .176, .75, f"{first}–{last}", ha="center", color=INK, fontsize=22, weight="bold")
            fig.text(x + .176, .72, f"Média no estado · {numeric(average)} mm/ano", ha="center", color=MUTED, fontsize=13)
    legend(fig, .765, .721, "mm/ano", legend_entries(CLIMATE))
    write(fig, output, "04_chuva_anual_media_goias.png")


def write_tables(output, data, records):
    with (output / "medidas_mensais_gat1.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream, delimiter=";")
        writer.writerow(["municipio", "codigo_ibge", "mes", "chuva_mm", "umidade_media_pct", "dias_ur_media_diaria_abaixo_40pct", "linhas_xlsx", "status_fonte"])
        for city in data["municipalities"].values():
            for year in range(data["start"], data["end"] + 1):
                for month in range(1, 13):
                    period = f"{year}-{month:02d}"
                    weather = city["months"].get(period, {}).get("weather") or {}
                    values = weather.get("values", {})
                    rows = weather.get("rows") or ([weather["row"]] if "row" in weather else [])
                    writer.writerow([city["name"], city["ibge"], period, *(str(values.get(key, "")).replace(".", ",") for key in ("rain", "humidity", "lowHumidity")),
                                     ",".join(map(str, rows)), weather.get("status") or ""])
    with (output / "tempestades_registros_atlas_goias.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream, delimiter=";")
        writer.writerow(["data_evento", "codigo_ibge", "municipio", "cobrade", "tipologia_atlas", "protocolo_s2id"])
        writer.writerows(records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--atlas", type=Path, required=True)
    parser.add_argument("--cru", type=Path, default=ROOT / "tmp/clima-goias/pr.nc")
    parser.add_argument("--saida", type=Path, required=True)
    options = parser.parse_args()
    output = options.saida
    output.mkdir(parents=True, exist_ok=True)
    font_path = Path("C:/Windows/Fonts/segoeui.ttf")
    if font_path.is_file():
        fontManager.addfont(font_path)
        plt.rcParams["font.family"] = "Segoe UI"
    data = data_file(ASSETS / "dados.json")
    geometry = data_file(ASSETS / "mapa.json")
    classes = data_file(ASSETS / "classes-mapa.json")
    page_data = data_file(ASSETS / "clima-goias.json")
    state_file = SOURCE / "ibge-goias.geojson"
    if digest(state_file) != page_data["boundarySha256"]:
        raise ValueError("A malha estadual difere da usada no painel climático.")
    state = geo_path(data_file(state_file)["features"][0])
    cities = {feature["properties"]["codarea"]: geo_path(feature) for feature in data_file(SOURCE / "ibge-municipios-goias.geojson")["features"]}
    records = atlas_records(options.atlas)
    monthly_figure(data, geometry, classes["rain"], "rain", ["2025-04", "2025-08"], output, "01_chuva_acumulada_mensal.png", "01 / 04")
    monthly_figure(data, geometry, classes["lowHumidity"], "lowHumidity", ["2023-09", "2026-08"], output, "02_dias_de_baixa_umidade.png", "02 / 04")
    storm_figure(records, state, cities, output)
    climate_figure(options.cru, state, page_data, output)
    write_tables(output, data, records)
    provenance = {
        "xlsx_sha256": data["workbookSha256"], "malha_estadual_sha256": page_data["boundarySha256"],
        "chuva_anual": page_data["metrics"]["rain"]["source"],
        "atlas": {"url": ATLAS_URL, "sha256": ATLAS_SHA, "bytes": options.atlas.stat().st_size, "registros_goias": len(records),
                  "municipios_com_registros": len({row[1] for row in records}), "por_tipo": dict(Counter(row[4] for row in records)),
                  "por_ano": {str(year): sum(row[0].startswith(str(year)) for row in records) for year in range(2017, 2026)}},
    }
    (output / "fontes_verificadas.json").write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(provenance["atlas"], ensure_ascii=True))


if __name__ == "__main__":
    main()
