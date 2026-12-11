// Install playwright-core and heic2any@0.0.4 on NODE_PATH; pass a real HEIC fixture.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true});
  try {
    const page = await browser.newPage();
    await page.setContent('<div class="gform_wrapper"><form><div class="ginput_container_fileupload"><input type="file"></div></form></div>');
    await page.addScriptTag({path: require.resolve('heic2any/dist/heic2any.min.js')});
    await page.addScriptTag({path: require.resolve('../assets/js/heic-to-jpg.js')});
    await page.locator('input').setInputFiles({name:'PHOTO.HEIC', mimeType:'', buffer:fs.readFileSync(process.argv[2])});
    await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent === 'Photo converted to JPEG.', null, {timeout:10000});
    const image = await page.locator('input').evaluate(async el => {
      const f = el.files[0], bitmap = await createImageBitmap(f);
      return [f.name, f.type, bitmap.width > 0];
    });
    assert.deepEqual(image,['PHOTO.jpg','image/jpeg',true]);
    await page.locator('input').setInputFiles({name:'invalid.heif',mimeType:'',buffer:Buffer.from('not an image')});
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('Could not convert'));
    assert.equal(await page.locator('input').evaluate(el => el.files.length),0);
    console.log('PASS: uppercase/empty-MIME HEIC to decodable JPEG; invalid HEIF clears selection.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
