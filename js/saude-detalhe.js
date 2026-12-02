import { byId as $, escapeHtml as escape } from './ui.js';

const NUMBER = new Intl.NumberFormat('pt-BR');
const PERCENT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
const countLabel = count => count === null ? 'Sem dados' : NUMBER.format(count);
const MONTHS = 'Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const SHORT = MONTHS.map(month => month.slice(0, 3));
const LABELS = { ano: 'Ano', mes: 'Mês', macro: 'Macrorregião', idade: 'Idade da mãe' };

function sum(values) {
  const present = values.filter(value => typeof value === 'number');
  return present.length ? present.reduce((left, right) => left + right, 0) : null;
}

function displayBars(entries, accent, active = '') {
  const maximum = Math.max(1, ...entries.map(entry => entry.count ?? 0));
  return `<ul class="health-detail-bars">${entries.map(entry => `<li class="${entry.label === active ? 'is-detail-active' : ''}">
    <span>${escape(entry.label)}${entry.status ? `<small>${escape(entry.status)}</small>` : ''}</span>
    <i aria-hidden="true" style="--detail-width:${100 * (entry.count ?? 0) / maximum}%;--detail-fill:${accent}"></i>
    <strong>${countLabel(entry.count)}</strong></li>`).join('')}</ul>`;
}

function card(label, value, caption) {
  return `<div class="health-detail-stat"><span>${escape(label)}</span><strong>${escape(value)}</strong><small>${escape(caption)}</small></div>`;
}

function graph(title, content) {
  return `<section class="health-detail-graph"><h3>${escape(title)}</h3>${content}</section>`;
}

function yearTrend(entries, color, indicator) {
  const top = Math.max(1, ...entries.map(row => row.count ?? 0));
  const points = entries.map((row, index) => ({
    ...row, x: 40 + index * 80, y: 135 - 100 * (row.count ?? 0) / top,
  }));
  const segments = points.slice(1).map((row, index) => {
    const previous = points[index];
    if (row.count === null || previous.count === null) return '';
    return `<path d="M${previous.x},${previous.y} L${row.x},${row.y}" stroke="${color}" fill="none" stroke-width="2.5"
      ${row.status ? 'stroke-dasharray="5 4"' : ''}></path>`;
  }).join('');
  return `<svg viewBox="0 0 720 170" role="img" aria-label="${escape(indicator)} por ano">
    <title>${escape(points.map(row => `${row.label}: ${countLabel(row.count)}`).join(', '))}</title>
    <path d="M25 135H695 M25 85H695 M25 35H695" class="trend-grid" fill="none"></path>${segments}
    ${points.map(({ x, y, label, status, count }) =>
      `<text x="${x}" y="155" text-anchor="middle">${label}${status ? '*' : ''}</text>` +
      (count === null ? '' : `<circle cx="${x}" cy="${y}" r="3.5" fill="${color}"></circle>
      <text class="trend-value" x="${x}" y="${y - 11}" text-anchor="middle">${countLabel(count)}</text>`)).join('')}
    </svg>`;
}

function regionalMap(geometry, entries, colors, period, unit) {
  const max = Math.max(1, ...entries.map(entry => entry.count ?? 0));
  return `<svg class="health-detail-map" viewBox="54 9 ${geometry.width - 108} ${geometry.height - 20}" role="img"
    aria-label="${escape(`${unit} por macrorregião de residência · ${period}`)}">
    <path class="health-state" d="${escape(geometry.state)}" fill-rule="evenodd"></path>${entries.filter(entry => geometry.regions[entry.code]).map(entry => {
      const index = Math.max(1, Math.ceil((colors.length - 1) * (entry.count ?? 0) / max));
      const fill = entry.count === null ? 'var(--line)' : entry.count === 0 ? colors[0] : colors[index];
      return `<path d="${escape(geometry.regions[entry.code].path)}" fill="${fill}" fill-rule="evenodd"><title>${escape(entry.label)} · ${countLabel(entry.count)}</title></path>`;
    }).join('')}</svg><p class="health-chart-note">A cor mais intensa indica maior contagem neste recorte.</p>`;
}

