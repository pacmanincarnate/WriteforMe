# Interface size and Reading text size

Two sliders on Settings > Appearance.

| Slider | Range | Changes | Saved in |
| --- | --- | --- | --- |
| Interface size | 85% to 150%, steps of 5 | Everything outside the Reading Room page text | `ellipsisprose_ui_scale` |
| Reading text size | 14px to 32px | The Reading Room's page text only | `fontSize` in `ellipsisprose_reader_settings` |

Both are kept in this browser, so a phone and a monitor each keep their own. The Reading Room's
appearance drawer changes the same Reading text size. Constants, clamps and the DOM write are in
`src/config/appearance.ts`; the slider is `src/components/common/SettingSlider.tsx`.

## How Interface size works

It sets the font size of `<html>`. Tailwind's spacing, widths and type scale are all in rem, so
the whole interface grows or shrinks together. `index.html` applies the saved size before first
paint; `useSettingsStore.setUiScale` applies changes; `main.tsx` re-applies on window resize.

Growing the interface is the same as narrowing the window, and three things make that true:

1. **Breakpoints are container queries in rem** (`tailwind.config.ts`). `sm:`, `md:`, `lg:`,
   `xl:`, `2xl:` and their `max-` forms compile to `@container app (min-width: Nrem)` against
   `<html>`, which `src/styles/base.css` names `app`. A container query measures in the root's
   rem, so at 150% a 1500px window gets the layout of a 1000px window. A media query would not:
   it ignores the root font size, keeps the wide layout and squeezes it. Hand-written CSS uses
   the same `@container app (...)` form. Do not add width media queries.
2. **Sizes are in rem.** `text-[10px]` does not grow; `text-[0.625rem]` does. The same goes for
   widths and heights in brackets. Hairlines (`h-[1px]`) stay in px.
3. **Script that must agree with a breakpoint calls `layoutWidthPx()`**, not `window.innerWidth`
   or `matchMedia`.

Icons drawn with a pixel `size` prop are scaled by one CSS rule in `base.css` (`zoom` on
`svg.lucide`); icons sized by a `w-`/`h-` class already follow the root.

## The cap

The app is laid out and audited down to 360px wide. `maxUiScaleForWidth` holds the size drawn to
`window width / 360`, so a 390px phone tops out at 105% and anything from 540px up gets the full
150%. The saved value is kept; only what is drawn is held back, and the slider's range ends at
what the window can take.

## Reading text size stays in px

On purpose: it is the one size Interface size must not touch, so the two sliders stay
independent.

## Interface font and Motion

Two rows under the sliders, kept per browser like the sizes.

- **Interface font** (`ellipsisprose_interface_font`): Default, Atkinson Hyperlegible or
  OpenDyslexic for the whole interface. `applyInterfaceFontToDom` sets `data-font` and
  `--interface-font` on `<html>`; one rule in `base.css` applies it. Left alone: the Reading
  Room's page text (it has its own font choice, which already offers OpenDyslexic), `code` and
  `pre`, book cover lettering, and anything under `data-own-font`. Both typefaces ship with the
  app (`@fontsource`, SIL OFL) and load on first use from `src/services/fonts/`.
- **Motion** (`ellipsisprose_motion`): Match system, Reduced or Full. `data-motion` on `<html>`
  scopes the reduced-motion rules in `sidebar.css`, `reader.css` and `library.css`, so Reduced
  works on a computer that has not asked for it and Full overrides one that has. Script calls
  `prefersReducedMotion()` from `@/config`; do not query the media feature directly.

The font is a menu, because its names are too long for a bar on a phone. A choice changes the whole interface at
once, which shows it better than a sample of the font would.

## Testing

`npm run test:overflow` runs every screen at 150% on the desktop and tablet widths as well as at
100%, plus a laptop width (1100px) that sits between the tablet and desktop layouts.
`-- --scale 125` runs every width at one size; `-- --widths 1024,1279` tries other windows.
`tests/unit/appearance-size.test.ts` covers the clamps and the cap.

Not checked: Firefox and Safari by hand (the audit drives Chrome), and the packaged desktop app,
which loads the same page and needs no code of its own.
