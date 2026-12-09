# Brief: writing shaders for the gallery

Project: this repository (serve it locally on port 8821, see README), a three.js (r187) gallery of
**beautiful non-realistic shaders**. Each shader lives in one file so people can lift it into
later projects. You are one of several agents writing shaders in parallel. Each agent has its
own list of files.

## Read first

- `README.md` (file format, helpers, how shaders are used)
- `shaders/common.js` (everything your GLSL can call)
- `shaders/stained-glass.js` and `shaders/watercolor.js` (two good examples)

## Hard rules

1. **Create only the files on your list** (`shaders/<id>.js`). Don't edit or create anything else:
   no `index.js`, `common.js`, `material.js`, `src/`, `README.md`. The lead registers your shaders.
   If you need a helper, define it inside your own file's GLSL.
2. Follow the definition format exactly, including `family` (given in your list) and `concepts`
   (3+ entries naming the ideas it mixes). Every shader must **mix several 3D shading ideas**, not
   be a single trick.
3. Fragment shader = `NPR_HEAD + NOISE (+ VORONOI if needed) + your code`, ending with
   `gl_FragColor = vec4(col, 1.0);` then `#include <colorspace_fragment>`. Don't supply a vertexShader
   (no vertex displacement: the outline hull wouldn't follow it). Opaque only: no transparency, no discard.
4. Procedural only: no textures, images, fetches or extra files.
5. Params: 5–10, human labels, sensible ranges. Colours as `'#rrggbb'` (sRGB; the uniform arrives linear).
   For an ink outline add the pair `uOutlineColor` + `uOutlineWidth` (CSS px, 0 hides it). Don't
   declare these two in your fragment shader; the outline material reads them.
   Add `floor: { ... }` overrides so the big floor disc supports the objects instead of overpowering them.
6. Don't redefine names that already exist: `hash13 hash33 vnoise fbm voronoiBorder nprSetup screenPx
   srgbToLinear luma NPR`. GLSL ES 3.00 pitfalls: write float literals (`1.0`, not `1`); avoid
   reserved words as identifiers (`sample input output filter active common partition patch smooth
   flat texture`).
7. Anti-alias hard edges with `fwidth`. Pick object space (`vObjPos`, sticks to the surface) or
   screen space (`screenPx()`, like a print screen) on purpose, per effect.
8. Performance: the check page reports ms per frame at 1920×1080. Existing shaders cost 0.3–0.7 ms.
   Aim ≤ 1.0 ms. Anything marked `heavy` (> 1.5 ms) should be simplified. If a concept truly can't get
   under ~2.5 ms, keep it, state the cost in `perf`, and flag it in your report.
9. Quality bar: at default settings it should look **genuinely beautiful** and read clearly as its idea,
   both front-lit and back-lit (the check page renders both). No muddy greys, no noise soup,
   no blown-out white. The palette and background should suit the look.

## Testing (required)

Use the built-in browser tools (`mcp__Claude_Browser__*`):

1. `tabs_create`, then `navigate` **your own tab** to
   `http://localhost:8821/dev/check.html?ids=<your ids, comma-separated>` (you can check one at a time too). Add `&t=3.2` to render at another `uTime`, to judge animation; the gallery only lists registered shaders.
2. `get_page_text` gives compile errors (with source lines), definition problems and ms per shader.
3. Look at the thumbnails with `computer` screenshot/zoom (scroll down for more), judge them honestly,
   and iterate until every shader is ✓ and looks good.
4. Only ever touch your own tab. The user is using another tab, and other agents have theirs. Never call
   `preview_start`/`preview_stop`. Close your tab when finished.

The server is already running. If the browser tools aren't available to you, say so in your report
and still write the files as carefully as you can.

## Report back (short)

One line per shader: `id · ms · the concepts it mixes · caveats`. Then anything that didn't work out.
