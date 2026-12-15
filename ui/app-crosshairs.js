/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Crosshair Vault: list view, editor, import/export,
   account links.

   Local + clipboard only. A crosshair is applied in-game by pasting its code
   into Settings > Crosshair > Import Profile Code — this app never touches
   game files or memory. The stored code is always what gets copied.
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── State ───────────────────────────────────────────────────────────────────
let crosshairs = [];
let appView = 'accounts';                 // 'accounts' | 'crosshairs' | 'pro'
let xhSearch = '';
let xhTagFilter = '';
let xhFavoritesOnly = false;
let xhSort = 'name_asc';
let xhSelectedIds = new Set();
let xhEditingId = null;
let xhFormSnapshot = null;
let xhFormTags = [];
let xhPreviewSection = 'primary';
let xhPreviewBg = 'gray';
let xhPreviewZoom = 2;
let xhDiscardArmed = false;
let xhPendingDeleteIds = [];
let _xhCheckTimer = null;

const XH_COPY_HINT = 'paste it in Valorant: Settings › Crosshair › Import Profile Code';

function _xhStore(key, value) { try { localStorage.setItem(key, value); } catch (_) { /* ignore */ } }
function _xhRead(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }

// ─── Data ────────────────────────────────────────────────────────────────────

async function loadCrosshairs() {
  try {
    const list = await api.list_crosshairs();
    crosshairs = Array.isArray(list) ? list : [];
  } catch (e) {
    console.error('list_crosshairs failed', e);
    crosshairs = [];
  }
  const live = new Set(crosshairs.map(x => x.id));
  xhSelectedIds.forEach(id => { if (!live.has(id)) xhSelectedIds.delete(id); });
}

function crosshairById(id) { return crosshairs.find(x => x.id === id) || null; }
function accountsLinkedTo(xhId) { return accounts.filter(a => a.crosshair_id === xhId); }

