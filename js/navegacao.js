import { byId as $ } from './ui.js';

export function mountMenu() {
  const toggle = $('menuToggle');
  const menu = $('sideMenu');
  const backdrop = $('menuBackdrop');
  const content = document.querySelector('.dashboard-main');
  const mobile = matchMedia('(max-width: 880px)');
  const links = [...menu.querySelectorAll('a[href^="#"]')];
  const sections = links.map(link => ({ link, target: $(decodeURIComponent(link.hash.slice(1))) }));

  function open(value, returnFocus = false) {
    menu.dataset.open = String(value);
    toggle.setAttribute('aria-expanded', String(value));
    toggle.setAttribute('aria-label', value ? 'Fechar menu lateral' : 'Abrir menu lateral');
    backdrop.hidden = !value;
    menu.inert = mobile.matches && !value;
    content.inert = value;
    if (value) links[0].focus({ preventScroll: true });
    else if (returnFocus) toggle.focus();
  }
  toggle.addEventListener('click', () => open(toggle.getAttribute('aria-expanded') !== 'true'));
  backdrop.addEventListener('click', () => open(false, true));
  mobile.addEventListener('change', () => open(false));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.dataset.open === 'true') open(false, true);
  });
  for (const link of links) {
    link.addEventListener('click', () => {
      if (mobile.matches) open(false, true);
    });
  }
  function highlight() {
    const positions = sections
      .filter(({ link, target }) => !link.hidden && target?.getClientRects().length)
      .map(({ link, target }) => ({ link, top: target.getBoundingClientRect().top }));
    const reached = positions.filter(({ top }) => top <= 155);
    const latest = reached.at(-1);
    const selected = positions.find(({ link }) => link.hash === location.hash);
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    const current = selected && (selected.top === latest?.top || (atBottom && selected.top >= 0 && selected.top < window.innerHeight))
      ? selected.link
      : reached.find(({ top }) => top === latest?.top)?.link ?? positions[0]?.link;
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  let frame;
  window.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = null; highlight(); });
  }, { passive: true });
  window.addEventListener('hashchange', highlight);
  open(false);
  highlight();
}
