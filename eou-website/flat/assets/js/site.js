'use strict';

(() => {
  document.documentElement.classList.add('js');
  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.querySelector('#primary-nav');
  function closeMenu() {
    header?.classList.remove('nav-open');
    toggle?.setAttribute('aria-expanded', 'false');
    toggle?.setAttribute('aria-label', 'Open menu');
  }
  toggle?.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    header.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header?.classList.contains('nav-open')) {
      closeMenu();
      toggle.focus();
    }
  });
  document.addEventListener('click', event => {
    if (header && !header.contains(event.target)) closeMenu();
  });
  nav?.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });
  window.matchMedia('(min-width: 1081px)').addEventListener('change', closeMenu);

  const filters = document.querySelector('[data-kinari-filters]');
  if (filters) {
    const cards = [...document.querySelectorAll('[data-region]')];
    const search = filters.elements.search;
    const region = filters.elements.region;
    const count = filters.querySelector('[data-count]');
    const empty = document.querySelector('[data-empty]');
    const filter = () => {
      const query = search.value.trim().toLowerCase();
      let visible = 0;
      cards.forEach(card => {
        const match = (region.value === 'all' || card.dataset.region === region.value)
          && card.dataset.search.includes(query);
        card.hidden = !match;
        if (match) visible += 1;
      });
      count.textContent = `${visible} regional roster${visible === 1 ? '' : 's'}`;
      empty.hidden = visible !== 0;
    };
    filters.addEventListener('submit', event => event.preventDefault());
    search.addEventListener('input', filter);
    region.addEventListener('change', filter);
  }

  document.querySelectorAll('[data-gallery-filter]').forEach(button => {
    button.addEventListener('click', () => {
      const category = button.dataset.galleryFilter;
      document.querySelectorAll('[data-gallery-filter]').forEach(item => {
        item.setAttribute('aria-pressed', String(item === button));
      });
      document.querySelectorAll('[data-category]').forEach(item => {
        item.hidden = category !== 'all' && item.dataset.category !== category;
      });
    });
  });

  const dialog = document.querySelector('.lightbox');
  const links = [...document.querySelectorAll('[data-lightbox]')];
  if (!dialog || !('showModal' in dialog) || !links.length) return;
  const image = dialog.querySelector('img');
  const caption = dialog.querySelector('#lightbox-caption');
  const original = dialog.querySelector('[data-lightbox-original]');
  let active = 0;
  let opener;
  let candidates = [];
  function display(index) {
    active = (index + candidates.length) % candidates.length;
    const link = candidates[active];
    image.src = link.href;
    image.alt = link.querySelector('img')?.alt || link.dataset.caption || '';
    caption.textContent = link.dataset.caption || image.alt;
    original.href = link.href;
    dialog.querySelector('[data-lightbox-prev]').hidden = candidates.length < 2;
    dialog.querySelector('[data-lightbox-next]').hidden = candidates.length < 2;
  }
  links.forEach(link => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      candidates = links.filter(item => !item.closest('[hidden]'));
      opener = link;
      display(candidates.indexOf(link));
      dialog.showModal();
      document.body.classList.add('lightbox-open');
    });
  });
  dialog.querySelector('.lightbox-close').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-lightbox-prev]').addEventListener('click', () => display(active - 1));
  dialog.querySelector('[data-lightbox-next]').addEventListener('click', () => display(active + 1));
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); display(active - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); display(active + 1); }
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.classList.remove('lightbox-open');
    image.removeAttribute('src');
    opener?.focus();
  });
  image.addEventListener('error', () => {
    caption.textContent = 'This image could not load. Open the original image to try again.';
  });
})();
