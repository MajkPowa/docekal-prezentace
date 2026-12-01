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
  const mode = root.querySelector("[data-tour-mode]");
  const plan = root.querySelector("[data-tour-plan]");
  const modes = mode ? [...mode.querySelectorAll("[data-tour-view]")] : [];
  const stopKeys = ["", ...slides.map(slide => {
    const href = slide.content.querySelector(".tour-primary").getAttribute("href");
    return new URL(href, document.baseURI).pathname.split("/").filter(Boolean).pop();
  })];
  const length = stopKeys.length;
  let index = 0;
  let planar = false;

  function displayMode() {
    const showPlan = index === 0 && planar && Boolean(plan);
    if (mode) mode.hidden = index !== 0;
    if (plan) plan.hidden = !showPlan;
    if (key) key.hidden = !showPlan;
    root.classList.toggle("tour-on-plan", showPlan);
    modes.forEach(button => button.setAttribute("aria-pressed",
      String((button.dataset.tourView === "plan") === showPlan)));
  }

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
    displayMode();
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
    if (index || !planar) url.searchParams.delete("zobrazeni");
    else url.searchParams.set("zobrazeni", "pudorys");
    if (url.href !== location.href) history.pushState(history.state, "", url);
  }

  function restore() {
    const url = new URL(location.href);
    const key = url.searchParams.get("zastavka");
    const next = stopKeys.indexOf(key);
    planar = Boolean(plan && url.searchParams.get("zobrazeni") === "pudorys");
    display(Math.max(0, next));
    if (key !== null && next <= 0) {
      url.searchParams.delete("zastavka");
      history.replaceState(history.state, "", url);
    }
  }

  nav.hidden = false;
  restore();
  modes.forEach(button => button.addEventListener("click", () => {
    planar = button.dataset.tourView === "plan";
    choose(0);
  }));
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
