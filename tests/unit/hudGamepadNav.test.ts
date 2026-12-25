import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../../src/engine/InputManager.ts';
import { createDefaultSaveGame } from '../../src/schemas/index.ts';

const press = (...down: number[]) =>
  vi.stubGlobal('navigator', {
    ...navigator,
    getGamepads: () => [
      { connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) },
    ],
  });
const settings = createDefaultSaveGame().accessibility;

describe('functions menu on a gamepad', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('X asks for the functions menu while driving', () => {
    const input = new InputManager();
    input.setInputContext('driving');
    press(2);
    input.poll(settings);
    expect(input.takeHudActions()).toEqual(['functions']);
    expect(input.takeHudActions()).toEqual([]);
  });

  it('with the menu open the D-pad moves in the menu, not the lights, and pedals still work', () => {
    const input = new InputManager();
    input.setInputContext('driving');
    input.setHudNavigation(true);
    press(12, 6);
    const snapshot = input.poll(settings);
    expect(input.takeHudActions()).toEqual(['up']);
    expect(snapshot.actions).toEqual([]);
    expect(snapshot.brake).toBe(1);
  });
});
