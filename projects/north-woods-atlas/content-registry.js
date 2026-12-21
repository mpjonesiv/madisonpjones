// Story content registry (data/content.json): loading, lookups and DOM builders shared by stories.html,
// the sidebar chapter list and the related-stories line in the map panels.
// Rules: no innerHTML with data; a media player is built only when the item has a real file that answers;
// unknown or broken data never throws; items without a verified place are never given a map location.
export const STATUS = {
  available: { label: 'Available now', cls: 'on' },
  forthcoming: { label: 'Forthcoming', cls: 'soon' },
  planned: { label: 'Planned', cls: 'later' },
  unavailable: { label: 'Not available right now', cls: 'off' }
};
export const TYPE_LABEL = { tour: 'Walking tour', ar: 'AR experience', 'interactive-3d': 'Interactive 3D', 'external-story': 'Story', audio: 'Audio', interview: 'Interview', 'video-interview': 'Video interview', 'drone-video': 'Drone footage', video: 'Video', photo: 'Photograph', event: 'Community event', resource: 'Resource' };
export const MEDIA_TYPES = ['audio', 'interview', 'video-interview', 'drone-video', 'video', 'photo'];

const isRel = u => typeof u === 'string' && u.length > 0 && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith('//') && !u.startsWith('/') && !u.includes('\\');
const isHttps = u => typeof u === 'string' && /^https:\/\//i.test(u);
export const safeHref = (u, base) => (isRel(u) ? new URL(u, base).href : isHttps(u) ? u : null);

let cache = null;
export function loadContent(url = new URL('data/content.json', rootUrl()).href, fetchFn = fetch) {
  if (cache && cache.url === url) return cache.p;
  const p = (async () => {
    try { const r = await fetchFn(url); if (!r.ok) throw 0; const j = await r.json(); if (!j || !Array.isArray(j.areas) || !Array.isArray(j.items)) throw 0; return j; }
    catch (e) { return { areas: [], items: [], failed: true }; }
  })();
  cache = { url, p }; return p;
}
// The atlas root = the folder of the page that loaded this module's data. Pages pass nothing; the module sits at the root.
export function rootUrl() { return new URL('.', import.meta.url).href; }

export const sortItems = items => items.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
export const itemsForArea = (c, id) => sortItems(c.items.filter(i => i.area === id));
export const itemsForPoi = (c, poiId) => c.items.filter(i => i.location && i.location.poiId === poiId);
export const areaById = (c, id) => c.areas.find(a => a.id === id) || null;
export function areaCounts(c, id) {
  const n = { available: 0, forthcoming: 0, planned: 0, unavailable: 0 };
  for (const i of c.items) if (i.area === id && n[i.status] !== undefined) n[i.status]++;
  return n;
}
export function countsText(n) {
  const parts = []; for (const k of ['available', 'forthcoming', 'planned', 'unavailable']) if (n[k]) parts.push(n[k] + ' ' + STATUS[k].label.toLowerCase());
  return parts.join(', ');
}

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
export function statusTag(status) { const s = STATUS[status] || { label: status, cls: 'later' }; const t = el('span', 'st ' + s.cls, s.label); return t; }

async function reachable(url, fetchFn) { try { const r = await fetchFn(url, { method: 'HEAD' }); return r.ok; } catch (e) { return false; } }

