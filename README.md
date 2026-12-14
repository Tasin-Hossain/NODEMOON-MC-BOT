# Discord Bot (Node.js / discord.js v14)

Components V2 style message bot. Product card, rules panel ar purchase verification system.

## Features

| Command | Ki kore |
|---|---|
| `/setup` | Customer role ar staff log channel set kore (per server, database e save hoy) |
| `/post` | Banner + title + description + max 3 ta link button soho card pathay |
| `/verify-panel` | "Verify your purchase" panel pathay (button -> form -> staff approve -> role) |
| `/rules` | Rules panel pathay (default rules ache, nijer rules dite parbe) |
| `/ping` | Bot latency |

Verification flow: user **Start Verification** e click kore form fill kore -> request staff channel e jay -> staff **Approve/Deny** kore -> approve hole user Customer role pay ar DM paay.

## Setup

1. Node.js 20+ install koro
2. `npm install`
3. `.env.example` copy kore `.env` naam dao, `DISCORD_TOKEN` boshao
4. `npm start`
5. Discord e `/setup customer_role:@Customer log_channel:#verification-logs` chalao
6. `/verify-panel`, `/rules`, `/post` use koro

### Discord Developer Portal

- Bot tab theke token nao (Intents lagbe na)
- OAuth2 -> URL Generator: scopes `bot` + `applications.commands`
- Bot permissions: `View Channels`, `Send Messages`, `Embed Links`, `Manage Roles`
- Server settings e bot er role ta **Customer role er upore** rakho, na hole role dite parbe na

### Testing er shomoy

`.env` e `GUILD_ID` dile commands shudhu oi server e register hoy (instant). Production e `GUILD_ID` khali rekhe dao, tahole sob server e kaj korbe.

## Example

```
/post title:Sift Toolset description:A little blub goes a long way!\nGive your players a first taste. image:https://.../banner.png button1_label:Get on MCModels button1_url:https://... button2_label:Get on BuiltByBit button2_url:https://...
/rules footer:Breaking the rules may lead to a ban
/rules rules:Be respectful\nNo spam\nNo NSFW title:Community Rules
```

Notun line er jonno `\n` likho (slash command e real enter dewa jay na).

## Project structure

```
src/
  index.js            Entry point (ShardingManager)
  bot.js              Discord client (runs per shard)
  config.js           Env + settings
  deploy.js           Slash command register (skips if unchanged)
  commands/           Slash commands (admin/, utility/)  <- notun file dile auto load hoy
  interactions/       Buttons ar modals (customId diye route hoy)
  events/             Discord events
  views/              Message layouts (Components V2)
  database/           SQLite (settings + verification requests)
  constants/messages.js  Sob text ekhane, edit/translate korte shohoj
scripts/check.js      Offline test (npm run check)
```

Notun command: `src/commands/` e file banao, `data` ar `execute` export koro. Bas, auto load hobe.

## Scale ar optimize

- **Sharding**: `npm start` ShardingManager diye shard count auto nei. Boro hole kichu korte hobe na.
- **Single process**: choto bot ba kom RAM er host e `npm run start:single` (ba `SHARDING=false`).
- **Low memory**: message/reaction cache off, shudhu `Guilds` intent.
- **Database**: SQLite (WAL mode), per-server settings. Ek server er config onno server ke affect kore na.
- **Atomic approve**: duijon staff ek shathe click korleo ekbar-i role jay.
- **Cooldown**: spam rokhte per-user cooldown ache.
- **Command deploy**: command na bodlale restart e API call hoy na (rate limit bachay).
- **Graceful shutdown**: SIGTERM/SIGINT e clean bondho hoy.

SQLite ek machine e onek shard-er jonno thik ache. Jodi onek machine e bhag kore cholate chao, tokhon PostgreSQL e jete hobe (`src/database/index.js` e shob query ek jaygay, tai bodlano shohoj).

## Hosting

**Docker**: `docker compose up -d --build` (database `bot-data` volume e thake).

**Free hosting e ekta joruri kotha**: database file ta **persistent disk** e rakhte hobe (`DB_PATH`). Onek free host e disk ephemeral, restart e data hariye jay, tokhon `/setup` abar korte hobe ar pending request gulo harabe. Persistent disk wala option (Oracle Cloud Always Free VM, nijer PC/VPS, Raspberry Pi) best. Free tier policy bodlay, tai deploy korar age check kore nio.

Start command: `npm start` (Docker e automatic).

## Notes

- `BuiltByBit` box ta shudhu tokhon dekhay jokhon `/verify-panel` e `link_url` dao. Oi box e `/sync` command er kotha lekha ache, seta BuiltByBit er nijer bot/system er command, ei bot e nai.
- Verification ekhon staff manually approve kore. MCModels/BuiltByBit API access pele auto-verify jora jabe (`src/interactions/modals/verify-submit.js` e).
- Bot er sob message English e. Bodlate chaile `src/constants/messages.js` edit koro.
- `.env` kokhono GitHub e push koro na.
