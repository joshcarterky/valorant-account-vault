/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Frontend Logic
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── API proxy ───────────────────────────────────────────────────────────────
// Resolved lazily on each call so pywebview can finish injecting after page load.

const _stubs = {
  get_vault_info:           () => Promise.resolve({ success: true, exists: false, protected: true }),
  create_vault_protected:   () => Promise.resolve({ success: true }),
  create_vault_unprotected: () => Promise.resolve({ success: true }),
  auto_unlock:              () => Promise.resolve({ success: true }),
  unlock_vault:             () => Promise.resolve({ success: true }),
  lock_vault:               () => Promise.resolve({ success: true }),
  get_accounts:             () => Promise.resolve([]),
  add_account:              () => Promise.resolve({ success: true, id: 'stub' }),
  update_account:           () => Promise.resolve({ success: true }),
  delete_account:           () => Promise.resolve({ success: true }),
  launch_account:           () => Promise.resolve({ success: true }),
  get_account_for_edit:     (id) => Promise.resolve({ success: false }),
  get_account_password:     (id) => Promise.resolve({ success: false }),
  open_url:                 () => Promise.resolve({ success: true }),
  export_accounts:          () => Promise.resolve({ success: true, path: '' }),
  export_account:           () => Promise.resolve({ success: true, path: '' }),
  get_config:               () => Promise.resolve({ riot_client_path: '', protected: true }),
  save_config:              () => Promise.resolve({ success: true }),
  change_password:          () => Promise.resolve({ success: true }),
  remove_password:          () => Promise.resolve({ success: true }),
  add_password:             () => Promise.resolve({ success: true }),
};

const api = new Proxy(_stubs, {
  get(target, prop) {
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api[prop] === 'function') {
      return window.pywebview.api[prop].bind(window.pywebview.api);
    }
    return target[prop];
  },
});

// ─── State ───────────────────────────────────────────────────────────────────
let accounts = [];
let editingId = null;
let pendingDeleteId = null;
let isProtected = true;   // mirrors config.protected
let searchQuery = '';
let sortOrder = 'default';

// ─── Init ────────────────────────────────────────────────────────────────────

async function init() {
  // Retry getting vault info — on first elevated launch WebView2 bridge
  // can be slow to fully connect even after pywebviewready fires.
  let info;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      info = await Promise.race([
        window.pywebview.api.get_vault_info(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
      ]);
      break;
    } catch (_) {
      await new Promise(r => setTimeout(r, 500));
    }
  }
  if (!info) {
    document.getElementById('lock-subtitle').textContent = 'Failed to connect. Please restart.';
    return;
  }
  isProtected = info.protected;

  if (!info.exists) {
    showLockState('choice');
  } else if (!isProtected) {
    showLockState('unlocking');
    const r = await api.auto_unlock();
    if (r.success) {
      await loadAccounts();
      showScreen('vault');
    } else {
      showLockState('unlock');
    }
  } else {
    showLockState('unlock');
  }
}

let _initCalled = false;
function _initOnce() {
  if (_initCalled) return;
  _initCalled = true;
  init();
}

// The API is ready only when the actual Python methods are callable,
// not just when window.pywebview.api exists as an object.
function _isApiReady() {
  return !!(window.pywebview &&
            window.pywebview.api &&
            typeof window.pywebview.api.get_vault_info === 'function');
}

window.addEventListener('pywebviewready', () => {
  // Even after pywebviewready, methods may not be bound yet (elevated mode).
  // Poll briefly until the method is actually callable.
  (function waitForMethods() {
    if (_isApiReady()) { _initOnce(); }
    else { setTimeout(waitForMethods, 50); }
  })();
});

// Fallback poll: pywebviewready sometimes fires before our listener attaches.
(function pollPywebview() {
  if (_isApiReady()) {
    _initOnce();
  } else {
    setTimeout(pollPywebview, 100);
  }
})();

// Hard timeout: if the API still isn't ready after 8 seconds, force init anyway.
// The retry loop inside init() will keep trying until the bridge responds.
setTimeout(() => _initOnce(), 8000);

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', showLoadingState);
} else {
  showLoadingState();
}

