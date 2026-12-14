/**
 * SignBridge Pro — App Shell
 * Sidebar, topbar, breadcrumbs, global search, notifications, user menu,
 * keyboard shortcuts, model status pill. Runs on every dashboard-style page.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;
    const shell = document.querySelector('.app-shell');
    if (!shell) return;

    /* ---- Inject nav/action icons (data-icon attribute) ---- */
    document.querySelectorAll('[data-icon]').forEach(el => {
        const name = el.dataset.icon;
        if (!name || el.querySelector('.icon')) return;
        el.insertAdjacentHTML('afterbegin', SB.icon(name));
    });

    /* ---- Sidebar (collapse on desktop, drawer on mobile) ---- */
    const toggleBtn = document.getElementById('sidebarToggle');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (toggleBtn) toggleBtn.addEventListener('click', () => {
        if (window.innerWidth <= 1024) {
            shell.classList.toggle('sidebar-open');
        } else {
            shell.classList.toggle('sidebar-collapsed');
        }
    });
    if (backdrop) backdrop.addEventListener('click', () => shell.classList.remove('sidebar-open'));

    /* ---- Notifications bell + panel ---- */
    const bellBtn = document.getElementById('bellBtn');
    const bellPanel = document.getElementById('notificationsPanel');
    const bellDot = document.getElementById('bellDot');
    const panelBody = bellPanel ? bellPanel.querySelector('.panel-body') : null;

    function renderBellPanel() {
        const notes = Store.getNotifications();
        const unread = notes.filter(n => !n.read).length;
        if (bellDot) bellDot.classList.toggle('show', unread > 0);
        const navBadge = document.getElementById('navNotifBadge');
        if (navBadge) { navBadge.textContent = unread; navBadge.style.display = unread ? '' : 'none'; }
        if (!panelBody) return;
        if (!notes.length) {
            panelBody.innerHTML = `<div class="empty-state" style="padding:28px 14px">
                <div class="empty-icon">${SB.icon('bell')}</div>
                <h3 style="font-size:1rem">No notifications</h3>
                <p style="margin:0">You are all caught up.</p></div>`;
            return;
        }
        panelBody.innerHTML = notes.slice(0, 8).map(n => `
            <div class="notif-item ${n.read ? '' : 'unread'}" data-id="${n.id}" tabindex="0" role="button">
                <div class="notif-icon">${SB.icon(n.category === 'learning' ? 'graduation' : n.category === 'tips' ? 'lightbulb' : 'info')}</div>
                <div><p class="notif-title">${n.title}</p><p class="notif-meta">${n.body}</p></div>
            </div>`).join('');
        panelBody.querySelectorAll('.notif-item').forEach(item => {
            item.addEventListener('click', () => {
                Store.markNotificationRead(item.dataset.id);
                renderBellPanel();
                window.location.href = '/notifications';
            });
        });
    }
    if (bellBtn && bellPanel) {
        bellBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            bellPanel.classList.toggle('open');
            userMenu?.classList.remove('open');
            if (bellPanel.classList.contains('open')) renderBellPanel();
        });
        document.getElementById('markAllRead')?.addEventListener('click', () => {
            Store.markAllNotificationsRead();
            renderBellPanel();
            SB.toast('All notifications marked as read', 'success');
        });
    }

    /* ---- User dropdown ---- */
    const userBtn = document.getElementById('userBtn');
    const userMenu = document.getElementById('userMenu');
    const userName = document.getElementById('userName');
    const userAvatar = document.getElementById('userAvatar');

    function renderUser() {
        const user = Store.getUser();
        const name = user ? user.name : 'Guest';
        if (userName) userName.textContent = name;
        if (userAvatar) userAvatar.textContent = name.trim().charAt(0).toUpperCase() || 'S';
        const loginItem = document.getElementById('menuLogin');
        const logoutItem = document.getElementById('menuLogout');
        if (loginItem) loginItem.style.display = user ? 'none' : '';
        if (logoutItem) logoutItem.style.display = user ? '' : 'none';
    }
    if (userBtn && userMenu) {
        userBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            userMenu.classList.toggle('open');
            bellPanel?.classList.remove('open');
        });
        document.getElementById('menuLogout')?.addEventListener('click', () => {
            Store.logout();
            SB.toast('Signed out — see you soon!', 'success');
            setTimeout(() => window.location.href = '/login', 600);
        });
        document.getElementById('menuProfile')?.addEventListener('click', () => window.location.href = '/profile');
        document.getElementById('menuSettings')?.addEventListener('click', () => window.location.href = '/settings');
        document.getElementById('menuLogin')?.addEventListener('click', () => window.location.href = '/login');
    }

    /* Close panels on outside click */
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.notifications-panel') && !e.target.closest('#bellBtn')) bellPanel?.classList.remove('open');
        if (!e.target.closest('.dropdown') && !e.target.closest('#userBtn')) userMenu?.classList.remove('open');
        if (!e.target.closest('.search-results-panel') && !e.target.closest('#globalSearch')) searchPanel?.classList.remove('open');
    });

    /* ---- Global search ---- */
    const searchInput = document.getElementById('globalSearch');
    const searchPanel = document.getElementById('globalSearchResults');
    const PAGES = [
        { title: 'Dashboard', hint: 'Overview & quick actions', url: '/dashboard', icon: 'dashboard', kw: 'home overview stats' },
        { title: 'Live Translator', hint: 'Camera + real-time AI', url: '/translator', icon: 'camera', kw: 'camera video translate live predict' },
        { title: 'Text-to-Sign Studio', hint: 'Type text, see handshapes', url: '/text-to-sign', icon: 'text', kw: 'text convert studio fingerspell' },
        { title: 'Translation History', hint: 'Your recent translations', url: '/history', icon: 'history', kw: 'history log export' },
        { title: 'Learning Center', hint: 'Lessons & progress', url: '/learning', icon: 'graduation', kw: 'learn lesson path course' },
        { title: 'Alphabet Explorer', hint: 'All 26 ASL handshapes', url: '/alphabet', icon: 'grid', kw: 'alphabet a b c letters handshape asl' },
        { title: 'Common Phrases', hint: 'Visual phrasebook', url: '/phrases', icon: 'message', kw: 'phrases words greetings thanks' },
        { title: 'Favorites', hint: 'Saved letters & phrases', url: '/favorites', icon: 'star', kw: 'favorites saved starred' },
        { title: 'Profile', hint: 'Your account', url: '/profile', icon: 'user', kw: 'profile account user avatar' },
        { title: 'Notifications', hint: 'Alerts center', url: '/notifications', icon: 'bell', kw: 'notifications alerts inbox' },
        { title: 'Settings', hint: 'Translation & camera settings', url: '/settings', icon: 'settings', kw: 'settings preferences threshold cooldown' },
        { title: 'Help Center', hint: 'Guides & FAQ', url: '/help', icon: 'lifeBuoy', kw: 'help support faq troubleshoot camera' },
        { title: 'Accessibility', hint: 'Font size, contrast, motion', url: '/accessibility', icon: 'accessibility', kw: 'accessibility contrast font motion keyboard' },
        { title: 'About', hint: 'Project & technology', url: '/about', icon: 'info', kw: 'about mission technology tensorflow mediapipe' },
        { title: 'Onboarding', hint: 'Getting started tour', url: '/onboarding', icon: 'compass', kw: 'onboarding getting started tutorial guide' }
    ];
    function runSearch(q) {
        if (!searchPanel) return;
        q = q.trim().toLowerCase();
        if (!q) { searchPanel.classList.remove('open'); return; }
        const letters = Data.LETTERS.filter(l => l.toLowerCase() === q || 'letter ' + l.toLowerCase() === q || ('sign ' + l.toLowerCase()) === q)
            .map(l => ({ title: `Letter ${l} — ${Data.SIGNS[l].name}`, hint: 'Open in Alphabet Explorer', url: `/alphabet?letter=${l}`, icon: 'hand' }));
        const pages = PAGES.filter(p => (p.title + ' ' + p.kw + ' ' + p.hint).toLowerCase().includes(q)).slice(0, 6);
        const phrases = Data.PHRASES.filter(p => p.text.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q)).slice(0, 5)
            .map(p => ({ title: p.text, hint: 'Phrase — ' + p.cat, url: '/phrases?phrase=' + p.id, icon: 'message' }));
        const results = [...letters, ...pages, ...phrases];
        if (!results.length) {
            searchPanel.innerHTML = `<div class="search-result-item" style="cursor:default">${SB.icon('search')}<span>No results for “${q}”</span></div>`;
        } else {
            searchPanel.innerHTML = results.map(r =>
                `<a class="search-result-item" href="${r.url}">${SB.icon(r.icon)}<div><div style="color:var(--text-primary);font-weight:600">${r.title}</div><div style="font-size:0.76rem;color:var(--text-muted)">${r.hint}</div></div></a>`).join('');
        }
        searchPanel.classList.add('open');
    }
    if (searchInput && searchPanel) {
        searchInput.addEventListener('input', () => runSearch(searchInput.value));
        searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) runSearch(searchInput.value); });
    }

    /* ---- Breadcrumbs ---- */
    const crumb = document.getElementById('breadcrumbs');
    if (crumb) {
        const page = document.body.dataset.page;
        const map = { dashboard: 'Dashboard', translator: 'Live Translator', 'text-to-sign': 'Text-to-Sign Studio', history: 'Translation History', learning: 'Learning Center', alphabet: 'Alphabet Explorer', phrases: 'Common Phrases', favorites: 'Favorites', profile: 'Profile', notifications: 'Notifications', settings: 'Settings', help: 'Help & Support', about: 'About', accessibility: 'Accessibility Center', onboarding: 'Getting Started' };
        if (map[page]) crumb.innerHTML = `<a href="/dashboard">Platform</a><span class="sep">${SB.icon('chevronRight')}</span><span class="current">${map[page]}</span>`;
    }

    /* ---- Model status pill ---- */
    const pill = document.getElementById('modelStatusPill');
    if (pill) {
        fetch('/api/status').then(r => r.json()).then(d => {
            if (d.model_loaded) {
                pill.classList.remove('mock');
                pill.innerHTML = `<span class="dot"></span><span>AI model online</span>`;
            } else {
                pill.classList.add('mock');
                pill.innerHTML = `<span class="dot"></span><span>Demo mode — model weights missing</span>`;
            }
        }).catch(() => {
            pill.classList.add('mock');
            pill.innerHTML = `<span class="dot"></span><span>Backend offline</span>`;
        });
    }

    /* ---- Keyboard shortcuts ---- */
    document.addEventListener('keydown', (e) => {
        if (e.target.matches('input, textarea, select') || e.target.isContentEditable) return;
        if (e.key === '/') { e.preventDefault(); searchInput?.focus(); }
        else if (e.key === 't') window.location.href = '/translator';
        else if (e.key === 'd') window.location.href = '/dashboard';
        else if (e.key === 'a') window.location.href = '/alphabet';
        else if (e.key === 'Escape') { bellPanel?.classList.remove('open'); userMenu?.classList.remove('open'); searchPanel?.classList.remove('open'); }
    });

    /* ---- Scroll reveal ---- */
    const reveals = document.querySelectorAll('.reveal');
    if (reveals.length) {
        const io = new IntersectionObserver((entries) => {
            entries.forEach(en => { if (en.isIntersecting) en.target.classList.add('active'); });
        }, { threshold: 0.1 });
        reveals.forEach(el => io.observe(el));
    }

    renderUser();
    renderBellPanel();
    SB.bindTabs();
    SB.bindFavorites();
});
