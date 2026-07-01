/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Organize: categories, tags, account tag picker
   (sidebar + bulk toolbar land in later commits)
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── State ───────────────────────────────────────────────────────────────────
let categories = [];
let tags = [];
let categoryFormEditId = null;
let tagFormEditId = null;
let tagMergeFromId = null;

// Small built-in icon set for categories — plain inline SVG paths, no icon-font
// dependency, matching the stroke-icon style already used throughout the app.
const CATEGORY_ICONS = [
  { id: '', svg: '' },
  { id: 'star', svg: '<polygon points="12 2 14.9 8.9 22 9.6 16.6 14.3 18.2 21.3 12 17.6 5.8 21.3 7.4 14.3 2 9.6 9.1 8.9"/>' },
  { id: 'shield', svg: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>' },
  { id: 'target', svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>' },
  { id: 'flag', svg: '<path d="M4 21V4h13l-2.5 4L17 12H4"/>' },
  { id: 'archive', svg: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><line x1="10" y1="12" x2="14" y2="12"/>' },
  { id: 'users', svg: '<circle cx="9" cy="8" r="3"/><path d="M2 20c0-3.3 3-6 7-6s7 2.7 7 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15 20c.2-2.6 1.8-4.7 4-5.6"/>' },
  { id: 'tag', svg: '<path d="M20 12l-8 8-9-9V4h7z"/><circle cx="7.5" cy="7.5" r="1.2"/>' },
  { id: 'crown', svg: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>' },
  { id: 'flame', svg: '<path d="M12 2c1 4-3 5-3 9a3 3 0 0 0 6 0c0-2-1-3-1-3s2 1 2 5a5 5 0 0 1-10 0c0-6 6-6 6-11z"/>' },
  { id: 'bolt', svg: '<polygon points="13 2 3 14 11 14 9 22 21 10 13 10"/>' },
  { id: 'pin', svg: '<path d="M12 2a6 6 0 0 0-6 6c0 4.5 6 12 6 12s6-7.5 6-12a6 6 0 0 0-6-6z"/><circle cx="12" cy="8" r="2"/>' },
];

function _svgIcon(paths, size = 13) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}
function iconSvg(iconId, size = 13) {
  const icon = CATEGORY_ICONS.find(i => i.id === iconId);
  return (icon && icon.svg) ? _svgIcon(icon.svg, size) : '';
}
const ICON_UP    = _svgIcon('<polyline points="18 15 12 9 6 15"/>');
const ICON_DOWN  = _svgIcon('<polyline points="6 9 12 15 18 9"/>');
const ICON_EDIT  = _svgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>');
const ICON_TRASH = _svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>');
const ICON_MERGE = _svgIcon('<path d="M6 3v12a3 3 0 0 0 3 3h9"/><polyline points="16 14 21 18 16 22"/>');

// ─── Data ────────────────────────────────────────────────────────────────────

async function loadOrganizationData() {
  const [catRes, tagRes] = await Promise.all([api.get_categories(), api.get_tags()]);
  categories = Array.isArray(catRes) ? catRes : [];
  tags = Array.isArray(tagRes) ? tagRes : [];
  categories.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

function categoryById(id) { return categories.find(c => c.id === id) || null; }
function tagById(id) { return tags.find(t => t.id === id) || null; }
function categoryAccountCount(id) { return accounts.filter(a => a.category_id === id).length; }
function tagAccountCount(id) { return accounts.filter(a => (a.tag_ids || []).includes(id)).length; }

// ─── Settings entry points (move to sidebar in a later commit) ──────────────

document.getElementById('btn-manage-categories').addEventListener('click', () => {
  closeSettings();
  openCategoriesManager();
});
document.getElementById('btn-manage-tags').addEventListener('click', () => {
  closeSettings();
  openTagsManager();
});

// ─── Shared swatch / icon grid pickers ──────────────────────────────────────

function renderSwatchGrid(containerId, selectedColor) {
  const el = document.getElementById(containerId);
  el.innerHTML = AVATAR_COLORS.map(c =>
    `<button type="button" class="avatar-swatch ${c === selectedColor ? 'swatch-selected' : ''}" style="background:${c}" data-color="${c}" aria-label="Color ${c}" aria-pressed="${c === selectedColor ? 'true' : 'false'}"></button>`
  ).join('');
  el.dataset.selected = selectedColor || AVATAR_COLORS[0];
  el.querySelectorAll('.avatar-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('.avatar-swatch').forEach(b => { b.classList.remove('swatch-selected'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('swatch-selected');
      btn.setAttribute('aria-pressed', 'true');
      el.dataset.selected = btn.dataset.color;
    });
  });
}

function renderIconGrid(containerId, selectedIcon) {
  const el = document.getElementById(containerId);
  el.innerHTML = CATEGORY_ICONS.map(icon =>
    `<button type="button" class="icon-swatch ${icon.id === (selectedIcon || '') ? 'swatch-selected' : ''}" data-icon="${icon.id}" title="${icon.id || 'None'}" aria-label="Icon: ${icon.id || 'None'}" aria-pressed="${icon.id === (selectedIcon || '') ? 'true' : 'false'}">${icon.svg ? _svgIcon(icon.svg, 15) : '—'}</button>`
  ).join('');
  el.dataset.selected = selectedIcon || '';
  el.querySelectorAll('.icon-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('.icon-swatch').forEach(b => { b.classList.remove('swatch-selected'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('swatch-selected');
      btn.setAttribute('aria-pressed', 'true');
      el.dataset.selected = btn.dataset.icon;
    });
  });
}

