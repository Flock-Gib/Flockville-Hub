// Search terms, topics and position codes are shareable. Player ratings stay local.
(() => {
  const rules = globalThis.leagueRules;
  const $ = id => document.getElementById(id);
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function updateQuery(values) {
    const url = new URL(location.href);
    for (const [key,value] of Object.entries(values)) {
      if (value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    history.replaceState(history.state, "", url);
  }

  // Illustrative base odds only. This control does not access the commissioner's state.
  const teams = $("exampleTeams");
  for (let count = 2; count <= 32; count++) teams.add(new Option(count + " teams", count));
  teams.value = "8";
  function exampleOdds() {
    const weights = Array.from({ length: Number(teams.value) }, (_,i) => getBallCount(i));
    const total = weights.reduce((sum,n) => sum+n,0);
    $("exampleTotals").value = total + " total balls";
    const groups = $("sampleTiers");
    groups.replaceChildren();
    for (const n of new Set(weights)) {
      const row = el("span");
      const first = weights.indexOf(n) + 1;
      const last = weights.lastIndexOf(n) + 1;
      row.append(el("small", first === last ? "Slot " + first : `Slots ${first}–${last}`),
        el("b", (n * 100 / total).toFixed(1) + "%"),
        el("small", n + (n === 1 ? " ball" : " balls") + " per team"));
      groups.append(row);
    }
  }
  teams.addEventListener("change",exampleOdds);
  exampleOdds();

  const list = $("rulesList");
  const handbook = $("liveHandbook");
  const search = $("ruleQuery");
  const topic = $("ruleTopic");
  const expand = $("expandRules");
  for (const t of rules.topics) topic.add(new Option(t.title, t.id));
  function updateToggle() {
    expand.textContent = list.querySelector("details:not([open])") ? "Expand all" : "Collapse all";
  }
  function renderRules() {
    const results = rules.matchingTopics(search.value,topic.value);
    list.replaceChildren();
    const filtered = search.value.trim() || topic.value;
    $("rulesCount").textContent = results.length === 1 ? "1 topic" : `${results.length} topics`;
    expand.hidden = !results.length;
    if (!results.length) list.append(el("p","No matching topics. Try fewer words or clear the filters."));
    for (const t of results) {
      const details = el("details");
      details.open = Boolean(filtered);
      const summary = el("summary",t.title);
      const number = el("span",String(t.page).padStart(2,"0"),"rule-number");
      number.setAttribute("title","Handbook section " + number.textContent);
      summary.prepend(number);
      const body = el("div", null, "rules-body");
      if (t.positions) {
        const link = el("a","Open position checker →","chart-link");
        link.href = "?page=conversions&from=" + t.positions[0];
        body.append(link);
      }
      for (const [label, description, variant, move] of t.rows) {
        const row = el(move ? "a" : "div", null, "rule-row" + (variant ? " rule-" + variant : ""));
        if (move) row.href = `?page=conversions&from=${move.from}&to=${move.to}`;
        row.append(el("strong",label),el("span",description));
        body.append(row);
      }
      const link = el("a", "Open live handbook ↗", "chart-link");
      link.href = handbook.href;
      link.target = handbook.target;
      link.rel = handbook.rel;
      body.append(link);
      details.append(summary, body);
      list.append(details);
    }
    updateToggle();
  }
  function filterRules() {
    updateQuery({rule:search.value,topic:topic.value});
    renderRules();
  }
  list.addEventListener("toggle",updateToggle,true);
  expand.addEventListener("click",() => {
    const open = !!list.querySelector("details:not([open])");
    list.querySelectorAll("details").forEach(t => t.open = open);
    updateToggle();
  });
  $("clearRules").addEventListener("click",() => {
    search.value = topic.value = "";
    filterRules();
    search.focus();
  });
  search.addEventListener("input",filterRules);
  topic.addEventListener("change",filterRules);

  const from = $("moveFrom");
  const to = $("moveTo");
  const ratings = $("ratings");
  const result = $("moveResult");
  const sources = [...new Set(rules.moves.map(m => m.from))];
  function positionOption(code) {
    return new Option(code + " · " + rules.positions[code], code);
  }
  for (const code of sources) from.add(positionOption(code));
  function setDestinations(requested) {
    const options = rules.moves.filter(m => m.from === from.value);
    to.replaceChildren(...options.map(m => positionOption(m.to)));
    if (requested && options.some(m => m.to === requested)) to.value = requested;
  }
  function fieldInput(key) {
    const label = el("label",rules.fields[key]);
    const threshold = rules.findMove(from.value,to.value).requirements[key];
    if (key !== "IRL") {
      const hint = key === "HGT" ? "Under 6′6″" : (threshold < 0 ? "Max " : "Min ") + Math.abs(threshold);
      label.append(el("small",hint,"rating-hint"));
    }
    let control;
    if (key === "IRL" || key === "HGT") {
      control = el("select");
      control.add(new Option(key === "IRL" ? "Choose an answer" : "Choose height",""));
      if (key === "HGT") {
        for (let n = 48; n <= 95; n++) control.add(new Option(`${Math.floor(n / 12)}′${n % 12}″`, n));
      } else {
        control.add(new Option("Yes","1"));
        control.add(new Option("No","0"));
      }
    } else {
      control = el("input");
      control.type = "text";
      control.inputMode = "numeric";
      control.placeholder = key === "WGT" ? "Pounds" : key === "AGE" ? "Years" : "0–99";
      control.autocomplete = "off";
    }
    control.dataset.field = key;
    control.id = "value-" + key;
    control.setAttribute("aria-label",rules.fields[key]);
    label.append(control);
    ratings.append(label);
  }
  function renderResult() {
    const values = Object.fromEntries(Array.from(ratings.querySelectorAll("[data-field]"), node => [node.dataset.field, node.value]));
    const check = rules.evaluate(from.value,to.value,values);
    const titles = { unlisted:"Move not listed", invalid:"Check your entries", ineligible:"Requirements not met",
      incomplete:"Enter player details", eligible:"Meets the requirements", "no-ratings":"No ratings required" };
    result.dataset.status = check.status;
    result.replaceChildren(el("p",from.value + " → " + to.value,"kicker"),el("h3",titles[check.status]));
    if (check.status === "unlisted") {
      result.append(el("p","This position change is not in the handbook. Ask a commissioner."));
      return;
    }
    const reasons = {missing:"Needed",invalid:"Invalid",fail:"Miss",pass:"Met"};
    for (const c of check.checks) {
      const row = el("div",null,"check-row " + c.state);
      row.append(el("span",c.requirement),el("strong",reasons[c.state]));
      $("value-" + c.field).setAttribute("aria-invalid",String(c.state === "invalid"));
      result.append(row);
    }
    if (check.status === "invalid") result.append(el("p","Use whole numbers. Ratings must be 0–99. Age and weight must be positive."));
    result.append(el("p",check.approval ? "Commissioner approval required." : "No separate approval listed. Wait for league clearance.","approval"));
  }
  function refreshMove(save = true) {
    ratings.replaceChildren();
    const move = rules.findMove(from.value,to.value);
    if (move) {
      const keys = Object.keys(move.requirements);
      keys.forEach(fieldInput);
      if (!keys.length) ratings.append(el("p","The handbook lists no attribute thresholds for this move."));
    }
    const section = rules.topics.find(t => t.positions?.includes(from.value));
    $("conversionReference").href = "?page=rules&topic=" + section.id;
    if (save) updateQuery({from:from.value,to:to.value});
    renderResult();
  }
  from.addEventListener("change",() => { setDestinations(); refreshMove(); });
  to.addEventListener("change",() => refreshMove());
  ratings.addEventListener("input",renderResult);
  $("resetMove").addEventListener("click",() => {
    refreshMove();
    (ratings.querySelector("[data-field]") || from).focus();
  });
  function showTool() {
    const page = document.body.dataset.page;
    const params = new URL(location.href).searchParams;
    if (page === "rules") {
      search.value = params.get("rule") || "";
      topic.value = rules.topics.some(t => t.id === params.get("topic")) ? params.get("topic") : "";
      renderRules();
    } else if (page === "conversions") {
      const start = params.get("from");
      from.value = sources.includes(start) ? start : "WR";
      const end = params.get("to");
      setDestinations(end);
      if ((start && !sources.includes(start)) || (end && !rules.findMove(from.value, end))) {
        to.add(new Option("Select a listed move", ""), 0);
        to.value = "";
      }
      refreshMove(false);
    }
  }
  window.addEventListener("hub:navigate",showTool);
  showTool();
})();
