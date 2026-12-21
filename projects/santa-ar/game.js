/*
 * OpenAR Santa - Milestones 1-2: tracking + present collection.
 *
 * What this file does, in plain words:
 *   1. Shows a start screen with two buttons.
 *   2. "Start AR" builds a scene that uses the phone camera and looks for the
 *      printed marker (markers/santa.patt). When it sees it, the North Pole
 *      scene appears on top of it. Tap a present: it hops into Santa's sleigh.
 *   3. "Preview" builds the same scene with NO camera. You drag to look around.
 *
 * Units: all positions in the model are in "model meters" (the snow base is
 * about 1.6 m wide). In AR we shrink the whole model to about 20 cm.
 *
 * Optional URL settings (for testing):
 *   ?marker=0.05778   measured width in meters of the black tracking square
 *   ?size=0.125       how big a model meter should look in real life
 *   ?debug=1          also show a bright cube on the marker center
 *   ?dist=1.0         starting camera distance in Preview
 */
(function () {
  'use strict';

  // ---- Settings ---------------------------------------------------------
  var params = new URLSearchParams(location.search);
  var MARKER_WIDTH_M = parseFloat(params.get('marker')) || 0.05778; // printed black square
  var MODEL_SCALE_REAL = parseFloat(params.get('size')) || 0.125;   // 1 model meter -> real meters
  var DEBUG = params.get('debug') === '1';

  // AR.js measures space in "marker widths": 1 unit = the marker's width.
  // So to make a model meter look MODEL_SCALE_REAL meters wide in real life:
  var AR_ROOT_SCALE = MODEL_SCALE_REAL / MARKER_WIDTH_M;
  var PREVIEW_ROOT_SCALE = 1; // preview uses real model meters

  // ---- Page elements ----------------------------------------------------
  var elStart = document.getElementById('start');
  var elStage = document.getElementById('stage');
  var elHud = document.getElementById('hud');
  var elStatus = document.getElementById('status');
  var mode = null; // 'ar' | 'preview' | null

  function setStatus(text, cls) {
    elStatus.textContent = text;
    elStatus.className = cls || '';
  }

  // ---- The model content (same in both modes) ---------------------------
  // Everything comes from config/game_config.json (positions in model meters).
  // Models are plain <a-entity gltf-model="..."> elements so a reader can see
  // exactly what is on screen. Invisible "hit" spheres make tapping forgiving.
  var CFG = null; // filled in when config/game_config.json has loaded

  function p3(a) { return a[0] + ' ' + a[1] + ' ' + a[2]; }
  function model(id, file, pos, extra, attrs) {
    return '<a-entity id="' + id + '" ' + (attrs || '') + 'gltf-model="url(models/' + file + ')" front-sided position="' + p3(pos) + '">' + (extra || '') + '</a-entity>';
  }
  function contentHTML(scale) {
    var h = '<a-entity id="root" visible="false" scale="' + scale + ' ' + scale + ' ' + scale + '">';
    CFG.objects.forEach(function (o) {
      if (!o.visibleAtStart) return; // later milestones (reindeer, victory, flight)
      h += model(o.id, o.model, o.position);
    });
    CFG.gifts.forEach(function (g) { h += model(g.id, g.model, g.start); });
    for (var i = 0; i < CFG.lights.count; i++) { // counter lights, hidden until earned
      var lp = [CFG.lights.firstPosition[0] + i * CFG.lights.xStep, CFG.lights.firstPosition[1], CFG.lights.firstPosition[2]];
      h += model('light' + i, CFG.lights.model, lp, '', 'visible="false" ');
    }
    if (DEBUG) h += '<a-box position="0 0.1 0" width="0.2" height="0.2" depth="0.2" color="#ff00ff"></a-box>';
    return h + '</a-entity>';
  }

  var LIGHTS = '<a-entity light="type: ambient; intensity: 0.9"></a-entity>' +
               '<a-entity light="type: directional; intensity: 0.8" position="1 3 2"></a-entity>';

  // ---- AR mode ----------------------------------------------------------
  function startAR() {
    mode = 'ar';
    // Remove the solid page color so the camera video shows through (see style.css).
    document.documentElement.classList.add('ar-mode');
    document.body.classList.add('ar-mode');
    showStage();
    setStatus('Starting camera...');
    // AR.js requests the camera as soon as this scene is created,
    // which happens right after the user tapped the button.
    elStage.innerHTML =
      '<a-scene embedded vr-mode-ui="enabled: false" renderer="alpha: true; antialias: true"' +
      ' arjs="trackingMethod: best; sourceType: webcam; patternRatio: 0.5; debugUIEnabled: false;' +
      ' cameraParametersUrl: lib/camera_para.dat; detectionMode: mono; maxDetectionRate: 60">' +
        LIGHTS +
        '<a-marker id="marker" type="pattern" url="markers/santa.patt" smooth="true" smoothCount="5" smoothTolerance="0.01" smoothThreshold="2">' +
          contentHTML(AR_ROOT_SCALE) +
        '</a-marker>' +
        '<a-entity camera></a-entity>' +
      '</a-scene>';

    var marker = document.getElementById('marker');
    // Tracking status only. We never hide or reset content ourselves:
    // AR.js hides the marker group when lost and shows it again when found.
    marker.addEventListener('markerFound', function () { setStatus('Marker found', 'found'); });
    marker.addEventListener('markerLost', function () { setStatus('Marker lost - point the camera at the marker', 'lost'); });
    window.addEventListener('camera-error', onCameraError);
    setStatus('Point the camera at the marker');
    initGame(marker);
  }

  function onCameraError() {
    stopAR();
    mode = null;
    elStart.hidden = false;
    elStage.hidden = true;
    elHud.hidden = true;
    var old = document.getElementById('cam-note'); if (old) old.remove();
    var note = document.createElement('p');
    note.className = 'small';
    note.id = 'cam-note';
    note.textContent = 'The camera could not start. Allow camera access in your browser settings, or use Preview.';
    elStart.insertBefore(note, elStart.children[1]);
  }

  // ---- Preview mode (no camera) -----------------------------------------
  function startPreview() {
    mode = 'preview';
    showStage();
    setStatus('Preview: drag to turn, pinch or scroll to zoom');
    elStage.innerHTML =
      '<a-scene embedded vr-mode-ui="enabled: false" background="color: #9fc5e8">' +
        LIGHTS +
        contentHTML(PREVIEW_ROOT_SCALE) +
        '<a-entity id="rig" orbit-camera><a-entity camera="near: 0.05; far: 50"></a-entity></a-entity>' +
      '</a-scene>';
    initGame(null);
  }

  // The supplied GLBs mark every material "double sided". These are closed
  // shapes, so the back faces are never needed, and drawing both sides of
  // overlapping tree tiers can flicker (depth "z-fighting") on phone GPUs.
  // This draws front faces only.
  AFRAME.registerComponent('front-sided', {
    init: function () {
      this.el.addEventListener('model-loaded', function (e) {
        e.detail.model.traverse(function (o) {
          if (!o.isMesh) return;
          [].concat(o.material).forEach(function (m) { m.side = THREE.FrontSide; m.needsUpdate = true; });
        });
      });
    }
  });

  // Tiny orbit control: drag = rotate, wheel / two-finger pinch = zoom.
  // Written by hand (no extra library) so it is easy to read.
  AFRAME.registerComponent('orbit-camera', {
    init: function () {
      var el = this.el, self = this;
      this.yaw = 0.4; this.pitch = 0.45; this.dist = parseFloat(params.get('dist')) || 2.2;
      this.pointers = {}; this.lastPinch = 0;
      function attach() {
        var canvas = el.sceneEl.canvas;
        canvas.style.touchAction = 'none';
        canvas.addEventListener('pointerdown', function (e) { self.pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; self.lastPinch = 0; });
        canvas.addEventListener('pointerup', function (e) { delete self.pointers[e.pointerId]; });
        canvas.addEventListener('pointercancel', function (e) { delete self.pointers[e.pointerId]; });
        canvas.addEventListener('pointermove', function (e) { self.onMove(e); });
        canvas.addEventListener('wheel', function (e) { e.preventDefault(); self.zoom(e.deltaY * 0.003); }, { passive: false });
      }
      if (el.sceneEl.canvas) attach(); else el.sceneEl.addEventListener('render-target-loaded', attach);
      this.apply();
    },
    onMove: function (e) {
      var p = this.pointers[e.pointerId]; if (!p) return;
      var ids = Object.keys(this.pointers);
      if (ids.length === 1) {
        this.yaw -= (e.clientX - p.x) * 0.008;
        this.pitch = Math.max(0.05, Math.min(1.45, this.pitch + (e.clientY - p.y) * 0.008));
      }
      p.x = e.clientX; p.y = e.clientY;
      if (ids.length === 2) {
        var a = this.pointers[ids[0]], b = this.pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.lastPinch) this.zoom((this.lastPinch - d) * 0.01);
        this.lastPinch = d;
      }
      this.apply();
    },
    zoom: function (delta) { this.dist = Math.max(1.2, Math.min(8, this.dist * (1 + delta))); this.apply(); },
    apply: function () {
      // Camera sits on a sphere around the middle of the scene, looking at it.
      var cx = 0.1, cy = 0.2, cz = 0;
      var x = cx + this.dist * Math.sin(this.yaw) * Math.cos(this.pitch);
      var y = cy + this.dist * Math.sin(this.pitch);
      var z = cz + this.dist * Math.cos(this.yaw) * Math.cos(this.pitch);
      this.el.setAttribute('position', x + ' ' + y + ' ' + z);
      this.el.setAttribute('rotation',
        (-this.pitch * 180 / Math.PI) + ' ' + (this.yaw * 180 / Math.PI) + ' 0');
    }
  });

  // ======================================================================
  // GAME LOGIC (Milestone 2): collect six presents.
  //
  // States:  stage 1 = collecting presents,  stage 2 = all six collected
  // (Milestone 3 will add the reindeer from stage 2).
  // Each present is "waiting" -> "moving" -> "done". It changes to "moving"
  // the instant it is tapped, so a second tap on it can never count twice.
  // ======================================================================
  var game = null;   // current game state, or null when not playing
  var anims = [];    // running animations
  var raf = 0;       // requestAnimationFrame handle
  var gen = 0;       // "generation": bumps on reset/exit so stale animations stop

  function sayPrompt(text) { var p = document.getElementById('prompt'); p.textContent = text; p.hidden = !text; }

  function initGame(markerEl) {
    gen++; targets = [];
    game = { marker: markerEl, stage: 1, collected: 0, landed: 0, gifts: {}, sparks: [] };
    CFG.gifts.forEach(function (g) {
      var rec = game.gifts[g.id] = { cfg: g, state: 'waiting' };
      // Presents are about 0.12 m wide; the tap area is ~1.8x that.
      addTarget({ id: g.id, radius: 0.11, lift: 0.05,
                  eligible: function () { return rec.state === 'waiting'; },
                  action: function () { collectGift(g.id); } });
    });
    addTarget({ id: 'reset', radius: 0.16, lift: 0.05, eligible: function () { return true; }, action: resetGame });
    // Santa: his laugh arrives in Milestone 4. Registered now so taps on him are
    // already caught (and can never fall through to something else).
    addTarget({ id: 'santa', radius: 0.22, lift: 0.15, eligible: function () { return true; }, action: function () {} });
    sayPrompt('Loading...');

    // Show the scene only when every model has arrived, so it appears all at once.
    var root = document.getElementById('root');
    var pending = [].slice.call(root.querySelectorAll('[gltf-model]'));
    var left = pending.length;
    function oneDone() { if (--left === 0) { root.setAttribute('visible', 'true'); sayPrompt(promptFor()); } }
    pending.forEach(function (el) {
      var done = false;
      function fin() { if (!done) { done = true; oneDone(); } }
      el.addEventListener('model-loaded', fin);
      el.addEventListener('model-error', fin); // show the rest even if one fails
    });

    var scene = document.querySelector('a-scene');
    var down = null;
    function bind() {
      var canvas = scene.canvas;
      canvas.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
      canvas.addEventListener('pointerup', function (e) {
        // A tap = short and barely moved. A drag (turning the preview) is ignored.
        if (!down || down.id !== e.pointerId) return;
        var tap = performance.now() - down.t < 700 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12;
        down = null;
        if (tap) onTap(e.clientX, e.clientY, scene);
      });
    }
    if (scene.canvas) bind(); else scene.addEventListener('render-target-loaded', bind);
  }

  function endGame() { gen++; anims = []; targets = []; game = null; sayPrompt(''); }

  function promptFor() {
    if (!game) return '';
    if (game.stage === 1) return 'Tap a present to put it in the sleigh. ' + game.collected + ' of 6';
    return 'All six presents are in the sleigh! Great job, helper!';
  }

  // ======================================================================
  // TAP TARGETS (reusable: presents now, reindeer and Santa later)
  //
  // A "target" is anything the player can tap: { id, radius, lift, eligible, action }.
  //   radius   generous tap size in model meters (about 1.8x the object)
  //   lift     height above the object's origin where its middle is
  //   eligible() true only while the object can be used (e.g. not yet collected)
  //   action() what happens on a tap
  //
  // Picking is done on the SCREEN, not by shooting a 3D ray. For each eligible
  // target we find where it appears on screen and how big its tap area is there.
  // A tap is accepted if it lands inside that area, but the area is never
  // smaller than MIN_TAP_PX (a small finger plus a little tracking wobble).
  // If several areas overlap, the target whose centre is NEAREST the finger wins.
  // Scenery (trees, snow, sign) is not a target, so it can never block a tap.
  //
  // Units: tap positions (clientX/clientY) and the canvas rectangle are both in
  // CSS pixels, and we convert the 3D point to the same CSS pixels, so screen
  // scaling and device pixel ratio cancel out.
  // ======================================================================
  var MIN_TAP_PX = 36;   // never smaller than this around a target centre
  var MAX_TAP_PX = 90;   // and never huge, even when the model is close up
  var targets = [];

  function addTarget(t) { t.el = document.getElementById(t.id); targets.push(t); }

  // Where is this target on screen? Returns { x, y, r } in CSS pixels, or null
  // if it is hidden or behind the camera.
  function screenSpot(t, scene) {
    var obj = t.el.object3D;
    for (var n = obj; n; n = n.parent) if (n.visible === false) return null; // hidden (also AR marker lost)
    var cam = scene.camera, rect = scene.canvas.getBoundingClientRect();
    var rootScale = document.getElementById('root').object3D.getWorldScale(new THREE.Vector3()).x;
    var c = obj.localToWorld(new THREE.Vector3(0, t.lift, 0));
    var right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(t.radius * rootScale);
    var e = c.clone().add(right);
    c.project(cam); e.project(cam);
    if (c.z > 1 || c.z < -1) return null;
    function sx(v) { return rect.left + (v.x + 1) / 2 * rect.width; }
    function sy(v) { return rect.top + (1 - v.y) / 2 * rect.height; }
    var r = Math.hypot(sx(e) - sx(c), sy(e) - sy(c));
    return { x: sx(c), y: sy(c), r: Math.max(MIN_TAP_PX, Math.min(MAX_TAP_PX, r)) };
  }

  // Pick the nearest eligible target for a tap, or null.
  function pickTarget(cx, cy, scene) {
    var best = null, bestD = Infinity;
    targets.forEach(function (t) {
      if (!t.eligible()) return;
      var s = screenSpot(t, scene);
      if (!s) return;
      var d = Math.hypot(cx - s.x, cy - s.y);
      if (d <= s.r && d < bestD) { best = t; bestD = d; }
    });
    return best;
  }

  function onTap(cx, cy, scene) {
    if (!game) return;
    // In AR, ignore taps while the marker is out of view (nothing is on screen).
    if (game.marker && !game.marker.object3D.visible) return;
    // Double-tap guard: a second tap at nearly the same spot within 0.5 s is
    // ignored, so an excited double tap cannot also grab a neighbouring present.
    var now = performance.now();
    if (lastTap && now - lastTap.t < 500 && Math.hypot(cx - lastTap.x, cy - lastTap.y) < 50) return;
    var t = pickTarget(cx, cy, scene);
    if (t) { lastTap = { x: cx, y: cy, t: now }; t.action(); }
  }
  var lastTap = null;

  function collectGift(id) {
    var g = game && game.gifts[id];
    if (!g || g.state !== 'waiting') return;       // already collected or flying
    g.state = 'moving';                            // mark FIRST, then animate
    var slot = game.collected++;                   // light slots fill in collection order
    sayPrompt(promptFor());
    var el = document.getElementById(id), a = g.cfg.start, b = g.cfg.destination, myGen = gen;
    // Light the next counter light now.
    var light = document.getElementById('light' + slot);
    if (light) { light.setAttribute('visible', 'true'); pulse(light.object3D, 1.0); }
    animate(480, function (p) { // eased hop from start to the sleigh
      var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      el.object3D.position.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + Math.sin(Math.PI * p) * 0.18, a[2] + (b[2] - a[2]) * e);
    }, function () {
      if (myGen !== gen) return;
      g.state = 'done';
      pulse(el.object3D, 1.0);
      sparkle(b);
      if (++game.landed === CFG.gifts.length && game.stage === 1) { // happens exactly once
        game.stage = 2;
        sayPrompt(promptFor());
      }
    });
  }

  // Quick grow-and-shrink "pop".
  function pulse(obj, base) {
    animate(300, function (p) { var s = base * (1 + 0.35 * Math.sin(Math.PI * p)); obj.scale.set(s, s, s); },
            function () { obj.scale.set(base, base, base); });
  }

  // A small burst of gold dots that fly out and fade away, then are removed.
  function sparkle(pos) {
    var root = document.getElementById('root'), dots = [], n = 8;
    for (var i = 0; i < n; i++) {
      var d = document.createElement('a-sphere');
      d.setAttribute('radius', '0.014');
      d.setAttribute('material', 'shader: flat; color: #ffd54a');
      d.setAttribute('position', p3(pos));
      root.appendChild(d); dots.push(d); game.sparks.push(d);
    }
    animate(550, function (p) {
      dots.forEach(function (d, i) {
        var ang = (i / n) * Math.PI * 2, r = 0.12 * p;
        d.object3D.position.set(pos[0] + Math.cos(ang) * r, pos[1] + 0.03 + Math.sin(p * Math.PI) * 0.06, pos[2] + Math.sin(ang) * r);
        var s = 1 - p; d.object3D.scale.set(s, s, s);
      });
    }, function () { dots.forEach(function (d) { if (d.parentNode) d.parentNode.removeChild(d); }); });
  }

  // Reset: stop every animation, put everything back, start fresh.
  function resetGame() {
    if (!game) return;
    gen++; anims = [];                              // old animations can no longer finish
    game.sparks.forEach(function (d) { if (d.parentNode) d.parentNode.removeChild(d); });
    game.sparks = [];
    game.stage = 1; game.collected = 0; game.landed = 0;
    CFG.gifts.forEach(function (c) {
      var el = document.getElementById(c.id), s = c.start;
      game.gifts[c.id].state = 'waiting';
      el.object3D.position.set(s[0], s[1], s[2]);
      el.object3D.scale.set(1, 1, 1);
    });
    for (var i = 0; i < CFG.lights.count; i++) {
      var l = document.getElementById('light' + i);
      l.setAttribute('visible', 'false'); l.object3D.scale.set(1, 1, 1);
    }
    sayPrompt(promptFor());
  }

  // One shared animation loop. Each animation remembers the generation it
  // started in; after a reset those are silently dropped.
  function animate(dur, onUpdate, onDone) {
    anims.push({ gen: gen, t0: performance.now(), dur: dur, update: onUpdate, done: onDone });
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    raf = 0;
    var cur = anims; anims = [];
    cur.forEach(function (a) {
      if (a.gen !== gen) return;
      var p = Math.max(0, Math.min(1, (performance.now() - a.t0) / a.dur));
      a.update(p);
      if (p < 1) anims.push(a); else if (a.done) a.done();
    });
    if (anims.length) raf = requestAnimationFrame(tick);
  }

  // ---- Showing / leaving ------------------------------------------------
  function showStage() {
    elStart.hidden = true; elStage.hidden = false; elHud.hidden = false;
  }

  // Stop the camera: end every video track, remove AR.js's video element.
  function stopAR() {
    endGame();
    window.removeEventListener('camera-error', onCameraError);
    document.documentElement.classList.remove('ar-mode');
    document.body.classList.remove('ar-mode');
    var v = document.getElementById('arjs-video');
    if (v && v.srcObject) { v.srcObject.getTracks().forEach(function (t) { t.stop(); }); }
    if (v) v.remove();
    elStage.innerHTML = '';
    // AR.js also leaves a canvas and style tweaks in <body>; remove them.
    document.querySelectorAll('body > canvas, body > .a-canvas').forEach(function (n) { n.remove(); });
    document.body.style.removeProperty('margin');
    document.body.classList.remove('a-body');
  }

  function exit() {
    if (mode === 'ar') stopAR(); else { endGame(); elStage.innerHTML = ''; }
    mode = null;
    elStage.hidden = true; elHud.hidden = true; elStart.hidden = false;
  }

  // Load the game description first, then enable the buttons.
  var btnAR = document.getElementById('btn-ar'), btnPreview = document.getElementById('btn-preview');
  btnAR.addEventListener('click', startAR);
  btnPreview.addEventListener('click', startPreview);
  document.getElementById('btn-reset').addEventListener('click', resetGame);
  document.getElementById('btn-exit').addEventListener('click', exit);

  fetch('config/game_config.json').then(function (r) { return r.json(); }).then(function (c) {
    CFG = c;
    btnAR.disabled = false; btnPreview.disabled = false;
    // Testing shortcut: ?mode=preview opens the preview directly (never AR,
    // because the camera must only start from a tap).
    if (params.get('mode') === 'preview') startPreview();
  });
})();