// ─── Categories manager ──────────────────────────────────────────────────────

document.getElementById('categories-scrim').addEventListener('click', () => closeModal('categories'));
document.getElementById('btn-new-category').addEventListener('click', () => openCategoryForm(null));
document.getElementById('btn-cancel-category-form').addEventListener('click', showCategoriesListView);
document.getElementById('btn-save-category').addEventListener('click', saveCategoryForm);

function openCategoriesManager() {
  showCategoriesListView();
  openModal('categories');
}

function showCategoriesListView() {
  document.getElementById('categories-list-view').classList.remove('hidden');
  document.getElementById('categories-form-view').classList.add('hidden');
  document.getElementById('categories-list-footer').classList.remove('hidden');
  document.getElementById('categories-form-footer').classList.add('hidden');
  renderCategoriesList();
}

function renderCategoriesList() {
  const list = document.getElementById('categories-list');
  list.innerHTML = '';
  if (categories.length === 0) {
    list.innerHTML = '<p class="no-results" style="padding:24px 0">No categories yet.</p>';
    return;
  }
  categories.forEach((cat, idx) => {
    const count = categoryAccountCount(cat.id);
    const row = document.createElement('div');
    row.className = 'manager-list-item';
    row.innerHTML = `
      <span class="manager-item-swatch" style="background:${cat.color}">${iconSvg(cat.icon, 14) || esc(cat.name.slice(0, 1).toUpperCase())}</span>
      <span class="manager-item-name">${esc(cat.name)}</span>
      <span class="manager-item-count">${count} account${count === 1 ? '' : 's'}</span>
      <span class="manager-item-actions">
        <button class="card-action-btn" data-act="up" ${idx === 0 ? 'disabled' : ''} title="Move up" aria-label="Move ${escAttr(cat.name)} up">${ICON_UP}</button>
        <button class="card-action-btn" data-act="down" ${idx === categories.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move ${escAttr(cat.name)} down">${ICON_DOWN}</button>
        <button class="card-action-btn" data-act="edit" title="Edit" aria-label="Edit ${escAttr(cat.name)}">${ICON_EDIT}</button>
        <button class="card-action-btn danger" data-act="delete" title="Delete" aria-label="Delete ${escAttr(cat.name)}">${ICON_TRASH}</button>
      </span>
    `;
    row.querySelector('[data-act="up"]').addEventListener('click', () => moveCategory(idx, -1));
    row.querySelector('[data-act="down"]').addEventListener('click', () => moveCategory(idx, 1));
    row.querySelector('[data-act="edit"]').addEventListener('click', () => openCategoryForm(cat.id));
    row.querySelector('[data-act="delete"]').addEventListener('click', () => deleteCategoryFlow(cat.id));
    list.appendChild(row);
  });
}

