# Design system (desktop)

The desktop app's look lives in `src/renderer/src/styles.css`. Everything
runs through CSS variables declared at the top of that file, so a theme is
just a different set of values. Use the tokens below in new UI rather than
raw numbers; if none fits, that is a sign to reuse an existing pattern.

The language is a calm, dense desktop workspace: one accent colour, neutral
surfaces tinted faintly toward it, rows divided by hairlines rather than
boxed in cards, and very little motion.

## Colour

| Token | Use |
| --- | --- |
| `--ink` | Body text, titles |
| `--ink-soft` | Secondary text, meta that still has to be read |
| `--ink-faint` | Tertiary text: timestamps, counts, hints. Still meets 4.5:1 on every surface |
| `--bg`, `--bg-raised`, `--bg-overlay`, `--bg-sidebar` | Surfaces, bottom to top |
| `--line-soft`, `--line`, `--line-strong` | Dividers and borders, faint to firm |
| `--accent` (+ `-strong`, `-dim`, `-tint`, `-tint-strong`) | The one brand colour: primary buttons, selection, focus, links |
| `--on-accent` | Text on an accent fill |
| `--danger` (+ `-strong`, `-dim`, `-tint`, `-tint-strong`, `--on-danger`) | Overdue, errors, destructive buttons. Always red, whatever the theme's accent |
| `--ok`, `--warn` | Success and "soon" (a due date of today or tomorrow) |

Rules:

- Never use the accent for errors or overdue dates: in the blue and gold
  themes that reads as "selected", not "wrong". Use `--danger`.
- Every text/surface pair meets WCAG AA (4.5:1) in all six themes. If you
  add a theme or change a value, check it; text in `--ink-faint` at 11-12px
  is where it fails first.
- The phone app (`mobile/src/themes.css`) carries the same palettes, so a
  theme looks the same on both. Change a colour in both files; `npm test`
  fails when they drift apart.
- Text in red uses `--danger-strong`; `--danger` is for fills and borders.

## Type

`--font-ui` (Segoe UI Variable Text) for everything, `--font-display` for
large titles, `--font-mono` (Cascadia Mono) for times, durations and dates.

| Token | Size | Role |
| --- | --- | --- |
| `--fs-2xs` | 10px | Badges, counters |
| `--fs-xs` | 11px | Eyebrows, micro labels |
| `--fs-sm` | 12px | Meta, captions, chips |
| `--fs-base` | 13px | Controls and UI text |
| `--fs-md` | 14px | Body and reading text |
| `--fs-lg` | 16px | Small headings |
| `--fs-xl` | 18px | Panel and empty-state titles |
| `--fs-2xl` | 20px | Stats, dialog titles |
| `--fs-3xl` | 22px | Page titles |
| `--fs-4xl` | 24px | A meeting's or ticket's own title |
| `--fs-5xl` | 28px | Headline numbers |

No half-pixel sizes and nothing between steps.

## Space, radius, layers

- Space: `--s1`..`--s7` = 4, 8, 12, 16, 24, 32, 48px.
- Radius: `--r-xs` (chips, tags) < `--r-sm` (small controls) < `--r-ctl`
  (buttons, inputs) < `--r-card` (cards, dialogs); `--r-pill` for fully
  round. The Notion and iOS themes override these.
- Layers, bottom to top: `--z-prompt` (in-page prompts), `--z-fab` (Ask
  button and panel), `--z-alert`, `--z-popover` (menus, pickers),
  `--z-overlay` (full-screen dialogs), `--z-toast`. Inside one component,
  1 to 5 is fine; never 999.

## Patterns

- Lists are rows divided by `--line-soft`, not a card per row. Cards are
  for things that are separate objects on a surface (a kanban card, a
  dialog).
- A page toolbar shows its three or four main actions; the rest go in a
  "More" menu (`MenuButton` in `ui.tsx`).
- Due dates: `dueTone()` in `ui.tsx` gives `overdue` (danger), `soon`
  (warn) or nothing (`--ink-soft`). Don't colour every date.
- UI copy uses no em dashes: a comma, colon, period or parentheses instead.
