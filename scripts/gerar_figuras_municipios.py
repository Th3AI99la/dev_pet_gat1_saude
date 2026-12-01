"""Gera um mapa e um resumo climático em formato de slide por município."""

import argparse
from collections import Counter
import csv
from math import ceil
from pathlib import Path
import re
import unicodedata

from matplotlib.lines import Line2D

from gerar_figuras_clima import (
    ASSETS, INK, LINE, MUTED, PAPER, canvas, data_file, patch, svg_path, write,
)


SERIES = (
    ("rain", "Chuva acumulada no mês", "mm", "#276ca2"),
    ("humidity", "Umidade relativa média do mês", "%", "#277b70"),
    ("lowHumidity", "Dias com umidade média diária abaixo de 40%", "dias", "#a45828"),
)
LOW_TEXT = re.compile(r"\bumidade\s+(?:muito\s+)?baixa\b|\bbaixa\s+umidade\b")


def plain(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.casefold()) if not unicodedata.combining(c))


def mentions_low_humidity(record):
    event = record.get("event", "")
    return not record.get("status") and bool(LOW_TEXT.search(plain(event)))


def plot_series(fig, periods, values, index, name, unit, color, top_value):
    coverage = sum(value is not None for value in values)
    top = .731 - index * .192
    fig.text(.397, top, name, color=INK, fontsize=16, weight="bold")
    fig.text(.951, top, f"{coverage}/{len(periods)} meses", ha="right", color=MUTED, fontsize=12)
    if not coverage:
        fig.text(.397, top - .062, "Sem série numérica disponível na planilha.", color=MUTED, fontsize=15)
        fig.add_artist(Line2D([.397, .951], [top - .109, top - .109],
                             transform=fig.transFigure, color=LINE, linewidth=.6))
        return

    ax = fig.add_axes([.433, top - .139, .518, .117], xlim=(-.5, len(periods) - .5), facecolor="#ebeeeb")
    ax.set_axisbelow(True)
    ax.yaxis.grid(color="#c9d2cc", linewidth=.45)
    recorded = [i for i, value in enumerate(values) if value is not None]
    for i in recorded:
        ax.axvspan(i - .5, i + .5, facecolor=PAPER, linewidth=0)
    ax.vlines(recorded, 0, [values[i] for i in recorded], color=color, linewidth=1.65)
    zeros = [i for i in recorded if values[i] == 0]
    ax.scatter(zeros, [0] * len(zeros), marker="o", s=12, color=color, zorder=4, clip_on=False)
    ax.set_ylim(0, top_value)
    ax.set_yticks([0, top_value // 2, top_value])
    ax.set_ylabel(unit, color=MUTED, rotation=0, ha="right", va="center", fontsize=10, labelpad=6)
    year_ticks = []
    for i, period in enumerate(periods):
        if period.endswith("-01"):
            year_ticks.append(i)
            ax.axvline(i - .5, linewidth=.55, color="#b9c7bd")
    ax.set_xticks([i + 5.5 for i in year_ticks], [periods[i][:4] for i in year_ticks], color=MUTED, fontsize=9)
    ax.tick_params(axis="y", labelsize=9, labelcolor=MUTED)
    ax.tick_params(length=0, pad=2)
    ax.spines[:].set_visible(False)


def qualitative_strip(fig, city, periods):
    grouped = Counter(period[:4] for period in periods
                      if mentions_low_humidity(city["months"].get(period, {}).get("weather") or {}))
    if not grouped:
        return
    fig.text(.397, .564, "Meses com menção explícita de baixa umidade", color=INK, fontsize=16, weight="bold")
    fig.text(.397, .531, "Leitura do campo Evento climático da planilha", color=MUTED, fontsize=12)
    years = sorted({period[:4] for period in periods})
    ax = fig.add_axes([.405, .209, .544, .266], facecolor=PAPER)
    values = [grouped[year] for year in years]
    bars = ax.bar(years, values, color="#a45828", width=.58)
    ax.bar_label(bars, labels=[str(value) if value else "—" for value in values], color=INK, fontsize=12, padding=3)
    ax.set_ylim(0, max(values) + 2.7)
    ax.set_yticks([])
    ax.tick_params(length=0, labelsize=10, labelcolor=MUTED)
    ax.spines[:].set_visible(False)


def city_figure(city, key, geometry, periods, storms, limits, output):
    values = {metric: [(city["months"].get(period, {}).get("weather") or {}).get("values", {}).get(metric)
                       for period in periods] for metric, *_ in SERIES}
    has_series = any(value is not None for samples in values.values() for value in samples)
    interpretation = "Cinza nos gráficos indica mês sem valor; ponto na base indica zero registrado." if has_series else (
        "As barras contam meses com menção de baixa umidade no texto da planilha. A duração em dias é desconhecida."
    )
    fig = canvas(city["name"], f"Goiás  ·  Estação de referência {city['station']}  ·  2017–2026 (2026 parcial)",
                 "FICHA MUNICIPAL", f"{interpretation}\nFontes: planilha do GAT 1 (XLS-003), malha do IBGE e Atlas Digital de Desastres (S2iD / Sedec–MIDR).")
    fig.text(.051, .731, "Localização em Goiás", color=INK, fontsize=18, weight="bold")
    ax = fig.add_axes([.036, .321, .328, .386], xlim=(37, 564), ylim=(454, 15), aspect="equal")
    ax.set_axis_off()
    patch(ax, svg_path(geometry["state"]), "#ebefec", "#799287", .8)
    patch(ax, svg_path(geometry["mesh"]), "none", "#bcc9c1", .32)
    target = geometry["municipalities"][key]
    patch(ax, svg_path(target["path"]), "#79b49d", "#235f49", 1.15, level=3)
    ax.scatter(*target["position"], s=90, color="#27614b", edgecolors="white", linewidth=1.2, zorder=4)
    fig.text(.051, .272, "Desastres associados a tempestades", color=INK, fontsize=16, weight="bold")
    fig.text(.051, .231, f"{storms} {'registro' if storms == 1 else 'registros'} no Atlas  ·  2017–2025", color=MUTED, fontsize=14)
    if has_series:
        for index, (metric, name, unit, color) in enumerate(SERIES):
            plot_series(fig, periods, values[metric], index, name, unit, color, limits[metric])
    else:
        fig.text(.397, .731, "Cobertura da planilha", color=INK, fontsize=18, weight="bold")
        fig.text(.397, .691, "Chuva, umidade média e dias de baixa umidade sem valores numéricos.",
                 color=MUTED, fontsize=14)
        qualitative_strip(fig, city, periods)
    write(fig, output, f"municipio_{key}.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--atlas-goias", type=Path, required=True, help="CSV municipal produzido por gerar_figuras_clima.py")
    parser.add_argument("--saida", type=Path, required=True)
    options = parser.parse_args()
    options.saida.mkdir(parents=True, exist_ok=True)
    data = data_file(ASSETS / "dados.json")
    geometry = data_file(ASSETS / "mapa.json")
    periods = [f"{year}-{month:02}" for year in range(data["start"], data["end"] + 1) for month in range(1, 13)]
    with options.atlas_goias.open(encoding="utf-8-sig", newline="") as stream:
        records = Counter(row["codigo_ibge"] for row in csv.DictReader(stream, delimiter=";"))
    if not records:
        raise ValueError("O recorte municipal do Atlas está vazio.")
    rain_values = [
        (month.get("weather") or {}).get("values", {}).get("rain")
        for city in data["municipalities"].values()
        for month in city["months"].values()
    ]
    rain_max = max((value for value in rain_values if value is not None), default=0)
    limits = {"rain": max(100, ceil(rain_max / 100) * 100), "humidity": 100, "lowHumidity": 32}
    for key, city in data["municipalities"].items():
        city_figure(city, key, geometry, periods, records[city["ibge"]], limits, options.saida)


if __name__ == "__main__":
    main()