function allCrosshairTags() {
  const seen = new Map();
  crosshairs.forEach(x => (x.tags || []).forEach(t => {
    const k = t.toLowerCase();
    if (!seen.has(k)) seen.set(k, t);
  }));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// ─── App view switching (Accounts ↔ Crosshairs) ─────────────────────────────

function setAppView(view) {
  appView = (view === 'crosshairs' || view === 'pro') ? view : 'accounts';
  _xhStore('vault-app-view', appView);
  const isXh  = appView === 'crosshairs';
  const isPro = appView === 'pro';
  const isAcc = appView === 'accounts';
  document.querySelector('.vault-main-row').classList.toggle('hidden', !isAcc);
  document.getElementById('crosshair-view').classList.toggle('hidden', !isXh);
  document.getElementById('pro-view')?.classList.toggle('hidden', !isPro);
  document.getElementById('btn-add-account').classList.toggle('hidden', !isAcc);
  document.getElementById('btn-export').classList.toggle('hidden', !isAcc);
  document.getElementById('btn-import').classList.toggle('hidden', !isAcc);
  document.getElementById('btn-sidebar-drawer-toggle').classList.toggle('xh-force-hidden', !isAcc);
  document.querySelectorAll('.app-tab').forEach(btn => {
    const active = btn.dataset.appView === appView;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  // Selections are per-view; don't leave a hidden bulk bar armed.
  if (!isAcc && selectedIds.size) clearSelection();
  if (!isXh && xhSelectedIds.size) clearCrosshairSelection();
  if (isXh) renderCrosshairView();
  if (isPro && typeof renderProSettingsView === 'function') renderProSettingsView();
}

document.querySelectorAll('.app-tab').forEach(btn => {
  btn.addEventListener('click', () => setAppView(btn.dataset.appView));
});

/** Called from renderView() so account counts / links stay in sync. */
function syncCrosshairTabCount() {
  const el = document.getElementById('app-tab-xh-count');
  if (el) el.textContent = crosshairs.length;
  const el2 = document.getElementById('app-tab-acc-count');
  if (el2) el2.textContent = accounts.length;
}

// ─── Query ───────────────────────────────────────────────────────────────────

function getVisibleCrosshairs() {
  const q = xhSearch.trim().toLowerCase();
  let list = crosshairs.filter(x => {
    if (xhFavoritesOnly && !x.favorite) return false;
    if (xhTagFilter && !(x.tags || []).some(t => t.toLowerCase() === xhTagFilter.toLowerCase())) return false;
    if (!q) return true;
    const linked = accountsLinkedTo(x.id).map(a => a.nickname || a.username || '').join(' ');
    const hay = [x.name, x.code, (x.tags || []).join(' '), linked].join(' ').toLowerCase();
    return q.split(/\s+/).every(term => hay.includes(term));
  });
  const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  const t = iso => (iso ? new Date(iso).getTime() || 0 : 0);
  const sorters = {
    name_asc:      byName,
    name_desc:     (a, b) => byName(b, a),
    created_desc:  (a, b) => t(b.created_at) - t(a.created_at) || byName(a, b),
    copies_desc:   (a, b) => (b.copies || 0) - (a.copies || 0) || byName(a, b),
    copied_desc:   (a, b) => t(b.last_copied_at) - t(a.last_copied_at) || byName(a, b),
    favorite_first:(a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || byName(a, b),
    linked_desc:   (a, b) => accountsLinkedTo(b.id).length - accountsLinkedTo(a.id).length || byName(a, b),
  };
  return list.sort(sorters[xhSort] || byName);
}

// ─── Render: list view ───────────────────────────────────────────────────────

function renderCrosshairView() {
  syncCrosshairTabCount();
  if (appView !== 'crosshairs') return;

  const empty = document.getElementById('xh-empty-state');
  const noResults = document.getElementById('xh-no-results');
  const wrap = document.getElementById('xh-list-wrap');
  const toolbarFilters = document.getElementById('xh-toolbar-filters');
  const countEl = document.getElementById('xh-result-count');

  renderCrosshairTagFilter();

  if (crosshairs.length === 0) {
    empty.classList.remove('hidden');
    noResults.classList.add('hidden');
    wrap.classList.add('hidden');
    toolbarFilters.classList.add('xh-dim');
    countEl.classList.add('hidden');
    updateCrosshairBulkToolbar();
    return;
  }
  empty.classList.add('hidden');
  toolbarFilters.classList.remove('xh-dim');

  const visible = getVisibleCrosshairs();
  const filtered = xhSearch.trim() || xhTagFilter || xhFavoritesOnly;
  countEl.textContent = `${visible.length} of ${crosshairs.length}`;
  countEl.classList.toggle('hidden', !filtered);

  if (visible.length === 0) {
    wrap.classList.add('hidden');
    noResults.classList.remove('hidden');
    updateCrosshairBulkToolbar();
    return;
  }
  noResults.classList.add('hidden');
  wrap.classList.remove('hidden');

  const body = document.getElementById('xh-list-body');
  const frag = document.createDocumentFragment();
  visible.forEach(x => frag.appendChild(buildCrosshairRow(x)));
  body.innerHTML = '';
  body.appendChild(frag);
  paintCrosshairThumbs(body);

  document.querySelectorAll('.xh-list thead th[data-sort]').forEach(th => {
    th.classList.toggle('sorted-active', th.dataset.sort === xhSort);
  });
  updateCrosshairBulkToolbar();
}

function renderCrosshairTagFilter() {
  const sel = document.getElementById('xh-tag-filter');
  const tagsList = allCrosshairTags();
  if (xhTagFilter && !tagsList.some(t => t.toLowerCase() === xhTagFilter.toLowerCase())) xhTagFilter = '';
  sel.innerHTML = `<option value="">All tags</option>` +
    tagsList.map(t => `<option value="${esc(t)}" ${t.toLowerCase() === xhTagFilter.toLowerCase() ? 'selected' : ''}>${esc(t)}</option>`).join('');
  document.getElementById('xh-fav-toggle').classList.toggle('active', xhFavoritesOnly);
  document.getElementById('xh-fav-toggle').setAttribute('aria-pressed', xhFavoritesOnly ? 'true' : 'false');
}

function xhTagChipHtml(tag) {
  return `<span class="tag-chip tag-chip--sm xh-tag">${esc(tag)}</span>`;
}

function buildCrosshairRow(x) {
  const tr = document.createElement('tr');
  tr.dataset.xhId = x.id;
  tr.className = xhSelectedIds.has(x.id) ? 'selected' : '';

  const tags = x.tags || [];
  const tagsHtml = tags.length
    ? tags.slice(0, 3).map(xhTagChipHtml).join(' ') + (tags.length > 3 ? ` <span class="tag-chip tag-chip--sm tag-chip--overflow">+${tags.length - 3}</span>` : '')
    : '<span class="text-muted">—</span>';

  const linked = accountsLinkedTo(x.id);
  const linkedHtml = linked.length
    ? `<div class="xh-linked" title="${esc(linked.map(a => a.nickname || a.username).join(', '))}">` +
        linked.slice(0, 4).map(a => `<span class="xh-linked__av" style="background:${avatarColorForId(a.id)}">${esc((a.nickname || a.username || '??').slice(0, 2).toUpperCase())}</span>`).join('') +
        (linked.length > 4 ? `<span class="xh-linked__more">+${linked.length - 4}</span>` : '') +
      `</div>`
    : '<span class="text-muted">—</span>';

  const favLabel = x.favorite ? 'Remove favorite' : 'Add favorite';
  tr.innerHTML = `
    <td><input type="checkbox" class="card-select-checkbox" data-xh-action="select" aria-label="Select ${esc(x.name)}" ${xhSelectedIds.has(x.id) ? 'checked' : ''} /></td>
    <td><button class="card-favorite-btn ${x.favorite ? 'active' : ''}" data-xh-action="favorite" title="${favLabel}" aria-label="${favLabel}" aria-pressed="${x.favorite ? 'true' : 'false'}">${x.favorite ? '★' : '☆'}</button></td>
    <td><canvas class="xh-thumb" data-xh-code-of="${esc(x.id)}" width="40" height="40" aria-label="Preview of ${esc(x.name)}"></canvas></td>
    <td>
      <div class="xh-name-cell">
        <span class="list-name" title="${esc(x.name)}">${esc(x.name)}</span>
      </div>
    </td>
    <td><code class="xh-code" title="${esc(x.code)}">${esc(x.code)}</code></td>
    <td>${tagsHtml}</td>
    <td>${linkedHtml}</td>
    <td><span class="list-mono">${x.copies || 0}</span></td>
    <td>
      <div class="list-actions">
        <button class="card-action-btn xh-copy-btn" data-xh-action="copy" title="Copy profile code" aria-label="Copy profile code">${XH_ICON_COPY}<span>Copy</span></button>
        <button class="card-action-btn" data-xh-action="edit" title="Edit" aria-label="Edit crosshair">${ICON_EDIT}</button>
        <button class="card-action-btn danger" data-xh-action="delete" title="Delete" aria-label="Delete crosshair">${ICON_TRASH}</button>
      </div>
    </td>
  `;
  return tr;
}

const XH_ICON_COPY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

/** Draw every <canvas data-xh-code-of="<crosshair id>"> under root. */
function paintCrosshairThumbs(root) {
  (root || document).querySelectorAll('canvas[data-xh-code-of]').forEach(cv => {
    const x = crosshairById(cv.dataset.xhCodeOf);
    if (!x) return;
    const size = parseInt(cv.getAttribute('width'), 10) || 34;
    renderCrosshairThumb(cv, x.code, size);
  });
}

// ─── List interactions ───────────────────────────────────────────────────────

document.getElementById('xh-list-body').addEventListener('click', e => {
  const row = e.target.closest('tr[data-xh-id]');
  if (!row) return;
  const id = row.dataset.xhId;
  const btn = e.target.closest('[data-xh-action]');
  if (!btn) { openCrosshairEditor(id); return; }   // click anywhere else on the row = edit
  const action = btn.dataset.xhAction;
  if (action === 'select') toggleCrosshairSelection(id, btn.checked);
  if (action === 'favorite') {
    const x = crosshairById(id);
    if (x) setCrosshairFavorite([id], !x.favorite);
  }
  if (action === 'copy') copyCrosshairCode(id, btn);
  if (action === 'edit') openCrosshairEditor(id);
  if (action === 'delete') openCrosshairDeleteModal([id]);
});

document.querySelectorAll('.xh-list thead th[data-sort]').forEach(th => {
  th.addEventListener('click', () => {
    xhSort = th.dataset.sort;
    document.getElementById('xh-sort').value = xhSort;
    _xhStore('vault-xh-sort', xhSort);
    renderCrosshairView();
  });
});

const _xhSearchInput = document.getElementById('xh-search');
_xhSearchInput.addEventListener('input', () => {
  xhSearch = _xhSearchInput.value;
  document.getElementById('xh-search-clear').classList.toggle('hidden', !xhSearch);
  renderCrosshairView();
});
document.getElementById('xh-search-clear').addEventListener('click', () => {
  _xhSearchInput.value = '';
  xhSearch = '';
  document.getElementById('xh-search-clear').classList.add('hidden');
  renderCrosshairView();
  _xhSearchInput.focus();
});
document.getElementById('xh-tag-filter').addEventListener('change', e => {
  xhTagFilter = e.target.value;
  renderCrosshairView();
});
document.getElementById('xh-fav-toggle').addEventListener('click', () => {
  xhFavoritesOnly = !xhFavoritesOnly;
  renderCrosshairView();
});
document.getElementById('xh-sort').addEventListener('change', e => {
  xhSort = e.target.value;
  _xhStore('vault-xh-sort', xhSort);
  renderCrosshairView();
});
document.getElementById('btn-xh-clear-filters').addEventListener('click', () => {
  xhSearch = ''; xhTagFilter = ''; xhFavoritesOnly = false;
  _xhSearchInput.value = '';
  document.getElementById('xh-search-clear').classList.add('hidden');
  renderCrosshairView();
});
document.getElementById('btn-xh-add').addEventListener('click', () => openCrosshairEditor(null));
document.getElementById('btn-xh-empty-add').addEventListener('click', () => openCrosshairEditor(null));
document.getElementById('btn-xh-import').addEventListener('click', openCrosshairImportModal);
document.getElementById('btn-xh-empty-import').addEventListener('click', openCrosshairImportModal);
document.getElementById('btn-xh-export').addEventListener('click', () => exportCrosshairs(null));

// ─── Copy ────────────────────────────────────────────────────────────────────

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    // WebView2 fallback (same approach as copyField in app-accounts.js)
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

function flashCopied(btn) {
  if (!btn) return;
  btn.classList.add('copied');
  const label = btn.querySelector('span');
  const orig = label ? label.textContent : null;
  if (label) label.textContent = 'Copied!';
  setTimeout(() => {
    btn.classList.remove('copied');
    if (label && orig !== null) label.textContent = orig;
  }, 1500);
}

async function copyCrosshairCode(id, btn) {
  const x = crosshairById(id);
  if (!x) return;
  const ok = await writeClipboard(x.code);   // always the stored, unmodified code
  if (!ok) { setStatus('Could not access the clipboard', ''); return; }
  flashCopied(btn);
  setStatus(`"${x.name}" copied — ${XH_COPY_HINT}`, 'active');
  const r = await api.mark_crosshair_copied(id);
  if (r && r.success) {
    x.copies = r.copies;
    x.last_copied_at = new Date().toISOString();
    if (appView === 'crosshairs') {
      const cell = document.querySelector(`tr[data-xh-id="${CSS.escape(id)}"] td:nth-child(8) .list-mono`);
      if (cell) cell.textContent = r.copies;
    }
  }
}

/** From an account row/card: copy the account's linked crosshair. */
function copyAccountCrosshair(accountId, btn) {
  const acc = accounts.find(a => a.id === accountId);
  if (!acc || !acc.crosshair_id) return;
  copyCrosshairCode(acc.crosshair_id, btn);
}

// ─── Favorites / selection / bulk ────────────────────────────────────────────

async function setCrosshairFavorite(ids, value) {
  const r = await api.set_crosshair_favorite(ids, value);
  if (r && r.success) {
    ids.forEach(id => { const x = crosshairById(id); if (x) x.favorite = value; });
    renderCrosshairView();
  }
}

function toggleCrosshairSelection(id, checked) {
  if (checked) xhSelectedIds.add(id); else xhSelectedIds.delete(id);
  const row = document.querySelector(`tr[data-xh-id="${CSS.escape(id)}"]`);
  if (row) row.classList.toggle('selected', checked);
  updateCrosshairBulkToolbar();
}

function clearCrosshairSelection() {
  xhSelectedIds.clear();
  document.querySelectorAll('#xh-list-body tr.selected').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll('#xh-list-body .card-select-checkbox').forEach(cb => { cb.checked = false; });
  updateCrosshairBulkToolbar();
}

function selectAllVisibleCrosshairs() {
  getVisibleCrosshairs().forEach(x => xhSelectedIds.add(x.id));
  document.querySelectorAll('#xh-list-body .card-select-checkbox').forEach(cb => { cb.checked = true; });
  document.querySelectorAll('#xh-list-body tr').forEach(el => el.classList.add('selected'));
  updateCrosshairBulkToolbar();
}

function updateCrosshairBulkToolbar() {
  const bar = document.getElementById('xh-bulk-toolbar');
  const n = xhSelectedIds.size;
  bar.classList.toggle('hidden', n === 0 || appView !== 'crosshairs');
  document.getElementById('xh-bulk-count').textContent = n;
  const chkAll = document.getElementById('xh-chk-select-all');
  const visibleIds = getVisibleCrosshairs().map(x => x.id);
  const sel = visibleIds.filter(id => xhSelectedIds.has(id)).length;
  chkAll.checked = visibleIds.length > 0 && sel === visibleIds.length;
  chkAll.indeterminate = sel > 0 && sel < visibleIds.length;
}

document.getElementById('xh-chk-select-all').addEventListener('change', e => {
  if (e.target.checked) selectAllVisibleCrosshairs(); else clearCrosshairSelection();
});
document.getElementById('btn-xh-bulk-select-all').addEventListener('click', selectAllVisibleCrosshairs);
document.getElementById('btn-xh-bulk-clear').addEventListener('click', clearCrosshairSelection);
document.getElementById('btn-xh-bulk-favorite').addEventListener('click', () => setCrosshairFavorite([...xhSelectedIds], true));
document.getElementById('btn-xh-bulk-unfavorite').addEventListener('click', () => setCrosshairFavorite([...xhSelectedIds], false));
document.getElementById('btn-xh-bulk-export').addEventListener('click', () => exportCrosshairs([...xhSelectedIds]));
document.getElementById('btn-xh-bulk-delete').addEventListener('click', () => openCrosshairDeleteModal([...xhSelectedIds]));
document.getElementById('btn-xh-bulk-tag').addEventListener('click', e => openCrosshairBulkTagPopup(e.currentTarget));

function openCrosshairBulkTagPopup(anchorBtn) {
  document.querySelectorAll('.tag-picker-popup').forEach(p => p.remove());
  const popup = document.createElement('div');
  popup.className = 'tag-picker-popup xh-tag-popup';
  const existing = allCrosshairTags();
  popup.innerHTML = `
    <input type="text" class="field-input xh-tag-popup__input" placeholder="New or existing tag…" maxlength="30" />
    <div class="tag-picker-list">${existing.map(t => `<button type="button" class="sidebar-footer-btn" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
  const rect = anchorBtn.getBoundingClientRect();
  popup.style.top = `${rect.top - 8}px`;
  popup.style.left = `${rect.left}px`;
  popup.style.transform = 'translateY(-100%)';
  document.body.appendChild(popup);
  const input = popup.querySelector('input');
  setTimeout(() => input.focus(), 30);

  const apply = async tag => {
    tag = (tag || '').trim();
    if (!tag) return;
    const r = await api.add_crosshair_tag([...xhSelectedIds], tag);
    popup.remove();
    document.removeEventListener('click', closePopup);
    if (r && r.success) {
      await loadCrosshairs();
      renderCrosshairView();
      setStatus(`Tagged ${r.count} crosshair(s) "${tag}"`, 'active');
    } else if (r) setStatus(r.error || 'Failed to add tag', '');
  };
  popup.addEventListener('click', e => {
    const b = e.target.closest('[data-tag]');
    if (b) apply(b.dataset.tag);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); apply(input.value); }
    if (e.key === 'Escape') { e.stopPropagation(); popup.remove(); }
  });
  const closePopup = e => {
    if (!popup.contains(e.target) && e.target !== anchorBtn) { popup.remove(); document.removeEventListener('click', closePopup); }
  };
  setTimeout(() => document.addEventListener('click', closePopup), 0);
}

// ─── Delete ──────────────────────────────────────────────────────────────────

function openCrosshairDeleteModal(ids) {
  xhPendingDeleteIds = ids.filter(id => crosshairById(id));
  if (!xhPendingDeleteIds.length) return;
  const names = xhPendingDeleteIds.map(id => crosshairById(id).name);
  const linkedCount = accounts.filter(a => xhPendingDeleteIds.includes(a.crosshair_id)).length;
  document.getElementById('xh-delete-text').innerHTML =
    (names.length === 1 ? `Delete <strong>${esc(names[0])}</strong>?` : `Delete <strong>${names.length}</strong> crosshairs?`) +
    (linkedCount ? `<br><span class="text-muted">${linkedCount} linked account(s) will be unlinked. The accounts themselves are not touched.</span>` : '');
  openModal('crosshair-delete');
}

document.getElementById('crosshair-delete-scrim').addEventListener('click', () => closeModal('crosshair-delete'));
document.getElementById('btn-xh-confirm-delete').addEventListener('click', async () => {
  const btn = document.getElementById('btn-xh-confirm-delete');
  btn.disabled = true;
  try {
    const r = await api.delete_crosshairs(xhPendingDeleteIds);
    if (r && r.success) {
      closeModal('crosshair-delete');
      if (xhEditingId && xhPendingDeleteIds.includes(xhEditingId)) closeModal('crosshair');
      xhPendingDeleteIds.forEach(id => xhSelectedIds.delete(id));
      await loadAccounts();            // reloads crosshairs too, refreshes account links
      setStatus(`${r.count} crosshair(s) deleted`, '');
    }
  } finally {
    btn.disabled = false;
  }
});

// ─── Editor modal ────────────────────────────────────────────────────────────

const _xhCodeInput = document.getElementById('inp-xh-code');

function openCrosshairEditor(id) {
  const x = id ? crosshairById(id) : null;
  xhEditingId = x ? x.id : null;
  document.getElementById('crosshair-modal-title').textContent = x ? 'Edit Crosshair' : 'Add Crosshair';
  document.getElementById('inp-xh-name').value = x ? x.name : '';
  _xhCodeInput.value = x ? x.code : '';
  document.getElementById('inp-xh-favorite').checked = x ? !!x.favorite : false;
  xhFormTags = x ? [...(x.tags || [])] : [];
  document.getElementById('inp-xh-tag').value = '';
  renderXhFormTags();
  renderXhLinkedAccounts();
  document.getElementById('btn-xh-delete-in-modal').classList.toggle('hidden', !x);
  document.getElementById('btn-xh-save').textContent = x ? 'Update Crosshair' : 'Save Crosshair';
  clearMsg(document.getElementById('crosshair-modal-error'));
  xhDiscardArmed = false;
  document.getElementById('xh-discard-hint').classList.add('hidden');
  xhPreviewSection = 'primary';
  openModal('crosshair');
  updateXhPreview();
  checkXhCode();
  xhFormSnapshot = captureXhFormSnapshot();
  setTimeout(() => (x ? document.getElementById('inp-xh-name') : _xhCodeInput).focus(), 60);
}

function captureXhFormSnapshot() {
  return JSON.stringify({
    name: document.getElementById('inp-xh-name').value,
    code: _xhCodeInput.value,
    favorite: document.getElementById('inp-xh-favorite').checked,
    tags: xhFormTags,
    links: [...document.querySelectorAll('#xh-linked-accounts input:checked')].map(i => i.value).sort(),
  });
}

function closeCrosshairModal(force) {
  const dirty = xhFormSnapshot !== null && xhFormSnapshot !== captureXhFormSnapshot();
  if (dirty && !force && !xhDiscardArmed) {
    xhDiscardArmed = true;
    document.getElementById('xh-discard-hint').classList.remove('hidden');
    return;
  }
  xhFormSnapshot = null;
  closeModal('crosshair');
}

document.getElementById('crosshair-scrim').addEventListener('click', () => closeCrosshairModal(false));
document.getElementById('btn-xh-cancel').addEventListener('click', () => closeCrosshairModal(false));
document.getElementById('btn-xh-close').addEventListener('click', () => closeCrosshairModal(false));
document.getElementById('btn-xh-save').addEventListener('click', saveCrosshairForm);
document.getElementById('btn-xh-copy-in-modal').addEventListener('click', async e => {
  const code = _xhCodeInput.value.trim();
  if (!code) return;
  const btn = e.currentTarget;
  if (await writeClipboard(code)) {
    flashCopied(btn);
    setStatus(`Code copied — ${XH_COPY_HINT}`, 'active');
    if (xhEditingId && crosshairById(xhEditingId) && crosshairById(xhEditingId).code === code) {
      api.mark_crosshair_copied(xhEditingId).then(r => { if (r && r.success) crosshairById(xhEditingId).copies = r.copies; });
    }
  }
});
document.getElementById('btn-xh-delete-in-modal').addEventListener('click', () => {
  if (xhEditingId) openCrosshairDeleteModal([xhEditingId]);
});
document.getElementById('btn-xh-paste').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) { _xhCodeInput.value = text.trim(); updateXhPreview(); checkXhCode(); }
  } catch (_) {
    setStatus('Clipboard read blocked — paste with Ctrl+V instead', '');
    _xhCodeInput.focus();
  }
});

