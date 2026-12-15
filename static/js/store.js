/**
 * SignBridge Pro — Local Store (localStorage wrapper)
 * All user data lives in the browser. Server-side accounts / storage are NOT
 * part of the current backend — everything here is honest, local-only state.
 */
(function () {
    const NS = 'signbridge.pro.';
    const DEFAULTS = {
        session: { loggedIn: false, user: null },
        settings: {
            confidenceThreshold: 0.7,
            letterCooldown: 1500,
            showSkeleton: true,
            autoSpeak: false,
            theme: 'dark',             // dark (default) | light
            videoBg: true,
            videoOpacity: 0.30,
            videoBlur: false,
            fontSize: 'normal',        // normal | large | xlarge
            highContrast: false,
            reducedMotion: false,
            speechRate: 0.9,
            speechVoice: '',
            historyEnabled: true
        },
        favorites: [],                 // [{type:'letter'|'phrase'|'sentence', id, savedAt}]
        history: [],                   // [{id, text, source, mode, createdAt, letters?}]
        onboardingDone: false,
        progress: { alphabetViewed: [], numbersViewed: [], lessonsDone: [], phrasesLearned: [] }
    };

    function read(key) {
        try {
            const raw = localStorage.getItem(NS + key);
            if (raw === null) return null;
            return JSON.parse(raw);
        } catch (e) { return null; }
    }
    function write(key, value) {
        try { localStorage.setItem(NS + key, JSON.stringify(value)); return true; }
        catch (e) { return false; }
    }

    const Store = {
        get(key) {
            const saved = read(key);
            const base = DEFAULTS[key];
            if (saved === null) return base ? JSON.parse(JSON.stringify(base)) : null;
            if (base && typeof base === 'object' && !Array.isArray(base)) {
                return Object.assign({}, JSON.parse(JSON.stringify(base)), saved);
            }
            return saved;
        },
        set(key, value) { return write(key, value); },
        update(key, patch) {
            const cur = Store.get(key) || {};
            const next = Object.assign({}, cur, patch);
            write(key, next);
            return next;
        },

        /* ---- session ---- */
        getUser() { return Store.get('session').user; },
        isLoggedIn() { return !!Store.get('session').loggedIn; },
        login(user) { Store.update('session', { loggedIn: true, user }); },
        logout() { Store.update('session', { loggedIn: false, user: null }); },
        register(name, email, password) {
            // Local demo accounts registry (browser only, plainly labeled in UI)
            const accounts = read('accounts') || [];
            if (accounts.some(a => a.email.toLowerCase() === email.toLowerCase())) {
                return { ok: false, error: 'An account with this email already exists on this device.' };
            }
            accounts.push({ name, email, password: password || '', createdAt: Date.now() });
            write('accounts', accounts);
            return { ok: true };
        },
        findAccount(email) {
            const accounts = read('accounts') || [];
            return accounts.find(a => a.email.toLowerCase() === String(email).toLowerCase()) || null;
        },

        /* ---- favorites ---- */
        favKey(type, id) { return type + ':' + id; },
        isFavorite(type, id) {
            return Store.get('favorites').some(f => f.type === type && f.id === id);
        },
        toggleFavorite(type, id, meta) {
            let favs = Store.get('favorites');
            const k = Store.favKey(type, id);
            const exists = favs.some(f => f.type === type && f.id === id);
            if (exists) {
                favs = favs.filter(f => !(f.type === type && f.id === id));
                Store.set('favorites', favs);
                return { added: false };
            }
            favs.push({ type, id, meta: meta || {}, savedAt: Date.now() });
            Store.set('favorites', favs);
            return { added: true };
        },

        /* ---- history ---- */
        addHistory(entry) {
            if (!Store.get('settings').historyEnabled) return;
            const h = Store.get('history');
            h.unshift(Object.assign({ id: 'h' + Date.now() + Math.random().toString(36).slice(2, 6), createdAt: Date.now() }, entry));
            if (h.length > 200) h.length = 200;
            Store.set('history', h);
        },
        clearHistory() { Store.set('history', []); },
        removeHistory(id) {
            Store.set('history', Store.get('history').filter(x => x.id !== id));
        },

        /* ---- progress ---- */
        markAlphabetViewed(letter) {
            const p = Store.get('progress');
            if (!p.alphabetViewed.includes(letter)) {
                p.alphabetViewed.push(letter);
                Store.set('progress', p);
            }
        },
        markNumberViewed(n) {
            const p = Store.get('progress');
            if (!p.numbersViewed.includes(n)) {
                p.numbersViewed.push(n);
                Store.set('progress', p);
            }
        },
        markPhraseLearned(id) {
            const p = Store.get('progress');
            if (!p.phrasesLearned.includes(id)) {
                p.phrasesLearned.push(id);
                Store.set('progress', p);
            }
        },
        markLessonDone(id) {
            const p = Store.get('progress');
            if (!p.lessonsDone.includes(id)) {
                p.lessonsDone.push(id);
                Store.set('progress', p);
            }
        }
    };

    window.SBStore = Store;
})();
