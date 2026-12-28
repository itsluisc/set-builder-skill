# Set Builder

**Turn the room you have into a place worth filming in.**

![A small kitchen: today, as a set, and as your phone records it](examples/before-and-after.jpg)

Snap your room. Say what gear you have. Name a show you love. Your AI finds the corner you never noticed, puts the light at an exact angle and shows you your own room as a set. Then it tells you what to move, step by step.

It is a skill: a folder of instructions and small tools for the AI you already use. Claude Code, Codex, Cursor, Grok or any agent that can see pictures.

## Get it

```bash
npx skills add itsluisc/set-builder-skill
```

That works for Claude Code, Codex, Cursor and others: it asks which one you use. Only Claude Code? This does the same:

```bash
git clone https://github.com/itsluisc/set-builder-skill ~/.claude/skills/set-builder
```

Any other agent, or just a chat? Paste this into any AI that can see pictures and read a link:

> Read https://raw.githubusercontent.com/itsluisc/set-builder-skill/main/SKILL.md and follow it. Here are photos of my room.

Then send your AI some photos and talk:

> Here is my bedroom. I have a Shure mic and one little light. I want it to feel like my favourite podcast. I hate the left monitor.

## What you get

- **Three sets for every room.** With what you have, closest to the look you want, and the best this room can do.
- **Exact places.** Seat, camera, light and mic on a floor plan. "45 degrees to the left, 4 ft from the face, 6 ft high."
- **Your room, repainted.** Same walls, same windows, nobody in it.
- **The video before you film it.** The same set through your phone, upright, the way it looks when you post it.
- **A page to send.** Before and after, steps and shopping list in one file. Download [the example](examples/kitchen/set.html) and open it.
- **Clean my room.** Desk, cables, books, drives. Sorted so that every direction can be filmed.
- **Your things, remembered.** Lights, cameras, tripods and props, and where they are.

## Make your own app

[`app/`](app) is a complete phone app that does this: snap, get the plan in about half a minute, and the pictures in the next few minutes. It runs on your own plans. [Set it up](references/your-own-app.md).

## The idea behind it

Four things make a shot feel like a movie: depth, separation, one light from the side and few colours. The skill looks for them in every direction, also behind the door. [Read how it sees](references/the-eye.md).

## Private by default

Your photos stay with you and the AI services you choose. Nothing is sent to us. Sizes, distances and prices are estimates, so measure before you drill or buy.

## Help out

Tried it? Open an issue with what it got wrong. Pull requests are welcome, small ones first. Do not post photos of a home that is not yours to show.

Made by [Luis Carrillo](https://github.com/itsluisc) with Claude and Codex. [MIT licence](LICENSE). Fonts in the app are under the SIL Open Font License.
