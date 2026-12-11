# Gravity Forms HEIC to JPG Converter

Converts HEIC/HEIF photos in the browser before submission through a **standard single-file Gravity Forms upload field**. The field must allow `jpg` as an output extension. The plugin does not change WordPress upload permissions or disable server-side file checks.

Activate the plugin alongside Gravity Forms. Use a browser with File and DataTransfer support. The decoder is loaded from jsDelivr; restrictive content security policies or unsupported HEIC encodings may prevent conversion. If a conversion fails, select a JPEG instead.

**Multi-file drag-and-drop fields are not supported**: their files enter a separate upload queue. Export the photo to JPEG before adding it to that queue. See issue #2.

## Changes in 1.0.3

- Recognize uppercase `.HEIC` and `.HEIF` and photos whose browser MIME type is empty.
- Handle initially rendered and dynamically replaced fields without duplicate event listeners.
- Only enqueue the pinned decoder on forms with a supported upload field. Remove global MIME overrides. Other uploads keep their normal validation.

License: GPLv2 or later.
