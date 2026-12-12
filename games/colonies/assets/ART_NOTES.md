# Colonies — sprites

26 original sprites (10 units, 10 colonies, buildings and places, 6 terrain features) made for this game by the
Antigravity agent (Gemini 4 Neon High) from a written brief, on 2026-12-12.

- **How:** the image model's quota was exhausted (HTTP 429), so the agent wrote its own small renderer: each sprite
  is a layered SVG (contact shadow, under-glow, a dark outline dilated from the body's alpha, a body with
  directional gradients and highlights, emissive lights) in a three-quarter top-down view with light from the top
  left, rendered with `rsvg-convert` at 1024 px and reduced with ImageMagick to 256 × 256 PNG with real alpha.
- **Style:** neutral machine colours (white, greys, cyan lights) so team colours come from the rings the game draws
  under units; violet and teal for the native life; no text, letters or numbers.
- **Import:** `node scripts/import-art.mjs colonies <folder> --size 144x144 --quality 80` → WebP, about 4 KB each,
  102 KB in all.
- The renderer, prompts and review notes stay with the source art (`Grafik-Image-for-Games/colonies/`).
