(() => {
  "use strict";
  const mast = document.querySelector(".mast");
  const updateHeader = () => mast?.classList.toggle("compact", window.scrollY > 60);
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if ("IntersectionObserver" in window && !motion.matches && !navigator.connection?.saveData) {
    const reveal = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal.unobserve(entry.target);
        if (motion.matches) continue;
        const cards = entry.target.matches(".property-grid,.media-types")
          ? [...entry.target.children].slice(0, 6) : [entry.target];
        cards.forEach((card, i) => card.animate(
          [{opacity:0.6, transform:"translateY(14px)"}, {opacity:1, transform:"translateY(0)"}],
          {duration:cards.length > 1 ? 450 : 650, delay:65 * i, easing:"cubic-bezier(.22,1,.36,1)"}
        ));
      }
    }, {threshold:0.16});
    document.querySelectorAll(".section-heading,.property-grid,.editorial-photo,.media-types,.steps,.about-home")
      .forEach(element => reveal.observe(element));
    motion.addEventListener("change", event => {
      if (event.matches) {
        reveal.disconnect();
        document.getAnimations().forEach(animation => animation.cancel());
      }
    });
  }

  const menu = document.querySelector(".mobile-menu");
  if (menu) {
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && menu.open) {
        menu.open = false;
        menu.querySelector("summary").focus();
      }
    });
    document.addEventListener("click", event => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
  }

  const allowedEvents = new Set(["catalog_view", "filter_apply", "listing_view", "map_select",
    "gallery_open", "cta_click", "lead_start", "lead_success", "lead_error"]);
  if (document.body.dataset.analytics === "yes" && !navigator.globalPrivacyControl) {
    const token = document.querySelector("meta[name=csrf-token]")?.content;
    if (token) import("./vitals/web-vitals.js").then(({onLCP, onINP, onCLS}) => {
      const sent = new Set();
      const record = ({name, value, id}) => {
        if (sent.has(id)) return;
        sent.add(id);
        const step = {LCP:100, INP:10, CLS:0.01}[name];
        const bucket = Math.min(100, Math.max(0, Math.ceil(value / step)));
        fetch("/api/vitals", { method:"POST", headers:{"X-CSRFToken":token}, credentials:"same-origin",
          keepalive:true, body:new URLSearchParams({metric:name, bucket}) }).catch(() => {});
      };
      onLCP(record); onINP(record); onCLS(record);
    }).catch(() => {});
  }
  window.drfTrack = event => {
    if (document.body.dataset.analytics !== "yes" || navigator.globalPrivacyControl || !allowedEvents.has(event)) return;
    const token = document.querySelector("meta[name=csrf-token]")?.content;
    if (!token || token === "NOTPROVIDED") return;
    fetch("/api/events", { method:"POST", headers:{"X-CSRFToken":token}, credentials:"same-origin",
      keepalive:true, body:new URLSearchParams({ event }) }).catch(() => {});
  };
  document.addEventListener("click", event => {
    if (event.target.closest("a.button, a.text-link")) window.drfTrack("cta_click");
  });
  document.querySelectorAll("form.dc-filter, form.dm-filters, form.inline-filters").forEach(filters => {
    filters.addEventListener("submit", () => window.drfTrack("filter_apply"));
  });
  if (document.querySelector(".dc-filter")) window.drfTrack("catalog_view");
  if (document.querySelector(".dc-value")) window.drfTrack("listing_view");
  const form = document.querySelector("[data-lead-form]");
  if (form) {
    form.addEventListener("focusin", () => window.drfTrack("lead_start"), { once:true });
    const email = form.elements.email, phone = form.elements.phone;
    const requireContact = () => email.setCustomValidity(!email.value.trim() && !phone.value.trim()
      ? "Uveďte e-mail nebo telefon." : "");
    email.addEventListener("input", requireContact);
    phone.addEventListener("input", requireContact);
    form.addEventListener("submit", event => {
      requireContact();
      if (!form.reportValidity()) { event.preventDefault(); return; }
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      button.textContent = "Odesílání…";
    });
    window.addEventListener("pageshow", () => {
      const button = form.querySelector("button[type=submit]");
      if (button.disabled) { button.disabled = false; button.textContent = "Odeslat poptávku"; }
    });
  }
  if (document.querySelector("[data-lead-success]")) window.drfTrack("lead_success");
  if (document.querySelector("[data-lead-error]")) window.drfTrack("lead_error");

  const finder = document.querySelector("[data-finder]");
  if (finder) {
    let timer, controller;
    const counter = finder.querySelector(".finder-count");
    const params = () => new URLSearchParams([...new FormData(finder)].filter(([, value]) => value));
    finder.addEventListener("input", () => {
      clearTimeout(timer);
      controller?.abort();
      counter.hidden = true;
      timer = setTimeout(async () => {
        controller = new AbortController();
        try {
          const query = params(); query.set("limit", "1");
          const result = await fetch("/api/listings?" + query, { signal:controller.signal });
          if (!result.ok) return;
          const {total} = await result.json();
          if (Number.isSafeInteger(total)) { counter.textContent = "(" + total + ")"; counter.hidden = false; }
        } catch { /* The ordinary GET search remains available. */ }
      }, 200);
    });
    finder.addEventListener("submit", event => {
      event.preventDefault();
      window.drfTrack("filter_apply");
      window.location.assign(finder.action + "?" + params());
    });
  }
})();
