/**
 * SignBridge Pro — Learning module
 * Powers: Alphabet Explorer (grid + detail), Learning Center, Common Phrases,
 * Favorites. Renders the verified handshape image library (static/assets/signs/asl).
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;
    const page = window.SBPage;

    function imgFallback(img) {
        img.addEventListener('error', function () {
            const div = document.createElement('div');
            div.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#0B1020;font-weight:800;font-size:2.4rem;';
            div.textContent = img.dataset.letter || '?';
            img.replaceWith(div);
        }, { once: true });
    }

    /* ================= ALPHABET EXPLORER ================= */
    if (page === 'alphabet') {
        const grid = document.getElementById('alphabetGrid');
        const gridView = document.getElementById('alphabetGridView');
        const detailView = document.getElementById('letterDetailView');
        const search = document.getElementById('letterSearch');
        const favOnlyBtn = document.getElementById('showFavOnly');
        let favOnly = false;

        function renderGrid() {
            const q = (search.value || '').trim().toLowerCase();
            const letters = Data.LETTERS.filter(L => {
                const s = Data.SIGNS[L];
                const matchQ = !q || L.toLowerCase() === q || s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q);
                const matchF = !favOnly || Store.isFavorite('letter', L);
                return matchQ && matchF;
            });
            if (!letters.length) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
                    <div class="empty-icon">${SB.icon('search')}</div>
                    <h3>No letters match</h3><p>Try a different letter or clear the favorites filter.</p></div>`;
                return;
            }
            grid.innerHTML = letters.map(L => {
                const s = Data.SIGNS[L];
                return `
                <div class="glass-card hoverable alphabet-card" data-letter="${L}" role="button" tabindex="0"
                     aria-label="Letter ${L}: ${s.name}" style="position:relative">
                    ${SB.favButtonHTML('letter', L)}
                    <div class="sign-tile"><img src="${Data.IMG}asl_${L}.png" alt="ASL handshape for letter ${L}" loading="lazy" data-letter="${L}"></div>
                    <div class="card-letter">${L}</div>
                    <p class="card-name"><span>${s.name}</span>${s.movement ? ' <span class="card-name-extra">· Motion letter</span>' : ''}</p>
                    ${s.movement ? '<span class="motion-badge">Motion · not recognised by camera</span>' : ''}
                </div>`;
            }).join('');
            grid.querySelectorAll('img').forEach(imgFallback);
            grid.querySelectorAll('.alphabet-card').forEach(card => {
                const open = () => openLetter(card.dataset.letter);
                card.addEventListener('click', (e) => { if (!e.target.closest('[data-fav-type]')) open(); });
                card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
            });
            SB.bindFavorites(grid);
        }

        function openLetter(L) {
            const s = Data.SIGNS[L];
            if (!s) return;
            Store.markAlphabetViewed(L);
            const isAr = !!(window.SB && SB.i18n && SB.i18n.lang === 'ar');
            const tName = SB.i18n ? SB.i18n.t(s.name, s.name) : s.name;
            document.getElementById('detailLetterTitle').textContent = isAr
                ? `الحرف ${L} — ${tName}`
                : `Letter ${L} — ${s.name}`;
            document.getElementById('detailLetterName').textContent = s.desc;
            document.getElementById('detailPositioning').textContent = s.positioning;
            document.getElementById('detailInstructions').innerHTML =
                s.instructions.map(i => `<li>${i}</li>`).join('');
            const wrap = document.getElementById('detailImageWrap');
            wrap.innerHTML = `<img src="${Data.IMG}asl_${L}.png" alt="ASL handshape for letter ${L}" data-letter="${L}" style="width:100%;height:100%;object-fit:contain">`;
            imgFallback(wrap.querySelector('img'));

            // Movement letters (J / Z)
            const mvCard = document.getElementById('movementCard');
            if (s.movement) {
                mvCard.style.display = '';
                document.getElementById('movementSteps').innerHTML =
                    s.movementSteps.map(st => `<div class="movement-step"><span>${st}</span></div>`).join('');
                document.getElementById('movementPathLine').setAttribute('d', s.movementPath);
            } else {
                mvCard.style.display = 'none';
            }

            document.getElementById('detailFavSlot').innerHTML = `
                <button class="btn ${Store.isFavorite('letter', L) ? 'btn-secondary' : 'btn-violet'} btn-sm" id="detailFavBtn">
                    ${SB.icon('star')} ${Store.isFavorite('letter', L) ? 'Saved ★' : 'Save to favorites'}</button>`;
            document.getElementById('detailFavBtn').addEventListener('click', function () {
                const res = Store.toggleFavorite('letter', L);
                this.innerHTML = `${SB.icon('star')} ${res.added ? 'Saved ★' : 'Save to favorites'}`;
                this.className = `btn ${res.added ? 'btn-secondary' : 'btn-violet'} btn-sm`;
                SB.toast(res.added ? 'Saved to favorites ★' : 'Removed from favorites', 'success', 2000);
            });

            document.getElementById('speakLetterBtn').onclick = () => SB.speak(`Letter ${L}`, { rate: 0.9 });
            document.getElementById('tryInStudio').href = `/text-to-sign?text=${L}${L}${L}`;

            const idx = Data.LETTERS.indexOf(L);
            document.getElementById('prevLetter').onclick = () => openLetter(Data.LETTERS[(idx - 1 + 26) % 26]);
            document.getElementById('nextLetter').onclick = () => openLetter(Data.LETTERS[(idx + 1) % 26]);

            gridView.style.display = 'none';
            detailView.style.display = '';
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        function backToGrid() {
            detailView.style.display = 'none';
            gridView.style.display = '';
            renderGrid();
        }

        document.getElementById('backToGrid').addEventListener('click', backToGrid);
        search.addEventListener('input', renderGrid);
        favOnlyBtn.addEventListener('click', () => {
            favOnly = !favOnly;
            favOnlyBtn.classList.toggle('active', favOnly);
            renderGrid();
        });
        document.addEventListener('sb:favorites-changed', renderGrid);

        renderGrid();
        const pre = new URLSearchParams(window.location.search).get('letter');
        if (pre && Data.SIGNS[pre.toUpperCase()]) openLetter(pre.toUpperCase());
    }

    /* ================= LEARNING CENTER ================= */
    if (page === 'learning') {
        const progress = Store.get('progress');
        const lettersPct = Math.round(progress.alphabetViewed.length / 26 * 100);
        const phrasesPct = Math.round(progress.phrasesLearned.length / Data.PHRASES.length * 100);
        document.getElementById('lettersDone').textContent = progress.alphabetViewed.length;
        document.getElementById('phrasesDone').textContent = progress.phrasesLearned.length;
        /* The library grew to 43 phrases; the denominator follows the data so
           it cannot drift from the phrasebook again. */
        const phrasesTotal = document.getElementById('phrasesTotal');
        if (phrasesTotal) phrasesTotal.textContent = Data.PHRASES.length;
        document.getElementById('lettersBar').style.width = Math.max(lettersPct, 2) + '%';
        document.getElementById('phrasesBar').style.width = Math.max(phrasesPct, 2) + '%';
        document.getElementById('favCount').textContent = Store.get('favorites').length;

        const lessonGrid = document.getElementById('lessonGrid');
        lessonGrid.innerHTML = Data.LESSONS.map(lesson => {
            const targets = lesson.target === 'numbers' ? Data.NUMBER_KEYS : lesson.target.split(',');
            let doneCount = 0;
            if (lesson.phrases) {
                doneCount = lesson.phrases.filter(p => progress.phrasesLearned.includes(p)).length;
            } else if (lesson.target === 'name') {
                doneCount = progress.lessonsDone.includes(lesson.id) ? 1 : 0;
            } else if (lesson.target === 'numbers') {
                doneCount = progress.numbersViewed.length;
            } else {
                doneCount = targets.filter(l => progress.alphabetViewed.includes(l)).length;
            }
            const pct = Math.round(doneCount / targets.length * 100);
            const done = pct >= 100;
            const startHref = lesson.target === 'name' ? '/text-to-sign'
                : lesson.target === 'numbers' ? '#numbersSection'
                : lesson.phrases ? '/phrases' : '/alphabet';
            return `
            <div class="glass-card hoverable learning-path-card">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px">
                    <div style="display:flex; gap:14px; align-items:center">
                        <div class="stat-icon ${done ? 'green' : 'violet'}" style="width:44px;height:44px">${SB.icon(lesson.icon)}</div>
                        <div>
                            <h3 style="margin:0; font-size:1.05rem">${lesson.title}</h3>
                            <span class="badge ${done ? 'badge-green' : 'badge-violet'}">${lesson.level}</span>
                        </div>
                    </div>
                    <span class="badge badge-muted">${doneCount}/${targets.length}</span>
                </div>
                <p style="margin:12px 0 4px; font-size:0.88rem">${lesson.desc}</p>
                <div class="progress-track"><div class="progress-fill ${done ? 'success' : ''}" style="width:${Math.max(pct, 2)}%"></div></div>
                <div style="display:flex; gap:10px; margin-top:14px">
                    <a class="btn ${done ? 'btn-secondary' : 'btn-primary'} btn-sm" href="${startHref}">
                        ${done ? 'Review' : 'Start'} ${SB.icon('arrowRight')}</a>
                </div>
            </div>`;
        }).join('');

        /* ---- Numbers 1-10 section (text cards; images pending verified asset) ---- */
        const numbersGrid = document.getElementById('numbersGrid');
        if (numbersGrid) {
            numbersGrid.innerHTML = Data.NUMBER_KEYS.map(n => {
                const d = Data.NUMBERS[n];
                const viewed = progress.numbersViewed.includes(n);
                return `
                <div class="glass-card hoverable alphabet-card" data-number="${n}" role="button" tabindex="0"
                     aria-label="Number ${n}: ${d.name}" style="position:relative">
                    ${SB.favButtonHTML('number', String(n))}
                    <div class="sign-tile" style="aspect-ratio:1; display:flex; flex-direction:column; gap:4px; border-style:dashed; border-color:rgba(245,158,11,0.45)">
                        <div style="font-family:var(--font-display); font-weight:800; font-size:3rem; color:#0B1020;">${n}</div>
                        <div style="font-size:0.62rem; color:#92400e; padding:0 8px;">verified image pending</div>
                    </div>
                    <div class="card-letter" style="font-size:1.15rem">${d.name}</div>
                    <p class="card-name">${viewed ? 'Explored ✓ · ' : ''}${d.desc}</p>
                </div>`;
            }).join('');
            numbersGrid.querySelectorAll('[data-number]').forEach(card => {
                const open = () => openNumber(parseInt(card.dataset.number));
                card.addEventListener('click', (e) => { if (!e.target.closest('[data-fav-type]')) open(); });
                card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
            });
            SB.bindFavorites(numbersGrid);
        }
        document.getElementById('numbersCategoryCard')?.addEventListener('click', () => {
            setTimeout(() => document.getElementById('numbersSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
        });
    }

    function openNumber(n) {
        const SB_ = SB, d = Data.NUMBERS[n];
        if (!d) return;
        Store.markNumberViewed(n);
        SB.openModal(`
            <div class="modal-header">
                <h3 class="modal-title">${SB.icon('trending')} ${(window.SB && SB.i18n && SB.i18n.lang === 'ar') ? `الرقم ${n} — ${SB.i18n.t(d.name, d.name)}` : `Number ${n} — ${d.name}`}</h3>
                <button class="btn-close" data-close aria-label="Close">&times;</button>
            </div>
            <div class="modal-body">
                <div style="display:flex; gap:16px; align-items:flex-start; margin-bottom:14px; flex-wrap:wrap">
                    <div class="sign-tile" style="width:120px; height:120px; border-style:dashed; border-color:rgba(245,158,11,0.45); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px">
                        <span style="font-family:var(--font-display); font-weight:800; font-size:2.6rem; color:#0B1020;">${n}</span>
                        <span style="font-size:0.58rem; color:#92400e;">verified image pending</span>
                    </div>
                    <div style="flex:1; min-width:200px">
                        <p style="margin:0 0 6px; font-size:0.95rem; color:var(--text-primary)">${d.desc}</p>
                        <h4 style="font-size:0.78rem; text-transform:uppercase; letter-spacing:0.1em; color:var(--cyan); margin:10px 0 4px">Correct hand positioning</h4>
                        <p style="margin:0; font-size:0.9rem">${d.positioning}</p>
                    </div>
                </div>
                <h4 style="font-size:0.78rem; text-transform:uppercase; letter-spacing:0.1em; color:var(--cyan); margin:12px 0 6px">Learning instructions</h4>
                <ul style="margin:0; padding-left:20px; color:var(--text-secondary); font-size:0.9rem; line-height:1.7">
                    ${d.instructions.map(i => `<li>${i}</li>`).join('')}
                </ul>
                <div style="display:flex; gap:10px; margin-top:16px; flex-wrap:wrap">
                    <button class="btn ${Store.isFavorite('number', String(n)) ? 'btn-secondary' : 'btn-violet'} btn-sm" id="numFavBtn">${SB.icon('star')} ${Store.isFavorite('number', String(n)) ? 'Saved ★' : 'Save to favorites'}</button>
                    <button class="btn btn-ghost btn-sm" id="numSpeakBtn">${SB.icon('volume')} Hear count</button>
                </div>
            </div>`);
        document.getElementById('numFavBtn').addEventListener('click', function () {
            const res = Store.toggleFavorite('number', String(n));
            this.innerHTML = `${SB.icon('star')} ${res.added ? 'Saved ★' : 'Save to favorites'}`;
            this.className = `btn ${res.added ? 'btn-secondary' : 'btn-violet'} btn-sm`;
            SB.toast(res.added ? 'Saved to favorites ★' : 'Removed from favorites', 'success', 2000);
        });
        document.getElementById('numSpeakBtn').addEventListener('click', () => SB.speak(`Number ${n}`));
        document.dispatchEvent(new CustomEvent('sb:numbers-viewed'));
    }

    /* ================= COMMON PHRASES ================= */
    if (page === 'phrases') {
        const grid = document.getElementById('phraseGrid');
        const chips = document.getElementById('categoryChips');
        const search = document.getElementById('phraseSearch');
        let cat = 'all';

        // the badge reports the real number of categories in the data, not a fixed number
        const catBadge = document.getElementById('phraseCatBadge');
        if (catBadge) catBadge.innerHTML = `<span>${Data.PHRASE_CATEGORIES.length}</span> <span>categories</span>`;

        // build category chips
        Data.PHRASE_CATEGORIES.forEach(c => {
            const b = document.createElement('button');
            b.className = 'chip';
            b.dataset.cat = c;
            b.innerHTML = `<span>${c}</span> · ${Data.PHRASES.filter(p => p.cat === c).length}`;
            chips.appendChild(b);
        });
        chips.querySelectorAll('.chip').forEach(chip => {
            chip.addEventListener('click', () => {
                cat = chip.dataset.cat;
                chips.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                render();
            });
        });

        function render() {
            const q = (search.value || '').trim().toLowerCase();
            const list = Data.PHRASES.filter(p =>
                (cat === 'all' || p.cat === cat) &&
                (!q || p.text.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q)));
            if (!list.length) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
                    <div class="empty-icon">${SB.icon('search')}</div>
                    <h3>No phrases match</h3><p>Try another search term or category.</p></div>`;
                return;
            }
            grid.innerHTML = list.map(p => {
                const learned = Store.get('progress').phrasesLearned.includes(p.id);
                return `
                <div class="glass-card hoverable phrase-card" data-phrase="${p.id}" role="button" tabindex="0" style="position:relative">
                    ${SB.favButtonHTML('phrase', p.id, 'fav-star')}
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px">
                        <h3>${p.text}</h3>
                        ${learned ? '<span class="badge badge-green">Learned ✓</span>' : ''}
                    </div>
                    <span class="badge badge-muted" style="align-self:flex-start">${p.cat}</span>
                    ${SB.signStrip(p.text)}
                    <p class="phrase-desc">${p.desc}</p>
                    <div class="phrase-tip"><strong>How to sign:</strong> ${p.tip}</div>
                    <div class="phrase-actions">
                        <button class="btn btn-secondary btn-sm act-fingerspell">${SB.icon('type')} Fingerspell</button>
                        <button class="btn btn-ghost btn-sm act-speak">${SB.icon('volume')} Hear</button>
                        <button class="btn btn-ghost btn-sm act-learn">${learned ? 'Learned ✓' : 'Mark learned'}</button>
                    </div>
                </div>`;
            }).join('');

            grid.querySelectorAll('[data-phrase]').forEach(card => {
                const p = Data.PHRASES.find(x => x.id === card.dataset.phrase);
                card.addEventListener('click', (e) => { if (!e.target.closest('button')) speakPhrase(p); });
                card.addEventListener('keydown', (e) => { if (e.key === 'Enter') speakPhrase(p); });
                card.querySelector('.act-fingerspell').addEventListener('click', () => {
                    window.location.href = '/text-to-sign?text=' + encodeURIComponent(p.text.replace(/[^A-Za-z ]/g, ''));
                });
                card.querySelector('.act-speak').addEventListener('click', () => speakPhrase(p));
                card.querySelector('.act-learn').addEventListener('click', function () {
                    Store.markPhraseLearned(p.id);
                    this.textContent = 'Learned ✓';
                    this.disabled = true;
                    SB.toast(`Nice! “${p.text}” marked as learned`, 'success');
                });
            });
            SB.bindFavorites(grid);
        }
        function speakPhrase(p) {
            SB.speak(p.text, { rate: Store.get('settings').speechRate });
        }
        search.addEventListener('input', render);
        render();
        const preCat = new URLSearchParams(window.location.search).get('cat');
        if (preCat && Data.PHRASE_CATEGORIES.includes(preCat)) {
            cat = preCat;
            document.querySelectorAll('#categoryChips .chip').forEach(c => c.classList.toggle('active', c.dataset.cat === preCat));
            render();
            setTimeout(() => grid.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
        }
        const pre = new URLSearchParams(window.location.search).get('phrase');
        if (pre) {
            const p = Data.PHRASES.find(x => x.id === pre);
            if (p) {
                search.value = p.text;
                render();
                setTimeout(() => document.querySelector(`[data-phrase="${p.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
            }
        }
    }

    /* ================= FAVORITES ================= */
    if (page === 'favorites') {
        function renderFavorites() {
            const favs = Store.get('favorites');
            const letters = favs.filter(f => f.type === 'letter');
            const phrases = favs.filter(f => f.type === 'phrase');
            const sentences = favs.filter(f => f.type === 'sentence');
            const numbers = favs.filter(f => f.type === 'number');

            document.getElementById('favLettersCount').textContent = letters.length;
            document.getElementById('favPhrasesCount').textContent = phrases.length;
            document.getElementById('favSentencesCount').textContent = sentences.length;
            document.getElementById('favNumbersCount').textContent = numbers.length;

            const numbersEl = document.getElementById('favNumbers');
            if (numbers.length) {
                numbersEl.innerHTML = numbers.map(f => {
                    const n = parseInt(f.id);
                    const d = Data.NUMBERS[n];
                    if (!d) return '';
                    return `
                    <div class="glass-card hoverable alphabet-card" data-number="${n}" role="button" tabindex="0" style="position:relative">
                        ${SB.favButtonHTML('number', String(n))}
                        <div class="sign-tile" style="aspect-ratio:1; display:flex; flex-direction:column; gap:4px; border-style:dashed; border-color:rgba(245,158,11,0.45)">
                            <div style="font-family:var(--font-display); font-weight:800; font-size:3rem; color:#0B1020;">${n}</div>
                            <div style="font-size:0.62rem; color:#92400e; padding:0 8px;">verified image pending</div>
                        </div>
                        <div class="card-letter" style="font-size:1.15rem">${d.name}</div>
                        <p class="card-name">${d.desc}</p>
                    </div>`;
                }).join('');
                numbersEl.querySelectorAll('[data-number]').forEach(card => {
                    card.addEventListener('click', (e) => {
                        if (e.target.closest('[data-fav-type]')) return;
                        window.location.href = '/learning#numbersSection';
                    });
                });
            } else {
                numbersEl.innerHTML = '';
            }
            document.getElementById('favNumbersEmpty').style.display = numbers.length ? 'none' : '';

            const lettersEl = document.getElementById('favLetters');
            if (letters.length) {
                lettersEl.innerHTML = letters.map(f => {
                    const L = f.id;
                    const s = Data.SIGNS[L];
                    if (!s) return '';
                    return `
                    <div class="glass-card hoverable alphabet-card" data-letter="${L}" role="button" tabindex="0" style="position:relative">
                        ${SB.favButtonHTML('letter', L)}
                        <div class="sign-tile"><img src="${Data.IMG}asl_${L}.png" alt="ASL handshape for letter ${L}" loading="lazy" data-letter="${L}"></div>
                        <div class="card-letter">${L}</div>
                        <p class="card-name">${s.name}</p>
                    </div>`;
                }).join('');
                lettersEl.querySelectorAll('img').forEach(imgFallback);
                lettersEl.querySelectorAll('.alphabet-card').forEach(card => {
                    card.addEventListener('click', (e) => {
                        if (e.target.closest('[data-fav-type]')) return;
                        window.location.href = `/alphabet?letter=${card.dataset.letter}`;
                    });
                });
            } else {
                lettersEl.innerHTML = '';
            }
            document.getElementById('favLettersEmpty').style.display = letters.length ? 'none' : '';

            const phrasesEl = document.getElementById('favPhrases');
            if (phrases.length) {
                phrasesEl.innerHTML = phrases.map(f => {
                    const p = Data.PHRASES.find(x => x.id === f.id);
                    if (!p) return '';
                    return `
                    <div class="glass-card hoverable phrase-card" style="position:relative">
                        ${SB.favButtonHTML('phrase', p.id, 'fav-star')}
                        <h3>${p.text}</h3>
                        <span class="badge badge-muted" style="align-self:flex-start">${p.cat}</span>
                        <p class="phrase-desc">${p.desc}</p>
                        <div class="phrase-actions">
                            <button class="btn btn-secondary btn-sm act-fs">${SB.icon('type')} Fingerspell</button>
                        </div>
                    </div>`;
                }).join('');
                phrasesEl.querySelectorAll('.act-fs').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const title = btn.closest('.phrase-card').querySelector('h3').textContent.replace(/[^A-Za-z ]/g, '');
                        window.location.href = '/text-to-sign?text=' + encodeURIComponent(title);
                    });
                });
            } else {
                phrasesEl.innerHTML = '';
            }
            document.getElementById('favPhrasesEmpty').style.display = phrases.length ? 'none' : '';

            const sentEl = document.getElementById('favSentences');
            if (sentences.length) {
                sentEl.innerHTML = sentences.map(f => {
                    const s = Data.SENTENCES.find(x => x.id === f.id);
                    if (!s) return '';
                    return `
                    <div class="glass-card hoverable phrase-card" style="position:relative">
                        ${SB.favButtonHTML('sentence', s.id, 'fav-star')}
                        <div style="display:flex; align-items:center; gap:12px">
                            <div class="stat-icon cyan" style="width:44px;height:44px">${SB.icon(s.icon)}</div>
                            <h3 style="margin:0">${s.text}</h3>
                        </div>
                        <p class="phrase-desc">${s.desc}</p>
                        <div class="phrase-tip"><strong>Gesture:</strong> ${s.gesture}</div>
                    </div>`;
                }).join('');
            } else {
                sentEl.innerHTML = '';
            }
            document.getElementById('favSentencesEmpty').style.display = sentences.length ? 'none' : '';

            SB.bindFavorites(document);
        }
        document.addEventListener('sb:favorites-changed', renderFavorites);
        renderFavorites();
    }
});
