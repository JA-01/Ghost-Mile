# Design: Ghost Mile

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.

## System
- Genre: atmospheric
- Shape of the first page: app screen (full-bleed night map; the Drive screen and the dashboard share it)
- Theme: custom (vibe: "sodium lamps on an empty desert highway")
- Axes: dark paper / literary serif for human voices, highway-sign sans for everything else / one warm signal; posture: quiet, the voices are the loudest thing on screen

## Tokens
`web/src/styles/tokens.css` is the source of truth. The roles:
```css
:root {
  --color-paper: oklch(0.16 0.015 255);  --color-paper-2: oklch(0.20 0.017 255);  --color-paper-3: oklch(0.25 0.02 255);
  --color-ink: oklch(0.93 0.015 85);  --color-ink-2: oklch(0.82 0.015 85);  --color-muted: oklch(0.67 0.015 255);  --color-rule: oklch(0.33 0.02 255);
  --color-accent: oklch(0.79 0.15 70);  --color-accent-ink: oklch(0.21 0.03 70);  --color-focus: oklch(0.86 0.13 75);
  --color-record: oklch(0.66 0.2 28);
  --font-display: "Newsreader Variable", Georgia, serif;
  --font-body: "Overpass Variable", system-ui, sans-serif;
  --radius-card: 10px;  --radius-control: 6px;  --radius-pill: 999px;  --rule-hair: 1px;  --shadow-card: none;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 24px; --space-6: 32px; --space-7: 48px; --space-8: 64px;
  --text-sm: 14px; --text-base: 16px; --text-lg: 19px; --text-xl: 24px; --text-2xl: 32px; --text-3xl: 44px;
  --dur-fast: 120ms; --dur: 220ms; --ease: cubic-bezier(0.2, 0.7, 0.2, 1);
}
```

## Type roles
- **Display face (Newsreader)**: headings, and every word a human left on the road: transcripts, the daily fragment, quoted voices. Serif means a person said it.
- **Body face (Overpass, a Highway Gothic descendant)**: UI, the Keeper's replies, labels, mile numbers. Mile numbers use `font-variant-numeric: tabular-nums`.
- Body text 16px minimum. Labels are the body face a step smaller, sentence case, untracked.

## Marks (one vocabulary everywhere: map, rail, chart)
- Stays (memory): filled circle, ink.
- A month (echo): 2px ring, ink.
- A day (ephemeral): small filled dot, ink.
- Sealed: dashed ring, muted.
- Faded: filled circle, rule color.
- Route: accent line 3px over an 8px accent halo at 25% opacity. Car: accent chevron.
- Lifetimes are told apart by shape, never by a second hue.

## Controls
- Primary: accent fill, accent-ink text, `--radius-control`, 44px high. One primary per panel.
- Secondary: hairline rule outline, ink text, same radius and height.
- Record: `--color-record` fill, round, 64px; only on the Leave screen.
- Every control has hover, focus-visible (2px `--color-focus` outline, offset 2px, instant), active, disabled (with the reason in text), loading.

## Motion
- Character: calm. Transform and opacity only, `--dur` with `--ease`.
- Allowed: panel slide-in, progress lines (scaleX), the arrival glow on a place (one pulse).
- Under `prefers-reduced-motion: reduce`, everything ends at once; the map uses `jumpTo` instead of `flyTo`.

## Map
- Basemap: CARTO Dark Matter (`https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json`), attribution visible.
- No popups. Selection shows in the side rail.

## Copy
- Plain, second person, sentence case. A message is a "ghost"; in prose, a "voice". The AI is "the Keeper".
- Lifetime labels: "A day", "A month", "Stays", "Sealed until 1 June 2027", "Faded".
- Dates in words ("2 March 2025"), never numeric.
- Never: logins, profiles, names, avatars, counts of likes, emoji, eyebrows, tracked capitals, middle-dot-joined meta strings ("Peach Springs, mile 37" not "Peach Springs · Mile 37").

## Page rules
- `overflow-x: clip` on `html` and `body`. Container capped at 1200px and centered, except full-bleed map screens.
- About 80 words of chrome per screen; transcripts are content and don't count.
- No card inside a card; group with hairline rules and space.
- No invented numbers: every figure on screen is computed from the archive.

## Exports
`web/src/styles/tokens.css` in this project.