_xhCodeInput.addEventListener('input', () => {
  updateXhPreview();
  clearTimeout(_xhCheckTimer);
  _xhCheckTimer = setTimeout(checkXhCode, 180);
});

// Tags input: Enter or comma adds; Backspace on empty removes last.
const _xhTagInput = document.getElementById('inp-xh-tag');
_xhTagInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    addXhFormTag(_xhTagInput.value);
    _xhTagInput.value = '';
  } else if (e.key === 'Backspace' && !_xhTagInput.value && xhFormTags.length) {
    xhFormTags.pop();
    renderXhFormTags();
  }
});
_xhTagInput.addEventListener('blur', () => {
  if (_xhTagInput.value.trim()) { addXhFormTag(_xhTagInput.value); _xhTagInput.value = ''; }
});

function addXhFormTag(raw) {
  const tag = (raw || '').replace(/,/g, '').trim().slice(0, 30);
  if (!tag || xhFormTags.some(t => t.toLowerCase() === tag.toLowerCase()) || xhFormTags.length >= 12) return;
  xhFormTags.push(tag);
  renderXhFormTags();
}

function renderXhFormTags() {
  const row = document.getElementById('xh-form-tags');
  row.innerHTML = xhFormTags.map((t, i) =>
    `<span class="tag-chip xh-tag">${esc(t)}<button type="button" class="tag-chip-remove" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`
  ).join('');
  const suggestions = allCrosshairTags().filter(t => !xhFormTags.some(f => f.toLowerCase() === t.toLowerCase())).slice(0, 8);
  document.getElementById('xh-tag-suggestions').innerHTML = suggestions.map(t =>
    `<button type="button" class="xh-tag-suggest" data-tag="${esc(t)}">+ ${esc(t)}</button>`).join('');
}
document.getElementById('xh-form-tags').addEventListener('click', e => {
  const b = e.target.closest('.tag-chip-remove');
  if (!b) return;
  xhFormTags.splice(parseInt(b.dataset.i, 10), 1);
  renderXhFormTags();
});
document.getElementById('xh-tag-suggestions').addEventListener('click', e => {
  const b = e.target.closest('[data-tag]');
  if (b) addXhFormTag(b.dataset.tag);
});