function showLoadingState() {
  if (_isApiReady()) return;
  document.getElementById('lock-subtitle').textContent = 'Loading…';
  document.getElementById('setup-choice').classList.add('hidden');
  document.getElementById('lock-form').classList.add('hidden');
  showScreen('lock');
}

// ─── Lock screen state machine ───────────────────────────────────────────────
// states: 'choice' | 'create-password' | 'unlock'

function showLockState(state) {
  showScreen('lock');

  const choice   = document.getElementById('setup-choice');
  const form     = document.getElementById('lock-form');
  const backBtn  = document.getElementById('btn-back-to-choice');
  const subtitle = document.getElementById('lock-subtitle');
  const confirmG = document.getElementById('lock-confirm-group');
  const unlockTx = document.getElementById('btn-unlock-text');

  clearMsg(document.getElementById('lock-error'));

  if (state === 'unlocking') {
    choice.classList.add('hidden');
    form.classList.add('hidden');
    subtitle.textContent = 'Opening vault…';
  } else if (state === 'choice') {
    choice.classList.remove('hidden');
    form.classList.add('hidden');
    subtitle.textContent = 'Choose how to protect your vault';
  } else if (state === 'create-password') {
    choice.classList.add('hidden');
    form.classList.remove('hidden');
    backBtn.classList.remove('hidden');
    confirmG.classList.remove('hidden');
    subtitle.textContent = 'Create a master password';
    unlockTx.textContent = 'Create Vault';
    setTimeout(() => document.getElementById('inp-master').focus(), 60);
  } else {
    // 'unlock'
    choice.classList.add('hidden');
    form.classList.remove('hidden');
    backBtn.classList.add('hidden');
    confirmG.classList.add('hidden');
    subtitle.textContent = 'Unlock your vault to continue';
    unlockTx.textContent = 'Unlock Vault';
    setTimeout(() => document.getElementById('inp-master').focus(), 60);
  }
}

// ─── Setup choice buttons ────────────────────────────────────────────────────

document.getElementById('choice-password').addEventListener('click', () => {
  showLockState('create-password');
});

document.getElementById('choice-no-password').addEventListener('click', async () => {
  showLockState('unlocking');
  const r = await api.create_vault_unprotected();
  if (r.success) {
    isProtected = false;
    await loadAccounts();
    showScreen('vault');
    setStatus('Vault created — no password required', 'active');
  } else {
    showLockState('choice');
    showMsg(document.getElementById('lock-error'), r.error || 'Failed to create vault.');
  }
});

document.getElementById('btn-back-to-choice').addEventListener('click', () => {
  document.getElementById('inp-master').value = '';
  document.getElementById('inp-master-confirm').value = '';
  showLockState('choice');
});

// ─── Unlock / create ─────────────────────────────────────────────────────────

document.getElementById('btn-unlock').addEventListener('click', handleUnlock);
document.getElementById('inp-master').addEventListener('keydown', e => {
  if (e.key === 'Enter') handleUnlock();
});
document.getElementById('inp-master-confirm').addEventListener('keydown', e => {
  if (e.key === 'Enter') handleUnlock();
});


async function handleUnlock() {
  const pw       = document.getElementById('inp-master').value;
  const confirm  = document.getElementById('inp-master-confirm').value;
  const isCreate = document.getElementById('btn-unlock-text').textContent === 'Create Vault';
  const errEl    = document.getElementById('lock-error');
  clearMsg(errEl);

  if (!pw) return;
  if (isCreate) {
    if (pw.length < 6) { showMsg(errEl, 'Password must be at least 6 characters.'); return; }
    if (pw !== confirm) { showMsg(errEl, 'Passwords do not match.'); return; }
  }

  const btn = document.getElementById('btn-unlock');
  btn.disabled = true;
  document.getElementById('btn-unlock-text').textContent = isCreate ? 'Creating…' : 'Unlocking…';

  try {
    if (isCreate) {
      const result = await api.create_vault_protected(pw);
      btn.disabled = false;
      document.getElementById('btn-unlock-text').textContent = 'Create Vault';
      if (result.success) {
        isProtected = true;
        document.getElementById('inp-master').value = '';
        document.getElementById('inp-master-confirm').value = '';
        await loadAccounts();
        showScreen('vault');
        setStatus('Vault created', 'active');
      } else {
        showMsg(errEl, result.error || 'Failed to create vault.');
      }
    } else {
      const result = await api.unlock_vault(pw);
      btn.disabled = false;
      document.getElementById('btn-unlock-text').textContent = 'Unlock Vault';
      if (result.success) {
        isProtected = true;
        document.getElementById('inp-master').value = '';
        await loadAccounts();
        showScreen('vault');
        setStatus('Vault unlocked', 'active');
      } else {
        showMsg(errEl, result.error || 'Incorrect password.');
      }
    }
  } catch (e) {
    showMsg(errEl, 'An unexpected error occurred.');
    btn.disabled = false;
    document.getElementById('btn-unlock-text').textContent = isCreate ? 'Create Vault' : 'Unlock Vault';
  }
}

