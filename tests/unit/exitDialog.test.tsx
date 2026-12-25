// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ExitDialog } from '../../src/ui/ExitDialog.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = (onSave: () => Promise<unknown>) => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(<ExitDialog onSave={onSave} onCancel={() => undefined} />));
  const press = () => act(async () => host.querySelector<HTMLButtonElement>('[data-testid="exit-confirm"]')!.click());
  return { host, press, done: () => act(() => root.unmount()) };
};

describe('exit dialog', () => {
  it('saves before leaving', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    const view = mount(save);
    await view.press();
    expect(save).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(view.host.textContent).toContain('Progress saved');
    view.done();
    close.mockRestore();
  });

  it('does not leave or claim success when saving fails', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    const view = mount(() => Promise.reject(new Error('quota')));
    await view.press();
    expect(close).not.toHaveBeenCalled();
    expect(view.host.textContent).toContain('Saving failed');
    view.done();
    close.mockRestore();
  });
});
