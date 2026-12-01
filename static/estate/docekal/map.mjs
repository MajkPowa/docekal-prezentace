const root = document.getElementById("docekal-map");
const state = document.getElementById("dm-state");
const detail = document.getElementById("dm-detail");
const stage = root.closest(".dm-map-stage");
const missingLocation = document.querySelector(".dm-location-missing");
const fitButton = document.querySelector(".dm-extent");
const clearButton = detail.querySelector("[data-clear]");
const basemapBar = document.querySelector(".dm-basemap-bar");
const imageryStatus = basemapBar.querySelector(".dm-imagery-status");
const imageCredit = document.querySelector(".dm-image-credit");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const digits = new Intl.NumberFormat("cs-CZ", {maximumFractionDigits: 2});
const theme = getComputedStyle(root);
const statusPaint = (suffix = "") => [
  "match", ["get", "status"],
  ...["available", "reserved", "sold"].flatMap(status => [
    status, theme.getPropertyValue(`--status-${status}${suffix}`).trim()
  ]),
  "#797983"
];
const statusColor = statusPaint();
const strokeColor = statusPaint("-stroke");
const collection = features => ({type:"FeatureCollection", features});
const baseColors = {grass:"#ebe3d5",forest:"#d7ccbd",water:"#c3d0df",road:"#fffcf6",footprint:"#bfb5aa"};
let map, library, ready = false;
let rows, records;
const imageBounds = [15.153,49.127,15.296,49.188];
const imageCorners = [[15.153,49.188],[15.296,49.188],[15.296,49.127],[15.153,49.127]];
const orthoTiles = "https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=0&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&STYLES=";
const orthoZoom = 15;
let requestedBasemap = new URLSearchParams(location.search).get("podklad") === "snimky" ? "imagery" : "topo";
let satelliteReady = false, orthoReady = false, orthoFailed = false;

function layerLinks() {
  const imagery = requestedBasemap === "imagery";
  const field = document.querySelector('.dm-filters [name="podklad"]');
  field.value = "snimky";
  field.disabled = !imagery;
  for (const link of document.querySelectorAll(".dm-legend a, .dm-pager a, .dm-reset, .dm-list [data-row]")) {
    const url = new URL(link.href);
    if (imagery) url.searchParams.set("podklad","snimky");
    else url.searchParams.delete("podklad");
    link.href = url.href;
  }
}

function updateOrtho() {
  const imagery = root.dataset.activeBasemap === "imagery";
  const bounds = map.getBounds();
  const intersects = bounds.getEast() >= imageBounds[0] && bounds.getWest() <= imageBounds[2]
    && bounds.getNorth() >= imageBounds[1] && bounds.getSouth() <= imageBounds[3];
  const detailed = imagery && intersects && map.getZoom() >= orthoZoom;
  if (detailed && !orthoFailed && !map.getSource("ortho-detail")) {
    map.addSource("ortho-detail", {type:"raster",tiles:[orthoTiles],bounds:imageBounds,
      minzoom:orthoZoom, maxzoom:20, tileSize:256});
    map.addLayer({id:"ortho-detail",type:"raster",source:"ortho-detail",minzoom:orthoZoom,
      paint:{"raster-fade-duration":0}}, "boundaries");
  }
  if (map.getLayer("ortho-detail")) {
    map.setLayoutProperty("ortho-detail","visibility",detailed && !orthoFailed ? "visible" : "none");
  }
  const showingOrtho = detailed && orthoReady && !orthoFailed;
  imageCredit.querySelector("[data-ortho-credit]").hidden = !showingOrtho;
  root.dataset.activeImageSource = imagery && intersects ? (showingOrtho ? "ortho" : "satellite") : "";
  if (imagery) {
    imageryStatus.textContent = !intersects ? "Mimo rozsah družicového snímku. Zobrazen je topografický podklad."
      : !detailed ? "Družicový snímek Sentinel-2"
      : orthoFailed ? "Letecký detail je nedostupný. Zobrazen je družicový snímek Sentinel-2."
      : showingOrtho ? "Letecký detail ČÚZK" : "Načítá se letecký detail ČÚZK.";
  }
}

function showBasemap() {
  const imagery = requestedBasemap === "imagery" && satelliteReady;
  root.dataset.activeBasemap = imagery ? "imagery" : "topo";
  for (const button of basemapBar.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.dmBasemap === root.dataset.activeBasemap));
  }
  if (map.getLayer("satellite")) map.setLayoutProperty("satellite","visibility",imagery ? "visible" : "none");
  map.setPaintProperty("areas","fill-opacity", imagery ? .18 : .66);
  const outline = imagery ? ["match",["get","status"],"available","#c5eafb","reserved","#ffd591","sold","#e6dce5","#faf6ed"] : strokeColor;
  for (const layer of ["edges","historical-edges"]) map.setPaintProperty(layer,"line-color",outline);
  map.setPaintProperty("selection","line-color",imagery ? "#ff8c56" : "#af391e");
  map.setPaintProperty("hover","line-color",imagery ? "#fff6dc" : "#293956");
  imageCredit.hidden = !imagery;
  imageryStatus.textContent = requestedBasemap === "imagery" && !satelliteReady ? "Načítá se družicový snímek." : "";
  updateOrtho();
}

