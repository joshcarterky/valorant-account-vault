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
    `<button type="button" class="avatar-swatch ${c === selectedColor ? 'swatch-selected' : ''}" style="background:${c}" data-color="${c}"></button>`
  ).join('');
  el.dataset.selected = selectedColor || AVATAR_COLORS[0];
  el.querySelectorAll('.avatar-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('.avatar-swatch').forEach(b => b.classList.remove('swatch-selected'));
      btn.classList.add('swatch-selected');
      el.dataset.selected = btn.dataset.color;
    });
  });
}

function renderIconGrid(containerId, selectedIcon) {
  const el = document.getElementById(containerId);
  el.innerHTML = CATEGORY_ICONS.map(icon =>
    `<button type="button" class="icon-swatch ${icon.id === (selectedIcon || '') ? 'swatch-selected' : ''}" data-icon="${icon.id}" title="${icon.id || 'None'}">${icon.svg ? _svgIcon(icon.svg, 15) : '—'}</button>`
  ).join('');
  el.dataset.selected = selectedIcon || '';
  el.querySelectorAll('.icon-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('.icon-swatch').forEach(b => b.classList.remove('swatch-selected'));
      btn.classList.add('swatch-selected');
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
        <button class="card-action-btn" data-act="up" ${idx === 0 ? 'disabled' : ''} title="Move up">${ICON_UP}</button>
        <button class="card-action-btn" data-act="down" ${idx === categories.length - 1 ? 'disabled' : ''} title="Move down">${ICON_DOWN}</button>
        <button class="card-action-btn" data-act="edit" title="Edit">${ICON_EDIT}</button>
        <button class="card-action-btn danger" data-act="delete" title="Delete">${ICON_TRASH}</button>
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
        <button class="card-action-btn" data-act="merge" title="Merge into another tag" ${tags.length < 2 ? 'disabled' : ''}>${ICON_MERGE}</button>
        <button class="card-action-btn" data-act="edit" title="Edit">${ICON_EDIT}</button>
        <button class="card-action-btn danger" data-act="delete" title="Delete">${ICON_TRASH}</button>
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
      ${esc(t.name)}<button type="button" class="tag-chip-remove" data-tag-id="${id}">✕</button>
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
