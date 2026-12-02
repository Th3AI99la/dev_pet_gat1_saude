import { byId as $, escapeHtml as escape, mountTheme } from './ui.js';

const NUMBER = new Intl.NumberFormat('pt-BR');
const PERCENT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
const format = count => NUMBER.format(count);
const share = (row, total) => PERCENT.format(row.share ?? row.count / total);
const dimensions = {
  ano: ['Ano', 'As barras com hachura sinalizam dados preliminares ou parciais.'],
  mes: ['Mês', 'Cada barra soma o mesmo mês nos anos de 2018 a 2026.'],
  macro: ['Macrorregião', 'Contagens acumuladas por macrorregião de residência, de 2018 a 2026.'],
  idade: ['Idade da mãe', 'Contagens por faixa de idade materna. O total de nascimentos por faixa não consta da planilha.'],
};
const sourceNames = { SIM: 'Sistema de Informações sobre Mortalidade', SINASC: 'Sistema de Informações sobre Nascidos Vivos' };
const topicNotes = {
  falciforme: 'A categoria D57 está agrupada na planilha. Este levantamento não traz subtipos, diagnósticos da triagem neonatal ou pessoas que vivem com a condição.',
  fibrose: 'Os números se referem aos óbitos da categoria E84. O levantamento não informa diagnósticos ou pessoas que vivem com a condição.',
  anomalias: 'O indicador reúne nascidos vivos com anomalia registrada por residência da mãe. A planilha apresenta as anomalias em conjunto.',
};
const selected = { topic: 'falciforme', dimension: 'ano', order: 'natural', measure: 'count',
  periodStatus: 'all', categories: new Set() };
let data, geometry;

const topic = () => data.topics[selected.topic];
const distribution = () => topic().distributions[selected.dimension];
const status = row => data.periodStatus[row.year] ?? '';
const regionRows = () => topic().distributions.macro.rows.filter(row => row.code);

function visibleRows() {
  const { rows } = distribution();
  const filter = selected.dimension === 'ano' ? selected.periodStatus : 'all';
  const result = rows.filter(row => filter === 'all' || Boolean(status(row)) === (filter === 'provisional'));
  if (selected.order !== 'natural') {
    const direction = selected.order === 'descending' ? -1 : 1;
    result.sort((a, b) => direction * (a.count - b.count));
  }
  return result;
}

function tableView(rows) {
  const { total, totalCell, rows: full } = distribution();
  const visible = selected.categories.size ? rows.filter(row => selected.categories.has(row.cells)) : rows;
  if (visible.length === full.length) return { rows: visible, total, subtotal: total, totalCell, filtered: false };
  const subtotal = visible.reduce((sum, row) => sum + row.count, 0);
  return { rows: visible, total, subtotal, totalCell: '', filtered: true };
}

function renderMap() {
  const { colors, mapStep, indicator } = topic();
  const regionColor = count => colors[Math.min(colors.length - 1, Math.floor(count / mapStep))];
  const regions = regionRows();
  const map = $('healthMap');
  $('healthMapUnit').textContent = `${indicator} · ${data.period}`;
  map.setAttribute('viewBox', `54 9 ${geometry.width - 108} ${geometry.height - 20}`);
  map.innerHTML = `<path class="health-state" d="${escape(geometry.state)}" fill-rule="evenodd"></path>` +
    regions.map(row => `<path class="health-region" d="${escape(geometry.regions[row.code].path)}" fill="${regionColor(row.count)}" fill-rule="evenodd"
      role="button" tabindex="0" data-region="${row.code}" aria-pressed="false" aria-label="${escape(row.label)} · ${format(row.count)} registros">
      <title>${escape(row.label)} · ${format(row.count)} registros</title></path>`).join('');
  $('healthLegend').innerHTML = colors.map((color, index) => {
    const start = index * mapStep;
    const range = index === colors.length - 1 ? `${format(start)} ou mais` : `${format(start)}–${format(start + mapStep - 1)}`;
    return `<li><i style="--chip:${color}" aria-hidden="true"></i>${range}</li>`;
  }).join('');
  $('healthRegions').innerHTML = regions.map(row => `<button type="button" data-region="${row.code}" aria-pressed="false">
    <i style="--chip:${regionColor(row.count)}" aria-hidden="true"></i><span>${escape(row.label)}</span><strong>${format(row.count)}</strong></button>`).join('');
}

