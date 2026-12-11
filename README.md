# Gravity Forms HEIC to JPG Converter

Convert HEIC and HEIF photos to JPEG in the browser before uploading through Gravity Forms. Standard single-file fields still work. A standard **multi-file** field accepts mixed batches through its own **Select files** button or drop zone. HEIC/HEIF photos become `.jpg` files. Existing JPEGs and other files you allow pass through unchanged.

## Setup

Activate the plugin alongside Gravity Forms. If you restrict extensions, include `jpg` for converted photos and include `jpeg` if you also accept existing files with that extension. You do **not** need to allow `heic` or `heif` on the server. The plugin widens the browser's picker hint where appropriate, but does not modify the uploader's extension, size or count filters, upload URL, permissions, or entry data. The final file (after conversion, if any) is subject to the usual Gravity Forms and WordPress validation.

Multi-file cards show local image previews and actual conversion, queue, upload and failure states. Use **Cancel** during preparation or upload, **Remove** after upload, and **Replace** on a failed card to open the same native picker. A failed conversion doesn't stop the rest of the batch. Gravity Forms still decides which uploads are accepted and which files are included in the entry.

## Mixed uploads and photo previews

These 1440 × 900 screenshots show the standard multi-file field on WordPress 7.1.2 with Gravity Forms 3.2.3.1, using test photos.

**Converting on your device.** A slim bar moves while the browser makes the JPEG; it indicates activity, not a percentage. With reduced motion enabled, the bar stays still. If the original HEIC exceeds the multi-file field’s configured size limit, conversion stops before an upload starts. Gravity Forms still validates the resulting JPEG.

![A photo named Color-study.HEIC with a conversion bar beneath the Converting to JPEG label](docs/screenshots/converting.png)

**One bad photo doesn’t undo the batch.** `Color-study.HEIC` became `Color-study.jpg`, and `Gradient.jpg` uploaded as selected. Only the unreadable file needs attention. Choose **Replace** to pick another photo, or **Remove** to leave it out.

![Gravity Forms showing two uploaded photo thumbnails and Replace and Remove buttons for an unreadable HEIC](docs/screenshots/mixed-upload.png)

**Conversion and upload are separate.** The **✓ Converted to JPEG** label appears beneath the filename only for photos the browser converted. **Uploaded** means Gravity Forms accepted the file; it does not mean the form was submitted. The trash button removes that file without affecting the others.

![Three uploaded JPEG preview cards after the failed HEIC was replaced](docs/screenshots/recovered-upload.png)

**Saved-entry check:** In a separate test on this installation, we removed `Gradient.jpg`, submitted the form, and read the entry back through Gravity Forms. It contained only `Color-study.jpg` and `Replacement.jpg`.

## Limitations

- Multi-file support targets the standard Gravity Forms HTML5/Plupload uploader. Third-party upload replacements, folder drops in mixed batches and legacy upload runtimes are not covered.
- The pinned `heic2any` decoder is loaded from jsDelivr. Browser or content security policy restrictions and unsupported encodings may cause conversion to fail. Try an exported JPEG in that case. Multi-image containers use the first decoded image and conversion does not preserve original metadata.
- Thumbnails use local files from the current selection. After validation redisplay, page navigation or reload, existing uploads may revert to Gravity Forms' own file list without thumbnails.
- Gravity Forms' [Plupload settings](https://docs.gravityforms.com/gform_plupload_settings/), [upload status markup](https://docs.gravityforms.com/gform_file_upload_status_markup/) and [uploaded preview markup](https://docs.gravityforms.com/gform_file_upload_markup/) hooks are the integration points. The uploader lookup, controls and row structure also depend on its frontend implementation.

## Browser checks

Run from the repository root with Chromium, `playwright-core`, `heic2any@0.0.4`, a real HEIC fixture, and WordPress' bundled `moxie.js` and `plupload.js`.

```sh
NODE_PATH="$HOME/.cache/gf-heic-check/node_modules" \
CHROME=/usr/bin/chromium \
GF_PLUPLOAD_DIR="$HOME/Studio/mylocalsite/wp-includes/js/plupload" \
node tests/browser.cjs "$HOME/.cache/gf-heic-check/photo.HEIC"
```

The harness runs the real decoder and Plupload in Chromium against a simulated Gravity Forms frontend and upload endpoint. It does not run WordPress or the licensed Gravity Forms plugin. Before releasing, verify on staging with your installed Gravity Forms version and active theme. Browse and drop a mixed batch with a corrupt HEIC, replace it, verify native size/type/count rejections, and delete an uploaded file with the keyboard. Submit and check that the saved entry contains only the retained JPEGs. Repeat with single-file fields and any AJAX or multi-page forms you use.

License: GPLv2 or later.
