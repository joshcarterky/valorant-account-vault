/* ═══════════════════════════════════════════════════════════════════════════
   Best Settings tab — static reference of the best-performing Valorant video
   settings, tuned per resolution. Researched Oct 2026 (PCOptimizedSettings
   benchmarks, ProSettings.net, Pro Config).
   Info only: it never reads, writes or touches Valorant's own settings files.
   ═══════════════════════════════════════════════════════════════════════════ */

/* Each row: [setting, best value, FPS impact, why, rowId?]
   FPS impact = how much this setting costs when turned up:
   high | medium | low | none | latency (affects input lag, not FPS) | null      */
const PRO_SETTINGS = {
  updated: 'Oct 2026',

  groups: [
    {
      id: 'display', title: 'Display',
      rows: [
        ['Display Mode', 'Fullscreen', 'latency', 'Exclusive Fullscreen has the lowest input lag.', 'display'],
        ['Resolution', '1920×1080', 'high', 'Fewer pixels = less GPU work. Pick your resolution above.', 'resolution'],
        ['Aspect Ratio Method', 'Letterbox', 'none', 'No performance cost either way.', 'aspect'],
        ['Frame Rate Limit', 'Off', 'latency', 'Uncapped gives the lowest latency. Cap just above your refresh rate only if FPS swings a lot.', 'frame'],
      ],
    },
    {
      id: 'quality', title: 'Graphics Quality',
      rows: [
        ['Multithreaded Rendering', 'On', 'high', 'Valorant leans on the CPU — this is one of the biggest FPS gains.'],
        ['Material Quality', 'Low', 'low', 'Small FPS cost (a few %) when raised.'],
        ['Texture Quality', 'Low', 'low', 'Almost free unless you run out of VRAM. Medium is fine on 6 GB+ cards.'],
        ['Detail Quality', 'Low', 'low', 'Small FPS cost and adds clutter.'],
        ['UI Quality', 'Low', 'none', 'No meaningful FPS cost.'],
        ['Vignette', 'Off', 'low', 'Tiny cost, darkens screen edges.'],
        ['VSync', 'Off', 'latency', 'Adds a lot of input lag.'],
        ['Anti-Aliasing', 'None', 'medium', 'MSAA 2x costs about 4%, MSAA 4x about 8–15%. None is fastest.', 'aa'],
        ['Anisotropic Filtering', '4x', 'none', 'Effectively free — sharper floors at a distance.', 'af'],
        ['Improve Clarity', 'Off', 'high', 'With sharpening on, this can cost 20–30% FPS.'],
        ['Experimental Sharpening', 'Off', 'high', 'Part of the 20–30% clarity/sharpening cost.'],
        ['Bloom', 'Off', 'low', 'About 1% FPS.'],
        ['Distortion', 'Off', 'medium', 'Turning it off improves 1% lows (stutter) by about 9%.'],
        ['Cast Shadows', 'Off', 'medium', 'Costs FPS and adds clutter.'],
      ],
    },
    {
      id: 'latency', title: 'Latency',
      rows: [
        ['NVIDIA Reflex Low Latency', 'On + Boost', 'latency', 'Lowers system latency on NVIDIA cards. Use On if Boost makes your PC run hot.'],
      ],
    },
    {
      id: 'system', title: 'Windows & Monitor',
      rows: [
        ['Windows Refresh Rate', 'Monitor max', null, 'Check Display settings — it often sits at 60 Hz by mistake.'],
        ['Power Plan', 'High performance', null, 'Stops the CPU from downclocking mid-game.'],
        ['Game Mode', 'On', null, 'Windows prioritises the game over background apps.'],
        ['Hardware-accelerated GPU Scheduling', 'On', null, 'Can lower latency slightly on modern GPUs.'],
        ['Background Apps', 'Close them', null, 'Valorant is CPU-bound — browsers and overlays eat into your FPS.'],
      ],
    },
  ],

  // GPU load vs 1080p (pixel count). Shown as bars.
  pixels: [
    { label: '1280×960',  pct: 59 },
    { label: '1280×1024', pct: 63 },
    { label: '1440×1080', pct: 75 },
    { label: '1920×1080', pct: 100 },
    { label: '2560×1440', pct: 178 },
  ],

  pros: [
    { name: 'aspas',     res: '1920×1080', aa: 'None',    af: '1x',  sharpen: 'Off', bloom: 'On',  monitor: 'ZOWIE XL2586X', hz: 540 },
    { name: 'f0rsakeN',  res: '1920×1080', aa: 'None',    af: '8x',  sharpen: 'Off', bloom: 'Off', monitor: 'ZOWIE XL2566X+', hz: 400 },
    { name: 'Demon1',    res: '1920×1080', aa: 'MSAA 2x', af: '4x',  sharpen: 'On',  bloom: 'Off', monitor: 'ZOWIE XL2586X+', hz: 600 },
    { name: 'TenZ',      res: '1920×1440', aa: 'MSAA 2x', af: '2x',  sharpen: 'Off', bloom: 'On',  monitor: '—',              hz: null },
    { name: 'Chronicle', res: '1920×1080', aa: 'MSAA 4x', af: '16x', sharpen: 'On',  bloom: '—',   monitor: 'Sony INZONE M10S', hz: 480, note: 'Runs everything on High' },
    { name: 'benjyfishy', res: '1280×960', aa: 'MSAA 4x', af: '8x',  sharpen: 'Off', bloom: 'Off', monitor: 'ZOWIE XL2586X+', hz: 600 },
    { name: 'trent',     res: '1440×1080', aa: 'None',    af: '1x',  sharpen: 'Off', bloom: 'On',  monitor: 'ZOWIE XL2566X+', hz: 400 },
    { name: 'Cryocells', res: '1280×1024', aa: 'None',    af: '8x',  sharpen: 'Off', bloom: 'Off', monitor: 'ZOWIE XL2566X+', hz: 400 },
  ],

  sources: ['PCOptimizedSettings Valorant benchmarks', 'ProSettings.net player pages', 'Pro Config resolution stats'],
};

