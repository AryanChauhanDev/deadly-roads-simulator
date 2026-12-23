import { describe, expect, it } from 'vitest';
import { calculateAckermannSteeringAngles } from '../../src/physics/SteeringGeometry.ts';

describe('Ackermann steering geometry', () => {
  it('steers the inside wheel farther than the outside wheel in both directions', () => {
    const rightTurn = calculateAckermannSteeringAngles(0.35, 4.45, 2.08);
    const leftTurn = calculateAckermannSteeringAngles(-0.35, 4.45, 2.08);

    expect(rightTurn.rightRad).toBeGreaterThan(rightTurn.leftRad);
    expect(leftTurn.leftRad).toBeLessThan(leftTurn.rightRad);
    expect(rightTurn.leftRad).toBeCloseTo(-leftTurn.rightRad, 5);
    expect(rightTurn.rightRad).toBeCloseTo(-leftTurn.leftRad, 5);
  });

  it('returns parallel zero angles when the steering input is centered', () => {
    expect(calculateAckermannSteeringAngles(0, 4.45, 2.08)).toEqual({ leftRad: 0, rightRad: 0 });
  });
});
