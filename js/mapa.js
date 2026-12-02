import { byId as $, escapeHtml as escape } from './ui.js';
import { isNumber } from './graficos.js';

const LABELS = {
  goiania: { dx: -15, dy: -12, anchor: 'end' }, luziania: { dx: 15, dy: -7 },
  posse: { dx: 15, dy: 0 }, 'sao-miguel': { dx: -14, dy: -14, anchor: 'end' },
  catalao: { dx: 15, dy: 4 }, mineiros: { dx: -14, dy: 0, anchor: 'end' }, 'rio-verde': { dx: -5, dy: 26, anchor: 'middle' },
};

const STEPS = 5;        // classes da escala do mapa
const MAX_ZOOM = 12;    // enquadramento mais fechado = Goiás inteiro ÷ 12
const ZOOM_STEP = 1.6;  // fator dos botões + e −
const DRAG_THRESHOLD = 6;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const tint = index => Math.round(18 + index * 82 / (STEPS - 1));
const eventClasses = ['described', 'limited'];
const droughtClasses = ['advance', 'retreat', 'mixed', 'stable', 'other'];
const legendDescriptions = {
  Chuva: 'As cores mais escuras indicam maior volume de chuva somado no mês. As faixas em milímetros são as mesmas em todos os meses.',
  Umidade: 'A cor indica a média mensal da umidade relativa. Use Baixa umidade para consultar a contagem de dias abaixo do limiar da planilha.',
  'Baixa umidade': 'As cores mais escuras indicam mais dias com umidade relativa média diária abaixo de 40%, conforme o critério da planilha.',
  Queimadas: 'A cor representa o valor da coluna de média da planilha. O cálculo e a unidade estão em aberto.',
  Eventos: 'As cores agrupam as descrições do mês. Dados limitados indica que a fonte registrou uma ressalva de qualidade.',
  Seca: 'As cores resumem a mudança descrita no boletim para Goiás. Avanço indica agravamento, recuo indica atenuação e estabilidade indica manutenção do quadro.',
};

function swatch(label, color, pattern = '') {
  return `<li><i class="${pattern}"${color ? ` style="--swatch:${color}"` : ''} aria-hidden="true"></i><span>${escape(label)}</span></li>`;
}

