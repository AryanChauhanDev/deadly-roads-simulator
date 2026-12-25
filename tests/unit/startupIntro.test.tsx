// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { StartupIntro } from '../../src/ui/StartupIntro.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(<StartupIntro />));
  return { host, done: () => act(() => root.unmount()) };
};

describe('startup intro', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('plays once per session and any key skips it', () => {
    const first = mount();
    expect(first.host.querySelector('[data-testid="startup-intro"]')).not.toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })));
    expect(first.host.querySelector('[data-testid="startup-intro"]')).toBeNull();
    first.done();

    const second = mount(); // a reload after region travel or a slot switch
    expect(second.host.querySelector('[data-testid="startup-intro"]')).toBeNull();
    second.done();
  });
});