function openCategoryForm(id) {
  categoryFormEditId = id;
  document.getElementById('categories-list-view').classList.add('hidden');
  document.getElementById('categories-form-view').classList.remove('hidden');
  document.getElementById('categories-list-footer').classList.add('hidden');
  document.getElementById('categories-form-footer').classList.remove('hidden');
  clearMsg(document.getElementById('category-form-error'));

  const cat = id ? categoryById(id) : null;
  document.getElementById('inp-category-edit-id').value = id || '';
  document.getElementById('inp-category-name').value = cat ? cat.name : '';
  document.getElementById('inp-category-description').value = cat ? (cat.description || '') : '';
  renderSwatchGrid('category-color-grid', cat ? cat.color : AVATAR_COLORS[categories.length % AVATAR_COLORS.length]);
  renderIconGrid('category-icon-grid', cat ? cat.icon : '');
  setTimeout(() => document.getElementById('inp-category-name').focus(), 60);
}

async function saveCategoryForm() {
  const errEl = document.getElementById('category-form-error');
  clearMsg(errEl);
  const name = document.getElementById('inp-category-name').value.trim();
  const description = document.getElementById('inp-category-description').value.trim();
  const color = document.getElementById('category-color-grid').dataset.selected;
  const icon = document.getElementById('category-icon-grid').dataset.selected;
  if (!name) { showMsg(errEl, 'Name is required.'); return; }

  const btn = document.getElementById('btn-save-category');
  btn.disabled = true;
  try {
    const result = categoryFormEditId
      ? await api.update_category(categoryFormEditId, name, description, color, icon)
      : await api.add_category(name, description, color, icon);
    if (result.success) {
      await loadOrganizationData();
      showCategoriesListView();
      setStatus(categoryFormEditId ? `Category "${name}" updated` : `Category "${name}" created`, 'active');
      renderView();
    } else {
      showMsg(errEl, result.error || 'Failed to save category.');
    }
  } finally {
    btn.disabled = false;
  }
}

function moveCategory(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= categories.length) return;
  const ids = categories.map(c => c.id);
  [ids[index], ids[newIndex]] = [ids[newIndex], ids[index]];
  reorderCategoriesTo(ids);
}

async function reorderCategoriesTo(orderedIds) {
  const result = await api.reorder_categories(orderedIds);
  if (result.success) {
    await loadOrganizationData();
    renderCategoriesList();
  }
}

// ponytail: native confirm() instead of a styled modal for category/tag
// delete — keeps this already-large commit from adding a third confirm-modal
// variant. Upgrade path: generalize the existing #delete-modal into a shared
// confirm(title, body, onConfirm) helper if this needs to match the account
// delete flow's styling.
async function deleteCategoryFlow(id) {
  const cat = categoryById(id);
  if (!cat) return;
  const count = categoryAccountCount(id);
  const msg = count > 0
    ? `Delete "${cat.name}"? Its ${count} account${count === 1 ? '' : 's'} will become uncategorized — accounts are never deleted.`
    : `Delete "${cat.name}"? This cannot be undone.`;
  if (!window.confirm(msg)) return;
  const result = await api.delete_category(id);
  if (result.success) {
    await loadOrganizationData();
    await loadAccounts();
    renderCategoriesList();
    setStatus(`Category "${cat.name}" deleted`, '');
  } else {
    setStatus(result.error || 'Failed to delete category', 'error');
  }
}

// ─── Drag-and-drop (Custom Order reorder + drag-to-category) ───────────────
// ponytail: plain HTML5 drag-and-drop, no library. Reorder only takes effect
// in Custom Order sort mode (dragover doesn't preventDefault otherwise, so
// drop never fires); dragging onto a category sidebar item always works
// regardless of sort mode, since recategorizing is meaningful either way.

let draggedAccountId = null;

