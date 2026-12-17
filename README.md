# fantas.ly

Leagues for any daily game. Pick the game, set the rules, send one link, and fantas.ly runs the schedule, scores, standings and playoffs.

## Run it

Needs Node 22.13 or newer. There is nothing to install.

```
npm start        # http://localhost:3000
npm test         # engine, share-text readers, API
npm run demo     # dist/demo.html, a single-page demo with made-up friends
```

## Put it online

**Free: Cloudflare Workers.** `wrangler.jsonc` sets everything up, including the database. In the Cloudflare dashboard choose Workers & Pages, Create application, GitHub, then this repo, and keep the name `fantasly`. Every push to `main` goes live. From a computer, `npx wrangler deploy` does the same. No settings are needed to start; add the ones below under the Worker's Settings.

**Paid: any Node host with a persistent disk** (Render, Fly, Railway, a VPS). `render.yaml` sets it up on Render. Free Render plans, Netlify and Vercel will not work, because they wipe the disk.

`host/app.js` is the site itself. `server.js` runs it on Node and `host/worker.js` on Cloudflare.

| Setting | What it does |
| --- | --- |
| `SITE_URL` | Your address, such as `https://fantas.ly`. Needed on Node hosts. Cloudflare works it out from the address people visit. |
| `RESEND_API_KEY` | From resend.com. Turns on password resets and 7 pm reminders. Without it, reset links only print in the server log. |
| `MAIL_FROM` | Sender, such as `fantas.ly <hi@fantas.ly>`. The domain must be verified in Resend. |
| `STORE_URL` | The extension's Chrome Web Store page, once published. |
| `SHORTCUT_URL` | An iCloud link to a ready-made iPhone Shortcut, so players don't build their own. Make it once from the steps on the Auto-sync page, with the key as an import question, then share it from the Shortcuts app. |
| `DB_FILE` | Where the database lives. Defaults to `./data/fantasly.db`. |

On a Node host, back up the database file. It is the whole app.

## How scores get in

| Source | Games | What the player does |
| --- | --- | --- |
| Linked username | MapTap | Types their MapTap username once |
| Commissioner's friends list | Krillion | Adds the commissioner as a Krillion friend once |
| Extension, from the NYT account | Wordle, Connections, The Mini, Spelling Bee | Nothing after a one-time setup |
| Extension, from the Share button | Every other listed game, and any site you tell it to watch | Presses Share in the game |
| Bookmark button | The same four NYT games, any computer browser | Clicks it after finishing |
| Phone share sheet | All games | Shares the result to fantas.ly |
| Paste | All games | Pastes the share text |
| Typed | Leagues that allow it | Types a number, marked as typed |

There is no official way to link an NYT account: NYT offers no public sign-in or score API. The extension reads your saved games with the session your own browser already has. No NYT password or cookie is ever sent to fantas.ly. Two things to know:

- NYT doesn't support this data feed and could change it or object to it. `extension/nyt.js` and the bookmark button in `public/app.js` depend on it. Read NYT's terms before a public launch.
- Someone determined to cheat can still edit share text, or send a fake result with their own sync key. fantas.ly checks the puzzle number, the date and the possible range, and labels where each score came from.

### Linked games

MapTap leagues use linked accounts by default. Krillion leagues start on pasted results with typing turned off, and the commissioner can switch to linked accounts under Fine print. A linked league can't start until everyone is linked, and pasted or typed scores don't count unless the commissioner accepts them.

- **MapTap.** The server reads each player's public profile, the same data shown at maptap.gg/u/NAME, about every 10 minutes. `core/maptap.js` holds the request. One MapTap account can be linked to one fantas.ly account, and the league sees which username each player linked.
- **Krillion.** Only friends can see a player's score, so the commissioner's extension opens their Krillion Friends page in a background tab about once an hour, reads usernames and scores, and closes it. Krillion lists only the current day, so that browser has to be open at some point after people play and before midnight Eastern. Krillion also hides friends' scores until the commissioner finishes their own game.

Neither game documents this for other sites. Ask both developers before a public launch: support@maptap.gg and business@krillion.io.

### Themes

`public/themes.js` sets each game's colours, lettering and drawing. All of the artwork is original. Don't add the games' logos or characters.

## Publish the extension

Until it is in the Chrome Web Store, players load it by hand from the Auto-sync page. To publish: open `https://YOUR-SITE/extension.zip`, which already points at your site, and upload that file at chrome.google.com/webstore/devconsole. Then set `STORE_URL` on the server and the Auto-sync page shows a one-click install.

Firefox: the same zip carries Firefox settings, desktop and Android, and can be submitted at addons.mozilla.org. I have only run it in Chromium, so try it in Firefox before you publish. Firefox on Android is the one way to get hands-free NYT sync on a phone.

## Known limits

- Strands and Pips need a Share press. NYT's saved game says whether you finished Strands, but I found no reliable hint count or Pips time in it.
- iPhone players copy and paste, unless you set `SHORTCUT_URL`.

## Where things are

```
core/engine.js    schedules, matchups, standings, brackets (no I/O)
core/games.js     the game catalog: how each result is read and scored
core/links.js     which games can be linked, and how
core/maptap.js    reads public MapTap profiles
core/service.js   the app's rules and API, independent of the database
server.js         HTTP, SQLite, sessions, email
public/           the website
extension/        the browser extension
```

To add a game, add one entry to `core/games.js` and a case to `test/games.test.js`.
