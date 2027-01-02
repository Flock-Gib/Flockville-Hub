import { CHANNEL, DeliveryError, checkChannel, discord, snowflake } from "./channel.mjs";

const hub = "https://flockvillecfm.app";
const board = hub + "/?page=selection";
const slot = "/flockville_selection_announcement?id=eq.1";
const headers = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"no-store",
};
const reply = (status,data) => Response.json(data,{status,headers});

// A manually entered handle is literal text, never a mention, link or Discord command.
function plain(name) {
  return name.normalize("NFKC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,"")
    .replace(/[@<>*_`~|\\[\]():#\/]/g, char => String.fromCharCode(char.charCodeAt(0) + 0xfee0))
    .trim().slice(0,128) || "Unlinked member";
}

export function messageFor(entries, editing) {
  if (!Array.isArray(entries) || entries.length > 32)
    throw new DeliveryError("Invalid published order. Refresh the board.");
  const ids = [];
  const lines = entries.map(({name,discord_id:id}, i) => {
    const rank = String(i+1).padStart(2,"0");
    if (snowflake(id)) ids.push(id);
    return "`" + rank + "`  " + (snowflake(id) ? "<@" + id + ">" : plain(name));
  });
  // Discord resolves notification mentions in content. Let unusually long
  // manual entries continue in the embed without losing any selections.
  let content = lines.length ? "## FLOCKVILLE  •  TEAM SELECTION ORDER" : "";
  let count = 0;
  for (const line of lines) {
    if (content.length + line.length + 1 > 2000) break;
    content += "\n" + line;
    count++;
  }
  const more = lines.slice(count).join("\n");
  const embed = {
    color: 0x9954ee,
    author: {name: "FLOCKVILLE  •  MADDEN 27"},
    title: lines.length ? "Flockville team selection" : "Team selection order withdrawn",
    url: board,
    thumbnail: {url: hub + "/assets/flockville-energy-logo.png"},
    description: lines.length
      ? (more ? more+"\n\n" : "") + "**" + lines.length + (lines.length === 1 ? " pick" : " picks") +
        "**  ·  [Open the live board ↗](" + board + ")"
      : "The commissioner has taken down the order. Check the live board for updates.",
    footer: {text: "NO CHEESE. JUST BALL."},
  };
  return {content, embeds:[embed], allowed_mentions: {parse:[], users:editing ? [] : ids}};
}

async function post(job, token, request, notify) {
  const path = "/channels/" + CHANNEL + "/messages";
  const previous = job.message_id;
  if (previous && !snowflake(previous)) throw new DeliveryError("Check the saved announcement ID.");
  let result = null;
  if (previous) {
    result = await discord(token, request, path + "/" + previous, {
      method:"PATCH", body:JSON.stringify(messageFor(job.entries, true)),
    });
    if (result !== null && result?.id !== previous) throw new DeliveryError("Discord could not confirm the edit.");
  }
  // Only a confirmed Unknown Message can replace a previously recorded post.
  if (!result) {
    if (!job.entries.length) return null;
    result = await discord(token, request, path, {
      method:"POST", body:JSON.stringify({
        ...messageFor(job.entries, Boolean(previous) || !notify),
        nonce:"flock-order-" + job.version, enforce_nonce:true,
      }),
    });
  }
  if (!snowflake(result?.id) || result.channel_id !== CHANNEL)
    throw new DeliveryError("Discord did not confirm the announcement.");
  return result.id;
}

function database(env, auth, request) {
  return async (path, body, service = false) => {
    if (service && !env.service) throw new DeliveryError("Check the announcement service settings.");
    const response = await request(env.url + "/rest/v1" + path, {
      method:service ? "PATCH" : body ? "POST" : "GET",
      headers:{
        apikey:service ? env.service : env.key,
        Authorization:service ? "Bearer " + env.service : auth,
        "Content-Type":"application/json",
        ...(service ? {Prefer:"return=representation"} : {}),
      },
      body:body ? JSON.stringify(body) : undefined,
      redirect:"error", cache:"no-store", signal:AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      const err = new Error("Unable to confirm the selection update.");
      err.status = response.status;
      err.code = (await response.json().catch(()=>null))?.code;
      throw err;
    }
    return response.json();
  };
}

async function deliver(version, db, token, request, notify) {
  const lease = crypto.randomUUID();
  const now = new Date();
  const target = slot + "&version=eq." + version;
  const fields = "&select=version,delivered,message_id";
  const unlock = {lease:null,lease_until:null};
  const [job] = await db(target + fields + ",entries&delivered=lt." + version +
    "&or=(lease_until.is.null,lease_until.lt." + now.toISOString() + ")", {
    lease, lease_until: new Date(now.getTime() + 60000).toISOString(),
  }, true);
  if (!job) {
    const [current] = await db(slot + fields);
    if (current?.delivered === version) return current;
    // A reset of an already empty order has nothing to announce.
    if (current && current.version < version && current.delivered === current.version) return current;
    if (current?.version !== version) throw new DeliveryError("The publication changed. Refresh the board.");
    throw new DeliveryError("Delivery is already in progress. Refresh the board shortly.");
  }
  const claimed = target + fields + "&lease=eq." + lease;
  let message_id;
  try {
    message_id = await post(job, token, request, notify);
  } catch (error) {
    await db(claimed, unlock, true).catch(()=>{});
    throw error;
  }
  // Repeat only the receipt write after a transient database failure.
  // A lost receipt can be recovered by the version-specific Discord nonce.
  const record = () => db(claimed, {...unlock, delivered:version, message_id}, true);
  const [status] = await record().catch(record);
  if (status) return status;
  const [current] = await db(slot + fields);
  if (current?.delivered !== version) throw new DeliveryError("Refresh the board to check Discord delivery.");
  return current;
}

export async function handleAnnouncement(req, env, request=fetch) {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  if (req.method !== "POST") return reply(405,{message:"Use POST."});
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return reply(401,{message:"Sign in again."});
  const input = await req.json().catch(()=>null);
  const action = input?.action;
  const revision = input?.revision;
  if (!["check","publish","withdraw","reset","retry"].includes(action) ||
      Object.keys(input).some(key => !["action","revision","notify"].includes(key)) ||
      (input.notify !== undefined && (action !== "publish" || typeof input.notify !== "boolean")) ||
      (action !== "check" && (!Number.isInteger(revision) || revision < 0 || revision > 2147483647)) ||
      (action === "retry" && !revision))
    return reply(400,{message:"Invalid announcement request."});

  const db = database(env,auth,request);
  let version = revision;
  try {
    // Caller JWT, never the service credential, for both authorization and
    // the original revision-checked publication. Never accept board data.
    if (await db("/rpc/is_flockville_admin",{}) !== true)
      return reply(403,{message:"Commissioner access required."});
    if (action === "check") return reply(200,await checkChannel(env.token,request));
    if (action !== "retry") {
      version = await db("/rpc/save_flockville_selection",{
        p_revision:revision, p_board:null, p_action:action,
      });
      if (version !== revision + 1) return reply(409,{message:"Refresh to check the published order."});
    }
  } catch (e) {
    if (e.status === 401) return reply(401,{message:"Session expired."});
    if (e.status === 403 || e.code === "42501") return reply(403,{message:"Commissioner access required."});
    if (e.code === "P0001") return reply(409,{message:"The board changed or a post is in progress. Refresh and try again."});
    return reply(503,{message:e instanceof DeliveryError ? e.message : "Could not confirm the request. Refresh the board."});
  }
  // The publication has committed. A bot failure must not rerun the draw,
  // roll back the website, or falsely report a successful Discord delivery.
  try {
    const status = await deliver(version, db, env.token, request, input.notify === true);
    return reply(200,{revision:version,status});
  } catch (e) {
    const warning = e instanceof DeliveryError ? e.message : "Discord delivery is unconfirmed. Refresh the board and retry.";
    return reply(200,{revision:version,warning});
  }
}
