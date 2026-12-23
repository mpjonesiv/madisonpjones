/*
 * OpenAR runtime (v0.1)
 * Reads experience.json, builds an A-Frame scene (AR with a marker, or a normal
 * on-screen Preview), and connects the engine (openar-engine.js) to it.
 *
 * Plain-language map of this file:
 *   1. boot()          loads experience.json, checks it, shows the start screen
 *   2. start screen    two buttons: "Play with camera" and "View on screen"
 *   3. buildScene()    turns each object in the config into something A-Frame can draw
 *   4. host            the small set of functions the engine calls to change what you see
 *   5. taps            finds which object a finger or mouse hit (screen-based, forgiving)
 *   6. sound           Web Audio for sound files + speech synthesis for narration
 *   7. UI              message line, tap list (keyboard/switch friendly), restart, exit
 *
 * Privacy: the camera is only requested after the person taps "Play with camera".
 * Nothing is recorded, uploaded or sent anywhere. There is no analytics code.
 */
(function () {
  'use strict';

  var RUNTIME_VERSION = '0.1.0';
  var scriptSrc = (document.currentScript && document.currentScript.src) || '';
  var BASE = scriptSrc ? scriptSrc.replace(/[^\/]*(\?.*)?$/, '') : 'openar/';   // folder holding this file (and lib/)

  var params = new URLSearchParams(location.search);
  var DEBUG = params.get('debug') === '1';
  var REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var motionReduced = REDUCED_MOTION;   // can be switched with the "Motion" button
  var mixers = [];                      // animation players for models that have built-in clips
  var MIN_TAP_PX = 44, MAX_TAP_PX = 120;   // tap areas are never smaller than a fingertip, never huge

  var cfg, version = '', engine, mode = null, sceneEl, rootEl, markerEl, objEls = {}, texts = {};
  var elApp, elStart, elStage, elHud, elMsg, elList, elDescribe, elLoad, elNotice;
  var assetProblems = [];
  var hostReady = false;

  // ---------- tiny helpers ----------
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  var resolver = null;   // optional: lets the editor serve files from memory (blob: addresses)
  function url(path) {
    if (resolver) { var r = resolver(path); if (r) return r; }
    return path + (version ? (path.indexOf('?') < 0 ? '?v=' : '&v=') + encodeURIComponent(version) : ''); }
  function vec(v, d) { return typeof v === 'number' ? [v, v, v] : (Array.isArray(v) ? v : d || [0, 0, 0]); }

  // ================= 1. BOOT =================
  function boot(opts) {
    opts = opts || {};
    version = opts.version || ''; resolver = opts.resolver || null;
    elApp = document.getElementById('openar') || document.body;
    if (opts.config && typeof opts.config === 'object') { cfg = opts.config; version = opts.version || cfg.version || version; showStart(); return; }
    // ?config=name.json may only choose a plain file name (no folders, no web addresses) that the page itself allows:
    // the file given in boot({ config }) and any names listed in boot({ allowConfigs: [...] }). Anything else is refused.
    var file = opts.config || 'experience.json', wanted = params.get('config');
    if (wanted !== null) {
      var permitted = [file].concat(Array.isArray(opts.allowConfigs) ? opts.allowConfigs : []);
      if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.json$/.test(wanted) && wanted.indexOf('..') < 0 && permitted.indexOf(wanted) >= 0) file = wanted;
      else {
        elApp.appendChild(h('main', { 'class': 'oa-panel' }, [
          h('h1', { text: 'This experience could not start' }),
          h('p', { text: 'This address asks for a settings file (config) that this page does not allow. Remove "?config=..." from the address to open the experience normally.' })
        ]));
        return;
      }
    }
    fetch(url(file)).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      cfg = json;
      version = opts.version || cfg.version || version;
      showStart();
    }).catch(function (e) {
      elApp.appendChild(h('main', { 'class': 'oa-panel' }, [
        h('h1', { text: 'This experience could not start' }),
        h('p', { text: 'The file "' + file + '" could not be read (' + e.message + ').' }),
        h('p', { 'class': 'oa-small', text: 'If you opened index.html by double-clicking it, that is the reason: browsers block files on disk. ' +
          'Use a local web server (see TROUBLESHOOTING.md) or publish the folder to static hosting.' })
      ]));
    });
  }

  // ================= 2. START SCREEN =================
  function showStart() {
    var accent = cfg.ui && cfg.ui.accentColor;
    if (accent) document.documentElement.style.setProperty('--oa-accent', accent);
    document.title = cfg.title || 'OpenAR experience';
    if (cfg.language) document.documentElement.lang = cfg.language;

    // Check the config in the browser. Authors see problems here; visitors normally see none.
    var problems = [];
    if (window.OpenARValidate) {
      var res = OpenARValidate.validate(cfg, {});
      problems = res.errors;
    }

    elStart = h('main', { 'class': 'oa-panel', id: 'oa-start' });
    elStart.appendChild(h('h1', { text: cfg.title || 'OpenAR experience' }));
    if (cfg.description) elStart.appendChild(h('p', { 'class': 'oa-lead', text: cfg.description }));
    if (problems.length) {
      var box = h('div', { 'class': 'oa-error', role: 'alert' }, [h('strong', { text: 'This experience has ' + problems.length + ' setting problem' + (problems.length > 1 ? 's' : '') + ':' })]);
      var ul = h('ul'); problems.slice(0, 5).forEach(function (p) { ul.appendChild(h('li', { text: p.path + ': ' + p.message })); });
      box.appendChild(ul); elStart.appendChild(box);
    }
    var nocam = params.get('nocam');
    if (nocam) elStart.appendChild(h('p', { 'class': 'oa-notice', role: 'status', text: cameraMessage(nocam) }));
    var canCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (window.isSecureContext !== false);
    var btnAR = h('button', { 'class': 'oa-big', type: 'button', id: 'oa-btn-ar', text: 'Play with the camera' });
    var btnPrev = h('button', { 'class': 'oa-big oa-alt', type: 'button', id: 'oa-btn-preview', text: 'View on the screen (no camera)' });
    elStart.appendChild(btnAR); elStart.appendChild(btnPrev);
    if (!canCamera) {
      btnAR.disabled = true;
      elStart.appendChild(h('p', { 'class': 'oa-notice', role: 'status', text: 'The camera needs a secure (https) page. You can still use the on-screen view.' }));
    }
    elStart.appendChild(h('p', { 'class': 'oa-small', text: 'For the camera version, point your device at the printed marker. The camera is only on while you play. Nothing is recorded or uploaded, and no account is needed.' }));
    var foot = [];
    if (cfg.author) foot.push(cfg.author);
    foot.push('OpenAR ' + RUNTIME_VERSION + (version ? ' \u00b7 experience v' + version : ''));
    elStart.appendChild(h('p', { 'class': 'oa-credit', text: foot.join(' \u00b7 ') }));
    if (cfg.credits) elStart.appendChild(h('p', { 'class': 'oa-credit', text: cfg.credits }));
    elApp.appendChild(elStart);

    btnAR.addEventListener('click', function () { startMode('ar'); });
    btnPrev.addEventListener('click', function () { startMode('preview'); });
    window.OpenAR.config = cfg;
    if (params.get('mode') === 'preview') startMode('preview'); // handy for testing; never auto-starts the camera
  }
  function cameraMessage(code) {
    if (code === 'denied') return 'Camera permission was not given, so the camera version cannot start. Allow the camera in your browser settings and try again, or use the on-screen view.';
    if (code === 'notfound') return 'No camera was found on this device. Use the on-screen view instead.';
    if (code === 'insecure') return 'The camera only works on secure (https) pages. Use the on-screen view instead.';
    return 'The camera could not start. You can try again or use the on-screen view.';
  }

  // An experience may list "urlVariables": { "season": ["spring", "summer"] }. Then ?season=summer sets the starting value of the
  // variable "season". Only listed names and listed values count (compared without capital letters); anything else is ignored.
  var URL_RESERVED = ['mode', 'config', 'debug', 'nocam', 'v'];
  function startConfig() {
    var uv = cfg.urlVariables, applied = {};
    window.OpenAR.urlApplied = applied;
    if (!uv || typeof uv !== 'object' || Array.isArray(uv)) return cfg;
    var out = {}; Object.keys(cfg).forEach(function (k) { out[k] = cfg[k]; });
    out.variables = {}; Object.keys(cfg.variables || {}).forEach(function (k) { out.variables[k] = cfg.variables[k]; });
    Object.keys(uv).forEach(function (name) {
      if (URL_RESERVED.indexOf(name) >= 0 || !Array.isArray(uv[name]) || !Object.prototype.hasOwnProperty.call(cfg.variables || {}, name)) return;
      var raw = params.get(name); if (raw === null) return;
      var want = String(raw).trim().toLowerCase();
      for (var i = 0; i < uv[name].length; i++) { if (typeof uv[name][i] === 'string' && uv[name][i].toLowerCase() === want) { out.variables[name] = uv[name][i]; applied[name] = uv[name][i]; break; } }
    });
    return out;
  }

  function startMode(m) {
    mode = m;
    sound.unlock();                 // audio can only start inside a tap
    elStart.hidden = true;
    buildHud();
    if (m === 'ar') loadARThenBuild(); else buildScene();
  }

  // AR.js is only loaded when the camera version is chosen: once loaded it asks for the camera
  // in every A-Frame scene, even the on-screen one.
  function loadARThenBuild() {
    if (window.ARjsLoaded) { buildScene(); return; }
    setLoading('Starting camera...');
    var s = document.createElement('script');
    s.src = url(BASE + 'lib/aframe-ar-3.4.5.js');
    s.onload = function () { window.ARjsLoaded = true; buildScene(); };
    s.onerror = function () { cameraFailed('other'); };
    document.head.appendChild(s);
  }
  function cameraFailed(code) {
    var q = new URLSearchParams(location.search); q.delete('mode'); q.set('nocam', code);
    location.replace(location.pathname + '?' + q.toString());
  }

  // ================= 3. BUILD THE SCENE =================
  function buildScene() {
    var sc = cfg.scene || {}, mk = cfg.marker || {};
    var markerWidth = mk.sizeMeters || 0.05, sceneScale = sc.scale || 0.25;
    var rootScale = mode === 'ar' ? sceneScale / markerWidth : 1;   // AR.js measures space in "marker widths"
    var rootRot = vec(sc.rotation), rootOff = vec(sc.offset);

    elStage = h('div', { id: 'oa-stage' }); elApp.appendChild(elStage);
    sceneEl = document.createElement('a-scene');
    sceneEl.setAttribute('embedded', '');
    sceneEl.setAttribute('vr-mode-ui', 'enabled: false');
    sceneEl.setAttribute('renderer', (mode === 'ar' ? 'alpha: true; ' : '') + 'colorManagement: true; antialias: true; precision: highp');
    if (mode === 'ar') {
      document.documentElement.classList.add('oa-ar'); document.body.classList.add('oa-ar');
      sceneEl.setAttribute('arjs', 'trackingMethod: best; sourceType: webcam; patternRatio: ' + (mk.patternRatio || 0.5) +
        '; debugUIEnabled: false; cameraParametersUrl: ' + BASE + 'lib/camera_para.dat; detectionMode: mono; maxDetectionRate: 60');
    } else sceneEl.setAttribute('background', 'color: ' + ((cfg.preview && cfg.preview.background) || '#9fc5e8'));

    // soft, even light that suits most models
    sceneEl.appendChild(h('a-entity', { light: 'type: hemisphere; color: #ffffff; groundColor: #b8d4ee; intensity: 0.8' }));
    sceneEl.appendChild(h('a-entity', { light: 'type: directional; color: #fff6e8; intensity: 0.8', position: '1 3 2' }));

    rootEl = h('a-entity', { id: 'oa-root', visible: 'false' });
    var rotWrap = h('a-entity', { id: 'oa-scene-rot', rotation: rootRot.join(' '), position: rootOff.join(' ') });
    rootEl.setAttribute('scale', rootScale + ' ' + rootScale + ' ' + rootScale);

    // objects
    var pending = [];
    (cfg.objects || []).forEach(function (o) { var w = makeObject(o, pending); objEls[o.id] = w; rotWrap.appendChild(w); });
    rootEl.appendChild(rotWrap);

    if (mode === 'ar') {
      markerEl = h('a-marker', { id: 'oa-marker', type: 'pattern', url: url(mk.pattern || 'marker/marker.patt'), smooth: 'true', smoothCount: '5', smoothTolerance: '0.01', smoothThreshold: '2' });
      markerEl.appendChild(rootEl);
      sceneEl.appendChild(markerEl);
      sceneEl.appendChild(h('a-entity', { camera: '' }));
      // While the marker is lost nothing is on screen, so the engine refuses taps (also from the tap list). State is kept.
      markerEl.addEventListener('markerFound', function () { setStatus('Marker found', 'found'); if (engine) { engine.setPaused(false); engine.markerFound(); } });
      markerEl.addEventListener('markerLost', function () { setStatus('Point the camera at the marker', 'lost'); if (engine) engine.setPaused(true); });
      window.addEventListener('camera-error', function (e) {
        var n = e && e.detail && e.detail.error && e.detail.error.name;
        cameraFailed(n === 'NotAllowedError' || n === 'PermissionDeniedError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'notfound' : 'other');
      });
      setStatus('Point the camera at the marker', 'lost');
    } else {
      sceneEl.appendChild(rootEl);
      var rig = h('a-entity', { id: 'oa-rig', 'oa-orbit': '' });
      rig.appendChild(h('a-entity', { camera: 'near: 0.01; far: 100' }));
      sceneEl.appendChild(rig);
      setStatus('Drag to look around. Pinch or scroll to zoom.', '');
    }
    elStage.appendChild(sceneEl);
    if (DEBUG && mode === 'ar') rootEl.appendChild(h('a-box', { position: '0 0.05 0', width: '0.1', height: '0.1', depth: '0.1', color: '#ff00ff' }));

    // create the engine, then show everything when files have arrived
    engine = OpenAREngine.create(startConfig(), host, { reducedMotion: REDUCED_MOTION });
    window.OpenAR.engine = engine;
    if (mode === 'ar') engine.setPaused(true);   // until the marker is first seen
    engine.on(onEngineEvent);
    setLoading('Loading 0 of ' + pending.length + ' files...');
    var left = pending.length;
    function oneDone() {
      left--; setLoading(left > 0 ? 'Loading ' + (pending.length - left) + ' of ' + pending.length + ' files...' : '');
      if (left > 0) return;
      rootEl.setAttribute('visible', 'true');
      hostReady = true;
      autoFramePreview();
      showAssetProblems();
      engine.start();                  // applies visibility, runs onStart
      bindTaps();
      refreshList();
      window.OpenAR.ready = true;
    }
    if (!pending.length) { left = 1; setTimeout(oneDone, 0); } else pending.forEach(function (p) { p(oneDone); });
    var lastT = performance.now();
    // drive the engine from the page's own animation frames
    (function frame() {
      var t = performance.now(), dt = (t - lastT) / 1000; lastT = t;
      if (engine && hostReady) engine.tick(dt);
      // built-in animation clips inside models (glTF): frozen while "reduce motion" is on
      for (var mi = 0; mi < mixers.length; mi++) { mixers[mi].mixer.timeScale = motionReduced ? 0 : mixers[mi].speed; mixers[mi].mixer.update(Math.min(dt, 0.25)); }
      window.requestAnimationFrame(frame);
    })();
  }

  function assetError(what, path) { assetProblems.push(what + ' "' + path + '"'); showAssetProblems(); }
  function showAssetProblems() {
    if (!assetProblems.length || !hostReady) return;
    if (!elNotice) { elNotice = h('p', { 'class': 'oa-notice oa-floating', role: 'status' }); document.getElementById('oa-top').appendChild(elNotice); }
    elNotice.textContent = 'Some files could not be loaded: ' + assetProblems.slice(0, 3).join(', ') + (assetProblems.length > 3 ? ' and more' : '') + '. The rest of the experience still works.';
  }

  // One wrapper entity per object (the engine moves the wrapper). The visible thing lives inside it.
  function makeObject(o, pending) {
    var w = h('a-entity', { id: 'oa-' + o.id });
    var type = o.type || (o.src ? (/\.(glb|gltf)$/i.test(o.src) ? 'model' : 'image') : (o.text ? 'text' : 'shape'));
    var inner = h('a-entity');
    if (type === 'model') {
      pending.push(function (done) {
        var fin = false; function once(ok) { if (fin) return; fin = true; if (!ok) assetError('Model', o.src); done(); }
        inner.addEventListener('model-loaded', function (e) { prepareModel(inner, e.detail.model, o); once(true); });
        inner.addEventListener('model-error', function () { once(false); });
        inner.setAttribute('gltf-model', 'url(' + url(o.src) + ')');
        setTimeout(function () { once(false); }, 30000);   // never wait forever
      });
    } else if (type === 'image') {
      pending.push(function (done) {
        new THREE.TextureLoader().load(url(o.src), function (tex) {
          tex.encoding = THREE.sRGBEncoding;
          var wd = o.width || 0.3, ht = o.height || wd * tex.image.height / tex.image.width;
          var m = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, opacity: o.opacity === undefined ? 1 : o.opacity, toneMapped: false }));
          m.position.y = ht / 2;
          inner.setObject3D('mesh', m); done();
        }, undefined, function () { assetError('Image', o.src); done(); });
      });
    } else if (type === 'text') {
      texts[o.id] = makeTextMesh(o, inner);
    } else {
      var col = o.color || '#4a90d9', mat = new THREE.MeshStandardMaterial({ color: col, transparent: o.opacity !== undefined, opacity: o.opacity === undefined ? 1 : o.opacity });
      var g, s = o.shape || 'box';
      if (s === 'sphere') g = new THREE.SphereGeometry(o.radius || 0.05, 32, 16);
      else if (s === 'cylinder') g = new THREE.CylinderGeometry(o.radius || 0.05, o.radius || 0.05, o.height || 0.1, 32);
      else if (s === 'plane') g = new THREE.PlaneGeometry(o.width || 0.1, o.height || 0.1);
      else g = new THREE.BoxGeometry(o.width || 0.1, o.height || 0.1, o.depth || 0.1);
      if (s === 'plane') mat.side = THREE.DoubleSide;
      var mesh = new THREE.Mesh(g, mat); mesh.position.y = s === 'plane' ? (o.height || 0.1) / 2 : (s === 'sphere' ? (o.radius || 0.05) : (s === 'cylinder' ? (o.height || 0.1) / 2 : (o.height || 0.1) / 2));
      inner.setObject3D('mesh', mesh);
    }
    w.appendChild(inner);
    w.object3D.visible = false;     // the engine turns things on in start()
    return w;
  }

  // "fit" scales a model so its largest side is that many scene metres, centred, sitting on the ground.
  function prepareModel(inner, model, o) {
    if (o.doubleSided === false) {
      model.traverse(function (m) {
        if (!m.isMesh) return;
        [].concat(m.material).forEach(function (mt) {
          mt.side = THREE.FrontSide;
          var c = mt.color;
          if (c && c.r > 0.85 && c.g > 0.85 && c.b > 0.85) { mt.polygonOffset = true; mt.polygonOffsetFactor = -1; mt.polygonOffsetUnits = -2; }
          mt.needsUpdate = true;
        });
      });
    }
    if (o.opacity !== undefined) model.traverse(function (m) { if (m.isMesh) [].concat(m.material).forEach(function (mt) { mt.transparent = true; mt.opacity = o.opacity; }); });
    // Built-in animation clips: "clip": "all" plays every clip, or a clip name plays that one. "clipSpeed" changes the speed.
    if (o.clip && model.animations && model.animations.length && THREE.AnimationMixer) {
      var wanted = o.clip === 'all' ? model.animations : model.animations.filter(function (c) { return c.name === o.clip; });
      if (wanted.length) {
        var mx = new THREE.AnimationMixer(model);
        wanted.forEach(function (c) { mx.clipAction(c).play(); });
        mixers.push({ id: o.id, mixer: mx, speed: o.clipSpeed || 1, names: wanted.map(function (c) { return c.name; }) });
      } else assetError('Animation clip "' + o.clip + '" in model', o.src);
    }
    if (o.fit) {
      var box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      var k = o.fit / (Math.max(size.x, size.y, size.z) || 1);
      inner.object3D.scale.setScalar(k);
      inner.object3D.position.set(-c.x * k, -box.min.y * k, -c.z * k);
    }
  }

  // Text is drawn onto a canvas and used as a texture, so no font files or internet are needed.
  function makeTextMesh(o, inner) {
    var canvas = document.createElement('canvas'), tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    var width = o.width || 0.4, mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    inner.setObject3D('mesh', mesh);
    function draw(text) {
      var W = 1024, px = 80 * (o.fontSize || 1), pad = px * 0.6, ctx = canvas.getContext('2d');
      canvas.width = W;
      ctx.font = '600 ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      var lines = [];
      String(text).split('\n').forEach(function (para) {
        var words = para.split(' '), line = '';
        words.forEach(function (wd) {
          var test = line ? line + ' ' + wd : wd;
          if (ctx.measureText(test).width > W - 2 * pad && line) { lines.push(line); line = wd; } else line = test;
        });
        lines.push(line);
      });
      var lh = px * 1.3, H = Math.max(64, Math.ceil(lines.length * lh + 2 * pad));
      canvas.height = H;
      ctx.font = '600 ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = o.background === undefined ? 'rgba(0,0,0,0.65)' : o.background;
      var r = px * 0.4; ctx.beginPath();
      ctx.moveTo(r, 0); ctx.arcTo(W, 0, W, H, r); ctx.arcTo(W, H, 0, H, r); ctx.arcTo(0, H, 0, 0, r); ctx.arcTo(0, 0, W, 0, r); ctx.fill();
      ctx.fillStyle = o.textColor || '#ffffff'; ctx.textBaseline = 'top';
      lines.forEach(function (ln, i) { ctx.fillText(ln, pad, pad + i * lh + (lh - px) / 2); });
      var worldH = width * H / W;
      mesh.geometry.dispose(); mesh.geometry = new THREE.PlaneGeometry(width, worldH); mesh.position.y = worldH / 2;
      tex.needsUpdate = true;
    }
    draw(o.text || '');
    return draw;
  }

  function autoFramePreview() {
    if (mode !== 'preview') return;
    var rig = document.getElementById('oa-rig'); if (!rig || !rig.components['oa-orbit']) return;
    var pv = cfg.preview || {}, orb = rig.components['oa-orbit'];
    var box = new THREE.Box3().setFromObject(rootEl.object3D);
    if (!box.isEmpty()) {
      var c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), diag = size.length() || 1;
      orb.target = pv.target ? vec(pv.target) : [c.x, c.y - diag * 0.1, c.z];   // aim a little low so the scene sits above the buttons
      orb.dist = pv.cameraDistance || Math.max(0.3, diag * 1.3);
    } else { orb.target = vec(pv.target, [0, 0.2, 0]); orb.dist = pv.cameraDistance || 2; }
    orb.min = orb.dist * 0.2; orb.max = orb.dist * 5;
    orb.apply();
  }

  // ================= 4. HOST (what the engine calls) =================
  var host = {
    setVisible: function (id, v) { if (objEls[id]) objEls[id].object3D.visible = v; },
    setTransform: function (id, t) {
      var o = objEls[id]; if (!o) return;
      o.object3D.position.set(t.position[0], t.position[1], t.position[2]);
      o.object3D.rotation.set(t.rotation[0] * Math.PI / 180, t.rotation[1] * Math.PI / 180, t.rotation[2] * Math.PI / 180);
      o.object3D.scale.set(t.scale[0], t.scale[1], t.scale[2]);
    },
    setText: function (id, text) { if (texts[id]) texts[id](text); },
    playSound: function (name) { sound.play(name); },
    speak: function (text, lang) { sound.speak(text, lang); },
    stopSounds: function () { sound.stopAll(); },
    message: function (text, seconds) { setMessage(text, seconds); },
    sceneChanged: function () { refreshList(); }
  };
  function onEngineEvent(e) {
    if (e.type === 'tap' || e.type === 'scene' || e.type === 'collect' || e.type === 'variable' || e.type === 'reset' || e.type === 'start' || e.type === 'paused') refreshList();
    refreshDescribe();   // any change (show, hide, setText, move ...) can change what is described; the refresh is throttled to one per frame
  }

  // ================= 5. TAPS =================
  var targetsCache = null;
  function bindTaps() {
    var canvas = sceneEl.canvas, down = null;
    function go() {
      canvas = sceneEl.canvas;
      canvas.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
      canvas.addEventListener('pointerup', function (e) {
        if (!down || down.id !== e.pointerId) return;
        var isTap = performance.now() - down.t < 700 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12;   // a drag is not a tap
        down = null;
        if (isTap) onTap(e.clientX, e.clientY);
      });
    }
    if (canvas) go(); else sceneEl.addEventListener('render-target-loaded', go);
  }
  function screenSpot(id) {
    var el = objEls[id];
    for (var n = el.object3D; n; n = n.parent) if (n.visible === false) return null;       // hidden (also: AR marker lost)
    var cam = sceneEl.camera, rect = sceneEl.canvas.getBoundingClientRect();
    var box = new THREE.Box3().setFromObject(el.object3D);
    if (box.isEmpty()) return null;
    var center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    var oc = (cfg.objects || []).filter(function (x) { return x.id === id; })[0] || {};
    var rs = rootEl.object3D.getWorldScale(new THREE.Vector3()).x;
    var worldR = oc.tapRadius ? oc.tapRadius * rs : Math.max(size.length() * 0.35, 0.04 * rs);
    var right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(worldR);
    var edge = center.clone().add(right);
    center.project(cam); edge.project(cam);
    if (center.z > 1 || center.z < -1) return null;
    function sx(v) { return rect.left + (v.x + 1) / 2 * rect.width; }
    function sy(v) { return rect.top + (1 - v.y) / 2 * rect.height; }
    var r = Math.hypot(sx(edge) - sx(center), sy(edge) - sy(center));
    return { x: sx(center), y: sy(center), r: Math.max(MIN_TAP_PX, Math.min(MAX_TAP_PX, r)) };
  }
  function pick(cx, cy) {
    var best = null, bd = Infinity;
    engine.tappableIds().forEach(function (id) {
      if (!engine.canTap(id)) return;
      var s = screenSpot(id); if (!s) return;
      var d = Math.hypot(cx - s.x, cy - s.y);
      if (d <= s.r && d < bd) { best = id; bd = d; }     // nearest centre wins when areas overlap
    });
    return best;
  }
  function onTap(cx, cy) {
    if (!engine || !hostReady) return;
    if (mode === 'ar' && markerEl && !markerEl.object3D.visible) return;   // nothing is on screen while the marker is lost
    var id = pick(cx, cy);
    if (id) engine.tap(id, 'screen');
  }

  // ================= 6. SOUND =================
  var sound = (function () {
    var ctx = null, master = null, buffers = {}, playing = [], on = true, loaded = false;
    function unlock() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination); master.gain.value = on ? 1 : 0;
        var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start(0);   // unlocks iOS
        Object.keys(cfg.sounds || {}).forEach(load);
      }
      if (ctx.state === 'suspended') ctx.resume();
    }
    function load(k) {
      var d = cfg.sounds[k];
      fetch(url(d.src)).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
        .then(function (a) { return new Promise(function (ok, bad) { ctx.decodeAudioData(a, ok, bad); }); })
        .then(function (buf) { buffers[k] = buf; })
        .catch(function () { assetError('Sound', d.src); });   // a missing sound never stops the experience
    }
    function play(k) {
      var d = (cfg.sounds || {})[k];
      if (d && d.caption) setMessage(d.caption, 6);       // captions for people who cannot hear or have sound off
      if (!ctx || !buffers[k]) return;
      if (playing.filter(function (p) { return p.k === k; }).length >= 2) return;    // no pile-ups of the same sound
      if (d.loop && playing.some(function (p) { return p.k === k; })) return;
      if (ctx.state === 'suspended') ctx.resume();
      var src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffers[k]; src.loop = !!d.loop; g.gain.value = d.volume === undefined ? 0.8 : d.volume;
      src.connect(g); g.connect(master);
      var rec = { k: k, src: src }; playing.push(rec);
      src.onended = function () { playing = playing.filter(function (p) { return p !== rec; }); };
      src.start(0);
    }
    function speak(text, lang) {
      if (!on || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();     // never two voices at once
        var u = new SpeechSynthesisUtterance(text); if (lang) u.lang = lang;
        window.speechSynthesis.speak(u);
      } catch (e) { /* narration is optional */ }
    }
    function stopAll() {
      playing.slice().forEach(function (p) { try { p.src.stop(); } catch (e) {} }); playing = [];
      if ('speechSynthesis' in window) try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    function toggle() { on = !on; if (master) master.gain.value = on ? 1 : 0; if (!on && 'speechSynthesis' in window) try { window.speechSynthesis.cancel(); } catch (e) {} return on; }
    return { unlock: unlock, play: play, speak: speak, stopAll: stopAll, toggle: toggle };
  })();

  // ================= 7. USER INTERFACE =================
  var msgTimer = null;
  function setMessage(text, seconds) {
    if (!elMsg) return;
    elMsg.textContent = text || ''; elMsg.hidden = !text;
    clearTimeout(msgTimer);
    if (text && seconds) msgTimer = setTimeout(function () { elMsg.hidden = true; }, seconds * 1000);
  }
  function setStatus(text, cls) { var s = document.getElementById('oa-status'); if (s) { s.textContent = text; s.className = cls || ''; } }
  function setLoading(text) { if (!elLoad) return; elLoad.textContent = text; elLoad.hidden = !text; }

  function buildHud() {
    elHud = h('div', { id: 'oa-hud' });
    var top = h('div', { id: 'oa-top' }), bottom = h('div', { id: 'oa-bottom' });
    top.appendChild(h('p', { id: 'oa-status', role: 'status', 'aria-live': 'polite' }));
    elLoad = h('p', { id: 'oa-loading', role: 'status', hidden: '' }); top.appendChild(elLoad);
    elMsg = h('p', { id: 'oa-message', role: 'status', 'aria-live': 'polite', hidden: '' }); top.appendChild(elMsg);
    elList = h('div', { id: 'oa-list', role: 'region', 'aria-label': 'Things you can tap', hidden: '' });
    elDescribe = h('div', { id: 'oa-describe', role: 'region', 'aria-label': 'Description of what is on screen', hidden: '' });
    elHud.appendChild(top); elHud.appendChild(bottom); bottom.appendChild(elList); bottom.appendChild(elDescribe);
    var bar = h('div', { 'class': 'oa-btns' });
    var bSound = h('button', { type: 'button', id: 'oa-btn-sound', 'aria-pressed': 'true', text: 'Sound on' });
    var bList = h('button', { type: 'button', id: 'oa-btn-list', 'aria-expanded': 'false', text: 'Tap list' });
    var bDescribe = h('button', { type: 'button', id: 'oa-btn-describe', 'aria-expanded': 'false', 'aria-label': 'Describe what is on screen in words', text: 'Describe' });
    var bMotion = h('button', { type: 'button', id: 'oa-btn-motion', 'aria-pressed': String(motionReduced), 'aria-label': 'Reduce motion', text: motionReduced ? 'Motion: reduced' : 'Motion: normal' });
    var bReset = h('button', { type: 'button', id: 'oa-btn-reset', text: 'Restart' });
    var bExit = h('button', { type: 'button', id: 'oa-btn-exit', text: 'Exit' });
    [bSound, bList, bDescribe, bMotion, bReset, bExit].forEach(function (b) { bar.appendChild(b); });
    bDescribe.addEventListener('click', function () { var open = elDescribe.hidden; elDescribe.hidden = !open; bDescribe.setAttribute('aria-expanded', String(open)); if (open) { elList.hidden = true; document.getElementById('oa-btn-list').setAttribute('aria-expanded', 'false'); refreshDescribe(true); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (!elDescribe.hidden || !elList.hidden)) { e.preventDefault(); closePanels(true); } });
    bMotion.addEventListener('click', function () { motionReduced = !motionReduced; if (engine) engine.setReducedMotion(motionReduced); bMotion.setAttribute('aria-pressed', String(motionReduced)); bMotion.textContent = motionReduced ? 'Motion: reduced' : 'Motion: normal'; });
    bottom.appendChild(bar); elApp.appendChild(elHud);
    bSound.addEventListener('click', function () { var on = sound.toggle(); bSound.textContent = on ? 'Sound on' : 'Sound off'; bSound.setAttribute('aria-pressed', String(on)); });
    bList.addEventListener('click', function () { var open = elList.hidden; elList.hidden = !open; bList.setAttribute('aria-expanded', String(open)); if (open) { elDescribe.hidden = true; bDescribe.setAttribute('aria-expanded', 'false'); refreshList(); } });
    bReset.addEventListener('click', function () { if (engine) engine.reset(); });
    bExit.addEventListener('click', function () { var q = new URLSearchParams(location.search); q.delete('mode'); q.delete('nocam'); location.href = location.pathname + (q.toString() ? '?' + q : ''); });
  }
  // Closes the Describe panel and the Tap list (the Close button inside them and the Escape key use this). Focus goes back to the button that opened it.
  function closePanels(giveFocusBack) {
    var wasDescribe = !elDescribe.hidden, bD = document.getElementById('oa-btn-describe'), bL = document.getElementById('oa-btn-list');
    elDescribe.hidden = true; elList.hidden = true;
    if (bD) bD.setAttribute('aria-expanded', 'false'); if (bL) bL.setAttribute('aria-expanded', 'false');
    if (giveFocusBack) { var b = wasDescribe ? bD : bL; if (b && b.focus) b.focus(); }
  }
  function closeButton(label) { var b = h('button', { type: 'button', 'class': 'oa-close', text: label }); b.addEventListener('click', function () { closePanels(true); }); return b; }
  // Text equivalent of the scene: every visible object by its label (and description), text objects with their words.
  function describeLines() {
    if (!engine) return [];
    var lines = [];
    (cfg.objects || []).forEach(function (o) {
      if (!engine.isVisible(o.id)) return;
      var st = engine.state.objs[o.id], words = (o.type === 'text' || (!o.type && o.text && !o.src && !o.shape)) ? st.sent : '';
      var name = o.label || (words ? '' : o.id), parts = [];
      if (name) parts.push(name);
      if (words) parts.push((name ? 'says: ' : 'Text: ') + words.replace(/\s*\n\s*/g, ' / '));
      if (o.description) parts.push(o.description);
      if (engine.canTap(o.id)) parts.push('(can be tapped)');
      if (parts.length) lines.push(parts.join('. ').replace(/\.\. /g, '. '));
    });
    return lines;
  }
  var describeQueued = false;
  function refreshDescribe(force) {
    if (!elDescribe || (elDescribe.hidden && !force) || describeQueued) return; describeQueued = true;
    requestAnimationFrame(function () {
      describeQueued = false; if (!engine || elDescribe.hidden) return;
      elDescribe.textContent = '';
      elDescribe.appendChild(closeButton('Close description'));
      elDescribe.appendChild(h('p', { 'class': 'oa-dtitle', text: (cfg.title || 'This experience') + (engine.scene ? '. Scene: ' + engine.scene : '') + '. What is on screen now:' }));
      var lines = describeLines(), ul = h('ul');
      if (!lines.length) ul.appendChild(h('li', { text: 'Nothing is visible yet.' })); else lines.forEach(function (l) { ul.appendChild(h('li', { text: l })); });
      elDescribe.appendChild(ul);
    });
  }
  var listQueued = false;
  function refreshList() {
    if (!elList || listQueued) return; listQueued = true;
    requestAnimationFrame(function () {
      listQueued = false;
      if (!engine || elList.hidden) return;
      elList.textContent = '';
      elList.appendChild(closeButton('Close list'));
      var any = false;
      if (engine.paused) { elList.appendChild(h('p', { text: 'Point the camera at the marker to use these buttons.' })); return; }
      engine.tappableIds().forEach(function (id) {
        if (!engine.canTap(id)) return;
        var o = (cfg.objects || []).filter(function (x) { return x.id === id; })[0];
        var b = h('button', { type: 'button', 'class': 'oa-listbtn', text: o.label || id });
        b.addEventListener('click', function () { engine.tap(id, 'list'); });
        elList.appendChild(b); any = true;
      });
      if (!any) elList.appendChild(h('p', { text: 'Nothing to tap right now.' }));
    });
  }

  // Tiny orbit camera for Preview: drag = rotate, wheel / pinch = zoom, arrow keys and +/- also work.
  AFRAME.registerComponent('oa-orbit', {
    init: function () {
      var self = this, el = this.el;
      this.yaw = 0.5; this.pitch = 0.6; this.dist = 2; this.target = [0, 0.2, 0]; this.min = 0.2; this.max = 20;
      this.pointers = {}; this.lastPinch = 0;
      function attach() {
        var c = el.sceneEl.canvas; c.style.touchAction = 'none'; c.tabIndex = 0; c.setAttribute('aria-label', 'Preview. Use arrow keys to turn and plus or minus to zoom.');
        c.addEventListener('pointerdown', function (e) { self.pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; self.lastPinch = 0; });
        c.addEventListener('pointerup', function (e) { delete self.pointers[e.pointerId]; });
        c.addEventListener('pointercancel', function (e) { delete self.pointers[e.pointerId]; });
        c.addEventListener('pointermove', function (e) { self.onMove(e); });
        c.addEventListener('wheel', function (e) { e.preventDefault(); self.zoom(e.deltaY * 0.003); }, { passive: false });
        c.addEventListener('keydown', function (e) {
          var k = e.key, used = true;
          if (k === 'ArrowLeft') self.yaw -= 0.1; else if (k === 'ArrowRight') self.yaw += 0.1;
          else if (k === 'ArrowUp') self.pitch = Math.min(1.45, self.pitch + 0.08); else if (k === 'ArrowDown') self.pitch = Math.max(0.05, self.pitch - 0.08);
          else if (k === '+' || k === '=') self.zoom(-0.1); else if (k === '-') self.zoom(0.1); else used = false;
          if (used) { e.preventDefault(); self.apply(); }
        });
      }
      if (el.sceneEl.canvas) attach(); else el.sceneEl.addEventListener('render-target-loaded', attach);
      this.apply();
    },
    onMove: function (e) {
      var p = this.pointers[e.pointerId]; if (!p) return;
      var ids = Object.keys(this.pointers);
      if (ids.length === 1) { this.yaw -= (e.clientX - p.x) * 0.008; this.pitch = Math.max(0.05, Math.min(1.45, this.pitch + (e.clientY - p.y) * 0.008)); }
      p.x = e.clientX; p.y = e.clientY;
      if (ids.length === 2) {
        var a = this.pointers[ids[0]], b = this.pointers[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.lastPinch) this.zoom((this.lastPinch - d) * 0.01);
        this.lastPinch = d;
      }
      this.apply();
    },
    zoom: function (d) { this.dist = Math.max(this.min, Math.min(this.max, this.dist * (1 + d))); this.apply(); },
    apply: function () {
      var t = this.target, x = t[0] + this.dist * Math.sin(this.yaw) * Math.cos(this.pitch), y = t[1] + this.dist * Math.sin(this.pitch), z = t[2] + this.dist * Math.cos(this.yaw) * Math.cos(this.pitch);
      this.el.setAttribute('position', x + ' ' + y + ' ' + z);
      this.el.setAttribute('rotation', (-this.pitch * 180 / Math.PI) + ' ' + (this.yaw * 180 / Math.PI) + ' 0');
    }
  });

  window.OpenAR = { boot: boot, describe: describeLines, clips: function () { return mixers.map(function (m) { return { id: m.id, names: m.names, time: m.mixer.time, speed: m.mixer.timeScale }; }); }, spotOf: function (id) { return engine && hostReady ? screenSpot(id) : null; }, version: RUNTIME_VERSION, engine: null, config: null, ready: false, get mode() { return mode; } };
})();