// Builds the player (or nothing) for an item with a media block. Returns a Node or null.
export async function buildMedia(item, base, fetchFn = fetch) {
  const m = item.media; if (!m || !m.src) return null;
  const src = isRel(m.src) ? new URL(m.src, base).href : null; if (!src) return null;
  if (!(await reachable(src, fetchFn))) { const p = el('p', 'media-missing', 'The media file for this item could not be loaded right now.'); p.setAttribute('role', 'status'); return p; }
  const wrap = el('div', 'media');
  const captions = m.captionsSrc && isRel(m.captionsSrc) ? new URL(m.captionsSrc, base).href : null;
  if (item.type === 'photo') {
    if (!m.alt) return null; // an image without alt text is not shown
    const fig = el('figure'); const img = el('img'); img.src = src; img.alt = m.alt; img.loading = 'lazy'; if (m.width) img.width = m.width; if (m.height) img.height = m.height;
    img.onerror = () => { fig.replaceChildren(el('p', 'media-missing', 'The image could not be loaded.')); };
    fig.append(img); if (m.caption) fig.append(el('figcaption', '', m.caption)); wrap.append(fig);
  } else if (item.type === 'audio' || m.kind === 'audio') {
    const a = el('audio'); a.controls = true; a.preload = 'none'; a.src = src; a.setAttribute('aria-label', item.title);
    a.onerror = () => a.replaceWith(el('p', 'media-missing', 'The recording could not be played.'));
    wrap.append(a);
  } else {
    const v = el('video'); v.controls = true; v.preload = 'none'; v.playsInline = true; v.setAttribute('aria-label', item.title);
    if (m.poster && isRel(m.poster)) v.poster = new URL(m.poster, base).href;
    const list = Array.isArray(m.variants) && m.variants.length ? m.variants : [{ src: m.src, type: m.mime }];
    for (const s of list) { if (!isRel(s.src)) continue; const so = el('source'); so.src = new URL(s.src, base).href; if (s.type) so.type = s.type; v.append(so); }
    if (captions) { const t = el('track'); t.kind = 'captions'; t.src = captions; t.srclang = m.captionsLang || 'en'; t.label = 'Captions'; t.default = true; v.append(t); }
    v.onerror = () => v.replaceWith(el('p', 'media-missing', 'The video could not be played.'));
    wrap.append(v);
  }
  const tr = m.transcriptSrc && isRel(m.transcriptSrc) ? new URL(m.transcriptSrc, base).href : null;
  if (tr) { const p = el('p', 'media-tr'); const a = el('a', '', 'Read the transcript'); a.href = tr; p.append(a); wrap.append(p); }
  if (captions && item.type !== 'photo') wrap.append(el('p', 'media-note', 'Captions are available in the player.'));
  return wrap;
}

