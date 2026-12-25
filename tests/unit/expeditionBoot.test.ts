import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GameController } from '../../src/game/GameController.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { ExpeditionBoot } from '../../src/ui/ExpeditionBoot.tsx';

describe('expedition startup', () => {
  it('shows only completed and current stages, not a guessed percentage', () => {
    const root = document.createElement('div');
    root.innerHTML = renderToStaticMarkup(createElement(ExpeditionBoot, { stage: 'physics', error: null }));
    expect(root.querySelector('[aria-current="step"]')?.textContent).toBe('Physics');
    expect(root.querySelectorAll('[data-state="complete"]')).toHaveLength(2);
    expect(root.querySelector('[data-state="waiting"]')?.textContent).toBe('Route');
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
    expect(root.textContent).toContain('2,840 m → 3,528 m');
  });

  it('gives a stage-specific error, not a generic graphics error for an unreadable journal', async () => {
    const load = vi.spyOn(SaveManager.prototype, 'load').mockRejectedValueOnce(new Error('Journal unreadable'));
    const ui = vi.fn();
    const step = vi.fn();
    const ctrl = new GameController(document.createElement('canvas'), ui);
    try {
      await expect(ctrl.init(step)).rejects.toThrow('Journal unreadable');
      expect(step.mock.calls).toEqual([['journal']]);
      expect(ui).not.toHaveBeenCalled();
      const root = document.createElement('div');
      root.innerHTML = renderToStaticMarkup(createElement(ExpeditionBoot, { stage: 'journal', error: 'Journal unreadable' }));
      expect(root.querySelector('[role=alert]')?.textContent).toContain('expedition: journal');
      expect(root.querySelector('button')?.textContent).toBe('Retry startup');
      expect(root.querySelector('[role=status]')).toBeNull();
    } finally { ctrl.dispose(); load.mockRestore(); }
  });

  it('offers the way back when a newly chosen region fails to load', () => {
    const show = () => {
      const root = document.createElement('div');
      root.innerHTML = renderToStaticMarkup(createElement(ExpeditionBoot, { stage: 'route', error: 'boom' }));
      return root.querySelector('[data-testid="boot-return-region"]');
    };
    expect(show()).toBeNull();
    window.sessionStorage.setItem('dr-pending-travel', '{"from":"desert-canyon","to":"himalayan-pass"}');
    try {
      expect(show()?.textContent).toMatch(/^Return to /);
    } finally {
      window.sessionStorage.clear();
    }
  });
});
