// 8th Wall browser SLAM provider for NWA: one A-Frame component, isolated from OpenAR and from the model-viewer provider.
// Pattern (see docs/8THWALL_SLAM_PATTERN.md): <a-scene xrweb="scale: absolute" xr8-tap-place="model: #m; scale: 1">
//   + a ground plane with class "cantap" + a camera with a raycaster. Tap the ground: the model is placed there,
//   anchored in the tracked world, so the visitor can walk around it. Tap the model: an info card shows.
// The engine (vendor/8thwall/xr.js + xr-slam.js) is the unmodified Niantic Spatial binary.
/* global AFRAME */
AFRAME.registerComponent('xr8-tap-place', {
  schema: { model: { type: 'string' }, scale: { type: 'number', default: 1 }, clip: { type: 'string', default: '' }, info: { type: 'string', default: '#info' } },
  init() {
    const ground = this.el.querySelector('.ground'), cam = this.el.querySelector('a-camera');
    let placed = null;
    const status = t => { const s = document.getElementById('xrstatus'); if (s) s.textContent = t; };
    ground.addEventListener('click', ev => {
      const p = ev.detail.intersection && ev.detail.intersection.point; if (!p) return;
      if (!placed) {
        placed = document.createElement('a-entity'); placed.setAttribute('gltf-model', this.data.model); placed.classList.add('cantap');
        placed.setAttribute('shadow', 'receive: false'); const s = this.data.scale; placed.object3D.scale.set(s, s, s);
        if (this.data.clip) placed.setAttribute('animation-mixer', 'clip: ' + this.data.clip);
        placed.addEventListener('click', () => { const c = document.querySelector(this.data.info); if (c) c.hidden = !c.hidden; });
        this.el.append(placed);
        status('Placed. Walk around it. Tap the turtle to learn about it. Tap the ground to move it.');
      }
      placed.object3D.position.set(p.x, p.y, p.z);
      const c = cam.object3D.position; placed.object3D.rotation.set(0, Math.atan2(c.x - p.x, c.z - p.z), 0); // face the visitor
    });
    this.el.addEventListener('realityready', () => status('Point your camera at open ground and move slowly. Then tap the ground.'));
    this.el.addEventListener('realityerror', ev => {
      const box = document.getElementById('xrfail'); if (box) box.hidden = false;
      status('Browser AR could not start here' + (ev.detail && ev.detail.error ? ' (' + String(ev.detail.error).slice(0, 80) + ')' : '') + '.');
    });
  },
});
