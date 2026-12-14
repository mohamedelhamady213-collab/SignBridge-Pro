/**
 * SignBridge Pro — Translation History
 * Local browser history (clearly labeled as local-only) with search, filter,
 * copy, per-item delete, clear-all and JSON/CSV export.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore;

    const els = {
        search: document.getElementById('historySearch'),
        filter: document.getElementById('historyFilter'),
        tbody: document.getElementById('historyTableBody'),
        table: document.getElementById('historyTable'),
        empty: document.getElementById('historyEmpty'),
        exportJson: document.getElementById('exportJsonBtn'),
        exportCsv: document.getElementById('exportCsvBtn'),
        clearBtn: document.getElementById('clearHistoryBtn')
    };

    const SOURCE_LABEL = { 'live': 'Live Translator', 'live-sentence': 'Live (sentences)', 'text-to-sign': 'Text-to-Sign' };

    function getFiltered() {
        const q = (els.search?.value || '').trim().toLowerCase();
        const src = els.filter?.value || 'all';
        return Store.get('history').filter(h => {
            const matchQ = !q || (h.text || '').toLowerCase().includes(q);
            const matchS = src === 'all' || h.source === src;
            return matchQ && matchS;
        });
    }

    function render() {
        const rows = getFiltered();
        const all = Store.get('history');
        if (!all.length) {
            els.table.style.display = 'none';
            els.empty.style.display = '';
            return;
        }
        els.table.style.display = '';
        els.empty.style.display = 'none';
        if (!rows.length) {
            els.tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:28px">No history matches your search.</td></tr>';
            return;
        }
        els.tbody.innerHTML = rows.map(h => `
            <tr data-id="${h.id}">
                <td><strong>${escapeHtml(h.text) || '(empty)'}</strong></td>
                <td><span class="badge badge-cyan">${SOURCE_LABEL[h.source] || h.source}</span></td>
                <td>${new Date(h.createdAt).toLocaleString()}</td>
                <td>
                    <div style="display:flex; gap:6px">
                        <button class="icon-btn act-copy" title="Copy" aria-label="Copy translation" style="width:32px;height:32px">${SB.icon('copy')}</button>
                        <button class="icon-btn act-del" title="Delete" aria-label="Delete entry" style="width:32px;height:32px">${SB.icon('trash')}</button>
                    </div>
                </td>
            </tr>`).join('');

        els.tbody.querySelectorAll('tr[data-id]').forEach(tr => {
            const id = tr.dataset.id;
            const entry = all.find(x => x.id === id);
            tr.querySelector('.act-copy')?.addEventListener('click', () => SB.copyText(entry?.text || ''));
            tr.querySelector('.act-del')?.addEventListener('click', async () => {
                const ok = await SB.confirm('Delete entry?', 'This removes the translation from your local history. This cannot be undone.', 'Delete', true);
                if (ok) { Store.removeHistory(id); render(); SB.toast('Entry deleted', 'info', 2000); }
            });
        });
    }

    function escapeHtml(s) {
        return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    els.search?.addEventListener('input', render);
    els.filter?.addEventListener('change', render);

    els.exportJson?.addEventListener('click', () => {
        const data = Store.get('history');
        if (!data.length) { SB.toast('No history to export yet', 'warning'); return; }
        SB.downloadFile('signbridge-history.json', JSON.stringify({ exportedAt: new Date().toISOString(), entries: data }, null, 2));
    });

    els.exportCsv?.addEventListener('click', () => {
        const data = Store.get('history');
        if (!data.length) { SB.toast('No history to export yet', 'warning'); return; }
        const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
        const csv = ['Translation,Source,Datetime', ...data.map(h =>
            [esc(h.text), esc(SOURCE_LABEL[h.source] || h.source), esc(new Date(h.createdAt).toISOString())].join(','))].join('\n');
        SB.downloadFile('signbridge-history.csv', csv, 'text/csv');
    });

    els.clearBtn?.addEventListener('click', async () => {
        const ok = await SB.confirm('Clear all history?',
            `This permanently removes all ${Store.get('history').length} entries from this browser.`, 'Clear history', true);
        if (ok) { Store.clearHistory(); render(); SB.toast('History cleared', 'success'); }
    });

    document.addEventListener('sb:favorites-changed', () => {}); // no-op hook for future sync
    render();
});
