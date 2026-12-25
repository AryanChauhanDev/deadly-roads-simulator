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

/** Arrow keys move focus; Escape or pad B goes back. */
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
    // App.tsx already moves focus and presses buttons for the pad; only "back" is left to do here.
    const onPad = (e: Event) => {
      if ((e as CustomEvent<string>).detail === 'back') onBack();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('dr-gamepad-menu-action', onPad);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('dr-gamepad-menu-action', onPad);
    };
  }, [ref, onBack]);
}
