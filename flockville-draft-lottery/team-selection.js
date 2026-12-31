// A team selection is a separate event from the draft pick lottery.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./lottery-team-branding.js"));
  else root.flockvilleSelection = factory(root.lotteryTeamBranding);
})(globalThis, ({ TEAM_IDENTITIES }) => {
  const teams = TEAM_IDENTITIES;
  const codes = teams.map(t => t.id);
  const empty = () => ({ members: [], held: [], order: [], source: null });
  const norm = value => value.normalize("NFKC").trim().replace(/^@/, "").toLowerCase();
  function check(ok, message) { if (!ok) throw new Error(message); }
  function summary(b) {
    const byId = new Map(b.members.map(m => [m.id, m]));
    const fixed = b.members.filter(m => m.team && !b.order.includes(m.id));
    const pool = b.order.length ? b.order.map(id => byId.get(id)) : b.members.filter(m => !m.team);
    const capacity = codes.length - b.held.length - fixed.length;
    const active = pool.slice(0,capacity);
    const waiting = pool.slice(capacity);
    const available = teams.filter(t => !b.held.includes(t.id) && !b.members.some(m => m.team === t.id));
    const pending = active.filter(m => !m.team);
    return { fixed, pool, capacity, active, waiting, available, pending, vacant: capacity - active.length };
  }
  function validate(b) {
    check(b && Array.isArray(b.members) && Array.isArray(b.held) && Array.isArray(b.order), "Invalid board.");
    const ids = new Set(), names = new Set(), used = new Set();
    for (const t of b.held) {
      check(codes.includes(t) && !used.has(t), "Choose an available team.");
      used.add(t);
    }
    for (const m of b.members) {
      check(typeof m.id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(m.id) && !ids.has(m.id), "Duplicate or invalid member.");
      check(typeof m.name === "string" && norm(m.name) && m.name.length <= 64 && !/[\u0000-\u001f\u007f]/.test(m.name) &&
        !/@(?:everyone|here)\b|<@&/i.test(m.name), "Use a member name up to 64 characters. Group mentions are excluded.");
      check(!names.has(norm(m.name)), "That member is already listed.");
      check([0,10,15].includes(m.limit), "Choose a valid range.");
      if (m.team) {
        check(codes.includes(m.team) && !used.has(m.team), "That team is already taken.");
        used.add(m.team);
      }
      ids.add(m.id);
      names.add(norm(m.name));
    }
    check(new Set(b.order).size === b.order.length && b.order.every(id => ids.has(id)), "Invalid selection order.");
    if (b.order.length) check(b.members.every(m => b.order.includes(m.id) || m.team), "Reopen setup to release a preselected member.");
    const { pool, capacity, waiting } = summary(b);
    const ten = pool.filter(m => m.limit === 10).length;
    const all = pool.filter(m => m.limit).length;
    check(ten <= Math.min(10,capacity), "Too many Top 10 guarantees for the available slots.");
    check(all <= Math.min(15,capacity), "Top 10 and Top 15 guarantees together exceed the available slots.");
    if (b.order.length) {
      check(pool.every((m,i) => !m.limit || i < m.limit), "The order conflicts with a guaranteed range.");
      check(!waiting.some(m => m.team || m.limit), "That would move a guaranteed or assigned member to the waitlist. Release a different slot first.");
    }
    return b;
  }
  function index(n) {
    const high = 2 ** 32;
    const end = high - (high % n);
    const buffer = new Uint32Array(1);
    do { crypto.getRandomValues(buffer); } while (buffer[0] >= end);
    return buffer[0] % n;
  }
  function draw(board, choose = index) {
    const b = structuredClone(validate(board));
    const {pool,capacity} = summary(b);
    check(!b.order.length, "Reopen setup before drawing again.");
    check(capacity > 0 && pool.length, "Add members and make at least one team available.");
    const order = Array(pool.length);
    // Random distinct positions in nested ranges. A Top 15 member is also
    // eligible for slots 1–10 that weren't used by the tighter constraint.
    for (const limit of [10,15,0]) {
      const count = limit ? Math.min(limit,capacity,pool.length) : pool.length;
      const slots = Array.from({length:count},(_,i)=>i).filter(i => !order[i]);
      for (const member of pool.filter(m => m.limit === limit)) {
        const pos = choose(slots.length);
        order[slots[pos]] = member.id;
        slots[pos] = slots[slots.length - 1];
        slots.pop();
      }
    }
    return validate({...b,order});
  }
  function change(board, command, id, value) {
    const b = structuredClone(validate(board));
    const m = b.members.find(row => row.id === id);
    if (["remove","limit","add","sync"].includes(command)) check(!b.order.length, "Reopen setup to edit the roster.");
    if (["remove","limit","team"].includes(command)) check(m, "Member no longer listed.");
    switch (command) {
      case "hold":
        check(codes.includes(id) && !b.members.some(p => p.team === id), "Release the assigned team first.");
        b.held = b.held.includes(id) ? b.held.filter(t => t !== id) : [...b.held,id];
        break;
      case "team":
        if (b.order.length) check(summary(b).active.some(p => p.id === id), "Only active picks can choose teams. Reopen setup to edit preselected teams.");
        m.team = value;
        break;
      case "limit": m.limit = Number(value); break;
      case "remove":
        check(!m.team, "Release this member’s team first.");
        b.members = b.members.filter(p => p.id !== id);
        break;
      case "add": {
        const existing = new Set(b.members.map(p => norm(p.name)));
        for (const raw of value.split(/[,\n\r]+/)) {
          const name = raw.trim().replace(/^\d+[.)]\s+/, "").trim();
          if (!name || existing.has(norm(name))) continue;
          existing.add(norm(name));
          b.members.push({ id: "m"+crypto.randomUUID(), name, limit:0, team:"" });
        }
        check(b.members.length > board.members.length, "Enter at least one new member.");
        break;
      }
      case "sync": {
        const ids = new Set(value.members.map(user => "d" + user.id));
        const incoming = new Set(value.members.map(user => norm(user.name)));
        const old = new Map(b.members.map(p => [p.id,p]));
        const manual = new Map(b.members.filter(p=>p.id.startsWith("m")).map(p=>[norm(p.name),p]));
        check(!b.members.some(p => p.id.startsWith("d") && !ids.has(p.id) && p.team),
          "A departing Discord member has a team. Release it before syncing.");
        b.members = b.members.filter(p => p.id.startsWith("m") && !incoming.has(norm(p.name)));
        for (const user of value.members) {
          const uid = "d" + user.id;
          const match = manual.get(norm(user.name));
          check(!match || !old.has(uid), "A Discord username now matches another manual entry. Resolve the duplicate before syncing.");
          const previous = old.get(uid) || match;
          b.members.push({id:uid, name:user.name, limit:previous?.limit || 0, team:previous?.team || ""});
        }
        b.source = value.source;
        break;
      }
      case "reopen": b.order = []; break;
      default: throw new Error("Unknown selection action.");
    }
    return validate(b);
  }
  function publicNames(b) {
    return b.order.length ? summary(validate(b)).active.map(m=>m.name) : [];
  }
  function discordText(names) {
    return ["**FLOCKVILLE | TEAM SELECTION ORDER**",...names.map((name,i) =>
      (i+1) + ". " + name.replace(/@/g,"@\u200b").replace(/([\\*_\x60~|<>])/g,"\\$1"))].join("\n");
  }
  return { teams, empty, summary, validate, draw, change, publicNames, discordText };
});
