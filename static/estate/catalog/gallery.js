(() => {
  const dialog = document.querySelector('[data-gallery-dialog]');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const nodes = [...document.querySelectorAll('a[data-lightbox]')];
  const photo = dialog.querySelector('[data-photo]');
  const stage = dialog.querySelector('.lightbox-stage');
  const error = dialog.querySelector('[data-image-error]');
  const zoom = dialog.querySelector('[data-zoom]');
  const full = dialog.querySelector('[data-fullscreen]');
  const overlay = dialog.querySelector('[data-overlay-photo]');
  const overlayToggle = dialog.querySelector('[data-overlay-toggle]');
  const previous = dialog.querySelector('[data-prev]');
  const next = dialog.querySelector('[data-next]');
  let index = 0, trigger;

  function setZoom(on) {
    stage.dataset.zoomed = String(on);
    zoom.setAttribute('aria-pressed', String(on));
    zoom.textContent = on ? 'Zmenšit' : 'Zvětšit';
  }

  function show(n) {
    const node = nodes[n];
    if (!node) return;
    index = n;
    setZoom(false);
    error.hidden = true;
    photo.hidden = false;
    photo.alt = node.dataset.alt || '';
    photo.src = node.href;
    overlay.hidden = true;
    overlay.removeAttribute('src');
    overlayToggle.hidden = !node.dataset.overlay;
    overlayToggle.setAttribute('aria-pressed', 'false');
    dialog.querySelector('[data-caption]').textContent = node.dataset.caption;
    dialog.querySelector('[data-attribution]').textContent = [node.dataset.kind, node.dataset.credit, node.dataset.date, node.dataset.association].filter(Boolean).join(' · ');
    dialog.querySelector('[data-position]').textContent = (n + 1) + ' / ' + nodes.length;
    previous.disabled = n === 0;
    next.disabled = n + 1 === nodes.length;
  }

  nodes.forEach((node, i) => {
    node.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      trigger = node;
      show(i);
      dialog.showModal();
      dialog.querySelector('[data-close]').focus();
      window.drfTrack?.('gallery_open');
    });
    const thumbnail = node.querySelector('img');
    const onMissing = () => {
      if (!thumbnail || node.querySelector('[data-missing]')) return;
      const message = document.createElement('span');
      message.dataset.missing = '';
      message.className = 'estate-placeholder';
      message.textContent = 'Náhled se nepodařilo načíst. Otevřít obrázek';
      thumbnail.hidden = true;
      node.append(message);
    };
    thumbnail?.addEventListener('error', onMissing);
    if (thumbnail?.complete && !thumbnail.naturalWidth) onMissing();
  });
  photo.addEventListener('error', () => { photo.hidden = true; error.hidden = false; });
  dialog.querySelector('[data-retry]').addEventListener('click', () => show(index));
  overlayToggle.addEventListener('click', () => {
    const showOverlay = overlay.hidden;
    if (showOverlay) overlay.src = nodes[index].dataset.overlay;
    overlay.hidden = !showOverlay;
    overlayToggle.setAttribute('aria-pressed', String(showOverlay));
  });
  overlay.addEventListener('error', () => {
    overlay.hidden = true;
    overlayToggle.setAttribute('aria-pressed', 'false');
    dialog.querySelector('[data-attribution]').textContent += ' · Překryv hranic se nepodařilo načíst.';
  });
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  zoom.addEventListener('click', () => setZoom(stage.dataset.zoomed !== 'true'));
  full.hidden = !dialog.requestFullscreen;
  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await dialog.requestFullscreen();
    } catch { full.hidden = true; }
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  dialog.addEventListener('close', () => {
    if (document.fullscreenElement === dialog) document.exitFullscreen().catch(() => {});
    photo.removeAttribute('src');
    trigger?.focus();
  });
})();
