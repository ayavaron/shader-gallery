# Shader Gallery: non-realistic

A three.js page for making, comparing and collecting shaders (302 so far): non-realistic looks, heightened real-world materials, natural phenomena, impossible optics, cinematic film looks, analog animation, the materials of Shenandoah National Park, the glitches of early AI image generators, impossible couture fabrics, cinematic statue materials, fluffy grass, leaves, soil and bushes, and the low-poly tropical outpost of a first-person island raid game. Each shader
mixes several 3D shading ideas, and each lives in its own file so you can lift it into any
later three.js project.

**Live gallery: https://ayavaron.github.io/shader-gallery/**

## Run it

Serve the folder; ES modules don't load from `file://`.

```
python -m http.server 8821
```

Then open http://localhost:8821. three.js r187 is vendored in `vendor/`, so it runs offline.
Any static host works too (the live gallery is plain GitHub Pages).

## Controls

| Action | How |
|---|---|
| Orbit / pan / zoom | left-drag / right-drag / wheel |
| Select an object or the light | click it (Esc deselects) |
| Move / Rotate / Scale | W / E / R, or the toolbar |
| Select the light | L, then drag its arrows |
| Orbit the light automatically | O |
| Floor on/off | F |
| Previous / next shader (wraps around) | [ / ], or the list |
| Shader for one object or the floor | its picker in **Objects**; or select it and Shift-click a shader in the list, or Shift + [ / ] |
| Select the floor | click it, or its name in **Objects** |
| Delete selected | Del |
| Add stock objects | "+ Add object" (12 shapes, incl. teapot) |
| Find a shader | type in the filter box (name, family or concept); Enter picks the first match |

Shaders are grouped by family in the list, and the numbers follow the list order.

## Shaders per object

The shader picked in the list is the **gallery shader**: everything without its own shader uses it.
The **Objects** panel lists the floor and every object, each with a shader picker. "Gallery shader"
follows the list, and anything else pins that object to its own shader, which stays put as you step
through the list. A dot in the list marks shaders that are pinned somewhere.

Selecting an object or the floor points the Parameters panel at the shader it uses. Parameters
belong to the shader, not the object, so two objects pinned to the same shader share its settings.
The floor uses each shader's floor variant (its `floor` overrides). LFOs keep running on every shader
in use, not just the one being edited. Only one cube map exists: when several cube-map shaders are on
screen, the gallery shader's environment wins, otherwise the first one in use. The benchmark puts every
object on each shader in turn and restores your choices afterwards.

Per-object choices are saved with the scene (below).

## LFOs

**+ Add LFO** creates an oscillator with a shape (sine, triangle, saw up/down, square,
sample & hold, smooth random), speed (0.01–10 Hz, log slider), depth and phase. Its scope
shows two cycles, with the current value as the dot in the middle and the parameter's setting
as the bright horizontal line.

**Relative to setting** decides where the wave sits around the slider value:

- **center**: swings both ways around the setting (full depth = ±half the range)
- **positive**: only pushes up, so the setting is the floor (full depth = up to the whole range)
- **negative**: only pulls down, so the setting is the ceiling

Click **∿** next to any parameter (or Light X/Y/Z in Scene) to assign LFOs to it. Each assigned
LFO gets a **strength** slider there (0–100%) for that parameter alone, and the LFO card lists its
targets with any strength below 100%. Several LFOs on one parameter add up. A modulated parameter's label
turns orange, with a white tick on its slider (numbers) or a live swatch (colours) showing the
current value.

What one LFO adds = wave × depth × strength, scaled to the parameter's range, then clamped:

- Numbers: the range is the slider's min to max. Whole-number params (Bands) are rounded.
- Colours: the LFO turns the hue, and the range is the whole hue wheel (center at full = ±180°).
  Greys and whites don't change.
- Light X/Y/Z: the range is 6 units, measured from where you dragged the light.

Assignments are kept per shader, so switching shaders and back keeps them. LFOs are shared by
all shaders. **Restart in sync** zeroes every LFO so their phase settings line up.

## Saved between visits

The page saves to the browser's localStorage (key `shader-gallery:v1`, format version 2; version-1 saves still load, as center mode at 100% strength) every second and on close:
LFOs, their assignments, every shader's parameter tweaks, the gallery shader, the cube-map source,
and the **scene**: every object (kind, name, position, rotation, scale, own shader), the floor
(shown or hidden, own shader), the light (position, colour, orbiting and its speed) and the camera. An uploaded cube-map image is kept under its own key (`shader-gallery:env-image`).
Saves belong to one browser at one address (`localhost:8821` and `127.0.0.1:8821` are separate).
Two tabs on the same save overwrite each other, the last change winning. Give a tab its own **save
slot** by adding `?save=<name>` to the address, e.g. `http://localhost:8821/?save=study`.
Use the Save section to move saves between browsers:

- **Export .txt** downloads the current state as `shader-gallery-save-<date>-<time>.txt` (readable JSON,
  including the cube-map image as a JPEG data URL when there is one).
- **Import .txt** replaces the current state with a file's contents. Files that aren't gallery saves
  are refused, and the current state is left as it was.
- **Clear everything** (asks first) deletes all LFOs, assignments, parameter changes and the cube-map image,
  and resets the scene to the four starting objects, default light and camera.
- Importing a save from before scenes were saved keeps the current scene.
- **Reset** under Parameters only resets the current shader's parameters.

## Cube maps

Shaders in the **Animated cube maps** family (and any shader with an `env` field) draw from an
environment picked in the **Cube map** panel:

- **Shader's own**: the environment the shader generates (`proceduralEnv`).
- **Image**: upload any picture. It's read as a 360° panorama (2:1 wraps seamlessly), converted
  to a cube map, and the shader animates how it's mapped (rotation, swirl, scroll, kaleidoscope…).
- **Feedback**: every frame the shader rebuilds the cube map from the previous frame's
  (`envFeedback`), starting from your image or, if none, from its own environment.
  **Restart feedback** re-seeds it. Costs about 0.15 ms extra.

The machinery is `shaders/envmap.js` (`EnvMapRig`), usable outside the gallery:

```js
import { EnvMapRig } from './shaders/envmap.js';
const rig = new EnvMapRig(renderer, shared);
rig.setShader(def, material);         // after creating the material
rig.setImage(new THREE.TextureLoader().load('pano.jpg'));
rig.setMode('feedback');              // 'procedural' | 'image' | 'feedback'
// every frame, before rendering: rig.update(dt)
```

## Parameters

The Parameters panel is generated from each shader's `params`. **Copy params JSON** copies
your tweaks (centre values, not the modulated ones) as an `overrides` object you can paste straight into `createMaterial`.

**Run benchmark** renders every shader for 120 frames at 1920×1080 (4× MSAA) as fast as the GPU
can, after a warm-up, and reports ms per frame. Use this rather than the fps readout, which is
capped by vsync.

## Using a shader in another project

Copy `shaders/common.js`, `shaders/material.js` and the shader file(s) you want (plus
`shaders/envmap.js` for cube-map shaders). They need
`three` and `three/addons/` in your import map or bundler.

```js
import { createSharedUniforms, createMaterial, createOutlineMaterial, prepareOutlineGeometry }
  from './shaders/material.js';
import watercolor from './shaders/watercolor.js';

const shared = createSharedUniforms();          // one per scene
const mat = createMaterial(watercolor, { shared, overrides: { uWash: '#c0392b' } });
const mesh = new THREE.Mesh(geometry, mat);

// optional ink outline (inverted hull), driven by the shader's uOutlineColor / uOutlineWidth
const hull = new THREE.Mesh(prepareOutlineGeometry(geometry), createOutlineMaterial(mat));
mesh.add(hull);

// every frame
shared.uLightPos.value.copy(myLight.position);  // world space
shared.uTime.value = clock.getElapsedTime();

// on resize
renderer.getDrawingBufferSize(shared.uResolution.value);
shared.uDpr.value = renderer.getPixelRatio();
```

Colours are authored as sRGB hex and output through three's `colorspace_fragment`, so they
match what you pick when `renderer.outputColorSpace` is sRGB (the default). There's no tone mapping.

A few depth-illusion and optics shaders declare `uniform mat4 modelMatrix;` in the fragment
shader. three.js fills it in; other hosts must supply it.

Not using three.js? The GLSL is plain: `NPR_VERTEX` plus `NPR_HEAD + NOISE + <shader>`
from `common.js`. Supply the uniforms listed in `NPR_HEAD` plus `cameraPosition`, and remove
the `#include <colorspace_fragment>` line (or replace it with your own sRGB encode).

## Shader file format

