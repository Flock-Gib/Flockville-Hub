// Flockville Madden 27 summaries, Dec 31, 2026. Shared by the rulebook,
// conversion form and ability chart. All ratings and dimensions are integers.
(function (root, makeRules) {
  if (typeof module === "object" && module.exports) module.exports = makeRules();
  else root.leagueRules = makeRules();
})(globalThis, () => {
  const positions = {
    HB: "Halfback", FB: "Fullback", WR: "Wide receiver", TE: "Tight end",
    LT: "Left tackle", LG: "Left guard", C: "Center", RG: "Right guard", RT: "Right tackle",
    LS: "Long snapper", LEDG: "Left edge", REDG: "Right edge", DT: "Defensive tackle",
    SAM: "SAM linebacker", MIKE: "MIKE linebacker", WILL: "WILL linebacker",
    CB: "Cornerback", FS: "Free safety", SS: "Strong safety",
  };
  const fields = {
    SPD: "Speed", AGI: "Agility", WGT: "Weight (lb)", HGT: "Height",
    RBK: "Run blocking", STR: "Strength", BSH: "Block shedding",
    MCV: "Man coverage", ZCV: "Zone coverage", AGE: "Age",
    IRL: "Has he played this safety position in real life?",
  };
  const line = ["LT","LG","C","RG","RT"];
  const edge = ["LEDG","REDG"];
  const backers = ["SAM","MIKE","WILL"];
  const moves = [];
  function add(sources, targets, requirements = {}, approval = true) {
    for (const from of sources) for (const to of targets) {
      if (from !== to) moves.push({ from, to, requirements, approval });
    }
  }
  // Section 07. Positive values = minimum, negative values = maximum.
  // 6′6″ is 78 inches, so the largest eligible whole-inch height is 77.
  add(["HB"], ["FB"], { SPD: -85 });
  add(["FB"], ["HB"], {}, false);
  add(["FB"], ["TE"], { SPD: -85 });
  add(["WR"], ["TE"], { SPD: -85, AGI: -82, WGT: 221 });
  add(["TE"], ["WR"], { WGT: -239, HGT: -77 });
  add(["TE"], ["FB"], { SPD: -85, WGT: 235, RBK: 61 });
  add(line, line);
  add(line, ["LS"], {}, false);
  // Section 08. Approval is directional, including SAM ↔ MIKE and SAM ↔ WILL.
  add(edge, edge);
  add(edge, ["DT"], { SPD: -79, STR: 85, BSH: 72, WGT: 270 });
  add(edge, ["SAM","WILL"], { SPD: -89 });
  add(["DT"], edge, { SPD: -88 });
  add(["SAM"], ["MIKE","WILL"], {}, false);
  add(["MIKE","WILL"], backers);
  add(backers, edge, { SPD: -83, STR: 75, MCV: -64, ZCV: -64 });
  add(["CB"], ["FS","SS"], { AGE: 29, IRL: 1 });
  add(["FS","SS"], ["FS","SS"]);
  add(["FS"], backers, { SPD: -90, WGT: 220 });
  add(["SS"], backers, { SPD: -89, WGT: 216 });
  function findMove(from, to) { return moves.find((move) => move.from === from && move.to === to); }
  function condition(key, limit) {
    if (key === "IRL") return "Real-life use at this position";
    if (key === "HGT") return "Height under 6′6″";
    const label = key === "WGT" ? "Weight" : key === "AGE" ? "Age" : key;
    return `${label} ${limit < 0 ? "≤" : "≥"} ${Math.abs(limit)}${key === "WGT" ? " lb" : ""}`;
  }
  function evaluate(from, to, values) {
    const move = findMove(from, to);
    if (!move) return { status: "unlisted", checks: [] };
    const checks = Object.entries(move.requirements).map(([field, limit]) => {
      const raw = String(values[field] ?? "").trim();
      const value = Number(raw);
      let state;
      if (!raw) state = "missing";
      else if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) ||
        (field === "IRL" ? value > 1 : ["WGT","AGE","HGT"].includes(field) ? value <= 0 : value > 99)) state = "invalid";
      else state = (limit < 0 ? value <= -limit : value >= limit) ? "pass" : "fail";
      return { field, requirement: condition(field, limit), state };
    });
    const status = checks.some(c => c.state === "invalid") ? "invalid"
      : checks.some(c => c.state === "fail") ? "ineligible"
      : checks.some(c => c.state === "missing") ? "incomplete"
      : checks.length ? "eligible" : "no-ratings";
    return { status, checks, approval: move.approval };
  }

  // Only flag abilities explicitly covered by the handbook. A chart entry is
  // a Madden unlock requirement, never proof of league authorization.
  const banned = ["Deflator", "Mind Reader", "Omaha"];
  const routes = ["Short In Elite", "Short Out Elite", "Mid In Elite", "Mid Out Elite", "Deep In Elite", "Deep Out Elite"];
  function abilityRule(entry) {
    const name = entry.ability.trim();
    if (banned.includes(name)) return { type: "banned", label: "Banned", note: "This ability is banned in Flockville." };
    if (/\bKO\b|knockout/i.test(name)) return { type: "limited", label: "KO · 3 per team", note: "Count all zone, man and LB KOs together." };
    if (/deadeye/i.test(name)) return { type: "limited", label: "Deadeye · 2 per QB", note: "All Deadeye types share the two slots on your quarterback." };
    if (routes.includes(name)) return { type: "limited", label: "Routes · 3 per team", note: "Count all six route-running abilities together. Catching abilities are separate." };
    if (name === "One Step Ahead") return { type: "limited", label: "2 per team", note: "Equip One Step Ahead on at most two players at a time." };
    if (["OL","EDGE","DT"].includes(entry.position)) {
      const lineName = entry.position === "OL" ? "offensive" : "defensive";
      return { type: "line", label: "No duplicates", note: `Use this ability only once across the ${lineName} line.` };
    }
    return null;
  }
  // The numbered badges correspond to sections in the live handbook.
  const topics = [
    { id:"gameday", page:2, title:"Schedule & streaming", tags:"streaming game day playbook VOD twitch schedule abilities forfeit 48 72 sim", rows:[
      ["Advance schedule","Monday, Wednesday and Friday at 10 PM EST. Monday to Wednesday and Wednesday to Friday are 48 hours each. Friday to Monday is 72 hours."],
      ["Within 24 hours","Make a genuine attempt to schedule with your opponent after each advance. Missing this window may give your opponent a forfeit win (FW)."],
      ["Fair sim","Offer at least 3.5 hours of availability per day. Ask a commissioner for an excused absence if you know you’ll be unavailable."],
      ["Before kickoff","Submit your weekly abilities in your team’s thread. Check the ability limits and depth chart."],
      ["Both teams must stream","Show your playbook on stream every game. Both teams must include FLOCK in the title, save the broadcast and publish the VOD for every regular season and playoff game.","important"],
      ["Settings","Injuries and home-field advantage are on for the regular season and playoffs. Custom playbooks are banned."],
      ["Play calls","Both sides have a 4-play cooldown. Each play has a per-game limit of 5 calls on offense or 10 on defense."],
    ]},
    { id:"gameplay", page:3, title:"Gameplay & chew clock", tags:"concede quitting no conceding play calling cheese rushing plays stunts hot route audibles sim rollout plays", rows:[
      ["No conceding","Finish every game regardless of the score.","important"],
      ["SIM play","Vary play calls on both sides. No cheese, exploits or glitches. CB or WR bumping or positioning to exploit glitches may result in immediate suspension or removal."],
      ["Offense","Vary routes. Don’t spam outside runs or abuse custom audibles or hot routes. An immediate QB rollout must be designed or a response to pressure."],
      ["Route audibles","Maximum 2 per play. Route stems count. RB and TE blocking assignments don’t."],
      ["Defense","Rush at least 3 on every play. If you run a safety or linebacker toward the line of scrimmage before the snap, blitz that player."],
      ["Formations","Change defensive formations. No staying in Nickel all game. Four-man stunts are banned in every formation."],
      ["Defensive concepts","Change your defensive concept every play. Cover 3 Sky followed by Cover 3 Buzz is still Cover 3 twice. Changing formations, flipping a play or disguising coverage doesn’t change the concept."],
      ["No back-to-back blitzes","The defense you run after adjustments counts. A man blitz followed by a zone blitz is illegal. After a blitz, you can’t use an audible or manual adjustment to turn Cover 3 into another blitz.","important"],
      ["Chew clock","Meet all three conditions. You must be in the second half, lead by 21 or more and have your opponent’s permission."],
    ]},
    { id:"fourth", page:3, title:"Fourth downs & fake kicks", tags:"4th down fourth down punt kicking go for it 4th and 5 45 yard line trailing leading field goal overtime", rows:[
      ["Must kick","Leading by 14 or more? Punt or kick a field goal.","danger"],
      ["Standard attempt","Go for it on 4th and 5 or less at or beyond your own 45-yard line.","go"],
      ["Trailing by 21+","You can go for it from anywhere in any quarter.","go"],
      ["Trailing in the 4th","You can go for it regardless of the deficit.","go"],
      ["Overtime","Field-position restrictions do not apply."],
      ["Fake kicks","One fake punt or one fake field goal per game, at any time. You can’t use both. Ask a commissioner before faking a kick with a lead of 14 or more."],
    ]},
    { id:"stats", page:4, title:"Stat limits & suspensions", tags:"stat padding cap penalties punishments QB RB WR TE receiving passing yards touchdown td carries catches catch differential 450 250 40 8", rows:[
      ["Single game","Reaching any one violation threshold triggers a penalty. Limits apply per player."],
      ["QB","Up to 449 passing yards and 5 passing TDs. A violation starts at 450 yards or 6 TDs."],
      ["RB","Up to 350 all-purpose yards and 30 carries per back. A violation starts at 351 yards or 31 carries."],
      ["WR / TE","Up to 249 receiving yards and a 7-catch lead. A violation starts at 250 yards or an 8-catch gap."],
      ["Catch differential","Compare the top two receivers on the same team that game. 12 vs. 5 is legal. 12 vs. 4 violates the limit."],
      ["WR season limit","A WR can finish at most 40 catches ahead of the team’s second-leading receiver. If second place has 60, 100 is allowed and 101 is a violation."],
      ["Penalties","First offense is a warning. The second brings a 5-game suspension, the third a 10-game suspension and the fourth removal. Ask a commissioner who serves a suspension and when offenses reset."],
    ]},
    { id:"abilities", page:5, title:"Player & coaching abilities", tags:"ability abilities coach banned limit stacking knockout KO deadeye routes catching playsheet duplicate line OL DL", rows:[
      ["Weekly submission","Post in your team’s thread before kickoff every week. No ability stacking. Count team limits across your entire roster."],
      ["Knockout","3 KOs per team across zone, man and linebacker KOs combined."],
      ["Route running","3 per team across " + routes.join(", ") + ". Catching abilities such as Mid Elite do not count."],
      ["Deadeye","2 per QB across all types of Deadeye."],
      ["One Step Ahead","2 per team at any one time."],
      ["Line abilities","No duplicate ability across the offensive line. The same restriction applies across the defensive line."],
      ["Banned player abilities",banned.join(", ") + ".","danger"],
      ["Banned coaching","All Madden Effort, Camp Counselor and every coach XP boost.","danger"],
      ["Playsheets & stunts","The Shark playsheet and four-man stunts from any defensive formation are banned.","danger"],
    ]},
    { id:"depth", page:6, title:"Depth chart & position changes", tags:"sublb mlb non-mlb safety cb fs ss defensive end linebacker re le contract speed clearance depth chart", rows:[
      ["SUBLB","Only one non-MLB may play SUBLB. A safety counts toward that limit. The non-MLB must have 89 speed or less."],
      ["Ends & linebackers","Don’t line up an RE or LE at linebacker or a linebacker at RE or LE. A depth chart change alone cannot substitute for an approved conversion."],
      ["CB at FS or SS","The CB must be at least 29, have real-life experience at that position and receive approval."],
      ["Conversions","Check every requirement. Submit the request in Training Facility → Conversions. Wait for league clearance, then change the listed position in Madden. Depth chart rules still apply."],
      ["Corrections","Fix an illegal depth chart within 24 hours of being tagged, then react with a check mark."],
      ["Re-signing","Changing a player’s position to get a cheaper contract results in an immediate ban.","danger"],
    ]},
    { id:"offense", page:7, title:"Offensive conversions", tags:"position changes offensive line conversion receiver tackle guard center running back long snapper", positions: ["HB","FB","WR","TE",...line], rows:[] },
    { id:"defense", page:8, title:"Defensive conversions", tags:"position changes defensive line conversion linebacker edge tackle secondary cornerback safety", positions: [...edge,"DT",...backers,"CB","FS","SS"], rows:[] },
    { id:"trades", page:9, title:"Trades & player commitments", tags:"free agents trade salary penalty cap 50 million re-trade lottery new user offseason restrictions", rows:[
      ["Trade limit","All trades require approval. Up to 4 user trades per season. Draft-day trades involving only picks are exempt from the count."],
      ["CPU & draft picks","No CPU trades. Violators risk removal and a league ban. Understand the lottery before trading picks."],
      ["No repeat trades","A player or draft pick acquired by trade this season cannot be traded again until the offseason. Longer player commitments still apply.","important"],
      ["Salary cap","The $50 million trade penalty limit was removed. Make fair trades and manage your own cap."],
      ["New users","One approved trade is allowed before full privileges. Play 4 user games if you join at season start or 2 if you join midseason."],
      ["Free agents","If a free agent is rated 85+ OVR and under age 28, keep him on the signing team’s roster for 2 full seasons."],
      ["Real-life moves","Players who changed NFL teams going into Madden 27 must stay one full Flockville season before a trade. This includes Trent McDuffie on the Rams."],
    ]},
    { id:"rewards", page:10, title:"Game of the Week & Super Bowl", tags:"gotw vote non physical attribute winner rewards prize champion Venmo", rows:[
      ["GoTW","Each correct vote earns +1. The winning team earns +2. Both rewards are for a non-physical attribute capped at 90. At 89 you can gain only 1 point. Ask a commissioner whether the rewards combine when you pick your own team."],
      ["Super Bowl winner","Every winner receives the Flockville Champion role and a custom championship graphic."],
      ["Season rewards","Seasons 1–2 pay $15 via Venmo, 3–4 pay $25 and 5–6 pay $40. Season 7 and beyond earns a free copy of Madden 28 and a permanent Hall of Champions spot."],
      ["Eligibility","Complete the full season. Winners must stay active and in good standing."],
    ]},
    { id:"reboot", page:11, title:"Reboot & team selection", tags:"reboot team selection wheel random neonsportz inactivity loyalty", rows:[
      ["NeonSportz","Flockville is returning to NeonSportz. All other league rules remain in effect unless explicitly changed."],
      ["Selection order","Random order except for the Super Bowl winner and a few members recognized for loyalty. Those members will receive a direct message."],
      ["Participation","Poor activity or too many missed games keep you off the spin wheel. Open spots will be filled toward the end of the season."],
    ]},
  ];
  function moveDescription(move) {
    const limits = Object.entries(move.requirements).map(([key, n]) => condition(key, n));
    return [...limits, move.approval ? "Approval required" : "No separate approval listed"].join(" · ");
  }
  for (const topic of topics.filter(t => t.positions)) {
    topic.rows.push(["Clearance", "Meet all listed requirements. Submit through Training Facility → Conversions and wait for clearance, even if separate approval isn’t listed. Select a move below to check your player."]);
    for (const move of moves.filter(m => topic.positions.includes(m.from))) {
      topic.rows.push([move.from + " → " + move.to, moveDescription(move), "link", move]);
    }
  }
  function normalize(text) {
    return text.toLowerCase().replace(/[\u2018\u2019']/g,"").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function matchingTopics(query, category = "") {
    const terms = normalize(query).split(" ");
    return topics.filter(topic => {
      const body = normalize([topic.title,topic.tags,...topic.rows.flatMap(row => row.slice(0,2))].join(" "));
      return (!category || topic.id === category) && terms.every(term => body.includes(term));
    });
  }
  return { positions, fields, moves, findMove, condition, evaluate, abilityRule, topics, matchingTopics };
});
