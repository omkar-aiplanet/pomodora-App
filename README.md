# Pomodoro

A focus timer rebuilt as the object the technique is named after: Francesco
Cirillo's wind-up *pomodoro* (tomato) kitchen clock. Work in focused rounds,
then rest — and watch the colored sector wind down across an engraved
60-minute face, one minute every six degrees, just like a real dial.

![Pomodoro timer](preview.png)

## Use it

Open `index.html` in any modern browser. No build step, no dependencies.

```sh
# or serve it locally
python3 -m http.server
# then visit http://localhost:8000
```

## What it does

- **Three modes** — Focus, Short break, Long break. Focus sessions wind down
  in tomato red; breaks wind down in vine green, so the color always tells you
  which kind of time you're in.
- **A real dial** — the remaining time is a depleting sector over an engraved
  minute face, not a generic progress ring. The countdown is timestamp-based,
  so it stays accurate even when the tab is in the background.
- **Rounds** — a row of tomatoes fills as you finish focus sessions; after the
  set number of rounds you earn the long break, and the cycle resets.
- **A bell** — a soft two-note chime when a round ends (generated with the Web
  Audio API — no sound file). Toggle it off anytime.
- **Stays out of the way** — the tab title shows the live countdown, and an
  optional desktop notification fires if a round ends while you're away.

## Keyboard

| Key | Action |
| --- | --- |
| `Space` | Start / pause |
| `R` | Reset the current round |
| `1` `2` `3` | Switch to Focus / Short break / Long break |

## Settings

Open **Adjust** to change focus length, break lengths, and how many rounds
come before a long break, plus whether the next round starts on its own and
whether the bell rings. Everything is saved to your browser.

## Built with

Plain HTML, CSS, and JavaScript. Type is [Fraunces](https://fonts.google.com/specimen/Fraunces)
for the winding digits and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono)
for the engraved markings.