function attachDragHandlers(el, id) {
  el.addEventListener('dragstart', () => {
    draggedAccountId = id;
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    document.querySelectorAll('.drag-over').forEach(n => n.classList.remove('drag-over'));
    draggedAccountId = null;
  });
  el.addEventListener('dragover', e => {
    if (!draggedAccountId || draggedAccountId === id || sortOrder !== 'custom') return;
    e.preventDefault();
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
  el.addEventListener('drop', e => {
    if (sortOrder !== 'custom' || !draggedAccountId || draggedAccountId === id) return;
    e.preventDefault();
    el.classList.remove('drag-over');
    reorderByDrop(draggedAccountId, id);
  });
}

function reorderByDrop(draggedId, targetId) {
  const visible = getVisibleAccounts();
  const ids = visible.map(a => a.id);
  const fromIndex = ids.indexOf(draggedId);
  const toIndex = ids.indexOf(targetId);
  if (fromIndex === -1 || toIndex === -1) return;
  ids.splice(fromIndex, 1);
  ids.splice(toIndex, 0, draggedId);
  persistCustomOrder(ids);
}

function attachCategoryDropTarget(el, categoryId) {
  el.addEventListener('dragover', e => {
    if (!draggedAccountId) return;
    e.preventDefault();
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
  el.addEventListener('drop', async e => {
    e.preventDefault();
    el.classList.remove('drag-over');
    if (!draggedAccountId) return;
    const id = draggedAccountId;
    draggedAccountId = null;
    const result = await api.bulk_move_to_category([id], categoryId);
    if (result.success) {
      await loadAccounts();
      setStatus('Account moved', 'active');
    }
  });
}

const _uncategorizedSidebarItem = document.querySelector('.sidebar-item[data-scope="uncategorized"]');
if (_uncategorizedSidebarItem) attachCategoryDropTarget(_uncategorizedSidebarItem, null);

// ─── Bulk selection & floating toolbar ──────────────────────────────────────

function toggleAccountSelection(id, checked) {
  if (checked) selectedIds.add(id); else selectedIds.delete(id);
  document.querySelectorAll(`[data-id="${id}"]`).forEach(el => el.classList.toggle('selected', checked));
  updateBulkToolbar();
}

function clearSelection() {
  selectedIds.clear();
  document.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll('.card-select-checkbox').forEach(cb => { cb.checked = false; });
  updateBulkToolbar();
}

function selectAllVisible() {
  getVisibleAccounts().forEach(a => selectedIds.add(a.id));
  document.querySelectorAll('.card-select-checkbox').forEach(cb => { cb.checked = true; });
  document.querySelectorAll('[data-id]').forEach(el => el.classList.add('selected'));
  updateBulkToolbar();
}

function updateBulkToolbar() {
  const toolbar = document.getElementById('bulk-toolbar');
  const count = selectedIds.size;
  toolbar.classList.toggle('hidden', count === 0);
  document.getElementById('bulk-count').textContent = count;
  const chkAll = document.getElementById('chk-select-all-list');
  if (chkAll) {
    const visibleIds = getVisibleAccounts().map(a => a.id);
    const selectedVisible = visibleIds.filter(id => selectedIds.has(id)).length;
    chkAll.checked = visibleIds.length > 0 && selectedVisible === visibleIds.length;
    chkAll.indeterminate = selectedVisible > 0 && selectedVisible < visibleIds.length;
  }
}

document.getElementById('btn-bulk-select-all').addEventListener('click', selectAllVisible);
document.getElementById('btn-bulk-clear').addEventListener('click', clearSelection);
document.getElementById('chk-select-all-list').addEventListener('change', e => {
  if (e.target.checked) selectAllVisible(); else clearSelection();
});

document.getElementById('btn-bulk-favorite').addEventListener('click', async () => {
  const result = await api.bulk_set_favorite([...selectedIds], true);
  if (result.success) { await loadAccounts(); setStatus(`${result.count} account(s) favorited`, 'active'); }
});
document.getElementById('btn-bulk-unfavorite').addEventListener('click', async () => {
  const result = await api.bulk_set_favorite([...selectedIds], false);
  if (result.success) { await loadAccounts(); setStatus(`${result.count} account(s) unfavorited`, 'active'); }
});
document.getElementById('btn-bulk-archive').addEventListener('click', async () => {
  const result = await api.bulk_set_archived([...selectedIds], true);
  if (result.success) { await loadAccounts(); setStatus(`${result.count} account(s) archived`, 'active'); }
});
document.getElementById('btn-bulk-restore').addEventListener('click', async () => {
  const result = await api.bulk_set_archived([...selectedIds], false);
  if (result.success) { await loadAccounts(); setStatus(`${result.count} account(s) restored`, 'active'); }
});
document.getElementById('btn-bulk-export').addEventListener('click', () => {
  openExportOptionsModal({ type: 'selected' });
});

document.getElementById('btn-bulk-delete').addEventListener('click', () => {
  document.getElementById('bulk-delete-count').textContent = selectedIds.size;
  openModal('bulk-delete');
});
document.getElementById('bulk-delete-scrim').addEventListener('click', () => closeModal('bulk-delete'));
document.getElementById('btn-confirm-bulk-delete').addEventListener('click', async () => {
  const btn = document.getElementById('btn-confirm-bulk-delete');
  btn.disabled = true;
  try {
    const result = await api.bulk_delete_accounts([...selectedIds]);
    if (result.success) {
      closeModal('bulk-delete');
      clearSelection();
      await loadAccounts();
      setStatus(`${result.count} account(s) deleted`, '');
    }
  } finally {
    btn.disabled = false;
  }
});

// ─── Bulk move-to-category popup ────────────────────────────────────────────

document.getElementById('btn-bulk-category').addEventListener('click', e => openBulkCategoryPicker(e.currentTarget));

function openBulkCategoryPicker(anchorBtn) {
  document.querySelectorAll('.tag-picker-popup').forEach(p => p.remove());
  const popup = document.createElement('div');
  popup.className = 'tag-picker-popup';
  const options = [`<button type="button" class="sidebar-footer-btn" data-cat="">— Uncategorized —</button>`]
    .concat(categories.map(c => `<button type="button" class="sidebar-footer-btn" data-cat="${c.id}">${iconSvg(c.icon, 12)} ${esc(c.name)}</button>`));
  popup.innerHTML = `<div class="tag-picker-list">${options.join('')}</div>`;

  const rect = anchorBtn.getBoundingClientRect();
  popup.style.top = `${rect.top - 8}px`;
  popup.style.left = `${rect.left}px`;
  popup.style.transform = 'translateY(-100%)';
  document.body.appendChild(popup);

  popup.addEventListener('click', async e => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    const categoryId = btn.dataset.cat || null;
    const result = await api.bulk_move_to_category([...selectedIds], categoryId);
    popup.remove();
    if (result.success) { await loadAccounts(); setStatus(`${result.count} account(s) moved`, 'active'); }
  });

  const closePopup = e => { if (!popup.contains(e.target) && e.target !== anchorBtn) { popup.remove(); document.removeEventListener('click', closePopup); } };
  setTimeout(() => document.addEventListener('click', closePopup), 0);
}

// ─── Bulk add/remove tags popups ────────────────────────────────────────────

document.getElementById('btn-bulk-add-tags').addEventListener('click', e => openBulkTagsPicker(e.currentTarget, 'add'));
document.getElementById('btn-bulk-remove-tags').addEventListener('click', e => openBulkTagsPicker(e.currentTarget, 'remove'));

function openBulkTagsPicker(anchorBtn, mode) {
  document.querySelectorAll('.tag-picker-popup').forEach(p => p.remove());
  const popup = document.createElement('div');
  popup.className = 'tag-picker-popup';
  popup.innerHTML = tags.length === 0
    ? '<p class="tag-picker-empty">No tags yet.</p>'
    : `<div class="tag-picker-list">${tags.map(t => `
        <label class="tag-picker-item">
          <input type="checkbox" data-tag-id="${t.id}" />
          <span class="tag-chip" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">${esc(t.name)}</span>
        </label>`).join('')}</div>
      <div class="tag-picker-create">
        <button type="button" class="btn btn--primary" id="btn-apply-bulk-tags" style="flex:1">${mode === 'add' ? 'Add to selected' : 'Remove from selected'}</button>
      </div>`;

  const rect = anchorBtn.getBoundingClientRect();
  popup.style.top = `${rect.bottom + 6}px`;
  popup.style.left = `${rect.left}px`;
  document.body.appendChild(popup);

  const applyBtn = popup.querySelector('#btn-apply-bulk-tags');
  if (applyBtn) {
    applyBtn.addEventListener('click', async () => {
      const tagIds = [...popup.querySelectorAll('input[data-tag-id]:checked')].map(cb => cb.dataset.tagId);
      if (tagIds.length === 0) return;
      const result = mode === 'add'
        ? await api.bulk_add_tags([...selectedIds], tagIds)
        : await api.bulk_remove_tags([...selectedIds], tagIds);
      popup.remove();
      if (result.success) { await loadAccounts(); setStatus(`Tags updated for ${result.count} account(s)`, 'active'); }
    });
  }

  const closePopup = e => { if (!popup.contains(e.target) && e.target !== anchorBtn) { popup.remove(); document.removeEventListener('click', closePopup); } };
  setTimeout(() => document.addEventListener('click', closePopup), 0);
}

// ─── Sidebar ─────────────────────────────────────────────────────────────────

function renderSidebarCategories() {
  const container = document.getElementById('sidebar-categories-list');
  container.innerHTML = '';
  categories.forEach(cat => {
    const scope = `category:${cat.id}`;
    const count = categoryAccountCount(cat.id);
    const btn = document.createElement('button');
    btn.className = 'sidebar-item' + (sidebarScope === scope ? ' active' : '');
    btn.dataset.scope = scope;
    const iconOrDot = iconSvg(cat.icon, 14) || `<span class="category-color-dot" style="background:${cat.color}"></span>`;
    btn.innerHTML = `
      <span class="sidebar-item-icon" style="color:${cat.color}">${iconOrDot}</span>
      <span class="sidebar-item-label">${esc(cat.name)}</span>
      <span class="sidebar-item-count">${count}</span>
    `;
    btn.addEventListener('click', () => setSidebarScope(scope));
    attachCategoryDropTarget(btn, cat.id);
    container.appendChild(btn);
  });
}

document.getElementById('btn-sidebar-add-category').addEventListener('click', () => {
  openModal('categories');
  openCategoryForm(null);
});
document.getElementById('btn-sidebar-manage-categories').addEventListener('click', openCategoriesManager);
document.getElementById('btn-sidebar-manage-tags').addEventListener('click', openTagsManager);

document.getElementById('btn-sidebar-collapse').addEventListener('click', () => {
  const sidebar = document.getElementById('app-sidebar');
  const collapsed = !sidebar.classList.contains('collapsed');
  sidebar.classList.toggle('collapsed', collapsed);
  saveUiPrefs({ sidebar_collapsed: collapsed });
});

document.getElementById('btn-sidebar-drawer-toggle').addEventListener('click', () => {
  const sidebar = document.getElementById('app-sidebar');
  const scrim = document.getElementById('sidebar-drawer-scrim');
  const open = !sidebar.classList.contains('drawer-open');
  sidebar.classList.toggle('drawer-open', open);
  scrim.classList.toggle('drawer-open', open);
});
document.getElementById('sidebar-drawer-scrim').addEventListener('click', closeDrawerIfOpen);

function closeDrawerIfOpen() {
  document.getElementById('app-sidebar').classList.remove('drawer-open');
  document.getElementById('sidebar-drawer-scrim').classList.remove('drawer-open');
}

function populateCategorySelect(selectedId) {
  const sel = document.getElementById('inp-category');
  sel.innerHTML = '<option value="">— Uncategorized —</option>' +
    categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  sel.value = selectedId || '';
}

// ─── Tags manager ────────────────────────────────────────────────────────────

document.getElementById('tags-scrim').addEventListener('click', () => closeModal('tags'));
document.getElementById('btn-new-tag').addEventListener('click', () => openTagForm(null));
document.getElementById('btn-cancel-tag-form').addEventListener('click', showTagsListView);
document.getElementById('btn-save-tag').addEventListener('click', saveTagForm);
document.getElementById('btn-cancel-tag-merge').addEventListener('click', showTagsListView);
document.getElementById('btn-confirm-tag-merge').addEventListener('click', confirmTagMerge);

function openTagsManager() {
  showTagsListView();
  openModal('tags');
}

function showTagsListView() {
  document.getElementById('tags-list-view').classList.remove('hidden');
  document.getElementById('tags-form-view').classList.add('hidden');
  document.getElementById('tags-merge-view').classList.add('hidden');
  document.getElementById('tags-list-footer').classList.remove('hidden');
  document.getElementById('tags-form-footer').classList.add('hidden');
  document.getElementById('tags-merge-footer').classList.add('hidden');
  renderTagsList();
}

function renderTagsList() {
  const list = document.getElementById('tags-list');
  list.innerHTML = '';
  if (tags.length === 0) {
    list.innerHTML = '<p class="no-results" style="padding:24px 0">No tags yet.</p>';
    return;
  }
  tags.forEach(tag => {
    const count = tagAccountCount(tag.id);
    const row = document.createElement('div');
    row.className = 'manager-list-item';
    row.innerHTML = `
      <span class="tag-chip" style="color:${tag.color};background:${tag.color}22;border-color:${tag.color}55">${esc(tag.name)}</span>
      <span class="manager-item-name"></span>
      <span class="manager-item-count">${count} account${count === 1 ? '' : 's'}</span>
      <span class="manager-item-actions">
        <button class="card-action-btn" data-act="merge" title="Merge into another tag" aria-label="Merge ${escAttr(tag.name)} into another tag" ${tags.length < 2 ? 'disabled' : ''}>${ICON_MERGE}</button>
        <button class="card-action-btn" data-act="edit" title="Edit" aria-label="Edit ${escAttr(tag.name)}">${ICON_EDIT}</button>
        <button class="card-action-btn danger" data-act="delete" title="Delete" aria-label="Delete ${escAttr(tag.name)}">${ICON_TRASH}</button>
      </span>
    `;
    row.querySelector('[data-act="merge"]').addEventListener('click', () => openTagMergeView(tag.id));
    row.querySelector('[data-act="edit"]').addEventListener('click', () => openTagForm(tag.id));
    row.querySelector('[data-act="delete"]').addEventListener('click', () => deleteTagFlow(tag.id));
    list.appendChild(row);
  });
}

function openTagForm(id) {
  tagFormEditId = id;
  document.getElementById('tags-list-view').classList.add('hidden');
  document.getElementById('tags-form-view').classList.remove('hidden');
  document.getElementById('tags-merge-view').classList.add('hidden');
  document.getElementById('tags-list-footer').classList.add('hidden');
  document.getElementById('tags-form-footer').classList.remove('hidden');
  document.getElementById('tags-merge-footer').classList.add('hidden');
  clearMsg(document.getElementById('tag-form-error'));

  const tag = id ? tagById(id) : null;
  document.getElementById('inp-tag-edit-id').value = id || '';
  document.getElementById('inp-tag-name').value = tag ? tag.name : '';
  renderSwatchGrid('tag-color-grid', tag ? tag.color : AVATAR_COLORS[tags.length % AVATAR_COLORS.length]);
  setTimeout(() => document.getElementById('inp-tag-name').focus(), 60);
}

async function saveTagForm() {
  const errEl = document.getElementById('tag-form-error');
  clearMsg(errEl);
  const name = document.getElementById('inp-tag-name').value.trim();
  const color = document.getElementById('tag-color-grid').dataset.selected;
  if (!name) { showMsg(errEl, 'Name is required.'); return; }

  const btn = document.getElementById('btn-save-tag');
  btn.disabled = true;
  try {
    const result = tagFormEditId
      ? await api.update_tag(tagFormEditId, name, color)
      : await api.add_tag(name, color);
    if (result.success) {
      await loadOrganizationData();
      showTagsListView();
      setStatus(tagFormEditId ? `Tag "${name}" updated` : `Tag "${name}" created`, 'active');
      renderView();
    } else {
      showMsg(errEl, result.error || 'Failed to save tag.');
    }
  } finally {
    btn.disabled = false;
  }
}

// ponytail: native confirm() for tag delete too — see note on deleteCategoryFlow.
async function deleteTagFlow(id) {
  const tag = tagById(id);
  if (!tag) return;
  const count = tagAccountCount(id);
  const msg = count > 0
    ? `Delete "${tag.name}"? It will be removed from ${count} account${count === 1 ? '' : 's'} — accounts are never deleted.`
    : `Delete "${tag.name}"? This cannot be undone.`;
  if (!window.confirm(msg)) return;
  const result = await api.delete_tag(id);
  if (result.success) {
    await loadOrganizationData();
    await loadAccounts();
    renderTagsList();
    setStatus(`Tag "${tag.name}" deleted`, '');
  } else {
    setStatus(result.error || 'Failed to delete tag', 'error');
  }
}

function openTagMergeView(fromId) {
  tagMergeFromId = fromId;
  const fromTag = tagById(fromId);
  if (!fromTag) return;
  document.getElementById('tags-list-view').classList.add('hidden');
  document.getElementById('tags-form-view').classList.add('hidden');
  document.getElementById('tags-merge-view').classList.remove('hidden');
  document.getElementById('tags-list-footer').classList.add('hidden');
  document.getElementById('tags-form-footer').classList.add('hidden');
  document.getElementById('tags-merge-footer').classList.remove('hidden');
  clearMsg(document.getElementById('tag-merge-error'));

  document.getElementById('tag-merge-description').innerHTML =
    `Merge <strong>${esc(fromTag.name)}</strong> into another tag. Every account tagged
     <strong>${esc(fromTag.name)}</strong> will be re-tagged, then <strong>${esc(fromTag.name)}</strong> will be deleted.`;

  const sel = document.getElementById('inp-tag-merge-target');
  sel.innerHTML = tags.filter(t => t.id !== fromId).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
}

async function confirmTagMerge() {
  const errEl = document.getElementById('tag-merge-error');
  clearMsg(errEl);
  const toId = document.getElementById('inp-tag-merge-target').value;
  if (!toId) { showMsg(errEl, 'Choose a tag to merge into.'); return; }

  const btn = document.getElementById('btn-confirm-tag-merge');
  btn.disabled = true;
  try {
    const result = await api.merge_tags(tagMergeFromId, toId);
    if (result.success) {
      await loadOrganizationData();
      await loadAccounts();
      showTagsListView();
      setStatus('Tags merged', 'active');
    } else {
      showMsg(errEl, result.error || 'Failed to merge tags.');
    }
  } finally {
    btn.disabled = false;
  }
}

// ─── Account tag picker popup ────────────────────────────────────────────────

function toggleAccountTag(tagId, checked) {
  if (checked) {
    if (!selectedAccountTagIds.includes(tagId)) selectedAccountTagIds.push(tagId);
  } else {
    selectedAccountTagIds = selectedAccountTagIds.filter(id => id !== tagId);
  }
}

function renderAccountTagChips() {
  const el = document.getElementById('account-tags-chips');
  if (selectedAccountTagIds.length === 0) {
    el.innerHTML = '<span class="text-muted" style="font-size:12px">No tags assigned</span>';
    return;
  }
  el.innerHTML = selectedAccountTagIds.map(id => {
    const t = tagById(id);
    if (!t) return '';
    return `<span class="tag-chip" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">
      ${esc(t.name)}<button type="button" class="tag-chip-remove" data-tag-id="${id}" aria-label="Remove tag: ${escAttr(t.name)}">✕</button>
    </span>`;
  }).join('');
  el.querySelectorAll('.tag-chip-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      toggleAccountTag(btn.dataset.tagId, false);
      renderAccountTagChips();
    });
  });
}

