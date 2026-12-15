/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Render: grid/compact/list dispatch, dashboard strip
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

function renderView() {
  const grid = document.getElementById('account-grid');
  const listWrap = document.getElementById('account-list-wrap');
  const listBody = document.getElementById('account-list-body');
  const empty = document.getElementById('empty-state');
  const noResults = document.getElementById('no-results-state');
  const toolbar = document.getElementById('vault-toolbar');
  const dashStrip = document.getElementById('dashboard-strip');
  const chipsRow = document.getElementById('filter-chips-row');

  updateSidebarActiveStates();
  renderSidebarCategories();
  renderDashboardStrip();

  if (accounts.length === 0) {
    empty.classList.remove('hidden');
    noResults.classList.add('hidden');
    grid.classList.add('hidden');
    listWrap.classList.add('hidden');
    toolbar.classList.add('hidden');
    dashStrip.classList.add('hidden');
    chipsRow.classList.add('hidden');
    updateBulkToolbar();
    return;
  }

  toolbar.classList.remove('hidden');
  dashStrip.classList.remove('hidden');
  empty.classList.add('hidden');

  const visible = getVisibleAccounts();
  renderFilterChips();

  const countEl = document.getElementById('search-result-count');
  if (searchQuery.trim() || hasAnyActiveFilter()) {
    countEl.textContent = `${visible.length} match${visible.length === 1 ? '' : 'es'}`;
    countEl.classList.remove('hidden');
  } else {
    countEl.classList.add('hidden');
  }

  if (visible.length === 0) {
    grid.classList.add('hidden');
    listWrap.classList.add('hidden');
    noResults.classList.remove('hidden');
    updateBulkToolbar();
    return;
  }
  noResults.classList.add('hidden');

  applyViewModeClasses();

  if (viewMode === 'list') {
    grid.classList.add('hidden');
    listWrap.classList.remove('hidden');
    const frag = document.createDocumentFragment();
    visible.forEach(acc => frag.appendChild(buildListRow(acc)));
    listBody.innerHTML = '';
    listBody.appendChild(frag);
    paintCrosshairThumbs(listBody);
    updateSortHeaderIndicator();
  } else {
    listWrap.classList.add('hidden');
    grid.classList.remove('hidden');
    grid.classList.toggle('density-compact', viewMode === 'compact');
    const frag = document.createDocumentFragment();
    visible.forEach(acc => frag.appendChild(buildCard(acc)));
    grid.innerHTML = '';
    grid.appendChild(frag);
    paintCrosshairThumbs(grid);
  }
  updateBulkToolbar();
}

function updateSidebarActiveStates() {
  document.querySelectorAll('.sidebar-item[data-scope]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.scope === sidebarScope);
  });
}

function applyViewModeClasses() {
  document.querySelectorAll('.view-mode-btn').forEach(btn => {
    const active = btn.dataset.view === viewMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function updateSortHeaderIndicator() {
  document.querySelectorAll('.account-list thead th[data-sort]').forEach(th => {
    th.classList.toggle('sorted-active', th.dataset.sort === sortOrder);
  });
}

function renderDashboardStrip() {
  const total = accounts.length;
  const favorites = accounts.filter(a => a.is_favorite).length;
  const recent = accounts.filter(a => !!a.last_used_at).length;
  const never = accounts.filter(a => !a.last_used_at).length;
  const archived = accounts.filter(a => a.is_archived).length;
  const uncategorized = accounts.filter(a => !a.category_id).length;

  document.getElementById('dash-total').textContent = total;
  document.getElementById('dash-favorites').textContent = favorites;
  document.getElementById('dash-recent').textContent = recent;
  document.getElementById('dash-never').textContent = never;
  document.getElementById('dash-archived').textContent = archived;
  document.getElementById('dash-categories').textContent = categories.length;
  document.getElementById('dash-tags').textContent = tags.length;

  document.getElementById('count-all').textContent = total;
  document.getElementById('count-favorites').textContent = favorites;
  document.getElementById('count-recent').textContent = recent;
  document.getElementById('count-never_used').textContent = never;
  document.getElementById('count-uncategorized').textContent = uncategorized;
  document.getElementById('count-archived').textContent = archived;
}

// ─── View mode toggle ────────────────────────────────────────────────────────

document.querySelectorAll('.view-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    viewMode = btn.dataset.view;
    saveUiPrefs({ view_mode: viewMode, card_density: viewMode === 'compact' ? 'compact' : 'comfortable' });
    renderView();
  });
});