// ─── Account grid ────────────────────────────────────────────────────────────

async function loadAccounts() {
  const raw = await api.get_accounts();
  const lu  = JSON.parse(localStorage.getItem('vault-last-used') || '{}');
  accounts  = raw.map(a => ({ ...a, last_used: lu[a.id] || 0 }));
  renderGrid();
}

const RANK_ORDER = [
  'UNRANKED','IRON 1','IRON 2','IRON 3',
  'BRONZE 1','BRONZE 2','BRONZE 3',
  'SILVER 1','SILVER 2','SILVER 3',
  'GOLD 1','GOLD 2','GOLD 3',
  'PLATINUM 1','PLATINUM 2','PLATINUM 3',
  'DIAMOND 1','DIAMOND 2','DIAMOND 3',
  'ASCENDANT 1','ASCENDANT 2','ASCENDANT 3',
  'IMMORTAL 1','IMMORTAL 2','IMMORTAL 3',
  'RADIANT',
];

function renderGrid() {
  const grid  = document.getElementById('account-grid');
  const empty = document.getElementById('empty-state');
  grid.innerHTML = '';

  if (accounts.length === 0) {
    empty.classList.remove('hidden');
    grid.classList.add('hidden');
    document.getElementById('vault-toolbar').classList.add('hidden');
    return;
  }

  document.getElementById('vault-toolbar').classList.remove('hidden');
  empty.classList.add('hidden');
  grid.classList.remove('hidden');

  const q = searchQuery.toLowerCase().trim();
  let visible = q
    ? accounts.filter(a =>
        (a.nickname || '').toLowerCase().includes(q) ||
        (a.username  || '').toLowerCase().includes(q))
    : [...accounts];

  if (sortOrder === 'nickname') {
    visible.sort((a, b) => (a.nickname || a.username).localeCompare(b.nickname || b.username));
  } else if (sortOrder === 'rank') {
    visible.sort((a, b) => {
      const ai = RANK_ORDER.indexOf((a.rank || 'UNRANKED').toUpperCase());
      const bi = RANK_ORDER.indexOf((b.rank || 'UNRANKED').toUpperCase());
      return (bi === -1 ? -1 : bi) - (ai === -1 ? -1 : ai);
    });
  } else if (sortOrder === 'last_used') {
    visible.sort((a, b) => (b.last_used || 0) - (a.last_used || 0));
  }

  if (visible.length === 0) {
    const msg = document.createElement('p');
    msg.className = 'no-results';
    msg.textContent = 'No accounts match your search.';
    grid.appendChild(msg);
  } else {
    visible.forEach(acc => grid.appendChild(buildCard(acc)));
  }
}

// Event delegation for card buttons — avoids inline onclick (blocked in some WebView2 contexts)
document.getElementById('account-grid').addEventListener('click', e => {
  const card = e.target.closest('.account-card');
  if (!card) return;
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id       = card.dataset.id;
  const nickname = card.dataset.nickname;
  const action   = btn.dataset.action;
  if (action === 'edit')         openEditModal(id);
  if (action === 'delete')       openDeleteModal(id, nickname);
  if (action === 'launch')       launchAccount(id, nickname);
  if (action === 'export')       exportAccount(id);
  if (action === 'tracker')      openTracker(id);
  if (action === 'copy-user')    copyField(btn, card.dataset.username);
  if (action === 'copy-pass')    copyPassword(btn, id);
  if (action === 'avatar-color') openAvatarColorPicker(id, btn);
});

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

