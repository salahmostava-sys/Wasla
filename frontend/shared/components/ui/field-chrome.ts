/**
 * The one description of what a form field looks like in this app.
 *
 * Input, Textarea, Select and Autocomplete all draw the same box — `--ds-field-bg`
 * inside `--ds-field-border`, the surface the outline Button also uses. Four copies of
 * the same class list is exactly the kind of drift that leaves one control a shade off
 * after a token change, so it lives here instead.
 *
 * Each control IS its own focusable element (React Aria Components renders no wrapper),
 * so focus and disabled are expressed with native variants on the element itself. What
 * differs per control is real rather than accidental: single-line fields are 38px and
 * `rounded-lg`; the textarea grows from an 80px floor and uses the tighter `rounded-md`.
 * `min-h-0` appears in every single-line variant on purpose so the `h-7`, `h-8` and
 * `h-9` that compact table and toolbar fields ask for are not floored.
 */

/**
 * DESIGN.md §6 44px tap floor on touch screens (`@media (pointer: coarse)`). With a
 * mouse the compact 38px — and the `h-7`/`h-8` table and toolbar fields — are
 * unchanged. Single-line controls only: the textarea's 80px floor is already taller.
 */
const TOUCH_FLOOR = "pointer-coarse:min-h-11";

/**
 * A text field that IS the `<input>`: the box expressed on the element itself with
 * native variants.
 * The focus ring is spelt `data-[focused]:` (React Aria stamps `data-focused` on its
 * `Input`) plus `focus:` (a plain `<input>`). NOT `focus-within:`: the
 * tailwindcss-react-aria-components plugin maps that to `[data-rac][data-focus-within]`
 * on RAC elements, an attribute `Input` never sets, so the ring would never show.
 * A caller suppressing it must override both spellings (`data-[focused]:ring-0 focus:ring-0`).
 */
const NATIVE_FIELD = [
  "w-full border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 text-foreground shadow-none",
  "placeholder:text-[hsl(var(--placeholder-foreground))] transition-[background-color,border-color,color,box-shadow] duration-200",
  "outline-none data-[focused]:ring-2 data-[focused]:ring-primary/20 data-[focused]:border-primary focus:ring-2 focus:ring-primary/20 focus:border-primary",
  "disabled:cursor-not-allowed disabled:opacity-50",
  // `type="file"` draws its own button plus the chosen filename as native, unstyled
  // content; neither shrinks to fit, so a long filename or a wide locale's "Choose
  // File" label spills past the field's border instead of wrapping. Clipping it is
  // the only lever CSS has over that native content; a no-op for every other field.
  "overflow-hidden",
].join(" ");

/** Single-line field that is itself the input: `Input`. */
export const INPUT_CHROME = `h-[38px] min-h-0 ${TOUCH_FLOOR} rounded-lg text-base md:text-sm ${NATIVE_FIELD}`;

/** Multi-line field that is itself the textarea: `Textarea`. */
export const TEXTAREA_NATIVE_CHROME = `min-h-[80px] rounded-md text-base md:text-sm ${NATIVE_FIELD}`;

/**
 * The trigger of a `Select`: a React Aria `Button`, so the box IS the focusable
 * element and reacts to its own `focus-visible` / `aria-expanded`. Width is `w-full`
 * until a call site says otherwise (`w-20`, `w-[92px]`, `flex-1`).
 */
export const TRIGGER_NATIVE_CHROME = [
  `flex h-[38px] min-h-0 ${TOUCH_FLOOR} w-full items-center justify-between gap-2 rounded-lg text-sm text-foreground`,
  "border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 shadow-none",
  "transition-[background-color,border-color,color,box-shadow] duration-200",
  "outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary aria-expanded:border-primary",
  "disabled:cursor-not-allowed disabled:opacity-50",
].join(" ");
