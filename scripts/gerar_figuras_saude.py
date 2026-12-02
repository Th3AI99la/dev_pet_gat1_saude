"""Cria quatro figuras 16:9 e o CSV de conferência da base de saúde."""

import argparse
import csv
from pathlib import Path

import matplotlib.patheffects as path_effects
from matplotlib.patches import Rectangle

from gerar_figuras_clima import ASSETS, INK, LINE, MUTED, PAPER, canvas, data_file, patch, svg_path, write


MONTHS = ("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
REGIONS = {"5206": "Sudoeste", "5207": "Nordeste", "5208": "Centro-Oeste", "5209": "Centro-Norte",
           "5210": "Centro-Sudeste"}


def numeric(value):
    return f"{value:,}".replace(",", ".")


def thematic_map(fig, entry, geometry):
    colors, step = entry["colors"], entry["mapStep"]
    fig.text(.05, .737, "Macrorregiões de saúde", fontsize=20, weight="bold", color=INK)
    fig.text(.05, .704, "Contagem total de 2018 a 2026", fontsize=14, color=MUTED)
    ax = fig.add_axes([.04, .215, .447, .467], xlim=(54, 546), ylim=(454, 15), aspect="equal")
    ax.set_axis_off()
    patch(ax, svg_path(geometry["state"]), "#edeae5", "#9d968c", .65)
    for row in entry["distributions"]["macro"]["rows"]:
        code = row.get("code")
        if not code:
            continue
        region = geometry["regions"][code]
        color = colors[min(len(colors) - 1, row["count"] // step)]
        patch(ax, svg_path(region["path"]), color, "#fbf9f2", .9, level=2)
        label = ax.text(*region["labelPosition"], f"{REGIONS[code]}\n{numeric(row['count'])}", ha="center", va="center",
                        fontsize=9.5, weight="bold", color=INK, zorder=4)
        label.set_path_effects([path_effects.withStroke(linewidth=2.4, foreground=PAPER)])
    for index, color in enumerate(colors):
        x = .055 + index * .09
        fig.add_artist(Rectangle((x, .185), .018, .016, transform=fig.transFigure,
                                 facecolor=color, edgecolor=LINE, linewidth=.55))
        start = index * step
        label = f"{numeric(start)}+" if index == len(colors) - 1 else f"{numeric(start)}–{numeric(start + step - 1)}"
        fig.text(x + .022, .186, label, fontsize=10, color=INK)


def series_chart(fig, entry, dimension, y, heading):
    rows = entry["distributions"][dimension]["rows"]
    values = [row["count"] for row in rows]
    labels = MONTHS if dimension == "mes" else [f"{row['label']}{'*' if row['year'] > 2024 else ''}" for row in rows]
    fig.text(.521, y + .216, heading, fontsize=18, weight="bold", color=INK)
    ax = fig.add_axes([.52, y, .423, .186], facecolor=PAPER)
    bars = ax.bar(labels, values, color=entry["colors"][3], width=.72)
    for row, bar in zip(rows, bars):
        if row.get("year", 0) > 2024:
            bar.set(facecolor=entry["colors"][0], edgecolor=entry["colors"][4], hatch="///", linewidth=.6)
    ax.bar_label(bars, labels=[numeric(value) for value in values], padding=3, fontsize=10, color=INK)
    ax.set_ylim(0, max(values) * 1.25)
    ax.tick_params(axis="x", length=0, labelsize=9.5, labelcolor=MUTED, pad=4)
    ax.set_yticks([])
    ax.spines[:].set_visible(False)


def summary(entry, geometry, order, filename, output):
    source = entry["source"]
    indicator = entry["indicator"]
    measure = "Óbitos" if source == "SIM" else "Nascimentos"
    subtitle = f"{numeric(entry['total'])} registros  ·  {indicator}  ·  Goiás, 2018–2026"
    footnote = ("* 2025 preliminar. 2026 parcial (2ª prévia). O gráfico mensal reúne meses de mesmo nome dos nove anos.\n"
                f"Fonte dos dados: planilha GAT 1 (XLS-004), com {source}/MS. Limites: SES-GO e malha municipal do IBGE.")
    title = entry["title"] + (f" ({entry['cid']})" if entry["cid"] else "")
    fig = canvas(title, subtitle, f"{order:02d} / 04", footnote)
    thematic_map(fig, entry, geometry)
    series_chart(fig, entry, "ano", .52, f"{measure} · distribuição anual")
    series_chart(fig, entry, "mes", .226, "Distribuição por mês")
    write(fig, output, f"{order:02d}_{filename}.png")


def age_figure(entry, output):
    fig = canvas("Anomalias congênitas por idade da mãe",
                 "Nascidos vivos com registro de anomalia  ·  Goiás, 2018–2026", "04 / 04",
                 f"Total de {numeric(entry['total'])} registros. Dados de 2025 preliminares e de 2026 parciais.\n"
                 "Fonte: planilha GAT 1 (XLS-004), com dados do SINASC/MS.")
    fig.text(.05, .735, "Distribuição por faixa etária materna", color=INK, fontsize=20, weight="bold")
    fig.text(.05, .691, "Cada barra representa uma contagem. O total de nascimentos em cada faixa não consta da planilha.",
             color=MUTED, fontsize=15)
    rows = list(reversed(entry["distributions"]["idade"]["rows"]))
    values = [row["count"] for row in rows]
    ax = fig.add_axes([.178, .203, .74, .447], facecolor=PAPER)
    bars = ax.barh([row["label"] for row in rows], values, height=.63, color=entry["colors"][3])
    ax.bar_label(bars, labels=[numeric(value) for value in values], padding=6, fontsize=14, color=INK)
    ax.set_xlim(0, max(values) * 1.16)
    ax.set_xticks([])
    ax.tick_params(axis="y", length=0, labelsize=14, labelcolor=INK, pad=9)
    ax.spines[:].set_visible(False)
    write(fig, output, "04_anomalias_idade_materna.png")


def export_csv(data, output):
    with (output / "indicadores_saude_gat1.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, delimiter=";")
        writer.writerow(["tema", "recorte", "categoria", "registros", "participacao", "situacao", "aba", "celulas"])
        for entry in data["topics"].values():
            for dimension, distribution in entry["distributions"].items():
                total = distribution["total"]
                for row in distribution["rows"]:
                    fraction = row.get("share", row["count"] / total)
                    percent = f"{fraction:.2%}".replace(".", ",")
                    writer.writerow([entry["title"], dimension, row["label"], row["count"], percent,
                                     data["periodStatus"].get(str(row.get("year")), ""), entry["sheet"], row["cells"]])
                writer.writerow([entry["title"], dimension, "Total", total, "100%", "", entry["sheet"], distribution["totalCell"]])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--saida", type=Path, required=True)
    options = parser.parse_args()
    options.saida.mkdir(parents=True, exist_ok=True)
    data = data_file(ASSETS / "dados-saude.json")
    geometry = data_file(ASSETS / "mapa-saude.json")
    names = {"falciforme": "falciforme", "fibrose": "fibrose_cistica", "anomalias": "anomalias_congenitas"}
    for index, (key, filename) in enumerate(names.items(), 1):
        summary(data["topics"][key], geometry, index, filename, options.saida)
    age_figure(data["topics"]["anomalias"], options.saida)
    export_csv(data, options.saida)


if __name__ == "__main__":
    main()
