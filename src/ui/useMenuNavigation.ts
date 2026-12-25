import { useEffect, type RefObject } from 'react';

/** Visible, enabled buttons in document order. */
function targets(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll('button')].filter((b) => !b.disabled && !b.closest('[hidden]'));
}

export function moveFocus(root: HTMLElement, step: 1 | -1): void {
  const list = targets(root);
  if (!list.length) return;
  const at = list.indexOf(document.activeElement as HTMLButtonElement);
  list[at < 0 ? 0 : (at + step + list.length) % list.length].focus();
}

/** Arrow keys and gamepad D-pad move focus, pad A presses it, Escape or pad B goes back. */
export function useMenuNavigation(ref: RefObject<HTMLElement | null>, onBack: () => boolean): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ref.current || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(ref.current, e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Escape' && onBack()) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    let held = new Set<number>();
    let frame = 0;
    const poll = () => {
      const pad = navigator.getGamepads?.().find(Boolean);
      const now = new Set<number>();
      pad?.buttons.forEach((b, i) => b.pressed && now.add(i));
      const pressed = (i: number) => now.has(i) && !held.has(i);
      if (ref.current && document.hasFocus()) {
        if (pressed(13)) moveFocus(ref.current, 1);
        if (pressed(12)) moveFocus(ref.current, -1);
        if (pressed(0)) (document.activeElement as HTMLElement | null)?.click();
        if (pressed(1)) onBack();
      }
      held = now;
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(frame);
    };
  }, [ref, onBack]);
}
