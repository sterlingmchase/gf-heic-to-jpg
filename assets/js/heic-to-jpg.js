(() => {
    'use strict';
    const selector = '.gform_wrapper .ginput_container_fileupload input[type="file"]:not([multiple])';
    const suffix = /\.hei[cf]$/i;
    const notices = new WeakMap();

    function notify(input, text) {
        let notice = notices.get(input);
        if (!notice) {
            notice = document.createElement('span');
            notice.setAttribute('role', 'status');
            input.after(notice);
            notices.set(input, notice);
        }
        notice.textContent = text;
    }

    const pending = new WeakMap();
    document.addEventListener('submit', event => {
        for (const input of event.target.querySelectorAll(selector)) {
            if (pending.has(input) && pending.get(input) === input.files[0]) {
                event.preventDefault();
                event.stopImmediatePropagation();
                notify(input, 'Conversion in progress. Submit again when the photo is ready.');
                return;
            }
        }
    }, true);

    // Delegation covers initial rendering and AJAX replacements without binding twice.
    document.addEventListener('change', async event => {
        const input = event.target;
        if (!input.matches?.(selector) || input.closest('.gform_fileupload_multifile')) return;
        const file = input.files[0];
        if (!file || !(suffix.test(file.name) || /^image\/hei[cf]$/i.test(file.type))) {
            if (notices.has(input)) notify(input, '');
            return;
        }
        event.stopImmediatePropagation();
        pending.set(input, file);
        input.setCustomValidity('Please wait while the photo is converted.');
        notify(input, 'Converting photo to JPEG…');
        try {
            const blob = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.8 });
            if (input.files[0] !== file) return;
            const transfer = new DataTransfer();
            transfer.items.add(new File([blob], file.name.replace(suffix, '') + '.jpg', {type: 'image/jpeg'}));
            input.files = transfer.files;
            input.setCustomValidity('');
            input.dispatchEvent(new Event('change', {bubbles: true}));
            notify(input, 'Photo converted to JPEG.');
        } catch (error) {
            if (input.files[0] !== file) return;
            input.value = '';
            input.setCustomValidity('');
            input.dispatchEvent(new Event('change', {bubbles: true}));
            notify(input, 'Could not convert this photo. Select a JPEG instead.');
        }
    }, true);

    // Clear our pending validity when the visitor replaces or clears a selection.
    document.addEventListener('input', event => {
        if (notices.has(event.target)) event.target.setCustomValidity('');
    }, true);
})();
