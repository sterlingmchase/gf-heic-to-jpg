// Repeatable browser contract test. Requires playwright-core, heic2any, Chromium,
// and WordPress' bundled Plupload assets. Gravity Forms is represented by the
// markup, filter, upload endpoint, and entry state contract used by this plugin.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const fixture = process.argv[2] || path.join(os.homedir(), '.cache/gf-heic-check/photo.HEIC');
const wpJs = process.env.GF_PLUPLOAD_DIR || path.join(os.homedir(), 'Studio/mylocalsite/wp-includes/js/plupload');

const gravityFormsDouble = `
  window.gform = {
    filters: {},
    addFilter(name, callback) { (this.filters[name] ||= []).push(callback); },
    applyFilters(name, value, ...args) {
      return (this.filters[name] || []).reduce((result, fn) => fn(result, ...args), value);
    }
  };
  window.gfMultiFileUploader = { uploaders: {} };
  window.gf_entry_files = new Set();
  window.gf_additions = {};
  const field = document.getElementById('gform_multifile_upload_1_2');
  const browse = document.getElementById('gform_browse_button_1_2');
  const list = document.getElementById('gform_preview_1_2');
  const up = new plupload.Uploader({
    runtimes: 'html5', browse_button: browse, container: field, drop_element: field,
    url: 'http://gf.test/gf-upload', multi_selection: true, max_file_size: '8mb',
    filters: [{ title: 'Images', extensions: 'jpg,jpeg,png' }]
  });
  up.settings.filelist = list;
  up.settings.gf_vars = { gf_heic_to_jpg: true };
  // Gravity Forms' FilesAdded handler validates, renders status markup, and tracks pending entry files.
  up.bind('FilesAdded', (uploader, files) => {
    for (const file of files) {
      window.gf_additions[file.name] = (window.gf_additions[file.name] || 0) + 1;
      if (!uploader.getFile(file.id)) continue;
      let markup = '<div class="ginput_preview" id="' + file.id + '"><span class="gform_filename"></span><b></b><a class="gform_delete" href="#">Delete</a></div>';
      markup = gform.applyFilters('gform_file_upload_status_markup', markup, file, file.size, {}, 'return false', uploader);
      const template = document.createElement('template'); template.innerHTML = markup.trim();
      const row = template.content.firstElementChild;
      row.querySelector('.gform_filename').textContent = file.name;
      list.append(row);
      row.querySelector('.gform_delete').addEventListener('click', event => {
        event.preventDefault(); row.remove(); uploader.removeFile(file);
      });
    }
    uploader.start();
  });
  up.bind('FileUploaded', (uploader, file, result) => {
    if (JSON.parse(result.response).status !== 'ok') return;
    window.gf_entry_files.add(file.id);
    const row = document.getElementById(file.id);
    if (!row) return;
    let markup = '<div class="ginput_preview" id="' + file.id + '"><span class="gform_filename"></span><a class="gform_delete" href="#">Delete</a></div>';
    markup = gform.applyFilters('gform_file_upload_markup', markup, file, uploader, {}, 'images', {});
    const template = document.createElement('template'); template.innerHTML = markup.trim();
    const replacement = template.content.firstElementChild;
    replacement.querySelector('.gform_filename').textContent = file.name;
    replacement.querySelector('.gform_delete').addEventListener('click', event => {
      event.preventDefault(); replacement.remove(); window.gf_entry_files.delete(file.id); uploader.removeFile(file);
    });
    row.replaceWith(replacement);
  });
  up.init();
  window.gfMultiFileUploader.uploaders[field.id] = up;
`;