function updateRegion() {
  const active = selected.dimension === 'macro' ? regionRows().filter(row => selected.categories.has(row.cells)) : [];
  for (const element of document.querySelectorAll('[data-region]')) {
    element.setAttribute('aria-pressed', String(active.some(row => row.code === element.dataset.region)));
  }
  const [row] = active;
  $('healthMapDetail').textContent = !row ? 'Selecione uma macrorregião para abrir seu recorte na distribuição.'
    : active.length === 1 ? `${row.label} · ${format(row.count)} registros · ${share(row, topic().total)} do total estadual.`
      : `${active.length} macrorregiões selecionadas · ${format(active.reduce((sum, region) => sum + region.count, 0))} registros.`;
}

function toggleCategory(key) {
  if (selected.categories.has(key)) selected.categories.delete(key);
  else selected.categories.add(key);
}

function changeDimension(key) {
  if (selected.dimension === key) return;
  selected.dimension = key;
  selected.categories.clear();
}

function selectRegion(code) {
  const row = regionRows().find(entry => entry.code === code);
  if (!row) return;
  const wasRegional = selected.dimension === 'macro';
  changeDimension('macro');
  toggleCategory(row.cells);
  if (wasRegional) renderSelection();
  else renderDistribution();
}

function renderDistribution() {
  const { rows: full, total } = distribution();
  const rows = visibleRows();
  const [title, note] = dimensions[selected.dimension];
  const max = Math.max(1, ...full.map(row => row.count));
  const percent = selected.measure === 'percent';
  $('healthStatusFilter').hidden = selected.dimension !== 'ano';
  $('healthChartNote').textContent = note;
  $('healthCaption').textContent = `${topic().title} por ${title.toLowerCase()} · ${data.period}`;
  for (const button of $('healthDimensions').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.dimension === selected.dimension));
  }
  $('healthBars').innerHTML = `<ol aria-label="${escape(title)}">${rows.map(row => {
    const datumStatus = status(row);
    const fraction = percent ? row.share ?? row.count / total : row.count / max;
    return `<li><button type="button" data-health-category="${escape(row.cells)}" class="health-bar${datumStatus ? ' provisional' : ''}" aria-pressed="false">
      <span>${escape(row.label)}${datumStatus ? `<small>${escape(datumStatus)}</small>` : ''}</span>
      <i aria-hidden="true" style="--bar-width:${fraction * 100}%"></i><strong>${percent ? share(row, total) : format(row.count)}</strong></button></li>`;
  }).join('')}</ol>`;
  renderSelection(rows);
}

function renderSelection(rows = visibleRows()) {
  const view = tableView(rows);
  const { total, subtotal, totalCell, filtered } = view;
  for (const button of $('healthBars').querySelectorAll('[data-health-category]')) {
    button.setAttribute('aria-pressed', String(selected.categories.has(button.dataset.healthCategory)));
  }
  $('healthClear').hidden = selected.categories.size === 0;
  $('healthSelection').textContent = filtered
    ? `${view.rows.length} de ${distribution().rows.length} categorias na tabela · ${format(subtotal)} registros · ${PERCENT.format(subtotal / total)} do total`
    : `${view.rows.length} categorias · ${format(total)} registros no total`;
  $('healthRows').innerHTML = view.rows.map(row => `<tr><th scope="row">${escape(row.label)}${status(row) ? `<small>${escape(status(row))}</small>` : ''}</th>
    <td>${format(row.count)}</td><td>${share(row, total)}</td><td>${escape(row.cells)}</td></tr>`).join('');
  $('healthTotalRow').innerHTML = `<tr><th scope="row">${filtered ? 'Subtotal exibido' : 'Total'}</th><td>${format(subtotal)}</td><td>${PERCENT.format(subtotal / total)}</td><td>${escape(totalCell)}</td></tr>`;
  updateRegion();
}

