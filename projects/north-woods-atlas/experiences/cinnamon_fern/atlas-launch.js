/*
 * Track Changes: reads the extra words the North Woods Atlas puts in a launch link.
 * This file belongs to the experience, not to the OpenAR engine. It never moves the page anywhere by itself.
 *
 *   experience  must be "track_changes". Any other value is ignored (the page still opens Track Changes).
 *   poi         a short id (letters, numbers, - and _, at most 64). Only kept in window.AtlasLaunch.poi for the Atlas to read. Not shown, not sent.
 *   return      where the "Back to the North Woods Atlas" link on the start screen points. Used only when it passes every check below.
 *               The page is never sent there automatically. A refused value is dropped silently.
 *   season      handled by OpenAR itself (urlVariables in experience.json), not here.
 *
 * A return address passes only if all of these are true:
 *   - at most 500 characters, no backslash, no control characters, no spaces
 *   - it is a path or an http/https address on THIS site (same origin: same scheme, host and port)
 *   - no user name or password
 *   - its path is inside the Atlas folder, found by cutting this page's path at "experiences/"
 *     (for .../north-woods-atlas/experiences/track_changes/ that is .../north-woods-atlas/)
 * The link opens in the same tab, with rel="noopener".
 */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var out = { experience: 'track_changes', poi: null, returnUrl: null, ignored: [] };
  window.AtlasLaunch = out;

  var exp = q.get('experience');
  if (exp !== null && exp !== 'track_changes') out.ignored.push('experience');

  var poi = q.get('poi');
  if (poi !== null) { if (/^[A-Za-z0-9_-]{1,64}$/.test(poi)) out.poi = poi; else out.ignored.push('poi'); }

  function atlasBase() { var m = /^(.*\/)experiences\/[^\/]+\/(?:[^\/]*)$/.exec(location.pathname); return m ? m[1] : '/'; }
  function checkReturn(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 500 || /[\\\s\u0000-\u001f\u007f]/.test(raw)) return null;
    if (/^\/\//.test(raw)) return null;
    var u; try { u = new URL(raw, location.href); } catch (e) { return null; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.origin !== location.origin || u.username || u.password) return null;
    if (u.pathname.indexOf(atlasBase()) !== 0) return null;
    return u.pathname + u.search + u.hash;
  }
  var ret = q.get('return');
  if (ret !== null) { var ok = checkReturn(ret); if (ok) out.returnUrl = ok; else out.ignored.push('return'); }
  out.check = checkReturn;

  if (out.returnUrl) {
    var added = false;
    var addLink = function () {
      var start = document.getElementById('oa-start');
      if (!start || added) return;
      added = true;
      var p = document.createElement('p'); p.className = 'oa-small';
      var a = document.createElement('a'); a.id = 'atlas-return'; a.href = out.returnUrl; a.rel = 'noopener'; a.textContent = 'Back to the North Woods Atlas';
      p.appendChild(a); start.appendChild(p);
    };
    new MutationObserver(addLink).observe(document.documentElement, { childList: true, subtree: true });
    addLink();
  }
})();
