(() => {
  const S = window.flockvilleSelection;
  const client = supabaseHistoryClient;
  const $ = id => document.getElementById(id);
  const esc = escapeHtml;
  const root = $("selPrivate");
  const onPage = () => document.body.dataset.page === "selection";
  const verified = () => !!(client?.isConfigured() && client.isAuthenticated() && window.flockvilleHub?.isCommissioner());
  const fmt = t => new Date(t).toLocaleString();
  let board, revision, published = [], serial = 0, busy = false, editing = false;
  let announcement = null;
  let discord = {}, teamFilter = "", teamStatus = "all";
  const note = (message="",problem=false) => {
    $("selStatus").textContent = message;
    $("selStatus").classList.toggle("sel-error",problem);
  };
  const channel = "https://discord.com/channels/715769614730133575/1389327755115495525";
  const teamFor = code => S.teams.find(t=>t.id===code);
  const session = () => announcement?.turn_state;
  let lastOrder = "", refreshing = false;
  function latestPick(names,turns) {
    const i=turns.teams.findLastIndex(code=>teamFor(code));
    return i<0 ? "" : "Pick #"+(i+1)+" · "+names[i]+" selected the "+teamFor(turns.teams[i]).name;
  }
  function turnHeader(names,turns) {
    const latest=latestPick(names,turns);
    const count=turns.teams.filter(Boolean).length;
    const live=turns.state==="live";
    const head=live?"Pick #"+turns.next+" · On the clock":turns.state==="paused"?"Picks paused":"Selection complete";
    return `<div class="sel-clock">
      <div><small>${head}</small><strong>${live?esc(names[turns.next-1]||"") :count+" of "+names.length+" assigned"}</strong></div>
      ${latest?`<div class="sel-latest"><small>Latest pick</small><div>${esc(latest)}</div></div>`:""}
      <div class="sel-meter">${count} / ${names.length} picked<progress value="${count}" max="${names.length}" aria-label="Teams assigned"></progress></div>
      ${live?`<a target="_blank" rel="noopener noreferrer" href="${channel}">Open Discord ↗</a>`:""}
    </div>`;
  }
  function orderList(names,turns) {
    return names.length ? `<ol class="sel-order">${names.map((name,i)=>{
      const code=turns?.teams[i], team=teamFor(code);
      const up=turns?.state==="live" && turns.next===i+1;
      const state=team?.name || (code==="SET"?"Assigned":up?"On the clock":"Waiting");
      return `<li${up?' class="sel-current" aria-current="step"':""}>
        <span>${String(i+1).padStart(2,"0")}</span>
        <div><b>${esc(name)}</b>${turns?"<small>"+esc(state)+"</small>":""}</div>
        ${team?`<img width="44" height="44" src="assets/team-logos/${team.id.toLowerCase()}.png" alt="">`:""}
      </li>`;
    }).join("")}</ol>` : "";
  }
  function renderPublic(order) {
    lastOrder=JSON.stringify(order);
    const turns=order.turns;
    published=order.names;
    $("selUpdated").textContent=turns ? "Updates automatically" : published.length ? "Published "+fmt(order.published_at) : "";
    $("selNames").innerHTML=(turns?turnHeader(published,turns):"")+orderList(published,turns) || `<div class="sel-empty">
      <img src="assets/flockville-energy-logo.png" width="132" height="88" alt="">
      <h4>Waiting for the draw</h4>
      <p>The order will appear here when the commissioner publishes it.</p></div>`;
    $("selCopy").hidden=!published.length;
    const status=turns?.state==="live"?"Pick #"+turns.next+" · "+published[turns.next-1]+" is up in Discord."
      :turns?.state==="complete"?"Selection complete.":"Picks paused.";
    $("selPublicStatus").textContent=turns?[latestPick(published,turns),status].filter(Boolean).join(". "):"";
    $("selPublicStatus").className="sel-sr-only";
  }
  function lock(value) {
    busy = value;
    root.inert = value;
    root.setAttribute("aria-busy",String(value));
    $("selRefresh").disabled = value;
    $("selManage").disabled = value;
  }
  function closePrivate() {
    serial++;
    editing = false;
    board = revision = undefined;
    discord = {};
    announcement = null;
    teamStatus = "all";
    teamFilter = "";
    root.replaceChildren();
    root.hidden = true;
    $("selPublic").hidden = false;
    $("selManage").textContent = "Commissioner board";
    $("selManage").hidden = !verified();
    lock(false);
    note();
  }
  async function load() {
    if (!onPage() || busy) return;
    if (!verified()) closePrivate();
    const ticket = ++serial;
    note();
    lock(true);
    try {
      if (!client?.isConfigured()) throw new Error("The selection board requires a league connection.");
      if (editing) {
        const [priv,pub,status] = await Promise.all([
          client.loadSelection(), client.loadTeamOrder(), client.loadAnnouncement().catch(()=>null),
        ]);
        if (ticket !== serial || !verified()) return;
        board = S.validate(priv.board);
        revision = priv.revision;
        announcement = status;
        discord = {};
        renderPublic(pub);
        renderPrivate();
        note("Private board loaded. Changes save to Supabase.");
      } else {
        const order = await client.loadTeamOrder();
        if (ticket === serial) renderPublic(order);
      }
    } catch (e) {
      if (ticket !== serial) return;
      if (!editing) {
        $("selNames").replaceChildren();
        $("selUpdated").textContent = "";
        $("selCopy").hidden = true;
      }
      note(editing ? e.message : "The selection order is unavailable. Try Refresh.",true);
    } finally {
      if (ticket === serial) lock(false);
    }
  }
  $("selRefresh").addEventListener("click",load);
  $("selManage").addEventListener("click",()=>{
    if (editing || !verified()) closePrivate();
    else {
      editing = true;
      root.hidden = false;
      $("selPublic").hidden = true;
      $("selManage").textContent = "Member view";
    }
    load();
  });
  function updateAccess() {
    if (!onPage() || !verified()) closePrivate();
    $("selManage").hidden = !verified();
  }
  window.addEventListener("hub:access",updateAccess);
  window.addEventListener("hub:navigate",()=>{ updateAccess(); if (onPage()) load(); });
  window.addEventListener("pagehide",closePrivate);
  window.addEventListener("pageshow",e=>{ if (e.persisted && onPage()) load(); });

  // Poll only the visible board. An old response must never redraw a
  // signed-out commissioner panel or overwrite an in-flight local change.
  async function followTurns() {
    if (busy || refreshing || document.hidden || !onPage() || !client?.isConfigured()) return;
    const ticket=serial, previous=lastOrder, oldRevision=revision;
    refreshing=true;
    try {
      if (!editing) {
        const pub=await client.loadTeamOrder();
        if (ticket!==serial || busy || editing || previous!==lastOrder || !onPage()) return;
        if (previous!==JSON.stringify(pub)) renderPublic(pub);
      } else if (verified() && board) {
        const current=await client.loadAnnouncement();
        if (!valid(ticket) || busy || revision!==oldRevision || !current ||
            (JSON.stringify(current.turn_state??null)===JSON.stringify(session()??null) &&
             (current.turn_delivered??0)===(announcement?.turn_delivered??0) && current.version===announcement?.version)) return;
        const [priv,pub]=await Promise.all([client.loadSelection(),client.loadTeamOrder()]);
        if (!valid(ticket) || busy || revision!==oldRevision ||
            (current.turn_state && current.turn_state.revision!==priv.revision)) return;
        board=S.validate(priv.board);
        revision=priv.revision;
        announcement=current;
        renderPublic(pub);
        renderPrivate();
        note("Selection board updated.");
      }
      if (ticket===serial && !busy && $("selStatus").dataset.stale) {
        delete $("selStatus").dataset.stale;
        if ($("selStatus").textContent.startsWith("Connection interrupted")) note();
      }
    } catch {
      if (ticket===serial && !busy && onPage()) {
        $("selStatus").dataset.stale="true";
        note("Connection interrupted. Showing the last saved board and retrying.",true);
      }
    } finally { refreshing=false; }
  }
  setInterval(followTurns,5000);
  document.addEventListener("visibilitychange",followTurns);

  async function copy(names) {
    const text = S.discordText(names);
    try {
      await navigator.clipboard.writeText(text);
      note("Selection order copied for Discord.");
    } catch {
      const field = document.createElement("textarea");
      field.readOnly = true;
      field.value = text;
      field.setAttribute("aria-label","Order for Discord");
      $("selStatus").replaceChildren(field);
      field.focus();
      field.select();
    }
  }
  $("selCopy").addEventListener("click",()=>{
    const turns=lastOrder && JSON.parse(lastOrder).turns;
    copy(published.map((name,i)=>{
      const team=teamFor(turns?.teams[i]);
      if (team) return name+" — "+team.name;
      return turns?.state==="live" && turns.next===i+1?name+" — On the clock":name;
    }));
  });

  const button = (action,label,kind="secondary") =>
    `<button type="button" class="sel-${kind}" data-do="${action}">${label}</button>`;
  const option = (value,label,selected) =>
    `<option value="${esc(value)}"${value===selected?" selected":""}>${esc(label)}</option>`;
  function discordPanel() {
    if (discord.configured === false) {
      return `<div class="sel-hint"><b>Connect the league bot</b><ol>
        <li>In the <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">Discord Developer Portal</a>, create the Flockville bot. Enable Server Members Intent under Bot.</li>
        <li>Save its token as <code>FLOCKVILLE_DISCORD_TOKEN</code> in <a href="https://supabase.com/dashboard/project/ybortnssqkjvrzggmfeb/functions/secrets" target="_blank" rel="noopener">Edge Function Secrets</a>. Keep the token out of chat and the roster.</li>
        <li>Reconnect here, install the bot on the league server and refresh. The league role is already set.</li></ol>
        ${button("servers","Reconnect")}</div>`;
    }
    if (!discord.servers) return button("servers","Load Discord servers");
    const install = `<a href="https://discord.com/oauth2/authorize?client_id=${esc(discord.botId)}&amp;scope=bot&amp;permissions=0" target="_blank" rel="noopener">Install bot</a>`;
    if (!discord.servers.length) return `<div class="sel-hint">
      <b>Connect the bot to Flockville</b>
      <p>Install the bot on the league server, then refresh the server list.</p>
      <div class="sel-connect">${install}${button("servers","Refresh servers")}</div></div>`;
    return `<div class="sel-connect">
      <label>Server<select id="selServer">${option("","Choose a server",discord.guild||"")}${discord.servers.map(t=>option(t.id,t.name,discord.guild)).join("")}</select></label>
      ${discord.role?`<div class="sel-role">League role <b>${esc(discord.role.name)}</b></div>`:""}
      <button type="button" data-do="sync" class="sel-primary" ${discord.role?"":"disabled"}>Sync role</button>
      ${install}
      ${button("servers","Refresh servers")}</div>`;
  }
  function inputPanel() {
    const s = board.source;
    return `<div class="sel-panel sel-input">
      <div><h3>Discord roster</h3>
        <p class="sel-muted">${s?`Last sync · ${esc(s.guildName)} / ${esc(s.roleName)} · ${esc(fmt(s.at))}`:"Sync only members with the league role. The role is set automatically."}</p>
        ${discordPanel()}</div>
      <form id="selForm"><label for="selEntry">Add members manually</label>
        <textarea id="selEntry" rows="2" placeholder="One Discord name per line" autocomplete="off"></textarea>
        <button type="submit" class="sel-secondary">Add names</button></form>
      </div>`;
  }
  function memberRow(m, info, position, status) {
    const name = esc(m.name);
    const waiting = status==="waiting", fixed=status==="fixed";
    const options = S.teams.filter(t=>t.id===m.team || info.available.includes(t));
    const slot = fixed?"Set":waiting?"W"+position:String(position).padStart(2,"0");
    return `<div class="sel-person" data-member="${esc(m.id)}">
      <div class="sel-who"><b>${slot}</b><span>${name}</span></div>
      ${board.order.length ? `<span class="sel-muted">${fixed?"Preselected":waiting?"Waitlist":m.team?"Picked":info.pending[0]===m?"Up next":"Pending"}</span>` :
      `<select data-do="limit" aria-label="Placement for ${name}" ${m.team?"disabled":""}>
        ${option(0,"Standard",m.limit)}${option(10,"Top 10",m.limit)}${option(15,"Top 15",m.limit)}</select>`}
      ${waiting ? '<span class="sel-muted">No slot yet</span>' :
        `<select data-do="team" aria-label="Team for ${name}" ${fixed||session()?"disabled":""}>
          ${option("",board.order.length?"Select team":"Unassigned",m.team)}
          ${options.map(t=>option(t.id,t.name,m.team)).join("")}</select>`}
      ${board.order.length?"":`<button class="sel-remove" type="button" data-do="remove" aria-label="Remove ${name}" title="Remove member">×</button>`}
    </div>`;
  }
  function renderTeams() {
    const matches = S.teams.filter(t=>{
      const chosen=board.held.includes(t.id)||board.members.some(m=>m.team===t.id);
      return (teamStatus==="all" || (teamStatus==="taken")===chosen) &&
        (t.name+" "+t.id).toLowerCase().includes(teamFilter.trim().toLowerCase());
    });
    $("selTeams").innerHTML = matches.map(t=>{
      const member=board.members.find(m=>m.team===t.id), held=board.held.includes(t.id);
      return `<button type="button" class="sel-team" data-code="${t.id}" data-do="hold"
        aria-pressed="${Boolean(held||member)}" ${member||session()?"disabled":""}>
        <span style="background:${t.primary};border-bottom-color:${t.secondary}">${t.id}</span>
        <span><b>${esc(t.nickname)}</b><small>${member ? esc(member.name) : held ? session()?"Taken":"Taken · Release":session()?"Open":"Open · Mark taken"}</small></span>
      </button>`;
    }).join("") || "<p>No matching teams.</p>";
  }
  function announcementPanel() {
    const id = announcement?.message_id;
    const hasPost = /^[1-9][0-9]{14,20}$/.test(id || "");
    const pending = announcement?.version > announcement?.delivered;
    const link = hasPost ? channel + "/" + id : channel;
    const status = session() ? "Discord selection order" : pending ? "Discord update pending" : !announcement ? "Discord status unavailable" :
      hasPost && published.length ? "Order posted to Discord" : "Discord announcements";
    const detail = session() ? "The bot updates this message as coaches pick." : pending ? (published.length ? "Retry the published order without changing the draw." :
        "Retry to clear the old names from Discord.") :
      !announcement ? "Refresh to check the latest delivery." :
      hasPost ? "Republishing edits the same post without pinging members again." :
      "Publish silently or opt in to notifying everyone linked to the order.";
    return `<div class="sel-notice${pending?" pending":""}">
      <div><h4>${status}</h4><p class="sel-muted">${detail}</p></div>
      <div class="sel-actions">
        <a href="${link}" target="_blank" rel="noopener noreferrer">${hasPost?"View message":"Open channel"} ↗</a>
        ${pending ? button("retry","Retry Discord","primary") : button("check","Check Discord")}
        ${!session() && !published.length?button("setup","Connect Discord picks"):""}
      </div>
    </div>`;
  }

  function turnPanel(unchanged,info) {
    const t=session();
    if (!t) {
      if (!unchanged || !announcement?.message_id || announcement.version!==announcement.delivered ||
          board.source?.guild!=="715769614730133575" || board.source?.role!=="1141436046073155595" || !info.pending.length) return "";
      const missing=info.pending.filter(m=>!/^d[1-9]\d{14,20}$/.test(m.id)).length;
      return `<div class="sel-panel sel-launch">
        <div><h3>Discord picks</h3>
        <p class="sel-muted">The bot tags one coach at a time, starting with ${esc(info.pending[0].name)}. Each coach confirms a team in Discord.</p>
        ${missing?`<p class="sel-muted">${missing} unlinked. Record those picks here when their turns come up.</p>`:""}
        <label class="sel-sharing"><input id="selShareTeams" type="checkbox" checked> Show confirmed picks and the next coach on the public Hub</label></div>
        ${button("begin","Start Discord picks","primary")}
      </div>`;
    }
    const pending=t.revision>announcement.turn_delivered;
    const live=t.state==="live";
    const member=info.active[t.next-1];
    return `<div class="sel-panel sel-running">
      ${turnHeader(published,t)}
      <div class="sel-section">
        <p class="sel-muted">${t.shared?"Confirmed picks are public.":"Only names are public on the Hub."} Preselections stay private.</p>
        <div class="sel-actions">
          ${pending?button("retryTurn","Retry Discord delivery","primary"):""}
          ${t.state==="complete"?"":live?button("pause","Pause picks"):button("resume","Resume picks","primary")}
        </div>
      </div>
      ${pending?'<p class="sel-muted">The Hub has saved this update. Discord delivery is pending.</p>':""}
      ${live && member?`<details><summary>Record a pick for ${esc(member.name)}</summary>
        <div class="sel-sub"><label>Available teams<select id="selOnBehalf">${option("","Choose a team","")}${info.available.map(t=>option(t.id,t.name,"")).join("")}</select></label>
        ${button("record","Confirm pick")}</div></details>`:""}
    </div>`;
  }

  async function turnAction(action) {
    const t=session();
    let team;
    if (action==="setup") {
      if (!confirm("Connect this bot’s team picker to Flockville? This sets an empty Discord interactions URL. No messages will be sent.")) return;
    } else if (action==="begin") {
      const shared=$("selShareTeams")?.checked;
      if (!confirm("Start Discord picks and tag the first linked coach? The bot will connect its Discord interactions URL if needed. "+
        (shared?"New picks will appear on the public Hub and in Discord.":"The Hub will show names only. Picks will appear in Discord.")+
        " Unpublish to return to manual editing.")) return;
      action=shared?"start":"start_private";
    } else if (action==="record") {
      team=$("selOnBehalf")?.value;
      if (!teamFor(team)) return note("Select an available team.",true);
      if (!confirm("Confirm the "+teamFor(team).name+" for "+published[t.next-1]+" and advance the order?")) return;
    } else if (action==="retryTurn") action="retry";
    else if (action==="resume" && !confirm("Resume Discord picks and tag the current coach?")) return;
    const ticket=serial;
    lock(true);
    note("Updating Discord picks…");
    let outcome="", problem=false;
    try {
      const result=await client.manageTurns(action,revision,team);
      problem=!!result.warning;
      outcome=result.warning || (action==="setup"?"Discord picks connected. Start them after you publish the order.":"Discord and the Hub are up to date.");
    } catch(e) { problem=true; outcome=e.message; }
    finally { if (ticket===serial) lock(false); }
    if (!valid(ticket)) return;
    if (action==="setup") return note(outcome,problem);
    const reload=load();
    const refreshTicket=serial;
    await reload;
    if (valid(refreshTicket) && !$("selStatus").classList.contains("sel-error")) note(outcome,problem);
  }

  function renderPrivate() {
    if (!editing || !verified() || !board) return;
    const info = S.summary(board);
    const drawn = board.order.length > 0;
    const names=S.publicNames(board);
    const unchanged = published.length && JSON.stringify(names) === JSON.stringify(published);
    const draft = $("selEntry")?.value || "";
    const status = !published.length ? "Unpublished" : unchanged ? "Order published" : "An earlier order is still public";
    const group=(members,label,kind)=>members.length ? `<h4 class="sel-group">${label}</h4>${members.map((m,i)=>memberRow(m,info,i+1,kind)).join("")}` : "";
    root.innerHTML=`
      <div class="sel-strip"><strong>Commissioner only</strong><span>${status}</span>
        <div class="sel-actions">
          ${names.length && !session()?button("preview","Preview order"):""}
          ${published.length?button("withdraw","Unpublish"):""}
          ${names.length && !unchanged && !announcement?.message_id && info.active.some(m=>m.id.startsWith("d"))?`<label class="sel-sharing"><input type="checkbox" id="selNotifyAll"> Tag all linked coaches</label>`:""}
          ${names.length && !unchanged?button("publish","Publish order","primary"):""}
        </div>
      </div>
      ${announcementPanel()}
      ${turnPanel(unchanged,info)}
      <div class="sel-stats">
        ${[["Members",board.members.length],["Teams open",info.available.length],["Teams taken",32-info.available.length],
          [drawn?"Picks left":"Draw slots",drawn?info.pending.length:info.active.length],
          ["Unfilled slots",info.vacant],["Waitlist",info.waiting.length]].map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join("")}
      </div>
      <div id="selPreview" class="sel-panel" hidden></div>
      ${drawn?"":inputPanel()}
      <div class="sel-jumps">
        ${button("rosterJump","Member list")}
        ${button("teamJump","Team availability")}
      </div>
      <div class="sel-columns">
        <div class="sel-panel" id="selRosterPanel" tabindex="-1"><div class="sel-section"><h3>${drawn?"Selection order":"Member list"}</h3>
          ${session()?"":drawn?button("reopen","Reopen setup"):button("draw","Generate order","primary")}</div>
          <p class="sel-muted">${session()?"Picks sync from Discord. Unpublish to change the roster or correct a team.":drawn?"Choose teams next to each member. Releasing a team reopens it without changing the order.":
            "Set a private Top 10 or Top 15 guarantee, or use Standard. Members with a team already assigned skip the draw."}</p>
          ${!drawn && info.waiting.length ? `<p class="sel-hint">${info.waiting.length} members will join the waitlist after the draw.</p>` : ""}
          ${drawn ? info.active.map((m,i)=>memberRow(m,info,i+1)).join("")+group(info.waiting,"Waitlist","waiting")+group(info.fixed,"Preselected","fixed")
            :board.members.map((m,i)=>memberRow(m,info,i+1)).join("") || '<div class="sel-empty"><h4>Start your roster</h4><p>Sync a Discord role or add members above.</p></div>'}
        </div>
        <div class="sel-panel" id="selTeamPanel" tabindex="-1"><div class="sel-section"><h3>Teams</h3><b>${info.available.length} of 32 open</b></div>
          <p class="sel-muted">${session()?"Teams are removed from the Discord menu as soon as a coach confirms.":"Mark teams taken outside the draw. To release an assigned team, change it on the member list."}</p>
          <div class="sel-search">
            <input type="search" id="selSearch" placeholder="Find a team" aria-label="Find a team" value="${esc(teamFilter)}">
            <select id="selTeamStatus" aria-label="Team status">${option("all","All teams",teamStatus)}${option("open","Open",teamStatus)}${option("taken","Taken",teamStatus)}</select>
          </div><div id="selTeams"></div>
        </div>
      </div>
      <div class="sel-bottom"><span>Only commissioners can see guarantees, reservations and the waitlist.</span>
        ${session()?"":button("reset","Reset board","danger")}</div>`;
    renderTeams();
    if ($("selEntry")) $("selEntry").value = draft;
    $("selForm")?.addEventListener("submit",e=>{
      e.preventDefault();
      commit(()=>S.change(board,"add",null,$("selEntry").value),"save","Members added.",true);
    });
    $("selSearch").addEventListener("input",e=>{teamFilter=e.target.value;renderTeams();});
  }

  function valid(ticket) { return ticket===serial && editing && verified() && onPage(); }
  async function commit(make, action="save", message="Saved.", clearDraft=false) {
    if (!board || !verified() || busy) return;
    const ticket=serial;
    lock(true);
    try {
      const next = make();
      let result;
      if (action !== "save") {
        note(action === "publish" ? "Publishing the order to the Hub and Discord…" : "Updating the Hub and Discord…");
        result = await client.announceSelection(action,revision,action==="publish" && $("selNotifyAll")?.checked);
        if (result?.revision !== revision + 1) throw new Error("Refresh to check the latest publication.");
      }
      const updated = result ? result.revision : await client.saveSelection(revision,next);
      if (!valid(ticket)) return;
      revision=updated;
      board=next;
      if (clearDraft && $("selEntry")) $("selEntry").value="";
      if (action==="reset") { discord={}; teamFilter="";teamStatus="all"; }
      if (result) {
        const latest = result.status || await client.loadAnnouncement().catch(()=>null);
        if (!valid(ticket)) return;
        announcement = latest;
        const pub = await client.loadTeamOrder();
        if (!valid(ticket)) return;
        renderPublic(pub);
      }
      renderPrivate();
      if (result?.warning) {
        note((action==="publish" ? "Order live on the Hub. " : "Order hidden on the Hub. ") +
          "Discord update pending. " + result.warning, true);
      } else {
        note(message);
      }
    } catch(e) {
      if (!valid(ticket)) return;
      renderPrivate();
      note(e.message,true);
    } finally { if (ticket===serial) lock(false); }
  }
  async function checkDelivery(action) {
    const ticket = serial;
    const retry = action === "retry";
    if (retry && !(announcement?.version > announcement?.delivered)) return;
    lock(true);
    note(retry ? "Retrying the published Discord update…" : "Checking channel permissions…");
    try {
      const result = await client.announceSelection(action, retry ? announcement.version : undefined);
      if (!valid(ticket)) return;
      if (!retry) {
        if (!result?.ready) throw new Error("Could not confirm the bot permissions.");
        note("Discord is ready. The bot can send messages and embed links in this channel.");
        return;
      }
      if (result?.warning) throw new Error(result.warning);
      if (result?.status?.delivered !== announcement.version) throw new Error("The order changed. Refresh the board.");
      announcement = result.status;
      renderPrivate();
      note("Discord is up to date.");
    } catch(e) {
      if (valid(ticket)) note(e.message,true);
    } finally { if (ticket === serial) lock(false); }
  }

  async function connect(action, guild) {
    if (!verified() || busy || !board || board.order.length) return;
    const ticket=serial;
    lock(true);
    note("Loading Discord…");
    let next;
    try {
      if(action==="servers"){
        const setup=await client.discordRoster("servers");
        if (!valid(ticket)) return;
        discord=setup;
        const last=board.source?.guild;
        const server=setup.servers?.length===1 ? setup.servers[0] : setup.servers?.find(s=>s.id===last);
        if (server) { action="roles"; guild=server.id; }
      }
      if (action==="roles") {
        // Forget any previous match before checking another server.
        Object.assign(discord,{guild,role:null});
        if (guild) {
          const data=await client.discordRoster("roles",guild);
          if (!valid(ticket)) return;
          if (data.configured===false) discord=data;
          else if (data.roles?.length===1 && data.roles[0]?.id) discord.role=data.roles[0];
          else throw new Error("Unable to verify the league role on this server. Refresh servers.");
        }
      }
      if (action==="sync") {
        const server=discord.servers.find(s=>s.id===discord.guild);
        const role=discord.role;
        if (!server || !role) throw new Error("Select the server with the league role.");
        const data=await client.discordRoster("members",server.id,role.id);
        if (!valid(ticket)) return;
        if (!data.members?.length) throw new Error("No eligible members found. The saved roster is unchanged.");
        const source={guild:server.id,role:role.id,guildName:server.name,roleName:role.name,at:new Date().toISOString()};
        const preview=S.change(board,"sync",null,{members:data.members,source});
        const removed=board.members.filter(m=>m.id.startsWith("d")&&!preview.members.some(p=>p.id===m.id));
        const warning=removed.length?"\nLeaving the roster: "+removed.map(m=>m.name).join(", "):"";
        if(confirm(`Sync ${data.members.length} members from ${server.name} / ${role.name}? Manual entries stay on the board. Matching users keep their settings.${warning}`)) next=preview;
      }
      if (!valid(ticket)) return;
      note();
      renderPrivate();
    } catch(e) {
      if(valid(ticket)){renderPrivate();note(e.message,true);}
    } finally { if(ticket===serial) lock(false); }
    if (next && valid(ticket)) commit(()=>next,"save","Discord roster synced.");
  }
  root.addEventListener("change",e=>{
    if(!verified()||busy||!board)return;
    const field=e.target;
    if(field.id==="selServer")return connect("roles",field.value);
    if(field.id==="selTeamStatus"){teamStatus=field.value;renderTeams();return;}
    const row=field.closest("[data-member]");
    if(row && ["team","limit"].includes(field.dataset.do)){
      commit(()=>S.change(board,field.dataset.do,row.dataset.member,field.value));
    }
  });
  root.addEventListener("click",e=>{
    const control=e.target.closest("button[data-do]");
    if(!control||!board||busy||!verified())return;
    const action=control.dataset.do;
    switch(action){
      case "rosterJump": case "teamJump": {
        const target = $(action==="teamJump" ? "selTeamPanel" : "selRosterPanel");
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"start"});
        return;
      }
      case "setup": case "begin": case "pause": case "resume": case "retryTurn": case "record": return turnAction(action);
      case "check": case "retry": return checkDelivery(action);
      case "servers": case "sync": return connect(action);
      case "hold": return commit(()=>S.change(board,"hold",control.dataset.code));
      case "remove": return commit(()=>S.change(board,"remove",control.closest("[data-member]").dataset.member));
      case "draw": {
        if ($("selEntry")?.value.trim()) return note("Add or clear the typed names before drawing.",true);
        return commit(()=>S.draw(board),"save","Order generated. Preview it before publishing.");
      }
      case "reopen":
        if (confirm("Remove the draw order and reopen setup? Existing team choices stay assigned and skip the next draw. The published order stays visible until you unpublish or replace it.")) {
          commit(()=>S.change(board,"reopen"));
        }
        return;
      case "preview": {
        const preview=$("selPreview");
        preview.hidden=!preview.hidden;
        control.textContent=preview.hidden?"Preview order":"Close preview";
        const names=S.publicNames(board);
        preview.innerHTML=`<div class="sel-section"><h3>Member preview</h3>${button("copy","Copy for Discord")}</div>${orderList(names)}`;
        return;
      }
      case "copy": return copy(S.publicNames(board));
      case "publish":
        if (confirm("Publish the numbered order on the Hub and in the Flockville Discord channel? " +
          (announcement?.message_id ? "This will update the existing post." : $("selNotifyAll")?.checked ? "All linked coaches will be tagged." : "The roster will be posted silently.") +
          " Teams, guarantees and the waitlist stay private.")) {
          commit(()=>board,"publish","Order published on the Hub and Discord.");
        }
        return;
      case "withdraw":
        if (confirm("Stop any Discord picks and hide the order on the Hub and Discord? Previous turn buttons will no longer work. Your private board stays saved.")) {
          commit(()=>board,"withdraw","Order unpublished.");
        }
        return;
      case "reset":
        if(confirm("Clear the selection board, every team choice and the published order on the Hub and Discord? This cannot be undone. Draft lottery history is separate.")) {
          commit(()=>S.empty(),"reset","Selection board cleared.",true);
        }
    }
  });
  updateAccess();
  if (onPage()) load();
})();