function selectBasemap(mode, share = false) {
  requestedBasemap = mode;
  if (share) {
    const url = new URL(location.href);
    if (mode === "imagery") url.searchParams.set("podklad","snimky");
    else url.searchParams.delete("podklad");
    history.replaceState(history.state,"",url);
  }
  layerLinks();
  if (!ready) return;
  if (mode === "imagery" && !map.getSource("satellite")) {
    map.addSource("satellite", {type:"image", url:root.dataset.satelliteImage, coordinates:imageCorners});
    map.addLayer({id:"satellite",type:"raster",source:"satellite",layout:{visibility:"none"},
      paint:{"raster-fade-duration":0}}, "boundaries");
  }
  if (mode === "topo" && orthoFailed) {
    if (map.getLayer("ortho-detail")) map.removeLayer("ortho-detail");
    if (map.getSource("ortho-detail")) map.removeSource("ortho-detail");
    orthoFailed = false;
    orthoReady = false;
  }
  showBasemap();
}

function readRecords() {
  if (records) return;
  rows = JSON.parse(document.getElementById("dm-records").textContent);
  records = new Map(rows.map(row => [row.id, row]));
}

function feature(row, geometry) {
  return {type:"Feature", geometry, properties:{id:row.id, status:row.status, kind:row.kind, period:row.geometry_period}};
}

function style() {
  const areas = collection(rows.filter(row => row.geometry).map(row => feature(row, row.geometry)));
  const pins = collection(rows.filter(row => row.pin).map(row => feature(row, {type:"Point", coordinates:row.pin})));
  const layers = [{id:"paper",type:"background",paint:{"background-color":"#f1ece2"}}];
  for (const [layer,color] of Object.entries(baseColors)) {
    layers.push({id:"base-"+layer, type:"fill", source:"background", filter:["==",["get","layer"],layer],
      paint:{"fill-color":color}});
  }
  layers.push(
    {id:"boundaries", type:"line", source:"background", filter:["==",["get","layer"],"boundary"],
      paint:{"line-color":"#8a8590","line-width":1,"line-dasharray":[4,3]}},
    {id:"areas",type:"fill",source:"areas",paint:{"fill-color":statusColor,"fill-opacity":.66}},
    {id:"edges",type:"line",source:"areas",filter:["!=",["get","period"],"historical"],
      paint:{"line-color":strokeColor,"line-width":1.5}},
    {id:"historical-edges",type:"line",source:"areas",filter:["==",["get","period"],"historical"],
      paint:{"line-color":strokeColor,"line-width":1.75,"line-dasharray":[3,2]}},
    {id:"hover",type:"line",source:"areas",filter:["==",["get","id"],""],
      paint:{"line-color":"#293956","line-width":2.5}},
    {id:"selection",type:"line",source:"areas",filter:["==",["get","id"],""],
      paint:{"line-color":"#af391e","line-width":4}},
    {id:"pin-halo",type:"circle",source:"pins",paint:{"circle-radius":8,"circle-color":"#fffaf0","circle-stroke-width":1.25,"circle-stroke-color":"#34435d"}},
    {id:"pins",type:"circle",source:"pins",paint:{"circle-radius":5,"circle-color":statusColor,"circle-stroke-width":1,"circle-stroke-color":strokeColor}},
    {id:"active-pin",type:"circle",source:"pins",filter:["==",["get","id"],""],
      paint:{"circle-radius":10,"circle-opacity":0,"circle-stroke-width":2.5,"circle-stroke-color":"#19253d"}}
  );
  return {version:8,sources:{background:{type:"geojson",data:collection([])},areas:{type:"geojson",data:areas},pins:{type:"geojson",data:pins}},layers};
}

function boundsFor(items) {
  const result = new library.LngLatBounds();
  function extend(coords) {
    if (typeof coords[0] === "number") result.extend(coords.slice(0,2));
    else coords.forEach(extend);
  }
  for (const row of items) {
    if (row.geometry) extend(row.geometry.coordinates);
    if (row.pin) extend(row.pin);
  }
  return result.isEmpty() ? null : result;
}

