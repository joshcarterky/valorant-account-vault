/* ═══════════════════════════════════════════════════════════════════════════
   Valorant Account Vault — Crosshair code parser + canvas renderer

   The parser exists ONLY to draw previews. The stored profile code is the
   source of truth and is what gets copied; nothing here re-encodes a code.
   parseCrosshairCode() never throws: unknown keys are kept and listed,
   missing keys fall back to the in-game defaults below.

   Key map sources: the code format as used by Valorant's Settings >
   Crosshair > Import/Copy Profile Code, cross-checked against public crosshair
   databases and code examples (thespike.gg, vcrdb.net, play-ascend.com,
   github.com/sciencejiho/valorant-crosshair), Oct 2026.
   Keys marked UNCONFIRMED could not be verified against a primary source;
   they only affect the preview, never the stored or copied code.
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

const XH_COLORS = [
  { name: 'White',        hex: '#FFFFFF' },
  { name: 'Green',        hex: '#00FF00' },
  { name: 'Yellow Green', hex: '#7FFF00' },
  { name: 'Green Yellow', hex: '#DFFF00' },
  { name: 'Yellow',       hex: '#FFFF00' },
  { name: 'Cyan',         hex: '#00FFFF' },
  { name: 'Pink',         hex: '#FF00FF' },
  { name: 'Red',          hex: '#FF0000' },
];
const XH_CUSTOM_COLOR_INDEX = 8;

// In-game defaults; settings at their default are omitted from codes.
const XH_LINE_DEFAULTS = {
  inner: { b: 1, t: 2, l: 6, v: 6, g: 0, o: 3,  a: 0.8,  m: 0, f: 1, s: 1, e: 1 },
  outer: { b: 1, t: 2, l: 2, v: 2, g: 0, o: 10, a: 0.35, m: 1, f: 1, s: 1, e: 1 },
};
const XH_PRIMARY_DEFAULTS = {
  c: 0,      // color index (8 = custom, hex in u)
  u: null,   // custom color RRGGBBAA
  h: 1,      // outlines on
  t: 1,      // outline thickness
  o: 0.5,    // outline opacity
  d: 0,      // center dot
  z: 2,      // center dot thickness
  a: 1,      // center dot opacity
  f: 1,      // fade crosshair with firing error
  s: 0,      // show spectated player's crosshair  (UNCONFIRMED default)
  m: 0,      // override all primary crosshairs with my primary
};
// Sniper scope center dot. (UNCONFIRMED: exact defaults and the b/t custom-color keys)
const XH_SNIPER_DEFAULTS = { c: 7, b: 0, t: null, d: 1, s: 1, o: 0.75 };

// Human-readable labels for the "settings" readout and unknown-key detection.
const XH_KEY_LABELS = {
  c: 'Color', u: 'Custom color', h: 'Outlines', t: 'Outline thickness', o: 'Outline opacity',
  d: 'Center dot', z: 'Dot thickness', a: 'Dot opacity', f: 'Fade with firing error',
  s: 'Show spectated crosshair', m: 'Override all primaries', p: 'Copy primary', b: 'Custom color on',
};
const XH_LINE_LABELS = {
  b: 'show', t: 'thickness', l: 'length', v: 'vertical length', g: 'separate vertical',
  o: 'offset', a: 'opacity', m: 'movement error', f: 'firing error', s: 'movement mult.', e: 'firing mult.',
};
const XH_SECTION_MARKERS = new Set(['P', 'A', 'S']);

function _xhNum(v, fallback) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function _xhColorFrom(cIdx, customHex) {
  if (cIdx === XH_CUSTOM_COLOR_INDEX && customHex && /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(customHex)) {
    const hex = customHex.slice(0, 6).toUpperCase();
    const alpha = customHex.length === 8 ? parseInt(customHex.slice(6, 8), 16) / 255 : 1;
    return { hex: `#${hex}`, alpha, name: `Custom #${hex}`, custom: true };
  }
  const preset = XH_COLORS[cIdx] || XH_COLORS[0];
  return { hex: preset.hex, alpha: 1, name: preset.name, custom: false };
}

function _xhResolveReticle(raw) {
  const r = { ...XH_PRIMARY_DEFAULTS };
  for (const k of Object.keys(XH_PRIMARY_DEFAULTS)) {
    if (k in raw) r[k] = k === 'u' ? raw[k] : _xhNum(raw[k], r[k]);
  }
  const lines = {};
  for (const [which, prefix] of [['inner', '0'], ['outer', '1']]) {
    const L = { ...XH_LINE_DEFAULTS[which] };
    for (const k of Object.keys(L)) {
      if ((prefix + k) in raw) L[k] = _xhNum(raw[prefix + k], L[k]);
    }
    if (!L.g) L.v = L.l;   // vertical length only used when "separate vertical" is on
    lines[which] = L;
  }
  return {
    color: _xhColorFrom(r.c, r.u),
    outlines: !!r.h, outlineThickness: r.t, outlineOpacity: r.o,
    dot: !!r.d, dotThickness: r.z, dotOpacity: r.a,
    fadeWithFiring: !!r.f, showSpectated: !!r.s, overrideAll: !!r.m,
    inner: lines.inner, outer: lines.outer,
  };
}

function _xhIsKnownKey(section, key) {
  if (section === 'general') return true;              // general keys are passed through as-is
  if (section === 'S') return key in XH_SNIPER_DEFAULTS;
  if (/^[01][a-z]$/.test(key)) return key[1] in XH_LINE_LABELS;
  return key in XH_PRIMARY_DEFAULTS || key === 'p' || key === 'b';
}

/**
 * Parse a Valorant crosshair profile code. Never throws.
 * Returns { ok, error, version, raw:{general,P,A,S}, hasAds, hasSniper,
 *           adsCopiesPrimary, unknown:[...], primary, ads, sniper }.
 */