function renderXhLinkedAccounts() {
  const box = document.getElementById('xh-linked-accounts');
  if (!accounts.length) {
    box.innerHTML = '<p class="field-hint">No accounts in the vault yet.</p>';
    return;
  }
  const sorted = [...accounts].sort((a, b) => (a.nickname || a.username || '').localeCompare(b.nickname || b.username || ''));
  box.innerHTML = sorted.map(a => {
    const checked = xhEditingId && a.crosshair_id === xhEditingId;
    const other = a.crosshair_id && a.crosshair_id !== xhEditingId ? crosshairById(a.crosshair_id) : null;
    return `<label class="xh-link-row">
      <input type="checkbox" value="${esc(a.id)}" ${checked ? 'checked' : ''} />
      <span class="xh-linked__av" style="background:${avatarColorForId(a.id)}">${esc((a.nickname || a.username || '??').slice(0, 2).toUpperCase())}</span>
      <span class="xh-link-row__name">${esc(a.nickname || a.username)}</span>
      ${other ? `<span class="xh-link-row__other" title="Checking this moves the account off ${esc(other.name)}">uses ${esc(other.name)}</span>` : ''}
    </label>`;
  }).join('');
}

function updateXhPreview() {
  const parsed = parseCrosshairCode(_xhCodeInput.value);
  const canvas = document.getElementById('xh-preview-canvas');
  const status = document.getElementById('xh-preview-status');

  // Section tabs: Primary always; ADS/Sniper only when the code defines them.
  document.querySelectorAll('.xh-section-tab').forEach(tab => {
    const s = tab.dataset.section;
    const available = s === 'primary' || (s === 'ads' && parsed.hasAds) || (s === 'sniper' && parsed.hasSniper);
    tab.classList.toggle('hidden', !available);
    if (!available && xhPreviewSection === s) xhPreviewSection = 'primary';
  });
  document.querySelectorAll('.xh-section-tab').forEach(t => t.classList.toggle('active', t.dataset.section === xhPreviewSection));
  document.querySelectorAll('.xh-bg-btn').forEach(b => b.classList.toggle('active', b.dataset.bg === xhPreviewBg));
  document.querySelectorAll('.xh-zoom-btn').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.zoom) === xhPreviewZoom));

  renderCrosshair(canvas, parsed, { section: xhPreviewSection, bg: xhPreviewBg, scale: xhPreviewZoom, width: 300, height: 200 });

  const readout = document.getElementById('xh-readout');
  if (!_xhCodeInput.value.trim()) {
    status.textContent = 'Paste a profile code to preview it';
    status.className = 'xh-preview-status';
    readout.innerHTML = '';
    return;
  }
  if (!parsed.ok) {
    status.textContent = 'Preview unavailable — the code can still be saved and copied';
    status.className = 'xh-preview-status xh-preview-status--warn';
    readout.innerHTML = '';
    return;
  }
  const notes = [];
  if (!parsed.hasAds) notes.push('ADS uses Primary');
  else if (parsed.adsCopiesPrimary) notes.push('ADS copies Primary');
  if (parsed.unknown.length) notes.push(`${parsed.unknown.length} unrecognized setting${parsed.unknown.length === 1 ? '' : 's'} (kept as-is)`);
  status.textContent = notes.join(' · ') || 'Preview at rest — spread from moving/firing not shown';
  status.className = 'xh-preview-status' + (parsed.unknown.length ? ' xh-preview-status--warn' : '');
  if (parsed.unknown.length) status.title = `Not recognized: ${parsed.unknown.join(', ')}`;
  else status.removeAttribute('title');

  let rows;
  if (xhPreviewSection === 'sniper') {
    const S = parsed.sniper;
    rows = [['Center dot', S.dot ? 'On' : 'Off'], ['Color', S.color.name], ['Thickness', S.thickness], ['Opacity', `${Math.round(S.opacity * 100)}%`]];
  } else {
    rows = describeReticle(xhPreviewSection === 'ads' ? parsed.ads : parsed.primary);
  }
  readout.innerHTML = rows.map(([k, v]) => `<div class="xh-readout__row"><span>${esc(k)}</span><span>${esc(String(v))}</span></div>`).join('');
}

