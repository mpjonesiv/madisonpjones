// Planned topic page: title, description, status and the sources cited for it. Text only, no internal notes.
const data = await fetch('../data/experiences.json').then(r => r.json());
const n = data.find(n => n.id === new URLSearchParams(location.search).get('id'));
const $ = s => document.querySelector(s), content = $('#content');
if (!n || !n.planned) { $('#title').textContent = 'Topic not found'; $('#status').textContent = 'Return to the atlas.'; }
else {
  document.title = n.title + ' \u00b7 North Woods Atlas';
  $('#title').textContent = n.title; $('#description').textContent = n.description;
  $('#status').textContent = n.status + '. This is a planned topic. There is no experience to open yet.';
  const el = document.createElement('section'); el.className = 'content-panel';
  const h = document.createElement('h2'); h.textContent = 'Sources and local evidence'; el.append(h);
  for (const s of n.sources || []) { const p = document.createElement('p'), a = document.createElement('a'); a.href = s.url; a.textContent = s.title; a.target = '_blank'; a.rel = 'noopener'; p.append(a); el.append(p); }
  content.append(el);
}