```js
export default {
  id: 'kebab-id',               // file name too
  name: 'Display Name',
  family: 'Painterly',          // list group; see FAMILY_ORDER in dev/build_index.py
  tagline: 'One line on the look',
  concepts: ['ideas', 'it', 'mixes'],
  perf: 'Cost note',
  background: '#rrggbb',        // gallery backdrop that suits it
  floor: { uParam: value },     // optional overrides for the gallery floor only
  params: {
    uSomething: { type: 'float', value: 1, min: 0, max: 2, step: 0.01, label: 'Something' },
    uTint:      { type: 'color', value: '#ff8800', label: 'Tint' },
    uOutlineColor: { type: 'color', ... },   // these two turn on the hull outline
    uOutlineWidth: { type: 'float', ... },   // in CSS px; 0 hides it
  },
  fragmentShader: NPR_HEAD + NOISE + `...`,
  vertexShader: optional,       // defaults to NPR_VERTEX
  materialOptions: optional,    // extra ShaderMaterial options (transparent, side, ...)
  env: optional,                // cube-map shaders: { code, feedback } (below)
};
```

Cube-map shaders put their environment in `env.code`, which defines `vec3 proceduralEnv(vec3 dir)`
(no varyings or screen uniforms; it also runs in the feedback pass). An optional `env.feedback`
defines `vec3 envFeedback(vec3 dir)` using `prevEnv(dir)`, `sourceEnv(dir)` and `uDelta`. The
fragment shader is `NPR_HEAD + NOISE + ENV_HEAD + env.code + ENV_LOOKUP + <surface code>`,
sampling with `envLookup(dir)` / `envLookupLod(dir, lod)`.

### Adding shaders

1. Write `shaders/<id>.js`. `dev/SHADER_BRIEF.md` is the full brief given to the agents who wrote most of these.
2. Check it: open `http://localhost:8821/dev/check.html?ids=<id>[,<id>…]`. It reports definition
   problems, GLSL errors with source lines and the cost at 1080p, and renders front-lit and back-lit
   thumbnails (plus image and feedback thumbnails for cube-map shaders). With no `ids` it checks every
   registered shader. Add `&t=3.2` to render the thumbnails at another time, for animated shaders.
3. Register: `python dev/build_index.py` rewrites `shaders/index.js` grouped by family, leaving out any
   file with a JavaScript syntax error (`--dry` shows the result without writing).
4. Put the cost in `dev/timings.json` and run `python dev/build_catalogue.py` to refresh the catalogue below.

Varyings available: `vWorldPos`, `vWorldNormal`, `vObjPos`, `vObjNormal`, `vUv`.
Helpers: `nprSetup()` (N, V, L, H and their dots), `screenPx()`, `srgbToLinear()`, `luma()`,
`hash13`, `hash33`, `vnoise`, `fbm`, and `voronoiBorder` (in `VORONOI`).

Object-space patterns (`vObjPos`) stick to the surface as objects move. Screen-space ones
(`screenPx()`) stay fixed on screen like print screens. Choose per effect.

## Catalogue

302 shaders. Cost is GPU ms per frame at 1920×1080 with 4× MSAA in the gallery scene, from one
check-page run on an RTX 4060 Ti (2026-12-08) with other GPU work going on, so read them as relative;
quieter runs measured about a third lower. Cube-map shaders also list their cost with the feedback source on.
Raw numbers: `dev/timings.json`. Each file's `concepts` field lists the ideas it mixes.

### Print & graphic

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 1 | Pop Halftone | Cel bands, Ben-Day print dots and a comic rim light | 0.50 | `pop-halftone.js` |
| 2 | Copperplate | Engraved lines that swell with shadow, cross-hatched in the deep | 0.81 | `copperplate.js` |
| 3 | Blueprint | Cyan drafting paper with a fine grid and white line art: contours, hatching and construction lines | 0.36 | `blueprint.js` |
| 4 | CMYK Rosette | Four-colour process printing: angled C, M, Y, K screens blooming into rosettes | 0.52 | `cmyk-rosette.js` |
| 5 | Glyph Mosaic | Text-mode art: every screen cell holds a distance-field glyph chosen by brightness, tinted per cell | 0.34 | `glyph-mosaic.js` |
| 6 | Linocut | A flat colour block and a black shadow block, carved with tapering gouges along the form | 0.69 | `linocut.js` |
| 7 | Op-Art Lines | Shading from nothing but bold screen-space lines: they swell in shadow and bend around the form | 0.35 | `op-art-lines.js` |
| 8 | Ordered Dither | One-bit Bayer dithering in two tones, crisp lighting bands, a fresnel edge line | 0.30 | `ordered-dither.js` |
| 9 | Risograph | Fluorescent pink, blue and yellow spot inks, grainy and slightly out of register | 0.76 | `risograph.js` |
| 10 | Screenprint Pop | Warhol-style flat colour blocks, region by region, with an off-register black layer | 0.49 | `screenprint-pop.js` |

### Painterly

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 11 | Watercolour Wash | Two glazes with pooled wet edges, granulation and white paper at the rim | 0.92 | `watercolor.js` |
| 12 | Charcoal Smudge | Finger-smudged charcoal on newsprint with hard contour accents and eraser-lifted lights | 0.70 | `charcoal-smudge.js` |
| 13 | Crayon Resist | Waxy crayon scribbles shrugging off a dark watercolour wash that pools around them | 0.70 | `crayon-resist.js` |
| 14 | Gouache Poster | Matte opaque tone steps with brushy edges and dry-brush scumble at the silhouette | 0.56 | `gouache-flat.js` |
| 15 | Oil Impasto | Thick knife-laid oil paint whose bristle ridges catch the light, canvas showing where it runs thin | 0.54 | `oil-impasto.js` |
| 16 | Soft Pastel | Chalk catching on the tooth of tinted paper, with complementary colour scumbled into the shadows | 0.47 | `pastel-chalk.js` |
| 17 | Pointillist | Seurat dots of pure colour that mix in the eye, warm in the light and complementary in the shade | 0.54 | `pointillist.js` |
| 18 | Sumi-e Ink Wash | Bleeding grey ink washes, a dry-brush contour that runs out, and mostly empty rice paper | 0.73 | `sumi-e.js` |
| 19 | Ukiyo-e Woodblock | Flat block colours under a keyblock line, with bokashi fade, wood grain and a slipped register | 0.38 | `ukiyo-e.js` |
| 20 | Ebru Marbling | Turkish paper marbling: floated colours raked into feathered bands with hairline veins, wrapped round the form | 0.50 | `ebru-marbling.js` |
| 21 | Egg Tempera Icon | Panel-icon modelling: green underpaint, fine coloured hatching up to the light, and gold lines on the highest ridges | 0.39 | `egg-tempera.js` |
| 22 | Encaustic Wax | Fused beeswax layers: pigment clouds floating at depth, a soft waxy sheen, and light glowing through from behind | 0.84 | `encaustic-wax.js` |
| 23 | Fresco Plaster | Chalky earth pigments sunk into trowelled lime plaster, cracked, flaking and seamed by the day's work | 0.67 | `fresco-plaster.js` |
| 24 | Klimt Gold Leaf | Crinkled gold leaf laid in squares and inlaid with flat ornament: ringed eyes, spirals and stacked tiles | 0.39 | `klimt-gold.js` |
| 25 | Cubist Facets | Analytic cubism: big angular planes overlapping, each lit from its own viewpoint, bleeding into the next in ochre, grey and olive | 0.64 | `cubist-facets.js` |
| 26 | Fauve Colour | A few big flat planes of arbitrary colour: green shadow, vermilion light, violet turn-away, held by a dark contour | 0.55 | `fauve-colour.js` |
| 27 | Impressionist Light | Sunlit broken colour: warm saturated comma strokes in the light, violet-blue strokes with sky in them in the shade | 0.50 | `impressionist-light.js` |

