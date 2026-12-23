/*
 * OpenAR config validator (v0.1)
 * Works in Node (require) and in the browser (window.OpenARValidate).
 *
 *   var result = OpenARValidate.validate(config, { fileExists: function (path) { return true; } });
 *   result.errors   -> problems that will break the experience
 *   result.warnings -> things that probably are not what you meant
 *   each item: { path: 'objects[2].onTap[0].target', message: '...', hint: '...' }
 *
 * Messages are written for people who do not code. Keep them that way.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OpenARValidate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ID_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;
  var MODEL_EXT = /\.(glb|gltf)$/i, IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)$/i, AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|webm)$/i;
  var OBJECT_TYPES = ['model', 'image', 'text', 'shape'];
  var SHAPES = ['box', 'sphere', 'cylinder', 'plane'];
  var EASES = ['linear', 'in', 'out', 'inOut'];
  var OPS = ['==', '!=', '>=', '<=', '>', '<'];
  var ANIM_TYPES = ['spin', 'bob', 'pulse', 'tween', 'orbit'];

  // The single source of truth for what an action may contain.
  // req = must be present, opt = may be present, refs = which field points at which kind of thing.
  var ACTIONS = {
    show:           { req: ['target'], opt: ['when'], refs: { target: 'object' } },
    hide:           { req: ['target'], opt: ['when'], refs: { target: 'object' } },
    toggle:         { req: ['target'], opt: ['when'], refs: { target: 'object' } },
    move:           { req: ['target'], opt: ['to', 'by', 'seconds', 'ease', 'hop', 'then', 'when'], refs: { target: 'object' }, oneOf: ['to', 'by'] },
    rotate:         { req: ['target'], opt: ['to', 'by', 'seconds', 'ease', 'then', 'when'], refs: { target: 'object' }, oneOf: ['to', 'by'] },
    scale:          { req: ['target'], opt: ['to', 'by', 'seconds', 'ease', 'then', 'when'], refs: { target: 'object' }, oneOf: ['to', 'by'] },
    set:            { req: ['variable', 'value'], opt: ['when'], refs: { variable: 'variable' } },
    add:            { req: ['variable'], opt: ['value', 'when'], refs: { variable: 'variable' } },
    subtract:       { req: ['variable'], opt: ['value', 'when'], refs: { variable: 'variable' } },
    collect:        { req: ['target'], opt: ['counter', 'to', 'seconds', 'hop', 'ease', 'keepVisible', 'then', 'when'], refs: { target: 'object', counter: 'variable' } },
    play:           { req: ['sound'], opt: ['when'], refs: { sound: 'sound' } },
    speak:          { req: ['text'], opt: ['language', 'when'] },
    stopSounds:     { req: [], opt: ['when'] },
    message:        { req: ['text'], opt: ['seconds', 'when'] },
    setText:        { req: ['target', 'text'], opt: ['when'], refs: { target: 'object' } },
    goToScene:      { req: ['scene'], opt: ['when'], refs: { scene: 'scene' } },
    nextScene:      { req: [], opt: ['when'] },
    startAnimation: { req: ['target'], opt: ['animation', 'when'], refs: { target: 'object' } },
    stopAnimation:  { req: ['target'], opt: ['animation', 'when'], refs: { target: 'object' } },
    enableTap:      { req: ['target'], opt: ['when'], refs: { target: 'object' } },
    disableTap:     { req: ['target'], opt: ['when'], refs: { target: 'object' } },
    wait:           { req: ['seconds'], opt: ['when'] },
    if:             { req: ['when'], opt: ['then', 'else'] },
    reset:          { req: [], opt: ['when'] }
  };
  var ACTION_KEYS = { 'do': 1 };

  var TOP_KEYS = ['openar', 'title', 'description', 'language', 'version', 'author', 'marker', 'scene', 'preview', 'ui',
    'sounds', 'variables', 'urlVariables', 'scenes', 'startScene', 'objects', 'rules', 'onStart', 'onMarkerFound', 'onReset', 'credits'];
  var OBJECT_KEYS = ['id', 'type', 'src', 'text', 'shape', 'color', 'width', 'height', 'depth', 'radius', 'fontSize', 'textColor', 'background',
    'position', 'rotation', 'scale', 'fit', 'visible', 'scenes', 'label', 'description', 'onTap', 'tapRadius', 'tapWhen', 'once', 'cooldown',
    'animations', 'animation', 'opacity', 'doubleSided', 'credit', 'clip', 'clipSpeed'];

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  // A file path is unsafe if it leaves the project folder or points at another site (web address, leading slash, backslash, "..").
  function unsafePath(p) { return typeof p === 'string' && (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(p) || /^[\/\\]/.test(p) || p.indexOf('\\') >= 0 || /(^|\/)\.\.(\/|$)/.test(p)); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function isVec3(x) { return Array.isArray(x) && x.length === 3 && x.every(isNum); }
  // CSS colour keywords (CSS Color Module Level 4), plus "transparent".
  var CSS_COLORS = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent'.split(' ');
  // Accepts #rgb #rgba #rrggbb #rrggbbaa, CSS colour names, and rgb()/rgba()/hsl()/hsla() with 3 or 4 numbers.
  function isColor(x) {
    if (typeof x !== 'string') return false;
    var s = x.trim().toLowerCase();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return true;
    if (CSS_COLORS.indexOf(s) >= 0) return true;
    var m = /^(rgb|hsl)a?\(([^()]*)\)$/.exec(s);
    if (!m) return false;
    var parts = m[2].split(/[\s,\/]+/).filter(Boolean);
    return (parts.length === 3 || parts.length === 4) && parts.every(function (p) { return /^-?(\d+\.?\d*|\.\d+)(%|deg)?$/.test(p); });
  }
  function colorProblem(label, v) {
    return label + ' "' + v + '" is not a colour I know.' + (typeof v === 'string' ? didYouMean(v, CSS_COLORS) : '') + ' Use a hex code like "#ff8800", a colour name like "orange", or rgb(255, 136, 0).';
  }

  function lev(a, b) {
    var m = [], i, j;
    for (i = 0; i <= a.length; i++) m[i] = [i];
    for (j = 1; j <= b.length; j++) m[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return m[a.length][b.length];
  }
  function closest(word, list) {
    var best = null, bd = 99;
    (list || []).forEach(function (w) { var d = lev(String(word).toLowerCase(), String(w).toLowerCase()); if (d < bd) { bd = d; best = w; } });
    return best !== null && bd <= Math.max(2, Math.floor(String(word).length / 3)) ? best : null;
  }
  function didYouMean(word, list) { var c = closest(word, list); return c ? ' Did you mean "' + c + '"?' : ''; }
  function listWords(list) { return list.map(function (x) { return '"' + x + '"'; }).join(', '); }

  // Parses  "presents >= 6"  or  "done"  or  "!done"  or  "a == 1 and b == 2". Returns parts or null.
  function parseCondition(str) {
    var ors = String(str).split(/\s+or\s+/i);
    var out = { any: [] };
    for (var i = 0; i < ors.length; i++) {
      var ands = ors[i].split(/\s+and\s+/i), group = [];
      for (var j = 0; j < ands.length; j++) {
        var s = ands[j].trim(), m = s.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
        if (m) {
          var raw = m[3].trim(), val;
          if (raw === 'true') val = true; else if (raw === 'false') val = false;
          else if (raw !== '' && isFinite(Number(raw))) val = Number(raw);
          else val = raw.replace(/^["']|["']$/g, '');
          group.push({ variable: m[1], op: m[2], value: val });
        } else if ((m = s.match(/^(!?)\s*([A-Za-z][A-Za-z0-9_-]*)$/))) {
          group.push({ variable: m[2], op: m[1] ? '==' : '!=', value: m[1] ? false : false, truthy: !m[1] });
        } else return null;
      }
      out.any.push(group);
    }
    return out;
  }

  function validate(config, options) {
    options = options || {};
    var errors = [], warnings = [];
    function err(path, message, hint) { errors.push({ path: path, message: message, hint: hint || '' }); }
    function warn(path, message, hint) { warnings.push({ path: path, message: message, hint: hint || '' }); }

    if (!isObj(config)) { err('(file)', 'The configuration must be a JSON object (it should start with { and end with }).'); return finish(); }

    // ---- top level ----
    Object.keys(config).forEach(function (k) {
      if (TOP_KEYS.indexOf(k) < 0) warn(k, 'Unknown setting "' + k + '". It will be ignored.' + didYouMean(k, TOP_KEYS));
    });
    if (typeof config.title !== 'string' || !config.title.trim()) err('title', 'Your experience needs a title.', 'Add  "title": "My first AR experience"');
    if (config.description !== undefined && typeof config.description !== 'string') err('description', 'The description must be text in quotes.');
    if (config.version !== undefined && typeof config.version !== 'string') err('version', 'The version must be text in quotes, for example "1.0.0".');
    if (config.openar !== undefined && String(config.openar).split('.')[0] !== '0') warn('openar', 'This file says it is for OpenAR version "' + config.openar + '", but this validator is for 0.x.');

    // ---- marker ----
    if (config.marker !== undefined) {
      var mk = config.marker;
      if (!isObj(mk)) err('marker', 'The marker must be an object like { "pattern": "marker/marker.patt", "sizeMeters": 0.05 }.');
      else {
        ['pattern', 'sizeMeters', 'patternRatio', 'image', 'qr'].forEach(function () {});
        Object.keys(mk).forEach(function (k) { if (['pattern', 'sizeMeters', 'patternRatio', 'image', 'qr'].indexOf(k) < 0) warn('marker.' + k, 'Unknown marker setting "' + k + '".' + didYouMean(k, ['pattern', 'sizeMeters', 'patternRatio', 'image', 'qr'])); });
        if (mk.sizeMeters !== undefined && (!isNum(mk.sizeMeters) || mk.sizeMeters <= 0 || mk.sizeMeters > 2))
          err('marker.sizeMeters', 'marker.sizeMeters must be a number of metres between 0 and 2 (for example 0.05 is 5 cm).', 'Measure the black square of your printed marker with a ruler.');
        else if (isNum(mk.sizeMeters) && mk.sizeMeters > 0.5) warn('marker.sizeMeters', 'A marker wider than 50 cm is unusual. Remember the unit is metres: 0.05 means 5 cm.');
        if (mk.patternRatio !== undefined && (!isNum(mk.patternRatio) || mk.patternRatio <= 0 || mk.patternRatio >= 1)) err('marker.patternRatio', 'marker.patternRatio must be between 0 and 1 (usually 0.5).');
        ['pattern', 'image', 'qr'].forEach(function (k) {
          if (mk[k] === undefined) return;
          if (typeof mk[k] !== 'string') err('marker.' + k, 'marker.' + k + ' must be a file path in quotes.');
          else if (unsafePath(mk[k])) err('marker.' + k, 'The file path "' + mk[k] + '" must stay inside your project folder.', 'Use a short path such as "marker/marker.patt": no web addresses, no leading slash, no "..".');
          else if (options.fileExists && !options.fileExists(mk[k])) (k === 'pattern' ? err : warn)('marker.' + k, 'The file "' + mk[k] + '" was not found.', 'Check the spelling and that the file is inside your project folder.');
        });
      }
    }
    // ---- scene / preview / ui ----
    if (config.scene !== undefined) {
      if (!isObj(config.scene)) err('scene', 'scene must be an object like { "scale": 0.2 }.');
      else {
        var sc = config.scene;
        Object.keys(sc).forEach(function (k) { if (['scale', 'rotation', 'offset'].indexOf(k) < 0) warn('scene.' + k, 'Unknown scene setting "' + k + '".' + didYouMean(k, ['scale', 'rotation', 'offset'])); });
        if (sc.scale !== undefined && (!isNum(sc.scale) || sc.scale <= 0)) err('scene.scale', 'scene.scale must be a number above 0. It is how large one scene metre looks in real life (0.2 = 20 cm).');
        if (sc.rotation !== undefined && !isVec3(sc.rotation)) err('scene.rotation', 'scene.rotation must be three numbers in degrees, like [0, 90, 0].');
        if (sc.offset !== undefined && !isVec3(sc.offset)) err('scene.offset', 'scene.offset must be three numbers, like [0, 0, 0].');
      }
    }
    if (config.preview !== undefined) {
      if (!isObj(config.preview)) err('preview', 'preview must be an object.');
      else {
        var pv = config.preview;
        if (pv.background !== undefined && !isColor(pv.background)) err('preview.background', colorProblem('preview.background', config.preview.background));
        if (pv.cameraDistance !== undefined && (!isNum(pv.cameraDistance) || pv.cameraDistance <= 0)) err('preview.cameraDistance', 'preview.cameraDistance must be a number above 0.');
        if (pv.target !== undefined && !isVec3(pv.target)) err('preview.target', 'preview.target must be three numbers like [0, 0.2, 0].');
      }
    }
    if (config.ui !== undefined && !isObj(config.ui)) err('ui', 'ui must be an object.');
    if (isObj(config.ui) && config.ui.accentColor !== undefined && !isColor(config.ui.accentColor)) err('ui.accentColor', colorProblem('ui.accentColor', config.ui.accentColor));

    // ---- variables ----
    var variables = {};
    if (config.variables !== undefined) {
      if (!isObj(config.variables)) err('variables', 'variables must be an object like { "score": 0 }.');
      else Object.keys(config.variables).forEach(function (k) {
        var v = config.variables[k];
        if (!ID_RE.test(k)) err('variables.' + k, 'The variable name "' + k + '" must start with a letter and use only letters, numbers, - and _.');
        if (!(isNum(v) || typeof v === 'string' || typeof v === 'boolean')) err('variables.' + k, 'The starting value of "' + k + '" must be a number, text or true/false.');
        variables[k] = true;
      });
    }

    // ---- sounds ----
    var sounds = {};
    if (config.sounds !== undefined) {
      if (!isObj(config.sounds)) err('sounds', 'sounds must be an object like { "chime": { "src": "assets/chime.mp3" } }.');
      else Object.keys(config.sounds).forEach(function (k) {
        var s = config.sounds[k], p = 'sounds.' + k;
        if (!ID_RE.test(k)) err(p, 'The sound name "' + k + '" must start with a letter and use only letters, numbers, - and _.');
        sounds[k] = true;
        if (!isObj(s) || typeof s.src !== 'string') { err(p, 'Sound "' + k + '" needs a file, like { "src": "assets/' + k + '.mp3" }.'); return; }
        if (unsafePath(s.src)) err(p + '.src', 'The file path "' + s.src + '" must stay inside your project folder.', 'Use a short path such as "assets/chime.mp3": no web addresses, no leading slash, no "..".');
        if (!AUDIO_EXT.test(s.src)) warn(p + '.src', '"' + s.src + '" does not look like an audio file (use .mp3, .ogg, .wav or .m4a).');
        if (options.fileExists && !options.fileExists(s.src)) err(p + '.src', 'The sound file "' + s.src + '" was not found.', 'Check the spelling and that the file is in your project folder.');
        if (s.volume !== undefined && (!isNum(s.volume) || s.volume < 0 || s.volume > 1)) err(p + '.volume', 'volume must be between 0 (silent) and 1 (full).');
        if (s.caption !== undefined && typeof s.caption !== 'string') err(p + '.caption', 'caption must be text.');
        if (s.loop !== undefined && typeof s.loop !== 'boolean') err(p + '.loop', 'loop must be true or false.');
      });
    }

    // ---- scenes ----
    var scenes = {}, sceneList = [];
    if (config.scenes !== undefined) {
      if (!Array.isArray(config.scenes)) err('scenes', 'scenes must be a list, like [ { "id": "intro" }, { "id": "finale" } ].');
      else config.scenes.forEach(function (s, i) {
        var p = 'scenes[' + i + ']';
        if (!isObj(s) || typeof s.id !== 'string') { err(p, 'Each scene needs an "id", for example { "id": "intro" }.'); return; }
        if (!ID_RE.test(s.id)) err(p + '.id', 'The scene id "' + s.id + '" must start with a letter and use only letters, numbers, - and _.');
        if (scenes[s.id]) err(p + '.id', 'Two scenes share the id "' + s.id + '". Every scene id must be unique.');
        scenes[s.id] = true; sceneList.push(s.id);
      });
    }
    if (config.startScene !== undefined && !scenes[config.startScene]) err('startScene', 'startScene "' + config.startScene + '" is not one of your scenes.' + didYouMean(config.startScene, sceneList));

    // ---- objects (first pass: ids) ----
    var objects = {}, objectList = [];
    if (!Array.isArray(config.objects) || config.objects.length === 0) {
      if (config.objects !== undefined && !Array.isArray(config.objects)) err('objects', 'objects must be a list: "objects": [ { ... }, { ... } ].');
      else warn('objects', 'Your experience has no objects yet, so nothing will appear.', 'Add at least one object. See examples/hello-openar.');
    } else config.objects.forEach(function (o, i) {
      if (isObj(o) && typeof o.id === 'string') {
        if (objects[o.id]) err('objects[' + i + '].id', 'Two objects share the id "' + o.id + '". Every object id must be unique.', 'Rename one of them.');
        objects[o.id] = o; objectList.push(o.id);
      }
    });

    // ---- helpers that need the lists above ----
    function checkVec(path, v, what, optional) {
      if (v === undefined) return;
      if (!isVec3(v)) err(path, what + ' must be three numbers in square brackets, like [0, 0.1, 0].');
    }
    function checkRef(path, kind, value) {
      if (typeof value !== 'string') { err(path, 'This must be the name (id) of a ' + kind + ', written in quotes.'); return; }
      var list = kind === 'object' ? objectList : kind === 'sound' ? Object.keys(sounds) : kind === 'scene' ? sceneList : Object.keys(variables);
      var table = kind === 'object' ? objects : kind === 'sound' ? sounds : kind === 'scene' ? scenes : variables;
      if (!table[value]) {
        var extra = kind === 'variable' ? ' Add it to "variables" first, for example "variables": { "' + value + '": 0 }.' : '';
        err(path, 'There is no ' + kind + ' called "' + value + '".' + didYouMean(value, list) + extra);
      }
    }
    function checkCondition(path, cond) {
      if (typeof cond === 'string') {
        var parsed = parseCondition(cond);
        if (!parsed) { err(path, 'I could not understand the condition "' + cond + '".', 'Write it like  "score >= 3"  or  "done == true". Use "and" / "or" to combine.'); return; }
        parsed.any.forEach(function (g) { g.forEach(function (c) { checkRef(path, 'variable', c.variable); }); });
        return;
      }
      if (!isObj(cond)) { err(path, 'A condition must be text like "score >= 3" or an object like { "variable": "score", "op": ">=", "value": 3 }.'); return; }
      var keys = Object.keys(cond);
      if (cond.all !== undefined || cond.any !== undefined) {
        ['all', 'any'].forEach(function (k) {
          if (cond[k] === undefined) return;
          if (!Array.isArray(cond[k])) err(path + '.' + k, '"' + k + '" must be a list of conditions.');
          else cond[k].forEach(function (c, i) { checkCondition(path + '.' + k + '[' + i + ']', c); });
        });
      } else if (cond.not !== undefined) checkCondition(path + '.not', cond.not);
      else if (cond.variable !== undefined) {
        checkRef(path + '.variable', 'variable', cond.variable);
        if (cond.op !== undefined && OPS.indexOf(cond.op) < 0) err(path + '.op', 'Unknown comparison "' + cond.op + '". Use one of ' + listWords(OPS) + '.');
        if (cond.value === undefined && cond.op !== undefined) err(path + '.value', 'This comparison needs a "value" to compare with.');
      } else if (cond.collected !== undefined) checkRef(path + '.collected', 'object', cond.collected);
      else if (cond.visible !== undefined) checkRef(path + '.visible', 'object', cond.visible);
      else if (cond.scene !== undefined) checkRef(path + '.scene', 'scene', cond.scene);
      else err(path, 'This condition is empty or unknown. Keys seen: ' + (keys.join(', ') || 'none') + '.', 'Use "variable", "collected", "visible", "scene", "all", "any" or "not".');
    }

    function checkActions(path, list, depth) {
      if (list === undefined) return;
      if (!Array.isArray(list)) { err(path, 'This must be a list of actions in square brackets, like [ { "do": "hide", "target": "box" } ].'); return; }
      if (depth > 6) { err(path, 'Actions are nested too deeply.'); return; }
      list.forEach(function (a, i) {
        var p = path + '[' + i + ']';
        if (!isObj(a)) { err(p, 'Each action must be an object like { "do": "show", "target": "box" }.'); return; }
        if (typeof a['do'] !== 'string') { err(p, 'This action is missing "do" (what should happen?).', 'Supported actions: ' + Object.keys(ACTIONS).join(', ') + '.'); return; }
        var spec = ACTIONS[a['do']];
        if (!spec) { err(p + '.do', 'The action "' + a['do'] + '" is not supported.' + didYouMean(a['do'], Object.keys(ACTIONS)), 'Supported actions: ' + Object.keys(ACTIONS).join(', ') + '.'); return; }
        var allowed = spec.req.concat(spec.opt, ['do']);
        Object.keys(a).forEach(function (k) {
          if (allowed.indexOf(k) < 0) warn(p + '.' + k, 'The action "' + a['do'] + '" does not use "' + k + '", so it is ignored.' + didYouMean(k, allowed));
        });
        spec.req.forEach(function (k) { if (a[k] === undefined) err(p, 'The "' + a['do'] + '" action needs "' + k + '".'); });
        if (spec.oneOf && a.to === undefined && a.by === undefined) err(p, 'The "' + a['do'] + '" action needs either "to" (go to this value) or "by" (change by this amount).');
        if (spec.refs) Object.keys(spec.refs).forEach(function (k) { if (a[k] !== undefined) checkRef(p + '.' + k, spec.refs[k], a[k]); });
        ['to', 'by'].forEach(function (k) { if (a[k] !== undefined && !(a['do'] === 'scale' && isNum(a[k]))) checkVec(p + '.' + k, a[k], '\"' + k + '\"'); });
        if (a.seconds !== undefined && (!isNum(a.seconds) || a.seconds < 0)) err(p + '.seconds', '"seconds" must be a number of seconds, 0 or more.');
        if (a.hop !== undefined && !isNum(a.hop)) err(p + '.hop', '"hop" must be a number (metres of arc height).');
        if (a.ease !== undefined && EASES.indexOf(a.ease) < 0) err(p + '.ease', 'Unknown ease "' + a.ease + '". Use one of ' + listWords(EASES) + '.');
        if (a.when !== undefined) checkCondition(p + '.when', a.when);
        if (a.text !== undefined && typeof a.text !== 'string') err(p + '.text', '"text" must be words in quotes.');
        if (typeof a.text === 'string') checkTemplate(p + '.text', a.text);
        if (a['do'] === 'wait' && isNum(a.seconds) && a.seconds > 60) warn(p + '.seconds', 'Waiting more than a minute is unusual.');
        if (a['do'] === 'add' || a['do'] === 'subtract') { if (a.value !== undefined && !isNum(a.value)) err(p + '.value', '"value" must be a number.'); }
        if (a['do'] === 'if') { checkActions(p + '.then', a.then, depth + 1); checkActions(p + '.else', a['else'], depth + 1); }
        else if (a.then !== undefined) checkActions(p + '.then', a.then, depth + 1);
        if (a.animation !== undefined && typeof a.animation !== 'string') err(p + '.animation', '"animation" must be the id of one of the object\'s animations.');
        else if (a.animation !== undefined && a.target && objects[a.target]) {
          var anims = animationList(objects[a.target]);
          if (!anims.some(function (x) { return x.id === a.animation; })) err(p + '.animation', 'The object "' + a.target + '" has no animation called "' + a.animation + '".' + didYouMean(a.animation, anims.map(function (x) { return x.id; })));
        }
      });
    }
    function checkTemplate(path, text) {
      var re = /\{([^{}]+)\}/g, m;
      while ((m = re.exec(text))) if (!variables[m[1]]) warn(path, 'The text uses {' + m[1] + '} but there is no variable with that name, so it will show as written.' + didYouMean(m[1], Object.keys(variables)));
    }
    function animationList(o) {
      var l = [];
      if (isObj(o.animation)) l.push(Object.assign({ id: o.animation.id || 'main' }, o.animation));
      if (Array.isArray(o.animations)) o.animations.forEach(function (a, i) { if (isObj(a)) l.push(Object.assign({}, a, { id: a.id || ('anim' + (i + 1)) })); });
      return l;
    }

    // which objects does some action show later? (used to avoid a needless warning)
    var shownLater = {};
    (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (isObj(x)) { if ((x['do'] === 'show' || x['do'] === 'toggle') && typeof x.target === 'string') shownLater[x.target] = true; Object.keys(x).forEach(function (k) { walk(x[k]); }); } })(config);

    // ---- objects (second pass: details) ----
    if (Array.isArray(config.objects)) config.objects.forEach(function (o, i) {
      var p = 'objects[' + i + ']';
      if (!isObj(o)) { err(p, 'Each object must be written like { "id": "box", "type": "shape", ... }.'); return; }
      if (typeof o.id !== 'string' || !o.id) { err(p, 'This object needs an "id", a short unique name such as "gift1".'); return; }
      if (!ID_RE.test(o.id)) err(p + '.id', 'The id "' + o.id + '" must start with a letter and use only letters, numbers, - and _ (no spaces).');
      Object.keys(o).forEach(function (k) { if (OBJECT_KEYS.indexOf(k) < 0) warn(p + '.' + k, 'Unknown object setting "' + k + '" on "' + o.id + '". It will be ignored.' + didYouMean(k, OBJECT_KEYS)); });
      var type = o.type;
      if (type === undefined) type = o.src ? (MODEL_EXT.test(o.src) ? 'model' : IMAGE_EXT.test(o.src) ? 'image' : undefined) : (o.text ? 'text' : o.shape ? 'shape' : undefined);
      if (type === undefined) err(p, 'I cannot tell what "' + o.id + '" is.', 'Give it a "type": one of ' + listWords(OBJECT_TYPES) + '.');
      else if (OBJECT_TYPES.indexOf(type) < 0) err(p + '.type', 'Unsupported object type "' + type + '".' + didYouMean(type, OBJECT_TYPES), 'Use one of ' + listWords(OBJECT_TYPES) + '.');
      if (type === 'model' || type === 'image') {
        if (typeof o.src !== 'string') err(p, 'The ' + type + ' "' + o.id + '" needs a file: "src": "assets/' + (type === 'model' ? 'thing.glb' : 'picture.png') + '".');
        else {
          if (unsafePath(o.src)) err(p + '.src', 'The file path "' + o.src + '" must stay inside your project folder.', 'Use a short path such as "assets/thing.glb": no web addresses, no leading slash, no "..".');
          if (type === 'model' && !MODEL_EXT.test(o.src)) err(p + '.src', 'Models must be .glb or .gltf files, but "' + o.src + '" is not.');
          if (type === 'image' && !IMAGE_EXT.test(o.src)) err(p + '.src', 'Images must be .png, .jpg, .gif, .webp or .svg files, but "' + o.src + '" is not.');
          if (options.fileExists && !options.fileExists(o.src)) err(p + '.src', 'The file "' + o.src + '" for "' + o.id + '" was not found.', 'Check the spelling (capital letters matter on web servers) and that the file is inside your project folder.');
        }
      }
      if (type === 'text') {
        if (typeof o.text !== 'string' || !o.text) err(p, 'The text object "' + o.id + '" needs "text": "Words to show".');
        else checkTemplate(p + '.text', o.text);
      }
      if (type === 'shape' && o.shape !== undefined && SHAPES.indexOf(o.shape) < 0) err(p + '.shape', 'Unknown shape "' + o.shape + '".' + didYouMean(o.shape, SHAPES), 'Use one of ' + listWords(SHAPES) + '.');
      ['color', 'textColor', 'background'].forEach(function (k) { if (o[k] !== undefined && !isColor(o[k])) err(p + '.' + k, colorProblem(k, o[k])); });
      checkVec(p + '.position', o.position, 'position');
      checkVec(p + '.rotation', o.rotation, 'rotation (degrees)');
      if (o.scale !== undefined && !isNum(o.scale) && !isVec3(o.scale)) err(p + '.scale', 'scale must be one number (like 2) or three numbers (like [1, 2, 1]).');
      if (isNum(o.scale) && o.scale <= 0) err(p + '.scale', 'scale must be above 0. To hide an object use "visible": false.');
      if (Array.isArray(o.scale) && o.scale.some(function (n) { return n === 0; })) warn(p + '.scale', 'A scale of 0 makes the object invisible.');
      ['width', 'height', 'depth', 'radius', 'fit', 'tapRadius', 'fontSize'].forEach(function (k) { if (o[k] !== undefined && (!isNum(o[k]) || o[k] <= 0)) err(p + '.' + k, k + ' must be a number above 0.'); });
      if (o.opacity !== undefined && (!isNum(o.opacity) || o.opacity < 0 || o.opacity > 1)) err(p + '.opacity', 'opacity must be between 0 and 1.');
      if (o.clip !== undefined) {
        if (typeof o.clip !== 'string' || !o.clip.trim()) err(p + '.clip', '"clip" must be "all" or the name of one of the model\'s built-in animation clips, in quotes.');
        else if (type !== undefined && type !== 'model') warn(p + '.clip', '"clip" only works on 3D models, so it is ignored on "' + o.id + '".');
      }
      if (o.clipSpeed !== undefined) {
        if (!isNum(o.clipSpeed) || o.clipSpeed <= 0) err(p + '.clipSpeed', '"clipSpeed" must be a number above 0 (1 is normal speed).');
        else if (o.clip === undefined) warn(p + '.clipSpeed', '"clipSpeed" does nothing without "clip".');
      }
      if (o.visible !== undefined && typeof o.visible !== 'boolean') err(p + '.visible', '"visible" must be true or false (no quotes).');
      if (o.once !== undefined && typeof o.once !== 'boolean') err(p + '.once', '"once" must be true or false (no quotes).');
      if (o.cooldown !== undefined && (!isNum(o.cooldown) || o.cooldown < 0)) err(p + '.cooldown', '"cooldown" must be a number of seconds, 0 or more.');
      if (o.scenes !== undefined) {
        if (!Array.isArray(o.scenes)) err(p + '.scenes', '"scenes" must be a list of scene ids, like ["intro", "finale"].');
        else o.scenes.forEach(function (s, j) { checkRef(p + '.scenes[' + j + ']', 'scene', s); });
      }
      if (o.tapWhen !== undefined) checkCondition(p + '.tapWhen', o.tapWhen);
      if (o.onTap !== undefined) {
        checkActions(p + '.onTap', o.onTap, 0);
        if (o.visible === false && !o.scenes && !shownLater[o.id]) warn(p + '.onTap', '"' + o.id + '" starts hidden, so it cannot be tapped until something shows it.');
        if (!o.label && type !== 'text') warn(p + '.label', '"' + o.id + '" can be tapped but has no "label". Labels are used by the accessible controls list and screen readers.', 'Add  "label": "Describe what tapping does"');
      }
      // animations
      var seen = {};
      animationList(o).forEach(function (a, j) {
        var ap = o.animations ? p + '.animations[' + j + ']' : p + '.animation';
        if (seen[a.id]) err(ap + '.id', 'Two animations on "' + o.id + '" share the id "' + a.id + '".');
        seen[a.id] = true;
        if (ANIM_TYPES.indexOf(a.type) < 0) { err(ap + '.type', 'Unsupported animation type "' + a.type + '".' + didYouMean(a.type, ANIM_TYPES), 'Use one of ' + listWords(ANIM_TYPES) + '.'); return; }
        var okKeys = { spin: ['axis', 'degreesPerSecond'], bob: ['height', 'seconds'], pulse: ['amount', 'seconds'], orbit: ['radius', 'seconds', 'height'], tween: ['property', 'from', 'to', 'seconds', 'loop', 'yoyo', 'ease'] }[a.type].concat(['id', 'type', 'autoplay', 'delay']);
        Object.keys(a).forEach(function (k) { if (okKeys.indexOf(k) < 0) warn(ap + '.' + k, 'The "' + a.type + '" animation does not use "' + k + '".' + didYouMean(k, okKeys)); });
        if (a.seconds !== undefined && (!isNum(a.seconds) || a.seconds <= 0)) err(ap + '.seconds', '"seconds" must be a number above 0.');
        if (a.axis !== undefined && ['x', 'y', 'z'].indexOf(a.axis) < 0) err(ap + '.axis', '"axis" must be "x", "y" or "z".');
        if (a.degreesPerSecond !== undefined && !isNum(a.degreesPerSecond)) err(ap + '.degreesPerSecond', '"degreesPerSecond" must be a number.');
        if (a.type === 'tween') {
          if (['position', 'rotation', 'scale'].indexOf(a.property) < 0) err(ap + '.property', 'A tween animation needs "property": "position", "rotation" or "scale".');
          if (a.to === undefined) err(ap, 'A tween animation needs "to" (where it ends).');
          if (a.property === 'scale') { [a.from, a.to].forEach(function (v) { if (v !== undefined && !isNum(v) && !isVec3(v)) err(ap, 'For scale, "from" and "to" are one number or three numbers.'); }); }
          else { checkVec(ap + '.from', a.from, '"from"'); checkVec(ap + '.to', a.to, '"to"'); }
          if (a.ease !== undefined && EASES.indexOf(a.ease) < 0) err(ap + '.ease', 'Unknown ease "' + a.ease + '".');
        }
        if (a.autoplay !== undefined && typeof a.autoplay !== 'boolean') err(ap + '.autoplay', '"autoplay" must be true or false.');
      });
      if (o.animation !== undefined && !isObj(o.animation)) err(p + '.animation', '"animation" must be an object like { "type": "spin" }. For several animations use "animations": [ ... ].');
    });

    // ---- rules and triggers ----
    if (config.rules !== undefined) {
      if (!Array.isArray(config.rules)) err('rules', 'rules must be a list.');
      else config.rules.forEach(function (r, i) {
        var p = 'rules[' + i + ']';
        if (!isObj(r)) { err(p, 'Each rule must be an object like { "when": "score >= 3", "do": [ ... ] }.'); return; }
        Object.keys(r).forEach(function (k) { if (['when', 'do', 'once', 'id'].indexOf(k) < 0) warn(p + '.' + k, 'Unknown rule setting "' + k + '".' + didYouMean(k, ['when', 'do', 'once'])); });
        if (r.when === undefined) err(p, 'A rule needs "when" (the condition that triggers it).'); else checkCondition(p + '.when', r.when);
        if (r['do'] === undefined) err(p, 'A rule needs "do" (the list of actions to run).'); else checkActions(p + '.do', r['do'], 0);
        if (r.once !== undefined && typeof r.once !== 'boolean') err(p + '.once', '"once" must be true or false.');
      });
    }
    ['onStart', 'onMarkerFound', 'onReset'].forEach(function (k) { checkActions(k, config[k], 0); });
    // urlVariables: which variables the web address may set at the start (for example ?season=winter)
    if (config.urlVariables !== undefined) {
      var uvs = config.urlVariables, URL_RESERVED = ['mode', 'config', 'debug', 'nocam', 'v'];
      if (!isObj(uvs)) err('urlVariables', 'urlVariables must be an object like { "season": ["spring", "summer"] }.');
      else Object.keys(uvs).forEach(function (name) {
        var up = 'urlVariables.' + name, list = uvs[name], declared = isObj(config.variables) && Object.prototype.hasOwnProperty.call(config.variables, name);
        if (URL_RESERVED.indexOf(name) >= 0) err(up, 'The address word "' + name + '" is already used by OpenAR.', 'Choose another name.');
        else if (!declared) err(up, '"' + name + '" must also be listed under variables. Its value there is used when the address does not set it.');
        if (!Array.isArray(list) || !list.length || list.length > 20 || list.some(function (x) { return typeof x !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}$/.test(x); })) err(up, 'Give 1 to 20 allowed values as short words in quotes, like ["spring", "summer"].');
        else if (declared && typeof config.variables[name] === 'string' && list.indexOf(config.variables[name]) < 0) warn(up, 'The starting value "' + config.variables[name] + '" of the variable "' + name + '" is not in this list of allowed values.');
      });
    }
    if (Array.isArray(config.scenes)) config.scenes.forEach(function (s, i) {
      if (!isObj(s)) return;
      Object.keys(s).forEach(function (k) { if (['id', 'title', 'message', 'onEnter'].indexOf(k) < 0) warn('scenes[' + i + '].' + k, 'Unknown scene setting "' + k + '".' + didYouMean(k, ['id', 'title', 'message', 'onEnter'])); });
      checkActions('scenes[' + i + '].onEnter', s.onEnter, 0);
    });

    return finish();
    function finish() { return { ok: errors.length === 0, errors: errors, warnings: warnings }; }
  }

  function format(result) {
    var lines = [];
    result.errors.forEach(function (e) { lines.push('ERROR   ' + e.path + ': ' + e.message + (e.hint ? '\n          Tip: ' + e.hint : '')); });
    result.warnings.forEach(function (e) { lines.push('WARNING ' + e.path + ': ' + e.message + (e.hint ? '\n          Tip: ' + e.hint : '')); });
    lines.push(result.ok ? 'OK: no errors found' + (result.warnings.length ? ' (' + result.warnings.length + ' warning' + (result.warnings.length > 1 ? 's' : '') + ').' : '.') : 'Found ' + result.errors.length + ' error' + (result.errors.length > 1 ? 's' : '') + ' and ' + result.warnings.length + ' warning' + (result.warnings.length === 1 ? '' : 's') + '.');
    return lines.join('\n');
  }

  return { validate: validate, format: format, parseCondition: parseCondition, ACTIONS: ACTIONS, ANIM_TYPES: ANIM_TYPES, OBJECT_TYPES: OBJECT_TYPES, SHAPES: SHAPES, EASES: EASES };
});
