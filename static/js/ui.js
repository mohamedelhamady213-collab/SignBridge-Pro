/**
 * SignBridge Pro — UI toolkit: toasts, modals, dialogs, favorites, speech, misc.
 */
(function () {
    const SB = window.SB = window.SB || {};
    const Store = window.SBStore;

    /* ---- Toasts ---- */
    function toastHost() {
        let host = document.getElementById('toastContainer');
        if (!host) {
            host = document.createElement('div');
            host.id = 'toastContainer';
            host.className = 'toast-container';
            document.body.appendChild(host);
        }
        return host;
    }
    const TOAST_ICONS = { success: 'checkCircle', error: 'alertCircle', warning: 'alertTriangle', info: 'info' };
    SB.toast = function (message, type = 'info', ms = 3200) {
        const host = toastHost();
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.setAttribute('role', 'status');
        el.innerHTML = `${SB.icon(TOAST_ICONS[type] || 'info', 'toast-icon')}<span>${message}</span>`;
        host.appendChild(el);
        setTimeout(() => {
            el.classList.add('hide');
            setTimeout(() => el.remove(), 320);
        }, ms);
    };

    /* ---- Modals ---- */
    SB.openModal = function (html, opts = {}) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay active';
        overlay.innerHTML = `<div class="modal-glass ${opts.cls || ''}" role="dialog" aria-modal="true">${html}</div>`;
        document.body.appendChild(overlay);
        overlay.addEventListener('click', (e) => { if (e.target === overlay && !opts.static) SB.closeModal(overlay); });
        overlay.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => SB.closeModal(overlay)));
        document.addEventListener('keydown', function esc(e) {
            if (e.key === 'Escape') { SB.closeModal(overlay); document.removeEventListener('keydown', esc); }
        });
        return overlay;
    };
    SB.closeModal = function (overlay) {
        (overlay || document.querySelector('.modal-overlay.active'))?.remove();
    };
    SB.confirm = function (title, message, confirmLabel = 'Confirm', danger = false) {
        return new Promise((resolve) => {
            const overlay = SB.openModal(`
                <div class="modal-header">
                    <h3 class="modal-title">${SB.icon(danger ? 'alertTriangle' : 'help')} ${title}</h3>
                    <button class="btn-close" data-close aria-label="Close">&times;</button>
                </div>
                <div class="modal-body"><p style="margin:0">${message}</p></div>
                <div class="modal-footer">
                    <button class="btn btn-ghost" data-close>Cancel</button>
                    <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="sbConfirmYes">${confirmLabel}</button>
                </div>`, { cls: 'confirm-dialog' });
            overlay.querySelector('#sbConfirmYes').addEventListener('click', () => { SB.closeModal(overlay); resolve(true); });
            overlay.addEventListener('click', (e) => { if (e.target === overlay) resolve(false); });
            overlay.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => resolve(false)));
        });
    };



    /* ---- Locale-aware date formatting (Arabic interface -> ar-EG) ---- */
    SB.formatDate = function (value, opts) {
        const d = value instanceof Date ? value : new Date(value);
        if (isNaN(d.getTime())) return '';
        const ar = !!(SB.i18n && SB.i18n.lang === 'ar');
        try {
            return d.toLocaleString(ar ? 'ar-EG' : undefined, opts);
        } catch (e) {
            return d.toLocaleString();
        }
    };

    /* ---- Sign imagery ----
       Phrases and sentences get a real image of the sign instead of a
       placeholder icon: the phrase spelled with the verified A-Z handshape
       library. It is labelled as fingerspelling so nothing overclaims. */
    SB.signStrip = function (text, opts = {}) {
        const letters = String(text || '').toUpperCase().replace(/[^A-Z]/g, '').split('');
        if (!letters.length) return '';
        const max = opts.max || 14;
        const shown = letters.slice(0, max);
        const tiles = shown.map(L => `<span class="strip-letter"><img src="/static/assets/signs/asl/asl_${L}.png" alt="${L}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${L}'}))"></span>`).join('');
        const more = letters.length > max ? `<span class="strip-label">+${letters.length - max}</span>` : '';
        const label = opts.label === false ? '' : `<span class="strip-label">Fingerspelled</span>`;
        return `<div class="sign-strip${opts.compact ? ' compact' : ''}" aria-label="Fingerspelled ${text}">${tiles}${more}${label}</div>`;
    };

    /* ---- Favorites ---- */
    SB.favButtonHTML = function (type, id, cls = 'fav-star') {
        const on = Store.isFavorite(type, id);
        return `<button class="${cls}${on ? ' faved' : ''}" data-fav-type="${type}" data-fav-id="${id}"
            aria-pressed="${on}" aria-label="Save to favorites" title="Save to favorites">${SB.icon('star')}</button>`;
    };
    SB.bindFavorites = function (root = document) {
        root.querySelectorAll('[data-fav-type]').forEach(btn => {
            if (btn._sbFavBound) return;
            btn._sbFavBound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const type = btn.dataset.favType, id = btn.dataset.favId;
                const res = Store.toggleFavorite(type, id, { label: btn.dataset.favLabel || id });
                btn.classList.toggle('faved', res.added);
                btn.setAttribute('aria-pressed', res.added);
                SB.toast(res.added ? 'Saved to favorites ★' : 'Removed from favorites', res.added ? 'success' : 'info', 2200);
                document.dispatchEvent(new CustomEvent('sb:favorites-changed'));
            });
        });
    };

    /* ---- Tabs ---- */
    SB.bindTabs = function (root = document) {
        root.querySelectorAll('.tabs').forEach(tabs => {
            if (tabs._sbTabsBound) return;
            tabs._sbTabsBound = true;
            tabs.querySelectorAll('.tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const group = tabs.dataset.group || 'tabs';
                    tabs.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    document.querySelectorAll(`.tab-panel[data-group="${group}"]`).forEach(p => p.classList.remove('active'));
                    const panel = document.querySelector(`.tab-panel[data-group="${group}"][data-panel="${btn.dataset.tab}"]`);
                    if (panel) panel.classList.add('active');
                });
            });
        });
    };

    /* ---- Speech ---- */
    const synth = window.speechSynthesis;
    let voices = [];
    function loadVoices() { if (synth) voices = synth.getVoices(); }
    loadVoices();
    if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = loadVoices;

    SB.speak = function (text, opts = {}) {
        if (!synth) { SB.toast('Speech synthesis is not supported in this browser', 'error'); return null; }
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const settings = Store.get('settings');
        u.rate = opts.rate || parseFloat(settings.speechRate) || 0.9;
        u.pitch = 1; u.volume = 1;
        const wantLang = opts.lang || null;
        let preferred = null;
        if (wantLang) {
            const prefix = wantLang.split('-')[0].toLowerCase();
            preferred = voices.find(v => (v.lang || '').toLowerCase().startsWith(prefix)) || null;
            u.lang = wantLang;
        }
        if (!preferred) {
            preferred = voices.find(v => v.name === settings.speechVoice) ||
                voices.find(v => v.name.includes('Google US English')) ||
                voices.find(v => v.lang === 'en-US') || voices[0];
        }
        if (preferred) u.voice = preferred;
        if (typeof opts.onend === 'function') u.onend = opts.onend;
        if (typeof opts.onstart === 'function') u.onstart = opts.onstart;
        synth.speak(u);
        // Chrome pauses long utterances unless it is nudged after start.
        try { setTimeout(() => { if (synth.speaking) synth.resume(); }, 220); } catch (e) { /* ignore */ }
        return u;
    };

    SB.stopSpeaking = function () {
        if (!synth) return;
        try { synth.cancel(); } catch (e) { /* ignore */ }
    };
    SB.stopSpeaking = function () { if (synth) synth.cancel(); };
    SB.getVoices = () => voices;

    /* ---- Clipboard ---- */
    SB.copyText = async function (text, okMsg = 'Copied to clipboard') {
        if (!text) { SB.toast('Nothing to copy', 'warning'); return; }
        try {
            await navigator.clipboard.writeText(text);
            SB.toast(okMsg, 'success');
        } catch (e) {
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            SB.toast(okMsg, 'success');
        }
    };

    /* ---- Download helper ---- */
    SB.downloadFile = function (filename, content, mime = 'application/json') {
        const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 800);
        SB.toast(`Exported ${filename}`, 'success');
    };

    /* ---- Image fallback (never show broken images) ---- */
    SB.fallbackImage = function (img, kind = 'letter') {
        img.addEventListener('error', () => {
            const wrap = document.createElement('div');
            wrap.className = 'skeleton';
            wrap.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#0B1020;font-weight:800;font-size:2rem;';
            wrap.textContent = img.dataset.letter || '?';
            img.replaceWith(wrap);
        }, { once: true });
    };

    /* ---- Accessibility settings applier ---- */
    SB.applyAccessibility = function () {
        const s = Store.get('settings');
        document.body.classList.toggle('light-theme', s.theme === 'light');
        document.body.classList.toggle('font-large', s.fontSize === 'large');
        document.body.classList.toggle('font-xlarge', s.fontSize === 'xlarge');
        document.body.classList.toggle('high-contrast', !!s.highContrast);
        document.body.classList.toggle('reduced-motion', !!s.reducedMotion);
        document.documentElement.style.setProperty('--video-opacity', s.videoOpacity);
        document.documentElement.style.setProperty('--video-blur', s.videoBlur ? '8px' : '0px');
        const videos = document.querySelectorAll('.bg-video-wrap video');
        videos.forEach(v => { v.style.display = s.videoBg ? '' : 'none'; });
    };

    document.addEventListener('DOMContentLoaded', () => SB.applyAccessibility());
})();
