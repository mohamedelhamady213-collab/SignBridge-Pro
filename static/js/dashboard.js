/**
 * SignBridge Pro — Dashboard
 * Stats derive ONLY from real local data (history, favorites, progress).
 * System status polls the original backend endpoints.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;

    /* Welcome */
    const user = Store.getUser();
    const title = document.getElementById('welcomeTitle');
    if (title && user) title.textContent = `Welcome back, ${user.name.split(' ')[0]}!`;
    else if (title) title.textContent = 'Welcome to SignBridge Pro';

    /* Stats from real local data */
    const history = Store.get('history');
    const favorites = Store.get('favorites');
    const progress = Store.get('progress');
    document.getElementById('statTranslations').textContent = history.length;
    document.getElementById('statFavorites').textContent = favorites.length;
    document.getElementById('statLetters').textContent = progress.alphabetViewed.length;
    document.getElementById('statPhrases').textContent = progress.phrasesLearned.length;
    document.getElementById('statPhrasesTotal').textContent = Data.PHRASES.length;

    /* Recent translations */
    const recent = document.getElementById('recentTranslations');
    if (recent) {
        if (!history.length) {
            recent.innerHTML = `<div class="empty-state" style="padding:26px 12px">
                <div class="empty-icon">${SB.icon('history')}</div>
                <h3 style="font-size:1rem">No translations yet</h3>
                <p style="margin:0 0 14px">Start the live translator and your detected signs will appear here.</p>
                <a class="btn btn-primary btn-sm" href="/translator">Open Live Translator</a>
            </div>`;
        } else {
            recent.innerHTML = history.slice(0, 6).map(h => `
                <div class="history-row">
                    <div class="h-icon">${SB.icon(h.source === 'text-to-sign' ? 'text' : 'camera')}</div>
                    <div class="h-text">
                        <div class="h-title">${h.text || '(empty)'}</div>
                        <div class="h-meta"><span>${h.source === 'text-to-sign' ? 'Text-to-Sign' : 'Live Translator'}</span> · ${SB.formatDate(h.createdAt)}</div>
                    </div>
                    <span class="badge badge-muted">${(h.text || '').length} chars</span>
                </div>`).join('');
        }
    }

    /* System status */
    fetch('/api/status').then(r => r.json()).then(d => {
        const el = document.getElementById('statusModel');
        if (d.model_loaded) {
            el.className = 'badge badge-green';
            el.innerHTML = '<span class="dot pulse"></span> Online (CNN)';
        } else {
            el.className = 'badge badge-amber';
            el.innerHTML = '<span class="dot"></span> Demo mode';
        }
        const api = document.getElementById('statusApi');
        api.className = 'badge badge-green';
        api.innerHTML = '<span class="dot pulse"></span> Connected';
    }).catch(() => {
        const el = document.getElementById('statusModel');
        el.className = 'badge badge-red'; el.textContent = 'Offline';
        const api = document.getElementById('statusApi');
        api.className = 'badge badge-red'; api.textContent = 'Offline';
    });
    if ('speechSynthesis' in window) {
        const el = document.getElementById('statusSpeech');
        el.className = 'badge badge-green';
        el.innerHTML = '<span class="dot pulse"></span> Available';
    } else {
        document.getElementById('statusSpeech').className = 'badge badge-amber';
        document.getElementById('statusSpeech').textContent = 'Unsupported';
    }
    document.getElementById('statusCamera').className = 'badge badge-muted';

    /* Learning shortcuts */
    const shortcuts = document.getElementById('learningShortcuts');
    if (shortcuts) {
        const viewed = new Set(progress.alphabetViewed);
        const cards = [
            { id: 'l-alphabet-1', title: 'The Alphabet: A – M', desc: 'Master the first half with verified handshapes.', icon: 'bookOpen', href: '/alphabet', done: 'A,B,C,D,E,F,G,H,I,J,K,L,M'.split(',').every(l => viewed.has(l)) },
            { id: 'l-alphabet-2', title: 'The Alphabet: N – Z', desc: 'Complete the alphabet incl. J and Z motion.', icon: 'bookOpen', href: '/alphabet', done: 'N,O,P,Q,R,S,T,U,V,W,X,Y,Z'.split(',').every(l => viewed.has(l)) },
            { id: 'l-fingerspell', title: 'Fingerspell Your Name', desc: 'Build your name from real handshape images.', icon: 'type', href: '/text-to-sign', done: false }
        ];
        shortcuts.innerHTML = cards.map(c => `
            <a class="glass-card hoverable quick-action-card" href="${c.href}">
                <div class="qa-icon" style="${c.done ? 'background:rgba(16,185,129,0.15);color:var(--green)' : ''}">${SB.icon(c.done ? 'checkCircle' : c.icon)}</div>
                <h3>${c.title}</h3>
                <p>${c.done ? 'Completed ✓' : c.desc}</p>
                <div class="progress-track" style="margin-top:8px"><div class="progress-fill ${c.done ? 'success' : ''}" style="width:${c.done ? 100 : 30}%"></div></div>
            </a>`).join('');
    }
});