/* ── Per-resolution performance profiles ─────────────────────────────────────
   `overrides` replace the matching row (by row id): [value, impact, why].    */
const PRO_RES_PROFILES = [
  {
    id: '1920x1080', label: '1920×1080', tag: 'Native 16:9', load: 'Baseline GPU load', stretched: false,
    summary: 'At 1080p Valorant is usually limited by your CPU, not your GPU. Low graphics settings help a little; CPU-side tweaks (multithreaded rendering, closing background apps) help more.',
    plus: ['Sharp image', 'Full field of view', 'Nothing to set up outside the game'],
    minus: ['If your GPU is weak, a stretched res gives more FPS'],
    overrides: {
      resolution: ['1920×1080', 'high', 'Native resolution for most monitors.'],
    },
  },
  {
    id: '1280x960', label: '1280×960', tag: 'Stretched 4:3', load: '41% less GPU load', stretched: true,
    summary: 'The lightest common option. Big FPS gain on weak or laptop GPUs; on a strong GPU the gain is small because the CPU is the limit.',
    plus: ['Highest FPS on weak GPUs', 'Enemy models look wider'],
    minus: ['Blurriest image', 'Less side vision', 'Needs GPU driver setup'],
    overrides: {
      display: ['Fullscreen', 'latency', 'Required — stretching only works in exclusive Fullscreen.'],
      resolution: ['1280×960', 'high', '41% fewer pixels than 1080p.'],
      aspect: ['Fill', 'none', 'Required, or you get black bars instead of a stretched image.'],
      aa: ['None', 'medium', 'Fastest. MSAA 2x is cheap at this res if the jagged edges bother you.'],
    },
  },
  {
    id: '1440x1080', label: '1440×1080', tag: 'Stretched 4:3', load: '25% less GPU load', stretched: true,
    summary: 'A middle ground: some FPS gain over 1080p while staying noticeably sharper than 1280×960.',
    plus: ['More FPS than 1080p on GPU-limited PCs', 'Sharper than 1280×960'],
    minus: ['Less side vision', 'Needs GPU driver setup'],
    overrides: {
      display: ['Fullscreen', 'latency', 'Required — stretching only works in exclusive Fullscreen.'],
      resolution: ['1440×1080', 'high', '25% fewer pixels than 1080p.'],
      aspect: ['Fill', 'none', 'Required, or you get black bars instead of a stretched image.'],
    },
  },
  {
    id: '1280x1024', label: '1280×1024', tag: 'Stretched 5:4', load: '37% less GPU load', stretched: true,
    summary: 'Similar FPS to 1280×960, but stretched even more when filled onto a 16:9 screen.',
    plus: ['High FPS on weak GPUs', 'Widest-looking enemy models'],
    minus: ['Least side vision', 'Blurry image', 'Needs GPU driver setup'],
    overrides: {
      display: ['Fullscreen', 'latency', 'Required — stretching only works in exclusive Fullscreen.'],
      resolution: ['1280×1024', 'high', '37% fewer pixels than 1080p.'],
      aspect: ['Fill', 'none', 'Required, or you get black bars instead of a stretched image.'],
    },
  },
  {
    id: '2560x1440', label: '2560×1440', tag: 'Native 1440p', load: '78% more GPU load', stretched: false,
    summary: 'For 1440p monitors. Your GPU does much more work here, so the GPU-heavy settings (anti-aliasing, shadows, clarity) matter more than at 1080p.',
    plus: ['Sharpest image', 'Full field of view', 'Jagged edges are less visible, so AA can stay off'],
    minus: ['Needs a stronger GPU to stay above your refresh rate'],
    overrides: {
      resolution: ['2560×1440', 'high', '78% more pixels than 1080p.'],
      frame: ['Off', 'latency', 'If you can\'t stay above your refresh rate, drop to 1080p or turn settings down first.'],
      aa: ['None', 'high', 'MSAA cost grows with resolution, and edges already look smoother at 1440p.'],
      af: ['4x', 'none', 'Still effectively free.'],
    },
  },
];

