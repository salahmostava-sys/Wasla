# Login page: charcoal backdrop with a tile band — design

## Intent
The user wanted a sign-in screen "close to, or the same idea as" a reference splash
screen from another product: dark charcoal, a staggered band of rounded tiles in a muted
brand tint, a centred logo on a soft glow, the product name and an Arabic tagline, and a
thin accent bar. Wasla takes the idea only: its own mark, name and blue palette.

## Decisions (confirmed with the user, 2026-12-09)
- **Layout:** a centred card over the pattern, not a split screen.
- **Scope:** the login page only; no splash/loading screen in this change.
- **Theme:** the backdrop is charcoal in both themes; the form card follows the theme toggle.
- **DESIGN.md:** a written, login-only exception to §5 (centred header) and §8 (glow,
  gradient, decorative colour). §4a now describes the new screen.

## Approaches considered
1. Split screen (tile band + form column): closest to the old layout, no centring
   exception needed. Not chosen by the user.
2. **Centred card over the pattern** (chosen): closest to the reference's spirit.
3. Keep the old split page and only restyle the side panel: least change, least like the
   reference.

## Design
- `.login-shell` (index.css) owns the login-only tokens: backdrop `#23272f`, ink
  `#eef1f5` (13.2:1), muted ink `#aab2be` (7.0:1), the dark-theme primary hue for tiles,
  glow, bar and mark.
- `LoginTileBand`: 7 staggered columns of 14px-corner tiles at 10 / 18 / 34% tint, on the
  end side, faded toward the centre with a mask. `aria-hidden`, hidden below `lg`.
- Brand block: 64px mark (light-blue tile, navy route; or the uploaded logo on white) on a
  radial glow, project name, subtitle, and a 160px accent bar. The bar is static and turns
  into an indeterminate progress bar while sign-in is pending (`data-busy`), mirrored in RTL.
- Card: 440px `bg-card`, `shadow-float`, holds the title, theme/language toggles, the
  unchanged form (email, password, caps-lock, remember me, error, submit) and the
  security note. Fits a 1280×800 viewport without scrolling.
- The old module-list side panel (`LoginVisual`) is removed.

## Left to the builder
Exact tile tone sequence and sizes; tuned by eye against the reference's density.