function parseCrosshairCode(code) {
  const out = {
    ok: false, error: null, version: null,
    raw: { general: {}, P: {}, A: {}, S: {} },
    hasPrimary: false, hasAds: false, hasSniper: false, adsCopiesPrimary: true,
    unknown: [], primary: null, ads: null, sniper: null,
  };
  try {
    const text = String(code || '').trim();
    if (!text) { out.error = 'Empty code'; return out; }
    const tokens = text.split(';');
    if (tokens[tokens.length - 1] === '') tokens.pop();
    out.version = tokens.shift();
    if (!/^\d+$/.test(out.version || '')) { out.error = 'Not a crosshair profile code'; return out; }

    let section = 'general';
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (XH_SECTION_MARKERS.has(tok)) {
        section = tok;
        if (tok === 'P') out.hasPrimary = true;
        if (tok === 'A') out.hasAds = true;
        if (tok === 'S') out.hasSniper = true;
        continue;
      }
      const val = tokens[i + 1];
      i++;
      if (val === undefined) { out.unknown.push(`${tok} (no value)`); break; }
      out.raw[section][tok] = val;
      if (!_xhIsKnownKey(section, tok)) out.unknown.push(`${section === 'general' ? '' : section + '.'}${tok}`);
    }

    out.primary = _xhResolveReticle(out.raw.P);
    out.adsCopiesPrimary = !out.hasAds || _xhNum(out.raw.A.p, 0) === 1;
    out.ads = out.adsCopiesPrimary ? out.primary : _xhResolveReticle(out.raw.A);

    const S = { ...XH_SNIPER_DEFAULTS };
    for (const k of Object.keys(S)) if (k in out.raw.S) S[k] = k === 't' ? out.raw.S[k] : _xhNum(out.raw.S[k], S[k]);
    out.sniper = {
      color: S.b ? _xhColorFrom(XH_CUSTOM_COLOR_INDEX, S.t) : _xhColorFrom(S.c, null),
      dot: !!S.d, thickness: S.s, opacity: S.o,
    };
    out.ok = true;
  } catch (e) {
    out.error = String(e && e.message || e);
    out.ok = false;
  }
  return out;
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const XH_BACKGROUNDS = {
  gray:   { label: 'Gray',   fill: '#5F6066' },
  bright: { label: 'Bright', fill: ['#C9D6DE', '#E4D2AE', '#B9A27C'] },   // sky → sand wall
  dark:   { label: 'Dark',   fill: '#14141C' },
};

function _xhPaintBackground(ctx, w, h, bg) {
  const spec = XH_BACKGROUNDS[bg] || XH_BACKGROUNDS.gray;
  if (Array.isArray(spec.fill)) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    spec.fill.forEach((c, i) => g.addColorStop(i / (spec.fill.length - 1), c));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = spec.fill;
  }
  ctx.fillRect(0, 0, w, h);
}

