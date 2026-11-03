/**
 * Set the tab hash without adding a history entry.
 * Assigning location.hash pushes an entry with no state, and the browser fires popstate,
 * which App treats as "back to home".
 */
export function setHash(hash: string) {
  history.replaceState(history.state, '', `#${hash}`);
}
