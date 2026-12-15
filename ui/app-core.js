/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Core: API proxy, vault lifecycle, app-level UI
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
  list_crosshairs:          () => Promise.resolve([]),
  check_crosshair_code:     () => Promise.resolve({ success: true, valid: true, warning: null, duplicate: null }),
  save_crosshair:           (p) => Promise.resolve({ success: true, crosshair: { ...p, id: p.id || 'stub' } }),
  delete_crosshairs:        () => Promise.resolve({ success: true, count: 0 }),
  set_crosshair_favorite:   () => Promise.resolve({ success: true, count: 0 }),
  add_crosshair_tag:        () => Promise.resolve({ success: true, count: 0 }),
  mark_crosshair_copied:    () => Promise.resolve({ success: true, copies: 0 }),
  set_account_crosshair:    () => Promise.resolve({ success: true }),
  import_crosshairs:        () => Promise.resolve({ success: true, added: 0, duplicates: 0, invalid: 0 }),
  import_crosshairs_file:   () => Promise.resolve({ success: true, cancelled: true }),
  import_accounts_file:     () => Promise.resolve({ success: true, cancelled: true }),
  get_past_passwords:       () => Promise.resolve({ success: true, passwords: [] }),
  export_crosshairs:        () => Promise.resolve({ success: true, cancelled: true }),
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
let isProtected = true;   // mirrors config.protected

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

// ─── Theme toggle ─────────────────────────────────────────────────────────────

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
    crosshairs = [];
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

const ESCAPE_MODALS = ['crosshair-delete', 'crosshair-import', 'crosshair', 'discard-confirm', 'account', 'categories', 'tags', 'filters', 'bulk-delete', 'archived-launch', 'export-options', 'change-pw', 'delete', 'launch', 'remove-pw', 'add-pw'];

const NON_TEXT_INPUT_TYPES = ['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'];

function isTypingContext(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUT_TYPES.includes((el.type || 'text').toLowerCase());
  return false;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    for (const name of ESCAPE_MODALS) {
      const el = document.getElementById(`${name}-modal`);
      if (el && !el.classList.contains('hidden')) {
        if (name === 'launch' && document.getElementById('btn-close-launch').disabled) return;
        if (name === 'account') { closeAccountModal(); return; }
        if (name === 'crosshair') { closeCrosshairModal(false); return; }
        closeModal(name);
        return;
      }
    }
    if (document.getElementById('settings-panel').classList.contains('open')) {
      closeSettings();
      return;
    }
    if (typeof selectedIds !== 'undefined' && selectedIds.size > 0) {
      clearSelection();
    }
    if (typeof xhSelectedIds !== 'undefined' && xhSelectedIds.size > 0) {
      clearCrosshairSelection();
    }
    return;
  }

  // Everything below is guarded against typing contexts (search box, modal
  // form fields, etc.) so shortcuts don't fire while the user is typing.
  if (isTypingContext(e.target)) return;

  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  // Shortcuts only apply on the vault screen, with no modal open.
  if (!document.getElementById('screen-vault').classList.contains('active')) return;
  if (document.querySelector('.modal:not(.hidden)')) return;

  // Pro Settings tab is a read-only reference — no account shortcuts there.
  if (typeof appView !== 'undefined' && appView === 'pro') return;

  if (typeof appView !== 'undefined' && appView === 'crosshairs') {
    if (mod && !e.shiftKey && key === 'f') { e.preventDefault(); document.getElementById('xh-search').focus(); return; }
    if (mod && !e.shiftKey && key === 'n') { e.preventDefault(); openCrosshairEditor(null); return; }
    if (!mod && key === 'a') { e.preventDefault(); selectAllVisibleCrosshairs(); return; }
    return;
  }

  if (mod && !e.shiftKey && key === 'f') {
    e.preventDefault();
    document.getElementById('inp-search').focus();
    return;
  }
  if (mod && e.shiftKey && key === 'n') {
    e.preventDefault();
    openCategoriesManager();
    return;
  }
  if (mod && !e.shiftKey && key === 'n') {
    e.preventDefault();
    openAddModal();
    return;
  }
  if (!mod && key === 'a') {
    e.preventDefault();
    selectAllVisible();
    return;
  }
  if (!mod && (key === '1' || key === '2' || key === '3')) {
    const view = { '1': 'grid', '2': 'compact', '3': 'list' }[key];
    const btn = document.querySelector(`.view-mode-btn[data-view="${view}"]`);
    if (btn) btn.click();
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

function timeAgo(ts) {
  if (!ts) return null;
  const time = typeof ts === 'number' ? ts : new Date(ts).getTime();
  if (Number.isNaN(time)) return null;
  const diff = Date.now() - time;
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

// Custom Tracker.gg URL if set, else one built from a Riot ID nickname ("Name#TAG"), else ''.
function trackerUrl(acc) {
  const custom = (acc.tracker_url || '').trim();
  if (custom) return custom;
  const m = (acc.nickname || '').match(/^(.+?)\s*#\s*([^#\s]+)\s*$/);
  return m ? `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(`${m[1].trim()}#${m[2]}`)}/overview` : '';
}

// Ban / restriction badge for an account, or null. Timed ones end by themselves after their date.
// [short label for the list, full label for the tooltip, tone]
const RESTRICTION_LABELS = {
  ranked: ['Ranked', 'Ranked restricted', 'amber'], queue: ['Queue', 'Queue restricted', 'amber'],
  chat: ['Chat', 'Chat / voice restricted', 'blue'], suspended: ['Suspended', 'Suspended', 'red'],
  banned: ['Banned', 'Permanently banned', 'red'],
};
function restrictionInfo(acc, now = new Date()) {
  const def = RESTRICTION_LABELS[acc.restriction];
  if (!def) return null;
  let label = def[0], full = def[1];
  if (acc.restriction_until && acc.restriction !== 'banned') {
    const end = new Date(acc.restriction_until + 'T23:59:59');
    if (!isNaN(end)) {
      const days = Math.ceil((end - now) / 86400000);
      if (days <= 0) return null;
      label += ` · ${days}d`;
      full += ` until ${acc.restriction_until} (${days} day${days === 1 ? '' : 's'} left)`;
    }
  }
  return { label, full, tone: def[2], kind: acc.restriction, note: acc.restriction_note || '' };
}

function maskUser(u) {
  if (!u) return '';
  if (u.length <= 3) return '•'.repeat(u.length);
  return u.slice(0, 3) + '•'.repeat(Math.min(u.length - 3, 8));
}
