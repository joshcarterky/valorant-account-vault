/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — In-app updates (GitHub Releases)
   Python side: vault_app/updater.py. Checks once on launch, prompts the user,
   downloads + SHA-256-verifies the installer, then runs it and closes the app.
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

let _updateInfo = null;
let _updatePollTimer = null;

function _fmtMB(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }

function _setUpdateSettingsText(text) {
  const el = document.getElementById('update-status-text');
  if (el) el.textContent = text;
}

async function refreshAppVersion() {
  try {
    const r = await window.pywebview.api.get_app_version();
    if (r && r.success) document.getElementById('app-version-text').textContent = 'Version ' + r.version;
  } catch (_) { /* bridge not ready */ }
}

async function checkForUpdates({ silent = false } = {}) {
  const btn = document.getElementById('btn-check-updates');
  if (btn) btn.disabled = true;
  if (!silent) _setUpdateSettingsText('Checking…');
  try {
    const r = await window.pywebview.api.check_for_update();
    if (!r || !r.success) {
      if (!silent) _setUpdateSettingsText((r && r.error) || 'Could not check for updates.');
      return;
    }
    if (!r.configured) {
      if (!silent) _setUpdateSettingsText('Update source not configured in this build.');
      return;
    }
    if (r.update_available) {
      _updateInfo = r;
      _setUpdateSettingsText(`Version ${r.latest_version} is available.`);
      openUpdateModal();
    } else if (!silent) {
      _setUpdateSettingsText("You're on the latest version.");
    }
  } catch (_) {
    if (!silent) _setUpdateSettingsText('Could not check for updates.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openUpdateModal() {
  if (!_updateInfo) return;
  document.getElementById('update-modal-title').textContent = 'Update Available';
  document.getElementById('btn-update-now').classList.remove('hidden');
  document.getElementById('btn-update-later').textContent = 'Later';
  document.getElementById('update-modal-versions').textContent =
    `Version ${_updateInfo.latest_version} is available (you have ${_updateInfo.current_version}).`;
  const notes = document.getElementById('update-modal-notes');
  notes.textContent = _updateInfo.notes || '';
  notes.classList.toggle('hidden', !_updateInfo.notes);
  document.getElementById('update-progress').classList.add('hidden');
  clearMsg(document.getElementById('update-modal-error'));
  const go = document.getElementById('btn-update-now');
  go.disabled = false; go.textContent = 'Update Now';
  document.getElementById('btn-update-later').disabled = false;
  openModal('update');
}

// Once, on the first start after an in-app update: show that release's notes.
async function showWhatsNew() {
  try {
    const r = await window.pywebview.api.get_whats_new();
    if (!r || !r.success || !r.show) return false;
    document.getElementById('update-modal-title').textContent = "What's New";
    document.getElementById('update-modal-versions').textContent = `Updated to version ${r.version}.`;
    const notes = document.getElementById('update-modal-notes');
    notes.textContent = r.notes || 'No release notes for this version.';
    notes.classList.remove('hidden');
    document.getElementById('update-progress').classList.add('hidden');
    clearMsg(document.getElementById('update-modal-error'));
    document.getElementById('btn-update-now').classList.add('hidden');
    const close = document.getElementById('btn-update-later');
    close.disabled = false; close.textContent = 'Close';
    openModal('update');
    return true;
  } catch (_) { return false; }
}

async function startUpdate() {
  const go = document.getElementById('btn-update-now');
  const later = document.getElementById('btn-update-later');
  const errEl = document.getElementById('update-modal-error');
  clearMsg(errEl);
  go.disabled = true; later.disabled = true;
  go.textContent = 'Downloading…';
  document.getElementById('update-progress').classList.remove('hidden');

  const r = await window.pywebview.api.start_update_download();
  if (!r || !r.success) return _updateFailed((r && r.error) || 'Download could not start.');

  clearInterval(_updatePollTimer);
  _updatePollTimer = setInterval(async () => {
    const s = await window.pywebview.api.get_update_status();
    if (!s || !s.success) return;
    const pct = s.total ? Math.min(100, Math.round(s.downloaded / s.total * 100)) : 0;
    document.getElementById('update-progress-fill').style.width = pct + '%';
    document.getElementById('update-progress-text').textContent =
      s.total ? `${_fmtMB(s.downloaded)} / ${_fmtMB(s.total)}` : _fmtMB(s.downloaded);

    if (s.state === 'error') { clearInterval(_updatePollTimer); _updateFailed(s.error); }
    else if (s.state === 'ready') {
      clearInterval(_updatePollTimer);
      go.textContent = 'Installing…';
      document.getElementById('update-progress-text').textContent = 'Verified. Closing to install — the app will reopen when done.';
      const ir = await window.pywebview.api.install_update();
      if (!ir || !ir.success) _updateFailed((ir && ir.error) || 'Installer could not start.');
    }
  }, 300);
}

function _updateFailed(message) {
  const errEl = document.getElementById('update-modal-error');
  errEl.textContent = 'Update failed: ' + message;
  errEl.className = 'msg msg--error';
  const go = document.getElementById('btn-update-now');
  go.disabled = false; go.textContent = 'Retry';
  document.getElementById('btn-update-later').disabled = false;
}

document.getElementById('btn-update-now').addEventListener('click', startUpdate);
document.getElementById('btn-update-later').addEventListener('click', () => closeModal('update'));
document.getElementById('btn-check-updates').addEventListener('click', () => checkForUpdates());

// Launch check: wait until the bridge is up and the vault screen is showing,
// so the prompt never covers the unlock screen.
(function scheduleLaunchUpdateCheck() {
  let tries = 0;
  (function wait() {
    const ready = window.pywebview && window.pywebview.api &&
                  typeof window.pywebview.api.check_for_update === 'function';
    const inVault = document.getElementById('screen-vault')?.classList.contains('active');
    if (ready && inVault) {
      refreshAppVersion();
      showWhatsNew().then(shown => { if (!shown) setTimeout(() => checkForUpdates({ silent: true }), 1500); });
      return;
    }
    if (ready && tries === 0) refreshAppVersion();
    if (++tries < 600) setTimeout(wait, 1000);   // give up after ~10 min on lock screen
  })();
})();