function timeAgo(ts) {
  if (!ts) return null;
  const diff = Date.now() - ts;
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return 'yesterday';
  if (days < 30)  return `${days} days ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function buildCard(acc) {
  const el = document.createElement('div');
  el.className = 'account-card';
  el.dataset.id = acc.id;
  el.dataset.nickname = acc.nickname;
  el.dataset.username = acc.username || '';
  el.dataset.password = acc.password || '';   // stripped by get_accounts; used only for copy

  const initials   = (acc.nickname || acc.username || '??').slice(0, 2).toUpperCase();
  const maskedUser = maskUser(acc.username);
  const avatarColor = avatarColorForId(acc.id);
  const emailHtml  = acc.email
    ? `<a class="card-email" href="mailto:${esc(acc.email)}" title="Open email client">${esc(acc.email)}</a>`
    : '';
  const rankHtml   = acc.rank ? `<span class="card-rank">${esc(acc.rank)}</span>` : '';
  const notesHtml  = acc.notes ? `<p class="card-notes">${esc(acc.notes)}</p>` : '';
  const lastUsed   = timeAgo(acc.last_used);
  const lastUsedHtml = lastUsed ? `<span class="card-last-used">Last used: ${lastUsed}</span>` : '';

  el.innerHTML = `
    <div class="card-head">
      <div class="card-avatar-wrap">
        <div class="card-avatar" style="background:${avatarColor}">${esc(initials)}</div>
        <button class="card-avatar-edit" data-action="avatar-color" title="Change color">
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
          </svg>
        </button>
      </div>
      <div class="card-meta">
        <div class="card-nickname">${esc(acc.nickname || acc.username)}</div>
        <div class="card-username">${esc(maskedUser)}</div>
        ${rankHtml}
        ${emailHtml}
        ${lastUsedHtml}
      </div>
      <div class="card-actions">
        <button class="card-action-btn" title="Edit" data-action="edit">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        <button class="card-action-btn" title="Export" data-action="export">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </button>
        <button class="card-action-btn danger" title="Delete" data-action="delete">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14H6L5 6"/>
            <path d="M10 11v6M14 11v6"/>
            <path d="M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    </div>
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
  return el;
}

function maskUser(u) {
  if (!u) return '';
  if (u.length <= 3) return '•'.repeat(u.length);
  return u.slice(0, 3) + '•'.repeat(Math.min(u.length - 3, 8));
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
    `<button class="avatar-swatch" style="background:${c}" data-color="${c}"></button>`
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

document.getElementById('btn-export').addEventListener('click', exportAccounts);
document.getElementById('btn-add-account').addEventListener('click', openAddModal);
document.getElementById('btn-empty-add').addEventListener('click', openAddModal);

// ── Search ──
const inpSearch = document.getElementById('inp-search');
const btnClear  = document.getElementById('btn-search-clear');
inpSearch.addEventListener('input', () => {
  searchQuery = inpSearch.value;
  btnClear.classList.toggle('hidden', !searchQuery);
  renderGrid();
});
btnClear.addEventListener('click', () => {
  inpSearch.value = '';
  searchQuery = '';
  btnClear.classList.add('hidden');
  renderGrid();
});

// ── Sort ──
document.getElementById('inp-sort').addEventListener('change', e => {
  sortOrder = e.target.value;
  renderGrid();
});

// ── Theme toggle ──
(function() {
  const saved = localStorage.getItem('vault-theme');
  if (saved === 'light') applyTheme('light');

  document.getElementById('btn-theme').addEventListener('click', () => {
    const isLight = document.body.classList.contains('light');
    applyTheme(isLight ? 'dark' : 'light');
  });
})();

function applyTheme(theme) {
  const isLight = theme === 'light';
  document.body.classList.toggle('light', isLight);
  document.getElementById('theme-icon-moon').classList.toggle('hidden', isLight);
  document.getElementById('theme-icon-sun').classList.toggle('hidden', !isLight);
  localStorage.setItem('vault-theme', theme);
}
document.getElementById('account-scrim').addEventListener('click', closeAccountModal);
document.getElementById('btn-cancel-account').addEventListener('click', closeAccountModal);
document.getElementById('btn-save-account').addEventListener('click', saveAccount);
document.getElementById('btn-toggle-pw').addEventListener('click', togglePwVisibility);
document.getElementById('btn-toggle-email-pw').addEventListener('click', toggleEmailPwVisibility);
document.getElementById('inp-email').addEventListener('input', updateEmailLink);
document.getElementById('inp-email-provider').addEventListener('change', onProviderChange);
document.getElementById('inp-email-custom-url').addEventListener('input', updateEmailLink);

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
  document.getElementById('inp-email-provider').value = '';
  document.getElementById('inp-email-custom-url').value = '';
  document.getElementById('email-custom-url-group').style.display = 'none';
  document.getElementById('inp-rank').value = '';
  document.getElementById('pw-keep-hint').classList.add('hidden');
  document.getElementById('pw-req-star').classList.remove('hidden');
  document.getElementById('btn-save-account').textContent = 'Save Account';
  clearMsg(document.getElementById('account-modal-error'));
  updateEmailLink();
  openModal('account');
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
  updateEmailLink();
  openModal('account');
  setTimeout(() => document.getElementById('inp-nickname').focus(), 60);
}

