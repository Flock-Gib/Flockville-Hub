document.querySelectorAll(".brand-mark").forEach((brand) => {
  const image = brand.querySelector("img");
  const toggle = brand.querySelector(".logo-motion-toggle");
  const key = "flockvilleLogoPaused";

  function setPaused(paused) {
    const file = `assets/flockville-energy-logo.${paused ? "png" : "gif"}`;
    if (image.getAttribute("src") !== file) image.src = file;
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.textContent = toggle.title = paused ? "Play logo animation" : "Pause logo animation";
  }

  // Carry the choice between the Hub and the guide, including back navigation.
  function restoreMotion() {
    try { setPaused(sessionStorage.getItem(key) === "true"); }
    catch { /* The control still works if storage is blocked. */ }
  }
  restoreMotion();
  window.addEventListener("pageshow", restoreMotion);
  toggle.addEventListener("click", () => {
    const paused = toggle.getAttribute("aria-pressed") !== "true";
    setPaused(paused);
    try { sessionStorage.setItem(key, String(paused)); } catch { /* Optional preference. */ }
  });
});
