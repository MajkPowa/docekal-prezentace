(() => {
  const root = document.querySelector("[data-tour]");
  if (!root) return;
  const slides = [...root.querySelectorAll("template[data-tour-slide]")];
  const nav = root.querySelector("[data-tour-nav]");
  if (!slides.length || !nav) return;

  const select = root.querySelector("[data-tour-choice]");
  const position = root.querySelector("[data-tour-position]");
  const intro = root.querySelector("[data-tour-intro]");
  const body = root.querySelector("[data-tour-body]");
  const photo = root.querySelector("[data-tour-photo]");
  const key = root.querySelector("[data-tour-key]");
  const plan = root.querySelector("[data-tour-plan]");
  const stopKeys = ["", ...slides.map(slide => {
    const href = slide.content.querySelector(".tour-primary").getAttribute("href");
    return new URL(href, document.baseURI).pathname.split("/").filter(Boolean).pop();
  })];
  const length = stopKeys.length;
  let index = 0;

  function display(next, focusTitle = false) {
    index = (next + length) % length;
    const onMap = index === 0;
    body.replaceChildren();
    photo.replaceChildren();
    if (!onMap) {
      const fragment = slides[index - 1].content.cloneNode(true);
      const image = fragment.querySelector("img");
      if (image) photo.append(image);
      body.append(fragment.querySelector(".tour-copy"));
    }
    root.classList.toggle("tour-on-stop", !onMap);
    if (plan) plan.hidden = !onMap;
    if (key) key.hidden = !onMap;
    root.classList.toggle("tour-on-plan", onMap && Boolean(plan));
    body.hidden = onMap;
    intro.hidden = !onMap;
    select.value = String(index);
    position.textContent = (index + 1) + " / " + length;
    if (focusTitle && !onMap) body.querySelector("h2").focus({preventScroll: true});
  }
  function choose(next, focusTitle = false) {
    display(next, focusTitle);
    const url = new URL(location.href);
    if (index) url.searchParams.set("zastavka", stopKeys[index]);
    else url.searchParams.delete("zastavka");
    // The full-project map now opens at the root URL. Previously shared
    // ?zobrazeni=pudorys links still open the same map.
    url.searchParams.delete("zobrazeni");
    if (url.href !== location.href) history.pushState(history.state, "", url);
  }

  function restore() {
    const url = new URL(location.href);
    const key = url.searchParams.get("zastavka");
    const next = stopKeys.indexOf(key);
    display(Math.max(0, next));
    if (key !== null && next <= 0) {
      url.searchParams.delete("zastavka");
      history.replaceState(history.state, "", url);
    }
  }

  nav.hidden = false;
  restore();
  window.addEventListener("popstate", restore);
  select.addEventListener("change", () => choose(Number(select.value)));
  nav.querySelector("[data-tour-prev]").addEventListener("click", () => choose(index - 1));
  nav.querySelector("[data-tour-next]").addEventListener("click", () => choose(index + 1));
  root.querySelector("[data-tour-start]").addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    choose(1, true);
  });
})();
