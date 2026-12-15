/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Query: sidebar scope, filters, search, sort
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── State ───────────────────────────────────────────────────────────────────
let sidebarScope = 'all';        // 'all' | 'favorites' | 'recent' | 'never_used' | 'uncategorized' | 'archived' | 'category:<id>'
let viewMode = 'grid';           // 'grid' | 'compact' | 'list'
let cardDensity = 'comfortable';
let categoryOrders = {};         // { '__all__': [...ids], '__uncategorized__': [...], '<catId>': [...] }
let activeFilters = defaultFilters();
let _uiPrefsLoaded = false;

function defaultFilters() {
  return {
    rankMin: '', rankMax: '', tagIds: [], usage: '',
    favoriteOnly: false, showArchived: false,
    hasNotes: false, hasTracker: false, hasEmail: false,
    missingEmail: false, missingTracker: false, restricted: false, banned: false,
    dupeUsername: false, dupeEmail: false,
    addedFrom: '', addedTo: '', usedFrom: '', usedTo: '',
  };
}

async function loadUiPrefs() {
  if (_uiPrefsLoaded) return;
  _uiPrefsLoaded = true;
  const cfg = await api.get_config();
  sortOrder = cfg.last_sort_mode || 'custom';
  sidebarScope = cfg.last_sidebar_scope || 'all';
  viewMode = cfg.view_mode || 'grid';
  cardDensity = cfg.card_density || 'comfortable';
  document.getElementById('inp-sort').value = sortOrder;
  document.getElementById('app-sidebar').classList.toggle('collapsed', !!cfg.sidebar_collapsed);
}

function saveUiPrefs(partial) {
  api.save_ui_prefs(partial).catch(() => {});
}

async function loadCategoryOrders() {
  const res = await api.get_category_orders();
  categoryOrders = (res && typeof res === 'object') ? res : {};
}

// ─── Rank weight table ───────────────────────────────────────────────────────
// Fixes the old array-index sort: unknown/custom ranks now always sort last,
// in BOTH ascending and descending directions, via an out-of-band Infinity
// weight instead of relying on Array.indexOf's -1-means-not-found quirk.
const RANK_WEIGHTS = {
  'UNRANKED': 0,
  'IRON 1': 1, 'IRON 2': 2, 'IRON 3': 3,
  'BRONZE 1': 4, 'BRONZE 2': 5, 'BRONZE 3': 6,
  'SILVER 1': 7, 'SILVER 2': 8, 'SILVER 3': 9,
  'GOLD 1': 10, 'GOLD 2': 11, 'GOLD 3': 12,
  'PLATINUM 1': 13, 'PLATINUM 2': 14, 'PLATINUM 3': 15,
  'DIAMOND 1': 16, 'DIAMOND 2': 17, 'DIAMOND 3': 18,
  'ASCENDANT 1': 19, 'ASCENDANT 2': 20, 'ASCENDANT 3': 21,
  'IMMORTAL 1': 22, 'IMMORTAL 2': 23, 'IMMORTAL 3': 24,
  'RADIANT': 25,
};

function rankWeight(rank) {
  const key = (rank || 'UNRANKED').toUpperCase().trim();
  return Object.prototype.hasOwnProperty.call(RANK_WEIGHTS, key) ? RANK_WEIGHTS[key] : Infinity;
}

