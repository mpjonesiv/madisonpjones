// Atlas-side adapter for opening a standalone OpenAR experience from a POI.
// The Atlas does NOT render AR. It only decides whether a link may be offered, and builds that link.
// Registry: data/openar-links.json (one record per experience, keyed by poiId + experienceId). Docs: EXPERIENCE_REGISTRY.md.
// Config:   data/openar-config.json (launchBase, allowedHttpsHosts). Both are optional; with neither, nothing is offered.
// Rules: plain link, user gesture, validated URL only, only these query values: poi, experience, season, return.
// No postMessage, no geolocation, no analytics.
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
// A launch control is enabled only when the record is at least in "preview" AND a URL resolves.
export const LAUNCHABLE = ['preview', 'published'];
export const STATUS_LABEL = { planned: 'Planned', 'in-development': 'In development', preview: 'Preview (not final)', published: 'Published' };

export function isRelativeSafe(u) {
  return typeof u === 'string' && u.length > 0 && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith('//') && !u.startsWith('/') && !u.includes('\\');
}

// Returns a validated URL string or null. `base` is the page URL used to resolve relative paths.
export function safeLaunchUrl(launchUrl, base, hosts = []) {
  if (typeof launchUrl !== 'string' || !launchUrl) return null;
  let u;
  try { u = new URL(launchUrl, base); } catch (e) { return null; }
  const here = new URL(base);
  if (u.origin === here.origin && isRelativeSafe(launchUrl)) return u.href; // same-site relative path (works on https hosting)
  if (u.protocol === 'https:') return hosts.includes(u.hostname) ? u.href : null;
  if (u.protocol === 'http:' && u.origin === here.origin && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return u.href; // local development only
  return null;
}

export function safeReturnPath(returnUrl, base) {
  if (typeof returnUrl !== 'string' || !isRelativeSafe(returnUrl)) return null;
  const u = new URL(returnUrl, base), here = new URL(base);
  return u.origin === here.origin ? u.href : null; // absolute same-site URL, so the launched page needs no guessing
}

export function findLinks(links, poiId) {
  return Array.isArray(links) ? links.filter(l => l && l.schemaVersion === 1 && l.poiId === poiId) : [];
}
export function findLink(links, poiId) { return findLinks(links, poiId)[0] || null; }

// Where would this experience open? Priority: record.launchUrl (explicit), else config.launchBase + record.launchPath.
// Returns an absolute URL string or null (not configured yet, or rejected by the safety checks).
export function entryUrl(link, ctx) {
  const cfg = ctx.config || {}, hosts = Array.isArray(cfg.allowedHttpsHosts) ? cfg.allowedHttpsHosts : [];
  if (link.launchUrl) return safeLaunchUrl(link.launchUrl, ctx.base, hosts);
  if (link.launchPath && typeof cfg.launchBase === 'string' && cfg.launchBase) {
    if (!isRelativeSafe(link.launchPath) || link.launchPath.split('/').includes('..')) return null;
    const joined = cfg.launchBase.replace(/\/?$/, '/') + link.launchPath;
    return safeLaunchUrl(joined, ctx.base, hosts);
  }
  return null;
}

// Pure function: what should the panel show for this record?
// { available: bool, reason: text, href: string|null, statusLabel, ... }
export function resolveLaunch(link, ctx) {
  if (!link) return null;
  const status = link.publication || link.contentStatus || 'planned';
  const label = STATUS_LABEL[status] || status;
  const url = entryUrl(link, ctx);
  const base = { title: link.title, experienceId: link.experienceId || null, contentStatus: status, statusLabel: label, modes: link.trackingModes || [], rights: link.rightsStatus || null };
  if (!url) return { ...base, available: false, href: null, reason: 'The AR entry point is not set up yet.' };
  if (!LAUNCHABLE.includes(status)) return { ...base, available: false, href: null, reason: 'This experience is ' + label.toLowerCase() + ' and is not open yet.' };
  const u = new URL(url);
  u.searchParams.set('poi', link.poiId);
  if (link.experienceId) u.searchParams.set('experience', link.experienceId);
  if (link.seasonKeys && SEASONS.includes(ctx.season) && link.seasonKeys.includes(ctx.season)) u.searchParams.set('season', ctx.season);
  if (link.launchParams && link.launchParams.mode === 'preview') u.searchParams.set('mode', 'preview'); // on-screen view only, never starts the camera. No other parameter is accepted.
  const ret = safeReturnPath(link.returnUrl, ctx.base);
  if (ret) u.searchParams.set('return', ret);
  return { ...base, preview: !!(link.launchParams && link.launchParams.mode === 'preview'), available: true, href: u.href, reason: '' };
}

const cache = new Map();
export async function loadRegistry(root = '.', fetchFn = fetch) {
  // `root` is the data folder URL relative to the page. Never throws: a missing or broken file means "no AR records".
  if (cache.has(root)) return cache.get(root);
  const p = (async () => {
    const get = async n => { try { const r = await fetchFn(root + '/' + n); return r.ok ? await r.json() : null; } catch (e) { return null; } };
    const links = await get('openar-links.json'), config = await get('openar-config.json');
    return { links: Array.isArray(links) ? links : [], config: config && typeof config === 'object' ? config : {} };
  })();
  cache.set(root, p); return p;
}

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

// Builds the experience panel section(s) for one POI. Pure DOM, no innerHTML with data.
// `docBase` is the URL that relative links in the registry are written against (the atlas root folder URL).
export function buildPanel(records, ctx, docBase) {
  const frag = document.createDocumentFragment();
  const rel = u => (isRelativeSafe(u) ? new URL(u, docBase).href : /^https:\/\//.test(u || '') ? u : null);
  for (const link of records) {
    const out = resolveLaunch(link, { ...ctx, base: docBase });
    const box = el('section', 'arexp'); box.setAttribute('aria-label', (link.title || 'Experience') + ' details'); box.dataset.experience = link.experienceId || '';
    if (link.subtitle) box.append(el('p', 'arexp-sub', link.subtitle));
    if (link.summary) box.append(el('p', 'arexp-sum', link.summary));
    // preview image slot
    const fig = el('figure', 'arexp-preview'); const pv = link.preview || {}; const src = pv.src && rel(pv.src);
    if (src && pv.alt) { const img = el('img'); img.src = src; img.alt = pv.alt; img.loading = 'lazy'; fig.append(img); }
    else { fig.classList.add('empty'); fig.append(el('div', 'arexp-slot', 'Preview image pending')); }
    if (pv.caption) fig.append(el('figcaption', '', pv.caption));
    box.append(fig);
    // seasonal ecology
    if (Array.isArray(link.seasonalOverview) && link.seasonalOverview.length) {
      const d = el('details', 'arexp-seasons'); d.open = true; d.append(el('summary', '', 'Seasonal ecology'));
      const dl = el('dl'); for (const s of link.seasonalOverview) { dl.append(el('dt', '', s.season)); dl.append(el('dd', '', s.text)); }
      d.append(dl); if (link.seasonalNote) d.append(el('p', 'arexp-note', link.seasonalNote)); box.append(d);
    }
    // launch control
    const act = el('div', 'arexp-actions'); const st = el('p', 'arexp-status', 'AR experience: ' + out.statusLabel); st.id = 'arst-' + (link.experienceId || 'x'); act.append(st);
    if (out.available) {
      const a = el('a', 'arexp-launch', typeof link.launchLabel === 'string' && link.launchLabel ? link.launchLabel : 'Launch AR experience'); a.href = out.href; act.append(a);
      const sp = link.spatialPlacement; // optional markerless placement page next to the OpenAR entry point
      if (sp && typeof sp.path === 'string' && isRelativeSafe(sp.path) && !/^[\/.]/.test(sp.path)) {
        const w = el('a', 'arexp-launch arexp-place', sp.buttonLabel || 'Place in your environment'); w.href = new URL(sp.path, out.href).href; act.append(w);
        act.append(el('p', 'arexp-note', 'Opens a 3D view. On a supported phone it can put the model on the ground around you, at life size. Otherwise it stays on screen.'));
      }
      if (typeof link.launchNote === 'string' && link.launchNote) act.append(el('p', 'arexp-note', link.launchNote)); // per-record note replaces the OpenAR note
      else act.append(el('p', 'arexp-note', out.preview ? 'Opens the on-screen view in a separate OpenAR page. It does not start your camera. The page has a link back to the atlas.' : 'Opens a separate OpenAR page. That page asks before using your camera, and you can view it on screen without one.'));
    } else {
      const b = el('button', 'arexp-launch', 'Launch AR experience'); b.type = 'button'; b.disabled = true; b.setAttribute('aria-describedby', st.id); act.append(b);
      act.append(el('p', 'arexp-note', out.reason + ' Use the non-AR version below.'));
    }
    box.append(act);
    // non-AR alternatives
    const alts = Array.isArray(link.alternatives) ? link.alternatives : link.alternative ? [link.alternative] : [];
    if (alts.length) {
      const h = el('div', 'arexp-alt'); h.append(el('h3', '', 'Without AR'));
      const ul = el('ul'); for (const a of alts) { const href = rel(a.url); if (!href) continue; const li = el('li'); const x = el('a', '', a.title || a.description || 'Non-AR version'); x.href = href; li.append(x); if (a.title && a.description) li.append(el('span', '', ' ' + a.description)); ul.append(li); }
      h.append(ul); box.append(h);
    }
    // accessibility + provenance + licence
    if (link.accessibility && link.accessibility.summary) { const d = el('details', 'arexp-acc'); d.append(el('summary', '', 'Accessibility')); d.append(el('p', '', link.accessibility.summary)); box.append(d); }
    const pr = link.provenance;
    if (pr) {
      const d = el('details', 'arexp-prov'); d.append(el('summary', '', 'Provenance and limits'));
      for (const [k, v] of [['Location', pr.location], ['History', pr.history], ['Models', pr.models], ['Review', pr.review]]) if (v) { const p = el('p'); p.append(el('strong', '', k + ': ')); p.append(document.createTextNode(v)); d.append(p); }
      for (const s of (link.sources || [])) { if (!/^https:\/\//.test(s.url || '')) continue; const p = el('p'); const a = el('a', '', s.title); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; p.append(a); d.append(p); }
      for (const s of (link.related || [])) { const href = rel(s.url); if (!href) continue; const p = el('p'); const a = el('a', '', 'Related: ' + s.title); a.href = href; p.append(a); d.append(p); }
      box.append(d);
    }
    if (link.license) { const p = el('p', 'arexp-note', 'Licence: ' + link.license.status + (link.license.notes ? '. ' + link.license.notes : '')); box.append(p); }
    frag.append(box);
  }
  return frag;
}

// When the visitor changes the season while a panel is open, rebuild the AR section so its link and text
// always match the season that is selected now. One listener for the whole page.
let seasonWatch = false;
function watchSeason(docBase, dataRoot) {
  if (seasonWatch || typeof document === 'undefined') return; seasonWatch = true;
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#seasons button[data-season]'); if (!b) return;
    const season = b.dataset.season;
    // wait one tick so the page's own handler has run first
    setTimeout(() => { for (const c of document.querySelectorAll('[data-poi]')) if (!c.hidden && c.querySelector('.arexp-wrap')) decoratePanel(c, c.dataset.poi, season, docBase, dataRoot); }, 0);
  });
}

// Called by the atlas pages after they build their own detail panel. Never throws; a failure leaves the panel as it was.
export async function decoratePanel(container, poiId, season, docBase = new URL('.', location.href).href, dataRoot = './data') {
  try {
    watchSeason(docBase, dataRoot);
    container.dataset.poi = poiId; container.querySelector('.arexp-wrap')?.remove();
    const { links, config } = await loadRegistry(dataRoot);
    const records = findLinks(links, poiId);
    if (!records.length || container.dataset.poi !== poiId) return 0;
    container.querySelector('.arexp-wrap')?.remove();
    const wrap = el('div', 'arexp-wrap'); wrap.append(buildPanel(records, { season, config }, docBase));
    container.append(wrap);
    return records.length;
  } catch (e) { return 0; }
}

// Used by experiences/view.html (the standalone demo page). Same safety rules.
export async function offerOpenAR(node, panel, season, base = new URL('../', location.href).href, dataRoot = '../data') {
  try {
    const { links, config } = await loadRegistry(dataRoot);
    const out = resolveLaunch(findLink(links, node.id), { base, season, config });
    if (!out || !out.available) return null;
    const box = el('section', 'openar-offer'); box.append(el('h2', '', 'Try it with a camera (optional)'));
    box.append(el('p', '', 'This opens a separate OpenAR page (' + out.statusLabel.toLowerCase() + '). That page asks before using your camera. You can also view it on screen without a camera. This demonstration and the atlas keep working without it.'));
    const a = el('a', 'openar-launch', 'Open ' + out.title); a.href = out.href; box.append(a);
    panel.append(box); return out;
  } catch (e) { return null; }
}
