/**
 * SignBridge Pro — boot guard.
 *
 * The app server sleeps when idle, so a first load can take up to a minute.
 * The overlay is part of the HTML (it renders as soon as the page arrives),
 * this script probes the API, keeps the user informed, retries by itself and
 * never leaves a frozen page behind.
 */
(function () {
    const overlay = document.getElementById('bootOverlay');
    if (!overlay) return;

    const bar = document.getElementById('bootBar');
    const status = document.getElementById('bootStatus');
    const retry = document.getElementById('bootRetry');
    let isArabic = false;
    try { isArabic = localStorage.getItem('signbridge.pro.lang') === 'ar'; } catch (e) { isArabic = false; }
    const say = (en, ar) => (isArabic ? ar : en);
    const started = Date.now();
    const LIMIT_MS = 90000;
    let attempts = 0;
    let done = false;
    let timer = null;

    const setBar = (p) => { if (bar) bar.style.width = Math.min(100, Math.round(p)) + '%'; };

    function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        setBar(100);
        if (status) status.textContent = say('Ready', 'جاهز');
        overlay.classList.add('boot-done');
        setTimeout(() => overlay.remove(), 420);
        document.dispatchEvent(new CustomEvent('sb:ready'));
    }

    function giveUp() {
        clearTimeout(timer);
        if (status) status.textContent = say('The server is still waking. You can retry, or carry on and the page will try again by itself.',
            'السيرفر لسه بيصحى. جرّب تاني، أو كمّل والصفحة هتعيد المحاولة لوحدها.');
        if (retry) retry.hidden = false;
    }

    async function probe() {
        const ctl = new AbortController();
        const kill = setTimeout(() => ctl.abort(), 6000);
        try {
            const res = await fetch('/api/health', { signal: ctl.signal, cache: 'no-store' });
            clearTimeout(kill);
            return res.ok;
        } catch (e) {
            clearTimeout(kill);
            return false;
        }
    }

    async function run() {
        attempts += 1;
        const elapsed = Math.round((Date.now() - started) / 1000);
        setBar(Math.min(88, 10 + elapsed * 1.5));
        if (status && attempts > 1) status.textContent = say(`Waking the server… ${elapsed}s`, `جارٍ إيقاظ السيرفر… ${elapsed} ثانية`);

        if (await probe()) { finish(); return; }

        if (Date.now() - started > LIMIT_MS) { giveUp(); return; }
        timer = setTimeout(run, 2500);
    }

    retry?.addEventListener('click', () => {
        retry.hidden = true;
        if (status) status.textContent = say('Trying again…', 'بنحاول تاني…');
        run();
    });

    /* Never trap the user behind the overlay, whatever happens above. */
    setTimeout(() => { if (!done) { overlay.classList.add('boot-done'); setTimeout(() => overlay.remove(), 400); } }, LIMIT_MS + 15000);

    run();
})();