document.querySelectorAll('.xh-section-tab').forEach(tab => tab.addEventListener('click', () => {
  xhPreviewSection = tab.dataset.section; updateXhPreview();
}));
document.querySelectorAll('.xh-bg-btn').forEach(b => b.addEventListener('click', () => {
  xhPreviewBg = b.dataset.bg; _xhStore('vault-xh-bg', xhPreviewBg); updateXhPreview();
}));
document.querySelectorAll('.xh-zoom-btn').forEach(b => b.addEventListener('click', () => {
  xhPreviewZoom = parseFloat(b.dataset.zoom); _xhStore('vault-xh-zoom', String(xhPreviewZoom)); updateXhPreview();
}));

async function checkXhCode() {
  const warnEl = document.getElementById('xh-code-warning');
  const dupEl = document.getElementById('xh-code-duplicate');
  const code = _xhCodeInput.value;
  if (!code.trim()) { clearMsg(warnEl); dupEl.classList.add('hidden'); return; }
  const r = await api.check_crosshair_code(code, xhEditingId);
  if (_xhCodeInput.value !== code) return;   // stale response
  if (!r || !r.success) return;
  if (r.warning) showMsg(warnEl, r.warning); else clearMsg(warnEl);
  if (r.duplicate) {
    dupEl.innerHTML = `Already saved as <strong>${esc(r.duplicate.name)}</strong>. <button type="button" class="link-btn" data-open="${esc(r.duplicate.id)}">Open it</button>`;
    dupEl.classList.remove('hidden');
  } else {
    dupEl.classList.add('hidden');
  }
}
document.getElementById('xh-code-duplicate').addEventListener('click', e => {
  const b = e.target.closest('[data-open]');
  if (b) { closeCrosshairModal(true); openCrosshairEditor(b.dataset.open); }
});

