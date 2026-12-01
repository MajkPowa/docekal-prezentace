(() => {
  const grid = document.querySelector(".project-stat-grid");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!grid || motion.matches || !("IntersectionObserver" in window)) return;

  const counters = Array.from(grid.querySelectorAll("[data-stat-value]"), element => {
    const original = element.textContent.trim();
    const numeric = original.replace(/\s/g, "").replace(",", ".");
    const precision = (numeric.split(".")[1] || "").length;
    return {
      element, original, value: Number(numeric),
      formatter: new Intl.NumberFormat("cs-CZ", {
        minimumFractionDigits: precision,
        maximumFractionDigits: precision
      })
    };
  });
  if (!counters.length || counters.some(counter => !Number.isFinite(counter.value))) return;

  // Keep the final reading available to assistive technology while the visual text changes.
  for (const {element, original} of counters) {
    const accessibleValue = document.createElement("span");
    accessibleValue.className = "sr";
    accessibleValue.textContent = original;
    element.before(accessibleValue);
    element.setAttribute("aria-hidden", "true");
    element.textContent = "0";
  }

  let frame;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    const start = performance.now();
    function tick(now) {
      const duration = 950;
      const stagger = 75;
      for (const [index, counter] of counters.entries()) {
        const progress = Math.max(0, Math.min(1, (now - start - index * stagger) / duration));
        const eased = 1 - (1 - progress) ** 2;
        const display = progress === 1 ? counter.original : counter.formatter.format(counter.value * eased);
        if (counter.element.textContent !== display) counter.element.textContent = display;
      }
      if (now - start < duration + (counters.length - 1) * stagger) {
        frame = requestAnimationFrame(tick);
      } else {
        finish();
      }
    }
    frame = requestAnimationFrame(tick);
  }, {threshold: 0.15});

  function finish() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const counter of counters) counter.element.textContent = counter.original;
    motion.removeEventListener("change", finish);
  }
  motion.addEventListener("change", finish);
  observer.observe(grid);
})();
