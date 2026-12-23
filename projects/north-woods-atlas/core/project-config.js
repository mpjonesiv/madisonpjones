// DWELL Atlas core, phase A: project config validation and loading. Buildless, no dependencies.
// A project config says WHAT the atlas shows (title, geography, layers, POI file, themes).
// It never contains code. Relative URLs resolve against the config file's own URL, so it works under any subpath.
import { createGeo } from './geo.js';

export function validateProjectConfig(c) {
  const p = [], need = (ok, m) => { if (!ok) p.push(m); };
  need(c && c.schemaVersion === 1, 'schemaVersion must be 1');
  need(/^[a-z0-9][a-z0-9-]*$/.test((c && c.id) || ''), 'id must be a lowercase slug');
  need(typeof (c && c.title) === 'string' && c.title.trim(), 'title is required');
  const g = c && c.geography;
  need(g && g.crs === 'EPSG:4326', 'geography.crs must be EPSG:4326 (lon, lat)');
  need(g && Array.isArray(g.center) && g.center.length === 2 && g.center.every(Number.isFinite), 'geography.center must be [lon, lat]');
  if (g && Array.isArray(g.center) && g.center.length === 2) need(Math.abs(g.center[0]) <= 180 && Math.abs(g.center[1]) <= 90, 'geography.center is out of range (lon first, then lat)');
  need(g && g.worldUnitsPerApproxMeter > 0, 'geography.worldUnitsPerApproxMeter must be above 0');
  need(g && g.bounds && g.bounds.x > 0 && g.bounds.z > 0, 'geography.bounds.x and .z must be above 0');
  need(typeof (c && c.poiData) === 'string' && c.poiData, 'poiData (relative URL) is required');
  need(Array.isArray(c && c.themes) && c.themes.length > 0, 'themes must list at least one theme');
  if (c && Array.isArray(c.themes)) need(c.themes.includes(c.defaultTheme), 'defaultTheme must be one of themes');
  need(Array.isArray(c && c.views) && c.views.length > 0, 'views must list at least one view');
  const ids = new Set();
  for (const l of (c && c.layers) || []) {
    need(l && l.id && !ids.has(l.id), 'layer ids must be unique and present'); ids.add(l && l.id);
    need(['local-geojson', 'remote-geojson', 'procedural', 'schematic'].includes(l && l.type), 'layer ' + (l && l.id) + ': unknown type');
    need(l && typeof l.confidence === 'string' && l.confidence, 'layer ' + (l && l.id) + ': confidence label is required');
    need(!(l && l.type === 'remote-geojson' && l.required), 'layer ' + (l && l.id) + ': a remote layer cannot be required (it must fail cleanly)');
    if (l && l.url && !/^https:\/\//.test(l.url)) need(!/^[a-z][a-z0-9+.-]*:/i.test(l.url) && !l.url.startsWith('//'), 'layer ' + (l && l.id) + ': url must be relative or https');
  }
  return p;
}

// Fetches and validates a config, returns { config, geo, url(rel) }. Throws a plain Error listing every problem.
export async function loadProject(configUrl, fetchFn = fetch) {
  const base = new URL(configUrl, typeof location !== 'undefined' ? location.href : undefined).href;
  const r = await fetchFn(base); if (!r.ok) throw new Error('Project config not found: ' + base);
  const config = await r.json(), problems = validateProjectConfig(config);
  if (problems.length) throw new Error('Project config problems:\n- ' + problems.join('\n- '));
  return { config, geo: createGeo(config.geography), url: rel => new URL(rel, base).href };
}