function closeAccountModal() { closeModal('account'); }

async function saveAccount() {
  const errEl         = document.getElementById('account-modal-error');
  const nickname      = document.getElementById('inp-nickname').value.trim();
  const username      = document.getElementById('inp-username').value.trim();
  const email         = document.getElementById('inp-email').value.trim();
  const emailPassword = document.getElementById('inp-email-password').value;
  const password      = document.getElementById('inp-password').value;
  const notes    = document.getElementById('inp-notes').value.trim();
  const rank     = document.getElementById('inp-rank').value;
  clearMsg(errEl);

  if (!username) { showMsg(errEl, 'Riot username is required.'); return; }
  if (!editingId && !password) { showMsg(errEl, 'Password is required.'); return; }

  const emailUrl = getEmailUrl();

  const btn = document.getElementById('btn-save-account');
  btn.disabled = true;
  try {
    const result = editingId
      ? await api.update_account(editingId, nickname, username, password, notes, email, emailPassword, emailUrl, rank)
      : await api.add_account(nickname, username, password, notes, email, emailPassword, emailUrl, rank);

    if (result.success) {
      closeAccountModal();
      await loadAccounts();
      setStatus(editingId ? `"${nickname}" updated` : `"${nickname}" added`, 'active');
    } else {
      showMsg(errEl, result.error || 'Failed to save account.');
    }
  } catch (e) {
    showMsg(errEl, 'An unexpected error occurred.');
  } finally {
    btn.disabled = false;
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
  }
};

document.getElementById('btn-close-launch').addEventListener('click', () => closeModal('launch'));

function launchAccount(id, nickname) {
  document.getElementById('launch-modal-title').textContent = `Launching ${nickname}`;
  document.getElementById('launch-status-text').textContent = 'Initializing…';
  const spinner = document.getElementById('launch-spinner');
  spinner.classList.remove('done', 'error');
  document.getElementById('btn-close-launch').disabled = true;
  openModal('launch');
  setStatus(`Launching ${nickname}…`, 'active');

  // record launch time
  const lu = JSON.parse(localStorage.getItem('vault-last-used') || '{}');
  lu[id] = Date.now();
  localStorage.setItem('vault-last-used', JSON.stringify(lu));

  api.launch_account(id).catch(e => {
    document.getElementById('launch-status-text').textContent = `⚠ Error: ${e}`;
    document.getElementById('btn-close-launch').disabled = false;
  });
}

// ─── Export ──────────────────────────────────────────────────────────────────

async function exportAccounts() {
  const btn = document.getElementById('btn-export');
  btn.disabled = true;
  try {
    const r = await api.export_accounts();
    if (r.success) {
      setStatus('Accounts exported successfully', 'active');
    } else {
      setStatus(r.error || 'Export failed', 'error');
    }
  } finally {
    btn.disabled = false;
  }
}

