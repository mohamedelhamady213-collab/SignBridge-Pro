/**
 * SignBridge Pro — Text-to-Sign Studio
 * Converts text into a letter-by-letter sequence of REAL handshape images
 * (static/assets/signs/asl/asl_X.png) with playback controls, copy, TTS
 * and history saving. The original convert behavior (letters + spaces) is
 * preserved; visuals upgraded from emoji to the verified image library.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;

    const els = {
        textInput: document.getElementById('textInput'),
        convertBtn: document.getElementById('convertBtn'),
        clearTextBtn: document.getElementById('clearTextBtn'),
        speakTextBtn: document.getElementById('speakTextBtn'),
        signDisplay: document.getElementById('signDisplay'),
        playBtn: document.getElementById('playBtn'),
        pauseBtn: document.getElementById('pauseBtn'),
        copySeqBtn: document.getElementById('copySeqBtn'),
        saveSeqBtn: document.getElementById('saveSeqBtn'),
        playProgress: document.getElementById('playProgress'),
        playStatus: document.getElementById('playStatus'),
        charCount: document.getElementById('charCount'),
        presetRow: document.getElementById('presetRow')
    };

    const state = {
        sequence: [],       // [{char, img}]
        playIndex: 0,
        playing: false,
        timer: null,
        dir: 'ltr'          // direction the strip is laid out in, from the typed script
    };

    /* The handshape strip follows the script of what was typed: Latin reads
       left to right (H first on the left), Arabic keeps right to left. */
    const RTL_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    function scriptDirection(text) {
        return RTL_SCRIPT_RE.test(text) ? 'rtl' : 'ltr';
    }
    const STEP_MS = 650;

    /* char counter */
    els.textInput?.addEventListener('input', () => {
        const len = els.textInput.value.length;
        if (els.charCount) els.charCount.textContent = `${len} / 120 characters · letters and spaces only`;
    });

    /* presets */
    els.presetRow?.querySelectorAll('[data-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
            els.textInput.value = btn.dataset.preset;
            convert();
        });
    });

    function sanitize(text) {
        return text.toUpperCase().replace(/[^A-Z ]/g, '').slice(0, 40);
    }

    function buildSequence(text) {
        state.sequence = [];
        for (const char of text) {
            if (char === ' ') {
                state.sequence.push({ char: ' ', img: null });
            } else if (Data.SIGNS[char]) {
                state.sequence.push({ char, img: Data.IMG + 'asl_' + char + '.png' });
            }
        }
    }

    function renderSequence() {
        els.signDisplay.setAttribute('dir', state.dir);
        els.signDisplay.innerHTML = '';
        if (!state.sequence.length) {
            els.signDisplay.innerHTML = `<p style="color:var(--text-muted); width:100%; text-align:center; font-size:1rem; margin:0">
                No letters to display — try “HELLO”.</p>`;
            return;
        }
        state.sequence.forEach((item, idx) => {
            if (item.img) {
                const box = document.createElement('div');
                box.className = 'sign-box';
                box.dataset.idx = idx;
                box.innerHTML = `
                    <div class="sign-tile"><img src="${item.img}" alt="ASL handshape for ${item.char}" loading="lazy" data-letter="${item.char}"></div>
                    <div class="sign-letter">${item.char}</div>`;
                box.querySelector('img').addEventListener('error', function () {
                    this.replaceWith(Object.assign(document.createElement('div'), {
                        textContent: item.char,
                        style: 'font-weight:800;color:#0B1020;font-size:2.4rem;'
                    }));
                }, { once: true });
                els.signDisplay.appendChild(box);
            } else {
                const sp = document.createElement('div');
                sp.className = 'sign-space';
                sp.dataset.idx = idx;
                sp.innerHTML = '␣';
                els.signDisplay.appendChild(sp);
            }
        });
    }

    function highlight(idx) {
        els.signDisplay.querySelectorAll('.sign-box, .sign-space').forEach(el => {
            const on = parseInt(el.dataset.idx) === idx;
            el.style.outline = on ? '2px solid var(--cyan)' : '';
            el.style.outlineOffset = on ? '3px' : '';
        });
        if (idx >= 0) {
            els.signDisplay.querySelector(`[data-idx="${idx}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }

    function updateProgress() {
        const pct = state.sequence.length ? Math.round((state.playIndex / state.sequence.length) * 100) : 0;
        els.playProgress.style.width = pct + '%';
        if (state.playing) {
            els.playStatus.textContent = `Playing — letter ${Math.min(state.playIndex + 1, state.sequence.length)} of ${state.sequence.length}`;
        } else if (state.playIndex >= state.sequence.length && state.sequence.length) {
            els.playStatus.textContent = 'Playback complete — replay with ▶';
        } else {
            els.playStatus.textContent = 'Playback idle — convert some text first.';
        }
    }

    function playStep() {
        if (!state.playing) return;
        if (state.playIndex >= state.sequence.length) {
            pause();
            updateProgress();
            return;
        }
        highlight(state.playIndex);
        state.playIndex++;
        updateProgress();
        state.timer = setTimeout(playStep, STEP_MS);
    }

    function play() {
        if (!state.sequence.length) { SB.toast('Convert some text first', 'warning'); return; }
        if (state.playIndex >= state.sequence.length) state.playIndex = 0;
        state.playing = true;
        playStep();
    }
    function pause() {
        state.playing = false;
        clearTimeout(state.timer);
        updateProgress();
    }

    function convert() {
        const raw = els.textInput.value.trim();
        if (!raw) { SB.toast('Please enter text first', 'warning'); return; }
        const text = sanitize(raw);
        state.dir = scriptDirection(raw);
        if (!text) {
            /* Nothing convertible (Arabic, punctuation only): drop the previous
               strip so it never shows handshapes for text that isn't in the box. */
            pause();
            state.sequence = [];
            state.playIndex = 0;
            renderSequence();
            updateProgress();
            SB.toast('Please use letters A–Z and spaces only', 'warning');
            return;
        }
        pause();
        state.playIndex = 0;
        buildSequence(text);
        renderSequence();
        updateProgress();
        Store.markLessonDone('l-fingerspell');
        SB.toast(`Converted ${text.length} characters to handshapes`, 'success');
    }

    els.convertBtn?.addEventListener('click', convert);
    els.textInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            convert();
        }
    });
    els.clearTextBtn?.addEventListener('click', () => {
        els.textInput.value = '';
        pause();
        state.sequence = [];
        state.playIndex = 0;
        els.signDisplay.innerHTML = `<p style="color:var(--text-muted); width:100%; text-align:center; font-size:1rem; margin:0">
            Enter text above and click <strong>Convert to Sign</strong> to see the fingerspelled sequence</p>`;
        els.playProgress.style.width = '0';
        updateProgress();
    });
    els.speakTextBtn?.addEventListener('click', () => {
        const text = els.textInput.value.trim();
        if (!text) { SB.toast('Please enter text first', 'warning'); return; }
        SB.speak(text, { rate: Store.get('settings').speechRate });
    });
    els.playBtn?.addEventListener('click', play);
    els.pauseBtn?.addEventListener('click', pause);
    els.copySeqBtn?.addEventListener('click', () => {
        const text = sanitize(els.textInput.value || '');
        SB.copyText(text, 'Text copied to clipboard');
    });
    els.saveSeqBtn?.addEventListener('click', () => {
        const text = sanitize(els.textInput.value || '');
        if (!text) { SB.toast('Nothing to save yet', 'warning'); return; }
        Store.addHistory({ text, source: 'text-to-sign', mode: 'fingerspell' });
        SB.toast('Saved to Translation History', 'success');
    });

    /* deep link: ?text=... from phrases page */
    const params = new URLSearchParams(window.location.search);
    const prefill = params.get('text');
    if (prefill) {
        els.textInput.value = prefill.toUpperCase();
        convert();
    }
});