function fit(items, single = false, animate = true) {
  if (!ready) return;
  const bounds = boundsFor(items);
  if (!bounds) return;
  const margin = root.clientWidth < 500 ? 32 : 46;
  const padding = {top:margin, right:margin, bottom:margin, left:margin};
  if (single && !detail.hidden && matchMedia("(min-width:1050px)").matches) {
    padding.left = detail.offsetWidth + 32;
  }
  map.fitBounds(bounds, {padding, maxZoom:single ? 18 : 15,
    duration:animate && !reduced.matches ? 500 : 0});
}

function selectedId() {
  const params = new URLSearchParams(location.search);
  return params.get("parcel") || params.get("building") || "";
}

function syncList(row, scroll) {
  const list = document.querySelector(".dm-list");
  list.querySelector("[data-extra]")?.remove();
  let active;
  for (const link of list.querySelectorAll("[data-row]")) {
    link.removeAttribute("aria-current");
    if (row && link.dataset.row === row.id) active = link;
  }
  if (!row) return;
  if (!active) {
    const item = document.createElement("li"), link = document.createElement("a");
    const title = document.createElement("strong"), subtitle = document.createElement("small");
    item.dataset.extra = "";
    link.dataset.row = row.id;
    const url = new URL(location.href);
    url.searchParams.delete("parcel"); url.searchParams.delete("building");
    url.searchParams.set(row.key, row.id); url.hash = "dm-detail";
    link.href = url.href;
    title.textContent = row.title;
    subtitle.textContent = row.locality + (row.geometry_period === "historical" ? " · hranice 2025" : "");
    link.append(title, subtitle);
    if (row.status) {
      const badge = document.createElement("span"), dot = document.createElement("i");
      dot.setAttribute("aria-hidden", "true"); dot.className = "dm-dot "+row.status;
      badge.append(dot, document.createTextNode(row.status_label));
      link.append(badge);
    }
    item.append(link); list.prepend(item); active = link;
  }
  active.setAttribute("aria-current", "true");
  if (scroll) {
    const within = list.getBoundingClientRect(), selected = active.getBoundingClientRect();
    if (selected.top < within.top) list.scrollTop -= within.top-selected.top;
    else if (selected.bottom > within.bottom) list.scrollTop += selected.bottom-within.bottom;
  }
}

function select(id, push = false, move = true, focus = false) {
  if (id) readRecords();
  const row = records?.get(id);
  detail.hidden = !row;
  const missing = Boolean(row && !row.geometry && !row.pin);
  stage.hidden = missing;
  missingLocation.hidden = !missing;
  if (row) {
    const text = (selector, value) => {detail.querySelector(selector).textContent = value || "";};
    text("[data-name]",row.title);
    text("[data-place]",row.locality);
    text("[data-sales]",row.status_label);
    text("[data-facts]",[row.type,row.area != null ? row.area_label+" "+digits.format(row.area)+" m²" : ""].filter(Boolean).join(" · "));
    text("[data-price]",row.price != null ? row.price_label+" · "+digits.format(row.price)+" Kč" : row.price_label);
    text("[data-price-note]",row.price_note);
    text("[data-note]",row.note);
    detail.querySelector("[data-detail-link]").href = row.detail_url;
    if (focus) detail.focus({preventScroll:true});
  }
  syncList(row, push || focus);
  if (ready) {
    if (!missing) map.resize();
    const filter = ["==",["get","id"],row ? row.id : ""];
    map.setFilter("selection",filter); map.setFilter("active-pin",filter);
    map.setPaintProperty("selection", "line-dasharray", row?.geometry_period === "historical" ? [3,1] : null);
    if (row && move) fit([row],true);
  }
  if (push) {
    const url = new URL(location.href);
    url.searchParams.delete("parcel"); url.searchParams.delete("building");
    if (row) url.searchParams.set(row.key, row.id);
    url.hash = "";
    if (url.href !== location.href) history.pushState(null, "", url);
    if (row) window.drfTrack?.("map_select");
  }
}

function labelledPlaces(geojson) {
  for (const f of geojson.features) {
    if (f.properties.layer !== "place") continue;
    const label = document.createElement("span");
    label.className = "dm-place";
    label.setAttribute("aria-hidden","true");
    label.textContent = f.properties.name;
    new library.Marker({element:label,anchor:"bottom"}).setLngLat(f.geometry.coordinates).addTo(map);
  }
}

