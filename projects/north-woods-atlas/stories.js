// stories.html: the chapter index and one page per chapter, both drawn from data/content.json.
import { loadContent, itemsForArea, areaById, areaCounts, countsText, buildItem, statusTag, sortItems, rootUrl } from './content-registry.js';

const base = rootUrl(), main = document.getElementById('main');
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined && x !== null) e.textContent = x; return e; };
const content = await loadContent();
const pois = await fetch(new URL('data/experiences.json', base)).then(r => r.json()).catch(() => []);
const poiTitle = id => (pois.find(p => p.id === id) || {}).title;
document.getElementById('loading')?.remove();

function failed() {
  const s = el('section', 'chapter'); s.append(el('h1', '', 'Stories could not be loaded'));
  s.append(el('p', '', 'The story list is not available right now. The atlas still works.'));
  const a = el('a', '', 'Return to the atlas'); a.href = 'index.html'; const p = el('p'); p.append(a); s.append(p); main.append(s);
}

function index() {
  document.title = 'Stories · North Woods Atlas · DWELL Lab';
  const s = el('section', 'chapter');
  s.append(el('p', 'eyebrow', 'NORTH WOODS ATLAS'));
  s.append(el('h1', '', 'Stories of the North Woods'));
  s.append(el('p', 'lead', 'The map shows where. These chapters tell what happened there, who is writing about it, and what is still being made. Some chapters open today. Others are forthcoming and have nothing to open yet.'));
  const areas = content.areas.slice().sort((a, b) => a.order - b.order);
  const open = areas.filter(a => areaCounts(content, a.id).available > 0), later = areas.filter(a => !areaCounts(content, a.id).available);
  const group = (title, note, list) => {
    if (!list.length) return;
    const sec = el('section', 'group'); sec.append(el('h2', '', title)); if (note) sec.append(el('p', 'note', note));
    const ol = el('ol', 'toc');
    for (const a of list) {
      const li = el('li'); const link = el('a', 'toc-link'); link.href = 'stories.html?area=' + encodeURIComponent(a.id);
      link.append(el('span', 'toc-title', a.title)); link.append(el('span', 'toc-tag', a.tagline));
      link.append(el('span', 'toc-count', countsText(areaCounts(content, a.id)))); li.append(link); ol.append(li);
    }
    sec.append(ol); s.append(sec);
  };
  group('Open now', 'These chapters have something you can read or open today.', open);
  group('Forthcoming', 'These chapters are being prepared. Nothing is hidden or placeholder here: they simply are not ready.', later);
  s.append(Object.assign(el('p', 'legend'), { textContent: '' }));
  const lg = s.lastChild; lg.append(document.createTextNode('Labels: ')); for (const k of ['available', 'forthcoming', 'planned', 'unavailable']) { lg.append(statusTag(k)); lg.append(document.createTextNode(' ')); }
  main.append(s);
}

async function chapter(id) {
  const area = areaById(content, id);
  if (!area) {
    document.title = 'Chapter not found · North Woods Atlas';
    const s = el('section', 'chapter'); s.append(el('h1', '', 'Chapter not found'));
    s.append(el('p', '', 'There is no chapter called "' + id + '".')); const a = el('a', '', 'See all chapters'); a.href = 'stories.html'; const p = el('p'); p.append(a); s.append(p); main.append(s); return;
  }
  document.title = area.title + ' · Stories · North Woods Atlas';
  const s = el('section', 'chapter');
  const crumb = el('p', 'crumb'); const back = el('a', '', 'Stories'); back.href = 'stories.html'; crumb.append(back); crumb.append(document.createTextNode(' / ' + area.title)); s.append(crumb);
  const h1 = el('h1', '', area.title); h1.tabIndex = -1; s.append(h1);
  s.append(el('p', 'lead', area.tagline)); s.append(el('p', '', area.summary));
  if (area.note) { const n = el('aside', 'callout', area.note); n.setAttribute('aria-label', 'Note on cultural content'); s.append(n); }
  const items = itemsForArea(content, id);
  const list = el('div', 'entries');
  if (area.groups && area.groups.length) {
    // grouped chapter (for example field recordings and sonifications): ungrouped items first, then one section per group
    for (const i of items.filter(x => !x.group)) list.append(await buildItem(i, base, { poiTitle }));
    for (const g of area.groups) {
      const gi = items.filter(x => x.group === g.id); if (!gi.length) continue;
      const sec = el('section', 'subgroup'); sec.setAttribute('aria-labelledby', 'grp-' + g.id);
      const h = el('h2', '', g.title); h.id = 'grp-' + g.id; sec.append(h); if (g.note) sec.append(el('p', 'note', g.note));
      for (const i of gi) sec.append(await buildItem(i, base, { poiTitle }));
      list.append(sec);
    }
  } else for (const i of items) list.append(await buildItem(i, base, { poiTitle }));
  s.append(list);
  if (!items.length) s.append(el('p', 'note', 'Nothing has been added to this chapter yet.'));
  const areas = content.areas.slice().sort((a, b) => a.order - b.order), k = areas.findIndex(a => a.id === id);
  const nav = el('nav', 'pager'); nav.setAttribute('aria-label', 'Chapters');
  if (k > 0) { const a = el('a', '', '← ' + areas[k - 1].title); a.href = 'stories.html?area=' + areas[k - 1].id; nav.append(a); }
  const all = el('a', '', 'All chapters'); all.href = 'stories.html'; nav.append(all);
  if (k < areas.length - 1) { const a = el('a', '', areas[k + 1].title + ' →'); a.href = 'stories.html?area=' + areas[k + 1].id; nav.append(a); }
  s.append(nav); main.append(s);
  const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) { target.scrollIntoView(); target.classList.add('hit'); } 
}

if (content.failed) failed();
else { const id = new URLSearchParams(location.search).get('area'); if (id) await chapter(id); else index(); }
