// Entry point for experiences/view.html.
// 1. Resolves ?id= against the registry. Only the local demonstrations (not published, not planned)
//    have a 3D model. Anything else gets a plain explanation and the correct link, never a different experience.
// 2. Without WebGL, shows the text description instead of a blank viewer.
// view.js (the original viewer) is loaded only when both checks pass, and is unchanged.
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const requested = q.get('id');
let nodes = [];
try { nodes = await fetch('../data/experiences.json').then(r => { if (!r.ok) throw Error(r.status); return r.json(); }); } catch (e) { nodes = null; }

const node = nodes && nodes.find(x => x.id === requested);
const isDemo = !!node && !node.published && !node.planned;

function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

function showText(title, text, note, link) {
  document.querySelector('.viewer').hidden = true;
  const exp = document.querySelector('.experience');
  exp.style.gridTemplateColumns = '1fr'; exp.style.display = 'block'; exp.style.overflow = 'auto';
  const panel = document.querySelector('.panel'); panel.style.maxWidth = '720px'; panel.style.margin = '0 auto';
  $('title').textContent = title; $('desc').textContent = text;
  for (const id of ['camera', 'ar', 'reset', 'season']) $(id).hidden = true;
  document.querySelector('label[for="season"]').hidden = true;
  $('notice').textContent = note;
  if (link) { const p = document.createElement('p'), a = document.createElement('a'); a.href = link.href; a.textContent = link.text; if (/^https:/.test(link.href)) { a.target = '_blank'; a.rel = 'noopener'; } p.append(a); panel.append(p); }
  const back = document.createElement('p'), b = document.createElement('a'); b.href = '../index.html'; b.textContent = 'Return to the atlas'; back.append(b); panel.append(back);
  return panel;
}

function addSources(panel, n) {
  for (const s of (n.sources || [])) { if (!/^https:/.test(s.url || '')) continue; const p = document.createElement('p'), a = document.createElement('a'); a.href = s.url; a.textContent = s.title; a.target = '_blank'; a.rel = 'noopener'; p.append(a); panel.append(p); }
}

if (nodes === null) {
  showText('Experience list unavailable', 'The experience registry could not be loaded, so this page cannot tell which experience you asked for.', 'Check your connection and reload, or return to the atlas.');
} else if (!isDemo) {
  if (node && (node.published || node.planned)) {
    const local = node.url && !/^https?:/.test(node.url);
    showText(node.title, node.description || '', 'This entry has no 3D demonstration on this page. It opens from its own page.',
      node.url ? { href: local ? '../' + node.url : node.url, text: 'Open "' + node.title + '"' } : null);
  } else {
    const list = nodes.filter(x => !x.published && !x.planned);
    const panel = showText('Experience not found', requested ? 'There is no experience called "' + requested + '".' : 'No experience was chosen.', 'Pick one of the demonstrations below, or return to the atlas.');
    const ul = document.createElement('ul');
    for (const x of list) { const li = document.createElement('li'), a = document.createElement('a'); a.href = '?id=' + encodeURIComponent(x.id); a.textContent = x.title; li.append(a); ul.append(li); }
    panel.insertBefore(ul, panel.querySelector('p:last-child'));
  }
} else if (!hasWebGL()) {
  const panel = showText(node.title, node.description || '', '3D is not supported on this device or browser, so here is the description in text. This is an illustrative demonstration, not a survey.', null);
  addSources(panel, node);
} else {
  await import('./view.js');
  const { offerOpenAR } = await import('./openar-adapter.js');
  await offerOpenAR(node, document.querySelector('.panel'), q.get('season') || 'Summer');
}