async function main() {
  assert.ok(fs.existsSync(fixture), `HEIC fixture missing: ${fixture}`);
  assert.ok(fs.existsSync(path.join(wpJs, 'moxie.js')) && fs.existsSync(path.join(wpJs, 'plupload.js')),
    `WordPress Plupload assets missing at ${wpJs}; set GF_PLUPLOAD_DIR`);
  const heic = fs.readFileSync(fixture);
  const heicData = [...heic];
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true });
  try {
    const page = await browser.newPage();
    const requests = [];
    await page.route('http://gf.test/**', async route => {
      if (route.request().url() === 'http://gf.test/') {
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
        return;
      }
      const body = route.request().postDataBuffer()?.toString('latin1') || '';
      requests.push(Buffer.from(body, 'latin1'));
      const rejected = /upload-reject\.jpg/.test(body);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rejected
        ? { status: 'error', error: { message: 'Rejected by test endpoint' } }
        : { status: 'ok', data: { file: 'entry-file' } }) });
    });
    await page.goto('http://gf.test/');
    await page.setContent(`<!doctype html><html><body>
      <div class="gform_wrapper"><form id="gform_1">
        <div class="gfield gfield--type-fileupload"><div class="ginput_container_fileupload"><input id="single-photo" type="file"></div></div>
        <div class="gfield gfield--type-fileupload" id="field_1_2">
          <div class="ginput_container ginput_container_fileupload">
            <div class="gform_fileupload_multifile" id="gform_multifile_upload_1_2">
              <button type="button" id="gform_browse_button_1_2">Browse</button>
              <span class="gform_drop_instructions">Drop files here</span>
            </div>
            <div id="gform_preview_1_2" class="ginput_preview_list"></div>
          </div>
        </div>
      </form></div>`);
    await page.addScriptTag({ path: path.join(wpJs, 'moxie.js') });
    await page.addScriptTag({ path: path.join(wpJs, 'plupload.js') });
    await page.evaluate(gravityFormsDouble);
    await page.addScriptTag({ path: require.resolve('heic2any/dist/heic2any.min.js') });
    await page.addScriptTag({ path: path.join(root, 'assets/js/heic-to-jpg.js') });

    // Existing single-file field still converts with real heic2any and yields a decodable JPEG.
    await page.locator('#single-photo').setInputFiles({ name: 'PHOTO.HEIC', mimeType: '', buffer: heic });
    await page.waitForFunction(() => document.querySelector('#single-photo + [role=status]')?.textContent === 'Photo converted to JPEG.', null, { timeout: 20000 });
    const single = await page.locator('#single-photo').evaluate(async input => {
      const file = input.files[0];
      const bitmap = await createImageBitmap(file);
      return { name: file.name, type: file.type, width: bitmap.width };
    });
    assert.equal(single.name, 'PHOTO.jpg');
    assert.equal(single.type, 'image/jpeg');
    assert.ok(single.width > 0);

    const jpegData = await page.evaluate(() => new Promise(resolve => {
      const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 2;
      canvas.toBlob(async blob => resolve([...new Uint8Array(await blob.arrayBuffer())]), 'image/jpeg');
    }));

    // Mixed browse selection is captured once, converts HEIC, and sends the native JPEG through Plupload.
    console.log('INPUTS:', await page.locator('input[type=file]').evaluateAll(nodes => nodes.map(input => ({ id: input.id, parent: input.parentElement?.outerHTML.slice(0, 300) }))));
    const browseInput = page.locator('input[type=file]').last();
    await browseInput.setInputFiles([
      { name: 'browsed.HEIC', mimeType: '', buffer: heic },
      { name: 'native.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpegData) }
    ]);
    try { await page.waitForFunction(() => gf_entry_files.size === 2, null, { timeout: 20000 }); }
    catch (error) {
      console.error('BROWSE DEBUG:', await page.evaluate(() => ({
        up: { state: gfMultiFileUploader.uploaders.gform_multifile_upload_1_2.state,
          files: gfMultiFileUploader.uploaders.gform_multifile_upload_1_2.files.map(file => ({ name: file.name, status: file.status })),
          settings: gfMultiFileUploader.uploaders.gform_multifile_upload_1_2.settings },
        entries: [...gf_entry_files], additions: gf_additions,
        cards: document.getElementById('gform_preview_1_2').innerHTML,
        previews: document.querySelector('.gf-heic-previews')?.innerHTML
      })));
      throw error;
    }
    const browsed = await page.evaluate(() => ({
      queue: gfMultiFileUploader.uploaders.gform_multifile_upload_1_2.files.map(file => file.name),
      additions: { ...gf_additions }, entries: gf_entry_files.size,
      rows: [...document.querySelectorAll('#gform_preview_1_2 .ginput_preview')].map(row => ({
        name: row.querySelector('.gform_filename')?.textContent,
        status: row.querySelector('.gf-heic-status')?.textContent,
        thumbnail: !!row.querySelector('.gf-heic-thumbnail'),
        nativeDelete: !!row.querySelector('.gform_delete')
      }))
    }));
    assert.deepEqual(browsed.queue.sort(), ['browsed.jpg', 'native.jpg']);
    assert.equal(browsed.additions['browsed.jpg'], 1, 'HEIC reaches native queue once');
    assert.equal(browsed.additions['native.jpg'], 1, 'JPEG reaches native queue once');
    assert.ok(browsed.rows.every(row => row.status === 'Uploaded' && row.nativeDelete));
    assert.ok(browsed.rows.some(row => row.name === 'browsed.jpg' && row.thumbnail));
    assert.ok(browsed.rows.some(row => row.name === 'native.jpg' && row.thumbnail));
    assert.ok(requests.some(body => body.includes('native.jpg') && body.includes(Buffer.from(jpegData))), 'original JPEG bytes reach upload endpoint');

    // Mixed drop includes a filename requiring sanitation plus an endpoint-rejected upload.
    await page.evaluate(({ heicBytes, jpgBytes }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(heicBytes)], '../bad<script>?drop.HEIC', { type: '' }));
      transfer.items.add(new File([new Uint8Array(jpgBytes)], 'upload-reject.jpg', { type: 'image/jpeg' }));
      const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer });
      document.getElementById('gform_multifile_upload_1_2').dispatchEvent(event);
    }, { heicBytes: heicData, jpgBytes: jpegData });
    const rejected = page.locator('.gf-heic-local').filter({hasText:'upload-reject.jpg'});
    await rejected.getByRole('button', {name:/Replace/}).waitFor();
    await page.waitForFunction(() => gf_entry_files.size === 3);
    assert.ok(await page.locator('#gform_preview_1_2 .gf-heic-card').count() === 3);
    assert.ok(await page.locator('#gform_preview_1_2 .gform_filename').allTextContents().then(names => names.every(name => !/[<>/?]/.test(name))));
    const failed = rejected.getByRole('button', {name:/Remove/});
    await failed.focus(); await failed.press('Enter');
    assert.equal(await rejected.count(), 0);

    // Convert and upload a safe recovered photo, then remove its uploaded entry with the keyboard.
    await page.locator('input[type=file]').last().setInputFiles({
      name: 'recovered.HEIC', mimeType: '', buffer: heic
    });
    await page.waitForFunction(() => gf_entry_files.size === 3, null, { timeout: 20000 });
    const recovered = page.locator('#gform_preview_1_2 .ginput_preview').filter({ hasText: 'recovered.jpg' });
    const removeUploaded = recovered.locator('.gf-heic-action[aria-label^="Remove "]');
    await removeUploaded.focus(); await removeUploaded.press('Enter');
    await page.waitForFunction(() => gf_entry_files.size === 3 && ![...document.querySelectorAll('#gform_preview_1_2 .ginput_preview')]
      .some(row => row.querySelector('.gform_filename')?.textContent === 'recovered.jpg'));
    assert.equal(await page.locator('#gform_browse_button_1_2').evaluate(el => el === document.activeElement), true,
      'deleting an uploaded entry returns focus to browse');

    // Invalid HEIC exercises conversion failure; a subsequent valid HEIC browse recovers.
    await page.locator('input[type=file]').last().setInputFiles({name:'broken.HEIC', mimeType:'', buffer:Buffer.from('not an image')});
    await page.waitForFunction(() => [...document.querySelectorAll('.gf-heic-local .gf-heic-status')]
      .some(status => status.textContent.includes('Could not convert')));
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', {name:'Replace broken.HEIC'}).press('Enter');
    await (await chooser).setFiles({
      name: 'recovered-again.HEIC', mimeType: '', buffer: heic
    });
    await page.waitForFunction(() => gf_entry_files.size === 4, null, { timeout: 20000 });
    assert.equal(await page.locator('.gf-heic-local').count(), 0, 'successful retry clears the prior conversion error');
    console.log('PASS: single-file conversion, real Plupload mixed browse/drop, failures/recovery, safe filenames, no duplicate handoffs, and keyboard removal/deletion.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