// One item as an editorial entry (not a card). `opts.poiTitle(id)` gives a POI title for the map link.
export async function buildItem(item, base, opts = {}) {
  const art = el('article', 'entry ' + (item.status || '')); art.id = item.id;
  const head = el('header');
  head.append(el('span', 'kind', TYPE_LABEL[item.type] || item.type));
  head.append(statusTag(item.status));
  art.append(head);
  art.append(el('h3', '', item.title));
  if (item.date && item.date.display) art.append(el('p', 'when', item.date.display));
  if (item.date && item.date.note) art.append(el('p', 'note', item.date.note));
  if (item.recordedOn && item.recordedOn.display) art.append(el('p', 'when', 'Recorded ' + item.recordedOn.display));
  if (item.summary) art.append(el('p', 'sum', item.summary));
  for (const p of (item.participants || [])) art.append(el('p', 'who', p.name + (p.role ? ': ' + p.role : '')));
  if (item.review && item.review.flag) { const f = el('p', 'flag'); f.append(el('strong', '', 'Needs PI review: ')); f.append(document.createTextNode(item.review.note || 'Details are not confirmed.')); art.append(f); }
  const media = await buildMedia(item, base, opts.fetchFn || fetch); if (media) art.append(media);
  if (media && item.media && item.media.format) art.append(el('p', 'media-note', item.media.format + (item.media.durationSeconds ? ', about ' + Math.round(item.media.durationSeconds) + ' seconds' : '')));
  if (media && item.description) { const d = el('p', 'desc'); d.append(el('strong', '', 'Text description: ')); d.append(document.createTextNode(item.description)); art.append(d); }
  // links: never shown for forthcoming items that have none; external opens in a new tab
  const links = (item.links || []).map(l => ({ l, href: safeHref(l.url, base) })).filter(x => x.href);
  if (links.length) {
    const ul = el('ul', 'links');
    for (const { l, href } of links) { const li = el('li'); const a = el('a', '', l.label); a.href = href; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; a.append(el('span', 'ext', ' (opens another site)')); } li.append(a); ul.append(li); }
    art.append(ul);
  } else if (item.status === 'forthcoming' || item.status === 'planned') {
    art.append(el('p', 'note', item.status === 'forthcoming' ? 'Nothing to open yet.' : 'Not scheduled yet.'));
  }
  // map link, only for a verified POI
  const loc = item.location;
  if (loc && loc.poiId) {
    const p = el('p', 'where'); p.append(document.createTextNode('On the map: '));
    const a = el('a', '', (opts.poiTitle && opts.poiTitle(loc.poiId)) || loc.poiId); a.href = new URL('index.html?poi=' + encodeURIComponent(loc.poiId), base).href; p.append(a);
    p.append(document.createTextNode(' (' + (loc.confidence || 'approximate') + ')'));
    art.append(p);
    if (loc.note) art.append(el('p', 'note', loc.note));
  } else if (loc) { art.append(el('p', 'where none', 'No map location. This item is not tied to a place.')); }
  // credits, rights, provenance
  const det = el('details', 'about'); det.append(el('summary', '', 'Credits, rights and sources'));
  for (const c of (item.credits || [])) { const p = el('p'); p.append(el('strong', '', c.role + ': ')); p.append(document.createTextNode(c.name)); det.append(p); }
  if (item.rights && (item.rights.notes || item.rights.status)) det.append(el('p', 'note', 'Rights: ' + (item.rights.status || '') + (item.rights.notes ? '. ' + item.rights.notes : '')));
  if (item.accessibility && item.accessibility.note) det.append(el('p', 'note', 'Access: ' + item.accessibility.note));
  if (item.provenance && item.provenance.source) { const p = el('p', 'note', 'Source checked ' + (item.provenance.verifiedOn || '') + ': '); const h = isHttps(item.provenance.source) ? item.provenance.source : null; if (h) { const a = el('a', '', item.provenance.source); a.href = h; if (/^https:/.test(h)) { a.target = '_blank'; a.rel = 'noopener'; } p.append(a); } else p.append(document.createTextNode(item.provenance.source)); det.append(p); }
  art.append(det);
  return art;
}

// Only one recording plays at a time, on every page that loads this module. Nothing ever autoplays:
// players are created with preload "none" and without the autoplay attribute.
if (typeof document !== 'undefined') {
  document.addEventListener('play', e => {
    for (const m of document.querySelectorAll('audio,video')) if (m !== e.target && !m.paused) m.pause();
  }, true);
}

// A one-line "Related stories" list for map panels. Returns a DocumentFragment or null.
export function buildRelated(items, base, exclude = []) {
  const list = items.filter(i => !exclude.includes(i.id));
  if (!list.length) return null;
  const box = el('section', 'related'); box.setAttribute('aria-label', 'Related stories'); box.append(el('h3', '', 'Related stories'));
  const ul = el('ul');
  for (const i of list) {
    const li = el('li'); const a = el('a', '', i.title); a.href = new URL('stories.html?area=' + encodeURIComponent(i.area) + '#' + encodeURIComponent(i.id), base).href; li.append(a); li.append(document.createTextNode(' '));
    li.append(statusTag(i.status)); ul.append(li);
  }
  box.append(ul); return box;
}

// Adds "Related stories" to a map panel (#detail / #encounter). Never throws.
export async function decorateRelated(container, poiId, base = rootUrl()) {
  try {
    container.dataset.poi = poiId; container.querySelector('.related')?.remove();
    const c = await loadContent(); const items = itemsForPoi(c, poiId).filter(i => i.type !== 'ar' && i.showInRelated !== false);
    if (container.dataset.poi !== poiId) return 0; // the visitor moved on while this was loading
    const box = buildRelated(items, base); if (!box) return 0;
    container.querySelector('.related')?.remove(); container.append(box);
    return items.length;
  } catch (e) { return 0; }
}