### Light & optics

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 28 | Opal Cel | Thin-film iridescence posterised into flowing cel bands | 0.45 | `opal-cel.js` |
| 29 | Aurora Veil | Dark night-glass wrapped in green-to-violet aurora curtains drifting through world space | 0.95 | `aurora-veil.js` |
| 30 | Bioluminescent | Translucent deep-sea body with glowing Voronoi veins that pulse in travelling waves | 1.11 | `bioluminescent.js` |
| 31 | Blacklight | Under a UV tube: violet-black forms, splashed fluorescent paint that emits its own flat glow, and blue-white lint | 0.67 | `blacklight-fluor.js` |
| 32 | Bokeh Night | Highlights break into out-of-focus lens discs in city-light colours, bigger the further a surface sits from the focal plane | 0.42 | `bokeh-night.js` |
| 33 | Caustic Pool | Underwater: sunlit caustic networks drifting down through aqua depth and god-ray shafts | 0.45 | `caustic-pool.js` |
| 34 | Dichroic Glass | Faceted coated glass that flips between two hues with angle, and glows the complement when backlit | 0.47 | `dichroic-glass.js` |
| 35 | Holo Foil | Embossed holographic foil: a diffraction rainbow that slides with light and view, and sparkling glints | 0.33 | `holo-foil.js` |
| 36 | Neon Tube | Pink and cyan neon tubing traced along object-space contours on a dark glossy body | 0.44 | `neon-tube.js` |
| 37 | Prism Dispersion | Glass that bends a striped studio backdrop and splits it into R/G/B at the rim | 0.45 | `prism-dispersion.js` |
| 38 | Purkinje Moonlight | Night vision: reds die to black and blue-greens glow as the light fades, with soft edges, rod grain and a silver rim | 0.48 | `purkinje-moon.js` |
| 39 | Rainbow Mist | Forms made of lit mist: a double rainbow hangs in the scene opposite the light, ice halos ring it when you look toward it | 0.40 | `rainbow-mist.js` |
| 40 | Sky Scatter | Every object wears its own atmosphere: blue noon facing the light, a sunset terminator, a pink twilight belt and stars on the night side | 0.55 | `sky-scatter.js` |
| 41 | Star Sapphire | Cabochon gem with a six-ray star that glides under the light, hexagonal growth zoning and a lit far side | 0.47 | `star-sapphire.js` |
| 42 | Tenebrism | Caravaggio cellar light: one shaft of light, forms sinking into black, cracked varnish over warm earth paint | 1.33 | `tenebrism.js` |
| 43 | Velvet Sheen | Crushed velvet: grazing-angle sheen, deep saturated shadows, patchy pile direction and fibre glitter | 0.50 | `velvet-sheen.js` |
| 44 | Brushed Anodized | Lathe-turned aluminium in a two-colour dip anodise: the highlight stretches into a bright band across the brushing | 0.40 | `brushed-anodized.js` |
| 45 | Gem Fire | Brilliant-cut facets that each wink on and off: white flashes, spectral fire at the edge of a flash, and black between | 0.85 | `gem-fire.js` |
| 46 | Labradorite | Dull grey stone until the angle is right, then whole twin bands flash electric blue, green and gold from inside | 0.79 | `labradorite.js` |
| 47 | Phosphor Afterglow | Glow-in-the-dark paint: a torch beam spirals round each form and leaves a trail that cools from white-green to teal to deep blue | 0.35 | `phosphor-afterglow.js` |
| 48 | Photoelastic | Clear plastic between crossed polarisers: stress fringes crowd around the load points and a dark cross sweeps as the polariser turns | 0.55 | `photoelastic.js` |
| 49 | Crepuscular Dust | Golden shafts fan out from the light through a dusky blue room, with slow dust motes sparking wherever a beam passes | 0.47 | `crepuscular-dust.js` |
| 50 | Moire Silk | Watered silk: two ribbed layers pressed slightly out of step beat into long wavy wood-grain watermark lines over a ribbed, shimmering sheen | 0.47 | `moire-silk.js` |
| 51 | Schlieren Plume | Colour schlieren photograph: hot air rising in columns shows up as vivid hue-coded streaks of bent light across calm single-tint forms | 0.51 | `schlieren-plume.js` |
| 52 | Bead Sheeting | Road-sign sheeting: matte by day, blazing with bead sparkle in the headlamp beam | 0.33 | `bead-sheeting.js` |
| 53 | Heiligenschein Dew | Dewy turf with a glowing halo around the shadow of your own head | 0.49 | `heiligenschein-dew.js` |
| 54 | Hi-Vis Chevrons | Hi-vis safety tape: fluorescent body with bold silver chevron bands | 0.35 | `hivis-chevrons.js` |
| 55 | Prism Reflector | Ruby bike-reflector plastic: hexagonal cube-corner pods that light up from within when the light sits at your eye | 0.32 | `prism-reflector.js` |
| 56 | Prismatic Sheeting | Diamond-grade cube-corner sheeting: sealed cells that blaze and shimmer in the headlamp beam | 0.36 | `prismatic-sheeting.js` |

### Materials & craft

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 57 | Stained Glass | Jewel-tone Voronoi panes in lead came, glowing when backlit | 0.84 | `stained-glass.js` |
| 58 | Blue Willow | Glossy white porcelain hand-painted in cobalt: rosettes, scrolls and pearl waves, with glaze pooling and fine crackle | 1.10 | `blue-willow.js` |
| 59 | Cloisonné | Glassy enamel poured between raised gold wire, flowing in warped gyroid cells with deep, jewel-dark centres | 1.17 | `cloisonne.js` |
| 60 | Kintsugi | Dark satin ceramic mended with gold: wandering, tapering cracks and hairline branches, glinting as the light moves | 1.03 | `kintsugi.js` |
| 61 | Knitwear | Chunky stockinette wool in two-colour stripes: plied V-stitches, deep gaps between rows and a fuzzy lit halo | 0.48 | `knitwear.js` |
| 62 | Marquetry | Harlequin veneers of six woods, each with its own growth rings, grain and pores, under warm glossy varnish | 0.66 | `marquetry.js` |
| 63 | Roman Mosaic | Hand-set stone tesserae in dark grout, each tile tilted a little so it flashes differently, in a limited stone palette | 0.90 | `mosaic-tiles.js` |
| 64 | Paper Layers | The form cut into stacked sheets of tinted paper: lit flat ledges, pale cut edges and soft shadows under every step | 0.57 | `paper-layers.js` |
| 65 | Terrazzo | Angular stone chips in three sizes scattered through warm cement, honed flat and polished to a soft mirror sheen | 1.03 | `terrazzo.js` |

### Signals & abstraction

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 66 | CRT Phosphor | Phosphor triads, scanlines and a dithered retro palette with bloom on the brights | 0.33 | `crt-phosphor.js` |
| 67 | Glitch Bands | Datamosh: horizontal bands slide the shading sideways, channels split, blocks crush in bursts | 0.39 | `glitch-bands.js` |
| 68 | LED Matrix | A dot-matrix billboard: round LEDs on a screen grid, stepped brightness, unlit diodes still glowing faintly | 0.37 | `led-matrix.js` |
| 69 | Synthwave Grid | Neon world-space grid over dark violet surfaces, a sunset by height and horizon haze | 0.31 | `synthwave-grid.js` |
| 70 | Technical Illustration | Gooch warm and cool shading with crisp silhouette, crease lines and a clean highlight | 0.32 | `tech-illustration.js` |
| 71 | Thermal Camera | Iron-palette false colour from lighting plus drifting body heat, with sensor grain | 0.47 | `thermal-cam.js` |
| 72 | Topo Map | Contour lines of world height on a tinted, hill-shaded survey sheet | 0.76 | `topo-map.js` |
| 73 | X-Ray Ghost | Fresnel glow and hidden inner structure on a dark film negative | 0.78 | `xray-ghost.js` |

### Depth illusions

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 74 | Bottomless Wells | Round shafts bored straight down into the solid, with masonry courses, a real shadow line and light rising from far below | 0.35 | `bottomless-wells.js` |
| 75 | Crater Flip | Studs that turn into dimples as a wave passes: every depth cue (shading, cast shadow, parallax) flips together | 0.34 | `crater-flip.js` |
| 76 | Frozen Depths | Lake ice: columns of white gas bubbles frozen at six depths, and crack sheets hanging down into the blue | 1.15 | `frozen-depths.js` |
| 77 | Hollow Rind | The solid becomes a peeled ribbon winding around nothing; through the gaps you see its own far side | 0.39 | `hollow-rind.js` |
| 78 | Impossible Weave | Three families of straps, each passing over the next in a circle that cannot exist: A over B over C over A | 0.30 | `impossible-weave.js` |
| 79 | Lattice Beyond | Every object is a window onto one endless scaffold that stays put in the world, warm near, blue far, lit by the scene light | 0.37 | `lattice-beyond.js` |
| 80 | Pocket Galaxy | Dark glass with a spiral galaxy turning in its core, ray-marched so it sits truly inside | 0.47 | `pocket-galaxy.js` |
| 81 | Anamorphic Rings | Paint scattered over every object snaps into flat floating rings from one viewpoint, and the rings cast a real shadow | 0.30 | `varini-anamorph.js` |
| 82 | Aerial Ridges | Aerial perspective inside a solid: six mountain ridges recede into haze behind the surface, with the scene light as their sun | 0.38 | `aerial-ridges.js` |
| 83 | Droste Tunnel | A twisting polygonal shaft bored through each object along your line of sight: its far end follows you wherever you stand | 0.31 | `droste-tunnel.js` |
| 84 | Ghost Shadows | Shadow-only depth: invisible glass beads, rings and rods hover over the surface, known only by the shadows they drop | 0.37 | `ghost-shadows.js` |
| 85 | Hollow Cast | The hollow-face illusion: every solid is shaded as the empty mould of itself, a cavity that seems to turn against you as you orbit | 0.32 | `hollow-cast.js` |
| 86 | Infinity Portholes | Round infinity mirrors set into dark metal: a ring of lamps repeats down each one, shrinking and sliding with your eye | 0.51 | `infinity-portholes.js` |
| 87 | Kinetic Shells | Kinetic depth: still, it is a scatter of dots; turning, three nested transparent globes appear inside the solid | 0.31 | `kinetic-shells.js` |
| 88 | Reverse Rooms | A reverspective doll house: lamp-lit rooms inside the solid whose perspective turns the wrong way as you move | 0.29 | `reverse-rooms.js` |
| 89 | Voxel Relief | Smooth forms that look built from stacked cubes: a per-pixel grid walk under the surface finds real cube faces, with true parallax | 0.32 | `voxel-relief.js` |