async function initialize() {
  try {
    const styles = new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = root.dataset.mapStyles;
      link.onload = resolve;
      link.onerror = reject;
      document.head.append(link);
    });
    const [module] = await Promise.all([import("../catalog/vendor/maplibre-gl.mjs"), styles]);
    readRecords();
    library = module.Map ? module : module.default;
    library.setWorkerUrl(new URL("../catalog/vendor/maplibre-gl-worker.mjs", import.meta.url).href);
    map = new library.Map({container:root,style:style(),center:[15.235,49.155],zoom:12,maxZoom:21,
      attributionControl:false,cooperativeGestures:true,dragRotate:false,pitchWithRotate:false,
      locale:{"Map.Title":"Mapa projektu Dočekal","NavigationControl.ZoomIn":"Přiblížit","NavigationControl.ZoomOut":"Oddálit",
        "NavigationControl.ResetBearing":"Vrátit sever nahoru","CooperativeGesturesHandler.MobileHelpText":"Mapu posuňte dvěma prsty.",
        "CooperativeGesturesHandler.WindowsHelpText":"Pro přiblížení kolečkem podržte Ctrl.","CooperativeGesturesHandler.MacHelpText":"Pro přiblížení kolečkem podržte ⌘."}});
    map.touchZoomRotate.disableRotation();
    map.addControl(new library.NavigationControl({showCompass:false}),"top-right");
    map.addControl(new library.ScaleControl({unit:"metric"}),"bottom-left");
    map.on("error", event => {
      if (event.sourceId === "satellite") {
        satelliteReady = false;
        if (map.getLayer("satellite")) map.removeLayer("satellite");
        if (map.getSource("satellite")) map.removeSource("satellite");
        if (requestedBasemap === "imagery") {
          selectBasemap("topo", true);
          imageryStatus.textContent = "Družicový snímek se nepodařilo načíst. Zobrazen je topografický podklad.";
        }
      } else if (event.sourceId === "ortho-detail") {
        orthoFailed = true;
        updateOrtho();
      } else {
        state.textContent = "Část mapy se nepodařilo načíst. Položky lze otevřít v seznamu.";
      }
    });
    map.once("load", async () => {
      ready = true; fitButton.hidden = false;
      basemapBar.hidden = false;
      state.textContent = "";
      map.on("sourcedata", event => {
        if (event.sourceId === "satellite" && event.sourceDataType === "metadata" && !satelliteReady) {
          satelliteReady = true;
          showBasemap();
        }
        if (event.sourceId === "ortho-detail" && event.tile?.state === "loaded" && !orthoReady) {
          orthoReady = true;
          updateOrtho();
        }
      });
      map.on("moveend", updateOrtho);
      fit(rows,false,false);
      select(selectedId());
      selectBasemap(requestedBasemap);
      map.on("click", event => {
        const hits = map.queryRenderedFeatures(event.point,{layers:["pins","areas"]});
        if (hits.length) select(hits[0].properties.id,true,true);
      });
      map.on("mousemove", event => {
        const hits = map.queryRenderedFeatures(event.point,{layers:["pins","areas"]});
        map.getCanvas().style.cursor = hits.length ? "pointer" : "";
        map.setFilter("hover", ["==",["get","id"], hits[0]?.properties.id || ""]);
      });
      map.getCanvas().addEventListener("mouseleave", () => map.setFilter("hover",["==",["get","id"],""]));
      try {
        const response = await fetch(root.dataset.basemap);
        if (!response.ok) throw new Error("context");
        const background = await response.json();
        map.getSource("background").setData(background);
        labelledPlaces(background);
      } catch {
        state.textContent = "Kartografický podklad se nepodařilo načíst. Hranice projektu lze nadále procházet.";
      }
    });
  } catch {
    state.textContent = "Interaktivní mapa není v tomto prohlížeči dostupná. Výběr i detail položky fungují v seznamu.";
  }
}

fitButton.addEventListener("click", () => fit(rows));
basemapBar.addEventListener("click", event => {
  const button = event.target.closest("[data-dm-basemap]");
  if (button) selectBasemap(button.dataset.dmBasemap,true);
});
clearButton.hidden = false;
clearButton.addEventListener("click", () => {
  const prior = selectedId();
  select("",true,false);
  fit(rows);
  (document.querySelector('[data-row="'+CSS.escape(prior)+'"]') || root).focus({preventScroll:true});
});
document.querySelector(".dm-list").addEventListener("click", event => {
  const link = event.target.closest("[data-row]");
  if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  select(link.dataset.row,true,true,true);
  if (matchMedia("(max-width:700px)").matches) root.closest(".dm-map-wrap").scrollIntoView({block:"start"});
});
window.addEventListener("popstate", () => {
  selectBasemap(new URLSearchParams(location.search).get("podklad") === "snimky" ? "imagery" : "topo");
  const id = selectedId();
  select(id);
  if (!id) fit(rows, false, false);
});
layerLinks();
select(selectedId(),false,false);
if ("IntersectionObserver" in window) {
  // A thin strip of the map below the filters is too small to interact with.
  const threshold = 0.2;
  let started = false;
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.intersectionRatio >= threshold)) loadVisibleMap();
  }, {threshold});
  function loadVisibleMap() {
    if (started) return;
    started = true;
    observer.disconnect();
    root.removeEventListener("focus", loadVisibleMap);
    initialize();
  }
  root.addEventListener("focus", loadVisibleMap, {once:true});
  observer.observe(root);
} else {
  initialize();
}