function renderTopic() {
  const current = topic();
  $('healthContent').style.setProperty('--health-accent', current.colors[4]);
  $('healthContent').style.setProperty('--health-soft', current.colors[0]);
  $('healthContent').style.setProperty('--health-bar', current.colors[3]);
  for (const button of $('healthTopics').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.topic === selected.topic));
  }
  $('healthDimensions').innerHTML = Object.keys(dimensions).filter(key => current.distributions[key]).map(key =>
    `<button type="button" class="theme-action" data-dimension="${key}">${dimensions[key][0]}</button>`).join('');
  $('healthSource').textContent = `Planilha do GAT 1 (XLS-004), aba ${current.sheet.trim()}. Origem indicada na planilha: ${sourceNames[current.source]} (${current.source}), Ministério da Saúde.`;
  $('healthTopicNote').textContent = topicNotes[selected.topic];
  renderMap();
  renderDistribution();
}

function download() {
  const { rows, total, subtotal, totalCell, filtered } = tableView(visibleRows());
  const current = topic();
  const labels = ['Condição', 'Recorte', 'Categoria', 'Registros', 'Participação', 'Situação', 'Aba', 'Células'];
  const base = [current.title, dimensions[selected.dimension][0]];
  const allRows = rows.map(row => [...base, row.label, row.count, share(row, total), status(row), current.sheet.trim(), row.cells]);
  allRows.push([...base, filtered ? 'Subtotal exibido' : 'Total', subtotal, PERCENT.format(subtotal / total), '', current.sheet.trim(), totalCell]);
  const csv = '﻿' + [labels, ...allRows].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `gat1-${selected.topic}-${selected.dimension}${filtered ? '-filtrado' : ''}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getJson(file) {
  const response = await fetch(`assets/${file}.json`);
  if (!response.ok) throw new Error(file);
  return response.json();
}

async function start() {
  mountTheme();
  [data, geometry] = await Promise.all([getJson('dados-saude'), getJson('mapa-saude')]);
  $('healthTopics').innerHTML = Object.entries(data.topics).map(([key, entry]) =>
    `<button type="button" data-topic="${key}" style="--topic-accent:${entry.colors[4]};--topic-soft:${entry.colors[0]}">
      <strong>${escape(entry.title)}</strong><span>${entry.cid ? `${entry.cid} · ` : ''}${entry.source}</span>
      <b>${format(entry.total)}</b><small>${escape(entry.indicator)}</small></button>`).join('');
  $('healthTopics').addEventListener('click', event => {
    const button = event.target.closest('[data-topic]');
    if (button && selected.topic !== button.dataset.topic) {
      selected.topic = button.dataset.topic;
      selected.categories.clear();
      if (!topic().distributions[selected.dimension]) selected.dimension = 'ano';
      renderTopic();
    }
  });
  $('healthDimensions').addEventListener('click', event => {
    const button = event.target.closest('[data-dimension]');
    if (button && button.dataset.dimension !== selected.dimension) {
      changeDimension(button.dataset.dimension);
      renderDistribution();
    }
  });
  for (const [id, property] of [['healthOrder', 'order'], ['healthMeasure', 'measure'], ['healthPeriodStatus', 'periodStatus']]) {
    $(id).addEventListener('change', event => {
      selected[property] = event.target.value;
      if (property === 'periodStatus') {
        const keys = new Set(visibleRows().map(row => row.cells));
        for (const key of selected.categories) if (!keys.has(key)) selected.categories.delete(key);
      }
      renderDistribution();
    });
  }
  $('healthBars').addEventListener('click', event => {
    const button = event.target.closest('[data-health-category]');
    if (!button) return;
    toggleCategory(button.dataset.healthCategory);
    renderSelection();
  });
  $('healthClear').addEventListener('click', () => {
    selected.categories.clear();
    renderSelection();
    $('healthBars').querySelector('[data-health-category]')?.focus({ preventScroll: true });
  });
  for (const id of ['healthMap', 'healthRegions']) {
    $(id).addEventListener('click', event => {
      const region = event.target.closest('[data-region]');
      if (region) selectRegion(region.dataset.region);
    });
  }
  $('healthMap').addEventListener('keydown', event => {
    if (!event.target.dataset.region || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    selectRegion(event.target.dataset.region);
  });
  $('healthCsv').addEventListener('click', download);
  renderTopic();
  $('healthStatus').hidden = true;
  $('healthContent').hidden = false;
}

start().catch(error => {
  $('healthStatus').textContent = 'Não foi possível carregar os indicadores de saúde. Recarregue a página e tente novamente.';
  console.error(error);
});
