"""Agrega os CSVs oficiais do SIM e do SINASC por ano, mês e macrorregião."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

import pandas as pd


ROOT = Path(__file__).resolve().parent.parent
YEARS = range(2018, 2027)
REGIONS = ("5206", "5207", "5208", "5209", "5210")
SOURCES = {"sim": {"D57": "falciforme", "E84": "fibrose"}, "sinasc": {"1": "anomalias"}}


def aggregate_file(folder, key, system, year, regions):
    archive = folder / f"{key}.zip"
    if system == "sim":
        date, condition = "DTOBITO", "CAUSABAS"
        columns = {"CODMUNRES", "TIPOBITO", condition, date}
    else:
        date, condition = "DTNASC", "IDANOMAL"
        columns = {"CODMUNRES", condition, date}

    output = {topic: Counter() for topic in SOURCES[system].values()}
    covered_months = Counter()
    with ZipFile(archive) as zipped:
        member, = [name for name in zipped.namelist() if name.lower().endswith(".csv")]
        with zipped.open(member) as data:
            chunks = pd.read_csv(data, sep=";", encoding="latin-1", dtype=str, keep_default_na=False,
                                 usecols=lambda name: name.lstrip("ï»¿").upper() in columns, chunksize=100_000)
            for part in chunks:
                part.columns = part.columns.str.lstrip("ï»¿").str.upper()
                if not columns.issubset(part.columns):
                    raise ValueError(f"Colunas inesperadas em {member}: {part.columns.to_list()}")
                residences = part["CODMUNRES"].str.strip()
                use = residences.str.fullmatch(r"52\d{4,5}", na=False)
                if system == "sim":
                    use &= part["TIPOBITO"].str.strip().eq("2")
                cohort = part.loc[use, [date, condition]].copy()
                padded = cohort[date].str.strip().str.zfill(8)
                dates = pd.to_datetime(padded, format="%d%m%Y", errors="coerce")
                # Um registro pertence ao ano do evento, independentemente do ano do arquivo.
                mismatched = dates.notna() & dates.dt.year.ne(year)
                if mismatched.any():
                    raise ValueError(f"{member}: evento válido fora do ano do arquivo")
                cohort["month"] = dates.dt.month.fillna(0).astype(int)
                cohort["region"] = residences.loc[use].str[:6].map(regions).fillna("ignorado")
                covered_months.update(cohort["month"])
                cause = cohort[condition].str.strip().str.upper().str[:3]
                for code, topic in SOURCES[system].items():
                    output[topic].update(zip(cohort.loc[cause.eq(code), "region"],
                                             cohort.loc[cause.eq(code), "month"]))
    if year < 2025 and any(not covered_months[month] for month in range(1, 13)):
        raise ValueError(f"{member}: meses ausentes em um arquivo definitivo")
    if not any(covered_months[month] for month in range(1, 13)):
        raise ValueError(f"{member}: nenhuma data válida para Goiás")
    with archive.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    coverage = [bool(covered_months[month]) for month in range(1, 13)]
    result = {
        topic: {
            "months": {
                code: [counts[code, month] if coverage[month - 1] else None for month in range(1, 13)]
                for code in (*REGIONS, "ignorado")
            },
            "unknownMonth": {code: counts[code, 0] for code in (*REGIONS, "ignorado") if counts[code, 0]},
            "total": sum(counts.values()),
        } for topic, counts in output.items()
    }
    print(system, year, [month for month in range(1, 13) if coverage[month - 1]],
          {topic: item["total"] for topic, item in result.items()}, flush=True)
    return result, {"sha256": digest, "bytes": archive.stat().st_size}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entrada", type=Path, required=True, help="Pasta com os ZIPs anuais e recursos.json")
    parser.add_argument("--saida", type=Path, default=ROOT / "site/assets/saude-detalhes.json")
    parser.add_argument("--manifesto", type=Path, default=ROOT / "fontes/fontes-saude-detalhes.json")
    args = parser.parse_args()
    with (ROOT / "fontes/macrorregioes-saude.csv").open(encoding="utf-8", newline="") as file:
        regions = {row["codigo_ibge"][:6]: row["macrorregiao"] for row in csv.DictReader(file, delimiter=";")}
    if len(regions) != 246 or set(regions.values()) != set(REGIONS):
        raise ValueError("A relação de macrorregiões precisa cobrir os 246 municípios de Goiás")

    catalog = json.loads((args.entrada / "recursos.json").read_text(encoding="utf-8"))
    manifest = {}
    topics = {topic: {} for entries in SOURCES.values() for topic in entries.values()}
    with ThreadPoolExecutor(max_workers=3) as worker:
        tasks = [(system, year, worker.submit(aggregate_file, args.entrada, f"{system}-{year}",
                                               system, year, regions))
                 for system in SOURCES for year in YEARS]
        for system, year, future in tasks:
            result, integrity = future.result()
            for topic, values in result.items():
                topics[topic][year] = values
            entry = catalog[f"{system}-{year}"]
            manifest[f"{system}-{year}"] = {
                "title": entry["name"], "url": entry["url"], "resource": entry["id"],
                "updated": entry["metadata_modified"], **integrity,
            }
    payload = {"years": list(YEARS), "regions": list(REGIONS), "topics": topics}
    args.saida.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    args.manifesto.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