function titleCaseRank(key) {
  return key.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function compareNicknameTiebreak(a, b) {
  return (a.nickname || a.username || '').localeCompare(b.nickname || b.username || '');
}

function compareByRank(a, b, ascending) {
  const wa = rankWeight(a.rank), wb = rankWeight(b.rank);
  if (wa === Infinity && wb === Infinity) return compareNicknameTiebreak(a, b);
  if (wa === Infinity) return 1;
  if (wb === Infinity) return -1;
  const primary = ascending ? wa - wb : wb - wa;
  return primary !== 0 ? primary : compareNicknameTiebreak(a, b);
}

function toTime(iso) {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

// ─── Custom (manual) order resolution ───────────────────────────────────────

function scopeToOrderKey(scope) {
  if (scope === 'all') return '__all__';
  if (scope === 'uncategorized') return '__uncategorized__';
  if (scope.startsWith('category:')) return scope.slice('category:'.length);
  return '__all__';   // smart views (favorites/recent/never_used/archived) share the All Accounts order
}

function applyCustomOrder(list) {
  const order = categoryOrders[scopeToOrderKey(sidebarScope)] || categoryOrders['__all__'] || [];
  const visibleIds = new Set(list.map(a => a.id));
  const known = order.filter(id => visibleIds.has(id));
  const knownSet = new Set(known);
  const byId = new Map(list.map(a => [a.id, a]));
  const rest = list.filter(a => !knownSet.has(a.id));
  return [...known.map(id => byId.get(id)).filter(Boolean), ...rest];
}

// ─── Sort ────────────────────────────────────────────────────────────────────

function applySort(list, mode) {
  const arr = [...list];
  switch (mode) {
    case 'nickname_asc': arr.sort((a, b) => compareNicknameTiebreak(a, b)); break;
    case 'nickname_desc': arr.sort((a, b) => -compareNicknameTiebreak(a, b)); break;
    case 'rank_asc': arr.sort((a, b) => compareByRank(a, b, true)); break;
    case 'rank_desc': arr.sort((a, b) => compareByRank(a, b, false)); break;
    case 'last_used_desc': arr.sort((a, b) => (toTime(b.last_used_at) - toTime(a.last_used_at)) || compareNicknameTiebreak(a, b)); break;
    case 'last_used_asc': arr.sort((a, b) => (toTime(a.last_used_at) - toTime(b.last_used_at)) || compareNicknameTiebreak(a, b)); break;
    case 'created_desc': arr.sort((a, b) => (toTime(b.created_at) - toTime(a.created_at)) || compareNicknameTiebreak(a, b)); break;
    case 'created_asc': arr.sort((a, b) => (toTime(a.created_at) - toTime(b.created_at)) || compareNicknameTiebreak(a, b)); break;
    case 'updated_desc': arr.sort((a, b) => (toTime(b.updated_at) - toTime(a.updated_at)) || compareNicknameTiebreak(a, b)); break;
    case 'updated_asc': arr.sort((a, b) => (toTime(a.updated_at) - toTime(b.updated_at)) || compareNicknameTiebreak(a, b)); break;
    case 'launch_count_desc': arr.sort((a, b) => ((b.launch_count || 0) - (a.launch_count || 0)) || compareNicknameTiebreak(a, b)); break;
    case 'launch_count_asc': arr.sort((a, b) => ((a.launch_count || 0) - (b.launch_count || 0)) || compareNicknameTiebreak(a, b)); break;
    case 'category_name':
      arr.sort((a, b) => {
        const ca = a.category_id ? ((categoryById(a.category_id) || {}).name || '') : '';
        const cb = b.category_id ? ((categoryById(b.category_id) || {}).name || '') : '';
        if (!ca && cb) return 1;
        if (ca && !cb) return -1;
        return ca.localeCompare(cb) || compareNicknameTiebreak(a, b);
      });
      break;
    case 'favorite_first': arr.sort((a, b) => ((b.is_favorite ? 1 : 0) - (a.is_favorite ? 1 : 0)) || compareNicknameTiebreak(a, b)); break;
    case 'archived_last': arr.sort((a, b) => ((a.is_archived ? 1 : 0) - (b.is_archived ? 1 : 0)) || compareNicknameTiebreak(a, b)); break;
    case 'username_asc': arr.sort((a, b) => (a.username || '').localeCompare(b.username || '') || compareNicknameTiebreak(a, b)); break;
    case 'email_asc':
      arr.sort((a, b) => {
        const ea = a.email || '', eb = b.email || '';
        if (!ea && eb) return 1;
        if (ea && !eb) return -1;
        return ea.localeCompare(eb) || compareNicknameTiebreak(a, b);
      });
      break;
    case 'custom':
    default:
      return applyCustomOrder(arr);
  }
  return arr;
}

// ─── Scope (sidebar smart views + categories) ───────────────────────────────

function applyScope(list, scope) {
  if (scope === 'all') return list;
  if (scope === 'favorites') return list.filter(a => a.is_favorite);
  if (scope === 'recent') return list.filter(a => !!a.last_used_at);
  if (scope === 'never_used') return list.filter(a => !a.last_used_at);
  if (scope === 'uncategorized') return list.filter(a => !a.category_id);
  if (scope === 'archived') return list.filter(a => a.is_archived);
  if (scope.startsWith('category:')) {
    const id = scope.slice('category:'.length);
    return list.filter(a => a.category_id === id);
  }
  return list;
}

function applyArchivedVisibility(list, scope, filters) {
  if (scope === 'archived') return list;        // the dedicated view always shows them
  if (filters.showArchived) return list;         // explicit "show archived" override
  return list.filter(a => !a.is_archived);
}

// ─── Advanced filters ────────────────────────────────────────────────────────

function countBy(list, keyFn) {
  const counts = {};
  for (const item of list) {
    const k = keyFn(item);
    if (!k) continue;
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

function applyAdvancedFilters(list, filters) {
  let result = list;
  if (filters.rankMin) result = result.filter(a => rankWeight(a.rank) >= rankWeight(filters.rankMin));
  if (filters.rankMax) result = result.filter(a => rankWeight(a.rank) <= rankWeight(filters.rankMax));
  if (filters.tagIds.length) result = result.filter(a => (a.tag_ids || []).some(id => filters.tagIds.includes(id)));
  if (filters.usage === 'used') result = result.filter(a => !!a.last_used_at);
  if (filters.usage === 'never') result = result.filter(a => !a.last_used_at);
  if (filters.favoriteOnly) result = result.filter(a => a.is_favorite);
  if (filters.hasNotes) result = result.filter(a => !!(a.notes || '').trim());
  if (filters.hasTracker) result = result.filter(a => !!(a.tracker_url || '').trim());
  if (filters.restricted) result = result.filter(a => ['ranked', 'queue', 'chat'].includes((restrictionInfo(a) || {}).kind));
  if (filters.banned) result = result.filter(a => ['suspended', 'banned'].includes((restrictionInfo(a) || {}).kind));
  if (filters.missingTracker) result = result.filter(a => !(a.tracker_url || '').trim());
  if (filters.hasEmail) result = result.filter(a => !!(a.email || '').trim());
  if (filters.missingEmail) result = result.filter(a => !(a.email || '').trim());

  // Duplicate checks always look at the whole vault, not just the current
  // scoped/filtered slice — a duplicate elsewhere in the vault still counts.
  if (filters.dupeUsername) {
    const counts = countBy(accounts, a => (a.username || '').toLowerCase().trim());
    result = result.filter(a => counts[(a.username || '').toLowerCase().trim()] > 1);
  }
  if (filters.dupeEmail) {
    const withEmail = accounts.filter(a => (a.email || '').trim());
    const counts = countBy(withEmail, a => (a.email || '').toLowerCase().trim());
    result = result.filter(a => {
      const key = (a.email || '').toLowerCase().trim();
      return key && counts[key] > 1;
    });
  }

  if (filters.addedFrom) result = result.filter(a => a.created_at && a.created_at.slice(0, 10) >= filters.addedFrom);
  if (filters.addedTo) result = result.filter(a => a.created_at && a.created_at.slice(0, 10) <= filters.addedTo);
  if (filters.usedFrom) result = result.filter(a => a.last_used_at && a.last_used_at.slice(0, 10) >= filters.usedFrom);
  if (filters.usedTo) result = result.filter(a => a.last_used_at && a.last_used_at.slice(0, 10) <= filters.usedTo);

  return result;
}

// ─── Search (free text + field:value prefixes) ──────────────────────────────
// Never matches password / email_password.

const SEARCH_PREFIXES = ['name', 'user', 'rank', 'category', 'tag', 'email', 'notes', 'favorite', 'archived'];

function parseSearchQuery(raw) {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const structured = { name: [], user: [], rank: [], category: [], tag: [], email: [], notes: [], favorite: null, archived: null };
  const free = [];
  for (const tok of tokens) {
    const m = tok.match(/^(\w+):(.+)$/);
    if (m && SEARCH_PREFIXES.includes(m[1].toLowerCase())) {
      const key = m[1].toLowerCase();
      const val = m[2].toLowerCase();
      if (key === 'favorite' || key === 'archived') {
        structured[key] = (val === 'true' || val === '1' || val === 'yes');
      } else {
        structured[key].push(val);
      }
    } else {
      free.push(tok.toLowerCase());
    }
  }
  return { structured, freeText: free.join(' ') };
}

function applySearch(list, rawQuery) {
  if (!rawQuery || !rawQuery.trim()) return list;
  const { structured, freeText } = parseSearchQuery(rawQuery);

  return list.filter(acc => {
    for (const v of structured.name) if (!(acc.nickname || '').toLowerCase().includes(v)) return false;
    for (const v of structured.user) if (!(acc.username || '').toLowerCase().includes(v)) return false;
    for (const v of structured.rank) if (!(acc.rank || '').toLowerCase().includes(v)) return false;
    for (const v of structured.email) if (!(acc.email || '').toLowerCase().includes(v)) return false;
    for (const v of structured.notes) if (!(acc.notes || '').toLowerCase().includes(v)) return false;
    for (const v of structured.category) {
      const cat = acc.category_id ? categoryById(acc.category_id) : null;
      if (!cat || !cat.name.toLowerCase().includes(v)) return false;
    }
    for (const v of structured.tag) {
      const tagNames = (acc.tag_ids || []).map(id => (tagById(id) || {}).name || '').join(' ').toLowerCase();
      if (!tagNames.includes(v)) return false;
    }
    if (structured.favorite !== null && !!acc.is_favorite !== structured.favorite) return false;
    if (structured.archived !== null && !!acc.is_archived !== structured.archived) return false;

    if (freeText) {
      const category = acc.category_id ? categoryById(acc.category_id) : null;
      const tagNames = (acc.tag_ids || []).map(id => (tagById(id) || {}).name || '').join(' ');
      const haystack = [acc.nickname, acc.username, acc.rank, category ? category.name : '', tagNames, acc.email, acc.notes]
        .join(' ').toLowerCase();
      if (!haystack.includes(freeText)) return false;
    }
    return true;
  });
}

// ─── The pipeline ────────────────────────────────────────────────────────────

function getVisibleAccounts() {
  let list = accounts;
  list = applyScope(list, sidebarScope);
  list = applyArchivedVisibility(list, sidebarScope, activeFilters);
  list = applyAdvancedFilters(list, activeFilters);
  list = applySearch(list, searchQuery);
  list = applySort(list, sortOrder);
  return list;
}

function hasAnyActiveFilter() {
  return Object.values(activeFilters).some(v => Array.isArray(v) ? v.length > 0 : !!v);
}

// ─── Sidebar scope selection ─────────────────────────────────────────────────

function setSidebarScope(scope) {
  sidebarScope = scope;
  saveUiPrefs({ last_sidebar_scope: scope });
  renderView();
  closeDrawerIfOpen();
}

document.querySelectorAll('.sidebar-item[data-scope]').forEach(btn => {
  btn.addEventListener('click', () => setSidebarScope(btn.dataset.scope));
});
document.querySelectorAll('.dash-stat[data-scope]').forEach(btn => {
  btn.addEventListener('click', () => setSidebarScope(btn.dataset.scope));
});
document.getElementById('dash-categories-btn').addEventListener('click', () => openCategoriesManager());
document.getElementById('dash-tags-btn').addEventListener('click', () => openTagsManager());

// ─── Sort select ─────────────────────────────────────────────────────────────

document.getElementById('inp-sort').addEventListener('change', e => {
  sortOrder = e.target.value;
  saveUiPrefs({ last_sort_mode: sortOrder });
  renderView();
});

// ─── Search ──────────────────────────────────────────────────────────────────

const inpSearch = document.getElementById('inp-search');
const btnSearchClear = document.getElementById('btn-search-clear');
inpSearch.addEventListener('input', () => {
  searchQuery = inpSearch.value;
  btnSearchClear.classList.toggle('hidden', !searchQuery);
  renderView();
});
btnSearchClear.addEventListener('click', () => {
  inpSearch.value = '';
  searchQuery = '';
  btnSearchClear.classList.add('hidden');
  renderView();
});
document.getElementById('btn-clear-filters-empty').addEventListener('click', () => {
  inpSearch.value = '';
  searchQuery = '';
  btnSearchClear.classList.add('hidden');
  clearAllFilters();
});

// ─── Advanced filter panel ───────────────────────────────────────────────────

document.getElementById('btn-open-filters').addEventListener('click', openFiltersModal);
document.getElementById('filters-scrim').addEventListener('click', () => closeModal('filters'));
document.getElementById('btn-clear-filters').addEventListener('click', () => { clearAllFilters(); closeModal('filters'); });

function openFiltersModal() {
  const rankOptions = ['<option value="">Any</option>']
    .concat(Object.keys(RANK_WEIGHTS).map(r => `<option value="${r}">${titleCaseRank(r)}</option>`))
    .join('');
  document.getElementById('filter-rank-min').innerHTML = rankOptions;
  document.getElementById('filter-rank-max').innerHTML = rankOptions;
  document.getElementById('filter-rank-min').value = activeFilters.rankMin;
  document.getElementById('filter-rank-max').value = activeFilters.rankMax;

  const tagsList = document.getElementById('filter-tags-list');
  tagsList.innerHTML = tags.length === 0
    ? '<p class="tag-picker-empty">No tags yet.</p>'
    : tags.map(t => `
        <label class="tag-picker-item">
          <input type="checkbox" data-tag-id="${t.id}" ${activeFilters.tagIds.includes(t.id) ? 'checked' : ''} />
          <span class="tag-chip" style="color:${t.color};background:${t.color}22;border-color:${t.color}55">${esc(t.name)}</span>
        </label>`).join('');

  document.getElementById('filter-usage').value = activeFilters.usage;
  document.getElementById('filter-favorite-only').checked = activeFilters.favoriteOnly;
  document.getElementById('filter-show-archived').checked = activeFilters.showArchived;
  document.getElementById('filter-has-notes').checked = activeFilters.hasNotes;
  document.getElementById('filter-has-tracker').checked = activeFilters.hasTracker;
  document.getElementById('filter-has-email').checked = activeFilters.hasEmail;
  document.getElementById('filter-missing-email').checked = activeFilters.missingEmail;
  document.getElementById('filter-missing-tracker').checked = activeFilters.missingTracker;
  document.getElementById('filter-restricted').checked = activeFilters.restricted;
  document.getElementById('filter-banned').checked = activeFilters.banned;
  document.getElementById('filter-dupe-username').checked = activeFilters.dupeUsername;
  document.getElementById('filter-dupe-email').checked = activeFilters.dupeEmail;
  document.getElementById('filter-added-from').value = activeFilters.addedFrom;
  document.getElementById('filter-added-to').value = activeFilters.addedTo;
  document.getElementById('filter-used-from').value = activeFilters.usedFrom;
  document.getElementById('filter-used-to').value = activeFilters.usedTo;

  openModal('filters');
}

function collectFiltersFromModal() {
  activeFilters.rankMin = document.getElementById('filter-rank-min').value;
  activeFilters.rankMax = document.getElementById('filter-rank-max').value;
  activeFilters.tagIds = [...document.querySelectorAll('#filter-tags-list input[data-tag-id]:checked')].map(cb => cb.dataset.tagId);
  activeFilters.usage = document.getElementById('filter-usage').value;
  activeFilters.favoriteOnly = document.getElementById('filter-favorite-only').checked;
  activeFilters.showArchived = document.getElementById('filter-show-archived').checked;
  activeFilters.hasNotes = document.getElementById('filter-has-notes').checked;
  activeFilters.hasTracker = document.getElementById('filter-has-tracker').checked;
  activeFilters.hasEmail = document.getElementById('filter-has-email').checked;
  activeFilters.missingEmail = document.getElementById('filter-missing-email').checked;
  activeFilters.missingTracker = document.getElementById('filter-missing-tracker').checked;
  activeFilters.restricted = document.getElementById('filter-restricted').checked;
  activeFilters.banned = document.getElementById('filter-banned').checked;
  activeFilters.dupeUsername = document.getElementById('filter-dupe-username').checked;
  activeFilters.dupeEmail = document.getElementById('filter-dupe-email').checked;
  activeFilters.addedFrom = document.getElementById('filter-added-from').value;
  activeFilters.addedTo = document.getElementById('filter-added-to').value;
  activeFilters.usedFrom = document.getElementById('filter-used-from').value;
  activeFilters.usedTo = document.getElementById('filter-used-to').value;
  renderView();
}

[
  'filter-rank-min', 'filter-rank-max', 'filter-usage', 'filter-favorite-only', 'filter-show-archived',
  'filter-has-notes', 'filter-has-tracker', 'filter-has-email', 'filter-missing-email', 'filter-missing-tracker', 'filter-restricted', 'filter-banned',
  'filter-dupe-username', 'filter-dupe-email', 'filter-added-from', 'filter-added-to', 'filter-used-from', 'filter-used-to',
].forEach(id => document.getElementById(id).addEventListener('change', collectFiltersFromModal));
document.getElementById('filter-tags-list').addEventListener('change', collectFiltersFromModal);

function clearOneFilter(key) {
  if (key === 'rankMin') activeFilters.rankMin = '';
  else if (key === 'rankMax') activeFilters.rankMax = '';
  else if (key === 'tagIds') activeFilters.tagIds = [];
  else if (key === 'usage') activeFilters.usage = '';
  else if (key === 'addedRange') { activeFilters.addedFrom = ''; activeFilters.addedTo = ''; }
  else if (key === 'usedRange') { activeFilters.usedFrom = ''; activeFilters.usedTo = ''; }
  else activeFilters[key] = false;
  renderView();
}

function clearAllFilters() {
  activeFilters = defaultFilters();
  renderView();
}

function renderFilterChips() {
  const row = document.getElementById('filter-chips-row');
  const f = activeFilters;
  const chips = [];
  if (f.rankMin) chips.push({ key: 'rankMin', label: `Rank ≥ ${titleCaseRank(f.rankMin)}` });
  if (f.rankMax) chips.push({ key: 'rankMax', label: `Rank ≤ ${titleCaseRank(f.rankMax)}` });
  if (f.tagIds.length) chips.push({ key: 'tagIds', label: `Tags: ${f.tagIds.map(id => (tagById(id) || {}).name).filter(Boolean).join(', ')}` });
  if (f.usage) chips.push({ key: 'usage', label: f.usage === 'used' ? 'Used at least once' : 'Never used' });
  if (f.favoriteOnly) chips.push({ key: 'favoriteOnly', label: 'Favorites only' });
  if (f.showArchived) chips.push({ key: 'showArchived', label: 'Showing archived' });
  if (f.hasNotes) chips.push({ key: 'hasNotes', label: 'Has notes' });
  if (f.hasTracker) chips.push({ key: 'hasTracker', label: 'Has tracker' });
  if (f.hasEmail) chips.push({ key: 'hasEmail', label: 'Has email' });
  if (f.missingEmail) chips.push({ key: 'missingEmail', label: 'Missing email' });
  if (f.restricted) chips.push({ key: 'restricted', label: 'Restricted' });
  if (f.banned) chips.push({ key: 'banned', label: 'Banned / suspended' });
  if (f.missingTracker) chips.push({ key: 'missingTracker', label: 'Missing tracker' });
  if (f.dupeUsername) chips.push({ key: 'dupeUsername', label: 'Duplicate username' });
  if (f.dupeEmail) chips.push({ key: 'dupeEmail', label: 'Duplicate email' });
  if (f.addedFrom || f.addedTo) chips.push({ key: 'addedRange', label: `Added ${f.addedFrom || '…'} → ${f.addedTo || '…'}` });
  if (f.usedFrom || f.usedTo) chips.push({ key: 'usedRange', label: `Used ${f.usedFrom || '…'} → ${f.usedTo || '…'}` });

  if (chips.length === 0) { row.innerHTML = ''; row.classList.add('hidden'); return; }
  row.classList.remove('hidden');
  row.innerHTML = chips.map(c => `<span class="filter-chip" data-key="${c.key}">${esc(c.label)}<button data-key="${c.key}" aria-label="Remove filter: ${escAttr(c.label)}">✕</button></span>`).join('')
    + '<button class="filter-chip-clear-all" id="btn-clear-filters-chip">Clear all</button>';
  row.querySelectorAll('.filter-chip button[data-key]').forEach(btn => {
    btn.addEventListener('click', () => clearOneFilter(btn.dataset.key));
  });
  document.getElementById('btn-clear-filters-chip').addEventListener('click', clearAllFilters);
}
