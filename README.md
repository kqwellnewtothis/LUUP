# LUUP

A digital vinyl collection — a pure vinyl YouTube player with **real 3D records**.

Not a music app with a vinyl skin. LUUP is your record shelf in the palm of your
hand: flip through a crate, pull a record out, read about it, and watch it spin.
Audio streams from YouTube. The vinyl is rendered in real 3D (WebGL / Three.js).

Inspired by physical crate-digging, the BeoSound 9000's precise linear motion,
and [Plastic](https://myplastic.app)'s clean rendering of records as objects.

## The four-screen flow

1. **Shelf** — your collection filed as upright spines, viewed head-on like a
   real record shelf. Drag to flip; tap a record to pull it.
2. **Selected** — the chosen record, its colored 3D disc sliding half-out of the
   sleeve. Play it, or open the details.
3. **Detail** — a Spotify-style page: artist photo header fading into the page,
   release facts, and artist + album descriptions, with a big play button.
4. **Now Playing** — the 3D record spinning on the deck over a full-bleed blurred
   album backdrop, with transport and scrubber.

## Features

- **Real 3D vinyl (Three.js).** Each record is an actual 3D disc with depth,
  grooves that catch the light, and the cover art mapped onto the center label.
- **Procedural vinyl art.** Real pressing-variant imagery isn't available from any
  API, so each album gets a deterministic, distinctive finish — solid,
  translucent, splatter, color-split, or marble — in a vibrant hue. Consistent
  per album, unique between albums. (Artistic rendering, not the actual pressing.)
- **Add from YouTube.** Search official studio audio (filters out music videos,
  live takes, covers, lyric videos) or paste any YouTube / YouTube Music link.
- **Metadata & descriptions.** Release date, album, genre from the iTunes
  catalogue; artist/album prose and the artist photo from Wikipedia.
- **Background playback.** A direct audio-stream engine keeps playing when the
  screen locks or you switch apps, with a YouTube iframe fallback. Lock-screen
  and media-key controls via the Media Session API.
- **Correct by construction.** The library only holds tracks whose video ID came
  from a live search or a pasted link, so the title you see always matches the
  audio you hear.
- Seeded on first run by live search; your crate, likes, and position persist.

## Attribution

Artist/album descriptions and the artist image are fetched from **Wikipedia**,
shown with a visible credit linking to the source articles, available under
[CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). Album artwork and
release facts come from the Apple iTunes Search API.

## Run it

A single self-contained file. Open `index.html` in any modern browser, or host
it anywhere static. It loads Three.js and Tailwind-free CSS at runtime via CDN,
so it needs an internet connection but no build step.

### GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.
Live at `https://kqwellnewtothis.github.io/LUUP/`.

## Notes

- 3D vinyl uses [Three.js](https://threejs.org) r0.169 via an ES-module import map.
- Playback/search rely on public third-party endpoints (Piped, Invidious) and may
  vary with their availability.