export function mountMap(geometry, cities, selectCity, selectRegion) {
  const svg = $('map');
  const stage = $('mapStage');
  const overview = [0, 0, geometry.width, geometry.height];
  const markers = Object.entries(geometry.municipalities).map(([id, item]) => {
    const [x, y] = item.position;
    const { dx, dy, anchor = 'start' } = LABELS[id];
    return `<g class="marker" role="button" tabindex="0" data-map-city="${id}" aria-label="Selecionar ${escape(cities[id].name)}" aria-pressed="false">
      <title></title><path class="municipal-fill" d="${escape(item.path)}" fill-rule="evenodd"></path>
      <g transform="translate(${x} ${y})"><g class="marker-symbols">
        <circle class="hit" r="16"></circle>
        <line x2="${dx}" y2="${dy - 3}"></line>
        <text x="${dx}" y="${dy}" text-anchor="${anchor}" dominant-baseline="middle">${escape(cities[id].name)}</text>
        <text class="marker-reading" x="${dx}" y="${dy + 14}" text-anchor="${anchor}" dominant-baseline="middle" aria-hidden="true"></text>
      </g></g>
    </g>`;
  });
  svg.setAttribute('viewBox', overview.join(' '));
  svg.style.aspectRatio = `${geometry.width} / ${geometry.height}`;
  svg.innerHTML = `<title id="mapSvgTitle">Municípios do painel em Goiás</title>
    <defs><pattern id="mapGap" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0v5" stroke="currentColor" stroke-width="1.1" opacity=".7"/></pattern></defs>
    <path class="map-shadow" d="${escape(geometry.state)}" fill-rule="evenodd"></path>
    <path class="map-base" d="${escape(geometry.state)}" fill-rule="evenodd"></path>
    <path class="state-selection-outline" d="${escape(geometry.state)}" aria-hidden="true"></path>
    <path class="map-mesh" d="${escape(geometry.mesh)}"></path>
    <g class="municipal-group">${markers.join('')}</g>
    <g class="map-north" transform="translate(536 68)" aria-hidden="true"><path d="M0 11 5 -2 10 11 5 7Z"></path><text x="5" y="-9" text-anchor="middle">N</text></g>`;

  const groups = new Map([...svg.querySelectorAll('[data-map-city]')].map(marker => [marker.dataset.mapCity, marker]));
  const anchors = [...svg.querySelectorAll('.marker-symbols')];
  const hatch = $('mapGap');
  const preview = $('mapPreview');
  const stamp = $('mapDate');
  const regionList = $('mapRegions');
  const regions = [...new Set(Object.values(cities).map(city => city.region))];
  regionList.innerHTML = ['', ...regions].map(region =>
    `<button type="button" data-climate-region="${escape(region)}" aria-controls="map mapRanking" aria-pressed="false">${escape(region || 'Todas')}</button>`).join('');
  regionList.addEventListener('click', event => {
    const button = event.target.closest('[data-climate-region]');
    if (button) selectRegion(button.dataset.climateRegion);
  });
  const zoomIn = $('mapZoomIn');
  const zoomOut = $('mapZoomOut');
  const reset = $('mapResetView');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const pointers = new Map();
  let camera = overview;
  let destination = overview;
  let cameraKey = null;
  let cameraFrame = null;
  let hovered, focused, lastReading, effectKey;
  let pinch = null;
  let drag = null;
  let dragged = false;
  let hintCount = 0;
  let hintTimer;

  /* ---------- Câmera ---------- */

  // Quantos pixels da tela cabem em uma unidade do SVG (viewBox com "meet").
  function pixelScale(bounds = camera) {
    const { width, height } = svg.getBoundingClientRect();
    return width && height ? Math.min(width / bounds[2], height / bounds[3]) : 1;
  }

  function toSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const scale = pixelScale();
    const left = (rect.width - camera[2] * scale) / 2;
    const top = (rect.height - camera[3] * scale) / 2;
    return [camera[0] + (clientX - rect.left - left) / scale, camera[1] + (clientY - rect.top - top) / scale];
  }

  // Rótulos, áreas de toque e hachura mantêm o tamanho em pixels ao ampliar.
  function syncScale() {
    const scale = pixelScale();
    const inverse = 1 / scale;
    for (const anchor of anchors) anchor.setAttribute('transform', `scale(${inverse})`);
    hatch.setAttribute('patternTransform', `rotate(38) scale(${inverse})`);
    const crowded = scale < .72 && camera[2] > geometry.width * .85;
    svg.classList.toggle('map-labels-minimal', crowded);
  }

  function syncTools() {
    const whole = camera[2] >= geometry.width - .5;
    zoomOut.disabled = whole;
    zoomIn.disabled = camera[2] <= geometry.width / MAX_ZOOM + .5;
    svg.classList.toggle('map-pannable', !whole);
    svg.style.touchAction = whole ? '' : 'none';
  }

  function drawCamera(bounds) {
    camera = bounds;
    svg.setAttribute('viewBox', bounds.join(' '));
    syncScale();
    syncTools();
  }

  function flyTo(target, immediate = false, duration = 460) {
    cancelAnimationFrame(cameraFrame);
    cameraFrame = null;
    destination = target;
    if (immediate || reducedMotion.matches) {
      drawCamera(target);
      return;
    }
    const from = camera;
    const started = performance.now();
    function advance(now) {
      const portion = Math.min(1, Math.max(0, (now - started) / duration));
      const eased = 1 - (1 - portion) ** 3;
      drawCamera(portion === 1 ? target : from.map((value, i) => value + (target[i] - value) * eased));
      cameraFrame = portion < 1 ? requestAnimationFrame(advance) : null;
    }
    cameraFrame = requestAnimationFrame(advance);
  }

  function place(x, y, width, animate) {
    const height = width * geometry.height / geometry.width;
    const next = [clamp(x, 0, geometry.width - width), clamp(y, 0, geometry.height - height), width, height];
    if (animate) flyTo(next, false, 260);
    else {
      cancelAnimationFrame(cameraFrame);
      cameraFrame = null;
      destination = next;
      drawCamera(next);
    }
  }

  function zoomBy(factor, focus, animate = true) {
    const [x, y, width, height] = camera;
    const target = clamp(width / factor, geometry.width / MAX_ZOOM, geometry.width);
    const ratio = target / width;
    const [fx, fy] = focus ?? [x + width / 2, y + height / 2];
    place(fx - (fx - x) * ratio, fy - (fy - y) * ratio, target, animate);
  }

  function panBy(dx, dy) {
    const scale = pixelScale();
    place(camera[0] - dx / scale, camera[1] - dy / scale, camera[2], false);
  }

  function moveCamera(id, region, regionalEntries) {
    const targetKey = id ?? (region ? `region:${region}` : null);
    if (targetKey === cameraKey) return;
    cameraKey = targetKey;
    let target = overview;
    if (id || region) {
      const ids = id ? [id] : regionalEntries.map(entry => entry.id);
      const boundaries = ids.map(key => groups.get(key).querySelector('.municipal-fill').getBBox());
      const x = Math.min(...boundaries.map(box => box.x));
      const y = Math.min(...boundaries.map(box => box.y));
      const width = Math.max(...boundaries.map(box => box.x + box.width)) - x;
      const height = Math.max(...boundaries.map(box => box.y + box.height)) - y;
      const ratio = geometry.width / geometry.height;
      const frameWidth = Math.min(geometry.width, Math.max(100, 1.62 * width, 1.62 * height * ratio));
      const frameHeight = frameWidth / ratio;
      target = [
        clamp(x + (width - frameWidth) / 2, 0, geometry.width - frameWidth),
        clamp(y + (height - frameHeight) / 2, 0, geometry.height - frameHeight),
        frameWidth, frameHeight,
      ];
    }
    $('mapViewStatus').textContent = id ? `Mapa aproximado em ${cities[id].name}.` :
      region ? `Mostrando os municípios da região ${region}.` : 'Mapa enquadrado em Goiás inteiro.';
    flyTo(target);
  }

  const hint = document.createElement('p');
  hint.className = 'map-hint';
  hint.setAttribute('aria-hidden', 'true');
  stage.append(hint);

  function showHint() {
    if (hintCount >= 3) return;
    hintCount += 1;
    const key = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
    hint.textContent = `Use ${key} + rolagem para ampliar o mapa`;
    hint.classList.add('is-visible');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('is-visible'), 1500);
  }

  new ResizeObserver(syncScale).observe(svg);
  syncScale();
  syncTools();

  reducedMotion.addEventListener('change', event => {
    if (event.matches) {
      for (const animation of [...stamp.getAnimations(), ...svg.getAnimations({ subtree: true })]) animation.cancel();
      if (cameraFrame !== null) {
        cancelAnimationFrame(cameraFrame);
        cameraFrame = null;
        drawCamera(destination);
      }
    }
  });

  /* ---------- Leitura em destaque (canto do mapa) ---------- */

  function showPreview() {
    if (!lastReading) return;
    const { statewide, city, mapFocus, region, entries, regionalEntries, selected, display } = lastReading;
    const inspected = hovered || focused || mapFocus;
    const id = inspected || city;
    const entry = statewide ? selected : entries.find(item => item.id === id);
    const showState = !statewide && !inspected;
    const place = statewide ? 'Estado de Goiás' : showState ? (region ? `Região ${region}` : 'Estado de Goiás') : cities[id].name;
    const context = statewide ? 'Monitor de Secas' : showState ? 'Municípios da planilha' : `Região ${cities[id].region}`;
    const invite = statewide || showState ? '' : entry.value === null
      ? '<small>Sem dados neste mês</small>'
      : hovered && hovered !== mapFocus ? '<small>Clique para ampliar</small>' : '';
    const present = regionalEntries.filter(item => item.value !== null).length;
    const label = showState ? (present ? `${present} de ${regionalEntries.length} com dados` : 'Sem dados') : display(entry.value);
    preview.innerHTML = `<div><strong>${escape(place)}</strong><span>${escape(context)}</span>${invite}</div>
      <p>${escape(label)}</p>`;
  }

  /* ---------- Seleção ---------- */

  function choose(id) {
    if (groups.get(id).getAttribute('aria-disabled') === 'true') return;
    cameraKey = null; // força o reenquadramento mesmo se o município já estava em foco
    selectCity(id);
  }

  for (const [id, marker] of groups) {
    marker.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = id;
      showPreview();
    });
    marker.addEventListener('pointerleave', () => {
      if (hovered === id) hovered = null;
      showPreview();
    });
    marker.addEventListener('focus', () => { focused = id; showPreview(); });
    marker.addEventListener('blur', () => { focused = null; showPreview(); });
  }

  svg.addEventListener('click', event => {
    if (dragged) {
      dragged = false;
      return;
    }
    const marker = event.target.closest('[data-map-city]');
    if (marker) choose(marker.dataset.mapCity);
  });
  svg.addEventListener('dblclick', event => {
    if (event.target.closest('[data-map-city]')) return;
    zoomBy(2, toSvg(event.clientX, event.clientY));
  });
  $('mapRanking').addEventListener('click', event => {
    const button = event.target.closest('[data-rank-city]');
    if (button) choose(button.dataset.rankCity);
  });

  /* ---------- Zoom, arrastar e atalhos ---------- */

  zoomIn.addEventListener('click', () => zoomBy(ZOOM_STEP));
  zoomOut.addEventListener('click', () => zoomBy(1 / ZOOM_STEP));
  reset.addEventListener('click', () => {
    cameraKey = null;
    $('mapViewStatus').textContent = 'Mapa enquadrado em Goiás inteiro.';
    flyTo(overview);
  });

  svg.addEventListener('wheel', event => {
    if (!(event.ctrlKey || event.metaKey)) {
      showHint();
      return;
    }
    event.preventDefault();
    const speed = event.deltaMode === 1 ? .05 : .0022;
    zoomBy(Math.exp(-event.deltaY * speed), toSvg(event.clientX, event.clientY), false);
  }, { passive: false });

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  svg.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragged = false;
    if (pointers.size === 1) drag = { x: event.clientX, y: event.clientY, active: false };
    if (pointers.size === 2) {
      pinch = pinchState();
      drag = null;
    }
  });

  svg.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && pinch) {
      const now = pinchState();
      if (pinch.distance) zoomBy(now.distance / pinch.distance, toSvg(now.x, now.y), false);
      panBy(now.x - pinch.x, now.y - pinch.y);
      pinch = now;
      dragged = true;
      return;
    }
    if (!drag || camera[2] >= geometry.width - .5) return;
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_THRESHOLD) return;
      drag.active = true;
      svg.setPointerCapture(event.pointerId);
      svg.classList.add('map-dragging');
    }
    dragged = true;
    panBy(event.clientX - previous.x, event.clientY - previous.y);
  });

  function release(event) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) {
      drag = null;
      svg.classList.remove('map-dragging');
      if (dragged) setTimeout(() => { dragged = false; }, 60);
    }
  }
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);
  svg.addEventListener('lostpointercapture', release);
  svg.addEventListener('pointerleave', event => {
    if (!svg.hasPointerCapture(event.pointerId)) release(event);
  });

  svg.addEventListener('keydown', event => {
    if (event.target.dataset.mapCity && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      choose(event.target.dataset.mapCity);
      return;
    }
    const pan = { ArrowLeft: [100, 0], ArrowRight: [-100, 0], ArrowUp: [0, 100], ArrowDown: [0, -100] }[event.key];
    if (pan && camera[2] < geometry.width - .5) {
      event.preventDefault();
      panBy(...pan);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomBy(1 / ZOOM_STEP);
    } else if (event.key === '0' || event.key === 'Escape') {
      reset.click();
    }
  });

  /* ---------- Desenho ---------- */

  let legendKey;
  return function draw({ scope, city, mapFocus, region, entries, selected, maximum, tone, display, categories, numeric, date, metric, classes }) {
    const statewide = scope === 'state';
    const entersStatewide = statewide && !lastReading?.statewide;
    const regionalEntries = region ? entries.filter(entry => cities[entry.id].region === region) : entries;
    const key = `${date}/${metric}/${city}`;
    const changed = key !== effectKey;
    const animate = changed && !reducedMotion.matches;
    effectKey = key;
    lastReading = { statewide, city, mapFocus, region, entries, regionalEntries, selected, display };
    $('mapRegionControls').hidden = statewide;
    for (const button of regionList.children) {
      button.setAttribute('aria-pressed', String(button.dataset.climateRegion === region));
    }
    svg.classList.toggle('map-state-only', statewide);
    svg.classList.toggle('map-region-only', Boolean(region) && !statewide);
    for (const [id, node] of groups) {
      const outside = Boolean(region && cities[id].region !== region);
      node.classList.toggle('map-region-context', outside);
      if (outside && hovered === id) hovered = null;
      if (outside && focused === id) focused = null;
    }
    svg.classList.toggle('map-zoomed', Boolean(mapFocus));
    svg.classList.toggle('map-state-selected', !mapFocus && !region);
    reset.setAttribute('aria-pressed', String(!mapFocus && !region));
    svg.querySelector('.municipal-group').classList.toggle('map-group-hidden', statewide);
    $('mapComparison').hidden = statewide;
    $('map-title').textContent = statewide ? 'Goiás · escala estadual' : mapFocus ? cities[mapFocus].name : region ? `Região ${region}` : 'Mapa de Goiás';
    $('mapSvgTitle').textContent = mapFocus ? `${cities[mapFocus].name} e arredores` : region ? `Municípios da região ${region} em Goiás` : 'Mapa de Goiás';
    if (entersStatewide) {
      cameraKey = null;
      flyTo(overview, true);
    } else {
      moveCamera(mapFocus, region, regionalEntries);
    }
    $('mapMetric').textContent = metric;
    stamp.textContent = date;
    $('mapScope').textContent = statewide ? 'Classificação estadual' : `${regionalEntries.filter(entry => entry.value !== null).length} de ${regionalEntries.length} municípios com registro`;
    showPreview();
    if (changed) stamp.getAnimations().forEach(animation => animation.cancel());
    if (animate) {
      stamp.animate([{ opacity: .55, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    }

    const hasNumeric = numeric && maximum > 0;
    const classOf = value => classes
      ? classes.bounds.filter(edge => edge === 0 ? value > edge : value >= edge).length
      : hasNumeric ? Math.min(STEPS - 1, Math.floor(value / maximum * STEPS)) : 0;
    const measurementColor = index => classes?.colors[index] ?? `color-mix(in srgb, ${tone} ${tint(index)}%, var(--map-ramp-base))`;
    const currentLegend = metric + '/' + Boolean(region);
    if (currentLegend !== legendKey) {
      legendKey = currentLegend;
      let labels;
      if (classes) labels = classes.labels.map((label, index) => swatch(label, measurementColor(index)));
      else if (hasNumeric) labels = Array.from({ length: STEPS }, (_, i) => {
        const start = display(maximum * i / STEPS);
        const end = display(maximum * (i + 1) / STEPS);
        return swatch(`${start} a ${i === STEPS - 1 ? '' : '<'}${end}`, measurementColor(i));
      });
      else labels = (statewide ? droughtClasses : eventClasses).map(key => swatch(...categories[key]));
      $('mapLegendTitle').textContent = classes ? `${classes.title} · ${classes.unit}` :
        statewide ? 'Mudança relatada no boletim de seca' : hasNumeric ? 'Valor informado na planilha' : 'Situação do registro';
      $('mapLegend').innerHTML = labels.join('') + swatch('Sem dados', '', 'legend-gap') +
        (statewide || region ? '' : swatch('Fora do levantamento', '', 'legend-outside'));
      $('mapLegendNote').textContent = legendDescriptions[metric];
      const terms = statewide
        ? [['Sem dados', 'Mês sem boletim estadual utilizável na planilha.'], ['Avanço e recuo', 'Áreas com agravamento e áreas com atenuação no mesmo boletim.']]
        : [['Sem dados', 'Município estudado sem valor utilizável no mês.'], ['Fora do levantamento', 'Município que não integra a amostra de sete cidades.'], ['Regiões', 'Os nomes identificam os grupos de municípios da planilha.']];
      if (region) terms.splice(1, 1);
      if (hasNumeric && !statewide) terms.unshift(['Zero', 'Valor registrado na planilha.']);
      $('mapLegendTerms').innerHTML = terms.map(([label, meaning]) =>
        `<div><dt>${escape(label)}</dt><dd>${escape(meaning)}</dd></div>`).join('');
    }
    if (statewide) {
      svg.style.setProperty('--state-fill', categories[selected.category]?.[1] ?? 'url(#mapGap)');
      return;
    }

    const focus = document.activeElement?.dataset?.rankCity;
    $('mapCompareTitle').textContent = region ? `Municípios no mês · ${region}` : 'Municípios no mês';
    const ranking = [...regionalEntries].sort((a, b) => {
      if (isNumber(a.value) && isNumber(b.value)) return b.value - a.value;
      return Number(a.value === null) - Number(b.value === null);
    });

    $('mapRanking').innerHTML = ranking.map(entry => {
      const value = entry.value === null ? 'Sem dados' : isNumber(entry.value) ? display(entry.value) : 'Com registro';
      const fill = isNumber(entry.value) && hasNumeric ? entry.value / maximum * 100 : 0;
      return `<button type="button" data-rank-city="${entry.id}" aria-pressed="${entry.id === mapFocus}"${entry.value === null ? ' class="unavailable" disabled title="Sem valor disponível neste mês"' : ''}><span>${escape(cities[entry.id].name)}</span><strong>${escape(value)}</strong><i aria-hidden="true" style="--fill:${fill}%"></i></button>`;
    }).join('');
    if (focus) $('mapRanking').querySelector(`[data-rank-city="${focus}"]`)?.focus({ preventScroll: true });

    for (const entry of entries) {
      const node = groups.get(entry.id);
      const measured = isNumber(entry.value);
      const available = entry.value !== null;
      const fill = !available ? 'url(#mapGap)'
        : measured ? measurementColor(classOf(entry.value))
          : categories[entry.category]?.[1] ?? '#b5d8c1';
      node.setAttribute('aria-pressed', String(entry.id === mapFocus));
      node.classList.toggle('map-reference', !mapFocus && entry.id === city);
      const outsideRegion = Boolean(region && cities[entry.id].region !== region);
      const outsideFocus = outsideRegion || (mapFocus && mapFocus !== entry.id);
      node.tabIndex = outsideFocus || !available ? -1 : 0;
      node.setAttribute('aria-disabled', String(!available));
      if (outsideFocus) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
      node.classList.toggle('map-marker-missing', !available);
      node.classList.toggle('map-region-match', Boolean(region && cities[entry.id].region === region));
      node.style.setProperty('--city-fill', fill);
      const reading = !available ? 'Sem dados' : measured ? display(entry.value) : 'Registro';
      node.querySelector('.marker-reading').textContent = `${cities[entry.id].region} · ${reading}`;
      const summary = `${cities[entry.id].name} · Região ${cities[entry.id].region} · ${display(entry.value)}`;
      node.querySelector('title').textContent = summary;
      node.setAttribute('aria-label', `${summary}${available ? '. Selecionar município.' : ''}`);
    }
  };
}
