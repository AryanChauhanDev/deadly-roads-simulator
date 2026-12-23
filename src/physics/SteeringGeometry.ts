export interface AckermannSteeringAngles {
  leftRad: number;
  rightRad: number;
}

/**
 * Converts the centerline steering angle to inner and outer front wheel angles.
 * Positive steering turns toward +X, making the right wheel the inside wheel.
 */
export function calculateAckermannSteeringAngles(
  steerAngleRad: number,
  wheelbaseM: number,
  trackWidthM: number,
): AckermannSteeringAngles {
  if (!Number.isFinite(steerAngleRad) || Math.abs(steerAngleRad) < 1e-5) {
    return { leftRad: 0, rightRad: 0 };
  }

  const wheelbase = Math.max(0.1, wheelbaseM);
  const track = Math.max(0, trackWidthM);
  const direction = Math.sign(steerAngleRad);
  const centerAngle = Math.min(Math.abs(steerAngleRad), 1.2);
  const turnRadius = wheelbase / Math.tan(centerAngle);
  const innerRadius = Math.max(0.25, turnRadius - track * 0.5);
  const outerRadius = turnRadius + track * 0.5;
  const innerAngle = Math.atan(wheelbase / innerRadius) * direction;
  const outerAngle = Math.atan(wheelbase / outerRadius) * direction;

  return direction > 0
    ? { leftRad: outerAngle, rightRad: innerAngle }
    : { leftRad: innerAngle, rightRad: outerAngle };
}
