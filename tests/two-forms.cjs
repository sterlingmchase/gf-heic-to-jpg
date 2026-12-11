// Exercise event ownership and stale completions with deliberately delayed conversions.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage();
    await page.setContent('<div class="gform_wrapper"><form id="a"><div class="ginput_container_fileupload"><input type="file"><input type="file"></div></form><form id="b"><button>Send</button></form></div>');
    await page.evaluate(() => {
      window.jobs = {};
      window.heic2any = ({blob}) => new Promise(resolve => { jobs[blob.name] = () => resolve(new Blob(['fixture'], {type:'image/jpeg'})); });
      window.changes = 0;
      document.querySelector('input').addEventListener('change', () => window.changes++);
    });
    await page.addScriptTag({path:require.resolve('../assets/js/heic-to-jpg.js')});
    const [first, second] = await page.locator('input').all();
    const pick = name => ({name,mimeType:'',buffer:Buffer.from('fixture')});
    const canSubmit = id => page.locator('#'+id).evaluate(form => form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
    await first.setInputFiles(pick('old.HEIC'));
    await second.setInputFiles(pick('second.HEIC'));
    assert.equal(await canSubmit('a'),false); assert.equal(await canSubmit('b'),true);
    await first.setInputFiles(pick('new.jpg'));
    await page.evaluate(() => jobs['old.HEIC']());
    assert.equal(await first.evaluate(el => el.files[0].name),'new.jpg');
    assert.equal(await canSubmit('a'),false);
    await page.evaluate(() => jobs['second.HEIC']());
    assert.equal(await canSubmit('a'),true);
    await first.setInputFiles([]);
    assert.equal(await first.evaluate(el => el.checkValidity()),true);
    assert.ok(await page.evaluate(() => changes >= 2));
    console.log('PASS: two forms, concurrent files, stale completion, clear selection, independent listeners.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