async function saveCrosshairForm() {
  const errEl = document.getElementById('crosshair-modal-error');
  clearMsg(errEl);
  if (_xhTagInput.value.trim()) { addXhFormTag(_xhTagInput.value); _xhTagInput.value = ''; }
  const payload = {
    id: xhEditingId,
    name: document.getElementById('inp-xh-name').value.trim(),
    code: _xhCodeInput.value.trim(),
    favorite: document.getElementById('inp-xh-favorite').checked,
    tags: xhFormTags,
  };
  if (!payload.name) { showMsg(errEl, 'Give the crosshair a name.'); return; }
  if (!payload.code) { showMsg(errEl, 'Paste a profile code.'); return; }

  const btn = document.getElementById('btn-xh-save');
  btn.disabled = true;
  try {
    const r = await api.save_crosshair(payload);
    if (!r || !r.success) { showMsg(errEl, (r && r.error) || 'Failed to save crosshair.'); return; }
    const savedId = r.crosshair.id;

    // Apply account link changes (link checked, unlink unchecked ones that pointed here).
    const wanted = new Set([...document.querySelectorAll('#xh-linked-accounts input:checked')].map(i => i.value));
    const ops = [];
    accounts.forEach(a => {
      const linkedHere = a.crosshair_id === savedId;
      if (wanted.has(a.id) && !linkedHere) ops.push(api.set_account_crosshair(a.id, savedId));
      if (!wanted.has(a.id) && linkedHere) ops.push(api.set_account_crosshair(a.id, null));
    });
    for (const op of ops) await op;

    xhFormSnapshot = null;
    closeModal('crosshair');
    await loadAccounts();
    setStatus(`"${payload.name}" ${xhEditingId ? 'updated' : 'saved'}`, 'active');
  } catch (e) {
    console.error(e);
    showMsg(errEl, 'An unexpected error occurred.');
  } finally {
    btn.disabled = false;
  }
}

