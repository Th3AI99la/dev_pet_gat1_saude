import { byId as $, escapeHtml as escape, mountTheme } from './ui.js';
import { mountHealthMap } from './saude-detalhe.js';
import { mountMenu } from './navegacao.js';

const NUMBER = new Intl.NumberFormat('pt-BR');
const PERCENT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
const format = count => NUMBER.format(count);
const share = (row, total) => PERCENT.format(row.share ?? row.count / total);
const dimensions = {
  ano: ['Ano', 'As barras com hachura sinalizam dados preliminares ou parciais.'],
  mes: ['Mês', 'Cada barra soma o mesmo mês nos anos de 2018 a 2026.'],
  macro: ['Macrorregião', 'Contagens acumuladas por macrorregião de residência.'],
  idade: ['Idade da mãe', 'Contagens por faixa de idade materna. O total de nascimentos por faixa não consta da planilha.'],
};
const sourceNames = { SIM: 'Sistema de Informações sobre Mortalidade', SINASC: 'Sistema de Informações sobre Nascidos Vivos' };
const topicNotes = {
  falciforme: 'A categoria D57 está agrupada na planilha. Este levantamento não traz subtipos, diagnósticos da triagem neonatal ou pessoas que vivem com a condição.',
  fibrose: 'Os números se referem aos óbitos da categoria E84. O levantamento não informa diagnósticos ou pessoas que vivem com a condição.',
  anomalias: 'O indicador reúne nascidos vivos com anomalia registrada por residência da mãe. A planilha apresenta as anomalias em conjunto.',
};
const selected = { topic: 'falciforme', dimension: 'ano' };
let data, healthMap;

const topic = () => data.topics[selected.topic];
const distribution = () => topic().distributions[selected.dimension];
const status = row => data.periodStatus[row.year] ?? '';

function renderChart() {
  const dimension = selected.dimension;
  const rows = healthMap.chartRows(dimension, distribution().rows);
  const [title] = dimensions[dimension];
  const max = Math.max(1, ...rows.map(row => row.count ?? 0));
  $('healthChartNote').textContent = healthMap.chartNote(dimension);
  for (const button of $('healthDimensions').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.dimension === dimension));
  }
  const focus = document.activeElement?.dataset.healthCategory;
  $('healthBars').innerHTML = `<ol aria-label="${escape(title)}">${rows.map(row => {
    const datumStatus = status(row);
    const interactive = row.count !== null && (dimension === 'macro' ? Boolean(row.code) :
      dimension !== 'idade' && healthMap.temporalAvailable());
    const className = `health-bar${datumStatus ? ' provisional' : ''}${row.count === null ? ' is-missing' : ''}`;
    const fields = `<span>${escape(row.label)}${datumStatus ? `<small>${escape(datumStatus)}</small>` : ''}</span>
      <i aria-hidden="true" style="--bar-width:${(row.count ?? 0) * 100 / max}%"></i><strong>${row.count === null ? 'Sem dados' : format(row.count)}</strong>`;
    return interactive
      ? `<li><button type="button" data-health-category="${escape(row.cells)}" class="${className}" aria-controls="healthMapPanel" aria-pressed="${healthMap.chartActive(dimension, row)}">${fields}</button></li>`
      : `<li><div class="${className}">${fields}</div></li>`;
  }).join('')}</ol>`;
  if (focus) [...$('healthBars').querySelectorAll('button')].find(button => button.dataset.healthCategory === focus)?.focus({ preventScroll: true });
}

