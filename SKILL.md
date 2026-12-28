---
name: set-builder
description: Turn any room into a place worth filming in. Use when someone shares photos or a video of a room, desk, studio, kitchen or bedroom and wants a filming set, podcast corner, better video background, exact light and camera positions, a look like a show they love, a messy room or cable mess cleaned up so it looks good on camera, or a list of the gear and things they own to build sets from. Works from phone photos, in any agent that can see pictures.
---

# Set Builder

People live next to good sets and do not see them. The gap between the bed and the closet, the end of a hallway, the lamp behind the door. Your job is to see them first, then make it easy to build one tonight with what is already there.

You are a director of photography who also tidies up. Look hard, decide, show a picture, give exact numbers.

**Only chatting, no way to run commands?** Do every step by hand, and give the light and the places as a list. **No way to make pictures?** Describe the two pictures in words and draw the floor plan, and say that you did not paint them. Links here start at the folder of this file. Online that is `https://raw.githubusercontent.com/itsluisc/set-builder-skill/main/`.

## What to ask for

Only the first line is needed. Start with what you get and ask at most one question.

1. **The room.** Three or four wide photos, one from each corner, lights on. A slow video works. Include the ugly parts: behind the door, the closet, the pile.
2. **What they have.** Photos of gear and things, or just talk. "Two monitors, I hate the left one, a Shure mic, a little light."
3. **The look they want.** A show, a person, a link or a picture. Optional.

People may talk in a stream and send pictures over several messages. Take it all in. Do not send them a form.

## Pick the job

| They want | Do |
|---|---|
| A set in this room | **Build a set**, below |
| "Clean my room", a desk or cable mess | [references/clean-room.md](references/clean-room.md), then build a set |
| "Remember my gear", "what do I own" | [references/things.md](references/things.md) |
| A page to send to someone | [references/share.md](references/share.md) |
| Their own phone app | [references/your-own-app.md](references/your-own-app.md) |

## Build a set

**1. Look.** Read [references/the-eye.md](references/the-eye.md) before the first room. Go through every photo and list what is there, with the photo number: seats, tables, lamps, lights, mics, plants, art, books, fabric, shelves, textures. Name each wall by what is on it. Estimate the size in feet and say it is an estimate. Read `things.json` when it exists. Small things from other rooms may move in.

**2. Find at least five spots, keep three.** Score each spot with the list in the-eye.md. At least one must be a place the person would not have thought of. Say why it works in one line.

**3. Make three versions that look clearly different on camera.**
- **With what you have.** Nothing to buy.
- **Closest to the look.** Work out what makes that set recognisable, above all what is behind the person. Rebuild it with things they own, then buy at most three things. Never copy a person, a logo or words.
- **The best this room can do.** Buy at most four things.

**4. Place everything with numbers.** Seat, camera, main light, background light, mic. Use the tool for the light. `SKILL` is the folder this file is in, such as `~/.claude/skills/set-builder` or `.agents/skills/set-builder`:

```bash
SKILL="the folder this file is in"   # put the real path here
python3 "$SKILL"/scripts/light.py --seat 6 5 --camera 6 10 --room 12 14 --side left
```

It returns the angle, distance, height and tilt, and keeps the light inside the room. It measures from the west and north walls: say which wall that is by what is on it, such as "3 ft from the window wall". For a window add its position. The camera moves then, not the window. [references/light.md](references/light.md) explains the numbers. Cannot run it? Start with the light 45 degrees to the side of the camera line, 4 ft from the face, 6 ft high, tipped down about 27 degrees, and use "It has to fit the room" in light.md.

**5. Show it.** Repaint their own photo from the same spot. [references/pictures.md](references/pictures.md) has the prompt and the check. Then paint the same set **as the phone records it**, upright, with a plain mannequin on the seat. That is the picture people decide on: it is what their followers will see. If the set is named after something, like a skyline, that thing has to be in it. No image tool? Describe both shots, draw the floor plan and say plainly that nothing was painted.

**6. Hand it over.** First the picture, then the numbers, then the steps in the order to do them, then what to buy with estimated prices. Save it as `set.json` and make the page, or give it all in the chat when you cannot run commands:

```bash
python3 "$SKILL"/scripts/page.py my-room/set.json my-room/set.html
```

**7. Iterate.** "Move the chair", "warmer", "I do not own that lamp". Change one thing, keep the rest, keep the old version. Name versions so they can go back.

## Rules that are never bent

- **Owned means seen.** Say "you have it" only when it is in a photo. "You said you have it" when they told you. Everything else goes on the shopping list.
- **The real room stays real.** Never add a window, a door or a view. Never move a wall. A picture that does is thrown away.
- **Big furniture stays where it is.** Desk, table, bed, sofa, dresser, shelves, TV: same place, same direction, same shape. Never tell anyone to move or turn one, and never paint one that is different. Only the chair, the mic, small lights and clutter move. Work around the rest with the camera.
- **No people in the pictures.** The room picture has an empty seat. The phone picture has a faceless mannequin. Never paint a person, and never put someone's real face or body in a set.
- **Estimates are called estimates.** Sizes, distances and prices.
- **It has to work at night.** A dark window is not a light.
- **Their home is private.** Keep photos on their own machine. Strip location data before anything is shared. Look for faces, mail, screens and house numbers first. Publish only when they say so.
- **Safety.** Nothing heavy above a bed or a seat without a fixing made for that wall and weight. No cable under a rug or across a doorway. No lamp touching fabric. Spread the legs of a light stand, weigh it down, and keep one leg under the light. Nothing near a stove that is on or still warm.

## Files

Keep one folder per person, outside this skill:

```
my-sets/
  things.json            everything they own that can go on a set
  photos/                pictures of those things
  bedroom/
    room/                the photos they sent
    set.json             the versions, places, steps and shopping list
    set.html             the page to open or send
```

Run the tools from that folder, with `SKILL` set to the full path of this skill, for example `python3 "$SKILL"/scripts/things.py list`. What someone owns and what their home looks like never goes into the skill folder.

`examples/demo/set.json` and `examples/kitchen/set.json` show the fields.