// ─── Import / export ─────────────────────────────────────────────────────────

function openCrosshairImportModal() {
  document.getElementById('inp-xh-import').value = '';
  clearMsg(document.getElementById('xh-import-error'));
  clearMsg(document.getElementById('xh-import-result'));
  openModal('crosshair-import');
  setTimeout(() => document.getElementById('inp-xh-import').focus(), 60);
}

function _xhImportSummary(r) {
  const parts = [`${r.added} added`];
  if (r.duplicates) parts.push(`${r.duplicates} already saved`);
  if (r.invalid) parts.push(`${r.invalid} skipped (invalid)`);
  return parts.join(' · ');
}

async function _xhAfterImport(r) {
  const resEl = document.getElementById('xh-import-result');
  const errEl = document.getElementById('xh-import-error');
  if (!r) return;
  if (r.cancelled) return;
  if (!r.success) { showMsg(errEl, r.error || 'Import failed.'); return; }
  clearMsg(errEl);
  showMsg(resEl, _xhImportSummary(r));
  if (r.added) {
    await loadAccounts();
    setStatus(`Imported crosshairs: ${_xhImportSummary(r)}`, 'active');
  }
}

document.getElementById('crosshair-import-scrim').addEventListener('click', () => closeModal('crosshair-import'));
document.getElementById('btn-xh-import-text').addEventListener('click', async () => {
  const text = document.getElementById('inp-xh-import').value;
  if (!text.trim()) { showMsg(document.getElementById('xh-import-error'), 'Paste codes or JSON first.'); return; }
  _xhAfterImport(await api.import_crosshairs(text));
});
document.getElementById('btn-xh-import-file').addEventListener('click', async () => {
  _xhAfterImport(await api.import_crosshairs_file());
});