export function mountHealthDetails(official, geometry, getKey, getTopic, periodStatus) {
  const dialog = $('healthDetailDialog');
  const yearPicker = $('healthDetailYear');
  const overview = $('healthOverview');
  const locality = $('healthOverviewRegion');
  let detail;
  const officialYears = () => official?.topics[getKey()];
  const years = () => official?.years.filter(year => officialYears()?.[year]) ?? [];
  const source = () => `${getTopic().source} / Ministério da Saúde`;
  const regions = () => getTopic().distributions.macro.rows.filter(row => row.code);
  const monthName = index => MONTHS[index - 1];

  // Preserve os meses sem cobertura quando todas as entradas forem nulas.
  function count(year, { month, region } = {}) {
    const record = officialYears()?.[year];
    if (!record) return null;
    const codes = region ? [region] : Object.keys(record.months);
    return sum(codes.map(code => {
      const months = record.months[code];
      if (month) return months[month - 1];
      const total = sum(months);
      return total === null ? null : total + (record.unknownMonth[code] ?? 0);
    }));
  }

  function monthSeries(yearsToUse, region) {
    return MONTHS.map((label, index) => ({
      label, count: sum(yearsToUse.map(year => count(year, { month: index + 1, region }))),
    }));
  }

  function yearSeries(yearsToUse, month, region) {
    return yearsToUse.map(year => ({ label: String(year), status: periodStatus[year], count: count(year, { month, region }) }));
  }

  function render() {
    const { dimension, row, focusRegion } = detail;
    const topic = getTopic();
    const { colors } = topic;
    dialog.style.setProperty('--detail-accent', colors[4]);
    const monthly = dimension === 'mes';
    const annual = dimension === 'ano';
    const region = dimension === 'macro' ? row.code ?? 'ignorado' : null;
    const month = monthly ? MONTHS.indexOf(row.label) + 1 : null;
    const year = annual ? row.year : monthly && yearPicker.value ? Number(yearPicker.value) : null;
    const availableYears = years();
    const selectedYears = year ? [year] : availableYears;
    const spread = selectedYears.length ? `${selectedYears.at(0)}–${selectedYears.at(-1)}` : '';
    const period = monthly ? `${row.label} · ${year ?? spread}` : annual ? row.label : spread;
    const dataAvailable = availableYears.length > 0 && dimension !== 'idade';
    const share = PERCENT.format(row.share ?? row.count / topic.total);
    const workbookCaption = [monthly ? 'Mesmo mês em 2018–2026' : annual ? 'Ano na planilha' : 'Total de 2018–2026',
      `${share} do total`].join(' · ');
    const attested = card('Planilha do GAT 1', countLabel(row.count), workbookCaption);
    $('healthDetailTitle').textContent = row.label;
    $('healthDetailTopic').textContent = `${topic.title} · ${LABELS[dimension]}`;
    $('healthDetailYearField').hidden = !monthly || !dataAvailable;
    if (!dataAvailable) {
      const { rows } = topic.distributions[dimension];
      const heading = dimension === 'idade' ? 'Distribuição por idade materna' : 'Categorias da planilha';
      $('healthDetailContent').innerHTML = `<div class="health-detail-stats">${attested}</div>
        <p class="health-detail-note">${dimension === 'idade'
          ? 'A planilha informa a idade da mãe para todo o período, em faixas. As barras mostram contagens de nascidos vivos com anomalia registrada.'
          : 'O cruzamento oficial está indisponível. Os valores abaixo vêm do recorte disponível na planilha.'}</p>
        ${graph(heading, displayBars(rows, colors[3], row.label))}`;
      return;
    }
    const officialTotal = sum(selectedYears.map(value => count(value, { month, region })));
    const focusArea = focusRegion ? regions().find(area => area.code === focusRegion) : null;
    const provisional = year ? periodStatus[year] : 'Inclui 2025 preliminar e 2026 parcial';
    const timeCoverage = monthly && !year ? `${selectedYears.filter(value => count(value, { month }) !== null).length} anos com dados no mês` : '';
    const unavailableMonths = year ? MONTHS.filter((_, index) => count(year, { month: index + 1 }) === null) : [];
    const coverageNote = unavailableMonths.length ? ` Meses sem dados na extração oficial de ${year}: ${unavailableMonths.join(', ')}.` : '';
    const series = annual || region ? monthSeries(selectedYears, region) : yearSeries(availableYears, month, focusArea?.code);
    const timeTitle = annual ? `Meses de ${row.year}` : region ? 'Distribuição pelos meses' :
      `${row.label} em cada ano${focusArea ? ` · ${focusArea.label}` : ''}`;
    let supplemental;
    if (region) {
      supplemental = graph('Evolução anual da macrorregião', displayBars(yearSeries(availableYears, null, region), colors[3]));
    } else {
      const areas = [...regions(), { code: 'ignorado', label: 'Macrorregião ignorada' }]
        .map(area => ({ ...area, count: sum(selectedYears.map(value => count(value, { month, region: area.code }))) }));
      const entries = areas.filter(area => area.code !== 'ignorado' || area.count > 0);
      supplemental = graph('Registros por macrorregião', regionalMap(geometry, entries, colors, period, topic.indicator) +
        displayBars(entries, colors[3], focusArea?.label));
    }
    const focusStat = focusArea ? card(focusArea.label, countLabel(sum(selectedYears.map(value => count(value, { month, region: focusArea.code })))),
      `${period} · ${source()}`) : '';
    $('healthDetailContent').innerHTML = `<div class="health-detail-stats${focusArea ? ' with-locality' : ''}">${attested}${card(source(), countLabel(officialTotal),
      [period, provisional, timeCoverage].filter(Boolean).join(' · '))}${focusStat}</div>
      <p class="health-detail-note">${escape(topic.indicator)}. A planilha e a consulta oficial têm coberturas próprias.${escape(coverageNote)}</p>
      <div class="health-detail-grid">${supplemental}${graph(timeTitle, displayBars(series, colors[3], year && monthly ? String(year) : ''))}</div>`;
  }

  function open(dimension, row, initialYear = '', focusRegion = '') {
    detail = { dimension, row, focusRegion };
    yearPicker.innerHTML = '<option value="">Todos os anos disponíveis</option>' + years()
      .map(year => `<option value="${year}">${year}${periodStatus[year] ? ` · ${escape(periodStatus[year])}` : ''}</option>`).join('');
    yearPicker.value = String(initialYear);
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.health-dialog-body').scrollTop = 0;
  }

  function renderOverview() {
    const availableYears = years();
    overview.hidden = !availableYears.length;
    if (!availableYears.length) return;
    const region = locality.value;
    const { colors } = getTopic();
    const lookup = availableYears.map(year => SHORT.map((_, index) => count(year, { month: index + 1, region })));
    const maximum = Math.max(1, ...lookup.flat());
    $('healthOverviewSource').textContent = `${source()} · ${getTopic().indicator}. Selecione uma célula para abrir o detalhe.`;
    $('healthYearTrend').innerHTML = yearTrend(yearSeries(availableYears, null, region), colors[3], getTopic().indicator);
    $('healthHeatmap').innerHTML = `<table><caption class="sr-only">${escape(getTopic().indicator)} por ano e mês</caption>
      <thead><tr><th scope="col">Ano</th>${SHORT.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${availableYears.map((year, row) => `<tr><th scope="row">${year}${periodStatus[year] ? '<span aria-hidden="true">*</span>' : ''}</th>
        ${lookup[row].map((value, column) => {
          if (value === null) return '<td><span title="Mês sem dados" class="heatmap-missing">—</span></td>';
          const index = value === 0 ? 0 : Math.max(1, Math.ceil((colors.length - 1) * value / maximum));
          const ink = index >= colors.length - 2 ? '#fff' : '#20182b';
          return `<td><button type="button" style="--cell-bg:${colors[index]};--cell-ink:${ink}" data-year="${year}" data-month="${column + 1}"
            aria-label="${monthName(column + 1)} de ${year} · ${countLabel(value)} registros">${countLabel(value)}</button></td>`;
        }).join('')}</tr>`).join('')}</tbody></table>`;
    const coverage = availableYears.flatMap((year, index) => {
      const months = lookup[index];
      const last = months.findLastIndex(value => value !== null);
      return last < 11 && last >= 0 ? [`${year} até ${monthName(last + 1).toLowerCase()}`] : [];
    });
    const recentCoverage = coverage.length ? ` Cobertura parcial nesta extração: ${coverage.join(' e ')}.` : '';
    $('healthCoverageNote').textContent = `Cor mais intensa indica mais registros na localidade exibida. Traço indica mês sem dados. * 2025 preliminar e 2026 parcial.${recentCoverage}`;
  }

  function update() {
    const previous = locality.value;
    locality.innerHTML = '<option value="">Goiás</option>' +
      regions().map(row => `<option value="${row.code}">${escape(row.label)}</option>`).join('');
    if (regions().some(row => row.code === previous)) locality.value = previous;
    renderOverview();
  }

  yearPicker.addEventListener('change', render);
  locality.addEventListener('change', renderOverview);
  $('healthDetailClose').addEventListener('click', () => dialog.close());
  $('healthHeatmap').addEventListener('click', event => {
    const cell = event.target.closest('[data-month]');
    if (cell) open('mes', getTopic().distributions.mes.rows[Number(cell.dataset.month) - 1], cell.dataset.year, locality.value);
  });
  return { open, update };
}