### Animated cube maps

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 90 | Dawn Ceramic | Pastel glazed ceramic lit only by a sky that turns from dawn to noon to dusk to starry night | 0.31 (0.47 with feedback) | `dawn-ceramic.js` |
| 91 | Disco Facets | Mirror tiles on every surface, each flat facet catching a kaleidoscoped dance hall | 0.36 (0.44 with feedback) | `disco-facets.js` |
| 92 | Nebula Glass | Thick glass lenses holding a swirling nebula, with the light as a four-spiked star inside | 0.31 (0.46 with feedback) | `nebula-glass.js` |
| 93 | Portal Vortex | Objects as windows into a whirlpool world whose eye leans towards the light | 0.39 (0.49 with feedback) | `portal-vortex.js` |
| 94 | Six-Face Room | Enamel toys reflecting a room of six patterned walls, each moving its own way, seams inked | 0.37 (0.47 with feedback) | `six-face-room.js` |
| 95 | Painted Sky Chrome | Chrome mirroring a slowly precessing gouache sky, with a stepped-halo sun at the light | 0.36 (0.46 with feedback) | `sky-chrome.js` |
| 96 | Thunderhead | Wet storm-glazed ceramic under churning clouds, lit in hard cel bands by each lightning strike | 0.38 (0.56 with feedback) | `thunderhead.js` |
| 97 | Urushi Landscape | Vermilion lacquer mirroring a slowly panning ink-wash mountain scroll, a vermilion sun and gold flecks | 0.44 (0.59 with feedback) | `urushi-landscape.js` |

### Heightened materials

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 98 | Board-Formed Concrete | Cast concrete printed with plank grain, ragged seam fins, gaping bug holes and chamfered form-tie cones | 1.13 | `board-concrete.js` |
| 99 | Brushed Aluminium | Brushed aluminium plate: a highlight smeared across the grain, fly-cut arcs from the mill, and deep dents that bend the reflections | 0.83 | `brushed-aluminium.js` |
| 100 | Cinder Block | Concrete masonry units in running bond: pitted porous faces, chunky speckle and deep raked joints | 1.15 | `cinder-block.js` |
| 101 | Cracked Asphalt | Weathered road: pale stone aggregate standing proud of the tar, oily sheen, and heaved alligator-crack plates with black voids | 1.66 | `cracked-asphalt.js` |
| 102 | Cracked Clay | A dried-out mud flat: thick clay plates with curled-up rims, split by fissures that go down into the dark | 1.18 | `cracked-clay.js` |
| 103 | Crown Glass | Old hand-blown window glass: wavy, streaked with ream lines, full of tiny seeds at every depth, faintly lilac | 0.77 | `crown-glass.js` |
| 104 | Drywall and Tape | Painted drywall: feathered mud humps over taped seams, dimpled and popped screws, and a stippled orange-peel skin | 1.02 | `drywall-tape.js` |
| 105 | Float Glass | Thick clean float glass: a crisp inverted world inside, green deepening where the path runs long at the edges, sharp window reflections | 0.32 | `float-glass.js` |
| 106 | Frosted Glass | Sandblasted glass with interlocking rings and medallions cut deep and polished clear, the world sharp only inside the cuts | 0.59 | `frosted-glass.js` |
| 107 | Garden Loam | Freshly turned potting soil: dark damp crumbs heaped into clods, white perlite, bark bits and pale root hairs | 1.04 | `garden-loam.js` |
| 108 | Glass Block | A wall of pressed glass blocks: rounded faces sunk between deep mortar joints, fluted backs bending the world into stripes | 0.54 | `glass-block.js` |
| 109 | Glazed Tile | Cushion-edged ceramic tiles in a deep glossy glaze: pooled dark in the dips, breaking pale over the edges, crazed under the surface, set in deep grout | 1.07 | `glazed-tile.js` |
| 110 | Hay Bale | Packed golden straw: glossy hollow stalks lying over each other, shaded straw in the gaps, cut ends on the bale face and baling twine biting in | 1.15 | `hay-bale.js` |
| 111 | Laminate Plank | Printed wood-grain laminate in a staggered layout: razor V-groove bevels, embossed-in-register grain and a satin wear layer | 0.97 | `laminate-plank.js` |
| 112 | OSB Board | Oriented strand board: wood flakes pressed at every angle in amber resin, with gaps deep enough to catch a fingernail | 0.88 | `osb-board.js` |
| 113 | Quartersawn Oak | Oiled oak boards sawn from one solid log: long straight grain, pale ray-fleck ribbons across it and pores you could lose a pin in | 1.33 | `quartersawn-oak.js` |
| 114 | Red Brick | Running-bond fired brick with canyon-deep mortar joints, chipped arrises and kiln-varied colour | 1.23 | `red-brick.js` |
| 115 | River Gravel | Water-rounded pebbles bedded in sand: slate, quartz, rust and basalt, with wet patches that go dark and glassy | 1.16 | `river-gravel.js` |
| 116 | Rusted Corrugated | Corrugated steel sheet with deep ribs, old teal paint flaking off in curled patches, and rust blooming and running beneath | 0.92 | `rusted-corrugated.js` |
| 117 | Troweled Stucco | Sand-float stucco laid in overlapping trowel swirls: stepped plates, ridged lips and a gritty grain | 1.31 | `stucco-trowel.js` |
| 118 | Terracotta Roof Tiles | Curved barrel tiles lapped in rows: round caps over deep pans, black shadowed lips, lichen and lime bloom | 0.98 | `terracotta-roof.js` |
| 119 | Veined Marble | Polished Carrara: soft grey veins branching at every scale, crisp at the top and clouding away in layers deep under a glassy polish | 0.84 | `veined-marble.js` |
| 120 | Walnut End Grain | A butcher block of walnut sticks stood on end: ring arcs, drilled-deep pores, drying checks and sunk glue lines | 1.13 | `walnut-endgrain.js` |
| 121 | Weathered Barnwood | Silver-grey boards after fifty winters: the soft wood has worn away and the hard rings stand up like corduroy | 1.18 | `weathered-barnwood.js` |

### Cloud surfaces

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 122 | Cumulus Billow | Fair-weather cumulus: a few big heaps carrying smaller billows, sunlit tops melting into grey-blue bases, frayed edges and a silver lining against the light | 0.92 | `cumulus-billow.js` |
| 123 | Iridescent Pileus | A lenticular cap cloud: smooth stacked sheets like a pile of plates, with pastel pink and green iridescence blooming near the light | 0.47 | `iridescent-pileus.js` |
| 124 | Mackerel Sky | Altocumulus like fish scales: small soft puffs in uneven rows with blue showing between, frayed at the edges and thin enough to glow | 1.10 | `mackerel-sky.js` |
| 125 | Mammatus Pouch | Mammatus at sunset: soft sagging pouches of every size running into each other, orange where the low sun rakes them, violet in the folds | 1.03 | `mammatus-pouch.js` |
| 126 | Cirrus Fallstreak | High cirrus, mares' tails: thin icy streaks with a dense head and a hooked tail falling away, silky white fibres on deep blue | 0.68 | `cirrus-fallstreak.js` |
| 127 | Kelvin-Helmholtz | Breaking-wave clouds: a row of crests curling over along each shear line, sunlit on the lip and shadowed inside the curl | 0.56 | `kelvin-helmholtz.js` |
| 128 | Noctilucent Veil | Night-shining clouds: broad feathered ripples of electric blue and silver, glowing softly with the twilight showing through between them, as if lit from below the horizon | 0.69 | `noctilucent-veil.js` |
| 129 | Sunset Underlit | A cloud deck after sunset: rolls of stratocumulus with fiery orange-pink bellies, grey-violet tops and bright sky burning through the gaps | 0.74 | `sunset-underlit.js` |

### Smoke

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 130 | Campfire Smoke | Woodsmoke rising off a fire: matte grey-brown billows lit warm from the embers below, cooling to blue-grey as they climb, over dark ground with low smoke drifting across it | 0.87 | `campfire-smoke.js` |
| 131 | Dry Ice Fog | Dry-ice fog: heavy white vapour pooling on the floor and pouring down off everything it touches, thick and low, with cold blue shadows | 0.74 | `dry-ice-fog.js` |
| 132 | Incense Wisps | Incense smoke: a few thin blue-grey ribbons on dark air, rising smooth near the bottom, curling and fading higher up, brightest where the light comes through them | 0.64 | `incense-wisps.js` |
| 133 | Smoke Flare | A coloured smoke grenade: dense matte billows rolling upward, thinning to nothing at their edges so the dark air shows between them | 0.83 | `smoke-flare.js` |

### Fire

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 134 | Burning Front | A sheet of paper burning: a glowing orange rim eats inward, the paper browns ahead of it, and behind it lie sunken black char and curling grey ash that flakes off the next sheet. It loops | 0.74 | `burning-front.js` |
| 135 | Ember Bed | Glowing charcoal: black crusted lumps under a grey ash skin, with cracks between them that breathe from deep red to yellow and shimmer with heat | 0.94 | `ember-bed.js` |
| 136 | Gas Burner | Rows of small blue gas flames standing on steel burner bars, several ranks deep: bright cyan inner cones, violet-blue mantles and faint orange tips that flicker | 0.35 | `gas-burner.js` |
| 137 | Licking Flames | Tongues of flame crawl up and over a charred form, three sheets deep: white-yellow cores, orange bodies, tips that tear loose and soot-red edges | 0.51 | `licking-flames.js` |

