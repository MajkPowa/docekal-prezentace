// Native SVG links work without this script. Enhance their map with a
// bounded camera, keyboard navigation and readable building markers.
(() => {
  const map = document.querySelector("svg[data-hero-map]");
  if (!map) return;
  const panel = map.closest("[data-tour-plan]") || map.parentElement;
  const readout = panel.querySelector("[data-map-readout]");
  const hint = readout?.textContent || "";
  const features = [...map.querySelectorAll("a[data-map-feature]")];
  const buttons = [...panel.querySelectorAll("[data-map-zoom]")];
  const original = map.viewBox.baseVal;
  const full = {x: original.x, y: original.y, w: original.width, h: original.height};
  if (!(full.w > 0 && full.h > 0)) return;
  const maxZoom = 128;
  let box = {...full};
  let current = features[0];
  let drag = null;
  let suppressClick = false;
  let hover = null;

  const layerButtons = [...panel.querySelectorAll("[data-hero-layer]")];
  const satellite = map.querySelector(".hero-map-satellite");
  const source = panel.querySelector("[data-hero-layer-source]");
  const message = panel.querySelector("[data-hero-layer-message]");
  const tour = panel.closest("[data-tour]");
  const mapLinks = [
    panel.querySelector(".hero-map-open"),
    ...[...tour.querySelectorAll("template[data-tour-slide]")].map(slide =>
      slide.content.querySelector(".tour-link")),
  ];
  let satelliteReady = false;
  let requestedLayer = "topographic";

  function layerUrl(href, layer) {
    const url = new URL(href, document.baseURI);
    if (layer === "satellite") url.searchParams.set("podklad", "snimky");
    else url.searchParams.delete("podklad");
    return url;
  }

  function chooseLayer(layer, updateUrl = false) {
    requestedLayer = layer;
    for (const button of layerButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.heroLayer === layer));
    }
    const showSatellite = layer === "satellite" && satelliteReady;
    map.dataset.basemap = showSatellite ? "satellite" : "topographic";
    source.hidden = !showSatellite;
    message.textContent = layer === "satellite" && !satelliteReady ? "Načítání satelitního snímku…" : "";
    if (layer === "satellite" && !satellite.hasAttribute("href")) {
      satellite.setAttribute("href", satellite.dataset.src);
    }
    if (updateUrl) {
      const url = layerUrl(location.href, layer);
      if (url.href !== location.href) history.replaceState(history.state, "", url);
    }
    for (const link of [...mapLinks, tour.querySelector("[data-tour-body] .tour-link")]) {
      if (link) link.href = layerUrl(link.href, layer).href;
    }
  }

  satellite.addEventListener("load", () => {
    satelliteReady = true;
    chooseLayer(requestedLayer);
  });
  satellite.addEventListener("error", () => {
    satelliteReady = false;
    satellite.removeAttribute("href");
    if (requestedLayer !== "satellite") return;
    chooseLayer("topographic", true);
    message.textContent = "Satelitní snímek se nepodařilo načíst. Zkuste přepnout podklad znovu.";
  });
  for (const button of layerButtons) {
    button.addEventListener("click", () => chooseLayer(button.dataset.heroLayer, true));
  }
  function restoreLayer() {
    chooseLayer(new URL(location.href).searchParams.get("podklad") === "snimky" ? "satellite" : "topographic");
  }
  restoreLayer();
  window.addEventListener("popstate", restoreLayer);

  const pins = [...map.querySelectorAll("[data-map-pin]")].map(anchor => {
    const point = anchor.transform.baseVal.consolidate().matrix;
    const symbol = anchor.querySelector("[data-map-symbol]");
    const offset = symbol?.transform.baseVal.consolidate()?.matrix;
    return {
      anchor, symbol, line: anchor.querySelector("line"), x: point.e, y: point.f,
      dx: offset?.e || 0, dy: offset?.f || 0,
    };
  });
  const places = [...map.querySelectorAll("[data-map-place]")].map(anchor => ({
    anchor, text: anchor.querySelector("text"),
    x: Number(anchor.dataset.mapX), y: Number(anchor.dataset.mapY),
  }));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const zoomLevel = () => full.w / box.w;
  const featureAt = target => target?.closest?.("a[data-map-feature]");

  function showFeature(feature) {
    if (!readout) return;
    const text = feature?.dataset.mapName || feature?.getAttribute("aria-label") || hint;
    if (readout.textContent !== text) readout.textContent = text;
  }

  function placeNames(matrix, frame, blocked) {
    const compact = frame.width < 450 && zoomLevel() < 2;
    const ratio = compact ? 0.85 : 1;
    const placements = [[8,-8,0],[-8,-8,1],[8,16,0],[-8,16,1],[0,-26,.5],[0,33,.5],[0,-49,.5],[0,54,.5]];
    for (const place of places) {
      place.anchor.setAttribute("transform", `translate(${place.x} ${place.y}) scale(${ratio / matrix.a})`);
      if (!place.text) continue;
      const x = place.x * matrix.a, y = place.y * matrix.d;
      const width = (place.text.getComputedTextLength() || place.text.textContent.length * 7) * ratio;
      const height = 13 * ratio;
      let chosen = null;
      for (const [dx, dy, align] of placements) {
        const left = x + dx - width * align, top = y + dy - height;
        const area = {left, top, right: left + width, bottom: top + height};
        if (area.left + matrix.e < frame.left + 2 || area.right + matrix.e > frame.right - 2 ||
            area.top + matrix.f < frame.top + 2 || area.bottom + matrix.f > frame.bottom - 2) continue;
        if (blocked.some(other => area.left < other.right + 3 && area.right > other.left - 3 &&
                                area.top < other.bottom + 3 && area.bottom > other.top - 3)) continue;
        chosen = [dx, dy, align]; blocked.push(area); break;
      }
      // On the smallest overview a label may have no space; the town point
      // stays on the map and its label returns as soon as the user zooms.
      place.text.style.visibility = !chosen && compact ? "hidden" : "";
      const [dx, dy, align] = chosen || placements[0];
      place.text.setAttribute("x", dx / ratio);
      place.text.setAttribute("y", dy / ratio);
      place.text.setAttribute("text-anchor", align === 0 ? "start" : align === 1 ? "end" : "middle");
    }
  }

  function placeSymbols() {
    const frame = map.getBoundingClientRect();
    if (!frame.width) return;
    const matrix = map.getScreenCTM();
    const scale = matrix?.a;
    if (!(scale > 0)) return;
    const occupied = [];
    for (const pin of pins) {
      pin.anchor.setAttribute("transform", `translate(${pin.x} ${pin.y}) scale(${1 / scale})`);
      if (!pin.symbol || !pin.line) continue;
      const x = pin.x * scale, y = pin.y * scale;
      const close = pins.some(other => other !== pin && Math.hypot(pin.x - other.x, pin.y - other.y) * scale < 40);
      let dx = 0, dy = 0;
      if (close) {
        // Keep a leader to the geographic anchor only while symbols collide.
        // Start with the map designer's fallback placement, then fan out if needed.
        dx = pin.dx; dy = pin.dy;
        const free = (a, b) => occupied.every(point => Math.hypot(x + a - point.x, y + b - point.y) >= 40);
        const angle = Math.atan2(dy, dx);
        for (let attempt = 0; !free(dx, dy) && attempt < 32; attempt++) {
          const radius = 30 + 18 * Math.floor(attempt / 8);
          const heading = angle + (attempt % 8) * Math.PI / 4;
          dx = radius * Math.cos(heading); dy = radius * Math.sin(heading);
        }
      }
      occupied.push({x: x + dx, y: y + dy});
      pin.symbol.setAttribute("transform", `translate(${dx} ${dy})`);
      pin.line.setAttribute("x2", dx);
      pin.line.setAttribute("y2", dy);
    }
    placeNames(matrix, frame, occupied.map(({x,y}) => ({
      left: x - 15, top: y - 15, right: x + 15, bottom: y + 15,
    })));
  }

  function draw(view) {
    const x = clamp(view.x, full.x, full.x + full.w - view.w);
    const y = clamp(view.y, full.y, full.y + full.h - view.h);
    box = {...view, x, y};
    map.setAttribute("viewBox", [x, y, box.w, box.h].join(" "));
    const zoom = zoomLevel();
    map.style.touchAction = zoom > 1 ? "pinch-zoom" : "pan-y pinch-zoom";
    map.dataset.zoomed = String(zoom > 1);
    for (const button of buttons) {
      button.disabled = button.dataset.mapZoom === "in" ? zoom >= maxZoom : zoom <= 1;
    }
    placeSymbols();
  }

  function zoomBy(factor, point = {x: box.x + box.w / 2, y: box.y + box.h / 2}) {
    const next = clamp(zoomLevel() * factor, 1, maxZoom);
    const w = full.w / next, h = full.h / next;
    draw({x: point.x - (point.x - box.x) * w / box.w,
          y: point.y - (point.y - box.y) * h / box.h, w, h});
  }

  function mapPoint(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(map.getScreenCTM().inverse());
  }

  function featureCentre(feature) {
    if (feature.hasAttribute("data-map-x") && feature.hasAttribute("data-map-y")) {
      return {x: Number(feature.dataset.mapX), y: Number(feature.dataset.mapY)};
    }
    const pin = feature.querySelector("[data-map-pin]");
    const matrix = map.getScreenCTM().inverse().multiply((pin || feature).getScreenCTM());
    if (pin) return new DOMPoint(0, 0).matrixTransform(matrix);
    const bounds = feature.getBBox();
    return new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).matrixTransform(matrix);
  }

  function keepInView(feature) {
    if (zoomLevel() <= 1) return;
    const {x, y} = featureCentre(feature);
    if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) {
      draw({...box, x: x - box.w / 2, y: y - box.h / 2});
    }
  }

  buttons.forEach(button => button.addEventListener("click", () => {
    if (button.dataset.mapZoom === "reset") draw(full);
    else zoomBy(button.dataset.mapZoom === "in" ? 2 : 0.5);
  }));
  // Regular scrolling belongs to the page. A modifier opts into map zoom.
  map.addEventListener("wheel", event => {
    if (!event.shiftKey || !event.deltaY) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.4 : 1 / 1.4, mapPoint(event));
  }, {passive: false});

  map.addEventListener("pointerdown", event => {
    suppressClick = false;
    if (zoomLevel() <= 1 || event.button !== 0 || !event.isPrimary) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, box: {...box}, scale: map.getScreenCTM().a, active: false};
  });
  map.addEventListener("dragstart", event => { if (drag) event.preventDefault(); });
  map.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.active = true;
      map.setPointerCapture(event.pointerId);
      map.dataset.dragging = "true";
    }
    draw({...drag.box, x: drag.box.x - dx / drag.scale, y: drag.box.y - dy / drag.scale});
  });
  function finishDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.active;
    drag = null;
    delete map.dataset.dragging;
    if (map.hasPointerCapture(event.pointerId)) map.releasePointerCapture(event.pointerId);
  }
  // Before the drag threshold the pointer can be released outside the SVG.
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);
  map.addEventListener("click", event => {
    if (event.detail > 0 && suppressClick) {
      event.preventDefault(); event.stopPropagation();
      suppressClick = false;
    }
  }, true);

  map.addEventListener("pointerover", event => {
    if (drag?.active) return;
    hover = featureAt(event.target);
    showFeature(hover);
  });
  map.addEventListener("pointerleave", () => {
    hover = null;
    showFeature(featureAt(document.activeElement));
  });
  if (current) {
    // One Tab enters the collection, the next leaves. Arrow keys move among
    // the native detail links; Enter and modified clicks keep browser behavior.
    map.setAttribute("tabindex", "-1");
    for (const feature of features) feature.setAttribute("tabindex", feature === current ? "0" : "-1");
  }
  map.addEventListener("focusin", event => {
    const next = featureAt(event.target);
    if (!next) return;
    current?.setAttribute("tabindex", "-1");
    current = next;
    current.setAttribute("tabindex", "0");
    showFeature(current);
    if (current.matches(":focus-visible")) keepInView(current);
  });
  map.addEventListener("focusout", () => showFeature(hover));
  map.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || !current) return;
    if (event.key === "Home") { event.preventDefault(); draw(full); return; }
    if (["+", "=", "-"].includes(event.key)) {
      event.preventDefault();
      zoomBy(event.key === "-" ? 0.5 : 2, featureCentre(current));
      return;
    }
    if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next = features[(features.indexOf(current) + step + features.length) % features.length];
    keepInView(next);
    next.focus({preventScroll: true});
  });
  draw(full);
  const controls = panel.querySelector(".hero-map-tools");
  if (controls) controls.hidden = false;
  if ("ResizeObserver" in window) new ResizeObserver(placeSymbols).observe(map);
  else window.addEventListener("resize", placeSymbols);
  document.fonts?.ready.then(placeSymbols);
})();
