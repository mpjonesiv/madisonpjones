/*
 * OpenAR Santa - Milestone 1: tracking proof.
 *
 * What this file does, in plain words:
 *   1. Shows a start screen with two buttons.
 *   2. "Start AR" builds a scene that uses the phone camera and looks for the
 *      printed marker (markers/santa.patt). When it sees it, the snow base and
 *      one present appear on top of it.
 *   3. "Preview" builds the same scene with NO camera. You drag to look around.
 *
 * Units: all positions in the model are in "model meters" (the snow base is
 * about 1.6 m wide). In AR we shrink the whole model to about 20 cm.
 *
 * Optional URL settings (for testing):
 *   ?marker=0.05778   measured width in meters of the black tracking square
 *   ?size=0.125       how big a model meter should look in real life
 *   ?debug=1          also show a bright cube on the marker center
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

  // Positions come from reference/game_config.json.
  var SNOW_POS = '0 0 0';
  var GIFT1_POS = '-0.53 0.006 0.13';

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
  function contentHTML(scale) {
    return '' +
      '<a-entity id="root" scale="' + scale + ' ' + scale + ' ' + scale + '">' +
        '<a-entity id="snow" gltf-model="url(models/snow_base.glb)" position="' + SNOW_POS + '"></a-entity>' +
        '<a-entity id="gift1" gltf-model="url(models/gift_1.glb)" position="' + GIFT1_POS + '"></a-entity>' +
        (DEBUG ? '<a-box position="0 0.1 0" width="0.2" height="0.2" depth="0.2" color="#ff00ff"></a-box>' : '') +
      '</a-entity>';
  }

  var LIGHTS = '<a-entity light="type: ambient; intensity: 0.9"></a-entity>' +
               '<a-entity light="type: directional; intensity: 0.8" position="1 3 2"></a-entity>';

  // ---- AR mode ----------------------------------------------------------
  function startAR() {
    mode = 'ar';
    showStage();
    setStatus('Starting camera...');
    // AR.js requests the camera as soon as this scene is created,
    // which happens right after the user tapped the button.
    elStage.innerHTML =
      '<a-scene embedded vr-mode-ui="enabled: false" renderer="logarithmicDepthBuffer: true"' +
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
  }

  // Tiny orbit control: drag = rotate, wheel / two-finger pinch = zoom.
  // Written by hand (no extra library) so it is easy to read.
  AFRAME.registerComponent('orbit-camera', {
    init: function () {
      var el = this.el, self = this;
      this.yaw = 0.4; this.pitch = 0.45; this.dist = 2.2;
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

  // ---- Showing / leaving ------------------------------------------------
  function showStage() {
    elStart.hidden = true; elStage.hidden = false; elHud.hidden = false;
  }

  // Stop the camera: end every video track, remove AR.js's video element.
  function stopAR() {
    window.removeEventListener('camera-error', onCameraError);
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
    if (mode === 'ar') stopAR(); else elStage.innerHTML = '';
    mode = null;
    elStage.hidden = true; elHud.hidden = true; elStart.hidden = false;
  }

  document.getElementById('btn-ar').addEventListener('click', startAR);
  document.getElementById('btn-preview').addEventListener('click', startPreview);
  document.getElementById('btn-exit').addEventListener('click', exit);

  // Testing shortcut: ?mode=preview opens the preview directly (never AR,
  // because the camera must only start from a tap).
  if (params.get('mode') === 'preview') startPreview();
})();