const PRO_STRETCH_SETUP = [
  ['NVIDIA', 'NVIDIA Control Panel › Change resolution › Customize — create the custom resolution if it is missing.'],
  ['NVIDIA', 'Adjust desktop size and position › Scaling: Full-screen, Perform scaling on: GPU, tick "Override the scaling mode".'],
  ['AMD', 'AMD Software › Display › turn GPU Scaling on and set Scaling Mode to Full Panel.'],
  ['Valorant', 'Video › General: pick the resolution, Aspect Ratio Method: Fill, Display Mode: Fullscreen.'],
];

const PRO_IMPACT_LABEL = {
  high: 'High', medium: 'Medium', low: 'Low', none: 'None', latency: 'Input lag',
};

const PRO_RES_KEY = 'vault-pro-res';
let proResId = (() => {
  try { const v = localStorage.getItem(PRO_RES_KEY); if (PRO_RES_PROFILES.some(r => r.id === v)) return v; } catch (_) {}
  return '1920x1080';
})();
function _proProfile() { return PRO_RES_PROFILES.find(r => r.id === proResId) || PRO_RES_PROFILES[0]; }

/** Rows for the picked resolution: base row, or the profile's override. */
function _proRows(group) {
  const ov = _proProfile().overrides || {};
  return group.rows.map(([setting, value, impact, why, id]) => {
    const o = id && ov[id];
    return o ? { setting, value: o[0], impact: o[1], why: o[2], changed: true }
             : { setting, value, impact, why, changed: false };
  });
}

function _proEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _proLi(items, cls) {
  return items.map(t => `<li class="${cls}">${_proEsc(t)}</li>`).join('');
}

function _proImpact(impact) {
  if (!impact) return '<span class="pro-impact-none">—</span>';
  return `<span class="pro-consensus pro-impact--${impact}">${PRO_IMPACT_LABEL[impact]}</span>`;
}

