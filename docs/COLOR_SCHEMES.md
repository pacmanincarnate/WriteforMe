# Colour schemes

Settings > Appearance starts with a grid of schemes: Match system, Folio Bianca (light), Atelier
Nuit (dark), five tinted dark schemes (Slate, Umber, Moss, Wine, Ash), and Custom, which opens
four colour fields under the grid.

## How a scheme is drawn

- **Folio Bianca and Atelier Nuit** are the light and dark bases, written out token by token in
  `src/styles/tokens.css`. Picking one sets no overrides.
- **Every other scheme is four colours**: accent, background, surface ("Cards" on the page), text
  (`src/config/colorSchemes.ts`). `paletteTokens` in `src/domain/appearance/palette.ts` works out
  about seventy tokens from them (surfaces, edges, the ink ramp, accent text, buttons, prose) and
  `applyColorSchemeToDom` (`src/stores/colorSchemeDom.ts`) writes them as inline custom
  properties on `<html>`, over the base that matches the background's lightness. Status colours
  (ember, blush, sage and the rest) and shadows stay the base's.
- The ink ramp and accent text are stepped until they reach 4.5:1 on the surface (3:1 for the
  faintest), so a scheme cannot produce an unreadable label. `tests/unit/color-schemes.test.ts`
  checks every built-in scheme.

To add a scheme, add one `tinted(...)` line to `COLOR_SCHEMES`. Nothing else changes. Each
scheme's `swatch` is a mid-tone of it, because the real surfaces are all near black and the dots
would look alike.

## Custom

Four hex colours and one line drawn with them, starting from the scheme in use. Apply is disabled, with the reason, until text reaches 4.5:1
and the accent 3:1 against both the background and the surface. A light background puts the
palette on the light base, a dark one on the dark base.

## State

All in `useSettingsStore`, saved per browser:

| Field | Key | Meaning |
| --- | --- | --- |
| `colorScheme` | `ellipsisprose_color_scheme` | A scheme id, or `custom` |
| `theme` | `ellipsisprose_theme` | `light` or `dark`: the base the scheme sits on. Derived; read it, set `colorScheme` |
| `darkScheme` | `ellipsisprose_dark_scheme` | The dark scheme the header's light/dark button returns to |
| `themeFollowsSystem` | `ellipsisprose_theme_follows_system` | Match system: Folio Bianca by day, `darkScheme` by night |
| `customPalette` | `ellipsisprose_custom_palette` | The four colours |

A browser that only has the old `ellipsisprose_theme` keeps its light or dark.

The tokens go on `<html>` only. Do not put `dark` or `data-theme` on an inner element: `.dark`
re-declares the base tokens there and hides the scheme.

## Known limits

- About 45 places paint the brand gold as a literal (`[#C9A96E]`), so a custom accent does not
  reach them yet.
- The Reading Room has its own four page themes and does not follow the app scheme.
- Book covers keep their own colours.
