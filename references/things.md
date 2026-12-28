# Things: what they own, so every set starts from it

A light in the office can move to the bedroom tonight. A box of books can become a wall. You can only suggest that when you know it is there.

`scripts/things.py` keeps the list in `things.json`.

```bash
python3 "$SKILL"/scripts/things.py add "Small LED panel" --kind light --room office --photo photos/led.jpg
python3 "$SKILL"/scripts/things.py set small-led-panel --verdict love --note "battery lasts an hour"
python3 "$SKILL"/scripts/things.py move small-led-panel bedroom
python3 "$SKILL"/scripts/things.py list --kind light
```

Cannot run commands? Keep the same list in the chat, and give it back whole when the person asks for it.

## Filling it

Let them talk and snap. One photo of a shelf can be ten things.

1. Write down what you see. Read a model name only when it is legible.
2. Write down how they feel about it: love, keep, hate or unsure. Hated things never go on a set.
3. Note where it is and whether it can move. A sofa stays, a lamp travels.
4. Ask about at most one thing you cannot tell, such as "Is that a light or a speaker?"
5. Read the list back in one short block and let them correct it.

Do not list papers, medicine, keys, passwords, serial numbers or anything that says who lives there.

## Using it

- Look at the list before buying anything.
- When a thing comes from another room, say so: "Bring the softbox from the studio."
- One thing, one place. The same light cannot be in two sets that stay up.
- **Props.** When they plan a video, search the list for something to hold or point at. Pancake mix, a rope, a stack of cards. A real thing on the table beats a graphic when it makes the idea clear at once.
