// The league advances at 10 PM New York time, regardless of the viewer's zone.
(() => {
  const hour = 60 * 60 * 1000;
  const eastern = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric",
    hour: "2-digit", hourCycle: "h23",
  });

  function nextAdvance(now) {
    // Check whole hours only when selecting a new deadline. A clock change
    // can make the Friday-to-Monday window 71 or 73 hours.
    const start = Math.floor(now / hour) * hour + hour;
    for (let at = start; at <= now + 73 * hour; at += hour) {
      const parts = Object.fromEntries(eastern.formatToParts(at).map(p => [p.type, p.value]));
      if (parts.hour === "22" && ["Mon", "Wed", "Fri"].includes(parts.weekday)) {
        return { at, day: parts.weekday, label: `${parts.weekday}, ${parts.month} ${parts.day} · 10 PM ET` };
      }
    }
    throw new Error("No scheduled advance in the next 73 hours.");
  }

  const localParts = new Intl.DateTimeFormat("en-US", {
    timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23",
  });
  function easternInput(at) {
    const p = Object.fromEntries(localParts.formatToParts(at).map(part => [part.type, part.value]));
    return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
  }

  // A datetime-local field has no offset. Match New York wall time regardless
  // of the commissioner's device zone. Reject missing or ambiguous DST times.
  function parseEastern(value) {
    const wall = Date.parse(value+":00Z");
    if (!Number.isFinite(wall)) throw new Error("Enter a valid Eastern date and time.");
    const matches = [wall+4*hour,wall+5*hour].filter(at => easternInput(at) === value);
    if (matches.length !== 1) throw new Error("That Eastern time is skipped or repeated when the clocks change. Choose another time.");
    return matches[0];
  }

  function deadlineFor(now, dashboard) {
    const override = Date.parse(dashboard?.advance_override_at);
    const replaced = Date.parse(dashboard?.advance_replaces_at);
    if (override > now) {
      const label = new Intl.DateTimeFormat("en-US", {
        timeZone:"America/New_York", weekday:"short", month:"short", day:"numeric",
      }).format(override);
      const time = new Intl.DateTimeFormat("en-US", {
        timeZone:"America/New_York", hour:"numeric", minute:"2-digit",
      }).format(override);
      return { at:override, label:label+" · "+time+" ET", special:true };
    }
    // If a Friday advance moved to Friday afternoon, don't count down to
    // Friday evening again. Skip the slot that the early advance replaced.
    return nextAdvance(replaced > now && Number.isFinite(override) ? replaced : now);
  }

  function remaining(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { nextAdvance, remaining, parseEastern, easternInput, deadlineFor };
    return;
  }

  const clock = document.getElementById("advanceClock");
  const date = document.getElementById("advanceAt");
  const digits = [...clock.querySelectorAll("b")];
  let dashboard;
  let deadline;
  let timer;

  function tick() {
    const now = Date.now();
    if (!deadline || now >= deadline.at) {
      deadline = deadlineFor(now, dashboard);
      document.getElementById("advanceLabel").textContent = deadline.special ? "Special advance" : "Next advance";
      const note = document.getElementById("specialAdvance");
      note.hidden = !deadline.special;
      note.textContent = deadline.special ? "This advance only · "+deadline.label : "";
      date.dateTime = new Date(deadline.at).toISOString();
      date.textContent = deadline.label;
      document.querySelectorAll(".advance-days span").forEach(day => {
        day.classList.toggle("next-day", day.textContent === deadline.day);
      });
    }
    const values = remaining(deadline.at - now);
    values.forEach((value, index) => {
      const text = String(value).padStart(2, "0");
      if (digits[index].textContent !== text) digits[index].textContent = text;
    });
    clock.setAttribute("aria-label", `${values[0]} hours, ${values[1]} minutes, ${values[2]} seconds until the next advance`);
    clock.hidden = false;
    timer = setTimeout(tick, 1000 - now % 1000);
  }

  function sync() {
    clearTimeout(timer);
    if (document.hidden || document.body.dataset.page !== "home") return;
    deadline = null;
    tick();
  }
  window.flockvilleClock = {
    nextAdvance, parseEastern, easternInput, deadlineFor,
    update(settings) { dashboard = settings; sync(); },
  };
  window.addEventListener("hub:navigate", sync);
  window.addEventListener("pagehide", () => clearTimeout(timer));
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); });
  document.addEventListener("visibilitychange", sync);
  sync();
})();
