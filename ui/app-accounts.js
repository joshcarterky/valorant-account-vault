/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Accounts: grid render, card, CRUD modal, launch
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── State ───────────────────────────────────────────────────────────────────
let accounts = [];
let editingId = null;
let pendingDeleteId = null;
let searchQuery = '';
let sortOrder = 'custom';
let selectedAccountTagIds = [];
let accountFormSnapshot = null;
let selectedIds = new Set();
let pendingArchivedLaunch = null;   // { id, nickname } while the confirm modal is open

// ─── Account grid ────────────────────────────────────────────────────────────

async function loadAccounts() {
  accounts = await api.get_accounts();
  await loadOrganizationData();
  await loadCategoryOrders();
  await loadUiPrefs();
  await loadCrosshairs();
  renderView();
  renderCrosshairView();
  restoreAppViewOnce();
}

// Event delegation for card/list-row buttons — avoids inline onclick (blocked
// in some WebView2 contexts). Shared by the grid (.account-card) and the list
// view (<tr>) since both carry the same data-id/data-nickname/data-username
// attributes and data-action buttons.
function handleAccountGridClick(e) {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id       = row.dataset.id;
  const nickname = row.dataset.nickname;
  const action   = btn.dataset.action;
  if (action === 'edit')         openEditModal(id);
  if (action === 'delete')       openDeleteModal(id, nickname);
  if (action === 'launch')       launchAccount(id, nickname);
  if (action === 'export')       exportAccount(id);
  if (action === 'tracker')      openTracker(id);
  if (action === 'copy-user')    copyField(btn, row.dataset.username);
  if (action === 'copy-pass')    copyPassword(btn, id);
  if (action === 'copy-crosshair') copyAccountCrosshair(id, btn);
  if (action === 'avatar-color') openAvatarColorPicker(id, btn);
  if (action === 'select')       toggleAccountSelection(id, btn.checked);
  if (action === 'favorite') {
    const acc = accounts.find(a => a.id === id);
    if (acc) toggleFavorite(id, !acc.is_favorite);
  }
  if (action === 'archive')       setArchived(id, true);
  if (action === 'restore')       setArchived(id, false);
  if (action === 'move-up')       moveAccountInCustomOrder(id, -1);
  if (action === 'move-down')     moveAccountInCustomOrder(id, 1);
}
document.getElementById('account-grid').addEventListener('click', handleAccountGridClick);
document.getElementById('account-list-body').addEventListener('click', handleAccountGridClick);

async function toggleFavorite(id, value) {
  const result = await api.bulk_set_favorite([id], value);
  if (result.success) await loadAccounts();
}

async function setArchived(id, value) {
  const result = await api.bulk_set_archived([id], value);
  if (result.success) {
    await loadAccounts();
    setStatus(value ? 'Account archived' : 'Account restored', 'active');
  }
}

function moveAccountInCustomOrder(id, direction) {
  const visible = getVisibleAccounts();
  const index = visible.findIndex(a => a.id === id);
  const newIndex = index + direction;
  if (index === -1 || newIndex < 0 || newIndex >= visible.length) return;
  const ids = visible.map(a => a.id);
  [ids[index], ids[newIndex]] = [ids[newIndex], ids[index]];
  persistCustomOrder(ids);
}

async function persistCustomOrder(ids) {
  const result = await api.set_account_order(scopeToOrderKey(sidebarScope), ids);
  if (result.success) {
    await loadCategoryOrders();
    renderView();
  }
}

const AVATAR_COLORS = [
  '#FF4655','#E84393','#9B59B6','#5B6EE8','#2196F3',
  '#00BCD4','#26A69A','#4CAF50','#F5A623','#FF7043',
];

