import { byId as $, escapeHtml as escape } from './ui.js';

const NUMBER = new Intl.NumberFormat('pt-BR');
const countLabel = count => count === null ? 'Sem dados' : NUMBER.format(count);
const MONTHS = 'Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const SHORT = MONTHS.map(month => month.slice(0, 3));
const MAP_LABEL_VERTICAL_OFFSET = { '5207': 5, '5208': 16 };

function sum(values) {
  const present = values.filter(value => typeof value === 'number');
  return present.length ? present.reduce((left, right) => left + right, 0) : null;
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

export function mountHealthMap(official, geometry, getKey, getTopic, periodStatus, period, refreshChart) {
  const map = $('healthMap');
  const overview = $('healthOverview');
  let calendarSelection = null;
  let year = '', month = '', region = '';
  const officialYears = () => official?.topics[getKey()];
  const years = () => official?.years.filter(value => officialYears()?.[value]) ?? [];
  const source = () => `${getTopic().source} / Ministério da Saúde`;
  const regions = () => getTopic().distributions.macro.rows.filter(row => row.code);
  const monthName = index => MONTHS[index - 1];

  function count(value, { month, region } = {}) {
    const record = officialYears()?.[value];
    if (!record) return null;
    const codes = region ? [region] : Object.keys(record.months);
    return sum(codes.map(code => {
      const months = record.months[code];
      if (month) return months[month - 1];
      const total = sum(months);
      return total === null ? null : total + (record.unknownMonth[code] ?? 0);
    }));
  }

  function yearSeries(availableYears, code) {
    return availableYears.map(value => ({ label: String(value), status: periodStatus[value], count: count(value, { region: code }) }));
  }

  function renderMap() {
    const { colors, indicator, distributions, total } = getTopic();
    const available = years().length > 0;
    const areas = regions().map(area => ({ ...area, count: available ? periodCount(area.code) : area.count }));
    const statewide = available ? periodCount() : total;
    const max = Math.max(0, ...areas.map(area => area.count ?? 0));
    // Use intervalos inteiros iguais para os valores positivos. Zero tem cor própria.
    const step = Math.max(1, Math.ceil(max / (colors.length - 1)));
    const bands = Math.max(1, Math.ceil(max / step));
    const shade = value => value === null ? 'url(#healthMapMissing)' :
      value === 0 ? colors[0] : colors[Math.ceil((colors.length - 1) * Math.ceil(value / step) / bands)];
    const status = year ? periodStatus[year] : available ? 'Inclui 2025 preliminar e 2026 parcial' : '';
    $('healthMapUnit').textContent = [indicator, periodLabel(), status, available ? source() : 'Planilha do GAT 1'].filter(Boolean).join(' · ');
    $('healthMapSummary').textContent = `Goiás · ${countLabel(statewide)}` +
      (region ? ` | ${areas.find(area => area.code === region).label} · ${countLabel(areas.find(area => area.code === region).count)}` : '');
    const ignored = available ? periodCount('ignorado') : distributions.macro.rows.find(row => !row.code)?.count;
    const covered = month && !year ? years().filter(value => count(value, { month }) !== null).length : 0;
    $('healthMapNote').textContent = [
      month && !year ? `Contagem do mesmo mês em ${covered} anos com dados.` : '',
      ignored > 0 ? `Macrorregião ignorada · ${countLabel(ignored)} no total estadual.` : '',
      region ? 'Clique novamente na macrorregião para ver todas.' :
        'Selecione uma macrorregião no mapa para acompanhar sua evolução abaixo.',
    ].filter(Boolean).join(' ');
    $('healthMapReset').hidden = !year && !month && !region;
    const focused = document.activeElement;
    const focusRegion = (map.contains(focused) || $('healthRegions').contains(focused)) ? focused.dataset.region : '';
    const focusInMap = map.contains(focused);
    const mapWidth = geometry.width - 108;
    const mapHeight = geometry.height - 20;
    map.setAttribute('viewBox', `54 9 ${mapWidth} ${mapHeight}`);
    const visible = region ? areas.filter(area => area.code === region) : areas;
    const stateOutline = region ? '' : `<path class="health-state" d="${escape(geometry.state)}" fill-rule="evenodd"></path>`;
    map.innerHTML = `<defs><pattern id="healthMapMissing" width="8" height="8" patternUnits="userSpaceOnUse"
      patternTransform="rotate(40)"><rect width="8" height="8" class="health-missing-base"></rect>
      <path d="M0 0v8" class="health-missing-line"></path></pattern></defs>${stateOutline}` + visible.map(area => {
      const shape = geometry.regions[area.code];
      const label = `${area.label} · ${countLabel(area.count)}`;
      const [x, anchorY] = shape.labelPosition;
      const y = anchorY + (MAP_LABEL_VERTICAL_OFFSET[area.code] ?? 0);
      const nameLines = area.label.split(/(?<=-)/);
      const name = nameLines.map((line, index) => {
        const offset = index ? 1.05 : -0.5 * nameLines.length;
        return `<tspan class="health-map-name" x="${x}" dy="${offset}em">${escape(line)}</tspan>`;
      }).join('');
      return `<path class="health-region" d="${escape(shape.path)}" fill="${shade(area.count)}" fill-rule="evenodd"
        role="button" tabindex="0" aria-pressed="${area.code === region}" data-region="${area.code}" aria-label="${escape(label)}">
        <title>${escape(label)}</title></path>
        <text class="health-map-label" x="${x}" y="${y}" dominant-baseline="central" text-anchor="middle" aria-hidden="true">
          ${name}
          <tspan class="health-map-count" x="${x}" dy="1.1em">${area.count === null ? '—' : countLabel(area.count)}</tspan>
        </text>`;
    }).join('');
    let scale = 1;
    if (region) {
      const box = map.querySelector('.health-region').getBBox();
      scale = 1.28 * Math.max(box.width / mapWidth, box.height / mapHeight);
      const width = mapWidth * scale;
      const height = mapHeight * scale;
      map.setAttribute('viewBox', [box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height].join(' '));
    }
    map.style.setProperty('--health-map-scale', scale);
    const key = [];
    if (areas.some(area => area.count === 0)) key.push([colors[0], '0']);
    for (let start = 1; start <= max; start += step) {
      const end = Math.min(start + step - 1, max);
      key.push([shade(start), end === start ? countLabel(start) : `${countLabel(start)}–${countLabel(end)}`]);
    }
    $('healthLegend').innerHTML = key.map(([color, label]) => `<li><i style="--chip:${color}" aria-hidden="true"></i>${label}</li>`).join('') +
      (areas.some(area => area.count === null) ? '<li><i class="health-missing-swatch" aria-hidden="true"></i>Sem dados</li>' : '');
    $('healthRegions').innerHTML = areas.map(area => `<button type="button" data-region="${area.code}" aria-pressed="${area.code === region}">
      <span>${escape(area.label)}</span><strong>${countLabel(area.count)}</strong></button>`).join('');
    if (focusRegion) (focusInMap ? map : $('healthRegions')).querySelector(`[data-region="${focusRegion}"]`)?.focus({ preventScroll: true });
  }

  function revealMap() {
    const heading = $('healthMapTitle');
    const bounds = heading.getBoundingClientRect();
    if (bounds.top >= 75 && bounds.bottom <= window.innerHeight) return;
    heading.focus({ preventScroll: true });
    $('healthMapPanel').scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  function selectArea(code, scroll = false) {
    region = code;
    renderMap();
    renderOverview();
    refreshChart();
    if (scroll) revealMap();
  }

  function show(dimension, row) {
    if (dimension === 'macro' && row.code) {
      selectArea(row.code === region ? '' : row.code, true);
    } else if (dimension === 'ano' || dimension === 'mes') {
      if (!years().length) return;
      if (dimension === 'ano') {
        year = String(row.year);
        month = '';
      } else {
        month = String(MONTHS.indexOf(row.label) + 1);
      }
      renderMap();
      refreshChart();
      revealMap();
    }
  }

  function renderOverview() {
    const availableYears = years();
    overview.hidden = !availableYears.length;
    if (!availableYears.length) return;
    const { colors } = getTopic();
    const lookup = availableYears.map(year => SHORT.map((_, index) => count(year, { month: index + 1, region })));
    const maximum = Math.max(1, ...lookup.flat());
    $('healthOverviewSource').textContent = `${source()} · ${getTopic().indicator}. Selecione uma célula para ler a contagem daquele mês.`;
    $('healthOverviewRegion').textContent = localityLabel();
    $('healthYearTrend').innerHTML = yearTrend(yearSeries(availableYears, region), colors[3], getTopic().indicator);
    $('healthHeatmap').innerHTML = `<table><caption class="sr-only">${escape(getTopic().indicator)} por ano e mês</caption>
      <thead><tr><th scope="col">Ano</th>${SHORT.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${availableYears.map((year, row) => `<tr><th scope="row">${year}${periodStatus[year] ? '<span aria-hidden="true">*</span>' : ''}</th>
        ${lookup[row].map((value, column) => {
          if (value === null) return '<td><span title="Mês sem dados" class="heatmap-missing">—</span></td>';
          const index = value === 0 ? 0 : Math.max(1, Math.ceil((colors.length - 1) * value / maximum));
          const ink = index >= colors.length - 2 ? '#fff' : '#20182b';
          return `<td><button type="button" style="--cell-bg:${colors[index]};--cell-ink:${ink}" data-year="${year}" data-month="${column + 1}" aria-pressed="false"
            aria-label="${monthName(column + 1)} de ${year} · ${countLabel(value)} registros">${countLabel(value)}</button></td>`;
        }).join('')}</tr>`).join('')}</tbody></table>`;
    renderCalendarSelection();
    const coverage = availableYears.flatMap((year, index) => {
      const months = lookup[index];
      const last = months.findLastIndex(value => value !== null);
      return last < 11 && last >= 0 ? [`${year} até ${monthName(last + 1).toLowerCase()}`] : [];
    });
    const recentCoverage = coverage.length ? ` Cobertura parcial nesta extração: ${coverage.join(' e ')}.` : '';
    $('healthCoverageNote').textContent = `Cor mais intensa indica mais registros na localidade exibida. Traço indica mês sem dados. * 2025 preliminar e 2026 parcial.${recentCoverage}`;
  }

  function periodLabel() {
    return month ? `${monthName(month)} · ${year || period}` : year || period;
  }

  function periodCount(code) {
    return sum((year ? [year] : years()).map(value => count(value, { month, region: code })));
  }

  function chartRows(dimension, rows) {
    if (!years().length || dimension === 'idade') return rows;
    return rows.map(row => {
      const value = dimension === 'ano' ? count(row.year) :
        dimension === 'mes' ? sum((year ? [year] : years()).map(value => count(value, { month: MONTHS.indexOf(row.label) + 1 }))) :
        periodCount(row.code || 'ignorado');
      return { ...row, count: value };
    });
  }

  function chartNote(dimension) {
    if (!years().length || dimension === 'idade') return 'Planilha do GAT 1.';
    const scope = dimension === 'ano' ? period : dimension === 'mes' ?
      (year ? `Meses de ${year}` : `Mesmo mês somado em ${period}`) : periodLabel();
    return `${source()} · ${scope}.`;
  }

  function chartActive(dimension, row) {
    if (dimension === 'ano') return Number(year) === row.year && !month;
    if (dimension === 'mes') return Number(month) === MONTHS.indexOf(row.label) + 1;
    return dimension === 'macro' && region === row.code;
  }

  function chooseDimension(dimension) {
    if (dimension === 'ano') month = '';
    renderMap();
  }

  function localityLabel() {
    return regions().find(area => area.code === region)?.label ?? 'Goiás';
  }

  function renderCalendarSelection() {
    const reading = $('healthCalendarReading');
    const value = calendarSelection ? count(calendarSelection.year, { month: calendarSelection.month, region }) : null;
    reading.hidden = value === null;
    reading.textContent = reading.hidden ? '' : `${monthName(calendarSelection.month)} de ${calendarSelection.year} · ${localityLabel()} · ${countLabel(value)} registros`;
    for (const cell of $('healthHeatmap').querySelectorAll('[data-month]')) {
      const active = value !== null && cell.dataset.year === calendarSelection.year && cell.dataset.month === calendarSelection.month;
      cell.setAttribute('aria-pressed', String(active));
    }
  }

  function update() {
    calendarSelection = null;
    if (!years().length || (year && !years().includes(Number(year)))) {
      year = '';
      month = '';
    }
    renderMap();
    renderOverview();
  }

  $('healthMapReset').addEventListener('click', () => {
    year = '';
    month = '';
    selectArea('');
    $('healthDimensions').querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  $('healthHeatmap').addEventListener('click', event => {
    const cell = event.target.closest('[data-month]');
    if (cell) {
      calendarSelection = { year: cell.dataset.year, month: cell.dataset.month };
      renderCalendarSelection();
    }
  });
  return { show, update, chooseDimension, chartRows, chartNote, chartActive, temporalAvailable: () => Boolean(years().length),
    totalFor: key => sum(Object.values(official?.topics[key] ?? {}).map(item => item.total)),
    toggleArea: code => selectArea(code === region ? '' : code) };
}
