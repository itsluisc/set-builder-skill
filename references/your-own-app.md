# Your own phone app

`app/` is the whole app: snap a room on a phone, get three sets, a floor plan with the light at an exact angle, pictures, steps and a shopping list. Every person has their own rooms and their own private link. It is yours to change.

## What it needs

- A Mac that stays on. It does the thinking on **your own** plans, so there is no API bill.
- Node 24 or newer, [ImageMagick 7](https://imagemagick.org) (`magick`) and `yt-dlp`
- The [Codex CLI](https://github.com/openai/codex), signed in with ChatGPT. It plans and checks.
- [subpowers](https://github.com/itsluisc/subpowers), signed in to ChatGPT. It paints. Grok is the spare.

## At home

First the programs, once:

```bash
brew install node imagemagick yt-dlp
npm install -g @openai/codex
codex login
```

Then subpowers, from [its page](https://github.com/itsluisc/subpowers). `npm run phone` tells you when one is missing.

```bash
cd app
npm install
npm run phone
```

Scan the code with a phone on the same Wi-Fi. That one link opens every room, so keep it in the family.

People are in `public/people.json`. An id is short: small letters, numbers and dashes.

```json
[{ "id": "sam", "name": "Sam", "rooms": [] }]
```

## From anywhere

A free Cloudflare account holds the page and the photos. Your Mac fetches new rooms and sends the sets back. It only makes outgoing calls.

1. Sign in: `npx wrangler login`. Then open R2 once in the Cloudflare dashboard and switch it on. Cloudflare may ask for a card, also for the free amount.
2. Pick a name. In `wrangler.toml` write `name = "YOUR-NAME"` and `bucket_name = "YOUR-NAME-rooms"`.
3. Make the project and the private storage:

```bash
npx wrangler pages project create YOUR-NAME --production-branch main
npx wrangler r2 bucket create YOUR-NAME-rooms
```

4. Make two long random keys, for example with `openssl rand -hex 24`. Give them to the project. It asks for each value.

```bash
npx wrangler pages secret put APP_KEY --project-name YOUR-NAME
npx wrangler pages secret put WORKER_KEY --project-name YOUR-NAME
```

5. Put the same keys on the Mac. Make the folder with `mkdir -p ~/.my-set-builder`, write `~/.my-set-builder/keys.env`, then lock it with `chmod 600 ~/.my-set-builder/keys.env`:

```
APP_KEY=...
WORKER_KEY=...
SITE=https://YOUR-NAME.pages.dev
```

6. Publish and start the helper:

```bash
npm run build
npx wrangler pages deploy --branch main
scripts/install-online.sh
```

Open `https://YOUR-NAME.pages.dev/k/YOUR-APP-KEY` once on your phone. Keep that address to yourself. To share one person's rooms, open their page and share it from the browser. That link opens their rooms and nothing else.

`scripts/install-online.sh --undo` stops the helper. New rooms wait until it is back.

## Good to know

- Three rooms are made at the same time. A plan takes about 25 seconds, pictures 60 to 100 seconds, longer when one is refused and painted again. Then it paints what the phone records in each set, about a minute more. If one of those is refused twice, that set goes without.
- Photos lose their location before they leave the phone. They go to your storage, your Mac, and the AI services you signed in to. Tell people that.
- Taking a room out of the app removes it online. A copy stays on your Mac in `~/.my-set-builder/app/.jobs` until you delete it there.
- A shared link has no end date. A new `APP_KEY` stops all links at once, yours too.
- Everyone with a link uses your AI plans, so share it with people you know.
- Change what it says about sets in `scripts/worker.mjs`, under `instructions`. The helper runs a copy, so run `scripts/install-online.sh` again after changing scripts or people. For the page, build and publish again.
- Run `npm test` after changes.
