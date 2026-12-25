import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Telltales } from '../../src/ui/DrivingCluster.tsx';
import { MobileTouchControls } from '../../src/ui/MobileTouchControls.tsx';
import { moveFocus } from '../../src/ui/useMenuNavigation.ts';
import { nominalTyreBar } from '../../src/physics/TyreSystem.ts';

const calm = {
  fuelPct: 80, brakeHeatPct: 10, coolantTempC: 82, airPressurePsi: 115, slipRatio: 0,
  handbrake: false, damagePct: 100, tyreFlat: false, tyreBar: 7.6,
};
const lit = (html: string) => [...html.matchAll(/data-lamp="([a-z]+)" data-state="(warn|danger)"/g)].map((m) => `${m[1]}:${m[2]}`);

describe('driving cluster', () => {
  it('lights no lamp on a healthy vehicle', () => {
    expect(lit(renderToStaticMarkup(React.createElement(Telltales, calm)))).toEqual([]);
  });

  it('lights the lamps that match the simulation', () => {
    const html = renderToStaticMarkup(React.createElement(Telltales, {
      ...calm, tyreFlat: true, fuelPct: 8, coolantTempC: 130, handbrake: true, slipRatio: 0.4, damagePct: 30,
    }));
    expect(lit(html).sort()).toEqual(['damage:danger', 'engine:danger', 'fuel:danger', 'park:danger', 'traction:warn', 'tyre:danger']);
  });

  it('judges tyre pressure against the vehicle class, so a healthy tractor tyre is not a warning', () => {
    const render = (tyreBar: number, category: 'truck' | 'tractor') =>
      lit(renderToStaticMarkup(React.createElement(Telltales, { ...calm, tyreBar, nominalBar: nominalTyreBar(category) })));
    expect(render(1.7, 'tractor')).toEqual([]);
    expect(render(1.0, 'tractor')).toEqual(['tyre:warn']);
    expect(render(5.0, 'truck')).toEqual(['tyre:warn']);
  });

  it('shows the warning lamps on the touch layout, and no version string', () => {
    const html = renderToStaticMarkup(React.createElement(MobileTouchControls, {
      forceShow: true, cameraMode: 'chase', telltales: { ...calm, tyreFlat: true, coolantTempC: 130 }, onTouchInput: () => undefined,
    } as never));
    expect(lit(html)).toEqual(['tyre:danger', 'engine:danger']);
    expect(html).not.toContain('app-version-touch');
  });
});

describe('menu navigation', () => {
  it('walks only visible, enabled buttons and wraps around', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button id="a">a</button><button disabled>x</button><div hidden><button>h</button></div><button id="b">b</button>';
    document.body.appendChild(root);
    moveFocus(root, 1);
    expect(document.activeElement?.id).toBe('a');
    moveFocus(root, 1);
    expect(document.activeElement?.id).toBe('b');
    moveFocus(root, 1);
    expect(document.activeElement?.id).toBe('a');
    root.remove();
  });
});
