(() => {
  const $ = id => document.getElementById(id);
  const client = supabaseHistoryClient;
  const clock = window.flockvilleClock;
  const editor = document.querySelector(".hub-editor");
  const status = $("advancePostStatus");
  let preview = null;
  let dirty = false;
  let cleared = false;
  let posting = false;
  let current = null;
  let editVersion = 0;

  // Browsers without the native install prompt get local instructions.
  // No service worker caches the dashboard, credentials or live selections.
  let installPrompt;
  const standalone = matchMedia("(display-mode: standalone)");
  function installVisibility() {
    $("installBox").hidden = standalone.matches || navigator.standalone === true;
  }
  installVisibility();
  standalone.addEventListener?.("change", installVisibility);
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    $("installHub").firstChild.textContent = "Install Flockville ";
    $("installHelp").hidden = true;
    $("installHub").setAttribute("aria-expanded","false");
  });
  window.addEventListener("appinstalled", () => {
    $("installBox").hidden = true;
    installPrompt = null;
  });
  $("installHub").addEventListener("click", async () => {
    if (installPrompt) {
      const event = installPrompt;
      installPrompt = null;
      try {
        await event.prompt();
        if ((await event.userChoice).outcome === "accepted") return;
      } catch { /* Show the browser menu steps below. */ }
    }
    const help = $("installHelp");
    help.textContent = "iPhone or iPad — Open this page in Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown. Android — Open in Chrome, tap ⋮, then Add to Home screen or Install app. On a computer, use your browser’s install option if available.";
    help.hidden = !help.hidden;
    $("installHub").setAttribute("aria-expanded", String(!help.hidden));
  });

  function clearPreview() {
    editVersion++;
    preview = null;
    $("advancePreview").hidden = true;
    status.textContent = "";
  }

  function edited() {
    dirty = true;
    clearPreview();
    $("hubSaveStatus").textContent = "";
  }
  editor.addEventListener("input", edited);
  $("clearOverride").addEventListener("click", () => {
    cleared = true;
    $("hubOverride").value = "";
    edited();
    $("hubSaveStatus").textContent = "Publish the dashboard to restore the regular schedule.";
  });
  function apply(settings) {
    cleared = false;
    current = settings;
    dirty = false;
    clearPreview();
    $("hubWeek").value = current?.week_label || "";
    const at = Date.parse(current?.advance_override_at);
    $("hubOverride").value = at > Date.now() ? clock.easternInput(at) : "";
    $("overrideHint").textContent = at <= Date.now() && Date.parse(current?.advance_replaces_at) > Date.now()
      ? "The early advance has passed. The original slot will be skipped unless you restore the regular schedule."
      : "Optional. Changes the next advance only. Publish to apply or clear it.";
    clock.update(current);
  }
  function settings() {
    const field = $("hubOverride");
    if (field.validity.badInput || !field.validity.valid) throw new Error("Enter a complete Eastern date and time.");
    const now = Date.now();
    const at = field.value ? clock.parseEastern(field.value) : null;
    const old = Date.parse(current?.advance_override_at);
    const early = old <= now && Date.parse(current?.advance_replaces_at) > now;
    const keep = old === at || (early && !at && !cleared);
    if (at && at <= now && !keep) throw new Error("The special advance must be in the future.");
    return {
      week_label:$("hubWeek").value.trim(),
      advance_override_at:keep ? current.advance_override_at : at ? new Date(at).toISOString() : null,
      advance_replaces_at:keep ? current.advance_replaces_at : at ? new Date(clock.deadlineFor(now,early ? current : null).at).toISOString() : null,
    };
  }


  // Only tiny public flags are requested here. Selection setup, names and picks
  // stay out of the homepage. Poll while visible and discard late responses.
  let timer;
  let epoch = 0;
  const onHome = () => document.body.dataset.page === "home" && !document.hidden;
  function highlight(data) {
    const selection = data?.selection_live === true;
    const lottery = data?.lottery_live === true;
    $("selectionNow").hidden = !selection;
    $("lotteryNow").hidden = !lottery;
    $("homeHappening").hidden = !selection && !lottery;
    $("tool-selection").classList.toggle("live-tool",selection);
    $("tool-live").classList.toggle("live-tool",lottery);
  }
  function watch(reload) {
    async function refresh(id) {
      if (!onHome() || !client?.isConfigured() || id !== epoch) return;
      const data = await client.loadHomeActivity().catch(()=>null);
      if (id !== epoch || !onHome()) return;
      highlight(data);
      if (data?.updated_at && current?.updated_at && data.updated_at !== current.updated_at && !dirty && !posting) reload();
      timer = setTimeout(() => refresh(id),30000);
    }
    function sync() {
      clearTimeout(timer);
      if (!onHome()) highlight(null);
      refresh(++epoch);
    }
    window.addEventListener("hub:navigate",sync);
    window.addEventListener("pageshow",event => { if (event.persisted) sync(); });
    document.addEventListener("visibilitychange",sync);
    sync();
  }

  function ready() {
    if (!client?.isAuthenticated() || !window.flockvilleHub?.isCommissioner()) {
      status.textContent = "Sign in as a commissioner first.";
      return false;
    }
    if (dirty || !current) {
      status.textContent = "Publish the dashboard before previewing an advance.";
      return false;
    }
    return !posting;
  }
  function busy(value) {
    posting = value;
    $("previewAdvance").disabled = value;
    $("sendAdvance").disabled = value;
  }
  $("previewAdvance").addEventListener("click", async () => {
    if (!ready()) return;
    clearPreview();
    const version = editVersion;
    busy(true);
    status.textContent = "Loading the published advance…";
    try {
      const draft = await client.weeklyPost();
      if (version !== editVersion) return;
      if (draft.version !== current.updated_at) throw new Error("Dashboard changed. Refresh before posting.");
      $("advancePostHeading").textContent = draft.title;
      $("advancePostText").textContent = draft.text;
      $("advancePostLinks").replaceChildren(...draft.links.map(link => {
        const a = document.createElement("a");
        a.href = link.url;
        a.textContent = link.label+" ↗";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        return a;
      }));
      $("advancePreview").hidden = false;
      preview = draft;
      status.textContent = "Discord will show the deadline in each coach’s time zone.";
    } catch (error) { status.textContent = error.message; }
    finally { busy(false); }
  });
  $("copyAdvance").addEventListener("click", async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview.copy);
      status.textContent = "Copied for Discord.";
    } catch { window.prompt("Copy the Discord post",preview.copy); }
  });
  $("sendAdvance").addEventListener("click", async () => {
    if (!ready() || !preview || !confirm("Send this advance to the weekly Discord channel now? No one will be tagged.")) return;
    const draft = preview;
    busy(true);
    status.textContent = "Posting to Discord…";
    try {
      const result = await client.weeklyPost(draft);
      clearPreview();
      const a = document.createElement("a");
      a.textContent = "View post ↗";
      a.href = result.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      status.replaceChildren(result.existing ? "Already posted. " : "Posted to Discord. ",a);
    } catch (error) { status.textContent = error.message; }
    finally { busy(false); }
  });
  window.addEventListener("hub:access",clearPreview);
  window.flockvilleGameDay = {
    apply,settings,watch,
    editing:() => dirty || posting,
  };
})();
