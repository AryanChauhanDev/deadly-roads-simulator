import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({headless:false});
try {
  for (const mission of ['cargo','passenger']) {
    for (const key of ['a','d']) {
      const page = await browser.newPage({viewport:{width:960,height:540}});
      await page.goto('http://127.0.0.1:4173/');
      await page.getByTestId('btn-mission-'+mission).click();
      const advance = seconds => page.evaluate(dt => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        api.advanceSimulationForTest(dt);
        const {playerPose,vehicle} = api.getSnapshot();
        const {x,y,z,w} = playerPose.rotationQuat;
        return {pos:playerPose.worldPos, heading:Math.atan2(2*(x*z+w*y),1-2*(x*x+y*y)),
          speed:vehicle.speedKmh, wheels:vehicle.wheelSteeringAnglesRad};
      },seconds);
      await page.keyboard.down('w');
      const start = await advance(1.2);
      await page.keyboard.down(key);
      const end = await advance(.75);
      const dx = end.pos.x-start.pos.x, dz = end.pos.z-start.pos.z;
      const lateral = dx*Math.cos(start.heading)-dz*Math.sin(start.heading);
      const delta = end.heading-start.heading;
      const yaw = Math.atan2(Math.sin(delta),Math.cos(delta));
      console.log(mission,key,start.speed,end.speed,yaw,lateral,end.wheels);
      // Broad regression bounds detect sideways translation with near-zero yaw.
      const direction = key === 'a' ? -1 : 1;
      assert(start.speed > 5 && end.speed > 5);
      assert(direction * yaw > 0.05 && direction * yaw < 0.6);
      assert(direction * lateral > 0.15);
      const [left,right,...rear] = end.wheels;
      assert(direction * left > 0 && direction * right > 0 && right > left);
      assert(rear.every(angle => angle === 0));
      await page.close();
    }
  }
} finally { await browser.close(); }