### Fireworks

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 138 | Crossette & Strobe | Comet stars that fly out and split into four-armed crosses in mid-air, between shells of white strobe stars that hang in the dark and blink on and off | 1.07 | `crossette-strobe.js` |
| 139 | Peony & Chrysanthemum | Dark glass holding a patch of night sky: one or two big shells at a time climb, burst into round peonies of coloured stars or streaking chrysanthemums, change colour as they burn, droop and fade | 0.72 | `peony-chrysanthemum.js` |
| 140 | Ring & Palm | Ring shells open as flat hoops of stars tilted every which way, a second ring inside each, between palm shells: a thick golden comet trunk and a few heavy fronds arcing over | 1.06 | `ring-palm.js` |
| 141 | Willow & Brocade | Slow golden shells whose stars arc over and hang in long glittering trails like willow branches, cooling to ember, with white-gold brocade crackle twinkling among them | 1.01 | `willow-brocade.js` |

### Pyrotechnics

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 142 | Catherine Wheel | A big pinwheel in each object, spinning on their jets and throwing spiral arms of sparks off their rims that cool from white to colour to ember | 0.41 | `catherine-wheel.js` |
| 143 | Fountain Gerb | A tall gerb in each object: dense silver sparks driven straight up from a white-hot throat, slowing, arcing over and raining back down under gravity | 0.92 | `fountain-gerb.js` |
| 144 | Sparkler | One big sparkler burning down its wire inside each object: white-gold sparks shoot straight out, then fork into branches and twigs and wink out, over a glowing ember wire and warm smoke | 0.90 | `sparkler.js` |
| 145 | Thermite Flare | A magnesium-white core too bright to look at in each object, wrapped in rolling red flare smoke, spitting slag that arcs away and dripping heavy molten beads that cool from yellow to orange to red | 0.93 | `thermite-flare.js` |

### Dye in water

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 146 | Dye Tendrils | Magenta, cyan and yellow food colouring sinking through clear water as tall translucent clouds, each twisting its own way at its own depth, streaked finely down their length and mixing to blue, green and red where they cross | 0.70 | `dye-tendrils.js` |
| 147 | Ink Bloom | A few big clouds of blue-black ink billowing slowly through clear water at four depths: dense dark cores, smoky edges, and fine tendrils curling off them | 0.70 | `ink-bloom.js` |
| 148 | Milk Burst | Food colouring on milk, touched with soap: each wandering soap point clears a white disc and drives the colour outward into rings of thin, feathery, veined streaks; the rest stays milk-white with a few floating ribbons | 1.05 | `milk-burst.js` |
| 149 | Stratified Dye | Still water holding dye in flat sheets at six depths: pale straw near the surface, rose in the middle, deep violet-blue at the bottom, sliding past each other and wobbling with the ripples | 0.45 | `stratified-dye.js` |

### Impossible optics

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 150 | Dark Lamp | The lamp shines darkness: glowing ivory forms are burnt indigo where it strikes them, the highlight is a black glint, and their shaded sides are the brightest | 0.27 | `dark-lamp.js` |
| 151 | Light Recall | The lamp is calling its light home: shells of light close in on it from all around, glowing before they arrive and striking surfaces from behind | 0.24 | `light-recall.js` |
| 152 | Phantom Colonnade | Mirrors that reflect a ring of stone columns, a lintel and a hanging gold orb that are not in the scene, and the floor wears their shadows | 0.43 | `phantom-colonnade.js` |
| 153 | Shade Caustics | Solid stone that somehow focuses light: gold caustic nets appear only on the side the lamp cannot reach, and crawl uphill away from it | 0.45 | `shade-caustics.js` |
| 154 | Slow Glass | Glass that light takes months to cross: the rim shows the valley as it is today, and each ring inward shows it a season earlier | 0.25 (0.36 with feedback) | `slow-glass.js` |
| 155 | Stepped Refraction | Smooth glass that may only bend light in whole steps: the bend restarts at every step, so each ring of the form replays the skyline behind it | 0.39 (0.46 with feedback) | `stepped-refraction.js` |
| 156 | Umbra Mirror | Only the shadows reflect: lit, it is matte white paper; past the terminator it is a perfect mirror of a striped big top, with a black sun opposite the lamp | 0.25 (0.32 with feedback) | `umbra-mirror.js` |
| 157 | Viewer Lens | A lens with no shape: each object bends a star chart around the line from your eye to its centre, with a perfect ring and a black core that ignore its surface | 0.38 | `viewer-lens.js` |

### Cinematic lighting

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 158 | Candlelit Interior | A room lit only by candles: four flickering flames, steep amber falloff, soft shadows that sink into brown-black | 0.43 | `candlelit-interior.js` |
| 159 | Golden Hour | Magic-hour exterior: a low amber sun raking across the set, blue sky in every shadow, long shadow bands on the ground, haze and flare toward the light | 0.46 | `golden-hour.js` |
| 160 | Moonlit Blue | Day-for-night exterior: a hard blue moon key, silver edges, crushed shadows, and one warm window spilling across the ground | 0.34 | `moonlit-blue.js` |
| 161 | Neon Rain Night | Wet night street: magenta and cyan neon from either side, long reflections in the puddles, sodium orange glowing far off | 0.45 | `neon-rain-night.js` |
| 162 | Noir Blinds | Black-and-white film noir: a hard key through venetian blinds lays bars across everything, with deep blacks and smoke in the beams | 0.45 | `noir-blinds.js` |
| 163 | Overcast Softbox | Scandinavian-drama daylight: one huge soft source overhead, gentle wrap, dark contact with the ground, colour held back | 0.34 | `overcast-softbox.js` |
| 164 | Rembrandt Key | Studio portrait lighting: one big soft key high to the side, a small pool of light on the shadow side, falling off into a near-black backdrop | 0.34 | `rembrandt-key.js` |
| 165 | Underwater Shafts | Shallow-water light: caustics rippling down from the surface, shafts of sun in the water, reds dying with distance into blue-green | 0.52 | `underwater-shafts.js` |

### Film & lens

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 166 | Anamorphic Flare | Metallic paint through a squeezed lens: long blue streaks through every highlight and across the light, tall oval bokeh out of focus, a teal and amber grade | 0.33 | `anamorphic-flare.js` |
| 167 | Bleach Bypass | Chipped olive-drab steel on film that kept its silver: drained colour, hard contrast, coarse grain and a cold metallic sheen | 0.55 | `bleach-bypass.js` |
| 168 | CineStill Halation | Night on tungsten film with no anti-halation layer: wet lacquer mirrors a street of practical lights, and every one of them wears a glowing red halo | 0.35 | `cinestill-halation.js` |
| 169 | Aerochrome Infrared | False-colour infrared film: mossy stone where every green turns red, pink or magenta by its shade, shadows fall to deep blue and the foliage glows | 0.56 | `infrared-aerochrome.js` |
| 170 | Kodachrome | A 1960s colour slide: enamel in cardinal red, teal, mustard and cream under a polarised sky, with dense blue-black shadows, creamy highlights, a soft slide-mount vignette and fine grain | 0.40 | `kodachrome.js` |
| 171 | Super 8 Home Movie | Sunny toys on a reel from the attic: faded warm colour, fat grain, a frame that weaves and flickers, orange light leaks, scratches and soft focus | 0.46 | `super8-home.js` |
| 172 | Three-Strip Technicolor | Soundstage lacquer shot on three black-and-white records and printed in cyan, magenta and yellow dye: lush primaries with a faint fringe where the records miss | 0.31 | `technicolor-3strip.js` |
| 173 | Tilt-Shift Miniature | A tilted lens turns the scene into a tabletop model village: roads, hedges, roofs and trees are pin-sharp in one strip across the frame and melt to soft colour above and below it | 0.37 | `tilt-shift.js` |

### Cel animation

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 174 | Airbrush & Shadow Cels | Feature-film effects passes: two hard shadow cels shot at part exposure so they darken twice where they cross, a painted highlight shape, and a spattered airbrush glow burnt in along the rims | 0.35 | `airbrush-shadow-cel.js` |
| 175 | Cel Flare | Flat ink-and-paint under a sheet of acetate that catches the rostrum lamps: a glare band, Newton rings where the cel is pressed flat, and dust and scratches lit up inside the sheen | 0.45 | `cel-flare.js` |
| 176 | Multiplane Glass | A rostrum scene on stacked glass: each form is three clean painted shapes (light, body, shade) on separate panes, every pane dropping a soft offset shadow on the one below, with painted haze behind | 0.41 | `multiplane-glass.js` |
| 177 | Painted-Back Cel | Gouache brushed onto the underside of a cel: flat fills with brush ridges and thin patches the background glows through, paint that stops short of the ink line, and glossy plastic on top | 0.61 | `painted-back-cel.js` |
| 178 | Xerox Line | The animator's pencil photocopied straight onto the cel: scratchy thick-and-thin toner lines with dropouts, a rough second contour and hatching that boil on twos, and flat paint that misses the line | 0.50 | `xerox-line.js` |

