/* Presentation only. The draw engine and Supabase publisher never depend on
   animation, audio, artwork, CSS, or a viewer's connection speed. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const branding = window.lotteryTeamBranding;
  const onWatch = () => document.body.dataset.page === "live" && !document.hidden;
  const visible = (studio) => !document.hidden && document.body.dataset.page === (studio === $("watchStudio") ? "live" : "lottery");
  let requested = false;
  function prepare() {
    branding?.loadLogoManifest();
    if (requested || reduced.matches || window.gsap) return;
    requested = true;
    // Optional. Never wait on a CDN before starting or saving a draw.
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/gh/greensock/GSAP@3.13.0/dist/gsap.min.js";
    script.integrity = "sha256-lsAbgfRKMpDitFMvVeLJU0sq3EMnOhnzdWsstB8P0LY=";
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.async = true;
    script.onerror = () => { requested = false; script.remove(); };
    document.head.append(script);
  }

  // One sound bus, unlocked only by a button click. Synthesize short effects
  // locally. No lottery RNG, media downloads, autoplay or background playback.
  const buttons = [...document.querySelectorAll(".night-audio")];
  let audio, noise, bus, audible = false;
  const sources = new Set();
  function silence() {
    for (const source of sources) {
      try { source.stop(); } catch {}
    }
    sources.clear();
  }
  function setSound(value) {
    audible = value;
    buttons.forEach((button) => {
      button.textContent = value ? "Sound on" : "Sound off";
      button.setAttribute("aria-pressed", String(value));
    });
    if (!value) silence();
  }
  function effect(when, duration, type, hz, end, level, attack = .006, q = .85) {
    const start = audio.currentTime + when;
    const gain = audio.createGain();
    const filter = audio.createBiquadFilter();
    const source = type === "impact" ? audio.createOscillator() : audio.createBufferSource();
    if (type === "impact") {
      source.frequency.setValueAtTime(hz, start);
      source.frequency.exponentialRampToValueAtTime(end, start + duration);
      source.connect(gain);
    } else {
      source.buffer = noise;
      source.loop = true;
      filter.type = type;
      filter.frequency.setValueAtTime(hz, start);
      filter.frequency.exponentialRampToValueAtTime(end, start + duration);
      filter.Q.value = q;
      source.connect(filter).connect(gain);
    }
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    gain.connect(bus);
    sources.add(source);
    source.onended = () => { sources.delete(source); source.disconnect(); gain.disconnect(); filter.disconnect(); };
    source.start(start);
    source.stop(start + duration);
  }
  function sound(phase, first, fast) {
    if (!audible || audio?.state !== "running" || document.hidden) return;
    const rate = fast ? .25 : 1;
    try {
      silence();
      if (phase === "mixing") {
        effect(0, 2.2 * rate, "bandpass", 400, 1650, .23, .18 * rate);
        for (let i = 0; i < (fast ? 4 : 16); i++) {
          const at = (.04 + i * .089 + .018 * Math.sin(i * 3)) * rate;
          effect(at, .075, "bandpass", 2500 + (i * 753) % 1900, 750, .15, .002, 2.8);
          effect(at, .047, "impact", 380 + i * 8, 95, .062);
        }
      } else if (phase === "extracting") {
        effect(.12 * rate, 1.6 * rate, "bandpass", 385, 2500, .31, .43 * rate);
        effect(1.46 * rate, .22, "impact", 220, 50, .36);
        effect(1.48 * rate, .18, "bandpass", 4100, 500, .25);
      } else if (phase === "revealed") {
        effect(0, .48, "impact", 148, 37, .42);
        effect(.04, .35, "highpass", 1600, 7600, .12);
        const duration = first ? 3.4 : 1.9;
        // Diffuse crowd swell with a distant, narrow whistle.
        effect(.02, duration, "lowpass", 1050, 360, first ? .55 : .33, .31);
        effect(.08, duration * .94, "bandpass", 1450, 2300, first ? .4 : .22, .43, 1.1);
        if (first) effect(.25, 1.42, "bandpass", 2550, 1900, .2, .16, 33);
      }
    } catch { setSound(false); }
  }
  for (const button of buttons) button.addEventListener("click", async () => {
    if (audible) return setSound(false);
    try {
      if (!audio) {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        bus = audio.createGain();
        bus.gain.value = .42;
        bus.connect(audio.destination);
        noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
        const data = noise.getChannelData(0);
        let sample = 7349;
        for (let i = 0; i < data.length; i++) {
          sample = (Math.imul(1664525, sample) + 1013904223) >>> 0;
          data[i] = sample / 2147483648 - 1;
        }
      }
      await audio.resume();
      if (audio.state !== "running") throw new Error();
      setSound(true);
      effect(0, .12, "impact", 310, 95, .23);
    } catch {
      setSound(false);
      buttons.forEach((item) => { item.textContent = "Sound unavailable"; });
    }
  });

  function badge(element, team) {
    element.hidden = !team;
    element.replaceChildren();
    if (!team) return;
    const data = branding.getTeamBranding(team, branding.getLoadedLogos());
    element.dataset.team = data.key;
    element.style.setProperty("--team-primary", data.primary);
    element.style.setProperty("--team-secondary", data.secondary);
    element.style.setProperty("--team-ink", data.ink);
    const fallback = document.createElement("span");
    fallback.className = "team-badge-text";
    fallback.textContent = data.abbr;
    element.append(fallback);
    const place = (logos) => {
      const path = logos[data.key];
      if (!fallback.parentNode || !path) return;
      const img = new Image();
      img.alt = "";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.onload = () => fallback.replaceWith(img);
      img.src = path;
    };
    if (data.logoUrl) place(branding.getLoadedLogos());
    else branding.loadLogoManifest().then(place);
  }

  // Match the sweep of the title, badge and pick owner. The text is always
  // present, including when GSAP or the Web Animations API is blocked.
  const titleMotions = new WeakMap();
  function clearTitle(studio) {
    const motion = titleMotions.get(studio);
    if (!motion) return;
    motion.kill();
    titleMotions.delete(studio);
  }
  function animateTitle(studio) {
    const strip = studio.querySelector(".night-strip");
    const icon = strip.querySelector(".team-badge");
    const line = strip.querySelector("p:last-child");
    if (window.gsap?.timeline) {
      const timeline = window.gsap.timeline();
      titleMotions.set(studio, {
        kill() {
          timeline.kill();
          window.gsap.set([strip, icon, line], { clearProps: "transform,opacity,visibility" });
        },
      });
      timeline.from(strip, { y: 16, duration: .38, ease: "power3.out" }, 0)
        .from(icon, { scale: .55, rotation: -18, duration: .51, ease: "back.out(2.4)" }, .04)
        .from(line, { x: -12, opacity: .05, duration: .28, ease: "power2.out" }, .25);
    } else {
      icon.animate?.([{ transform: "scale(.5) rotate(-15deg)" }, { transform: "scale(1.08)" }, { transform: "none" }], { duration: 435 });
    }
  }
  function confetti(studio) {
    const layer = studio.querySelector(".night-foil");
    if (!layer.animate) return;
    const h = layer.clientHeight;
    for (let i = 0; i < (layer.clientWidth < 500 ? 26 : 54); i++) {
      const foil = document.createElement("i");
      foil.style.left = ((i * 47) % 101) + "%";
      layer.append(foil);
      const dx = 75 * Math.sin(i * 2.3);
      const duration = 1280 + (i * 149) % 950;
      foil.animate([
        { transform: "rotate(" + i * 15 + "deg)" },
        { transform: "translate(" + dx + "px," + h * .45 + "px) rotateY(390deg) rotate(200deg)" },
        { transform: "translate(" + -dx / 2 + "px," + (h + 28) + "px) rotateY(840deg) rotate(550deg)" },
      ], { duration, delay: (i * 109) % 610, easing: "ease-in" }).onfinish = () => foil.remove();
    }
  }
  function cue(studio, phase, { first = false, fast = false, skip = false, traded = false } = {}) {
    if (!studio) return;
    try {
      studio.dataset.cue = skip ? "idle" : phase;
      studio.dataset.first = String(first);
      studio.querySelector(".night-strip").dataset.trade = String(traded);
      studio.querySelector(".night-foil").replaceChildren();
      clearTitle(studio);
      if (!visible(studio)) return;
      if (reduced.matches || skip || phase === "idle") return silence();
      if (phase !== "settling") sound(phase, first, fast);
      if (phase === "revealed") {
        animateTitle(studio);
        if (first && !fast) confetti(studio);
      }
    } catch { /* Decorations cannot stop a pick or its publication. */ }
  }
  const studio = $("watchStudio");
  const viewport = $("watchCanvas");
  const previewButton = $("livePreview");
  let snapshot = null;
  let preview = false;
  let stage = null;
  let opening = null;
  let usable = true;
  let mounted = false;
  let lastKey = "";
  let transition = 0;
  const timers = new Set();

  function cancelSequence() {
    transition++;
    timers.forEach(clearTimeout);
    timers.clear();
    cue(studio, "idle");
  }
  function later(ms, next) {
    const version = transition;
    const id = setTimeout(() => {
      timers.delete(id);
      if (version === transition && onWatch()) next();
    }, ms);
    timers.add(id);
  }
  function release() {
    mounted = false;
    try { stage?.dispose(); } catch {}
    stage = null;
    viewport.hidden = true;
  }
  function stageFailed() {
    usable = false;
    release();
  }
  function invoke(method, ...args) {
    try { stage?.[method]?.(...args); } catch { stageFailed(); }
  }
  function openStage() {
    mounted = true;
    if (stage || opening || !usable || !window.createLotteryStage3d || reduced.matches) return opening;
    prepare();
    opening = Promise.resolve().then(() => window.createLotteryStage3d(
      viewport, viewport.querySelector("canvas"), stageFailed, { spectator: true }
    )).then((result) => {
      stage = result;
      if (!result) usable = false;
      if (!mounted || !onWatch() || reduced.matches) return release();
      // A late WebGL start must not cover a reveal already in progress.
      if (studio.dataset.cue !== "mixing") viewport.hidden = true;
      else invoke("setPhase", "mixing");
    }).catch(stageFailed).finally(() => { opening = null; });
    return opening;
  }

  function lowerThird(pick, label = "Draft lottery", headline = "Draft night is coming.", detail = "Waiting for the commissioner") {
    $("watchPick").textContent = pick ? (preview ? "Preview · " : "") +
      (pick.cpuLocked ? "CPU / locked · " : "") + "Pick #" + pick.pick : label;
    $("watchTeam").textContent = pick?.team || headline;
    $("watchOwner").textContent = pick
      ? (pick.owner !== pick.team ? "Pick owned by " + pick.owner : "Original team owns this pick")
      : detail;
    $("liveWinner").dataset.trade = String(Boolean(pick && pick.owner !== pick.team));
    badge($("watchBadge"), pick?.team);
  }

  function scoreboard(room, picks) {
    const list = $("livePicks");
    const follow = list.scrollHeight - list.scrollTop <= list.clientHeight + 24;
    const before = list.scrollTop;
    $("watchCount").textContent = room ? picks.length + " / " + room.total : "";
    $("watchEmpty").hidden = Boolean(picks.length);
    // Build only from the validated public prefix, never from local draw state.
    list.replaceChildren(...picks.map((pick) => {
      const li = document.createElement("li");
      const icon = document.createElement("span");
      icon.className = "team-badge";
      icon.setAttribute("aria-hidden", "true");
      badge(icon, pick.team);
      const text = document.createElement("div");
      const team = document.createElement("strong");
      team.textContent = "#" + pick.pick + " · " + pick.team;
      const owner = document.createElement("small");
      owner.textContent = (pick.cpuLocked ? "CPU / locked · " : "") + "Pick owner: " + pick.owner;
      text.append(team, owner);
      li.append(icon, text);
      return li;
    }));
    list.scrollTop = follow ? list.scrollHeight : before;
  }

  function mix(number, first = false) {
    $("watchBall").textContent = number;
    if (stage) viewport.hidden = false;
    cue(studio, "mixing", { first });
    invoke("setPhase", "mixing");
    openStage();
  }

  function playPick(pick, finish, sample = false) {
    const first = pick.pick === 1;
    const traded = pick.team !== pick.owner;
    const placement = Boolean(pick.cpuLocked);
    invoke("prepareTeam", pick.team);
    $("watchBall").textContent = pick.pick;
    if (sample) {
      lowerThird(null, "Preview · Pick #" + pick.pick, "Mixing the chamber", "Sample only · No results are saved");
      mix(pick.pick, first);
    }
    const lead = sample ? (first ? 1950 : 1550) : 0;
    const settle = sample ? 450 : 260;
    const travel = sample ? (first ? 2750 : 2550) : (first ? 2310 : 2010);
    later(lead, () => {
      cue(studio, "settling", { first });
      invoke("setPhase", "settling");
    });
    if (!placement) later(lead + settle, () => {
      cue(studio, "extracting", { first });
      if (stage) viewport.hidden = false;
      invoke("reveal", pick, { kind: "draw", seconds: travel / 1000 });
      invoke("setPhase", "extracting");
    });
    later(lead + settle + (placement ? 0 : travel), () => {
      if (placement) invoke("reveal", pick, { kind: "placement" });
      invoke("setPhase", "revealed");
      lowerThird(pick);
      cue(studio, "revealed", { first, traded });
      finish();
    });
  }

  function currentMode(room, stale) {
    return !room ? "idle" : stale ? "paused" : room.status;
  }
  function present(room, stale, force = false) {
    const mode = currentMode(room, stale);
    const previous = snapshot;
    snapshot = { room, stale };
    if (!onWatch() || (preview && mode !== "live")) return;
    const key = [room?.run_id, room?.revision, mode].join("/");
    if (key === lastKey && !force && !preview) return;
    const following = !force && !preview && lastKey && (mode === "live" || mode === "complete") &&
      previous?.room?.run_id === room.run_id && previous.room.status === "live" && !previous.stale;
    const continuous = following && previous.room.picks.length + 1 === room.picks.length;
    lastKey = key;
    preview = false;
    previewButton.hidden = mode === "live";
    previewButton.textContent = "Preview draw";
    studio.dataset.mode = mode;
    $("watchSignal").textContent = ({
      idle: "Standby", live: "Live", paused: "Paused", complete: "Final", interrupted: "Interrupted",
    })[mode];
    $("watchSeason").textContent = room ? "Season " + room.season_year : "Flockville";
    const picks = room?.picks || [];
    const pick = picks.at(-1);
    // A terminal acknowledgment often arrives while the last ball is in the
    // chute. Let the existing timer finish instead of cutting away or replaying.
    if (following && mode === "complete" && previous.room.picks.length === picks.length &&
        timers.size && !reduced.matches) return;
    cancelSequence();
    if (!continuous) {
      release();
      usable = true;
    }
    const active = mode === "live" && !reduced.matches;
    const next = () => {
      if (active && picks.length < room.total) mix(picks.length + 1, !picks.length);
      else {
        release();
        cue(studio, "idle", { traded: Boolean(pick && pick.team !== pick.owner) });
      }
    };
    if (continuous && !reduced.matches) {
      // On Fast, a second pick can arrive before the first shot finishes.
      // Fill in that published prefix immediately and reset the camera.
      if ($("livePicks").children.length < previous.room.picks.length) {
        scoreboard(room, previous.room.picks);
        lowerThird(previous.room.picks.at(-1));
      }
      invoke("setPhase", "mixing");
      playPick(pick, () => {
        scoreboard(room, picks);
        later(pick.pick === 1 ? 2260 : 1430, next);
      });
    } else {
      // Late join, skip-all, reduced motion or a terminal state. Never replay
      // old picks, including when a viewer switches tabs during a draw.
      scoreboard(room, picks);
      if (pick) lowerThird(pick);
      else if (!room) lowerThird(null);
      else lowerThird(null, "Draft lottery", mode === "live" ? "Waiting for the first reveal…" : "No picks revealed", "Season " + room.season_year);
      next();
    }
  }

  function stopPreview() {
    preview = false;
    present(snapshot?.room || null, snapshot?.stale || false, true);
  }
  previewButton.addEventListener("click", async () => {
    if (preview) return stopPreview();
    if (!onWatch() || (snapshot?.room?.status === "live" && !snapshot.stale)) return;
    // This example has no reference to the commissioner, network or draw engine.
    preview = true;
    previewButton.textContent = "End preview";
    cancelSequence();
    const token = transition;
    studio.dataset.mode = "preview";
    $("watchSignal").textContent = "Preview";
    $("watchSeason").textContent = "Sample picks";
    lowerThird(null, "Preview", "Flockville", "Sample only · No results are saved");
    usable = true;
    prepare();
    await openStage();
    if (!preview || token !== transition || !onWatch()) return;
    const samples = [
      { pick: 1, team: "Cleveland Browns", owner: "Indianapolis Colts" },
      { pick: 2, team: "Baltimore Ravens", owner: "Baltimore Ravens" },
      { pick: 3, team: "New York Giants", owner: "New York Giants" },
    ];
    const run = (i) => {
      if (!samples[i]) return stopPreview();
      const next = () => later(i === 0 ? 2350 : 1450, () => run(i + 1));
      if (reduced.matches) { lowerThird(samples[i]); next(); }
      else playPick(samples[i], next, true);
    };
    run(0);
  });

  function leave() {
    cancelSequence();
    release();
    preview = false;
    lastKey = "";
    previewButton.textContent = "Preview draw";
    silence();
  }
  function onRoute() {
    if (!onWatch()) leave();
    else if (!lastKey && !preview) present(snapshot?.room || null, snapshot?.stale || false, true);
  }
  window.addEventListener("hub:navigate", onRoute);
  document.addEventListener("visibilitychange", onRoute);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", onRoute);
  reduced.addEventListener?.("change", () => {
    silence();
    cue($("drawStudio"), "idle");
    if (onWatch()) stopPreview();
  });

  window.flockvilleShow = { prepare, cue, badge, silence, present };
})();
