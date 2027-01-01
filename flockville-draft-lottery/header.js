// The same disclosure navigation serves both the Hub and its standalone guide.
// Let navigation.js own routing, deep links and focus on the destination.
(() => {
  const mast = document.querySelector(".hub-mast");
  const toggle = mast.querySelector(".nav-toggle");
  const nav = mast.querySelector(".site-nav");
  const groups = [...nav.querySelectorAll(".nav-trigger")];
  const compact = window.matchMedia("(width < 1024px)");
  const expanded = button => button.getAttribute("aria-expanded") === "true";
  const set = (button, open) => button.setAttribute("aria-expanded", String(open));

  function close() {
    set(toggle, false);
    for (const button of groups) set(button, false);
  }

  function openGroup(button) {
    if (expanded(button)) return;
    close();
    set(button, true);
  }

  for (const button of groups) {
    button.addEventListener("click", () => expanded(button) ? close() : openGroup(button));
  }
  toggle.addEventListener("click", () => {
    if (expanded(toggle)) return close();
    set(toggle, true);
    nav.scrollTop = 0;
    nav.querySelector("a").focus({preventScroll:true});
  });

  mast.addEventListener("keydown", event => {
    const active = expanded(toggle) ? toggle : groups.find(expanded);
    if (event.key === "Escape" && active) {
      event.preventDefault();
      close();
      active.focus({preventScroll:true});
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowUp","ArrowDown"].includes(event.key)) return;
    const group = event.target.closest(".nav-group");
    if (!group && !expanded(toggle)) return;
    event.preventDefault();
    if (!compact.matches) openGroup(group.querySelector(".nav-trigger"));
    const links = [...(compact.matches ? nav : group).querySelectorAll("a")];
    const i = links.indexOf(event.target);
    const next = event.key === "ArrowDown" ? i+1 : (i < 0 ? -1 : i-1);
    links[(next+links.length) % links.length].focus();
  });

  function dismissOutside(event) {
    if (!nav.contains(event.target) && !toggle.contains(event.target)) close();
    else if (!compact.matches) {
      for (const button of groups) {
        if (!button.parentElement.contains(event.target)) set(button, false);
      }
    }
  }
  document.addEventListener("pointerdown", dismissOutside);
  document.addEventListener("focusin", dismissOutside);
  window.addEventListener("hub:navigate", close);
  window.addEventListener("pagehide", close);
  window.addEventListener("blur", close);
  compact.addEventListener("change", close);
  mast.classList.add("has-menu");
})();
