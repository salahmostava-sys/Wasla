/**
 * DESIGN.md §6 — every interactive element needs a 44×44px tap target on touch.
 *
 * The app's controls are deliberately compact (38px buttons, 32px icon buttons in
 * dense tables) for mouse use, and that density is a design decision worth keeping
 * on desktop. So the floor is applied only where a finger is the pointer:
 * `pointer-coarse:` compiles to `@media (pointer: coarse)`. A desktop with a mouse
 * keeps the compact look; a phone or tablet gets a 44px minimum box.
 *
 * `min-h`/`min-w` rather than `h`/`w`, so a caller's own `h-7 w-7` still sizes the
 * control everywhere else and nothing needs to be reconciled by tailwind-merge
 * (a different variant prefix never conflicts).
 *
 * Why not an invisible `::after` hit area: React Aria's Button sets `overflow-hidden`
 * for its ripple, and overflow clipping also clips hit-testing of descendants, so
 * a pseudo-element larger than the button would not receive the tap.
 */
export const TOUCH_TARGET = "pointer-coarse:min-h-11 pointer-coarse:min-w-11";

/** Height-only variant for full-width rows (menu items, list options). */
export const TOUCH_TARGET_HEIGHT = "pointer-coarse:min-h-11";
