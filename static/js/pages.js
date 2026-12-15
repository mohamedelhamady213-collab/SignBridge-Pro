/**
 * SignBridge Pro — Page modules
 * settings / notifications / profile / accessibility / onboarding / help
 * Every control here works against the local Store and applies instantly.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;
    const page = window.SBPage;

    function bindToggle(el, key, apply) {
        if (!el) return;
        const sync = () => {
            el.classList.toggle('active', !!Store.get('settings')[key]);
            el.setAttribute('aria-checked', !!Store.get('settings')[key]);
        };
        sync();
        el.addEventListener('click', () => {
            const cur = Store.get('settings');
            Store.update('settings', { [key]: !cur[key] });
            sync();
            SB.applyAccessibility();
            if (apply) apply();
        });
    }
    function bindRange(el, valEl, key, format, apply) {
        if (!el) return;
        el.value = Store.get('settings')[key];
        valEl.textContent = format(Store.get('settings')[key]);
        el.addEventListener('input', () => {
            const v = parseFloat(el.value);
            Store.update('settings', { [key]: v });
            valEl.textContent = format(v);
            SB.applyAccessibility();
            if (apply) apply();
        });
    }
    function bindSelect(el, key, apply) {
        if (!el) return;
        el.value = Store.get('settings')[key];
        el.addEventListener('change', () => {
            Store.update('settings', { [key]: el.value });
            SB.applyAccessibility();
            if (apply) apply();
        });
    }

    /* ================= SETTINGS ================= */
    if (page === 'settings') {
        bindRange(document.getElementById('setThreshold'), document.getElementById('setThresholdVal'), 'confidenceThreshold', v => Math.round(v * 100) + '%');
        bindRange(document.getElementById('setCooldown'), document.getElementById('setCooldownVal'), 'letterCooldown', v => v + 'ms');
        bindToggle(document.getElementById('setSkeleton'), 'showSkeleton');
        bindToggle(document.getElementById('setAutoSpeak'), 'autoSpeak');
        bindToggle(document.getElementById('setHistory'), 'historyEnabled');
        bindToggle(document.getElementById('setVideoBg'), 'videoBg');
        bindSelect(document.getElementById('setTheme'), 'theme');
        bindRange(document.getElementById('setVideoOpacity'), document.getElementById('setVideoOpacityVal'), 'videoOpacity', v => Math.round(v * 100) + '%');
        bindToggle(document.getElementById('setVideoBlur'), 'videoBlur');
        bindSelect(document.getElementById('setFontSize'), 'fontSize');
        bindRange(document.getElementById('setSpeechRate'), document.getElementById('setSpeechRateVal'), 'speechRate', v => v.toFixed(2).replace(/0$/, '') + '×');

        // voice list
        const voiceSel = document.getElementById('setVoice');
        function fillVoices() {
            const voices = SB.getVoices();
            if (!voices.length) return;
            voiceSel.innerHTML = '<option value="">System default</option>' +
                voices.map(v => `<option value="${v.name}">${v.name} (${v.lang})</option>`).join('');
            voiceSel.value = Store.get('settings').speechVoice || '';
        }
        fillVoices();
        if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = fillVoices;
        voiceSel.addEventListener('change', () => Store.update('settings', { speechVoice: voiceSel.value }));

        document.getElementById('testSpeechBtn')?.addEventListener('click', () =>
            SB.speak('Hello! This is SignBridge Pro speaking.'));

        document.getElementById('resetAllSettings')?.addEventListener('click', async () => {
            const ok = await SB.confirm('Reset all settings?', 'All preferences return to their defaults. History and favorites are kept.', 'Reset settings');
            if (!ok) return;
            Store.set('settings', {
                confidenceThreshold: 0.7, letterCooldown: 1500, showSkeleton: true, autoSpeak: false,
                theme: 'dark', videoBg: true, videoOpacity: 0.30, videoBlur: false, fontSize: 'normal',
                highContrast: false, reducedMotion: false, speechRate: 0.9, speechVoice: '', historyEnabled: true
            });
            SB.applyAccessibility();
            SB.toast('All settings restored to defaults', 'success');
            setTimeout(() => window.location.reload(), 700);
        });
    }

    /* ================= NOTIFICATIONS ================= */
    if (page === 'notifications') {
        const listEl = document.getElementById('notifList');
        const emptyEl = document.getElementById('notifEmpty');
        let cat = 'all';

        function render() {
            const notes = Store.getNotifications().filter(n => cat === 'all' || n.category === cat);
            if (!notes.length) { listEl.innerHTML = ''; emptyEl.style.display = ''; return; }
            emptyEl.style.display = 'none';
            listEl.innerHTML = notes.map(n => `
                <div class="notif-item ${n.read ? '' : 'unread'}" data-id="${n.id}" tabindex="0" role="button">
                    <div class="notif-icon" style="${n.category === 'learning' ? 'background:rgba(139,92,246,0.14);color:#C4B5FD' : n.category === 'tips' ? 'background:rgba(245,158,11,0.14);color:#FCD34D' : ''}">
                        ${SB.icon(n.category === 'learning' ? 'graduation' : n.category === 'tips' ? 'lightbulb' : 'info')}</div>
                    <div style="flex:1">
                        <p class="notif-title">${n.title} <span class="badge badge-muted" style="font-size:0.62rem; margin-left:6px">${n.category}</span></p>
                        <p class="notif-meta"><span class="notif-body">${n.body}</span> · ${SB.formatDate(n.createdAt)}</p>
                    </div>
                    ${n.read ? '' : '<button class="btn btn-ghost btn-sm act-read" style="align-self:center">Mark read</button>'}
                </div>`).join('');
            listEl.querySelectorAll('.notif-item').forEach(item => {
                const mark = () => { Store.markNotificationRead(item.dataset.id); render(); };
                item.addEventListener('click', (e) => { if (!e.target.closest('.act-read')) mark(); });
                item.addEventListener('keydown', (e) => { if (e.key === 'Enter') mark(); });
                item.querySelector('.act-read')?.addEventListener('click', mark);
            });
        }
        document.getElementById('notifChips').querySelectorAll('.chip').forEach(chip => {
            chip.addEventListener('click', () => {
                cat = chip.dataset.cat;
                document.querySelectorAll('#notifChips .chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                render();
            });
        });
        document.getElementById('markAllBtn')?.addEventListener('click', () => {
            Store.markAllNotificationsRead();
            render();
            SB.toast('All notifications marked as read', 'success');
        });
        document.getElementById('clearAllBtn')?.addEventListener('click', async () => {
            const ok = await SB.confirm('Clear all notifications?', 'Removes every notification from this device.', 'Clear all', true);
            if (ok) { Store.clearNotifications(); render(); }
        });
        render();
    }

    /* ================= PROFILE ================= */
    if (page === 'profile') {
        const user = Store.getUser();
        const nameInput = document.getElementById('pfName');
        const emailInput = document.getElementById('pfEmail');
        if (user) {
            nameInput.value = user.name || '';
            emailInput.value = user.email || '';
        }
        function syncProfile() {
            const u = Store.getUser();
            document.getElementById('profileName').textContent = u ? u.name : 'Guest';
            document.getElementById('profileEmail').textContent = u ? u.email : 'Not signed in — using guest mode';
            document.getElementById('profileAvatar').textContent = (u ? u.name : 'S').trim().charAt(0).toUpperCase();
            document.getElementById('accSignedIn').textContent = u ? `${u.name} (local)` : 'Guest';
        }
        syncProfile();

        document.getElementById('profileForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const name = nameInput.value.trim() || 'Guest';
            const email = emailInput.value.trim();
            Store.login({ name, email: email || (user && user.email) || 'guest@local' });
            syncProfile();
            SB.toast('Profile saved locally', 'success');
        });

        const history = Store.get('history');
        const progress = Store.get('progress');
        document.getElementById('profTranslations').textContent = history.length;
        document.getElementById('profFavorites').textContent = Store.get('favorites').length;
        document.getElementById('profLetters').textContent = progress.alphabetViewed.length;
        document.getElementById('profPhrases').textContent = progress.phrasesLearned.length;
        document.getElementById('profPhrasesTotal').textContent = Data.PHRASES.length;

        document.getElementById('wipeDataBtn')?.addEventListener('click', async () => {
            const ok = await SB.confirm('Erase all local data?',
                'This removes your account, history, favorites, progress and settings from this browser. This cannot be undone.', 'Erase everything', true);
            if (!ok) return;
            Object.keys(localStorage).filter(k => k.startsWith('signbridge.pro.')).forEach(k => localStorage.removeItem(k));
            SB.toast('All local data erased', 'success');
            setTimeout(() => window.location.href = '/', 800);
        });
    }

    /* ================= ACCESSIBILITY ================= */
    if (page === 'accessibility') {
        const s = Store.get('settings');
        function syncChips() {
            const cur = Store.get('settings');
            document.querySelectorAll('[data-fs]').forEach(c => c.classList.toggle('active', c.dataset.fs === cur.fontSize));
        }
        document.querySelectorAll('[data-fs]').forEach(chip => {
            chip.addEventListener('click', () => {
                Store.update('settings', { fontSize: chip.dataset.fs });
                syncChips();
                SB.applyAccessibility();
            });
        });
        syncChips();
        bindToggle(document.getElementById('acHighContrast'), 'highContrast');
        bindToggle(document.getElementById('acReducedMotion'), 'reducedMotion');
        bindToggle(document.getElementById('acAutoSpeak'), 'autoSpeak');
        bindRange(document.getElementById('acSpeechRate'), document.getElementById('acSpeechRateVal'), 'speechRate', v => v.toFixed(2).replace(/0$/, '') + '×');
    }

    /* ================= ONBOARDING ================= */
    if (page === 'onboarding') {
        const steps = [
            { icon: 'hand', title: 'Welcome to SignBridge Pro', body: 'An AI-powered sign language translator and learning platform. This short tour shows you the four essentials — you can skip anytime.' },
            { icon: 'camera', title: 'The Live Translator', body: 'Start your camera, sign a letter and hold it steady for about a second. The CNN grades every frame; stable detections build your translation. Confidence, cooldown and skeleton display are adjustable in settings.' },
            { icon: 'cameraOff', title: 'Camera permissions', body: 'Your browser will ask for camera access — grant it to the site (padlock icon in the address bar). Best results: face a light source, plain background, hand 40–80 cm from the camera. Everything stays on your device.' },
            { icon: 'grid', title: 'Learn the alphabet', body: 'The Alphabet Explorer has all 26 letters with authentic handshape images, positioning guides and instructions. J and Z are movement letters with step-by-step motion paths. Star letters to save them to Favorites.' },
            { icon: 'text', title: 'Text-to-Sign & phrases', body: 'Type any text in the Studio to see it fingerspelled with real handshapes, or explore the Common Phrases library. Your progress, history and favorites are tracked locally as you go. Ready to begin?' }
        ];
        let idx = 0;
        const iconEl = document.getElementById('obIcon');
        const dotsEl = document.getElementById('obDots');
        iconEl.innerHTML = SB.icon(steps[0].icon);
        dotsEl.innerHTML = steps.map((_, i) => `<button class="dot-nav ${i === 0 ? 'active' : ''}" data-i="${i}" aria-label="Step ${i + 1}"></button>`).join('');

        function render() {
            const st = steps[idx];
            iconEl.innerHTML = SB.icon(st.icon);
            document.getElementById('obStepBadge').textContent = `Step ${idx + 1} of ${steps.length}`;
            document.getElementById('obTitle').textContent = st.title;
            document.getElementById('obBody').textContent = st.body;
            document.getElementById('obNext').textContent = idx === steps.length - 1 ? 'Start signing ✨' : 'Continue';
            dotsEl.querySelectorAll('.dot-nav').forEach((d, i) => d.classList.toggle('active', i === idx));
        }
        function finish() {
            Store.set('onboardingDone', true);
            SB.toast('Tour complete — enjoy the platform!', 'success');
            setTimeout(() => window.location.href = '/dashboard', 500);
        }
        document.getElementById('obNext').addEventListener('click', () => {
            if (idx === steps.length - 1) finish();
            else { idx++; render(); }
        });
        document.getElementById('obSkip').addEventListener('click', finish);
        dotsEl.querySelectorAll('.dot-nav').forEach(d => d.addEventListener('click', () => { idx = parseInt(d.dataset.i); render(); }));
        render();
    }

    /* ================= HELP ================= */
    if (page === 'help') {
        // FAQ accordion
        document.querySelectorAll('.faq-q').forEach(btn => {
            btn.addEventListener('click', () => btn.closest('.faq-item').classList.toggle('open'));
        });
        // Contact form → local mailto
        document.getElementById('supportForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('supName').value.trim() || 'A user';
            const email = document.getElementById('supEmail').value.trim() || 'not provided';
            const subject = document.getElementById('supSubject').value;
            const message = document.getElementById('supMessage').value.trim();
            if (!message) { SB.toast('Please write a message first', 'warning'); return; }
            const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${message}\n\n— sent from SignBridge Pro Help Center`);
            const mailto = `mailto:yousef.elgohary@signbridge.example?subject=${encodeURIComponent('[SignBridge Pro] ' + subject)}&body=${body}`;
            SB.toast('Opening your email client… (the platform itself sends nothing)', 'info', 3600);
            window.location.href = mailto;
        });
    }
});