### Stop motion

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 179 | Boiling Fur | Puppet fur whose nap jumps wherever the animator touched it, so the coat crawls | 0.49 | `boiling-fur.js` |
| 180 | Cutout Paper | Layered cut and torn paper pieces that get nudged a little between frames | 1.40 | `cutout-paper.js` |
| 181 | Foam Latex Wear | Painted foam latex puppet skin, rubbed back to bare foam where it gets handled | 0.76 | `foam-latex-wear.js` |
| 182 | Replacement Seam | Replacement-face puppet: printed parts meet at split lines and swap for mismatched copies | 0.43 | `replacement-seam.js` |
| 183 | Thumbprint Clay | Plasticine re-sculpted every frame: thumbprints, tool smears and lint that hop on twos | 0.86 | `thumbprint-clay.js` |

### Shenandoah: rock

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 184 | Antietam Quartzite | Hard beach sand turned to stone: sugary off-white quartzite breaking into square blocks along its beds and joints, rust weeping from the cracks, and clusters of Skolithos worm burrows as small dark pits | 1.21 | `antietam-quartzite.js` |
| 185 | Blackrock Talus | The boulder field on Blackrock Summit: a jumble of big angular quartzite blocks, tipped and stacked at every height, crusted with grey-green and black lichen, with black voids between | 1.53 | `blackrock-talus.js` |
| 186 | Catoctin Greenstone | Old lava from the Blue Ridge crest: dull, mottled grey-green metabasalt whose soft weathered skin peels off in thin flakes, with a few small pale gas-bubble fillings and rusty hairline fractures | 1.26 | `catoctin-greenstone.js` |
| 187 | Epidote Veins | Grey-green greenstone shot through with pistachio-green epidote and milky quartz: veins that pinch, swell and cross, standing proud and a little glassy where freshly broken | 0.91 | `epidote-veins.js` |
| 188 | Greenstone Columns | The underside of Compton Peak: lava that cooled into polygonal columns, their weathered ends stepped at different heights, joints dark and mossy | 1.15 | `greenstone-columns.js` |
| 189 | Hampton Phyllite | Silvery phyllite from the western foothills: paper-thin cleavage sheets breaking back in steps, crinkled into tiny folds, satiny in the light and rusting along the layers | 0.58 | `hampton-phyllite.js` |
| 190 | Iron Seep Rock | A weeping roadcut on Skyline Drive: dark wet ledges under a thin sheet of trickling water, orange-red iron bloom where it runs and slick green-black algae at its edges | 0.80 | `iron-seep-rock.js` |
| 191 | Old Rag Granite | The billion-year-old summit granite of Old Rag: thumb-sized pink feldspar, glassy blue-grey quartz and black specks, rounded by weather, split by joints and spotted with lichen | 1.21 | `old-rag-granite.js` |

### Shenandoah: bark & wood

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 192 | Black Birch Bark | Sweet birch: satin cherry-black bark stitched with pale horizontal lenticels, breaking into thick curling plates where the trunk is old | 0.71 | `black-birch-bark.js` |
| 193 | Chestnut Oak Bark | The ridge-top oak of the Blue Ridge: massive, flat-topped, near-black ridges broken into long blocks, with V-furrows deep enough to lose a finger in and cinnamon inner bark at the bottom | 1.16 | `chestnut-oak-bark.js` |
| 194 | Ghost Hemlock | A hemlock the adelgid killed: bark gone, the bare wood weathered silver, split by leaning checks and grooved with beetle galleries, a few rusty bark scales still hanging on | 1.17 | `ghost-hemlock.js` |
| 195 | Mountain Laurel Burl | The laurel-hell stem: cinnamon bark shredding in thin strips over wood that twists, flutes and knots like rope | 0.83 | `mountain-laurel-burl.js` |
| 196 | Shagbark Hickory | Long grey strips sprung loose at both ends and curling off the trunk like shingles in a storm, each one throwing a shadow into the dark gap behind it | 1.09 | `shagbark-hickory.js` |
| 197 | Sycamore Bark | The ghost tree of the river bottom: thick brown plates curling at the edges and flaking off a smooth skin of bone white, cream and olive, with river light playing up the trunk | 0.90 | `sycamore-bark.js` |
| 198 | Trail Blaze Bark | An Appalachian Trail oak: one white two-by-six blaze brushed over rough bark, thin in the furrows and chipping off the ridge edges, with last decade's blaze fading beside it | 1.05 | `trail-blaze-bark.js` |
| 199 | Tulip Poplar Bark | The straight grey column of the cove forest: light ridges braided into a tight net of long diamonds, with chalk-white furrow floors between them | 0.52 | `tulip-poplar-bark.js` |

### Shenandoah: forest floor

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 200 | Big Meadows Sphagnum | The Big Meadows bog underfoot: spongy peat-moss hummocks, green up the sides and gold and wine red on top, glistening wet, tea-dark water in the hollows | 1.38 | `big-meadows-sphagnum.js` |
| 201 | Blueberry Heath | Big Meadows in October: lowbush blueberry gone scarlet and crimson, small glossy leaves on thin red twigs, a last few dusty-blue berries | 1.19 | `blueberry-heath.js` |
| 202 | Cushion Moss | A boulder under moss: plump pincushions on a sheet of feather moss, older pads gone bronze, dew catching the light | 1.45 | `cushion-moss.js` |
| 203 | Hay-scented Fern | A hay-scented fern glade seen from above: lacy twice-cut fronds arching over one another, bright green with the first few gone gold | 1.24 | `hayscented-fern.js` |
| 204 | Oak Leaf Litter | October on the trail: white oak, red oak and maple leaves fallen in layers, curled at the edges, the damp ones dark underneath | 1.59 | `oak-leaf-litter.js` |
| 205 | Rock Tripe | Umbilicaria on a greenstone boulder: leathery blistered plates pinned at the navel, edges curling up black, olive where the rain has reached | 1.47 | `rock-tripe.js` |
| 206 | Sulphur Shelf | Chicken of the woods: fat orange brackets with sulphur-yellow lips, stacked and ruffled on dark wet oak bark | 1.30 | `sulphur-shelf.js` |
| 207 | Turkey Tail | Trametes versicolor shingling a fallen log: thin fans ringed in brown, tan, slate blue and cream, velvet in every other band | 1.45 | `turkey-tail.js` |

### Shenandoah: water & ice

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 208 | Brook Pebbles | A brook-trout run seen through clear, gently rippling shallows: rounded quartzite and greenstone pebbles with caustic light dancing over them | 0.98 | `brook-pebbles.js` |
| 209 | Frosted Leaves | Hoarfrost on the forest floor: drifts of fallen oak, maple and beech leaves, every rim and vein fringed with white crystals | 1.07 | `frosted-leaves.js` |
| 210 | Hawksbill Rime | Winter on Hawksbill summit: feathery white rime built out sideways into the wind over rock and twigs, crystalline and fragile | 1.04 | `hawksbill-rime.js` |
| 211 | Muddy Trail Clay | A trail after rain: red-brown Blue Ridge clay with boot-tread prints, rainwater standing in them, a few pebbles and leaves pressed in | 1.46 | `muddy-trail-clay.js` |
| 212 | Puddle Ice Skin | A frozen trail puddle: a thin skin of clear and white ice with radiating crystal feathers, trapped air bubbles and dark leaves showing through | 0.50 | `puddle-ice-skin.js` |
| 213 | Roadcut Icicles | A Skyline Drive roadcut in January: rippled frozen-seep curtains with icicle fringes along the ledges, milky blue-white over dark greenstone | 1.12 | `roadcut-icicles.js` |
| 214 | Spray-Zone Moss | Beside the falls: dripping, glistening bright green moss cushions and liverworts on black wet rock, drops running down the stone | 1.13 | `spray-zone-moss.js` |
| 215 | Whiteoak Falls | Whiteoak Canyon: water sheeting down fractured greenstone steps, glassy on the treads, white over each lip, foam where it lands | 0.95 | `whiteoak-falls.js` |

### Shenandoah: built & historic

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 216 | CCC Guard Wall | The 1930s rock walls along Skyline Drive: massive rough greenstone and granite in a rubble-ashlar mix, each stone domed and rock-faced, dark mortar raked deep between them, lichen crusting the tops | 1.23 | `ccc-guard-wall.js` |
| 217 | Split Shake Roof | A hand-split shake roof gone silver: overlapping courses of uneven shakes with thick butts and curled edges, moss and fallen pine needles caught in the laps | 1.23 | `cedar-shake-roof.js` |
| 218 | Chestnut Split Rail | An old American chestnut fence rail: split, never sawn, its torn grain stepping in long ragged terraces, weathered silver, opened by deep checks and patched with green lichen | 1.30 | `chestnut-split-rail.js` |
| 219 | Chinked Log Shelter | The back wall of an Appalachian Trail hut: hewn logs stacked one on another, scalloped by the adze and weathered grey-brown, with pale lime chinking pressed into the gaps | 1.32 | `chinked-log-shelter.js` |
| 220 | Homestead Chimney | The last chimney of a hollow homestead: fieldstone laid in crumbling clay mortar, the firebox black with old soot, moss on the ledges and Virginia creeper turning red over it all | 1.35 | `homestead-chimney.js` |
| 221 | Old Orchard Apple Bark | An apple tree left from the Skyland orchards: gnarled grey-brown bark lifting in small scaly plates over orange underbark, patched with lichen and ringed by old pruning wounds | 1.00 | `orchard-apple-bark.js` |
| 222 | Routed Park Sign | A trailhead signpost: a dark brown stained board with a few lines of big routed letters painted cream-yellow, plain varnished wood around them, greying at the edges | 0.59 | `routed-park-sign.js` |
| 223 | AT Concrete Post | An Appalachian Trail marker post: weathered grey concrete with its aggregate showing, chipped and streaked, wearing a stamped aluminium band | 0.98 | `trail-concrete-post.js` |