function renderProSettingsView() {
  const root = document.getElementById('pro-view-body');
  if (!root) return;
  const prof = _proProfile();

  const pickerHtml = `
    <div class="pro-res-picker" role="radiogroup" aria-label="Resolution">
      ${PRO_RES_PROFILES.map(r => `
        <button type="button" class="pro-res-opt ${r.id === prof.id ? 'active' : ''}" role="radio"
                aria-checked="${r.id === prof.id}" data-res="${r.id}">
          <span class="pro-res-opt__label">${_proEsc(r.label)}</span>
          <span class="pro-res-opt__meta">${_proEsc(r.tag)} · ${_proEsc(r.load)}</span>
        </button>`).join('')}
    </div>`;

  const setupHtml = prof.stretched ? `
    <div class="pro-setup">
      <h4>Stretched setup <span>do this once, outside the game</span></h4>
      <ol>${PRO_STRETCH_SETUP.map(([who, step]) => `<li><b>${_proEsc(who)}</b>${_proEsc(step)}</li>`).join('')}</ol>
    </div>` : '';

  const profileHtml = `
    <section class="pro-profile">
      <div class="pro-profile__head">
        <h3 class="pro-profile__title">${_proEsc(prof.label)}</h3>
        <span class="pro-consensus ${prof.stretched ? 'pro-consensus--split' : 'pro-consensus--majority'}">${_proEsc(prof.tag)}</span>
      </div>
      <p class="pro-profile__summary">${_proEsc(prof.summary)}</p>
      <div class="pro-profile__cols">
        <ul class="pro-pm">${_proLi(prof.plus, 'pro-pm--plus')}</ul>
        <ul class="pro-pm">${_proLi(prof.minus, 'pro-pm--minus')}</ul>
      </div>
      ${setupHtml}
    </section>`;

  const groupsHtml = PRO_SETTINGS.groups.map(g => `
    <section class="pro-group" data-group="${g.id}">
      <h3 class="pro-section-title">${_proEsc(g.title)}</h3>
      <table class="account-list pro-table">
        <thead><tr>
          <th>Setting</th><th>Best</th><th>FPS Impact</th><th>Why</th>
        </tr></thead>
        <tbody>
          ${_proRows(g).map(r => `<tr class="${r.changed ? 'pro-row--res' : ''}">
              <td class="pro-setting">${_proEsc(r.setting)}</td>
              <td><span class="pro-value">${_proEsc(r.value)}</span></td>
              <td>${_proImpact(r.impact)}</td>
              <td class="pro-why">${_proEsc(r.why)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </section>`).join('');

  const maxPx = Math.max(...PRO_SETTINGS.pixels.map(p => p.pct));
  const pixelsHtml = PRO_SETTINGS.pixels.map(p => `
    <div class="pro-bar ${p.label === prof.label ? 'pro-bar--lead' : ''}">
      <span class="pro-bar__label">${_proEsc(p.label)}</span>
      <span class="pro-bar__track"><span class="pro-bar__fill" style="width:${(p.pct / maxPx) * 100}%"></span></span>
      <span class="pro-bar__pct">${p.pct}%</span>
    </div>`).join('');

  // Pros on the picked resolution first, highlighted.
  const pros = [...PRO_SETTINGS.pros].sort((a, b) => (b.res === prof.label) - (a.res === prof.label));
  const prosHtml = pros.map(p => `
    <tr class="${p.res === prof.label ? 'pro-row--match' : ''}">
      <td class="pro-setting">${_proEsc(p.name)}${p.note ? `<span class="pro-note">${_proEsc(p.note)}</span>` : ''}</td>
      <td class="list-mono">${_proEsc(p.res)}</td>
      <td>${_proEsc(p.aa)}</td>
      <td class="list-mono">${_proEsc(p.af)}</td>
      <td>${_proEsc(p.sharpen)}</td>
      <td>${_proEsc(p.bloom)}</td>
      <td>${_proEsc(p.monitor)}</td>
      <td class="list-mono">${p.hz ? p.hz + ' Hz' : '—'}</td>
    </tr>`).join('');

  root.innerHTML = `
    ${pickerHtml}
    <div class="pro-layout">
      <div class="pro-main">${profileHtml}${groupsHtml}</div>
      <aside class="pro-side">
        <div class="pro-panel">
          <h3 class="pro-section-title">GPU Load <span>pixels vs 1080p</span></h3>
          ${pixelsHtml}
        </div>
        <div class="pro-panel pro-panel--sources">
          <h3 class="pro-section-title">FPS Impact</h3>
          <ul>
            <li><b>High / Medium / Low</b> — how much FPS the setting costs when turned up.</li>
            <li><b>Input lag</b> — doesn't change FPS much, but changes how responsive the game feels.</li>
          </ul>
        </div>
        <div class="pro-panel pro-panel--sources">
          <h3 class="pro-section-title">Sources</h3>
          <ul>${PRO_SETTINGS.sources.map(s => `<li>${_proEsc(s)}</li>`).join('')}</ul>
          <p>Researched ${_proEsc(PRO_SETTINGS.updated)}. Exact FPS gains depend on your PC.</p>
        </div>
      </aside>
      <section class="pro-group pro-group--wide">
        <h3 class="pro-section-title">For Reference: Pro Configs</h3>
        <table class="account-list pro-table pro-table--pros">
          <thead><tr><th>Player</th><th>Resolution</th><th>Anti-Aliasing</th><th>Aniso</th><th>Sharpen</th><th>Bloom</th><th>Monitor</th><th>Refresh</th></tr></thead>
          <tbody>${prosHtml}</tbody>
        </table>
      </section>
    </div>`;
}

document.getElementById('pro-view-body')?.addEventListener('click', e => {
  const opt = e.target.closest('.pro-res-opt');
  if (!opt || opt.dataset.res === proResId) return;
  proResId = opt.dataset.res;
  try { localStorage.setItem(PRO_RES_KEY, proResId); } catch (_) {}
  const body = document.getElementById('pro-view-body');
  const top = body.scrollTop;
  renderProSettingsView();
  body.scrollTop = top;
});

function _proListText() {
  const prof = _proProfile();
  const lines = [`VALORANT BEST SETTINGS — ${prof.label} ${prof.tag} (${PRO_SETTINGS.updated})`];
  PRO_SETTINGS.groups.forEach(g => {
    lines.push('', g.title.toUpperCase());
    _proRows(g).forEach(r => lines.push(`- ${r.setting}: ${r.value}`));
  });
  if (prof.stretched) {
    lines.push('', 'STRETCHED SETUP (outside the game)');
    PRO_STRETCH_SETUP.forEach(([who, step]) => lines.push(`- ${who}: ${step}`));
  }
  return lines.join('\n');
}

document.getElementById('btn-pro-copy')?.addEventListener('click', async e => {
  const btn = e.currentTarget;
  try {
    await navigator.clipboard.writeText(_proListText());
    if (typeof flashCopied === 'function') flashCopied(btn);
    if (typeof setStatus === 'function') setStatus('Settings list copied', 'active');
  } catch (_) {
    if (typeof setStatus === 'function') setStatus('Could not copy to clipboard', 'error');
  }
});
