# LUUP

A tactile, true-to-scale digital vinyl collection — real 3D records rendered in WebGL / Three.js with authentic real-world pressings, studio reflections, and zero build step.

Not a music app with a vinyl skin. LUUP is your physical record shelf in the palm of your hand: flip through spines, organize custom crates, dig global scenes, pull a record out for 360° macro inspection, and drop the needle on a 33⅓ RPM turntable.

Inspired by physical crate-digging, the BeoSound 9000's precise linear motion, and [Plastic](https://myplastic.app)'s rendering of records as physical objects.

## The three-screen flow

1. **Shelf** — true-to-scale 12" LP cardboard jackets (`315×315×5.8mm` ratio) wrapped in view-dependent Fresnel archival poly sleeves, viewed side-on with printed spines and floor reflections. Switch between **All Records**, **Favorites**, and custom **Collections**, or enter **Global Crate Digging** to explore international scenes and custom freeform queries.
2. **Detail & Full-Screen 360° Inspection** — pulling a record rotates it front-facing over a face-framed artist portrait backdrop and slides out its authentic real-world pressing (`300×1.9mm` PVC, 100mm debossed stamper center labels). Inspect **Front**, **Back**, **Inside · 360°** (multi-insert stack & hinged 2-panel gatefolds), **Vinyl · 360°**, **Side-by-Side 3D Compare**, **Anatomy hotspots**, **4 Studio Lighting Presets**, **Pressing Versions**, and **Customize from Photo** up to `2.25×` macro zoom (`1024×1024` inspection textures).
3. **Now Playing** — the 3D record spinning at 33⅓ RPM on an audiophile platter with mechanical Z-axis tonearm cueing, interactive **Drop the Needle** 3D groove scrubbing, synthesized tactile Web Audio foley, optional warm vinyl crackle, and `1080×1350` **Now Spinning** PNG poster export.

## Architecture (Zero Build Step, Native ES Modules)

```text
index.html              # Semantic SPA entry, Three.js importmap, relative ./ paths
css/
  base.css              # Design tokens, Neue Haas Grotesk, Spotlight Search, Collections Drawer
  views.css             # Shelf, Detail, Full-Screen HUD, Anatomy, Global Dig, Player
  responsive.css        # 4-edge safe areas, dual-pane foldable layout (iPhone Duo / Z Fold)
js/
  utils.js              # SVG icons, math/color helpers, CORS image loader + negative cache
  state.js              # Normalized library, multi-collections CRUD, global dig crates
  pressings.js          # Curated real-world pressings, smart MusicBrainz variant parser
  api.js                # Multi-region iTunes Search, resilient MusicBrainz/CAA, TheAudioDB/Deezer
  shaders.js            # Custom GLSL (anisotropic grooves, live liquid-filled, glitter, Fresnel poly)
  textures.js           # Procedural paper grain, stamper relief, 512/1024px jacket/label/insert builders
  foley.js              # Synthesized Web Audio tactile foley & optional warm crackle
  gl.js                 # Unified Three.js stage + ice-cool on-demand 60fps render scheduler
  audio.js              # Dual-engine audio/YouTube controller + 1000×1000 MediaSession artwork
  app.js                # View router, gestures, Spotlight Search, Collections, Global Dig
```

## Key Features

- **Ice-Cool Thermal Engine:** Strict on-demand 60fps render scheduling (`GL.rafId = null` when idle for 0% background GPU/CPU), 30fps cap for gentle liquid-filled vinyl shimmer, drag-deferred `1024×1024` texture uploads, `powerPreference: 'default'`, and on-demand playback polling.
- **Spotlight Multi-Region Search (`/` or `Cmd/Ctrl+K`):** Debounced `AbortController` search-as-you-type across `Albums` and `Tracks` with regional Apple storefronts (`US`, `TW`, `HK`, `JP`, `KR`, `GB`, `DE`, `FR`, `RU`), plus YouTube link import.
- **Multiple Collections:** Normalized custom crates persisted in `localStorage` (`luup_collections_v9`) — a record can belong to multiple collections without duplicating data.
- **Worldwide Crate Digging:** Curated international scenes (`Global Classics`, `Mandopop / C-Pop`, `Japanese City Pop`, `Euro / French Touch`, `Eastern Euro / Post-Punk`, `K-Indie / R&B`, `Latin / Bossa`, `Modern Colored`, `Surprise Me`) plus freeform custom scene digging with lazy 3-neighbor hydration.
- **Resilient Archival Pressings:** Multi-script fuzzy MusicBrainz lookup (CJK/Cyrillic-friendly), zero cache poisoning on transient `429`/`503`/timeout errors, queue preemption for newly added records, and one-tap **Refresh Archive**.
- **Foldable & Mobile Ready:** Full 4-edge `env(safe-area-inset-*)` support and crease-safe dual-pane layouts via both CSS Viewport Segments (`horizontal-viewport-segments: 2`) and Safari landscape fallbacks.

## Attribution

- Vinyl release pressings, catalog numbers, and physical scans via **MusicBrainz** & **Cover Art Archive**.
- Album artwork, tracklists, and multi-region catalog metadata via the **Apple iTunes Search API**.
- Artist portraits and biographies via **TheAudioDB**, **Deezer**, and **Wikipedia** ([CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/)).

## Run it

Serve the repository folder with any static server (e.g. `python3 -m http.server`) or deploy straight to GitHub Pages — zero bundler or build step required.

### GitHub Pages

Settings → Pages → Build and deployment → Deploy from a branch → `main` / root.  
Live at `https://kqwellnewtothis.github.io/LUUP/`.