// ─── Sortable list-view headers (single-direction per column) ──────────────

document.querySelectorAll('.account-list thead th[data-sort]').forEach(th => {
  th.addEventListener('click', () => {
    sortOrder = th.dataset.sort;
    document.getElementById('inp-sort').value = sortOrder;
    saveUiPrefs({ last_sort_mode: sortOrder });
    renderView();
  });
});

// ─── Rank tiers ──────────────────────────────────────────────────────────────

const RANK_TIER_VAR = {
  IRON: '--rank-iron', BRONZE: '--rank-bronze', SILVER: '--rank-silver',
  GOLD: '--rank-gold', PLATINUM: '--rank-platinum', DIAMOND: '--rank-diamond',
  ASCENDANT: '--rank-ascendant', IMMORTAL: '--rank-immortal', RADIANT: '--rank-radiant',
};

/** Tier colour for a rank string like "Bronze 2"; falls back to unranked grey. */
function rankTierColor(rank) {
  const tier = String(rank || '').trim().toUpperCase().split(/\s+/)[0];
  const varName = RANK_TIER_VAR[tier] || '--rank-unranked';
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v || '#8A8A8A';
}

/** Tinted, notched rank chip. Unranked accounts get the chip too, in grey. */
function rankChipHtml(rank) {
  const label = (rank || '').trim() || 'Unranked';
  const c = rankTierColor(rank);
  return `<span class="rank-chip" style="color:${c};border-color:${c}73;background:${c}1A">` +
         `<i class="rank-chip__pip"></i>${esc(label)}</span>`;
}

/** Largest launch_count in the vault — the scale for the list-view bars. */
function maxLaunchCount() {
  return Math.max(1, ...accounts.map(a => a.launch_count || 0));
}

// ─── List row builder ────────────────────────────────────────────────────────

