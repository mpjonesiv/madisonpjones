// Markerless spatial placement: a small provider registry, so the viewer behind "Place in your environment"
// can be swapped later (for example the 8th Wall engine) without touching the atlas or OpenAR.
// A provider is { id, label, load(): Promise, mount(host, cfg): Promise<controller> }.
// The controller is { canPlace(): Promise<boolean>, dimensions(): {x,y,z}|null, element }.
// Static files only: no accounts, no cloud mapping, no paid service.

const providers = new Map();
export function registerProvider(p) { providers.set(p.id, p); }
export function getProvider(id) { return providers.get(id) || null; }
export function listProviders() { return [...providers.keys()]; }

// Life-size check: keep "fixed" (true-to-scale) placement only when the model's measured size in metres
// lies inside the expected range for the animal. Otherwise let the visitor resize it and say why.
export function checkScale(dim, expected) {
  if (!dim || !expected) return { lifeSize: false, reason: 'size unknown' };
  const inRange = (v, r) => !r || (v >= r[0] && v <= r[1]);
  const ok = inRange(dim.y, expected.heightM) && inRange(Math.max(dim.x, dim.z), expected.lengthM);
  return { lifeSize: ok, reason: ok ? '' : 'measured size is outside the expected range' };
}

// Google <model-viewer> (Apache-2.0), self-hosted copy in vendor/model-viewer. AR modes, in order:
// WebXR (Android Chrome), Scene Viewer (Android), Quick Look (iOS; model-viewer converts the GLB to USDZ on the device).
registerProvider({
  id: 'model-viewer',
  label: 'Google model-viewer 4.4.0',
  async load(vendorUrl) {
    if (customElements.get('model-viewer')) return;
    await import(vendorUrl);
    await customElements.whenDefined('model-viewer');
  },
  async mount(host, cfg) {
    const mv = document.createElement('model-viewer');
    const set = (k, v) => mv.setAttribute(k, v);
    set('src', cfg.model); set('alt', cfg.alt || '3D model');
    if (cfg.animation) { set('animation-name', cfg.animation); set('autoplay', ''); } // loops in the browser; Quick Look plays the USDZ's own time samples
    if (cfg.iosModel) set('ios-src', cfg.iosModel); // prebuilt USDZ for Quick Look; without it model-viewer converts on the device and drops vertex colours
    if (cfg.poster) set('poster', cfg.poster);
    set('ar', ''); set('ar-modes', 'webxr scene-viewer quick-look');
    set('ar-placement', cfg.placement === 'wall' ? 'wall' : 'floor');
    set('camera-controls', ''); set('touch-action', 'pan-y'); set('shadow-intensity', '1'); set('shadow-softness', '0.8');
    set('ar-scale', 'auto'); // switched to "fixed" below once the size is checked
    if (cfg.scale && cfg.scale !== 1) set('scale', `${cfg.scale} ${cfg.scale} ${cfg.scale}`);
    // Our own AR button, so the label is plain and the fallback text sits next to it.
    const btn = document.createElement('button'); btn.slot = 'ar-button'; btn.className = 'place-ar'; btn.textContent = cfg.buttonLabel || 'Place in your environment';
    mv.append(btn);
    host.append(mv);
    await new Promise((res, rej) => { mv.addEventListener('load', res, { once: true }); mv.addEventListener('error', e => rej(new Error('model failed to load')), { once: true }); });
    const d = mv.getDimensions ? mv.getDimensions() : null;
    const dim = d ? { x: d.x, y: d.y, z: d.z } : null;
    const scale = checkScale(dim, cfg.expectedSize);
    set('ar-scale', scale.lifeSize ? 'fixed' : 'auto');
    return {
      element: mv, scale,
      dimensions: () => dim,
      // canActivateAR is true only where an AR mode is actually available on this device and browser.
      canPlace: async () => { await new Promise(r => setTimeout(r, 50)); return !!mv.canActivateAR; },
      onStatus: fn => mv.addEventListener('ar-status', e => fn(e.detail.status)),
    };
  },
});
