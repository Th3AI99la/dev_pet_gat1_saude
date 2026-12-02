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
const selected = { topic: 'falciforme', dimension: 'ano', region: null };
let data, geometry;

const topic = () => data.topics[selected.topic];
const distribution = () => topic().distributions[selected.dimension];
const status = row => data.periodStatus[row.year] ?? '';
const regionRows = () => topic().distributions.macro.rows.filter(row => row.code);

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
  updateRegion();
}

function updateRegion() {
  const row = regionRows().find(entry => entry.code === selected.region);
  for (const element of document.querySelectorAll('[data-region]')) {
    element.setAttribute('aria-pressed', String(element.dataset.region === selected.region));
  }
  $('healthMapDetail').textContent = row
    ? `${row.label} · ${format(row.count)} registros · ${share(row, topic().total)} do total estadual.`
    : 'Selecione uma macrorregião para ver sua participação no total estadual.';
}

function selectRegion(code) {
  selected.region = selected.region === code ? null : code;
  updateRegion();
}

function renderDistribution() {
  const { rows, total, totalCell } = distribution();
  const [title, note] = dimensions[selected.dimension];
  const max = Math.max(1, ...rows.map(row => row.count));
  $('healthChartNote').textContent = note;
  $('healthCaption').textContent = `${topic().title} por ${title.toLowerCase()} · ${data.period}`;
  for (const button of $('healthDimensions').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.dimension === selected.dimension));
  }
  $('healthBars').innerHTML = `<ol aria-label="${escape(title)}">${rows.map(row => {
    const datumStatus = status(row);
    return `<li class="health-bar${datumStatus ? ' provisional' : ''}">
      <span>${escape(row.label)}${datumStatus ? `<small>${escape(datumStatus)}</small>` : ''}</span>
      <i aria-hidden="true" style="--bar-width:${row.count / max * 100}%"></i><strong>${format(row.count)}</strong></li>`;
  }).join('')}</ol>`;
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
  renderMap();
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
  [data, geometry] = await Promise.all([getJson('dados-saude'), getJson('mapa-saude')]);
  $('healthTopics').innerHTML = Object.entries(data.topics).map(([key, entry]) =>
    `<button type="button" data-topic="${key}" style="--topic-accent:${entry.colors[4]};--topic-soft:${entry.colors[0]}">
      <strong>${escape(entry.title)}</strong><span>${entry.cid ? `${entry.cid} · ` : ''}${entry.source}</span>
      <b>${format(entry.total)}</b><small>${escape(entry.indicator)}</small></button>`).join('');
  $('healthTopics').addEventListener('click', event => {
    const button = event.target.closest('[data-topic]');
    if (button && selected.topic !== button.dataset.topic) {
      selected.topic = button.dataset.topic;
      selected.region = null;
      if (!topic().distributions[selected.dimension]) selected.dimension = 'ano';
      renderTopic();
    }
  });
  $('healthDimensions').addEventListener('click', event => {
    const button = event.target.closest('[data-dimension]');
    if (button) {
      selected.dimension = button.dataset.dimension;
      renderDistribution();
    }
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
