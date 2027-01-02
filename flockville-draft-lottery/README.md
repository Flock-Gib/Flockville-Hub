# FLOCKVILLE HUB

The Flockville Madden League hub includes a public dashboard, searchable handbook, position conversion checker, ability guide, team selection board, draft lottery and Supabase archive.

## Game-day tools

- **Home** shows the league schedule, published updates, latest saved lottery and links to the most used tools. Use **Retry** if the dashboard is unavailable. Members can still check rules and player requirements without a Supabase response.
- **Game Day Central** links directly to fourth downs, stat limits, ability rules and streaming. The NeonSportz link opens [FLOCK](https://neonsportz.com/leagues/FLOCK). When a public selection is running or a lottery is broadcasting, a shortcut appears above the welcome panel. Home checks public activity every 30 seconds while visible. Private turns never produce a public badge.
- **Add to home screen** opens the browser’s install prompt where supported or shows instructions. The installed Hub opens Home in standalone mode with the Flockville crest. The app uses the live site and requires an internet connection. No service worker stores private pages, sessions or draw data.
- **Live handbook** opens the shared Google document in a new tab from the home page, League rules or any expanded topic. **League rules** opens the Hub’s searchable summaries at `?page=rules`. A filtered link such as `?page=rules&topic=fourth` goes straight to fourth downs.
- **Conversions** checks all requirements for each listed direction. For example, `?page=conversions&from=MIKE&to=LEDG` checks speed, strength, man coverage and zone coverage. Ratings stay in the browser. A passing check still requires league clearance.
- **Ability Guide** keeps the original 360 chart entries. Filter by league status, including bans, limits and line restrictions. Share `?page=ability&policy=banned` for the banned chart entries. Coaching restrictions are in the handbook.
- **Team selection** opens at `?page=selection`. Members can view or copy the order and follow confirmed Discord picks when shared. Commissioners can open the private board after signing in.
- **Lottery** lets members explore base odds for 2–32 teams without writing to the league setup. Commissioners can search by team or pick owner and filter the odds table. All percentages use the entire eligible pool for the first open pick. A CPU lock reserves its slot.

### Keeping the handbook current

Edit `league-rules.js` for rule text, eligibility thresholds and ability restrictions. The chart and checker use the same directional moves. Each rating is a whole number. A positive threshold is an inclusive minimum and a negative threshold encodes an inclusive maximum. For example, `SPD: -89` means speed below 90. Approval flags are directional.

Edit the shared handbook in place so members always see the current version through the same link. No redeploy is required for edits to that document. The Hub’s searchable summaries, section numbers and checker are maintained separately in `league-rules.js`. Update `league-rules.test.js` when thresholds change. If the document ID changes, update both handbook links in `index.html` and the expected URL in `browser-tests/game-day.spec.js`. Topic links use the League rules button’s URL.

The separate one-page game day reference is `assets/league/quick-reference.pdf`. The bundled fonts and their licenses are in `assets/fonts/`. See the team selection setup below for its separate migration.

## Features

- 3-2-1 lottery-ball system
- Picks #1 through #8 lottery by default
- Bottom-four protection
- Top-3 cooldown
- No consecutive #1 pick
- Optional per-team CPU locks that keep an original team in its pre-lottery slot without lottery balls
- Traded pick ownership
- Bright, accessible draft-night stage with decorative ball mixing and team/owner reveals
- Discord-ready results
- Lottery transparency panel with team-by-team balls, odds %, and tier subtotals
- Trade list builder with Discord-ready copy export
- **Required trades** — after each draw the app lists ordered pick swaps needed to turn the pre-lottery ownership order into the lottery ownership order; one click adds them to the trade list
- **Past Lotteries** — every completed lottery is saved by season year (date run, final order, odds, required trades) with view/delete per year and history JSON export/import
- **Guided layout** — separate Home, Team selection, League rules, Conversions, Ability Guide, Lottery, Results, History, Watch live and How it works pages, a step-by-step flow tracker, a per-team odds table, and result cards showing pre-lottery slot and movement
- **Enhanced trade cards** — each card shows from/to teams, assets, notes, timestamp, and manual/auto-generated badge
- **Lottery history** — full draw order per finalized season, linked to the rule version in effect
- **Season Discord export** — copy any individual season as a Discord announcement; copy all seasons at once
- **Ability Guide** — full-width chart with quick position filters, search across every field, and sorting by all nine chart fields; browse 25 entries at a time and expand full silver/gold requirements and notes. Tablets and phones use readable cards rather than a horizontally clipped table. Position order defaults to a football depth-chart sequence.
- **Optional Supabase archive** — everyone can look up year-keyed lottery history; authorized league admins can publish it across browsers while local storage and JSON backups continue to work
- The Hub and Full Guide share a sticky header with the animated purple raven and its pause control. League groups the rules, conversions and ability guide. Draft center groups the lottery, results and instructions. On smaller screens, Menu opens all ten destinations in one panel. Use Tab or the arrow keys to navigate open groups and Escape to dismiss them.
- A Flockville-themed static lottery machine appears before and after the draw and when 3D is unavailable; reduced-motion users see a still reveal
- Separate shareable pages for the ability guide, lottery, results, history, and help; navigation keeps an in-progress draw on the page
- **Rule tracking** — active rules are always visible; every settings change creates a versioned rule snapshot
- Versioned localStorage persistence (teams, settings, results, trades, lock state, seed, history, rule history)
- Season finalization workflow with automatic cooldown flag rollover
- JSON export + JSON import restore
- Owner dropdown includes all 32 NFL teams
- Optional deterministic seeded mode for repeatable audits
- Draw audit metadata panel
- Mobile-friendly layout
- The local draft lottery runs offline. Shared features, including team selection, require Supabase.
- One-step trade undo, CSV and table exports, and required-trade review before finalizing
- Isolated dry-run previews with explicit save, discard, and export
- Playoff brackets for 2–64 teams with byes and CSV/text exports
- Independent season-scoped protection overrides, archive/restore for history years, and preview-first recovery
- Accessible glossary, text walkthrough, and editable mobile team cards

## Visual review previews

These historical browser captures show earlier designs; the current site uses the dark theme: [previous design](assets/previews/before-desktop.jpg) → [bright desktop design](assets/previews/bright-desktop.jpg).

| Viewport | Live stage | Revealed stage |
| --- | --- | --- |
| Desktop · 1440px | [Mixing](assets/previews/stage-live-1440.jpg) | [Complete](assets/previews/stage-revealed-1440.jpg) |
| Tablet · 768px | [Mixing](assets/previews/stage-live-768.jpg) | [Complete](assets/previews/stage-revealed-768.jpg) |
| Mobile · 375px | [Mixing](assets/previews/stage-live-375.jpg) | [Complete](assets/previews/stage-revealed-375.jpg) |

Mobile previews also cover the [guide](assets/previews/guide-mobile.jpg) and [protection dialog](assets/previews/dialog-mobile.jpg).

## Run Locally

From the repository root, start a local static server with Python 3.

```bash
python3 -m http.server 8000 --directory flockville-draft-lottery
```

Open [the hub](http://localhost:8000/). Use localhost or HTTPS for reliable Web Crypto support. Every JSON export includes a SHA-256 checksum. If Web Crypto is unavailable, the app reports an error and stops the export.

## Publishing

Serve `flockville-draft-lottery/` as the static site directory. No build command is required. Keep the existing hosting path and Supabase redirect URLs when updating an existing site. On a host serving the repository root, open `/flockville-draft-lottery/`. The site uses relative URLs for scripts, artwork, fonts and PDFs.

Before publishing, run the checks below. Verify Home, both PDF links, the ability filters and Watch live in member view. Sign in to a test project for any checks that write data.

## How Pick Trading Works

Each lottery entry belongs to the original team's regular-season finish, but the result is awarded to the current pick owner.

Example:

- The Bears finish with the second-worst record.
- Baltimore owns the Bears' first-round pick.
- The Bears' lottery entry wins Pick #1.
- Baltimore receives Pick #1.

## Using the App

### Home, members and commissioners

The root URL opens **Home**. The countdown follows the regular Monday, Wednesday and Friday advances at 10 PM Eastern. It uses the viewer’s device clock and the America/New_York time zone, including daylight saving changes. The highlighted day in League updates is the next scheduled advance. A separately posted league event does not change the countdown.

Commissioners can open **Edit league dashboard** to publish the current season, optional week or playoff round, announcements and next event. Put the newest announcement first, one per line. The first nonblank line becomes the homepage banner. Other lines appear under **League updates**. To remove the banner, clear all lines and publish. The editor confirms each successful publication. Members see retry controls if updates are unavailable. Dashboard entries are public. Event times are entered and displayed in each viewer’s local time zone.

Use **One-time advance** to move the upcoming deadline. Enter the date and time in Eastern time, even if your device uses another zone. **Publish dashboard** applies the change. The countdown skips the replaced slot after an early advance and resumes the regular schedule after the special deadline. To cancel an override, select **Use regular schedule** and publish. The editor rejects repeated or missing minutes at the daylight saving transition.

After publishing, select **Preview Discord post**. Review the week, deadline and links, then use **Post to Discord** and confirm, or **Copy post** for manual sharing. Publishing the dashboard alone sends nothing. The post uses the published season and week, deadline, standard game reminders and shortcuts. It excludes dashboard announcements, personal notes and mentions. Discord shows the advance in each reader’s time zone. Only a commissioner can post. If delivery is uncertain, check the weekly channel before publishing a replacement.

Home embeds the public Flockville Discord widget beside the welcome panel on desktop and below League tools on phones. The direct **Join Discord** link works independently if the embed is blocked. Leaving Home unloads the widget. Neither the widget nor the invite needs a bot token or commissioner sign-in.

The Hub and Full Guide share the purple raven logo, navigation and footer. Pausing the logo carries over between pages in the same tab. Visitors who prefer reduced motion see the matching still image.

On a configured site, visitors and signed-in non-admins have a **member view**: public news, abilities, results, history and live broadcasts. Setup, draws, imports, corrections, trade administration and finalization are visible only after Supabase verifies commissioner access. Use **Commissioner sign-in** or **History → Supabase History**; existing email/password and email-link access still work. UI visibility is not the security boundary: database row-level security and admin-checked RPCs enforce write permissions. With Supabase unconfigured, existing local commissioner tools remain available.

### Team selection

Use **Commissioner sign-in** with the existing Supabase account, then open **Team selection → Commissioner board**. The board saves to Supabase after each action. Use **Refresh** to load changes from another device. If two commissioners make changes at the same time, the second save stops until the board is refreshed.

1. Paste one name per line or use **Load Discord servers**. Choose the league server if prompted. The board selects the configured league role automatically. Check the displayed role, select **Sync role** and confirm the roster. Sync runs on demand, skips bots and pending users, and preserves settings by Discord ID. Only members with the configured role are imported from Discord. Manual entries remain available separately. Manual names with matching handles merge. Release a departing member’s team before syncing them out.
2. Mark outside reservations **Taken** under **Teams**, or select a team next to a member who has already chosen. Each team can be used once. Preselected members skip the draw. Use **Release** to return a reservation or clear the choice next to a member to return an assigned team.
3. Choose **Standard**, **Top 10** or **Top 15** for each participant. These are guaranteed ranges. The draw samples distinct positions with the browser’s secure random number generator. Top 15 members can land in any unclaimed slot in the first 15. The board rejects more than ten Top 10 guarantees, more than fifteen total guarantees or more guarantees than available slots.
4. Select **Generate order**. If there are more participants than openings, the remaining names form a private waitlist. Record choices beside the ranked names. Releasing a reservation promotes the next member when applicable. The board prevents a reservation from displacing a guaranteed or already assigned member.
5. **Check Discord** verifies the bot's channel permissions without posting. **Preview order** shows the ranked names. Confirm **Publish order** to share the order on [Team selection](https://flockvillecfm.app/?page=selection) and in the [selection channel](https://discord.com/channels/715769614730133575/1389327755115495525). The initial post lists linked accounts and manual entries silently. Check **Tag all linked coaches** before publishing if you want to notify everyone once. **Copy for Discord** still copies text only. This step shares names only. The first turn starts separately.
6. **View message** opens the announcement. Private edits stay private until the next publication. Republishing updates that message without a second round of pings. **Unpublish** clears the website order and replaces the Discord list with a withdrawal notice. **Reopen setup** clears the draw and keeps team choices as preselected. **Reset board** clears the board and withdraws the publication after confirmation. Draft lottery history remains separate.
7. If Discord fails, the Hub keeps the latest publication. **Retry Discord** sends the last published version or clears a withdrawn list. It never regenerates the draw. If another commissioner is posting, wait briefly and use **Refresh**. A previously deleted announcement can be replaced on the next publication.

### Running picks in Discord

The opening post and final pick use the league wing banner. The gold pick card shows the last confirmed coach, team mascot and division. The text above that card names the next coach. The purple selection menu and team preview are visible only to the coach making the pick. The **Selection order** button opens the updated Discord post.

1. Before publishing, **Connect Discord picks** verifies the bot and sets its interactions URL if empty. This step sends no messages. **Start Discord picks** also checks the connection, so a separate setup click is optional.
2. Sync the league role, keep any private reservations in place and generate the order as usual. **Publish order** shares the ranked names. If posting fails, retry before starting turns.
3. Choose whether to show confirmed picks and the next coach on the public Hub. **Start Discord picks** tags the first coach with an open slot. The bot edits the existing list and sends a fresh message for each turn in the configured channel. Each turn message shows the last confirmed pick and the next coach. Only that next coach is pinged. The final message includes the last pick. When sharing is enabled, the Hub highlights the latest choice above the full order.
4. The coach taps **Choose team**, selects an available AFC or NFC team in a private menu, then confirms or changes the selection. The database locks that team, advances to the next unfilled slot and updates the Hub. The open website checks for changes every five seconds. Selection keeps working when the site is closed.
5. A commissioner can **Pause picks**, **Resume picks** or **Record a pick** on behalf of the current coach. For a manual entry without a Discord ID, the bot asks the commissioner to record the choice. **Retry Discord delivery** resends a pending update without making another pick. The last confirmed pick ends the session.
6. **Unpublish** stops the session and invalidates old buttons. All assignments stay on the private board. Correct any mistakes, republish and start again. Existing ranked assignments are labeled *Assigned* without exposing the team. The waitlist, guarantees and outside reservations stay private.

### Discord bot and database setup for a new install

The site remains static. Supabase Edge Functions run the role import and announcements using the same bot. No separate bot host is needed.

1. Configure the Supabase archive and commissioner account below. After `supabase/schema.sql`, apply [the selection migration](../supabase/migrations/20261231004529_flockville_selection.sql) followed by [the role migration](../supabase/migrations/20261231015140_flockville_discord_role.sql) and [the order announcement migration](../supabase/migrations/20270101030152_flockville_order_announcement.sql) once each. The private table is protected by admin-only row-level policies. As database owner, set the single row’s `discord_role_id` to the league role ID as text. This setting survives draws and board resets. Keep the real ID out of source control. Publication copies only ranked names to a separate public table.
2. From the repository root, deploy `supabase functions deploy flockville-discord --project-ref YOUR_PROJECT_REF`. Keep JWT verification enabled. The function reads the configured role with the caller’s JWT. The existing `is_flockville_admin` policy restricts that read to commissioners. A missing setting, mismatched role or wrong server stops the import.
3. In the [Discord Developer Portal](https://discord.com/developers/applications), create a dedicated application called **Flockville Roster**. Enable **Server Members Intent** on its **Bot** page and save. Leave Message Content and Presence disabled. Keep Guild Install enabled. The reader needs no administrator permission.
4. On that new bot’s **Bot** page, use **Reset Token** to get the bot token. Save the token directly as the Supabase Edge Function secret `FLOCKVILLE_DISCORD_TOKEN`, without a `Bot ` prefix. Keep it out of chat, GitHub, Render’s static files and the roster. For the existing Hub, use [Edge Function Secrets](https://supabase.com/dashboard/project/ybortnssqkjvrzggmfeb/functions/secrets).
5. Return to **Commissioner board → Load Discord servers → Install bot**. Add the bot to the league server, then **Refresh servers**. Choose your server if prompted, check the displayed role, then select **Sync role** and confirm. The install link asks for zero additional permissions. The reader checks the configured role on the server and filters the Discord member pages in memory. Only matching human members’ IDs and usernames go to the commissioner board. The roster reader does not read channel messages or post anything.
6. Deploy `supabase functions deploy flockville-announce --project-ref YOUR_PROJECT_REF` with JWT verification enabled. Give the bot **View Channel**, **Send Messages** and **Embed Links** in the selection channel. Use **Check Discord** before publishing. The destination is fixed in `channel.mjs`. Keep the Supabase service key and Discord token server-side.
7. The announcement function calls the existing publication RPC with the commissioner's JWT. A database trigger freezes only ranked names and linked IDs in a restricted delivery record. The function claims the version for up to one minute, sends or edits the post, and records the message ID. The initial publication contains only ranked names. Run `npm run test:database` to exercise permissions, message formatting, retry and withdrawal with local data and simulated Discord responses.

8. Apply [the Discord turns migration](../supabase/migrations/20270102025715_flockville_discord_turns.sql). Deploy `flockville-turns` from `supabase/functions/flockville-turns/index.ts` with its two local modules. Both `flockville-turns` and `flockville-announce` import `supabase/functions/_shared/selection-cards.mjs`. Include this file when deploying either function and redeploy both after changing the shared design. Disable gateway JWT verification for this function only. Discord signs interactions with Ed25519. The separate `/admin` route checks the caller's Supabase JWT with `is_flockville_admin` before any operation. Only the service role can execute the turn transaction.
9. The league application ID is `1588009615986000064`. Its [General Information](https://discord.com/developers/applications/1588009615986000064/information) page should show `https://ybortnssqkjvrzggmfeb.supabase.co/functions/v1/flockville-turns` as the Interactions Endpoint URL after connection. The bot leaves any different endpoint untouched. Keep both existing roster and announcement functions deployed with JWT verification enabled.
10. Apply [the Game Day migration](../supabase/migrations/20270102131500_flockville_game_day.sql) after the turns migration. Redeploy `flockville-announce` with its new `advance.mjs` module and the shared card module. Give the bot **View Channel**, **Send Messages** and **Embed Links** in [the weekly channel](https://discord.com/channels/715769614730133575/1406395767564009614). The `/advance` route reads the published dashboard with the commissioner’s JWT, checks the current version and deadline, and records one delivery per version and deadline. The destination is independent of Team Selection.

See [Discord’s bot setup](https://docs.discord.com/developers/quick-start/getting-started), [List Guild Members](https://docs.discord.com/developers/resources/guild#list-guild-members) and [Supabase Edge Function Secrets](https://supabase.com/docs/guides/functions/secrets).

### Ability favorites, comparisons and sharing

Use **Favorite** on any entry, then **Favorites only** to show your shortlist. Favorites are saved only in this browser, not in your account; a shared favorites-only URL uses the recipient's own favorites. Select **Compare** on up to three abilities to see all nine chart fields side by side, including complete requirements and notes. Comparison selection lasts until reload or removal.

**Share these filters** copies a URL containing search, position, type, league status, sorting and favorites-only mode. If clipboard access is unavailable, copy the displayed URL manually. Filters survive page navigation and browser back/forward. Clearing filters preserves favorites.

### Shared draft-night broadcast

An authenticated, verified commissioner can check **Broadcast this draw live** before starting. Share `?page=live` with spectators or use **Fullscreen broadcast** for screen sharing. Public viewers refresh about every two seconds while that page is visible; no account or Supabase Realtime setup is needed.

Only revealed pick numbers, original teams, owners and CPU-lock labels are transmitted. Future picks, seeds and the computed order are never included in the live payload. One broadcast can be active at a time; the database enforces publisher/run ownership and prevents rewriting revealed picks. A live room without updates for 90 seconds is labeled disconnected and can be superseded by a new draw. A completed broadcast remains viewable until the next broadcast.

Keep the commissioner tab open during a draw. Closing/reloading it does not resume a broadcast or save a partial lottery. Spectators see interrupted/stale status rather than a completed result. If an update fails after the broadcast starts, a visible warning appears and the local lottery continues saving independently. A failed initial broadcast prevents that draw from starting; resolve it or uncheck broadcasting. Broadcasts are a presentation feed, not the permanent history archive.

### Search and compare past seasons

In **History**, search by **original team**, not traded owner, and optionally limit the year range. Results include archived seasons, pick owner, CPU status, pre-lottery slot and movement when recorded; missing legacy metadata is labeled unknown. Results paginate at 50 without dropping matches. Select another comparison season to compare the currently viewed year's original teams side by side; teams absent from either season are identified explicitly.

### Automatic database backups and finalized corrections

After applying the updated SQL, every actual history insert, update or deletion stores an automatic server-side before/after snapshot in a private, client-append-only edit log. Existing records receive a baseline snapshot when upgrading. These revisions stay in Supabase until the project owner explicitly manages retention; browser reset or history deletion does not delete them. No-op upserts do not create duplicate revisions. Export downloaded revisions separately: same-database snapshots are not disaster-recovery or point-in-time database backups.

**Finalize Season** marks the stored record finalized. Replacing, rerunning or deleting a finalized record requires confirmation and an explicit correction reason of 8–500 characters. Direct database writes through the app cannot bypass that requirement. Archive visibility changes remain permitted and logged without a correction reason.

Under **History → Database backups and edit log**, load revisions and download a checksummed history export. A revision downloads its **before** record when available (the recoverable prior state), otherwise its inserted/baseline record. Restore it using **Import History** or **Recover Saved History**, review conflicts, confirm replacement, and supply a correction reason if the currently stored year is finalized. Restoration is a new audited edit, never a rewrite of the log. Audit snapshots and reasons are commissioner-only; never put secrets in correction reasons.

### Recover an actual past draft from a photo

1. In **Past Lotteries**, click **Enter a Past Draft**. Read your screenshot and type its actual season year, consecutive picks starting at #1, and original lottery teams. Use the exact team names from setup (suggestions are available); an optional owner identifies who received a traded pick.
2. Enter every pick for **Complete order**, or select **Partial — top three only** and enter exactly picks #1–#3. Partial records supply protection but never generate trades. Unknown odds, seed, standings and trades are not invented.
3. Click **Save / Confirm Past Draft**, check the confirmation, and save. **Edit Selected Year** opens a saved record for corrections; replacing any existing year requires confirmation. Other years and live setup/results stay unchanged. Known optional metadata is retained where the edited picks remain unchanged.
4. Select the **next season year** in Run the Lottery. Review the protection source and the automatically checked **Previous Top 3? / Previous #1?** columns. These use only the exact preceding year, by original team, not pick owner. Viewing another history year does not change live results or the protection source.
5. Review the independent rule toggles, current standings, owners and odds; run the **new** lottery. Impossible protection combinations stop with a message rather than silently permitting a repeat.
6. **Export History** and **Download JSON** for backups. History stays in browser storage by default; configure the optional Supabase archive below to sync between devices.

No screenshot has been uploaded to the app: screenshots are transcribed manually. Unsaved past results cannot be recovered automatically; do not rerun an old lottery to reconstruct them.

If the exact prior year is missing, the app warns and requires **Use manual protection checkboxes for this season** before drawing with either cooldown rule enabled. Review both columns, including explicitly confirming no flags when appropriate. That override applies only to the selected season and is cleared when the year changes; uncheck it to resume automatic history sourcing. Historical edits/imports/deletes and newly added teams are reflected immediately in automatic mode.

Older full-state backups remain compatible. **Import History** can expose their finalized orders in **Older finalized season** without changing live setup/results. Select an order, click **Load Order for Year Assignment**, assign the actual year (never guessed), review the record type and save. Imported unassigned candidates are available until reload or another import; save each needed order first. The legacy finalized archive/import candidate list retains its existing 12-entry limit; year-keyed Past Lotteries is not limited to 12.

1. **Enter teams & standings** — add non-playoff teams worst-to-best and set the pick owner for any traded pick.
2. **Review odds** — the odds table shows each team's pre-lottery slot, pick owner, balls, and chance on the first draw. Mark **CPU / locked** for original teams that must stay in their slots; their picks receive no balls, and the lock is labeled in results, history, and exports. A CPU lock overrides cooldown and consecutive-#1 restrictions only for that slot. Lock setup when it looks right.
3. **Run the lottery** — set the **Season year** and click **Start Lottery**. If that year is already saved, you are asked before it is replaced.
4. **View results & trades** — result cards show the pick, team, owner, pre-lottery slot, and movement (▲ up / ▼ down). The required trades are listed underneath.
5. **Saved to history** — the finished lottery is saved automatically under **Past Lotteries**.

### Draft-night presentation

Choose **Normal** or **Fast** reveal speed before or during a draw. **Skip Animation / Reveal All** is available while running and immediately finishes the same computed order. Neither control changes weighting, seeded randomness, protections, pick ownership, or trades. History is saved once when the complete order is revealed; a second start is blocked during the reveal.

Normal lottery reveals run for six seconds. Pick #1 gets a 7.5-second opening with a longer hold, gold confetti and wings. CPU locks, protected placements and standings placements use the short medallion reveal on the commissioner stage. The pick card identifies the original team and current owner separately.

**Watch live** has a local **Preview draw** between broadcasts. Three sample picks demonstrate a traded pick and two original owners. End the preview at any time. Sample picks never enter the public board, local history, Discord or the database. An incoming live draw takes priority. Commissioners can also turn on **Broadcast this draw live** before running an actual draw. The public board uses only the published pick number, team, owner and CPU-lock label. The animation follows publication by a few seconds. A viewer arriving late, reconnecting, or receiving several picks at once catches up directly to the latest published order.

The commissioner chamber uses up to 32 team shells. Spectators see 12 neutral Flockville shells until a pick is public. Both are decorative. To change the artwork for a team, edit `assets/team-logos/manifest.json` and supply an image you can use. Each of the 32 original cartoon mascots has a separate 192px PNG. A missing image or unknown team falls back to its initials.

The stage lazily loads Three.js and GSAP with pinned versions and integrity checks. GSAP controls the camera and graphics when available. Built-in easing and a 2D presentation cover blocked scripts and missing WebGL. **Sound off** is the default. Click it to enable locally synthesized machine and crowd effects. **Reduce motion** keeps reveals still. None of these settings affects the calculated order. Reloading during a reveal discards partial local results and keeps saved years unchanged.


## Required Trades

Before the lottery, Pick #N belongs to whoever owns the Nth-worst team's pick (Madden's default draft order). After the draw, the app computes the pick swaps needed so that every pick ends up with the team the lottery assigned it to (logic in `lottery-trades.js`):

- Trades are generated for **every** pick that has to move, not only for picks that were traded before the lottery.
- Swaps are made between the **current owners**. For example, if Baltimore owns the Bears' pick, Baltimore makes the trade.
- With unique owners, a cycle of length k needs k − 1 swaps. Already-correct owners are skipped. With duplicate owners the sequence is valid, but a globally minimum number of swaps is not guaranteed.
- Inconsistent results cannot be interpreted as “no trades needed”; the app reports a trade-validation error.
- Each trade reads `Team A sends Pick #X to Team B for Pick #Y`. Run them in the order listed.

Click **Generate Trades from Results** to add these swaps to the Trade List Builder as **Auto-generated** entries. Clicking it again skips swaps that are already in the list. You can edit or remove auto-generated trades just like manual ones.

### Undo and trade exports

**Undo last trade** removes only the newest trade. After generating a batch, it removes one trade, not the whole batch. It is disabled after use until another trade is added. It does not undo edits, deletions, setup changes, draws, imports, or finalization, and is not an unlimited undo history. **Export Trades CSV** downloads the list for a spreadsheet; **Copy Trades Table** copies a tabular version, with a text-download fallback if clipboard access is unavailable. Existing Discord exports remain available.

**Finalize Season** opens a confirmation dialog showing staged trades. Review or edit their From/To teams, assets, and notes, or remove entries before confirming. **Cancel** or Escape discards staged edits without changing the live list or finalizing. Confirmation saves the reviewed trade list, archives the season, and advances its year; it never executes trades inside Madden.

## Dry Run

1. Review live setup, season, protections, and rules, then click **Dry Run**.
2. Inspect the preview results and swaps, both marked **DRY RUN — not saved**.
3. **Export Dry Run** shares the preview without saving it. **Discard Preview** removes it.
4. To retain it, enter a **new unique season year**, different from the simulated year and every saved year, then select **Save Dry Run** and confirm. The simulated year and already-saved years are rejected; this workflow never replaces them.

Preview state is isolated: running or exporting a dry run does not overwrite live results, mutate the trade list, or automatically add a history record. A preview is not a finalized season and does not persist as an unsaved preview through reload. Save a wanted result explicitly.

## Playoff Brackets

Select **Playoff teams** (2–64, default 8), then **Generate Bracket** from the available results. Seeds follow overall pick order starting at Pick #1; non-power-of-two fields, including 6 or 12 teams, receive byes protecting the highest seeds. **Export Bracket CSV** and **Export Bracket Text** share the generated schedule. If the requested field exceeds the result count, the generator cycles the sorted results starting at Pick #1 again: seed numbers remain distinct, but team, owner, and pick can repeat. These repeated entries are placeholders, not distinct qualifiers; review the field before using it. It does not invent teams or simulate winners. Bracket rounds wrap or scroll on narrow screens, so large fields may require horizontal scrolling.

## Past Lotteries (History by Year)

- Each completed lottery is saved automatically under its season year. The saved record includes the date run, final draft order (with pre-lottery slot and movement), odds used, rule settings, seed, and required trades.
- Running a new year never overwrites other years. Re-running a year that is already saved asks for confirmation first.
- Pick a year in the **Past Lotteries** dropdown to view its full results and trades. **Delete This Year** removes one saved year after you confirm.
- **Export History** downloads all saved years as JSON. **Import History** accepts a history export or a full app export, merges it in, and asks before replacing years you already have.
- History is stored in its own localStorage key (`flockvilleDraftLotteryHistory`), so **Reset** does not delete it.
- The Supabase archive stores the same year-keyed records. Everyone can read cloud history without signing in; only accounts explicitly listed as Flockville admins can change it. Completed draws and edits queue only changed years, so unrelated local years do not overwrite newer cloud copies. A save is marked confirmed only after Supabase returns the matching stored records.
- The lottery and History pages show whether a draw is saved locally, waiting for admin sign-in, saving, confirmed, or failed. Pending years survive reload and retry after verified admin sign-in, reconnection, or **Retry cloud save**. Failed writes retry up to three times automatically; export a backup if errors persist.
- Loading or importing teams cross-checks **Previous Top 3**, **Previous #1**, and **CPU / locked**. Exact-prior-year history supplies automatic flags for original teams, not traded owners. Manual overrides remain explicit and disagreements, missing history, unmatched names, and inconsistent flags are surfaced in the setup panel. CPU locks remain current-season choices, not copied from previous seasons; they override protections only for their locked slots.
- **Finalize Season** archives the live draw using its recorded year (not a subsequently selected year) and advances to the following season. Protections already come from Past Lotteries; finalizing a historical draw is not necessary. Legacy live results without a verified year must be assigned through the history editor.
- **Archive This Year** hides a record from the default year list without deleting it. Enable **Show archived years** to view it and restore it using the archive action. Archived records still supply exact-prior-year protection and remain in backups.

### Independent protection overrides

**Protection Flag Sources**, below Active Lottery Rules, explains the source of Previous #1 and Previous Top 3 separately. **Override Previous #1** or **Override Previous Top 3** opens a team-selection dialog for only that flag. Select original entrants and save; cancellation leaves both sources unchanged. The other flag continues using its existing source. **Clear Protection Overrides** resumes automatic sourcing where the exact prior year exists.

Per-flag overrides apply only to their recorded season and do not edit history or pick ownership. Selecting another year makes them inactive; returning to their year reuses them until you clear the overrides. The older full manual-checkbox fallback is cleared when the selected year changes and remains useful when prior-year history is missing; review both flag columns explicitly rather than assuming absent history means no protections.

### Explicit recovery

In **Recover Saved History**, paste a supported history JSON backup or choose a JSON file, click **Preview Recovery**, inspect the years and warnings, and then click **Merge Recovery**. Previewing does not modify saved records. Merging is explicit and asks before replacing conflicting years; live setup/results are not silently replaced. Recovery uses supplied records only: it cannot retrieve unsaved draws, infer actual years, or reconstruct screenshots.

All JSON exports include a **SHA-256 checksum** generated with Web Crypto, which requires a supported secure context such as **HTTPS or localhost**. If Web Crypto is unavailable, the app reports an explicit export error; it does not silently omit the checksum. A checksum mismatch warns that content may have changed or been damaged; review the source before deciding to import. A checksum is an integrity aid, not proof of authorship or a security signature. Older compatible backups without checksum metadata remain usable. Keep independent exported backups: browser-local storage can be cleared, and cloud sync is optional.

### Configure the optional Supabase archive

The website can run without a database. To share lottery history across devices, create a Supabase project and:

1. Open the project's SQL Editor and run [`../supabase/schema.sql`](../supabase/schema.sql). **Existing projects must re-run the entire updated file** before deploying these features. It preserves existing records and admin accounts, adds automatic revision snapshots and finalized corrections, and creates the public dashboard and live-room tables/RPC. Row-level security allows public history/dashboard/broadcast reads but restricts mutations and audit-log reads to authorized league admins. No new service key, Realtime publication or scheduled job is required.
2. Invite the administrator from **Authentication → Users**. In the SQL file, replace the example email and run the commented insert statement as the project owner to authorize that account.
3. Add the deployed app URL to Supabase **Authentication → URL Configuration → Redirect URLs**.
4. Put the project URL and its **publishable** (or legacy anon) key in `supabase-config.js`. These browser values are public; **never** put a `service_role` or secret key in this file or the website.
5. Reload the site. Public history loads automatically. To save draws to Supabase, sign in under **Past Lotteries → Supabase History** using the admin account's email and password. If this account does not have a password yet, use **Email sign-in link** once, open the link in the same browser, and use **Set or change password**. Thereafter use email and password. Enable email/password authentication in Supabase Auth if needed. Wait for verified publishing access before drawing; pending local draws publish once access and archive reconciliation succeed.

Use **Publish Local History** to upload all existing browser records explicitly; confirmation warns that matching cloud years will be replaced. Automatic sync uploads only pending years. Pending admin edits take precedence on refresh; other conflicts require confirmation, and declining them pauses automatic publishing. Keep JSON exports as backups. The configured project URL and publishable key are public browser configuration; write access is controlled by row-level security. Without configuration, cloud controls remain disabled and local features are unchanged.

After signing in, the site separately checks that the account is in `flockville_admins` before allowing publishing; non-admins can still read the archive. If access fails or a request times out, the cloud status explains the error and **Refresh Cloud History** can retry. **Publish Local History** becomes available after publishing access is verified and at least one year is saved in this browser.

Deleting a saved year also deletes its cloud copy only after cloud history has been successfully loaded without unresolved conflicts. Otherwise the confirmation explains that deletion is local only, and the cloud copy can be restored by loading cloud history.

## Discord Exports

### Copy Lottery Announcement

Click **Copy Lottery Announcement** in the Live Draw section after running the lottery. This copies the full draft order with pick ownership details in Discord-ready format.

### Copy Discord Trade List

Click **Copy Discord Trade List** in the Trades section. Exports all current trades as a numbered list suitable for pasting directly into Discord.

### Copy Season Recap (latest season)

Click **Copy Season Recap** in the Lottery History section header. Copies the most recently finalized season as a Discord announcement block including full draw order.

### Copy Announcement (individual season)

Each season card in Lottery History has a **Copy Announcement** button. Click it to copy that specific season's results as a Discord-ready block.

### Copy All Season History

Click **Copy All Season History** in the Export Results section. Copies all finalized seasons in chronological order, separated by horizontal dividers, suitable for a full Discord recap post.



1. Set up teams and settings.
2. Run lottery.
3. Click **Finalize Season** to archive the season and prepare the next one.
   - The following season derives `previousTopThree` from the saved original entrants at Picks #1–#3.
   - Only the saved original entrant at Pick #1 has `previousNumberOne = true`.
   - Manual flags are separate fallback/override inputs; finalization does not create a competing flag source.
   - Results are archived into lottery history with the full draw order and the active rule version at finalization time.

## Finalized Seasons

The **Finalized Seasons** section (under Past Lotteries) shows every season archived with **Finalize Season**:

- **#1 pick** and **Top 3** summary.
- **Full draw order** — click *Full draw order* to expand all picks with pick ownership details.
- **Rules in effect** — each entry shows the rule settings that were active when the draw was finalized.

History is stored in `localStorage` and survives page refreshes. Up to 12 seasons are retained.

## Rule Tracking

### Active Lottery Rules

The **Active Lottery Rules** section always shows the current rule settings and the date/time they came into effect:

- Number of lottery picks
- Bottom-four protection on/off
- Top-3 cooldown on/off
- No consecutive #1 on/off

### Updating Rules

Change any setting in the **Lottery Settings** panel. The app automatically takes a snapshot of the new rule set the moment any setting is modified. The snapshot is stored as a new rule version and becomes the "active" version going forward.

No manual action is required to create a rule version — it happens automatically on every settings change.

### Rule Versions

The **Rule Versions** section lists the active and prior versions, most recent first. Each entry shows:

- When the version was replaced (i.e., when the next version took effect).
- An optional description of the change (auto-generated for reset events).
- The rule settings that were in effect during that period.

Up to 50 rule versions are retained.

Use a version's **Restore** action to apply its settings as a new active version. Restoring appends a snapshot rather than deleting intervening versions or rewriting the rules linked to old draws. Review protections and odds before the next draw.

### Linking History to Rules

When a season is finalized, the active rule version ID is stored alongside the season record. In **Lottery History**, the "Rules" line on each season entry shows the exact settings that were in effect for that draw.

## Persistence

- The app automatically saves to browser localStorage after meaningful updates.
- Refreshing the page restores teams, settings, history, lock state, seed config, latest results, and rule history.
- Results are completed only after the animation finishes. Reloading during a draw discards its partial live results rather than exposing them as a final order; saved past years are unchanged.
- If saved data is malformed or unsupported, the app safely falls back to defaults.

### Schema version

The localStorage schema remains **version 3**, with additive history, archive, and season-scoped protection metadata. Older saves (v1–v2) are accepted — `ruleHistory` defaults to an empty array and an initial snapshot is taken from the restored settings. Unassigned legacy season years are never inferred.

## Import / Export JSON

- **Download JSON** exports current setup/results/history, rule history, Past Lotteries, and metadata.
- **Import JSON** restores app state from prior export files.
- Older exports without `ruleHistory` are still accepted; a rule snapshot is taken from the imported settings automatically.
- Past Lotteries in an imported file are merged into your saved history (you are asked before any saved year is replaced).

## Seeded Mode (Optional)

- Enable **Use deterministic seed** and provide seed text to produce reproducible draws.
- Leave it off for normal random behavior (`Math.random`).
- Seed information is shown in audit metadata and included in exports.

## Validation

The app has no build step. From the **repository root**, install the test dependencies and Chromium, then run the Node and browser checks:

```bash
npm ci
npx playwright install chromium
npm test
npm run test:database
npm run test:browser
```

On Linux, use `npx playwright install --with-deps chromium` if browser system dependencies are missing. Python 3 is required for the browser suite's configured static web server. Playwright runs desktop (1280px) and mobile (390px) projects. The Node baseline can also run directly with `node --test flockville-draft-lottery/*.test.js`. Verify the UI manually using the following checklist:

The database regression uses an isolated, in-memory PostgreSQL-compatible PGlite instance with stubbed Supabase roles/Auth. It checks repeat-safe migrations, preserved data/admins, public versus private access, baseline/before/after snapshots, immutable finalized results, correction reasons and live-room integrity. It never connects to or modifies the production Supabase project. For reliable software-rendered WebGL coverage on resource-limited hosts, run `npx playwright test browser-tests/stage-3d.spec.js --project=desktop --workers=1` separately from the other browser files.

The selection tests cover constrained draws, reservations, waitlists, duplicate handling, publication, private access, concurrent changes and Discord role pagination. Browser tests simulate Supabase and Discord. Run the selection flow with `npx playwright test browser-tests/team-selection.spec.js`.

The game-day suite covers dashboard recovery, live handbook links, the quick reference PDF, conversion and approval thresholds, ability filter links, member odds and unchanged seeded draws after filtering. Run it with `npx playwright test browser-tests/game-day.spec.js`.

The layout suite additionally checks 1920px, 768px, and 375px widths and attaches full-page screenshots to its test results for visual review. It checks panel/card overflow, touch-target sizing, centered dialogs, keyboard focus, Chromium accessibility-tree control names, reduced motion, and representative text/control contrast. These checks supplement, rather than replace, manual screen-reader and visual review. Run just these checks with `npx playwright test browser-tests/layout.spec.js`.

- New lottery draws are recorded in history after **Finalize Season**.
- The full draw order expands correctly per season entry.
- The "Rules" line on each season entry matches the settings that were in effect.
- Changing any setting in the Settings panel creates a new entry in **Rule Versions**; restoring an old version appends a new active version.
- **Active Lottery Rules** always reflects the current settings.
- Loading an older JSON export (without `ruleHistory`) continues to work.
- Refreshing the page restores all data including rule history.
- Completing a lottery saves it under **Past Lotteries** for the selected season year. Re-running that year asks before replacing it.
- Deleting a year removes only that year. Export History followed by Import History restores it.
- The required trades turn the pre-lottery order into the lottery order. **Generate Trades from Results** adds them once and skips duplicates on repeat clicks.
- Auto-generated trades show the **Auto-generated** badge; manually added trades show the **Manual** badge.
- **Copy Lottery Announcement** copies the current results in Discord format.
- **Copy Season Recap** copies the latest finalized season announcement.
- **Copy Announcement** on each season card copies that season's results.
- **Copy All Season History** copies all seasons in chronological order.
- Clipboard copy actions show a toast on success and a fallback message if clipboard access is blocked.
- **Undo last trade** removes only the newest trade (one from a generated batch), then disables until a new addition; it does not undo edits or deletions. CSV and table exports preserve order and notes.
- Finalization cancellation leaves history and season untouched; confirmation shows the required swaps.
- Dry-run preview/export/discard leave live state untouched; saving requires a new unique year and confirmation. The simulated year and already-saved years are rejected, not replaced.
- Brackets support byes and large fields; narrow layouts wrap or scroll without clipping controls.
- At widths below 768px, editable team cards replace the setup table; controls have at least 44px touch targets.
- Archive/restore does not remove protection data; independent overrides affect only the selected flag and season.
- Recovery preview is read-only; merge is explicit; checksum warnings are visible.
- All JSON exports include SHA-256 checksums; unavailable Web Crypto causes an explicit export error. Verify with HTTPS or localhost.
- The glossary opens from How It Works, is keyboard accessible, and closes with Escape or its Close button. The text walkthrough describes all workflows without external media.

```bash
# Syntax check
node --check flockville-draft-lottery/app.js

# Tests (tie-break ordering, required trades, history, app integration)
node --test flockville-draft-lottery/*.test.js
```