function buildListRow(acc) {
  const tr = document.createElement('tr');
  tr.className = selectedIds.has(acc.id) ? 'selected' : '';
  tr.dataset.id = acc.id;
  tr.dataset.nickname = acc.nickname;
  tr.dataset.username = acc.username || '';
  tr.dataset.password = acc.password || '';
  tr.draggable = true;

  const category = acc.category_id ? categoryById(acc.category_id) : null;
  const categoryHtml = category
    ? `<span class="category-badge" style="color:${category.color};background:${category.color}22;border-color:${category.color}55">${iconSvg(category.icon, 9)}${esc(category.name)}</span>`
    : '<span class="text-muted">—</span>';

  const tagIds = acc.tag_ids || [];
  const visibleTagIds = tagIds.slice(0, 3);
  const overflow = tagIds.length - visibleTagIds.length;
  const tagsHtml = tagIds.length
    ? visibleTagIds.map(id => {
        const t = tagById(id);
        return t ? `<span class="tag-chip tag-chip--sm" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">${esc(t.name)}</span>` : '';
      }).join(' ') + (overflow > 0 ? ` <span class="tag-chip tag-chip--sm tag-chip--overflow">+${overflow}</span>` : '')
    : '<span class="text-muted">—</span>';

  const lastUsed = acc.last_used_at ? (timeAgo(acc.last_used_at) || '—') : '—';
  const rankHtml = rankChipHtml(acc.rank);

  const favoriteLabel = acc.is_favorite ? 'Remove favorite' : 'Add favorite';
  const archiveLabel = acc.is_archived ? 'Restore' : 'Archive';
  const name = acc.nickname || acc.username;
  const reorderHtml = sortOrder === 'custom' ? `
        <button class="card-action-btn" title="Move up" aria-label="Move up" data-action="move-up">${ICON_UP}</button>
        <button class="card-action-btn" title="Move down" aria-label="Move down" data-action="move-down">${ICON_DOWN}</button>` : '';

  tr.innerHTML = `
    <td><input type="checkbox" class="card-select-checkbox" data-action="select" aria-label="Select ${escAttr(name)}" ${selectedIds.has(acc.id) ? 'checked' : ''} /></td>
    <td><button class="card-favorite-btn ${acc.is_favorite ? 'active' : ''}" data-action="favorite" title="${favoriteLabel}" aria-label="${favoriteLabel}" aria-pressed="${acc.is_favorite ? 'true' : 'false'}">${acc.is_favorite ? '★' : '☆'}</button></td>
    <td>
      <div class="list-identity">
        <span class="list-avatar" style="background:${avatarColorForId(acc.id)}">${esc((name || '??').slice(0, 2).toUpperCase())}</span>
        <span class="list-name" title="${escAttr(name)}">${esc(name)}</span>
        ${acc.is_archived ? '<span class="card-archived-badge">Archived</span>' : ''}
      </div>
    </td>
    <td><span class="list-mono">${esc(maskUser(acc.username))}</span></td>
    <td>${rankHtml}</td>
    <td>${restrictionBadgeHtml(acc)}</td>
    <td>${categoryHtml}</td>
    <td>${tagsHtml}</td>
    <td><span class="list-mono">${lastUsed}</span></td>
    <td>
      <div class="list-usage">
        <span class="list-usage__n">${acc.launch_count || 0}</span>
        <span class="list-usage__bar"><i style="width:${((acc.launch_count || 0) / maxLaunchCount()) * 100}%"></i></span>
      </div>
    </td>
    <td>${xhListCellHtml(acc)}</td>
    <td>${trackerUrl(acc) ? '<button type="button" class="list-tracker-link" data-action="tracker" title="Open on Tracker.gg">Tracker ↗</button>' : '<span class="text-muted">—</span>'}</td>
    <td>
      <div class="list-actions">
        ${reorderHtml}
        <button class="card-action-btn" title="Launch" aria-label="Launch account" data-action="launch">Launch</button>
        <button class="card-action-btn" title="Tracker" aria-label="View on Tracker.gg" data-action="tracker">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </button>
        <button class="card-action-btn" title="Edit" aria-label="Edit account" data-action="edit">${ICON_EDIT}</button>
        <button class="card-action-btn" title="${archiveLabel}" aria-label="${archiveLabel} account" data-action="${acc.is_archived ? 'restore' : 'archive'}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
        </button>
        <button class="card-action-btn danger" title="Delete" aria-label="Delete account" data-action="delete">${ICON_TRASH}</button>
      </div>
    </td>
  `;
  attachDragHandlers(tr, acc.id);
  return tr;
}

// ─── Linked crosshair (Crosshair Vault) ──────────────────────────────────────

/** List-view cell: thumbnail button that copies the account's crosshair code. */
function xhListCellHtml(acc) {
  const x = acc.crosshair_id ? crosshairById(acc.crosshair_id) : null;
  if (!x) return '<span class="text-muted">—</span>';
  return `<button class="xh-acc-chip" data-action="copy-crosshair" title="Copy crosshair: ${esc(x.name)}" aria-label="Copy crosshair ${esc(x.name)}">` +
         `<canvas data-xh-code-of="${esc(x.id)}" width="24" height="24"></canvas></button>`;
}

/** Card copy row: third button when the account has a linked crosshair. */
function xhCardButtonHtml(acc) {
  const x = acc.crosshair_id ? crosshairById(acc.crosshair_id) : null;
  if (!x) return '';
  return `<button class="btn-copy xh-card-copy" data-action="copy-crosshair" title="Copy crosshair: ${esc(x.name)}" aria-label="Copy crosshair ${esc(x.name)}">` +
         `<canvas data-xh-code-of="${esc(x.id)}" width="20" height="20"></canvas></button>`;
}

function restrictionBadgeHtml(acc) {
  const r = restrictionInfo(acc);
  if (!r) return '<span class="text-muted">—</span>';
  return `<span class="status-badge status-badge--${r.tone}" title="${escAttr(r.full + (r.note ? ' — ' + r.note : ''))}">${esc(r.label)}</span>`;
}
