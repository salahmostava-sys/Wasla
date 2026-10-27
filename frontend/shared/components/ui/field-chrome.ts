/**
 * The one description of what a form field looks like in this app.
 *
 * Input, Textarea, Select and Autocomplete all draw the same box — `--ds-field-bg`
 * inside `--ds-field-border`, the surface the outline Button also uses — and all four
 * had to restate it, because HeroUI paints each of them from its own colour variants
 * and there is no HeroUI-level token for "this app's field". Four copies of the same
 * class list is exactly the kind of drift that leaves one control a shade off after a
 * token change, so it lives here instead.
 *
 * `SHARED` holds what is true of every field. What differs is spelled out per control
 * below, and the differences are real rather than accidental:
 *
 *  - the *focus* selector. A text field is focused by focusing the element inside its
 *    box, so it reacts to `focus-within`. A select's box is itself the button, and
 *    HeroUI reports its state with `data-[focus=true]`.
 *  - the *hover* selector, for the same reason: HeroUI puts `data-hover` on the
 *    element it considers interactive, which is the wrapper for an input and the
 *    trigger for a select.
 *  - height and radius. Single-line fields are 38px and `rounded-lg`; the textarea
 *    grows from an 80px floor and uses the tighter `rounded-md` it always had.
 *
 * `min-h-0` appears in every single-line variant on purpose: HeroUI floors these at
 * `min-h-10` (40px), which would silently override the `h-7`, `h-8` and `h-9` that the
 * compact table and toolbar fields ask for.
 */

/** True of every field: surface, border, padding, no HeroUI shadow, disabled state. */
const SHARED = [
  "w-full border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 shadow-none",
  "transition-[background-color,border-color,color,box-shadow] duration-200",
  "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50",
].join(" ");

/**
 * Native inputs rendered inside HeroUI's field wrappers must never paint their own
 * box. The wrapper owns background, border, radius, padding and focus treatment.
 * `!` is intentional: it also protects the adapter boundary from older element-level
 * application CSS with higher specificity.
 */
export const NESTED_FIELD_CONTROL =
  "!min-h-0 !rounded-none !border-0 !bg-transparent !p-0 !outline-hidden";

/**
 * For fields whose box wraps a focusable element — Input, Textarea, Autocomplete.
 * The ring is `focus-within` because the box is not the thing that takes focus.
 */
const WRAPPING = [
  SHARED,
  "focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary",
  "data-[hover=true]:bg-[var(--ds-field-bg)] group-data-[focus=true]:bg-[var(--ds-field-bg)]",
  "group-data-[focus=true]:border-primary",
].join(" ");

/**
 * DESIGN.md §6 44px tap floor on touch screens (`@media (pointer: coarse)`). With a
 * mouse the compact 38px — and the `h-7`/`h-8` table and toolbar fields — are
 * unchanged. Single-line controls only: the textarea's 80px floor is already taller.
 */
const TOUCH_FLOOR = "pointer-coarse:min-h-11";

/** Single-line text field: `Input`, and the input inside `Autocomplete`. */
export const FIELD_CHROME = `h-[38px] min-h-0 ${TOUCH_FLOOR} rounded-lg ${WRAPPING}`;

/**
 * A text field that IS the `<input>` (React Aria Components renders no wrapper): the
 * same box as `FIELD_CHROME`, expressed on the element itself with native variants.
 * `focus-within:` (not `focus:`) so a caller's `focus-within:ring-0` still overrides it.
 */
const NATIVE_FIELD = [
  "w-full border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 text-foreground shadow-none outline-none",
  "placeholder:text-[hsl(var(--placeholder-foreground))] transition-[background-color,border-color,color,box-shadow] duration-200",
  "focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary",
  "disabled:cursor-not-allowed disabled:opacity-50",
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
  "border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 shadow-none outline-none",
  "transition-[background-color,border-color,color,box-shadow] duration-200",
  "focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary aria-expanded:border-primary",
  "disabled:cursor-not-allowed disabled:opacity-50",
].join(" ");

/** Multi-line field: `Textarea`. Grows from a floor rather than sitting at a fixed height. */
export const TEXTAREA_CHROME = `min-h-[80px] rounded-md ${WRAPPING}`;

/**
 * The button that opens a `Select`. Its box *is* the focusable element, so HeroUI
 * reports focus and hover on it directly rather than through a wrapper.
 */
export const TRIGGER_CHROME = [
  `h-[38px] min-h-0 ${TOUCH_FLOOR} rounded-lg text-sm`,
  SHARED,
  "data-[hover=true]:bg-[var(--ds-field-bg)] data-[hover=true]:border-[var(--ds-field-border)]",
  "data-[focus=true]:ring-2 data-[focus=true]:ring-primary/20 data-[focus=true]:border-primary",
].join(" ");