/** Bundled pro/style pack (ui/crosshair-pack.js). Already-saved codes are skipped. */
async function importProPack() {
  const r = await api.import_crosshairs(JSON.stringify({ crosshairs: XH_PRO_PACK }));
  if (!r) return;
  if (!r.success) { setStatus(r.error || 'Pro pack import failed', ''); return; }
  if (!document.getElementById('crosshair-import-modal').classList.contains('hidden')) {
    showMsg(document.getElementById('xh-import-result'), `Pro pack: ${_xhImportSummary(r)}`);
  }
  if (r.added) await loadAccounts();
  setStatus(`Pro pack: ${_xhImportSummary(r)}`, 'active');
}
document.getElementById('btn-xh-import-pack').addEventListener('click', importProPack);
document.getElementById('btn-xh-empty-pack').addEventListener('click', importProPack);

async function exportCrosshairs(ids) {
  const r = await api.export_crosshairs(ids && ids.length ? ids : null);
  if (!r) return;
  if (r.cancelled) return;
  if (r.success) setStatus(`Exported ${r.count} crosshair(s) to ${r.path}`, 'active');
  else setStatus(r.error || 'Export failed', '');
}

// ─── Account modal integration ───────────────────────────────────────────────

function populateAccountCrosshairSelect(selectedId) {
  const sel = document.getElementById('inp-account-crosshair');
  if (!sel) return;
  const sorted = [...crosshairs].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  sel.innerHTML = `<option value="">— None —</option>` +
    sorted.map(x => `<option value="${esc(x.id)}">${x.favorite ? '★ ' : ''}${esc(x.name)}</option>`).join('');
  sel.value = selectedId && crosshairById(selectedId) ? selectedId : '';
  updateAccountCrosshairPreview();
}

function updateAccountCrosshairPreview() {
  const sel = document.getElementById('inp-account-crosshair');
  const cv = document.getElementById('account-xh-thumb');
  if (!sel || !cv) return;
  const x = crosshairById(sel.value);
  cv.classList.toggle('hidden', !x);
  if (x) renderCrosshairThumb(cv, x.code, 34);
}
document.getElementById('inp-account-crosshair').addEventListener('change', updateAccountCrosshairPreview);

/** After add/update_account succeeds: persist the crosshair link if it changed. */
async function saveAccountCrosshairLink(accountId, previousId) {
  const sel = document.getElementById('inp-account-crosshair');
  const next = sel ? (sel.value || null) : null;
  if ((previousId || null) === next) return;
  const r = await api.set_account_crosshair(accountId, next);
  if (r && !r.success) setStatus(r.error || 'Failed to link crosshair', '');
}

// ─── Restore per-viewer preferences ──────────────────────────────────────────

(function restoreXhPrefs() {
  const sort = _xhRead('vault-xh-sort');
  if (sort) { xhSort = sort; document.getElementById('xh-sort').value = sort; }
  const bg = _xhRead('vault-xh-bg');
  if (bg && XH_BACKGROUNDS[bg]) xhPreviewBg = bg;
  const zoom = parseFloat(_xhRead('vault-xh-zoom'));
  if ([1, 2, 4].includes(zoom)) xhPreviewZoom = zoom;
})();

/** Called once after unlock (from loadAccounts) to restore the last tab. */
let _xhViewRestored = false;
function restoreAppViewOnce() {
  if (_xhViewRestored) return;
  _xhViewRestored = true;
  const last = _xhRead('vault-app-view');
  if (last === 'crosshairs' || last === 'pro') setAppView(last);
}