/** Rectangles (in game pixels, relative to center) making up a reticle. */
function _xhReticleRects(R) {
  const rects = [];
  for (const L of [R.inner, R.outer]) {
    if (!L.b || L.a <= 0 || L.t <= 0) continue;
    const t = L.t, o = L.o, hl = L.l, vl = L.v;
    if (hl > 0) {
      rects.push({ x: o, y: -t / 2, w: hl, h: t, a: L.a });            // right
      rects.push({ x: -o - hl, y: -t / 2, w: hl, h: t, a: L.a });      // left
    }
    if (vl > 0) {
      rects.push({ x: -t / 2, y: o, w: t, h: vl, a: L.a });            // down
      rects.push({ x: -t / 2, y: -o - vl, w: t, h: vl, a: L.a });      // up
    }
  }
  if (R.dot && R.dotThickness > 0 && R.dotOpacity > 0) {
    const z = R.dotThickness;
    rects.push({ x: -z / 2, y: -z / 2, w: z, h: z, a: R.dotOpacity });
  }
  return rects;
}

/**
 * Draw a crosshair onto a canvas element.
 * opts: { section: 'primary'|'ads'|'sniper', bg: 'gray'|'bright'|'dark'|null,
 *         scale: game-px → css-px (default 1), width, height (css px) }
 * Lines are drawn at rest — movement/firing error spread is not simulated.
 */
function renderCrosshair(canvas, parsed, opts = {}) {
  const cssW = opts.width  || canvas.clientWidth  || canvas.width;
  const cssH = opts.height || canvas.clientHeight || canvas.height;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (opts.bg) _xhPaintBackground(ctx, canvas.width, canvas.height, opts.bg);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!parsed || !parsed.ok) return false;
  const px = (opts.scale || 1) * dpr;                 // device px per game px
  const cx = Math.round(canvas.width / 2), cy = Math.round(canvas.height / 2);
  const snap = v => Math.round(v * px);

  if (opts.section === 'sniper') {
    const S = parsed.sniper;
    if (!S.dot) return true;
    const r = Math.max(1, (1 + S.thickness * 1.5) * px);
    ctx.globalAlpha = Math.max(0, Math.min(1, S.opacity)) * S.color.alpha;
    ctx.fillStyle = S.color.hex;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    return true;
  }

  const R = opts.section === 'ads' ? parsed.ads : parsed.primary;
  const rects = _xhReticleRects(R).map(r => ({
    x: cx + snap(r.x), y: cy + snap(r.y),
    w: Math.max(1, snap(r.w)), h: Math.max(1, snap(r.h)), a: r.a,
  }));

  if (R.outlines && R.outlineThickness > 0 && R.outlineOpacity > 0) {
    const ot = Math.max(1, snap(R.outlineThickness));
    ctx.fillStyle = '#000000';
    for (const r of rects) {
      ctx.globalAlpha = Math.min(1, R.outlineOpacity) * Math.min(1, r.a);
      ctx.fillRect(r.x - ot, r.y - ot, r.w + ot * 2, r.h + ot * 2);
    }
  }
  ctx.fillStyle = R.color.hex;
  for (const r of rects) {
    ctx.globalAlpha = Math.min(1, r.a) * R.color.alpha;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  ctx.globalAlpha = 1;
  return true;
}

/** Small preview used in list rows / account rows. Auto-zooms tiny reticles. */
function renderCrosshairThumb(canvas, code, size = 34) {
  const parsed = parseCrosshairCode(code);
  let scale = 1.5;
  if (parsed.ok) {
    const R = parsed.primary;
    const reach = Math.max(
      R.dot ? R.dotThickness / 2 : 0,
      ...[R.inner, R.outer].filter(L => L.b).map(L => L.o + Math.max(L.l, L.v)),
    ) + (R.outlines ? R.outlineThickness : 0);
    if (reach > 0) scale = Math.max(0.6, Math.min(2.5, (size / 2 - 3) / reach));
  }
  renderCrosshair(canvas, parsed, { width: size, height: size, scale, bg: 'gray' });
  return parsed;
}

/** Plain-language summary rows for the editor's settings readout. */
function describeReticle(R) {
  const lineDesc = L => L.b
    ? `${L.l}${L.g ? `×${L.v}` : ''} long · ${L.t} thick · ${L.o} offset · ${Math.round(L.a * 100)}%` +
      (L.m || L.f ? ` · error: ${[L.m && 'move', L.f && 'fire'].filter(Boolean).join('+')}` : '')
    : 'Off';
  return [
    ['Color', R.color.name],
    ['Outlines', R.outlines ? `${R.outlineThickness} px · ${Math.round(R.outlineOpacity * 100)}%` : 'Off'],
    ['Center dot', R.dot ? `${R.dotThickness} px · ${Math.round(R.dotOpacity * 100)}%` : 'Off'],
    ['Inner lines', lineDesc(R.inner)],
    ['Outer lines', lineDesc(R.outer)],
  ];
}