function openTracker(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  const name = acc.nickname || acc.username;
  const encoded = name.replace('#', '%23');
  const url = `https://tracker.gg/valorant/profile/riot/${encoded}/overview`;
  api.open_url(url);
}

async function exportAccount(id) {
  const r = await api.export_account(id);
  if (r.success) {
    setStatus('Account exported', 'active');
  } else if (r.error !== 'Export cancelled.') {
    setStatus(r.error || 'Export failed', 'error');
  }
}

// ─── Settings panel ──────────────────────────────────────────────────────────

document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('settings-scrim').addEventListener('click', closeSettings);
document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
document.getElementById('btn-lock').addEventListener('click', lockVault);
document.getElementById('btn-change-pw').addEventListener('click', () => {
  closeSettings();
  openModal('change-pw');
});
document.getElementById('btn-remove-pw').addEventListener('click', () => {
  closeSettings();
  document.getElementById('inp-remove-pw-confirm').value = '';
  clearMsg(document.getElementById('remove-pw-error'));
  openModal('remove-pw');
});
document.getElementById('btn-add-pw').addEventListener('click', () => {
  closeSettings();
  document.getElementById('inp-add-pw-new').value = '';
  document.getElementById('inp-add-pw-confirm').value = '';
  clearMsg(document.getElementById('add-pw-error'));
  openModal('add-pw');
});

async function openSettings() {
  const cfg = await api.get_config();
  document.getElementById('inp-riot-path').value = cfg.riot_client_path || '';

  // Show the right security controls based on protection state
  const isNowProtected = cfg.protected !== false;
  document.getElementById('security-protected-controls')
    .classList.toggle('hidden', !isNowProtected);
  document.getElementById('security-unprotected-controls')
    .classList.toggle('hidden', isNowProtected);

  document.getElementById('settings-scrim').classList.remove('hidden');
  document.getElementById('settings-panel').classList.add('open');
}

function closeSettings() {
  document.getElementById('settings-scrim').classList.add('hidden');
  document.getElementById('settings-panel').classList.remove('open');
}

async function saveSettings() {
  const path = document.getElementById('inp-riot-path').value.trim();
  const btn  = document.getElementById('btn-save-settings');
  btn.disabled = true;
  try {
    await api.save_config(path);
    closeSettings();
    setStatus('Settings saved', 'active');
  } catch (e) { console.error(e); }
  finally { btn.disabled = false; }
}

function lockVault() {
  closeSettings();
  api.lock_vault().then(() => {
    accounts = [];
    showLockState(isProtected ? 'unlock' : 'choice');
    setStatus('Vault locked', '');
  });
}

// ─── Change password modal ───────────────────────────────────────────────────

document.getElementById('change-pw-scrim').addEventListener('click', () => closeModal('change-pw'));
document.getElementById('btn-do-change-pw').addEventListener('click', doChangePassword);

async function doChangePassword() {
  const errEl   = document.getElementById('change-pw-error');
  const cur     = document.getElementById('inp-cur-pw').value;
  const newPw   = document.getElementById('inp-new-pw').value;
  const confirm = document.getElementById('inp-confirm-pw').value;
  clearMsg(errEl);

  if (!cur)  { showMsg(errEl, 'Current password is required.'); return; }
  if (!newPw){ showMsg(errEl, 'New password is required.'); return; }
  if (newPw.length < 6) { showMsg(errEl, 'Password must be at least 6 characters.'); return; }
  if (newPw !== confirm) { showMsg(errEl, 'Passwords do not match.'); return; }

  const btn = document.getElementById('btn-do-change-pw');
  btn.disabled = true;
  try {
    const result = await api.change_password(cur, newPw);
    if (result.success) {
      closeModal('change-pw');
      ['inp-cur-pw', 'inp-new-pw', 'inp-confirm-pw'].forEach(id => {
        document.getElementById(id).value = '';
      });
      setStatus('Master password updated', 'active');
    } else {
      showMsg(errEl, result.error || 'Failed to change password.');
    }
  } catch (e) { showMsg(errEl, 'An unexpected error occurred.'); }
  finally { btn.disabled = false; }
}

// ─── Remove password modal ───────────────────────────────────────────────────

