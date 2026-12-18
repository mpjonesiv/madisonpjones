// Walden Pond AR: UI hooks, auto-fit, and touch gestures (rotate + pinch scale).
const info = document.getElementById('info');
const loading = document.getElementById('loading');
const asset = document.getElementById('walden');
asset.addEventListener('loaded', () => loading.remove());
asset.addEventListener('error', () => { loading.textContent = 'Could not load models/walden-pond.glb'; });

const marker = document.getElementById('marker');
marker.addEventListener('markerFound', () => info.classList.add('hide'));
marker.addEventListener('markerLost', () => info.classList.remove('hide'));

// Fit the model to ~1 marker width and sit it on the marker.
document.getElementById('model').addEventListener('model-loaded', (e) => {
  const obj = e.target.getObject3D('mesh');
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const s = 1 / (Math.max(size.x, size.y, size.z) || 1);
  const c = box.getCenter(new THREE.Vector3());
  e.target.object3D.scale.setScalar(s);
  e.target.object3D.position.set(-c.x * s, -box.min.y * s, -c.z * s);
});

AFRAME.registerComponent('gesture-detector', {
  init() {
    this.start = null;
    window.addEventListener('touchstart', (e) => {
      this.start = { x: e.touches[0].clientX, d: e.touches.length === 2 ? this.dist(e.touches) : 0 };
    }, { passive: true });
    window.addEventListener('touchmove', (e) => this.onMove(e), { passive: true });
    window.addEventListener('touchend', () => { this.start = null; });
  },
  dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); },
  onMove(e) {
    if (!this.start) return;
    const model = document.getElementById('model');
    if (e.touches.length === 2) {
      const d = this.dist(e.touches);
      if (this.start.d) {
        const s = model.object3D.scale;
        s.setScalar(THREE.MathUtils.clamp(s.x * d / this.start.d, 0.05, 20));
      }
      this.start.d = d;
    } else {
      model.object3D.rotation.y += (e.touches[0].clientX - this.start.x) * 0.01;
      this.start.x = e.touches[0].clientX;
    }
  }
});
