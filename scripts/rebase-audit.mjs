import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Drive the first origin crossing via the keyboard handler. Simulation time is accelerated.
const browser = await chromium.launch({ headless: false });
try {
  for (const mission of ['cargo', 'passenger']) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    await page.goto('http://127.0.0.1:4173');
    await page.getByTestId('btn-mission-' + mission).click();
    const initial = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.getSnapshot().worldOriginOffset.z);
    let crossed = false;
    for (let second = 0; second < 120; second++) {
      const result = await page.evaluate(() => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        for (let i = 0; i < 24; i++) {
          const { vehicle, playerPose: pose } = api.getSnapshot();
          const road = api.getRoadGraphSample(pose.segmentId, pose.sNorm);
          const { x, y, z, w } = pose.rotationQuat;
          const heading = Math.atan2(2 * (x*z + w*y), 1 - 2 * (x*x + y*y));
          const offset = (pose.worldPos.x - road.worldPos.x) * road.right.x
            + (pose.worldPos.z - road.worldPos.z) * road.right.z;
          const error = Math.atan2(road.tangent.x, road.tangent.z) - Math.atan(offset / 5) - heading;
          const steer = error - 0.29 * vehicle.steerAngleRad;
          const keys = { KeyW: vehicle.speedKmh < 22, KeyS: vehicle.speedKmh > 26,
            KeyD: steer > 0.026, KeyA: steer < -0.026 };
          for (const [code, down] of Object.entries(keys)) {
            window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
          }
          api.advanceSimulationForTest(1 / 24);
        }
        const { playerPose, vehicle, worldOriginOffset, missionState } = api.getSnapshot();
        const road = api.getRoadGraphSample(playerPose.segmentId, playerPose.sNorm);
        return { origin: worldOriginOffset.z, z: playerPose.worldPos.z,
          heightError: playerPose.worldPos.y - road.worldPos.y, speed: vehicle.speedKmh,
          collisions: missionState.collisions, status: missionState.status };
      });
      assert.equal(result.collisions, 0, JSON.stringify(result));
      assert.equal(result.status, 'active', JSON.stringify(result));
      assert(Math.abs(result.heightError) < 1, JSON.stringify(result));
      if (result.origin !== initial && result.z > result.origin + 35) {
        assert(result.speed > 10 && result.speed < 30);
        console.log(mission, result);
        crossed = true;
        break;
      }
    }
    assert(crossed, mission + ' did not clear the first origin crossing');
    await page.close();
  }
} finally {
  await browser.close();
}
