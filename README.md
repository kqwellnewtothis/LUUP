# LUUP

A digital vinyl collection — a pure vinyl YouTube player.

Not a music app with a vinyl skin. LUUP is your record shelf in the palm of your
hand: dig through a crate, pull a record out, read about it, and watch it spin.
Audio streams from YouTube.

Inspired by physical crate-digging, the BeoSound 9000's precise linear motion,
and [Plastic](https://myplastic.app)'s clean rendering of records as objects.

## The four-screen flow

1. **Shelf** — your collection as a receding stacked crate (Plastic-style). Drag
   to dig; **press and hold** the front record to peek the disc out of its
   sleeve; **tap** to open it.
2. **Detail** — a Spotify-style page: the record and cover, release facts, and
   artist + album descriptions, with a big play button.
3. **Now Playing** — the record spinning on the deck, over a full-bleed blurred
   album-art backdrop, with transport, scrubber, and a release-date chip.

## Features

- **Hyperreal colored vinyl.** Each disc is layered concentric grooves, a moving
  specular highlight, and a center label of the cover art. The **disc color is
  derived from each album's artwork**, so every record looks unique.
- **Add from YouTube.** Search official studio audio (filters out music videos,
  live takes, covers, and lyric videos) or paste any YouTube / YouTube Music link.
- **Metadata & descriptions.** Release date, album, and genre from the iTunes
  catalogue; artist and album prose from Wikipedia.
- **Background playback.** A direct audio-stream engine keeps playing when the
  screen locks or you switch apps, with a YouTube iframe fallback. Lock-screen
  and media-key controls via the Media Session API.
- **Correct by construction.** The library only ever holds tracks whose video ID
  came from a live search or a pasted link, so the title you see always matches
  the audio you hear.
- **Persistent.** Your crate, likes, and last position are saved locally.
- Seeded on first run by live search (so starter records are always real and
  playable) — remove any you don't want.

## Attribution

Artist and album descriptions are fetched from **Wikipedia** and shown with a
visible credit linking to the source articles, available under
[CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). Album artwork and
release facts come from the Apple iTunes Search API.

## Run it

It's a single self-contained file. Open `index.html` in any modern browser, or
host it anywhere static.

### GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
Your app goes live at `https://kqwellnewtothis.github.io/LUUP/`.

## Notes

Playback and search rely on public third-party endpoints (Piped, Invidious) and
may vary with their availability. No build step, no dependencies — just the one
HTML file (Tailwind is loaded from its CDN at runtime).