function avatarColorForId(id) {
  const stored = (JSON.parse(localStorage.getItem('vault-avatar-colors') || '{}'));
  if (stored[id]) return stored[id];
  // deterministic fallback from id hash
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function saveAvatarColor(id, color) {
  const stored = JSON.parse(localStorage.getItem('vault-avatar-colors') || '{}');
  stored[id] = color;
  localStorage.setItem('vault-avatar-colors', JSON.stringify(stored));
}

function buildCard(acc) {
  const el = document.createElement('div');
  el.className = 'account-card' + (selectedIds.has(acc.id) ? ' selected' : '');
  el.dataset.id = acc.id;
  el.dataset.nickname = acc.nickname;
  el.dataset.username = acc.username || '';
  el.dataset.password = acc.password || '';   // stripped by get_accounts; used only for copy
  el.draggable = true;

  const initials   = (acc.nickname || acc.username || '??').slice(0, 2).toUpperCase();
  const maskedUser = maskUser(acc.username);
  const avatarColor = avatarColorForId(acc.id);
  const emailHtml  = acc.email
    ? `<a class="card-email" href="mailto:${esc(acc.email)}" title="Open email client">${esc(acc.email)}</a>`
    : '';
  const rankHtml   = acc.rank ? `<span class="card-rank">${esc(acc.rank)}</span>` : '';
  const category   = acc.category_id ? categoryById(acc.category_id) : null;
  const categoryHtml = category
    ? `<span class="category-badge" style="color:${category.color};background:${category.color}22;border-color:${category.color}55">${iconSvg(category.icon, 10)}${esc(category.name)}</span>`
    : '';
  const tagIds = acc.tag_ids || [];
  const visibleTagIds = tagIds.slice(0, 3);
  const overflowCount = tagIds.length - visibleTagIds.length;
  const tagsHtml = tagIds.length
    ? `<div class="card-tag-row">${visibleTagIds.map(id => {
        const t = tagById(id);
        return t ? `<span class="tag-chip tag-chip--sm" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">${esc(t.name)}</span>` : '';
      }).join('')}${overflowCount > 0 ? `<span class="tag-chip tag-chip--sm tag-chip--overflow">+${overflowCount}</span>` : ''}</div>`
    : '';
  const archivedHtml = acc.is_archived ? `<span class="card-archived-badge">Archived</span>` : '';
  const notesHtml  = acc.notes ? `<p class="card-notes">${esc(acc.notes)}</p>` : '';
  const lastUsed   = timeAgo(acc.last_used_at);
  const lastUsedHtml = lastUsed ? `<span class="card-last-used">Last used: ${lastUsed}</span>` : '';
  const favoriteLabel = acc.is_favorite ? 'Remove favorite' : 'Add favorite';
  const archiveLabel = acc.is_archived ? 'Restore' : 'Archive';
  const reorderHtml = sortOrder === 'custom' ? `
        <button class="card-action-btn" title="Move up" aria-label="Move up" data-action="move-up">${ICON_UP}</button>
        <button class="card-action-btn" title="Move down" aria-label="Move down" data-action="move-down">${ICON_DOWN}</button>` : '';

  el.innerHTML = `
    <label class="card-select-wrap" title="Select">
      <input type="checkbox" class="card-select-checkbox" data-action="select" aria-label="Select ${escAttr(acc.nickname || acc.username)}" ${selectedIds.has(acc.id) ? 'checked' : ''} />
    </label>
    <div class="card-head">
      <div class="card-avatar-wrap">
        <div class="card-avatar" style="background:${avatarColor}">${esc(initials)}</div>
        <button class="card-avatar-edit" data-action="avatar-color" title="Change color" aria-label="Change avatar color">
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
          </svg>
        </button>
      </div>
      <div class="card-meta">
        <div class="card-nickname">
          ${esc(acc.nickname || acc.username)}
          <button class="card-favorite-btn ${acc.is_favorite ? 'active' : ''}" data-action="favorite" title="${favoriteLabel}" aria-label="${favoriteLabel}" aria-pressed="${acc.is_favorite ? 'true' : 'false'}">${acc.is_favorite ? '★' : '☆'}</button>
        </div>
        <div class="card-username">${esc(maskedUser)}</div>
        ${rankHtml}
        ${categoryHtml}
        ${archivedHtml}
        ${emailHtml}
        ${lastUsedHtml}
      </div>
      <div class="card-actions">
        ${reorderHtml}
        <button class="card-action-btn" title="Edit" aria-label="Edit account" data-action="edit">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        <button class="card-action-btn" title="${archiveLabel}" aria-label="${archiveLabel} account" data-action="${acc.is_archived ? 'restore' : 'archive'}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><line x1="10" y1="12" x2="14" y2="12"/>
          </svg>
        </button>
        <button class="card-action-btn" title="Export" aria-label="Export account" data-action="export">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </button>
        <button class="card-action-btn danger" title="Delete" aria-label="Delete account" data-action="delete">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14H6L5 6"/>
            <path d="M10 11v6M14 11v6"/>
            <path d="M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    </div>
    ${tagsHtml}
    ${notesHtml}
    <div class="card-copy-row">
      <button class="btn-copy" data-action="copy-user" title="Copy username">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
        Copy Username
      </button>
      <button class="btn-copy" data-action="copy-pass" title="Copy password">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        Copy Password
      </button>
      ${xhCardButtonHtml(acc)}
    </div>
    <div class="card-footer">
      <button class="btn btn-launch" data-action="launch">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="5 3 19 12 5 21 5 3"/>
        </svg>
        Launch
      </button>
      <button class="btn btn-tracker" data-action="tracker" title="View on Tracker.gg">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
          <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
        </svg>
        Tracker
      </button>
    </div>
  `;
  attachDragHandlers(el, acc.id);
  return el;
}

async function copyPassword(btn, id) {
  const res = await api.get_account_password(id);
  if (res && res.success) copyField(btn, res.password);
}

async function copyField(btn, value) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // fallback for WebView2
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  const orig = btn.innerHTML;
  btn.innerHTML = btn.innerHTML.replace(/Copy \w+/, 'Copied!');
  btn.classList.add('copied');
  setTimeout(() => { btn.innerHTML = orig; btn.classList.remove('copied'); }, 1500);
}

function openAvatarColorPicker(id, anchorBtn) {
  // remove any existing picker
  document.querySelectorAll('.avatar-color-picker').forEach(p => p.remove());

  const picker = document.createElement('div');
  picker.className = 'avatar-color-picker';
  picker.innerHTML = AVATAR_COLORS.map(c =>
    `<button class="avatar-swatch" style="background:${c}" data-color="${c}" aria-label="Color ${c}"></button>`
  ).join('');

  const rect = anchorBtn.getBoundingClientRect();
  picker.style.top  = `${rect.bottom + 6}px`;
  picker.style.left = `${rect.left}px`;
  document.body.appendChild(picker);

  picker.addEventListener('click', e => {
    const color = e.target.dataset.color;
    if (!color) return;
    saveAvatarColor(id, color);
    picker.remove();
    // update avatar in place
    const card = document.querySelector(`.account-card[data-id="${id}"]`);
    if (card) card.querySelector('.card-avatar').style.background = color;
  });

  const close = e => { if (!picker.contains(e.target)) { picker.remove(); document.removeEventListener('click', close); } };
  setTimeout(() => document.addEventListener('click', close), 0);
}

// ─── Add / Edit modal ────────────────────────────────────────────────────────

// Suggest sellers already used on other accounts in the "Purchased From" field.
function fillPurchasedFromOptions() {
  const names = [...new Set(accounts.map(a => (a.purchased_from || '').trim()).filter(Boolean))].sort();
  document.getElementById('purchased-from-options').innerHTML = names.map(n => `<option value="${escAttr(n)}"></option>`).join('');
}

document.getElementById('btn-export').addEventListener('click', exportAccounts);
document.getElementById('btn-import').addEventListener('click', async () => {
  const r = await api.import_accounts_file();
  if (!r || r.cancelled) return;
  if (!r.success) { setStatus(r.error || 'Import failed', ''); return; }
  await loadAccounts();
  let msg = `Imported ${r.added} account${r.added === 1 ? '' : 's'}`;
  if (r.skipped) msg += `, skipped ${r.skipped} already in the vault`;
  if (r.no_password) msg += ` (${r.no_password} without a password: edit them to add one)`;
  setStatus(msg, 'active');
});
document.getElementById('btn-add-account').addEventListener('click', openAddModal);
document.getElementById('btn-empty-add').addEventListener('click', openAddModal);

document.getElementById('account-scrim').addEventListener('click', closeAccountModal);
document.getElementById('btn-cancel-account').addEventListener('click', closeAccountModal);
document.getElementById('btn-save-account').addEventListener('click', () => saveAccount(false));
document.getElementById('btn-save-launch-account').addEventListener('click', () => saveAccount(true));
document.getElementById('btn-toggle-pw').addEventListener('click', togglePwVisibility);
document.getElementById('btn-toggle-email-pw').addEventListener('click', toggleEmailPwVisibility);

// Copy / paste buttons on account form inputs (username, password, email, email password).
document.querySelectorAll('#account-modal [data-copy-target]').forEach(btn => {
  btn.addEventListener('click', () => copyInputValue(btn, btn.dataset.copyTarget));
});
document.querySelectorAll('#account-modal [data-paste-target]').forEach(btn => {
  btn.addEventListener('click', () => pasteIntoInput(btn.dataset.pasteTarget));
});

// ─── Password generator / past passwords ───────────────────────────────────

function generatePassword(length = 20) {
  // ponytail: rejection sampling keeps it unbiased; no ambiguous-character filtering.
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?';
  const out = [];
  const buf = new Uint8Array(64);
  while (out.length < length) {
    crypto.getRandomValues(buf);
    for (const b of buf) if (b < 256 - (256 % chars.length) && out.length < length) out.push(chars[b % chars.length]);
  }
  return out.join('');
}

function setFormPassword(value) {
  const inp = document.getElementById('inp-password');
  inp.value = value;
  inp.type = 'text';           // show what was filled in so it can be checked
  inp.dispatchEvent(new Event('input', { bubbles: true }));
}

document.getElementById('btn-gen-pw').addEventListener('click', () => {
  setFormPassword(generatePassword());
  setStatus('Generated a 20-character password', 'active');
});

document.getElementById('btn-past-pw').addEventListener('click', async e => {
  e.stopPropagation();
  const rect = e.currentTarget.getBoundingClientRect();   // currentTarget is null after the await
  document.querySelectorAll('.past-pw-menu').forEach(m => m.remove());
  const r = await api.get_past_passwords();
  const list = (r && r.success && r.passwords) || [];
  const menu = document.createElement('div');
  menu.className = 'past-pw-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = list.length
    ? list.map((p, i) => `<button type="button" role="menuitem" class="past-pw-item" data-i="${i}">
        <span class="past-pw-item__pw">${esc(maskUser(p.password))}</span>
        <span class="past-pw-item__from">${esc(p.account)}${p.current ? '' : ' (old)'}</span></button>`).join('')
    : '<div class="past-pw-empty">No saved passwords yet.</div>';
  menu.style.top = `${rect.bottom + 6}px`;
  menu.style.left = `${Math.max(8, rect.right - 280)}px`;
  document.body.appendChild(menu);
  menu.querySelector('button')?.focus();
  menu.addEventListener('click', ev => {
    const item = ev.target.closest('[data-i]');
    if (!item) return;
    setFormPassword(list[+item.dataset.i].password);
    menu.remove();
  });
  const close = ev => {
    if (ev.type === 'keydown' && ev.key !== 'Escape') return;
    if (ev.type === 'click' && menu.contains(ev.target)) return;
    menu.remove();
    document.removeEventListener('click', close);
    document.removeEventListener('keydown', close);
  };
  setTimeout(() => { document.addEventListener('click', close); document.addEventListener('keydown', close); }, 0);
});

async function copyInputValue(btn, inputId) {
  const value = document.getElementById(inputId).value;
  if (!value) { setStatus('Nothing to copy', ''); return; }
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // fallback for WebView2
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  if (btn._copiedTimer) clearTimeout(btn._copiedTimer);
  else btn._origIcon = btn.innerHTML;
  btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  btn.classList.add('copied');
  btn._copiedTimer = setTimeout(() => {
    btn.innerHTML = btn._origIcon; btn.classList.remove('copied'); btn._copiedTimer = null;
  }, 1200);
}

async function pasteIntoInput(inputId) {
  const inp = document.getElementById(inputId);
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return;
    inp.value = text.trim();
    // fire input so duplicate checks / email link / dirty tracking update
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.focus();
  } catch (_) {
    setStatus('Clipboard read blocked — paste with Ctrl+V instead', '');
    inp.focus();
  }
}
document.getElementById('inp-email').addEventListener('input', () => { updateEmailLink(); checkDuplicateEmail(); });
document.getElementById('inp-username').addEventListener('input', checkDuplicateUsername);
document.getElementById('inp-email-provider').addEventListener('change', onProviderChange);
document.getElementById('inp-email-custom-url').addEventListener('input', updateEmailLink);
document.getElementById('btn-add-tag-to-account').addEventListener('click', e => openTagPickerForAccount(e.currentTarget));
document.getElementById('discard-confirm-scrim').addEventListener('click', () => closeModal('discard-confirm'));
document.getElementById('btn-confirm-discard').addEventListener('click', () => {
  closeModal('discard-confirm');
  closeModal('account');
});

function openAddModal() {
  editingId = null;
  document.getElementById('account-modal-title').textContent = 'Add Account';
  document.getElementById('inp-edit-id').value = '';
  document.getElementById('inp-nickname').value = '';
  document.getElementById('inp-username').value = '';
  document.getElementById('inp-email').value = '';
  document.getElementById('inp-email-password').value = '';
  document.getElementById('inp-password').value = '';
  document.getElementById('inp-notes').value = '';
  document.getElementById('inp-tracker-url').value = '';
  ['inp-purchased-from', 'inp-purchase-price', 'inp-purchase-date',
   'inp-restriction', 'inp-restriction-until', 'inp-restriction-note'].forEach(id => { document.getElementById(id).value = ''; });
  fillPurchasedFromOptions();
  document.getElementById('inp-email-provider').value = '';
  document.getElementById('inp-email-custom-url').value = '';
  document.getElementById('email-custom-url-group').style.display = 'none';
  document.getElementById('inp-rank').value = '';
  document.getElementById('inp-favorite').checked = false;
  document.getElementById('inp-archived').checked = false;
  populateCategorySelect('');
  populateAccountCrosshairSelect(null);
  selectedAccountTagIds = [];
  renderAccountTagChips();
  document.getElementById('pw-keep-hint').classList.add('hidden');
  document.getElementById('pw-req-star').classList.remove('hidden');
  document.getElementById('btn-save-account').textContent = 'Save Account';
  clearMsg(document.getElementById('account-modal-error'));
  clearMsg(document.getElementById('dup-username-warning'));
  clearMsg(document.getElementById('dup-email-warning'));
  updateEmailLink();
  openModal('account');
  accountFormSnapshot = captureAccountFormSnapshot();
  setTimeout(() => document.getElementById('inp-nickname').focus(), 60);
}

async function openEditModal(id) {
  const full = await api.get_account_for_edit(id);
  const acc = full.success ? full : accounts.find(a => a.id === id);
  if (!acc) return;
  editingId = id;
  document.getElementById('account-modal-title').textContent = 'Edit Account';
  document.getElementById('inp-edit-id').value = id;
  document.getElementById('inp-nickname').value = acc.nickname;
  document.getElementById('inp-username').value = acc.username;
  document.getElementById('inp-email').value = acc.email || '';
  document.getElementById('inp-email-password').value = acc.email_password || '';
  document.getElementById('inp-password').value = acc.password || '';
  document.getElementById('inp-notes').value = acc.notes || '';
  document.getElementById('inp-tracker-url').value = acc.tracker_url || '';
  document.getElementById('inp-purchased-from').value = acc.purchased_from || '';
  document.getElementById('inp-purchase-price').value = acc.purchase_price || '';
  document.getElementById('inp-purchase-date').value = acc.purchase_date || '';
  document.getElementById('inp-restriction').value = acc.restriction || '';
  document.getElementById('inp-restriction-until').value = acc.restriction_until || '';
  document.getElementById('inp-restriction-note').value = acc.restriction_note || '';
  fillPurchasedFromOptions();
  document.getElementById('inp-favorite').checked = !!acc.is_favorite;
  document.getElementById('inp-archived').checked = !!acc.is_archived;
  populateCategorySelect(acc.category_id || '');
  populateAccountCrosshairSelect(acc.crosshair_id || null);
  selectedAccountTagIds = [...(acc.tag_ids || [])];
  renderAccountTagChips();

  // Restore email provider
  const savedUrl = acc.email_url || '';
  const select = document.getElementById('inp-email-provider');
  const knownOption = [...select.options].find(o => o.value === savedUrl && o.value !== '' && o.value !== 'custom');
  if (knownOption) {
    select.value = savedUrl;
    document.getElementById('inp-email-custom-url').value = '';
    document.getElementById('email-custom-url-group').style.display = 'none';
  } else if (savedUrl) {
    select.value = 'custom';
    document.getElementById('inp-email-custom-url').value = savedUrl;
    document.getElementById('email-custom-url-group').style.display = '';
  } else {
    select.value = '';
    document.getElementById('inp-email-custom-url').value = '';
    document.getElementById('email-custom-url-group').style.display = 'none';
  }

  document.getElementById('inp-rank').value = acc.rank || '';
  document.getElementById('pw-keep-hint').classList.remove('hidden');
  document.getElementById('pw-req-star').classList.add('hidden');
  document.getElementById('btn-save-account').textContent = 'Update Account';
  clearMsg(document.getElementById('account-modal-error'));
  clearMsg(document.getElementById('dup-username-warning'));
  clearMsg(document.getElementById('dup-email-warning'));
  updateEmailLink();
  openModal('account');
  accountFormSnapshot = captureAccountFormSnapshot();
  setTimeout(() => document.getElementById('inp-nickname').focus(), 60);
}

function captureAccountFormSnapshot() {
  return JSON.stringify({
    nickname: document.getElementById('inp-nickname').value,
    username: document.getElementById('inp-username').value,
    rank: document.getElementById('inp-rank').value,
    email: document.getElementById('inp-email').value,
    emailPassword: document.getElementById('inp-email-password').value,
    emailProvider: document.getElementById('inp-email-provider').value,
    emailCustomUrl: document.getElementById('inp-email-custom-url').value,
    password: document.getElementById('inp-password').value,
    notes: document.getElementById('inp-notes').value,
    trackerUrl: document.getElementById('inp-tracker-url').value,
    purchasedFrom: document.getElementById('inp-purchased-from').value,
    purchasePrice: document.getElementById('inp-purchase-price').value,
    purchaseDate: document.getElementById('inp-purchase-date').value,
    restriction: document.getElementById('inp-restriction').value,
    restrictionUntil: document.getElementById('inp-restriction-until').value,
    restrictionNote: document.getElementById('inp-restriction-note').value,
    categoryId: document.getElementById('inp-category').value,
    tagIds: [...selectedAccountTagIds].sort(),
    favorite: document.getElementById('inp-favorite').checked,
    archived: document.getElementById('inp-archived').checked,
    crosshairId: document.getElementById('inp-account-crosshair').value,
  });
}

function hasUnsavedAccountChanges() {
  return accountFormSnapshot !== null && accountFormSnapshot !== captureAccountFormSnapshot();
}

function closeAccountModal() {
  if (hasUnsavedAccountChanges()) {
    openModal('discard-confirm');
    return;
  }
  closeModal('account');
}

function checkDuplicateUsername() {
  const username = document.getElementById('inp-username').value.trim().toLowerCase();
  const warnEl = document.getElementById('dup-username-warning');
  const dupe = username && accounts.find(a => a.id !== editingId && (a.username || '').trim().toLowerCase() === username);
  if (dupe) showMsg(warnEl, `Another account ("${dupe.nickname || dupe.username}") already uses this username.`);
  else clearMsg(warnEl);
}

function checkDuplicateEmail() {
  const email = document.getElementById('inp-email').value.trim().toLowerCase();
  const warnEl = document.getElementById('dup-email-warning');
  const dupe = email && accounts.find(a => a.id !== editingId && (a.email || '').trim().toLowerCase() === email);
  if (dupe) showMsg(warnEl, `Another account ("${dupe.nickname || dupe.username}") already uses this email.`);
  else clearMsg(warnEl);
}

async function saveAccount(thenLaunch) {
  const errEl         = document.getElementById('account-modal-error');
  const nickname      = document.getElementById('inp-nickname').value.trim();
  const username      = document.getElementById('inp-username').value.trim();
  const email         = document.getElementById('inp-email').value.trim();
  const emailPassword = document.getElementById('inp-email-password').value;
  const password      = document.getElementById('inp-password').value;
  const notes    = document.getElementById('inp-notes').value.trim();
  const rank     = document.getElementById('inp-rank').value;
  const trackerUrl = document.getElementById('inp-tracker-url').value.trim();
  const purchasedFrom = document.getElementById('inp-purchased-from').value.trim();
  const purchasePrice = document.getElementById('inp-purchase-price').value.trim();
  const purchaseDate  = document.getElementById('inp-purchase-date').value;
  const restriction = {
    kind: document.getElementById('inp-restriction').value,
    until: document.getElementById('inp-restriction-until').value,
    note: document.getElementById('inp-restriction-note').value.trim(),
  };
  const categoryId = document.getElementById('inp-category').value || null;
  const favorite = document.getElementById('inp-favorite').checked;
  const archived = document.getElementById('inp-archived').checked;
  clearMsg(errEl);

  if (!username) { showMsg(errEl, 'Riot username is required.'); return; }
  if (!editingId && !password) { showMsg(errEl, 'Password is required.'); return; }

  const emailUrl = getEmailUrl();

  const btn = document.getElementById('btn-save-account');
  const launchBtn = document.getElementById('btn-save-launch-account');
  btn.disabled = true;
  launchBtn.disabled = true;
  try {
    const result = editingId
      ? await api.update_account(editingId, nickname, username, password, notes, email, emailPassword, emailUrl, rank, categoryId, selectedAccountTagIds, trackerUrl, favorite, archived, purchasedFrom, purchasePrice, purchaseDate, restriction)
      : await api.add_account(nickname, username, password, notes, email, emailPassword, emailUrl, rank, categoryId, selectedAccountTagIds, trackerUrl, favorite, archived, purchasedFrom, purchasePrice, purchaseDate, restriction);

    if (result.success) {
      const savedId = editingId || result.id;
      const savedNickname = nickname || username;
      const prevAcc = editingId ? accounts.find(a => a.id === editingId) : null;
      await saveAccountCrosshairLink(savedId, prevAcc ? prevAcc.crosshair_id : null);
      closeModal('account');
      await loadAccounts();
      setStatus(editingId ? `"${savedNickname}" updated` : `"${savedNickname}" added`, 'active');
      if (thenLaunch) launchAccount(savedId, savedNickname);
    } else {
      showMsg(errEl, result.error || 'Failed to save account.');
    }
  } catch (e) {
    showMsg(errEl, 'An unexpected error occurred.');
  } finally {
    btn.disabled = false;
    launchBtn.disabled = false;
  }
}

function onProviderChange() {
  const provider = document.getElementById('inp-email-provider').value;
  const customGroup = document.getElementById('email-custom-url-group');
  customGroup.style.display = provider === 'custom' ? '' : 'none';
  updateEmailLink();
}

function updateEmailLink() {
  const email    = document.getElementById('inp-email').value.trim();
  const provider = document.getElementById('inp-email-provider').value;
  const custom   = document.getElementById('inp-email-custom-url').value.trim();
  const link     = document.getElementById('email-open-link');

  const url = provider === 'custom' ? custom : provider;
  if (email && url) {
    link.href = url;
    link.classList.remove('hidden');
  } else if (email && !url) {
    link.href = `mailto:${email}`;
    link.classList.remove('hidden');
  } else {
    link.classList.add('hidden');
  }
}

function getEmailUrl() {
  const provider = document.getElementById('inp-email-provider').value;
  if (provider === 'custom') return document.getElementById('inp-email-custom-url').value.trim();
  return provider;
}

function togglePwVisibility() {
  const inp  = document.getElementById('inp-password');
  const icon = document.getElementById('eye-icon');
  if (inp.type === 'password') {
    inp.type = 'text';
    icon.innerHTML = `
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
      <line x1="1" y1="1" x2="23" y2="23"/>`;
  } else {
    inp.type = 'password';
    icon.innerHTML = `
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>`;
  }
}

function toggleEmailPwVisibility() {
  const inp  = document.getElementById('inp-email-password');
  const icon = document.getElementById('eye-icon-email');
  if (inp.type === 'password') {
    inp.type = 'text';
    icon.innerHTML = `
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
      <line x1="1" y1="1" x2="23" y2="23"/>`;
  } else {
    inp.type = 'password';
    icon.innerHTML = `
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>`;
  }
}

// ─── Delete modal ────────────────────────────────────────────────────────────

document.getElementById('delete-scrim').addEventListener('click', () => closeModal('delete'));
document.getElementById('btn-confirm-delete').addEventListener('click', confirmDelete);

function openDeleteModal(id, nickname) {
  pendingDeleteId = id;
  document.getElementById('delete-name').textContent = nickname;
  openModal('delete');
}

async function confirmDelete() {
  if (!pendingDeleteId) return;
  const btn = document.getElementById('btn-confirm-delete');
  btn.disabled = true;
  try {
    const result = await api.delete_account(pendingDeleteId);
    if (result.success) {
      closeModal('delete');
      await loadAccounts();
      setStatus('Account deleted', '');
    }
  } catch (e) { console.error(e); }
  finally {
    btn.disabled = false;
    pendingDeleteId = null;
  }
}

// ─── Launch ──────────────────────────────────────────────────────────────────

window.__onLaunchStatus = function(msg) {
  document.getElementById('launch-status-text').textContent = msg;
  const isDone  = msg.startsWith('Credentials submitted');
  const isError = msg.startsWith('⚠');
  if (isDone || isError) {
    document.getElementById('launch-spinner').classList.add(isError ? 'error' : 'done');
    document.getElementById('btn-close-launch').disabled = false;
    setStatus(isDone ? 'Credentials submitted — check Riot Client' : msg, isError ? 'error' : 'active');
    // launch_count / last_used_at are only ever bumped server-side on this
    // exact success message (see api.py's launch_account _status closure) —
    // reload so the card/list reflect the new count without a manual refresh.
    if (isDone) loadAccounts();
  }
};

document.getElementById('btn-close-launch').addEventListener('click', () => closeModal('launch'));

function launchAccount(id, nickname) {
  const acc = accounts.find(a => a.id === id);
  if (acc && acc.is_archived) {
    pendingArchivedLaunch = { id, nickname };
    document.getElementById('archived-launch-name').textContent = nickname;
    openModal('archived-launch');
    return;
  }
  doLaunchAccount(id, nickname);
}

document.getElementById('archived-launch-scrim').addEventListener('click', () => closeModal('archived-launch'));
document.getElementById('btn-confirm-archived-launch').addEventListener('click', () => {
  closeModal('archived-launch');
  if (pendingArchivedLaunch) doLaunchAccount(pendingArchivedLaunch.id, pendingArchivedLaunch.nickname);
  pendingArchivedLaunch = null;
});

function doLaunchAccount(id, nickname) {
  document.getElementById('launch-modal-title').textContent = `Launching ${nickname}`;
  document.getElementById('launch-status-text').textContent = 'Initializing…';
  const spinner = document.getElementById('launch-spinner');
  spinner.classList.remove('done', 'error');
  document.getElementById('btn-close-launch').disabled = true;
  openModal('launch');
  setStatus(`Launching ${nickname}…`, 'active');

  api.launch_account(id).catch(e => {
    document.getElementById('launch-status-text').textContent = `⚠ Error: ${e}`;
    document.getElementById('btn-close-launch').disabled = false;
  });
}

// ─── Export ──────────────────────────────────────────────────────────────────
// Always routed through the Export Options modal so passwords are opt-in,
// never silently written to a plaintext file — see #export-options-modal.

let pendingExportRequest = null;   // { type: 'all' | 'selected' | 'single', id? }

function openExportOptionsModal(request) {
  pendingExportRequest = request;
  document.getElementById('chk-export-riot-password').checked = false;
  document.getElementById('chk-export-email-password').checked = false;
  openModal('export-options');
}

function exportAccounts() {
  openExportOptionsModal({ type: 'all' });
}

document.getElementById('btn-confirm-export').addEventListener('click', async () => {
  if (!pendingExportRequest) return;
  const options = {
    include_password: document.getElementById('chk-export-riot-password').checked,
    include_email_password: document.getElementById('chk-export-email-password').checked,
  };
  const btn = document.getElementById('btn-confirm-export');
  btn.disabled = true;
  try {
    let r;
    if (pendingExportRequest.type === 'all') {
      r = await api.export_accounts(options);
    } else if (pendingExportRequest.type === 'selected') {
      r = await api.export_selected([...selectedIds], options);
    } else {
      r = await api.export_account(pendingExportRequest.id, options);
    }
    closeModal('export-options');
    setStatus(r.success ? 'Accounts exported' : (r.error || 'Export failed'), r.success ? 'active' : 'error');
  } finally {
    btn.disabled = false;
    pendingExportRequest = null;
  }
});

function openTracker(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  const url = trackerUrl(acc);
  if (url) api.open_url(url);
  else setStatus('No Riot ID: set the nickname to Name#TAG or add a Tracker.gg URL', '');
}

function exportAccount(id) {
  openExportOptionsModal({ type: 'single', id });
}