document.getElementById('remove-pw-scrim').addEventListener('click', () => closeModal('remove-pw'));
document.getElementById('btn-confirm-remove-pw').addEventListener('click', doRemovePassword);

async function doRemovePassword() {
  const errEl   = document.getElementById('remove-pw-error');
  const current = document.getElementById('inp-remove-pw-confirm').value;
  clearMsg(errEl);

  if (!current) { showMsg(errEl, 'Current password is required.'); return; }

  const btn = document.getElementById('btn-confirm-remove-pw');
  btn.disabled = true;
  try {
    const result = await api.remove_password(current);
    if (result.success) {
      isProtected = false;
      closeModal('remove-pw');
      document.getElementById('inp-remove-pw-confirm').value = '';
      setStatus('Master password removed — vault opens without a password', 'active');
    } else {
      showMsg(errEl, result.error || 'Failed.');
    }
  } catch (e) { showMsg(errEl, 'An unexpected error occurred.'); }
  finally { btn.disabled = false; }
}

// ─── Add password modal ──────────────────────────────────────────────────────

document.getElementById('add-pw-scrim').addEventListener('click', () => closeModal('add-pw'));
document.getElementById('btn-confirm-add-pw').addEventListener('click', doAddPassword);

async function doAddPassword() {
  const errEl   = document.getElementById('add-pw-error');
  const newPw   = document.getElementById('inp-add-pw-new').value;
  const confirm = document.getElementById('inp-add-pw-confirm').value;
  clearMsg(errEl);

  if (!newPw) { showMsg(errEl, 'Password is required.'); return; }
  if (newPw.length < 6) { showMsg(errEl, 'Password must be at least 6 characters.'); return; }
  if (newPw !== confirm) { showMsg(errEl, 'Passwords do not match.'); return; }

  const btn = document.getElementById('btn-confirm-add-pw');
  btn.disabled = true;
  try {
    const result = await api.add_password(newPw);
    if (result.success) {
      isProtected = true;
      closeModal('add-pw');
      ['inp-add-pw-new', 'inp-add-pw-confirm'].forEach(id => {
        document.getElementById(id).value = '';
      });
      setStatus('Master password set', 'active');
    } else {
      showMsg(errEl, result.error || 'Failed.');
    }
  } catch (e) { showMsg(errEl, 'An unexpected error occurred.'); }
  finally { btn.disabled = false; }
}

// ─── Modal helpers ───────────────────────────────────────────────────────────

function openModal(name) {
  const scrim = document.getElementById(`${name}-scrim`);
  if (scrim) scrim.classList.remove('hidden');
  document.getElementById(`${name}-modal`).classList.remove('hidden');
}

function closeModal(name) {
  const scrim = document.getElementById(`${name}-scrim`);
  if (scrim) scrim.classList.add('hidden');
  document.getElementById(`${name}-modal`).classList.add('hidden');
}

// ─── Screen management ───────────────────────────────────────────────────────

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`screen-${name}`).classList.add('active');
}

// ─── Status bar ──────────────────────────────────────────────────────────────

let _statusTimer;
function setStatus(text, dotClass = '') {
  clearTimeout(_statusTimer);
  document.getElementById('status-text').textContent = text;
  const dot = document.getElementById('status-dot');
  dot.className = 'status-dot';
  if (dotClass) dot.classList.add(dotClass);
  _statusTimer = setTimeout(() => {
    document.getElementById('status-text').textContent = 'Ready';
    dot.className = 'status-dot';
  }, 6000);
}

// ─── Keyboard shortcuts ──────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const modals = ['account', 'change-pw', 'delete', 'launch', 'remove-pw', 'add-pw'];
  for (const name of modals) {
    const el = document.getElementById(`${name}-modal`);
    if (el && !el.classList.contains('hidden')) {
      if (name === 'launch' && document.getElementById('btn-close-launch').disabled) return;
      closeModal(name);
      return;
    }
  }
  if (document.getElementById('settings-panel').classList.contains('open')) {
    closeSettings();
  }
});

// ─── Utils ───────────────────────────────────────────────────────────────────

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML;
}

function escAttr(str) {
  return (str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function showMsg(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function clearMsg(el) {
  if (el) { el.textContent = ''; el.classList.add('hidden'); }
}