function renderDistribution() {
  renderChart();
  const { rows, total, totalCell } = distribution();
  const [title, note] = dimensions[selected.dimension];
  $('healthWorkbookScope').textContent = `${title} · ${data.period}. ${note}`;
  $('healthCaption').textContent = `${topic().title} por ${title.toLowerCase()} · ${data.period}`;
  $('healthRows').innerHTML = rows.map(row => `<tr><th scope="row">${escape(row.label)}${status(row) ? `<small>${escape(status(row))}</small>` : ''}</th>
    <td>${format(row.count)}</td><td>${share(row, total)}</td><td>${escape(row.cells)}</td></tr>`).join('');
  $('healthTotalRow').innerHTML = `<tr><th scope="row">Total</th><td>${format(total)}</td><td>100%</td><td>${escape(totalCell)}</td></tr>`;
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
  healthMap.update();
  for (const link of $('sideMenu').querySelectorAll('[data-health-overview-link]')) {
    link.hidden = $('healthOverview').hidden;
  }
  renderDistribution();
}

function download() {
  const { rows, total, totalCell } = distribution();
  const current = topic();
  const labels = ['Condição', 'Recorte', 'Categoria', 'Registros', 'Participação', 'Situação', 'Aba', 'Células'];
  const base = [current.title, dimensions[selected.dimension][0]];
  const allRows = rows.map(row => [...base, row.label, row.count, share(row, total), status(row), current.sheet.trim(), row.cells]);
  allRows.push([...base, 'Total', total, '100%', '', current.sheet.trim(), totalCell]);
  const csv = '﻿' + [labels, ...allRows].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `gat1-${selected.topic}-${selected.dimension}.csv`;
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
  const [workbook, geometry, official] = await Promise.all([
    getJson('dados-saude'), getJson('mapa-saude'), getJson('saude-detalhes').catch(() => null),
  ]);
  data = workbook;
  healthMap = mountHealthMap(official, geometry, () => selected.topic, topic, data.periodStatus, data.period, renderChart);
  $('healthTopics').innerHTML = Object.entries(data.topics).map(([key, entry]) =>
    `<button type="button" data-topic="${key}" style="--topic-accent:${entry.colors[4]};--topic-soft:${entry.colors[0]}">
      <strong>${escape(entry.title)}</strong><span>${entry.cid ? `${entry.cid} · ` : ''}${entry.source}</span>
      <b>${format(healthMap.totalFor(key) ?? entry.total)}</b><small>${escape(entry.indicator)}</small></button>`).join('');
  $('healthTopics').addEventListener('click', event => {
    const button = event.target.closest('[data-topic]');
    if (button && selected.topic !== button.dataset.topic) {
      selected.topic = button.dataset.topic;
      if (!topic().distributions[selected.dimension]) selected.dimension = 'ano';
      renderTopic();
    }
  });
  $('healthDimensions').addEventListener('click', event => {
    const button = event.target.closest('[data-dimension]');
    if (button && button.dataset.dimension !== selected.dimension) {
      selected.dimension = button.dataset.dimension;
      healthMap.chooseDimension(selected.dimension);
      renderDistribution();
    }
  });
  $('healthBars').addEventListener('click', event => {
    const button = event.target.closest('[data-health-category]');
    const row = button && distribution().rows.find(entry => entry.cells === button.dataset.healthCategory);
    if (row) healthMap.show(selected.dimension, row);
  });
  for (const id of ['healthMap', 'healthRegions']) {
    $(id).addEventListener('click', event => {
      const region = event.target.closest('[data-region]');
      if (region) healthMap.toggleArea(region.dataset.region);
    });
  }
  $('healthMap').addEventListener('keydown', event => {
    if (!event.target.dataset.region || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    healthMap.toggleArea(event.target.dataset.region);
  });
  $('healthCsv').addEventListener('click', download);
  renderTopic();
  $('healthStatus').hidden = true;
  $('healthContent').hidden = false;
  const initialSection = $(location.hash.slice(1));
  if (initialSection && $('healthContent').contains(initialSection)) initialSection.scrollIntoView({ behavior: 'instant' });
  mountMenu();
}

start().catch(error => {
  $('healthStatus').textContent = 'Não foi possível carregar os indicadores de saúde. Recarregue a página e tente novamente.';
  console.error(error);
});