### Early diffusion

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 224 | Denoise Boil | A picture caught mid-diffusion: colour static, a blocky guess at a horizon and shadows that are almost faces, sharpening step by step and never quite done | 0.50 | `sd-denoise-boil.js` |
| 225 | Extra Eyes | Blotchy painted fur where far too many eyes open, blink out of sync and look around | 0.58 | `sd-extra-eyes.js` |
| 226 | Gibberish Mural | A cobalt painted wall wrapped in bands of blocky lettering that never spells anything | 0.65 | `sd-gibberish-mural.js` |
| 227 | Unexplained Cumulus | Cauliflower cloud billows rolling upward for no reason, with a thin cross or two stuck in them | 0.71 | `sd-mushroom-cumulus.js` |
| 228 | Too Many Fingers | A cobalt sky of cumulus that turn out to be fans of fingers: knuckled billows, nails catching the sun, a few pointing the wrong way | 0.25 (0.32 with feedback) | `sd-too-many-fingers.js` |
| 229 | Torn Poster Twins | Flat red field, torn white paper, brush-ink contours and sleepy inked eyes that come in twos | 0.85 | `sd-torn-poster.js` |
| 230 | Upscaled 4× | A 512 px render blown up: blocky colour underneath, razor edges with ringing halos, invented detail on top | 0.46 | `sd-upscaled-4x.js` |

### Early Midjourney

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 231 | Bleeding Ink Line | Every drawn line bleeds: ink wicks out of the contours in capillary fingers, the lines are drawn twice and slip, pool into blots where they meet, split into teal and violet at the bleed front and sit in a damp halo on clean paper | 0.61 | `mj-ink-bleed.js` |
| 232 | Melting Filigree | Gold ornament that looks intricate and means nothing: nested scrolls up top, sagging, smearing and running into pink watercolour toward the bottom | 0.44 | `mj-melting-filigree.js` |
| 233 | Trending Detail | Too much detail in the wrong places: gilt filigree at three scales, greeble plates, cables, chains and bezel-set gems piled on everything, some gems blinking into eyes and back, crisp in one patch and smeared to mush in the next, in lurid teal and orange with blown sparkle and colour fringes | 0.59 | `mj-overdetailed.js` |
| 234 | Paperback Monolith | A generated sci-fi paperback cover: speckled teal monoliths under an orange sky, each with one red eye that watches you, moss at their feet and heavy print grain | 0.63 | `mj-paperback-monolith.js` |
| 235 | Pom-Pom Bloom | Dark ornamented cloth crowded with fuzzy puffs of coral, peach, magenta, acid green, lilac and orange: some crisp and fibrous, some a smeared blur for no reason, all of it upscaled from an over-compressed source with blocks, ringing and banding | 0.77 | `mj-pompom-bloom.js` |
| 236 | Pulp Title | A worn paperback cover wrapped round each form: three flat printed tones, bands of chunky cream letters that are not letters and re-roll now and then, creases, scuffed edges and heavy grain | 0.59 | `mj-pulp-title.js` |
| 237 | Epic Rim Haze | Overdone "epic" lighting: near-black teal forms with a blown orange rim that glows past the silhouette, god-ray shafts fanning from the light, thick haze swallowing the far side of the scene, all banded and blocky like an over-compressed upload | 0.46 | `mj-rim-haze.js` |

### Couture fabrics

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 238 | Beetle Knit | Chunky cable knit where every stitch is a beetle-wing scale: twisting ropes of overlapping shells whose structural colour slides from green to violet with the angle | 0.26 | `beetle-knit.js` |
| 239 | Breathing Puffer | Glossy ripstop quilting that breathes: baffles swell and sag in a slow wave under an oil-slick film, pinched by stitched seams | 0.34 | `breathing-puffer.js` |
| 240 | Chrome Denim | Selvedge denim woven from chrome yarn: a slubby diagonal wale in two tones of steel, creased into rust-gold whisker fans and honeycombs, with copper seams | 0.38 | `chrome-denim.js` |
| 241 | Droste Weave | A two-tone twill whose every thread is itself a tiny twill, and so on down: each level of weave fades in as you get close enough to resolve it | 0.26 | `droste-weave.js` |
| 242 | Holo Houndstooth | A woven houndstooth check in which every tooth sits at its own depth inside the cloth, sliding against its neighbours as you move, under a fine twill face with a rainbow foil sheen | 0.41 | `holo-houndstooth.js` |
| 243 | Light Lace | Plain linen with no lace on it at all: the lace is in the light, a warm soft-focus pool of sun through a curtain falling across the folds | 0.40 | `light-lace.js` |
| 244 | Mercury Sequins | Sequins of liquid metal on midnight twill: mirror beads roll downhill, crowd together and merge into puddles at the hem | 0.62 | `mercury-sequins.js` |
| 245 | Negative Velvet | Crushed velvet printed as its own photo negative: pale pile, swirling patches and a fuzzy edge sheen that arrive as ink, and shadows that glow pink to orange | 0.38 | `negative-velvet.js` |
| 246 | Porcelain Silk | Celadon silk satin that turns to glazed porcelain wherever it bends, crazing into shards mended with gold kintsugi seams | 0.85 | `porcelain-silk.js` |
| 247 | Pressed Garden Organza | Layers of sheer shot organza with pressed flowers and leaves floating between them at real parallax depth, and a soft moire where the layers cross | 0.35 | `pressed-garden-organza.js` |
| 248 | Shadow Lamé | Matte black crêpe wherever the light lands, molten gold lamé in its own shadow and in the trough of every fold | 0.45 | `shadow-lame.js` |
| 249 | Static Tweed | Chunky bouclé tweed spun from TV static: every knobbly loop is a tiny screen of flickering snow, trimmed with a colour-bar selvedge | 0.42 | `static-tweed.js` |
| 250 | Viewer Pleats | Knife-pleated crepe whose crisp creases always turn to face you: orbit and the folds slide round, flashing their lining | 0.33 | `viewer-pleats.js` |
| 251 | Weather Satin | Dove-grey duchess satin embroidered with small padded clouds that drift across the cloth, each trailing fine stitched rain | 0.50 | `weather-satin.js` |

### Statuary

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 252 | Statue Bronze | Cast bronze in a dark gallery: brown patina, verdigris bloom in the pits and rain drips, and a golden shine where hands have rubbed it | 0.54 | `statue-bronze.js` |
| 253 | Statue Copper | Hammered sheet copper from a colossal statue: planished facets, salmon metal weathering through brown oxide to pale green in rain streaks | 0.59 | `statue-copper.js` |
| 254 | Statue Gilding | A gilded statue: mirror-bright leaf laid in overlapping squares, rubbed through to red bole on the high points, dirt dulled into the hollows | 0.51 | `statue-gold.js` |
| 255 | Statue Marble | Carved statuary marble: light sinks in and glows through the thin parts, faint grey veins, sugar-crystal sparkle, grime in the hollows and rain-washed tops | 0.55 | `statue-marble.js` |
| 256 | Statue Pewter | A pewter figure: soft blue-grey metal with a hazy glow, soft grey oxide in the hollows and a faint satin where it has been rubbed | 0.56 | `statue-pewter.js` |
| 257 | Statue Plaster | A clean, finished plaster cast: chalky matte white with a fine grain, a soft terminator, a few air-bubble pinholes and a little dust on the upward faces | 0.50 | `statue-plaster.js` |

### Grass

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 258 | Dewy Bluegrass | A morning lawn of blue-green grass, soft and bowed under dew: beads strung along every blade, winking in cool early light | 1.23 | `dewy-bluegrass.js` |
| 259 | Golden Savanna | Sun-bleached savanna as soft golden bunches: tall straw tufts fountaining from their crowns, warm bare earth between them, a dusty haze drifting over | 1.37 | `golden-savanna.js` |
| 260 | Marram Dune | A soft dune: blue-green marram tufts combed one way by the wind, pale sand between them with ripples that fade into a scoured hollow round each clump | 1.39 | `marram-dune.js` |
| 261 | Meadow Seedheads | A tall summer meadow gone soft: arching blades in mixed greens and straw, and stems tipped with downy seed plumes that glow against the light and nod in the wind | 1.38 | `meadow-seedheads.js` |
| 262 | Mown Lawn | A plush, freshly cut lawn: short soft tufts brushed one way, then the other, so the stripes show light and dark; a few pale clippings left on top | 1.06 | `mown-lawn.js` |
| 263 | Putting Green | A putting green like felt: a very short, dense, velvety pile whose grain swirls show as a sheen that turns light or dark with the view, crossed by faint mower lines | 0.82 | `putting-green.js` |
| 264 | Tussock Moor | Moorland as a field of pom-poms: big rounded tussocks of tawny and olive grass, dead blades bleached pale and drooping, dark wet peat glinting in the hollows | 1.48 | `tussock-moor.js` |
| 265 | Wheat Stalks | A ripe wheat field, soft as a brush: golden stalks with plump bearded ears, the awns a glowing haze of fine hairs, leaning in slow waves as the wind crosses | 1.19 | `wheat-stalks.js` |

