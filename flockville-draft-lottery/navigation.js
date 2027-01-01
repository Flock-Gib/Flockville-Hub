(() => {
  const pages = new Set(["home", "selection", "rules", "conversions", "ability", "lottery", "results", "history", "live", "help"]);
  const anchorPages = {
    rulebook: "rules", conversions: "conversions", "ability-guide": "ability", setup: "lottery", odds: "lottery", draw: "lottery",
    results: "results", history: "history", "how-it-works": "help",
  };

  function showPage(scroll = false) {
    const url = new URL(location.href);
    const anchor = url.hash.slice(1);
    const authCallback = new URLSearchParams(anchor).has("access_token") ||
      new URLSearchParams(anchor).has("error");
    const page = authCallback ? "history" : pages.has(url.searchParams.get("page"))
      ? url.searchParams.get("page") : anchorPages[anchor] || "home";
    document.body.dataset.page = page;
    window.dispatchEvent(new CustomEvent("hub:navigate", { detail: { page } }));
    document.querySelectorAll(".site-nav a").forEach((link) => {
      if (new URL(link.href).searchParams.get("page") === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (scroll) {
      const element = anchor ? document.getElementById(anchor) : null;
      const target = element?.closest("section[data-page]")?.dataset.page === page ? element : null;
      if (target) target.scrollIntoView();
      // Replacing a short page with a long one can pull the viewport down to
      // the footer. Start the new page at the top without an animated rewind.
      else window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      const heading = target?.matches("h2,h3") ? target
        : (target || document.querySelector(`section[data-page="${page}"]`))?.querySelector("h2,h3");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute("download")) return;
    const target = new URL(link.href, location.href);
    if (target.origin !== location.origin || target.pathname !== location.pathname) return;
    const anchor = target.hash.slice(1);
    const page = anchorPages[anchor] || target.searchParams.get("page");
    if (!pages.has(page)) return;
    event.preventDefault();
    const current = new URL(location.href);
    ["q", "pos", "type", "sort", "dir", "favorites", "policy"].forEach((key) => {
      if (!target.searchParams.has(key) && current.searchParams.has(key)) {
        target.searchParams.set(key, current.searchParams.get(key));
      }
    });
    target.searchParams.set("page", page);
    history.pushState({}, "", target);
    showPage(true);
  });
  window.addEventListener("popstate", () => showPage(true));
  showPage(Boolean(anchorPages[location.hash.slice(1)]));
})();
