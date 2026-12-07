# LUUP

A digital vinyl collection — a pure vinyl YouTube player with **real 3D records**.

Not a music app with a vinyl skin. LUUP is your record shelf in the palm of your
hand: flip through a crate, pull a record out, read about it, and watch it spin.
Audio streams from YouTube. The vinyl is rendered in real 3D (WebGL / Three.js).

Inspired by physical crate-digging, the BeoSound 9000's precise linear motion,
and [Plastic](https://myplastic.app)'s clean rendering of records as objects.

## The three-screen flow

1. **Shelf** — a 3D Cover Flow arc of physical cardboard album jackets with
   printed spines and glossy floor reflections. A hyperreal 3D vinyl peeks out
   behind the centered cover right on the shelf. Drag or scroll to browse; tap
   the focused cover to pull it off the shelf.
2. **Detail** — a Spotify-inspired editorial page with a full-bleed faded
   artist portrait backdrop and the prominent "pulling one out" 3D cover +
   vinyl preview at the top (drag to tilt and inspect the grooves, or switch
   between 8 vinyl pressing editions), plus release facts and Wikipedia liner
   notes.
3. **Now Playing** — the 3D record spinning at 33⅓ RPM on a minimalist
   audiophile platter with a precision tonearm tracking the grooves, over a
   blurred album-art backdrop with scrubber and transport controls.

## Features

- **Hyperreal 3D vinyl (Three.js + custom GLSL).** Anisotropic concentric-groove
  specular reflections (the signature twin bowtie sheen), distinct song track
  bands and dead-wax, debossed paper center label with cover art, and soft
  sleeve cast shadows.
- **8 collectible & modern vinyl pressings.** Each album automatically extracts
  its palette from the cover artwork and can be inspected or swapped across
  Classic 180g Black, Galaxy Marble, Radial Splatter, Color-in-Color,
  A/B Half-Split, Tri-Color Pinwheel, Translucent Crystal, and Picture Disc Art.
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
