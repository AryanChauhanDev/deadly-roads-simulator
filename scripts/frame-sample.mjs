import {chromium} from 'playwright';
const browser = await chromium.launch({headless:false});
try {
  for (const mission of ['cargo','passenger']) {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    await page.goto('http://127.0.0.1:4173');
    await page.getByTestId('btn-mission-'+mission).click();
    await page.getByTestId('hud-camera-btn').waitFor();
    console.log(mission,await page.evaluate(async()=>{
      const frame = () => new Promise(resolve=>requestAnimationFrame(resolve));
      for(let i=0;i<30;i++) await frame();
      const times=[];
      let prev=await frame();
      for(let i=0;i<120;i++){
        const now=await frame();
        times.push(now-prev);
        prev=now;
      }
      times.sort((a,b)=>a-b);
      const {drawCalls,rendererBackend,activeChunks,hardwareScaling}=window.__DEADLY_ROADS_DEBUG__.getSnapshot().performance;
      const preset=window.__DEADLY_ROADS_DEBUG__.getSnapshot().activePreset;
      const gl=document.querySelector('canvas').getContext('webgl2');
      const ext=gl?.getExtension('WEBGL_debug_renderer_info');
      return {gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),drawCalls,rendererBackend,activeChunks,preset,hardwareScaling,
        fps:120000/times.reduce((a,b)=>a+b),p50:times[59],p95:times[113],p99:times[118]};
    }));
    await page.close();
  }
} finally {await browser.close()}
