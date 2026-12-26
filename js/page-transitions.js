(() => {
  const EXIT_DURATION_MS = 180;
  const page = document.documentElement;

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const style = document.createElement("style");
  style.textContent = `
    @keyframes page-exit {
      to {
        opacity: 0;
        transform: translateY(-8px);
      }
    }

    html.is-leaving body {
      animation: page-exit ${EXIT_DURATION_MS}ms ease-in forwards;
      pointer-events: none;
    }
  `;
  document.head.append(style);

  document.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      document.documentElement.classList.contains("is-leaving")
    ) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest("a[href]");
    if (
      !(link instanceof HTMLAnchorElement) ||
      link.hasAttribute("download") ||
      (link.target && link.target !== "_self")
    ) {
      return;
    }

    const destination = new URL(link.href, window.location.href);
    if (
      destination.origin !== window.location.origin ||
      (destination.pathname === window.location.pathname &&
        destination.search === window.location.search)
    ) {
      return;
    }

    event.preventDefault();
    page.classList.add("is-leaving");
    window.setTimeout(
      () => window.location.assign(destination.href),
      EXIT_DURATION_MS,
    );
  });

  window.addEventListener("pageshow", () => page.classList.remove("is-leaving"));
})();