### Leaves

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 266 | Backlit Maple | Fluffy canopy clumps of a maple against the light: plump five-pointed leaves glowing green, red at the tips, darker where one lies under another | 1.13 | `backlit-maple.js` |
| 267 | Banana Leaf Tatters | Banana leaves the wind has been at, in plush: big puffy drooping blades torn into fat ribbons along their veins, the torn ends dried brown | 0.98 | `banana-leaf-tatters.js` |
| 268 | Silver Dollar Eucalyptus | Fluffy sprays of silver-dollar eucalyptus: fat round blue-grey leaves thick with powdery bloom, greener where it has rubbed off, pink stems in the gaps | 0.92 | `eucalyptus-silver.js` |
| 269 | Ginkgo Carpet | Heaped piles of plush ginkgo fans: butter-yellow, pleated from the stalk, notched at the rim, a few still edged in green | 1.04 | `ginkgo-carpet.js` |
| 270 | Ivy Wall | Plush ivy smothering everything: fat cushions heaped with dark five-lobed leaves, soft and glossy, pale veins fanning from each stalk | 1.08 | `ivy-wall.js` |
| 271 | Lily Pads | Puffy rafts of lily pads on glossy dark water: plump round cushions with a slit and a pale rim, a few blushing red, a soft pink flower here and there | 1.04 | `lily-pads.js` |
| 272 | Monstera Jungle | Stuffed-toy monstera: big soft green hearts arching over one another, slashed to the rim and pierced with holes, the leaf below showing through | 0.97 | `monstera-jungle.js` |
| 273 | Pine Needle Duff | A pine floor you could sleep on: springy heaps of fuzzy needle tufts in rust and straw over greyer ones, with a plush cone here and there | 1.19 | `pine-needle-duff.js` |

### Soil

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 274 | Chernozem | Black prairie earth as cocoa powder: deep chocolate clumps, plump and dusty with warm fuzzy tops | 0.65 | `chernozem.js` |
| 275 | Mycelium Soil | Forest humus under the leaves: plump soft clumps of chocolate soil laced with downy white mycelium, threads forking outward in fans from each knot, a few tiny mushroom pins coming up | 0.97 | `mycelium-soil.js` |
| 276 | Peat Face | A cut peat bank as dark brown felt: fluffy fibrous clumps, stringy tufts of old sedge lying across them, soft darker and paler layers running through | 0.72 | `peat-face.js` |
| 277 | Potting Mix | A fresh bag of compost, light as wool: fluffy brown coir tufts with soft round perlite puffs like popcorn, rounded tan bark chips and small golden vermiculite pads | 0.77 | `potting-mix.js` |
| 278 | Red Laterite | Tropical red earth as soft terracotta wool: plump rust clumps, ochre and maroon patches drifting through them, pale dust felted onto every top | 0.67 | `red-laterite.js` |
| 279 | Root Soil | A cut bank in wool: fluffy chocolate topsoil over pale plush subsoil, roots running through both like plump fuzzy yarn in two thicknesses | 0.78 | `root-soil.js` |
| 280 | Tidal Mudflat | An estuary at low tide, soft as suede: mounded grey-brown silt in gentle pillows, faint ripples running over them, small glassy puddles holding the sky | 0.86 | `tidal-mudflat.js` |
| 281 | Tilled Furrows | A ploughed field made of felt: soft rolled ridges of fluffy tilth, plump warm-brown clods running along the rows, paler down on the crests, a few straws laid in | 0.69 | `tilled-furrows.js` |

### Bushes

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 282 | Boxwood Topiary | Fluffy clipped box: a few big plush cushions of tiny round leaves, smooth as felt, with pale tufts of new growth already past the shears | 0.82 | `boxwood-topiary.js` |
| 283 | Bramble Thicket | A fluffy bramble thicket: big soft clumps of toothed leaves, thorny canes arching through the cool gaps, plump blackberries ripening red to purple to black | 0.89 | `bramble-thicket.js` |
| 284 | Holly Berries | Fluffy holly: big plush dark clumps of soft spiny leaves with a gentle shine, bright red berries nestled in clusters, some clumps edged in cream | 0.85 | `holly-berries.js` |
| 285 | Hydrangea Heads | Fluffy hydrangea: plump pompom mopheads of four-petal florets in blue, lilac and pink, riding on big plush clumps of broad leaves | 0.90 | `hydrangea-heads.js` |
| 286 | Lavender Rows | Fluffy lavender: big dusty silver-green mounds brushed upward, each crowned with plump purple flower spikes | 0.84 | `lavender-rows.js` |
| 287 | Privet Hedge | A fluffy privet hedge in June: big billowing clumps of soft oval leaves, dark twigs in the cool gaps, plump creamy flower puffs | 0.87 | `privet-hedge.js` |
| 288 | Rhododendron Bloom | A fluffy rhododendron in May: plump pink pompom trusses of five-lobed flowers with pale freckled throats, riding on big plush leaf clumps | 0.87 | `rhododendron-bloom.js` |
| 289 | Sagebrush | Fluffy high-desert sage: big silvery felt mounds of soft three-lobed leaves on gnarled grey stems, warm sand showing between the bushes | 0.86 | `sagebrush.js` |

### Island Outpost

| # | Shader | Look | ms | File |
|---|---|---|---|---|
| 290 | Aviation Stripes | Radio-mast paint in the salt wind: bold international-orange and chalky white bands, chipped along the tape lines and in patches to dark steel, with rust weeping down from every chip | 0.59 | `aviation-stripes.js` |
| 291 | Canopy Clump | A low-poly jungle crown read at a distance: a few big rounded leaf lobes, each lit like a little dome from sun-gold to deep green, teal in the creases, glowing warm at the rim against the sun | 0.84 | `canopy-clump.js` |
| 292 | Corrugated Tin | Hut roofing seen from across the clearing: sun-faded red sheets lapped one over the next, peeling to bright zinc, rust running from every row of nails, long streaks of sun along the ribs | 0.67 | `corrugated-tin.js` |
| 293 | Faded Drill | Plain sun-faded cotton drill for figures seen in groups: two flat bands of one colour, faint big seams, dust on the shoulders and sweat dark in the hollows | 0.33 | `faded-drill.js` |
| 294 | Jaguar Coat | A big-cat coat sized to read across a clearing: golden-orange fur, broken black rosettes round darker-gold hearts, a cream belly and a shadowed spine | 1.00 | `jaguar-coat.js` |
| 295 | Lagoon Shallows | Opaque tropical shallows seen from above: pale sandbars under turquoise, deepening to teal in soft steps, slow wave bands and a sparse twinkle of sun glitter | 0.45 | `lagoon-shallows.js` |
| 296 | Palisade Logs | A camp stockade of split logs stood side by side: sun-bleached silver faces, black gaps between them, damp dark feet, two bands of sisal lashing and warm end grain on top | 0.44 | `palisade-logs.js` |
| 297 | Palm Frond | Long pointed palm leaflets laid side by side, each folded along a pale midrib: dark at the base, yellow-green at the tip, a few tips dried brown, blazing lime when the sun is behind | 0.30 | `palm-frond.js` |
| 298 | Rutted Road | A packed tan jungle track: two damp tyre ruts holding sky puddles, a pale dusty crown between them, a few fat pebbles and grass creeping in from the verges | 0.75 | `rutted-road.js` |
| 299 | Stencil Crate | A military supply crate dropped on the beach: olive drab brushed over plank grain, a big sprayed stencil of block arrows, and corners scuffed back to pale wood | 0.48 | `stencil-crate.js` |
| 300 | Terrace Cliff | Layer-cake sedimentary cliff for low-poly islands: warm grey-brown strata, a dark shadow under every ledge, rain stains and moss capping the tops | 0.52 | `terrace-cliff.js` |
| 301 | Thicket Wall | Jungle undergrowth you can't see through: uneven dark leafy bumps whose gaps open onto a black-green interior that gets darker the deeper you look, a vine or two hanging down the sides | 0.92 | `thicket-wall.js` |
| 302 | Tideline Sand | Sun-warm beach sand banded by height: bright and dry above, a dark glossy wet band holding the sky, and a lacy foam line sliding slowly up and down it | 0.62 | `tideline-sand.js` |

## Too slow, set aside

(none yet)

## License

MIT (see `LICENSE`). three.js in `vendor/` is MIT, © three.js authors (`vendor/THREE_LICENSE`).
