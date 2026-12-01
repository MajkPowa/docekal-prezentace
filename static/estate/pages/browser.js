// GitHub Pages serves the same document for every query on a given path.
// Apply that query to the public Django projections embedded in the exported page.
(() => {
  "use strict";
  const source = document.getElementById("pages-data");
  if (!source || !location.search) return;

  const params = new URLSearchParams(location.search);
  const data = JSON.parse(source.textContent);
  const folded = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const value = name => (params.get(name) || "").trim();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(label, href, className) {
    const node = element("a", label, className);
    node.href = href;
    return node;
  }

  function pageUrl(changes, anchor = "") {
    const url = new URL(location.href);
    Object.entries(changes).forEach(([key, next]) => {
      if (next === null || next === "") url.searchParams.delete(key);
      else url.searchParams.set(key, next);
    });
    url.hash = anchor;
    return url.pathname + url.search + url.hash;
  }

  function hydrateForm(form) {
    for (const control of form.elements) {
      if (control.name && params.has(control.name)) control.value = value(control.name);
    }
  }

  function resetLink(form, host, className = "text-link") {
    if (!Array.from(form.elements).some(field => field.name && value(field.name))) return;
    host.append(link("Zrušit filtry", location.pathname, className));
  }

  function paged(items, size, requested) {
    const pages = Math.max(1, Math.ceil(items.length / size));
    const parsed = Number(requested);
    const number = Number.isSafeInteger(parsed) ? Math.min(pages, Math.max(1, parsed)) : 1;
    const start = (number - 1) * size;
    return {number, pages, start, items: items.slice(start, start + size)};
  }

  function pager({page, className, label, href, summary, plain = false}) {
    if (page.pages < 2) return null;
    const nav = element("nav", undefined, className);
    nav.setAttribute("aria-label", label);
    const buttonClass = plain ? "" : "button outline";
    if (page.number > 1) nav.append(link("Předchozí", href(page.number - 1), buttonClass));
    nav.append(element("span", summary || `Strana ${page.number} z ${page.pages}`));
    if (page.number < page.pages) nav.append(link("Další", href(page.number + 1), buttonClass));
    return nav;
  }

  // Only fragments rendered by Django during export pass through this function.
  // Search terms and other URL values are never parsed as HTML.
  function fragments(rows, decorate) {
    const template = document.createElement("template");
    const result = document.createDocumentFragment();
    for (const row of rows) {
      template.innerHTML = row.html;
      if (decorate) decorate(template.content, row);
      result.append(template.content);
    }
    return result;
  }

  function catalogue() {
    const form = document.querySelector(".dc-filter");
    const heading = document.querySelector(".dc-results-head");
    hydrateForm(form);
    resetLink(form, form.querySelector(".dc-filter-actions"));
    const needle = folded(value("q"));
    const locality = folded(value("lokalita"));
    let rows = data.items.filter(item => {
      if (value("stav") && item.sale_status !== value("stav")) return false;
      if (value("typ") && item.building_type !== value("typ")) return false;
      if (value("druhKN") && item.land_type !== value("druhKN")) return false;
      if (locality && !folded(item.cadastral_area).includes(locality)) return false;
      const searchable = [item.title, item.parcel_number, item.cadastral_area, item.land_type,
        item.building_type_label, item.description].filter(Boolean).join(" ");
      return !needle || folded(searchable).includes(needle);
    });
    const sort = value("razeni");
    if (["plocha-asc", "plocha-desc", "cena-asc", "cena-desc"].includes(sort)) {
      const key = sort.startsWith("cena") ? "valuation_czk" : "area_m2";
      const direction = sort.endsWith("asc") ? 1 : -1;
      rows.sort((a, b) => {
        if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
        return direction * (Number(a[key]) - Number(b[key]));
      });
    }
    heading.querySelector("h2 span").textContent = rows.length;
    const mapLink = heading.querySelector("a");
    const mapUrl = new URL(mapLink.href);
    for (const key of ["lokalita", "stav"]) {
      if (value(key)) mapUrl.searchParams.set(key, value(key));
    }
    mapLink.href = mapUrl.href;
    const shell = heading.parentElement;
    shell.querySelectorAll(".dc-grid, .dc-pager, .dc-empty").forEach(node => node.remove());
    if (!rows.length) {
      const empty = element("div", undefined, "dc-empty");
      empty.append(element("h3", "Výběru neodpovídá žádná položka."),
        link("Zobrazit celý přehled", location.pathname, "text-link"));
      heading.after(empty);
      return;
    }
    const page = paged(rows, 18, value("strana"));
    const grid = element("div", undefined, "dc-grid");
    grid.append(fragments(page.items));
    heading.after(grid);
    const navigation = pager({page, className:"dc-pager", label:"Stránky katalogu",
      href:n => pageUrl({strana:n})});
    if (navigation) grid.after(navigation);
  }

  function replaceMedia(heading, rows, emptyText, decorate) {
    const scope = heading.parentElement;
    scope.querySelector(".gallery-grid")?.remove();
    scope.querySelectorAll(".catalog-pages, .dc-pager").forEach(node => node.remove());
    if (!rows.length) {
      const empty = element("p", emptyText);
      heading.after(empty);
      return empty;
    }
    const grid = element("div", undefined, "gallery-grid");
    grid.append(fragments(rows, decorate));
    heading.after(grid);
    return grid;
  }

  function gallery() {
    const form = document.querySelector(".inline-filters");
    hydrateForm(form);
    resetLink(form, form.querySelector(".filter-actions"));
    const category = value("kategorie");
    const target = value("objekt");
    const locality = folded(value("lokalita"));
    const matchedAssociations = new Map();
    const rows = data.items.filter(item => {
      if (category && item.kind !== category) return false;
      if (!target && !locality) return true;
      const matches = Object.entries(item.targets).filter(([id]) =>
        (!target || target === id) && (!locality || folded(data.localities[id]).includes(locality)));
      if (!matches.length) return false;
      const kinds = new Set(matches.map(([, kind]) => kind));
      const association = kinds.has("group") ? "Skupinový snímek"
        : kinds.size === 1 && kinds.has("exact") ? "Přímá vazba" : "Vazba neurčena";
      matchedAssociations.set(item.id, association);
      return true;
    });
    const heading = document.querySelector(".results-strip");
    heading.querySelector("h2 span").textContent = rows.length;
    const raw = Number(value("cursor"));
    const start = Number.isSafeInteger(raw) ? Math.max(0, raw) : 0;
    const visible = rows.slice(start, start + 24);
    const grid = replaceMedia(heading, visible, "Pro tento výběr nejsou v projektu evidované žádné obrazové podklady.", (nodes, row) => {
      if (!matchedAssociations.has(row.id)) return;
      const thumb = nodes.querySelector("[data-lightbox]");
      const association = matchedAssociations.get(row.id);
      thumb.dataset.association = association;
      nodes.querySelector(".estate-topline").textContent = thumb.dataset.kind +
        (association === "Skupinový snímek" ? " · Skupinový snímek" : "");
    });
    if (start === 0 && start + visible.length >= rows.length) return;
    const nav = element("nav", undefined, "catalog-pages");
    nav.setAttribute("aria-label", "Stránkování");
    if (start > 0) nav.append(link("Předchozí", pageUrl({cursor:Math.max(0, start - 24)}), "button outline"));
    nav.append(element("span", `${visible.length ? start + 1 : 0}–${visible.length ? start + visible.length : 0} z ${rows.length}`));
    if (start + 24 < rows.length) nav.append(link("Další", pageUrl({cursor:start + 24}), "button outline"));
    grid.after(nav);
  }

  function detailMedia() {
    const section = document.querySelector(".dc-media-section");
    if (!section || !data.items.length) return;
    const kind = value("medium");
    const rows = data.items.filter(item => !kind || item.kind === kind);
    const page = paged(rows, 12, value("strana"));
    const tabs = section.querySelector(".dc-tabs");
    for (const tab of tabs.querySelectorAll("a")) {
      const tabKind = new URL(tab.href).searchParams.get("medium") || "";
      tab.href = pageUrl({medium:tabKind, strana:null}, "dokumentace");
      if (tabKind === kind) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    const grid = replaceMedia(tabs, page.items, "K tomuto výběru není přiřazená obrazová dokumentace.");
    const navigation = pager({page, className:"dc-pager", label:"Stránky obrazové dokumentace",
      href:n => pageUrl({strana:n}, "dokumentace")});
    if (navigation) grid.after(navigation);
  }

  function mapList() {
    const form = document.querySelector(".dm-filters");
    const records = document.getElementById("dm-records");
    const all = JSON.parse(records.textContent);
    const needle = folded(value("q") || value("cislo"));
    const locality = folded(value("lokalita"));
    const statuses = ["available", "reserved", "sold"];
    const status = statuses.includes(value("stav")) ? value("stav") : "";
    const kind = ["building", "parcel"].includes(value("druh")) ? value("druh") : "";
    hydrateForm(form);
    if (!value("q") && value("cislo")) form.elements.q.value = value("cislo");
    if (status) {
      const field = element("input");
      field.type = "hidden"; field.name = "stav"; field.value = status;
      form.append(field);
    }
    if (needle || locality || status || kind) form.append(link("Zrušit filtry", location.pathname, "dm-reset"));
    const rows = all.filter(row =>
      (!kind || row.kind === kind) && (!locality || folded(row.locality) === locality) &&
      (!needle || folded(`${row.title} ${row.locality} ${row.type}`).includes(needle)));
    const filters = {q:value("q") || value("cislo"), lokalita:value("lokalita"), druh:kind, stav:status};
    function filteredUrl(changes, anchor = "") {
      const query = new URLSearchParams();
      for (const [key, val] of Object.entries({...filters, ...changes})) {
        if (val) query.set(key, val);
      }
      return location.pathname + (query.size ? "?" + query.toString() : "") + (anchor ? "#" + anchor : "");
    }
    for (const chip of document.querySelectorAll(".dm-chip")) {
      const code = new URL(chip.href).searchParams.get("stav");
      const active = code === status;
      chip.classList.toggle("is-active", active);
      if (active) chip.setAttribute("aria-current", "true");
      else chip.removeAttribute("aria-current");
      chip.href = filteredUrl({stav:active ? "" : code});
      chip.querySelector("span").textContent = rows.filter(row => row.status === code).length;
    }
    const visible = rows.filter(row => !status || row.status === status);
    records.textContent = JSON.stringify(visible);
    const selected = visible.findIndex(row => row.id === value(row.key));
    const page = paged(visible, 24, value("strana") || Math.floor(selected / 24) + 1);
    const list = document.querySelector(".dm-list");
    const column = list.parentElement;
    const parcels = visible.filter(row => row.kind === "parcel");
    column.querySelector("header p").textContent = `${parcels.length} parcel · ${visible.length - parcels.length} stavebních celků`;
    const unmapped = parcels.filter(row => !row.geometry).length;
    const historical = parcels.filter(row => row.geometry_period === "historical").length;
    document.querySelector(".dm-period-key").hidden = !historical;
    const periodCount = column.querySelector(".dm-period-count");
    periodCount.hidden = !historical;
    periodCount.textContent = `Hranice z atlasu 2026 (${parcels.length - historical - unmapped}) · Historické hranice 2025 (${historical})`;
    const warning = column.querySelector(".dm-unmapped");
    if (warning) {
      warning.hidden = unmapped === 0;
      warning.textContent = `Počet parcel bez ověřené hranice je ${unmapped}. Najdete je v seznamu.`;
    }
    list.replaceChildren();
    for (const row of page.items) {
      const item = element("li");
      const href = filteredUrl({[row.key]:row.id, strana:page.number}, "dm-detail");
      const choice = link("", href);
      choice.dataset.row = row.id;
      const locationNote = row.geometry_period === "historical" ? " · hranice 2025" : (!row.geometry && !row.pin ? " · bez polygonu" : "");
      choice.append(element("strong", row.title), element("small", row.locality + locationNote));
      if (row.status) {
        const label = element("span");
        const dot = element("i", undefined, "dm-dot " + row.status);
        dot.setAttribute("aria-hidden", "true");
        label.append(dot, document.createTextNode(row.status_label));
        choice.append(label);
      }
      item.append(choice);
      list.append(item);
    }
    if (!page.items.length) list.append(element("li", "Výběru neodpovídá žádná položka.", "dm-empty"));
    column.querySelector(".dm-pager")?.remove();
    const navigation = pager({page, className:"dm-pager", label:"Stránky seznamu", plain:true,
      summary:`${page.number} / ${page.pages}`, href:n => filteredUrl({strana:n})});
    if (navigation) list.after(navigation);
  }

  const render = {catalog:catalogue, gallery, detail:detailMedia, map:mapList}[data.kind];
  if (render) render();
})();
