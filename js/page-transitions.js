(() => {
  const ENTER_DURATION_MS = 520;
  const EXIT_DURATION_MS = 180;
  const page = document.documentElement;
  const isLandingPage =
    window.location.pathname === "/" ||
    window.location.pathname.endsWith("/") ||
    window.location.pathname.endsWith("/index.html");

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const style = document.createElement("style");
  style.textContent = `
    @keyframes page-enter {
      from {
        opacity: 0;
        transform: translateY(18px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes page-exit {
      to {
        opacity: 0;
        transform: translateY(-8px);
      }
    }

    html.is-entering body > main {
      animation: page-enter ${ENTER_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1)
        both;
    }

    html.is-leaving body {
      animation: page-exit ${EXIT_DURATION_MS}ms ease-in forwards;
      pointer-events: none;
    }
  `;
  document.head.append(style);

  let enterTimer = 0;
  function playEntryAnimation() {
    window.clearTimeout(enterTimer);
    page.classList.remove("is-leaving");
    if (isLandingPage) {
      page.classList.remove("is-entering");
      return;
    }
    page.classList.add("is-entering");
    enterTimer = window.setTimeout(
      () => page.classList.remove("is-entering"),
      ENTER_DURATION_MS,
    );
  }

  playEntryAnimation();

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
    window.clearTimeout(enterTimer);
    page.classList.remove("is-entering");
    page.classList.add("is-leaving");
    window.setTimeout(
      () => window.location.assign(destination.href),
      EXIT_DURATION_MS,
    );
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) playEntryAnimation();
    else page.classList.remove("is-leaving");
  });
})();