function openTagPickerForAccount(anchorBtn) {
  document.querySelectorAll('.tag-picker-popup').forEach(p => p.remove());

  const popup = document.createElement('div');
  popup.className = 'tag-picker-popup';
  popup.innerHTML = `
    <div class="tag-picker-list">
      ${tags.length === 0 ? '<p class="tag-picker-empty">No tags yet — create one below.</p>' : tags.map(t => `
        <label class="tag-picker-item">
          <input type="checkbox" data-tag-id="${t.id}" ${selectedAccountTagIds.includes(t.id) ? 'checked' : ''} />
          <span class="tag-chip" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">${esc(t.name)}</span>
        </label>
      `).join('')}
    </div>
    <div class="tag-picker-create">
      <input type="text" class="field-input" id="inp-new-tag-inline" placeholder="Create new tag…" maxlength="30" />
      <button type="button" class="btn btn--secondary" id="btn-create-tag-inline">Add</button>
    </div>
  `;

  const rect = anchorBtn.getBoundingClientRect();
  popup.style.top = `${rect.bottom + 6}px`;
  popup.style.left = `${rect.left}px`;
  document.body.appendChild(popup);

  popup.querySelectorAll('input[data-tag-id]').forEach(cb => {
    cb.addEventListener('change', () => {
      toggleAccountTag(cb.dataset.tagId, cb.checked);
      renderAccountTagChips();
    });
  });

  popup.querySelector('#btn-create-tag-inline').addEventListener('click', async () => {
    const nameInput = popup.querySelector('#inp-new-tag-inline');
    const name = nameInput.value.trim();
    if (!name) return;
    const color = AVATAR_COLORS[tags.length % AVATAR_COLORS.length];
    const result = await api.add_tag(name, color);
    if (result.success) {
      await loadOrganizationData();
      toggleAccountTag(result.tag.id, true);
      renderAccountTagChips();
      popup.remove();
      document.removeEventListener('click', closePopup);
      openTagPickerForAccount(anchorBtn);
    }
  });

  const closePopup = e => {
    if (!popup.contains(e.target) && e.target !== anchorBtn) {
      popup.remove();
      document.removeEventListener('click', closePopup);
    }
  };
  setTimeout(() => document.addEventListener('click', closePopup), 0);
}
