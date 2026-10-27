const focusedEditors = new WeakSet<HTMLInputElement>();

/** Focus a newly opened editor once, even when React Aria reattaches its ref. */
export function focusInlineEditor(input: HTMLInputElement | null): void {
  if (!input || focusedEditors.has(input)) return;
  focusedEditors.add(input);
  input.focus();
}
