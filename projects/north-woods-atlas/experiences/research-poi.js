const data=await fetch('../data/experiences.json').then(r=>r.json());
const n=data.find(n=>n.id===new URLSearchParams(location.search).get('id'));
const $=s=>document.querySelector(s), content=$('#content');
if(!n || !n.planned){$('#title').textContent='Encounter unavailable';$('#status').textContent='Return to the POI register.';}else{
document.title=n.title+' · North Woods Atlas';$('#title').textContent=n.title;$('#description').textContent=n.description;$('#status').textContent=n.status+'. This is a production concept, not yet a standalone AR experience.';
function panel(title){let el=document.createElement('section');el.className='content-panel';let h=document.createElement('h2');h.textContent=title;el.append(h);content.append(el);return el}
function para(el,text){let p=document.createElement('p');p.textContent=text;el.append(p)}
function link(el,text,url,detail){let p=document.createElement('p'),a=document.createElement('a');a.href=url;a.textContent=text;a.target='_blank';a.rel='noopener';p.append(a);if(detail)p.append(document.createTextNode(' — '+detail));el.append(p)}
para(panel('Story status'),n.production);para(panel('Media and interaction'),n.media);
const people=panel('Research connections');for(const r of n.researchers||[])link(people,r.name,r.url,r.connection);
const sources=panel('Sources and local evidence');for(const s of n.sources||[])link(sources,s.title,s.url);
para(panel('Next steps'),n.nextSteps);
}
