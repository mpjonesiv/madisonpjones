/*
 * OpenAR engine (v0.1): the "brain" of an experience.
 *
 * It holds the state (which objects are visible, where they are, counters,
 * which scene we are in) and runs the actions from experience.json.
 * It knows NOTHING about A-Frame, the camera or the page, so it can be tested
 * in Node. The runtime (openar-runtime.js) gives it a "host" that draws things.
 *
 *   var engine = OpenAREngine.create(config, host, { now: fn, reducedMotion: bool });
 *   engine.start();           // run onStart, enter the first scene
 *   engine.tap('gift1');      // a player tapped an object  -> 'ok' or 'ignored:<reason>'
 *   engine.tick(dtSeconds);   // advance animations, waits and tweens
 *   engine.reset();           // put everything back as it was at the start
 *
 * Host methods (all optional):
 *   setVisible(id, bool)  setTransform(id, {position, rotation, scale})  setText(id, text)
 *   playSound(name)  speak(text, lang)  stopSounds()  message(text, seconds)
 *   sceneChanged(id)  tapEnabledChanged(id, bool)  event(evt)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./openar-validate.js'));
  else root.OpenAREngine = factory(root.OpenARValidate);
})(typeof self !== 'undefined' ? self : this, function (Validate) {
  'use strict';

  var TAU = Math.PI * 2;
  function clone(v) { return Array.isArray(v) ? v.slice() : v; }
  function vec3(v, fallback) {
    if (typeof v === 'number') return [v, v, v];
    return Array.isArray(v) && v.length === 3 ? v.slice() : (fallback || [0, 0, 0]);
  }
  function ease(kind, p) {
    if (p <= 0) return 0; if (p >= 1) return 1;
    if (kind === 'linear') return p;
    if (kind === 'in') return p * p * p;
    if (kind === 'out') return 1 - Math.pow(1 - p, 3);
    return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // inOut (default)
  }
  function lerp3(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }

  function create(config, host, opts) {
    host = host || {}; opts = opts || {};
    var now = opts.now || function () { return Date.now() / 1000; };
    var reduced = !!opts.reducedMotion;
    var objects = {}, order = [];
    (config.objects || []).forEach(function (o) { order.push(o.id); objects[o.id] = { cfg: o }; });
    var sceneIds = (config.scenes || []).map(function (s) { return s.id; });
    var sceneCfg = {}; (config.scenes || []).forEach(function (s) { sceneCfg[s.id] = s; });

    var S;                // all changing state lives here
    var gen = 0;          // bumps on reset so old timers and tweens die
    var listeners = [], log = [];
    var settling = false, started = false, markerSeen = false;
    var paused = false;   // true while the AR marker is lost: taps are refused so nothing changes out of sight
    var condCache = {};

    function emit(type, data) {
      var e = Object.assign({ type: type }, data || {});
      log.push(e); if (log.length > 500) log.shift();
      if (host.event) host.event(e);
      listeners.forEach(function (f) { f(e); });
    }

    // ---------- state ----------
    function animDefs(cfg) {
      var l = [];
      if (cfg.animation && typeof cfg.animation === 'object') l.push(Object.assign({ id: 'main' }, cfg.animation));
      (cfg.animations || []).forEach(function (a, i) { l.push(Object.assign({ id: 'anim' + (i + 1) }, a)); });
      return l.map(function (a) { return { def: a, running: false, t: 0, delay: a.delay || 0 }; });
    }
    function initState() {
      S = { vars: {}, scene: null, time: 0, objs: {}, tweens: [], waiters: [], rules: [], counts: { taps: 0, ignored: 0 }, msg: '' };
      var v = config.variables || {};
      Object.keys(v).forEach(function (k) { S.vars[k] = v[k]; });
      order.forEach(function (id) {
        var c = objects[id].cfg;
        S.objs[id] = {
          visible: c.visible !== false, enabled: true, collected: false, consumed: false, lastTap: -1e9, tapCount: 0,
          p: vec3(c.position), r: vec3(c.rotation), s: vec3(c.scale === undefined ? 1 : c.scale, [1, 1, 1]),
          text: c.text, anims: animDefs(c), shown: null, sent: null
        };
        S.objs[id].anims.forEach(function (a) { a.running = a.def.autoplay !== false; });
      });
      (config.rules || []).forEach(function () { S.rules.push({ fired: false, last: false }); });
      S.scene = config.startScene || sceneIds[0] || null;
    }

    // ---------- conditions ----------
    function cmp(a, op, b) {
      var na = typeof a === 'number' ? a : (a !== '' && a !== null && isFinite(Number(a)) && typeof a === 'string' ? Number(a) : a);
      var nb = typeof b === 'number' ? b : (typeof b === 'string' && b !== '' && isFinite(Number(b)) ? Number(b) : b);
      switch (op) {
        case '==': return na === nb || String(a) === String(b);
        case '!=': return !(na === nb || String(a) === String(b));
        case '>=': return na >= nb; case '<=': return na <= nb; case '>': return na > nb; case '<': return na < nb;
      }
      return false;
    }
    function truthy(x) { return !(x === undefined || x === null || x === false || x === 0 || x === '' || x === 'false'); }
    function evalCond(c) {
      if (c === undefined || c === null) return true;
      if (typeof c === 'string') {
        var p = condCache[c] || (condCache[c] = Validate.parseCondition(c));
        if (!p) return false;
        return p.any.some(function (g) {
          return g.every(function (t) {
            if (t.truthy !== undefined) return t.truthy ? truthy(S.vars[t.variable]) : !truthy(S.vars[t.variable]);
            return cmp(S.vars[t.variable], t.op, t.value);
          });
        });
      }
      if (c.all) return c.all.every(evalCond);
      if (c.any) return c.any.some(evalCond);
      if (c.not !== undefined) return !evalCond(c.not);
      if (c.variable !== undefined) {
        if (c.op === undefined) return truthy(S.vars[c.variable]);
        return cmp(S.vars[c.variable], c.op, c.value);
      }
      if (c.collected !== undefined) return !!(S.objs[c.collected] && S.objs[c.collected].collected);
      if (c.visible !== undefined) return effVisible(c.visible);
      if (c.scene !== undefined) return S.scene === c.scene;
      return false;
    }

    // ---------- visibility / transforms / text ----------
    function inScene(id) {
      var sc = objects[id].cfg.scenes;
      return !sc || sc.length === 0 || (S.scene !== null && sc.indexOf(S.scene) >= 0);
    }
    function effVisible(id) { var o = S.objs[id]; return !!o && o.visible && inScene(id); }
    function syncVisibility(force) {
      order.forEach(function (id) {
        var v = effVisible(id), o = S.objs[id];
        if (force || o.shown !== v) { o.shown = v; if (host.setVisible) host.setVisible(id, v); }
      });
    }
    function render(tpl) {
      return String(tpl).replace(/\{([^{}]+)\}/g, function (m, k) { return S.vars[k] === undefined ? m : String(S.vars[k]); });
    }
    function syncTexts(force) {
      order.forEach(function (id) {
        var o = S.objs[id];
        if (objects[id].cfg.type !== 'text' && objects[id].cfg.text === undefined) return;
        var t = render(o.text === undefined ? '' : o.text);
        if (force || o.sent !== t) { o.sent = t; if (host.setText) host.setText(id, t); }
      });
    }
    function transformOf(id) {
      var o = S.objs[id], p = o.p.slice(), r = o.r.slice(), s = o.s.slice();
      o.anims.forEach(function (a) {
        if (!a.running) return;
        var d = a.def, t = Math.max(0, a.t - a.delay); if (a.t < a.delay) return;
        if (d.type === 'spin') {
          var ax = { x: 0, y: 1, z: 2 }[d.axis || 'y'];
          r[ax] += (d.degreesPerSecond === undefined ? 45 : d.degreesPerSecond) * (reduced ? 0.4 : 1) * t;
        } else if (d.type === 'bob') {
          if (!reduced) p[1] += (d.height === undefined ? 0.03 : d.height) * Math.sin(TAU * t / (d.seconds || 2));
        } else if (d.type === 'pulse') {
          var k = 1 + (reduced ? 0 : (d.amount === undefined ? 0.1 : d.amount)) * Math.sin(TAU * t / (d.seconds || 1.5));
          s = [s[0] * k, s[1] * k, s[2] * k];
        } else if (d.type === 'orbit') {
          var secs = (d.seconds || 10) * (reduced ? 2 : 1), th = TAU * t / secs, R = d.radius === undefined ? 0.3 : d.radius;
          var up = Math.min(1, t / 2), e = up * up * (3 - 2 * up);
          p[0] += R * Math.sin(th) * e; p[2] += R * (Math.cos(th) - 1) * e; p[1] += (d.height || 0) * e;
          r[1] += Math.atan2(Math.cos(th), -Math.sin(th)) * 180 / Math.PI * e;
        } else if (d.type === 'tween') {
          var dur = d.seconds || 1, q = t / dur;
          if (d.loop) { q = d.yoyo ? 1 - Math.abs(1 - ((q % 2) + 2) % 2) : q % 1; } else q = Math.min(1, q);
          q = ease(d.ease || 'inOut', q);
          var from = d.from !== undefined ? vec3(d.from) : (d.property === 'position' ? o.p : d.property === 'rotation' ? o.r : o.s);
          var val = lerp3(from, vec3(d.to), q);
          if (d.property === 'position') p = val; else if (d.property === 'rotation') r = val; else s = val;
        }
      });
      return { position: p, rotation: r, scale: s };
    }
    var dirty = {};
    function pushTransform(id) { if (host.setTransform) host.setTransform(id, transformOf(id)); }
    function pushAllTransforms() { order.forEach(pushTransform); }

    // ---------- actions ----------
    function target(a) { return a.target && S.objs[a.target] ? S.objs[a.target] : null; }
    function startTween(id, prop, to, seconds, easeName, hop, then) {
      var o = S.objs[id];
      var from = prop === 'position' ? o.p.slice() : prop === 'rotation' ? o.r.slice() : o.s.slice();
      // finish any tween of the same property on the same object
      S.tweens = S.tweens.filter(function (t) { if (t.id === id && t.prop === prop) { setProp(id, prop, t.to); return false; } return true; });
      if (!(seconds > 0)) { setProp(id, prop, to); pushTransform(id); if (then) runList(then, gen); return; }
      S.tweens.push({ id: id, prop: prop, from: from, to: to, dur: seconds, t: 0, ease: easeName || 'inOut', hop: hop || 0, then: then, gen: gen });
    }
    function setProp(id, prop, val) { var o = S.objs[id]; if (prop === 'position') o.p = val.slice(); else if (prop === 'rotation') o.r = val.slice(); else o.s = val.slice(); }
    function stopSoundsMaybe() { if (host.stopSounds) host.stopSounds(); }

    function doAction(a, myGen, rest) {
      // returns true when the list should pause here (a "wait")
      if (a.when !== undefined && a['do'] !== 'if' && !evalCond(a.when)) return false;
      var o = target(a), id = a.target;
      emit('action', { action: a['do'], target: id });
      switch (a['do']) {
        case 'show': if (o) { o.visible = true; syncVisibility(); } break;
        case 'hide': if (o) { o.visible = false; syncVisibility(); } break;
        case 'toggle': if (o) { o.visible = !o.visible; syncVisibility(); } break;
        case 'move': case 'rotate': case 'scale': {
          if (!o) break;
          var prop = a['do'] === 'move' ? 'position' : a['do'] === 'rotate' ? 'rotation' : 'scale';
          var cur = prop === 'position' ? o.p : prop === 'rotation' ? o.r : o.s, to;
          if (a.to !== undefined) to = vec3(a.to); else { var by = vec3(a.by, [0, 0, 0]); if (prop === 'scale' && typeof a.by === 'number') by = [a.by, a.by, a.by]; to = prop === 'scale' ? (typeof a.by === 'number' ? [cur[0] * a.by, cur[1] * a.by, cur[2] * a.by] : [cur[0] * by[0], cur[1] * by[1], cur[2] * by[2]]) : [cur[0] + by[0], cur[1] + by[1], cur[2] + by[2]]; }
          startTween(id, prop, to, a.seconds === undefined ? 0.5 : a.seconds, a.ease, a.hop, a.then);
          break;
        }
        case 'set': S.vars[a.variable] = a.value; emit('variable', { name: a.variable, value: a.value }); syncTexts(); break;
        case 'add': case 'subtract': {
          var d = a.value === undefined ? 1 : a.value, cur0 = Number(S.vars[a.variable]) || 0;
          S.vars[a.variable] = a['do'] === 'add' ? cur0 + d : cur0 - d;
          emit('variable', { name: a.variable, value: S.vars[a.variable] }); syncTexts(); break;
        }
        case 'collect': {
          if (!o || o.collected) { if (o) emit('duplicate-collect', { target: id }); break; } // a second collect does nothing
          o.collected = true; o.enabled = false; o.consumed = true;
          if (a.counter) { S.vars[a.counter] = (Number(S.vars[a.counter]) || 0) + 1; emit('variable', { name: a.counter, value: S.vars[a.counter] }); syncTexts(); }
          emit('collect', { target: id });
          var finish = function () { if (!a.keepVisible) { o.visible = false; syncVisibility(); } if (a.then) runList(a.then, myGen); };
          if (a.to !== undefined && (a.seconds === undefined || a.seconds > 0)) {
            S.tweens.push({ id: id, prop: 'position', from: o.p.slice(), to: vec3(a.to), dur: a.seconds === undefined ? 0.5 : a.seconds, t: 0, ease: a.ease || 'inOut', hop: a.hop || 0, done: finish, gen: gen });
          } else finish();
          break;
        }
        case 'play': if (host.playSound) host.playSound(a.sound); break;
        case 'speak': if (host.speak) host.speak(render(a.text), a.language || config.language); break;
        case 'stopSounds': stopSoundsMaybe(); break;
        case 'message': S.msg = render(a.text); if (host.message) host.message(S.msg, a.seconds); break;
        case 'setText': if (o) { o.text = a.text; syncTexts(); } break;
        case 'goToScene': goToScene(a.scene, myGen); break;
        case 'nextScene': { var i = sceneIds.indexOf(S.scene); if (i >= 0 && i < sceneIds.length - 1) goToScene(sceneIds[i + 1], myGen); break; }
        case 'startAnimation': case 'stopAnimation': {
          if (!o) break;
          o.anims.forEach(function (x) { if (!a.animation || x.def.id === a.animation) { var on = a['do'] === 'startAnimation'; if (on && !x.running) x.t = 0; x.running = on; } });
          pushTransform(id); break;
        }
        case 'enableTap': case 'disableTap': if (o) { o.enabled = a['do'] === 'enableTap'; if (host.tapEnabledChanged) host.tapEnabledChanged(id, o.enabled); } break;
        case 'wait': S.waiters.push({ left: a.seconds, rest: rest, gen: myGen }); return true;
        case 'if': runList(evalCond(a.when) ? (a.then || []) : (a['else'] || []), myGen); break;
        case 'reset': reset(); return true;
      }
      return false;
    }
    function runList(list, myGen) {
      if (myGen !== gen || !list) return;
      for (var i = 0; i < list.length; i++) {
        if (myGen !== gen) return;
        if (doAction(list[i], myGen, list.slice(i + 1))) return;
      }
    }
    function run(list) { runList(list, gen); settle(); }

    function goToScene(id, myGen) {
      if (sceneIds.indexOf(id) < 0 || S.scene === id) return;
      S.scene = id; emit('scene', { scene: id });
      syncVisibility();
      var sc = sceneCfg[id];
      if (host.sceneChanged) host.sceneChanged(id, sc);
      if (sc && sc.message) { S.msg = render(sc.message); if (host.message) host.message(S.msg); }
      if (sc && sc.onEnter) runList(sc.onEnter, myGen === undefined ? gen : myGen);
    }

    // Rules: run when their condition becomes true (once by default).
    function settle() {
      if (settling) return; settling = true;
      try {
        for (var pass = 0; pass < 25; pass++) {
          var any = false;
          (config.rules || []).forEach(function (r, i) {
            var st = S.rules[i], now_ = evalCond(r.when), once = r.once !== false;
            var fire = once ? (now_ && !st.fired) : (now_ && !st.last);
            st.last = now_;
            if (fire) { st.fired = true; any = true; emit('rule', { index: i }); runList(r['do'], gen); }
          });
          if (!any) break;
        }
      } finally { settling = false; }
    }

    // ---------- public API ----------
    function applyAll() {
      syncVisibility(true); syncTexts(true); pushAllTransforms();
      if (host.message) host.message('');
    }
    function enterFirstScene() {
      var sc = S.scene && sceneCfg[S.scene];
      if (host.sceneChanged && S.scene) host.sceneChanged(S.scene, sc);
      if (sc && sc.message) { S.msg = render(sc.message); if (host.message) host.message(S.msg); }
      if (sc && sc.onEnter) runList(sc.onEnter, gen);
    }

    function start() {
      initState(); started = true; markerSeen = false;
      applyAll(); emit('start');
      enterFirstScene();
      runList(config.onStart, gen);
      settle();
    }
    function reset() {
      gen++; var wasStarted = started;
      initState(); markerSeen = true;
      stopSoundsMaybe();
      applyAll(); emit('reset');
      if (!wasStarted) return;
      enterFirstScene();
      runList(config.onReset, gen);
      settle();
    }

    function tap(id, source) {
      var o = S.objs[id], c = objects[id] && objects[id].cfg;
      function no(why) { S.counts.ignored++; emit('tap-ignored', { target: id, reason: why }); return 'ignored:' + why; }
      if (!o) return no('unknown-object');
      if (paused) return no('marker-lost');
      if (!effVisible(id)) return no('hidden');
      if (!c.onTap || !c.onTap.length) return no('nothing-to-do');
      if (!o.enabled) return no('disabled');
      if (c.once && o.consumed) return no('already-used');
      var t = now(), cd = c.cooldown === undefined ? 0.4 : c.cooldown;
      if (t - o.lastTap < cd) return no('too-fast');
      if (c.tapWhen !== undefined && !evalCond(c.tapWhen)) return no('not-now');
      o.lastTap = t; o.tapCount++; S.counts.taps++;
      if (c.once) o.consumed = true;           // mark BEFORE running, so a second tap can never repeat it
      emit('tap', { target: id, source: source || 'tap' });
      run(c.onTap);
      return 'ok';
    }
    function canTap(id) {
      if (paused) return false;
      var o = S.objs[id], c = objects[id] && objects[id].cfg;
      if (!o || !c.onTap || !c.onTap.length || !effVisible(id) || !o.enabled) return false;
      if (c.once && o.consumed) return false;
      if (c.tapWhen !== undefined && !evalCond(c.tapWhen)) return false;
      return true;
    }

    function tick(dt) {
      if (!started) return;
      if (dt > 0.25) dt = 0.25;     // a slow frame or a returning tab never jumps the animation
      S.time += dt;
      var ids = {};
      // waits
      var ready = [];
      S.waiters = S.waiters.filter(function (w) {
        if (w.gen !== gen) return false;
        w.left -= dt; if (w.left <= 0) { ready.push(w); return false; } return true;
      });
      ready.forEach(function (w) { runList(w.rest, w.gen); });
      // tweens
      var finished = [];
      S.tweens = S.tweens.filter(function (tw) {
        if (tw.gen !== gen) return false;
        tw.t += dt; var p = Math.min(1, tw.t / tw.dur), e = ease(tw.ease, p);
        var v = lerp3(tw.from, tw.to, e);
        if (tw.hop && tw.prop === 'position') v[1] += tw.hop * Math.sin(Math.PI * p);
        setProp(tw.id, tw.prop, v); ids[tw.id] = 1;
        if (p >= 1) { setProp(tw.id, tw.prop, tw.to); finished.push(tw); return false; }
        return true;
      });
      order.forEach(function (id) {
        S.objs[id].anims.forEach(function (a) { if (a.running) { a.t += dt; ids[id] = 1; } });
      });
      Object.keys(ids).forEach(pushTransform);
      finished.forEach(function (tw) { if (tw.done) tw.done(); if (tw.then) runList(tw.then, tw.gen); });
      if (finished.length || ready.length) settle();
    }

    return {
      setPaused: function (v) { v = !!v; if (paused !== v) { paused = v; emit('paused', { paused: v }); } }, get paused() { return paused; },
      setReducedMotion: function (v) { reduced = !!v; if (started) order.forEach(pushTransform); }, get reducedMotion() { return reduced; },
      start: start, reset: reset, tap: tap, canTap: canTap, tick: tick,
      markerFound: function () { if (markerSeen) return; markerSeen = true; run(config.onMarkerFound); },
      run: run, evalCondition: evalCond,
      on: function (f) { listeners.push(f); },
      get log() { return log; },
      get state() { return S; },
      get scene() { return S.scene; },
      getVar: function (k) { return S.vars[k]; },
      isVisible: effVisible,
      isCollected: function (id) { return !!(S.objs[id] && S.objs[id].collected); },
      tappableIds: function () { return order.filter(function (id) { return objects[id].cfg.onTap && objects[id].cfg.onTap.length; }); },
      objectIds: function () { return order.slice(); },
      transform: transformOf,
      busy: function () { return S.tweens.length + S.waiters.length; }
    };
  }

  return { create: create };
});
