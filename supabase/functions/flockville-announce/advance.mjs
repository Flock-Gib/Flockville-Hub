import { GUILD, WEEKLY, discord, checkChannel, DeliveryError, RejectedPost, snowflake } from "./channel.mjs";
import { card, GOLD, row, linkButton, manualName } from "../_shared/selection-cards.mjs";

const hub = "https://flockvillecfm.app/";
const links = [
  {label:"Game Day Central", url:hub+"?page=home#game-day"},
  {label:"Ability Guide", url:hub+"?page=ability"},
  {label:"NeonSportz", url:"https://neonsportz.com/leagues/FLOCK"},
];
const table = "/flockville_advance_posts";
const messageUrl = id => "https://discord.com/channels/"+GUILD+"/"+WEEKLY+"/"+id;
const help = "Schedule within 24 hours. Submit weekly abilities before kickoff. Both teams must stream and show their playbooks.";
const rules = [["Fourth downs","fourth"],["Stat limits","stats"],["Ability rules","abilities"],["Streaming","gameday"]]
  .map(([name,topic])=>({label:name,url:hub+"?page=rules&topic="+topic}));
const markdown = items => items.map(o=>"["+o.label+"]("+o.url+")").join("  ·  ");

function build(settings) {
  const version = settings?.updated_at;
  const deadline = settings?.next_at;
  const at = Date.parse(deadline);
  if (!version || !settings.season_year || !Number.isFinite(at) || at <= Date.now())
    throw new DeliveryError("Publish the dashboard and check the next advance first.");
  const seconds = Math.floor(at/1000);
  const title = settings.season_year+" season"+(settings.week_label ? "  •  "+manualName(settings.week_label) : "");
  const local = new Date(at).toLocaleString("en-US",{
    timeZone:"America/New_York",weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",
  });
  const text = "Next advance · "+local+" ET\n\n"+help;
  const description = "**Next advance**  <t:"+seconds+":F>  ·  <t:"+seconds+":R>\n\n"+help+"\n\n"+markdown(rules);
  const copy = "## FLOCKVILLE  •  "+title+"\n"+description+"\n"+markdown(links);
  const payload = {
    embeds:[card({label:"LEAGUE ADVANCE",color:GOLD,title,description,banner:true})],
    components:[row(...links.map(l=>linkButton(l.label,l.url)))],
    allowed_mentions:{parse:[]},
    nonce:"wa"+Date.parse(version).toString(36)+"-"+seconds.toString(36), enforce_nonce:true,
  };
  return {preview:{version,deadline,title,text,links:[...rules,...links],copy},payload};
}

// Only a confirmed, still-current preview can post. No arbitrary text, channel
// IDs or mentions are accepted. The database claim serializes commissioners.
export async function handleAdvance(input,db,token,request,reply) {
  const post = input?.action === "post";
  const keys = post ? ["action","version","deadline"] : ["action"];
  if ((!post && input?.action !== "preview") || Object.keys(input).some(k=>!keys.includes(k))
    || (post && (typeof input.version!=="string" || typeof input.deadline!=="string")))
    return reply(400,{message:"Preview the published advance first."});
  try {
    if (await db("/rpc/is_flockville_admin",{}) !== true) return reply(403,{message:"Commissioner access required."});
    const [settings] = await db("/flockville_home_activity?select=season_year,week_label,updated_at,next_at");
    const {preview,payload} = build(settings);
    if (!post) return reply(200,preview);
    const {version,deadline} = preview;
    if (version !== input.version || deadline !== input.deadline)
      return reply(409,{message:"The published dashboard or deadline changed. Preview again before posting."});
    const match = table+"?dashboard_version=eq."+encodeURIComponent(version)+"&deadline=eq."+encodeURIComponent(deadline);
    await checkChannel(token,request,WEEKLY);
    try {
      await db(table,{dashboard_version:version,deadline},true,"POST");
    } catch (e) {
      if (e.code !== "23505") throw e;
      const [previous] = await db(match+"&select=message_id",null,true,"GET");
      if (snowflake(previous?.message_id))
        return reply(200,{existing:true,url:messageUrl(previous.message_id)});
      return reply(409,{message:"Delivery already started. Check the weekly channel before posting again."});
    }
    let sent;
    try {
      sent = await discord(token,request,"/channels/"+WEEKLY+"/messages",{method:"POST",body:JSON.stringify(payload)});
    } catch (e) {
      if (e instanceof RejectedPost) {
        await db(match+"&message_id=is.null",null,true,"DELETE");
        throw e;
      }
      return reply(503,{message:"Delivery is unconfirmed. Check the weekly channel before republishing."});
    }
    if (!snowflake(sent.id) || sent.channel_id !== WEEKLY)
      return reply(503,{message:"Check the weekly channel. Discord did not confirm the post."});
    // A missing receipt should never send another notification.
    const record = () => db(match,{message_id:sent.id},true);
    await record().catch(record).catch(()=>{});
    return reply(200,{url:messageUrl(sent.id)});
  } catch (e) {
    if (e.status===401 || e.status===403) return reply(e.status,{message:"Sign in as a commissioner."});
    return reply(503,{message:e instanceof DeliveryError ? e.message : "Could not verify the advance. Refresh the dashboard."});
  }
}
