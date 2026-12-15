/**
 * SignBridge Pro — interface language layer (English / Arabic)
 *
 * Translates the interface only. The ASL recognition model is English/ASL
 * letters; an Arabic interface is a language of the UI, not a claim about what
 * the model recognises. Recognition language is handled separately in
 * translator.js.
 */
(function () {
    const SB = window.SB = window.SB || {};
    const AR = window.SB_AR || {};
    const AR_HTML = window.SB_AR_HTML || {};
    const STORAGE_KEY = 'signbridge.pro.lang';
    const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
    const SKIP_TAGS = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, KBD: 1, TEXTAREA: 0 };
    const SKIP_SELECTOR = '[data-no-i18n], .sign-tile, .letter-tile, .prediction-main, .asl-glyph';

    const norm = (s) => s.replace(/\s+/g, ' ').trim();

    const textOrig = new WeakMap();
    const attrOrig = new WeakMap();
    const htmlOrig = new WeakMap();

    let lang = 'en';
    try { lang = localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en'; } catch (e) { lang = 'en'; }

    let INDEX = null;
    function buildIndex() {
        INDEX = {};
        Object.keys(AR).forEach((key) => {
            const k = norm(key);
            if (!(k in INDEX)) INDEX[k] = AR[key];
        });
    }

    function lookup(key) {
        if (!key || key.length < 2) return null;
        if (!INDEX) buildIndex();
        return Object.prototype.hasOwnProperty.call(INDEX, key) ? INDEX[key] : null;
    }

    function translateTextNode(node) {
        const raw = node.nodeValue;
        if (!raw || !raw.trim()) return;
        if (!textOrig.has(node)) textOrig.set(node, raw);
        const original = textOrig.get(node);
        const hit = lookup(norm(original));
        if (!hit) return;
        const lead = original.match(/^\s*/)[0];
        const tail = original.match(/\s*$/)[0];
        const next = lead + hit + tail;
        if (node.nodeValue !== next) node.nodeValue = next;
    }

    function restoreTextNode(node) {
        if (!textOrig.has(node)) return;
        const original = textOrig.get(node);
        if (node.nodeValue !== original) node.nodeValue = original;
    }

    function translateElement(el) {
        if (el.nodeType !== 1) return;
        if (SKIP_TAGS[el.tagName]) return;
        if (el.closest && el.closest(SKIP_SELECTOR)) return;

        ATTRS.forEach((attr) => {
            const value = el.getAttribute(attr);
            if (!value || !value.trim()) return;
            let store = attrOrig.get(el);
            if (!store) { store = {}; attrOrig.set(el, store); }
            if (!(attr in store)) store[attr] = value;
            const hit = lookup(norm(store[attr]));
            if (hit && el.getAttribute(attr) !== hit) el.setAttribute(attr, hit);
        });

        if (el.tagName === 'INPUT' && el.type === 'submit' && el.value) {
            let store = attrOrig.get(el);
            if (!store) { store = {}; attrOrig.set(el, store); }
            if (!('value' in store)) store.value = el.value;
            const hit = lookup(norm(store.value));
            if (hit) el.value = hit;
        }
    }

    function restoreElement(el) {
        if (el.nodeType !== 1) return;
        const store = attrOrig.get(el);
        if (store) {
            Object.keys(store).forEach((attr) => {
                if (attr === 'value') { el.value = store.value; return; }
                if (el.getAttribute(attr) !== store[attr]) el.setAttribute(attr, store[attr]);
            });
        }
    }

    function eachTextNode(root, fn) {
        if (!root) return;
        if (root.nodeType === 3) { fn(root); return; }
        if (root.nodeType !== 1 && root.nodeType !== 9) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent) return NodeFilter.FILTER_REJECT;
                if (SKIP_TAGS[parent.tagName]) return NodeFilter.FILTER_REJECT;
                if (parent.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
                if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(fn);
    }

    /* ---- whole-block translations that contain inline markup ---- */
    function applyHtmlBlocks(root, mode) {
        if (!root.querySelectorAll) return;
        root.querySelectorAll('[data-i18n-html]').forEach((el) => {
            const key = el.getAttribute('data-i18n-html');
            if (!htmlOrig.has(el)) htmlOrig.set(el, el.innerHTML);
            if (mode === 'ar' && AR_HTML[key]) {
                if (el.innerHTML !== AR_HTML[key]) el.innerHTML = AR_HTML[key];
            } else if (mode === 'en') {
                const original = htmlOrig.get(el);
                if (original !== undefined && el.innerHTML !== original) el.innerHTML = original;
            }
        });
    }

    function applyTo(root) {
        if (lang === 'ar') {
            eachTextNode(root, translateTextNode);
            const els = root.querySelectorAll ? root.querySelectorAll('*') : [];
            els.forEach(translateElement);
            applyHtmlBlocks(root, 'ar');
        } else {
            eachTextNode(root, restoreTextNode);
            const els = root.querySelectorAll ? root.querySelectorAll('*') : [];
            els.forEach(restoreElement);
            applyHtmlBlocks(root, 'en');
        }
    }

    /* ---- dynamic content ---- */
    let observer = null;
    function startObserver() {
        if (observer || typeof MutationObserver === 'undefined') return;
        observer = new MutationObserver((records) => {
            records.forEach((record) => {
                if (record.type === 'childList') {
                    record.addedNodes.forEach((node) => {
                        if (node.nodeType === 3) { if (lang === 'ar') translateTextNode(node); }
                        else if (node.nodeType === 1) applyTo(node);
                    });
                } else if (record.type === 'characterData') {
                    const node = record.target;
                    if (lang === 'ar') {
                        const stored = textOrig.get(node);
                        if (stored !== undefined) {
                            // Our own translation firing the observer: ignore it.
                            const hit = lookup(norm(stored));
                            const lead = stored.match(/^\s*/)[0];
                            const tail = stored.match(/\s*$/)[0];
                            if (node.nodeValue === stored || (hit && node.nodeValue === lead + hit + tail)) return;
                        }
                        textOrig.delete(node);
                        translateTextNode(node);
                    }
                } else if (record.type === 'attributes') {
                    const el = record.target;
                    const attr = record.attributeName;
                    if (ATTRS.indexOf(attr) === -1) return;
                    if (lang === 'ar') {
                        const store = attrOrig.get(el);
                        const stored = store && store[attr];
                        if (stored !== undefined && el.getAttribute(attr) === stored) return;
                        if (store) delete store[attr];
                        translateElement(el);
                    }
                }
            });
        });
        observer.observe(document.documentElement, {
            childList: true, subtree: true, characterData: true,
            attributes: true, attributeFilter: ATTRS
        });
    }

    /* ---- document-level bits ---- */
    const titleOrig = document.title;
    const metaDesc = document.querySelector('meta[name="description"]');
    const metaOrig = metaDesc ? metaDesc.getAttribute('content') : null;

    function applyDocument() {
        const html = document.documentElement;
        html.setAttribute('lang', lang === 'ar' ? 'ar' : 'en');
        html.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        html.classList.toggle('lang-ar', lang === 'ar');
        const titleHit = lookup(norm(titleOrig));
        document.title = lang === 'ar' && titleHit ? titleHit : titleOrig;
        if (metaDesc && metaOrig) {
            const hit = lookup(norm(metaOrig));
            metaDesc.setAttribute('content', lang === 'ar' && hit ? hit : metaOrig);
        }
        document.querySelectorAll('[data-lang]').forEach((btn) => {
            const on = btn.getAttribute('data-lang') === lang;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    function setLang(next, opts) {
        lang = next === 'ar' ? 'ar' : 'en';
        try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* private mode */ }
        applyTo(document.body);
        applyDocument();
        if (!opts || !opts.silent) {
            const msg = lang === 'ar' ? 'تم تغيير لغة الواجهة إلى العربية' : 'Interface language set to English';
            if (SB.toast) SB.toast(msg, 'info', 2200);
        }
        document.dispatchEvent(new CustomEvent('sb:langchange', { detail: { lang } }));
    }

    SB.i18n = {
        get lang() { return lang; },
        setLang,
        t(key, fallback) {
            const hit = lookup(norm(key || ''));
            return hit || fallback || key;
        }
    };

    function bindSwitches() {
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-lang]');
            if (!btn) return;
            const next = btn.getAttribute('data-lang');
            if (next === lang) return;
            setLang(next);
        });
    }

    function init() {
        applyTo(document.body);
        applyDocument();
        startObserver();
        bindSwitches();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
