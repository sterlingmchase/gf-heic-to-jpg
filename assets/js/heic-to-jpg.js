(() => {
    'use strict';
    const selector = '.gform_wrapper .ginput_container_fileupload input[type="file"]:not([multiple])';
    const suffix = /\.hei[cf]$/i;
    const decoderUrl = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    const notices = new WeakMap();
    const convertedPhotos = new WeakSet();

    const isHeic = file => suffix.test(file.name) || /^image\/hei[cf]$/i.test(file.type);

    async function convert(file) {
        // 0.0.4's shared worker can stop responding after a decode. Give each
        // file a fresh worker and tear it down even if the decoder fails or times out.
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.tabIndex = -1;
        frame.setAttribute('aria-hidden', 'true');
        document.body.append(frame);
        let timer;
        let jpeg;
        try {
            const realm = frame.contentWindow;
            const script = realm.document.createElement('script');
            script.src = decoderUrl;
            const decoded = new Promise((resolve, reject) => {
                script.addEventListener('load', () => {
                    Promise.resolve().then(() => realm.heic2any({
                        blob: new realm.Blob([file]), toType: 'image/jpeg', quality: 0.8
                    })).then(resolve, reject);
                }, {once: true});
                script.addEventListener('error', reject, {once: true});
                realm.document.head.append(script);
            });
            const result = await Promise.race([
                decoded,
                new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Decoder timed out')), 30000); })
            ]);
            jpeg = Array.isArray(result) ? result[0] : result;
            if (!(jpeg instanceof realm.Blob) || !jpeg.size || jpeg.type !== 'image/jpeg') {
                throw new Error('No JPEG was produced');
            }
        } finally {
            clearTimeout(timer);
            frame.contentWindow?.__heic2any__worker?.terminate();
            frame.remove();
        }
        // Don't let path separators, markup or secondary extensions into a generated upload name.
        const stem = Array.from(file.name.replace(suffix, '').replace(/[^\p{L}\p{N}_-]+/gu, '-')
            .replace(/^-+|-+$/g, '')).slice(0, 80).join('');
        return new File([jpeg], (stem || 'photo') + '.jpg', {type: 'image/jpeg'});
    }

    function notify(input, text, phase = '') {
        let notice = notices.get(input);
        if (!notice) {
            notice = document.createElement('span');
            notice.setAttribute('role', 'status');
            input.after(notice);
            notices.set(input, notice);
        }
        notice.textContent = text;
        notice.className = phase === 'done' ? 'gf-heic-checked' : phase === 'busy' ? 'gf-heic-busy' : '';
    }

    const pending = new WeakMap();
    function preparing(form) {
        for (const input of form.querySelectorAll(selector)) {
            if (pending.has(input) && pending.get(input) === input.files[0]) {
                notify(input, 'Conversion in progress. Submit again when the photo is ready.', 'busy');
                return true;
            }
        }
        for (const field of form.querySelectorAll(multiSelector)) {
            const state = context(field);
            if (state?.pending) {
                state.announcement.textContent = 'Preparing photos. Submit again when they are ready.';
                return true;
            }
        }
        return false;
    }

    function guardSubmit(event) {
        const form = event.target;
        if (form.matches?.('.gform_wrapper form') && preparing(form)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            const formId = form.id.replace(/^gform_/, '');
            if (/^\d+$/.test(formId)) window['gf_submitting_' + formId] = false;
            form.querySelectorAll('.gform_ajax_spinner').forEach(node => node.remove());
        }
    }
    document.addEventListener('submit', guardSubmit, true);

    // Delegation covers initial rendering and AJAX replacements without binding twice.
    document.addEventListener('change', async event => {
        const input = event.target;
        if (!input.matches?.(selector) || input.closest('.gform_fileupload_multifile')) return;
        const file = input.files[0];
        if (!file || !isHeic(file)) {
            pending.delete(input);
            if (notices.has(input)) notify(input, '');
            return;
        }
        event.stopImmediatePropagation();
        pending.set(input, file);
        input.setCustomValidity('Please wait while the photo is converted.');
        notify(input, 'Converting photo to JPEG…', 'busy');
        try {
            const jpeg = await convert(file);
            if (!input.isConnected || input.files[0] !== file) return;
            const transfer = new DataTransfer();
            transfer.items.add(jpeg);
            input.files = transfer.files;
            input.setCustomValidity('');
            input.dispatchEvent(new Event('change', {bubbles: true}));
            notify(input, 'Photo converted to JPEG.', 'done');
        } catch (error) {
            if (!input.isConnected || input.files[0] !== file) return;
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

    const multiSelector = '.gform_wrapper .gform_fileupload_multifile';
    const activeFields = new WeakMap();
    const uploaderFor = field => window.gfMultiFileUploader?.uploaders?.[field?.id];
    const configured = up => up?.settings?.gf_vars?.gf_heic_to_jpg === true;
    const element = value => typeof value === 'string' ? document.getElementById(value) : value?.nodeType ? value : value?.[0];
    function nativeFile(file) {
        // Plupload destroys the underlying mOxie file when Gravity Forms rejects/removes it.
        if (file?.getSource && !file.getSource()) return null;
        return file?.getNative?.();
    }
    const make = (tag, className, label = '') => {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = label;
        return node;
    };
    const button = (label, name, action) => {
        const node = make('button', 'gf-heic-action', label);
        node.type = 'button';
        node.setAttribute('aria-label', label + ' ' + name);
        node.addEventListener('click', action);
        return node;
    };

    function context(field, up = uploaderFor(field)) {
        if (!field?.matches(multiSelector) || !configured(up) || uploaderFor(field) !== up) return;
        const current = activeFields.get(field);
        if (current?.up === up) return current;
        const list = element(up.settings.filelist);
        const browse = element(up.settings.browse_button);
        if (!list || !browse || typeof up.bind !== 'function' || typeof up.addFile !== 'function') return;
        current?.auxiliary.remove();
        const auxiliary = make('div', 'gf-heic-previews');
        const announcement = make('div', 'gf-heic-announcement');
        announcement.setAttribute('role', 'status');
        auxiliary.append(announcement);
        list.before(auxiliary);
        const state = {field, up, list, browse, auxiliary, announcement, pending: 0, handoffs: new WeakMap(),
            accepted: new WeakSet(), uploaded: new WeakSet(), failures: new WeakSet(), canceled: new WeakSet(),
            tail: Promise.resolve()};
        activeFields.set(field, state);
        bindQueue(state);
        return state;
    }

    function focusBrowse(state) {
        if (!state.browse.disabled) state.browse.focus();
        else state.list.querySelector('button:not([disabled])')?.focus();
    }

    function localCard(state, name, message, failed = false, cancel) {
        const card = make('div', 'gf-heic-card gf-heic-local');
        const title = make('span', 'gf-heic-name', name);
        const status = make('span', 'gf-heic-status', message);
        status.setAttribute('role', 'status');
        status.setAttribute('aria-label', name);
        card.append(title, status);
        const remove = () => {
            if (state.replacement === card) state.replacement = null;
            card.remove();
            cancel?.();
            focusBrowse(state);
        };
        if (failed) {
            const replace = button('Replace', name, () => {
                state.replacement = card;
                const picker = state.field.querySelector('input[type="file"]');
                if (picker) picker.click();
                else state.browse.click();
            });
            replace.classList.add('gf-heic-replace');
            replace.disabled = state.browse.disabled;
            card.append(replace);
        }
        card.append(button(failed ? 'Remove' : 'Cancel', name, remove));
        state.auxiliary.append(card);
        return card;
    }

    function fail(state, file, message) {
        if (!file || state.failures.has(file) || state.canceled.has(file)) return;
        state.failures.add(file);
        const row = document.getElementById(file.id);
        // Wait for Gravity Forms to finish removing or clearing its in-progress row.
        queueMicrotask(() => {
            if (!state.field.isConnected) return;
            const hadFocus = row?.contains(document.activeElement);
            if (row && state.list.contains(row)) row.remove();
            const failure = localCard(state, file.name, message, true);
            state.announcement.textContent = file.name + '. ' + message;
            if (hadFocus) failure.querySelector('button:not([disabled])')?.focus();
        });
    }

    function setStatus(card, message) {
        const status = card.querySelector('.gf-heic-status');
        card.dataset.working = String(/^(Converting|Uploading|Processing)/.test(message));
        if (status && status.textContent !== message) status.textContent = message;
    }

    function addThumbnail(card, source, name = source?.name) {
        if (!(source instanceof Blob) || (!/\.jpe?g$/i.test(name) && source.type !== 'image/jpeg') ||
            card.querySelector('.gf-heic-thumbnail')) return;
        const image = make('img', 'gf-heic-thumbnail');
        image.alt = '';
        image.decoding = 'async';
        const url = URL.createObjectURL(source);
        image.addEventListener('load', () => URL.revokeObjectURL(url), {once: true});
        image.addEventListener('error', () => { URL.revokeObjectURL(url); image.remove(); }, {once: true});
        image.src = url;
        card.prepend(image);
    }

    function decorate(state, file, uploaded, source, restoreFocus) {
        const card = document.getElementById(file.id);
        if (!card || !state.list.contains(card) || state.failures.has(file)) return;
        card.classList.add('gf-heic-card');
        if (convertedPhotos.has(source)) convertedPhotos.add(file);
        if (convertedPhotos.has(file)) {
            if (!card.querySelector('.gf-heic-receipt')) {
                card.append(make('small', 'gf-heic-checked gf-heic-receipt', 'Converted to JPEG'));
            }
        }
        let status = card.querySelector('.gf-heic-status');
        if (!status) {
            status = make('span', 'gf-heic-status');
            status.setAttribute('role', 'status');
            status.setAttribute('aria-label', file.name);
            card.append(status);
        }
        setStatus(card, uploaded ? 'Uploaded' : file.percent >= 100 ? 'Processing upload…'
            : window.plupload?.UPLOADING != null && file.status === window.plupload.UPLOADING ? 'Uploading…' : 'Queued');
        addThumbnail(card, source, file.name);
        if (uploaded) {
            const nativeDelete = card.querySelector('.gform_delete, .gform_delete_file, button');
            const control = nativeDelete?.closest('button, a') || nativeDelete;
            if (control && control.tagName !== 'BUTTON') {
                control.hidden = true;
                const remove = button('Remove', file.name, () => { control.click(); focusBrowse(state); });
                card.append(remove);
                if (restoreFocus) remove.focus();
            } else if (control) {
                control.setAttribute('aria-label', 'Remove ' + file.name);
                control.addEventListener('click', () => queueMicrotask(() => focusBrowse(state)));
                if (restoreFocus) control.focus();
            }
        } else {
            // Keep GF's row ID and progress markup. Use a real button instead of legacy Cancel links.
            const control = card.querySelector('a[onclick], button');
            if (control) control.hidden = true;
            const cancel = button('Cancel', file.name, () => {
                state.canceled.add(file);
                // Plupload restarts only if the removed file was the active transfer.
                state.up.removeFile(file);
                card.remove();
                focusBrowse(state);
            });
            card.append(cancel);
        }
    }

    function resultStatus(result) {
        try { return JSON.parse(result.response).status; } catch { return undefined; }
    }

    function bindQueue(state) {
        const {up, list} = state;
        const settle = file => {
            const source = nativeFile(file);
            if (!source) return;
            state.handoffs.get(source)?.();
            state.handoffs.delete(source);
        };
        const row = file => {
            const card = document.getElementById(file.id);
            return list.contains(card) ? card : null;
        };
        up.bind('FilesAdded', (_, files) => {
            for (const file of files) {
                settle(file);
                if (state.accepted.has(file) || row(file)) continue;
                if (!up.getFile(file.id)) fail(state, file, 'Not added. Check the file limit and allowed types.');
            }
        });
        up.bind('FilesRemoved', (_, files) => files.forEach(settle));
        up.bind('BeforeUpload', (_, file) => {
            const card = row(file);
            if (card) setStatus(card, 'Uploading…');
        });
        up.bind('UploadProgress', (_, file) => {
            const card = row(file);
            if (card) setStatus(card, file.percent >= 100 ? 'Processing upload…' : 'Uploading…');
        });
        up.bind('Error', (_, error) => {
            settle(error.file);
            const message = error.code != null && error.code === window.plupload?.FILE_SIZE_ERROR ? 'File exceeds the upload size limit.'
                : error.code != null && error.code === window.plupload?.FILE_EXTENSION_ERROR ? 'This file type is not allowed.'
                : 'Upload failed. Check the field message or replace the file.';
            fail(state, error.file, message);
        });
        up.bind('ChunkUploaded', (_, file, result) => {
            if (resultStatus(result) === 'error') fail(state, file, 'Upload rejected. Check the field message or replace the file.');
        });
        up.bind('FileUploaded', (_, file, result) => {
            const status = resultStatus(result);
            if (status === 'error' || (status !== 'ok' && !state.uploaded.has(file))) {
                fail(state, file, 'Upload rejected. Check the field message or replace the file.');
            }
        });
    }

    // Observe the two GF markup hooks without replacing its HTML or entry/delete bookkeeping.
    let filtersRegistered = false;
    let submissionRegistered = false;
    function registerHooks() {
        if (!filtersRegistered && typeof window.gform?.addFilter === 'function') {
            filtersRegistered = true;
            const decorateAfterRender = (markup, file, up, uploaded) => {
                if (!configured(up)) return markup;
                const state = context(element(up.settings.container), up);
                if (state) {
                    state.accepted.add(file);
                    if (uploaded) state.uploaded.add(file);
                    const source = nativeFile(file);
                    const restoreFocus = uploaded && document.getElementById(file.id)?.contains(document.activeElement);
                    queueMicrotask(() => decorate(state, file, uploaded, source, restoreFocus));
                }
                return markup;
            };
            window.gform.addFilter('gform_file_upload_status_markup',
                (markup, file, size, strings, remove, up) => decorateAfterRender(markup, file, up, false));
            window.gform.addFilter('gform_file_upload_markup',
                (markup, file, up) => decorateAfterRender(markup, file, up, true));
        }
        if (!submissionRegistered && typeof window.gform?.utils?.addAsyncFilter === 'function') {
            submissionRegistered = true;
            window.gform.utils.addAsyncFilter('gform/submission/pre_submission', async data => {
                const form = data.form?.[0] || data.form;
                if (form?.querySelectorAll && preparing(form)) data.abort = true;
                return data;
            });
        }
    }

    function collect(event, field, files) {
        registerHooks();
        const state = context(field);
        if (!state || !files.length) return;
        if (event.type === 'drop' && !element(state.up.settings.drop_element)?.contains(event.target)) return;
        if (event.type === 'change') {
            if (!element(state.up.settings.container)?.contains(event.target)) return;
            state.replacement?.remove();
            state.replacement = null;
        }
        // JPEG-only (and unrelated file) selections are handled directly by the native uploader.
        if (!files.some(isHeic)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'change') event.target.value = '';
        if (state.browse.disabled) {
            files.forEach(file => fail(state, file, 'Not added. The file picker is unavailable.'));
            return;
        }
        const batch = files.map(file => {
            const needsConversion = isHeic(file);
            let cancel;
            const canceled = new Promise(resolve => { cancel = resolve; });
            const card = localCard(state, file.name, needsConversion ? 'Waiting to convert…' : 'Waiting for batch…',
                false, cancel);
            if (!needsConversion) addThumbnail(card, file);
            return {file, card, needsConversion, canceled};
        });
        const clearCard = card => {
            const restoreFocus = card.contains(document.activeElement);
            card.remove();
            if (restoreFocus) focusBrowse(state);
        };
        state.pending++;
        state.tail = state.tail.then(async () => {
            try {
                const prepared = [];
                for (const {file, card, needsConversion, canceled} of batch) {
                    if (!field.isConnected || uploaderFor(field) !== state.up) return;
                    if (!card.isConnected) continue;
                    if (!needsConversion) {
                        prepared.push({file, card});
                        continue;
                    }
                    const limit = window.plupload?.parseSize?.(state.up.settings.filters?.max_file_size || '0');
                    if (limit > 0 && file.size > limit) {
                        fail(state, file, 'Original photo is too large. Not converted or uploaded. Choose a smaller photo.');
                        clearCard(card);
                        continue;
                    }
                    setStatus(card, 'Converting to JPEG…');
                    try {
                        const jpeg = await Promise.race([convert(file), canceled]);
                        if (jpeg && card.isConnected) {
                            addThumbnail(card, jpeg);
                            convertedPhotos.add(jpeg);
                            setStatus(card, 'Converted to JPEG');
                            card.querySelector('.gf-heic-status').classList.add('gf-heic-checked');
                            prepared.push({file: jpeg, card});
                        }
                    } catch {
                        if (card.isConnected) fail(state, file, 'Could not convert to JPEG. Select a replacement.');
                        clearCard(card);
                    }
                }
                const ready = prepared.filter(({card}) => card.isConnected).map(({file}) => file);
                batch.forEach(({card}) => clearCard(card));
                if (!field.isConnected || !ready.length || uploaderFor(field) !== state.up) return;
                if (state.browse.disabled) {
                    ready.forEach(file => fail(state, file, 'Not added. The file picker is unavailable.'));
                    return;
                }
                // One handoff, through Plupload's regular filters and GF's regular FilesAdded handler.
                // Keep submission blocked until that async validation has reached the native queue.
                const settled = ready.map(file => new Promise(resolve => state.handoffs.set(file, resolve)));
                let timer;
                try {
                    state.up.addFile(ready);
                    await Promise.race([Promise.all(settled), new Promise(resolve => { timer = setTimeout(resolve, 5000); })]);
                } finally {
                    clearTimeout(timer);
                    ready.forEach(file => state.handoffs.delete(file));
                }
            } catch {
                state.announcement.textContent = 'Could not add these files. Select them again.';
            } finally {
                batch.forEach(({card}) => clearCard(card));
                state.pending--;
                if (!state.pending && state.announcement.textContent.startsWith('Preparing photos.')) {
                    state.announcement.textContent = 'Photo preparation finished.';
                }
            }
        });
    }

    document.addEventListener('change', event => {
        if (!event.target.matches?.('input[type="file"]')) return;
        const field = event.target.closest(multiSelector);
        if (field) collect(event, field, Array.from(event.target.files));
    }, true);
    document.addEventListener('cancel', event => {
        if (!event.target.matches?.('input[type="file"]')) return;
        const state = context(event.target.closest(multiSelector));
        if (state) state.replacement = null;
    }, true);
    document.addEventListener('drop', event => {
        const field = event.target.closest?.(multiSelector);
        if (field && event.dataTransfer) collect(event, field, Array.from(event.dataTransfer.files));
    }, true);

    function refreshFields() {
        registerHooks();
        for (const field of document.querySelectorAll(multiSelector)) {
            const state = context(field);
            if (!state) continue;
            // Only widen the HTML picker hint. Native MIME/extension filters stay unchanged.
            field.querySelectorAll('input[type="file"][accept]').forEach(input => {
                const accept = input.accept.split(',').map(value => value.trim().toLowerCase());
                if (input.accept && !accept.includes('.heic')) input.accept += ',.heic,.heif,image/heic,image/heif';
            });
            state.auxiliary.querySelectorAll('.gf-heic-replace').forEach(control => {
                if (control.disabled !== state.browse.disabled) control.disabled = state.browse.disabled;
            });
        }
    }
    // Plupload's transparent native picker must follow its button when the viewport resizes.
    let resizeFrame;
    window.addEventListener('resize', () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => document.querySelectorAll(multiSelector).forEach(field => {
            const up = uploaderFor(field);
            if (configured(up)) up.refresh?.();
        }));
    });
    registerHooks();
    document.addEventListener('gform/theme/scripts_loaded', registerHooks);
    document.addEventListener('gform/post_render', refreshFields);
    if (typeof window.jQuery === 'function') {
        // Legacy GF multipage forms can trigger a jQuery-only submit.
        window.jQuery(document).on('gform_post_render.gfHeic', refreshFields)
            .on('submit.gfHeic', '.gform_wrapper form', guardSubmit);
    }
    new MutationObserver(refreshFields).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['disabled']
    });
    refreshFields();
})();
