# LUUP

A digital vinyl collection — a pure vinyl YouTube player.

Not a music app with a vinyl skin. LUUP is your record shelf in the palm of your
hand: flip through a crate of album sleeves, pull one out, and watch it spin.
Audio streams from YouTube.

Inspired by physical crate-digging, the BeoSound 9000's precise linear motion,
and [Plastic](https://myplastic.app)'s clean rendering of records as objects.

## Features

- **Crate (record-bin dig).** Your collection fans toward you in 3D. Drag,
  scroll, or arrow-key through it; the focused sleeve stands tallest with a
  sliver of vinyl peeking out behind it.
- **Spinning record player.** Tap a record and it transitions to a rotating
  vinyl with the album art as the center label and a tonearm that glides down
  on play.
- **Add from YouTube.** Search official studio audio (filters out music videos,
  live takes, covers, and lyric videos) or paste any YouTube / YouTube Music link.
- **Real album covers** fetched from the iTunes catalogue.
- **Background playback.** A direct audio-stream engine keeps playing when the
  screen locks or you switch apps, with a YouTube iframe fallback. Lock-screen
  and media-key controls via the Media Session API.
- **Persistent.** Your crate, likes, and last position are saved locally.
- Seeded with a few starter records on first run — remove any you don't want.

## Run it

It's a single self-contained file. Open `index.html` in any modern browser, or
host it anywhere static.

### GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
Your app goes live at `https://kqwellnewtothis.github.io/LUUP/`.

## Notes

Playback relies on public third-party stream/search endpoints (Piped, Invidious)
and may vary with their availability. No build step, no dependencies — just the
one HTML file (Tailwind is loaded from its CDN at runtime).
