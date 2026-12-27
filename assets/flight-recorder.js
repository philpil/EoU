/* ================================================================
   V3.2.3 FLIGHT RECORDER — diagnostic only, no gameplay effect.
   Phil's iPhone kills the page at/near Crosshaven but produces no
   JetsamEvent, and the desktop harness cannot reproduce an iOS
   process kill. So the game records its own state every ~2 s while
   in the world, persists it to localStorage (OUTSIDE the page's
   memory, under its OWN key — the save/settings keys are never
   touched), and on the next boot surfaces the final pre-crash
   samples on the campsite screen if the previous session ended
   without a clean-exit marker.

   Crash signature: a stored session whose cleanShutdown flag was
   never set (a process kill fires neither pagehide nor
   visibilitychange→hidden) and whose last heartbeat is <15 min old.

   Everything is defensive: every lookup is lazy + try/catch, the
   recorder must never throw into the game, and its only recurring
   cost is one small JSON write every ~2 s while in the world.
   ================================================================ */
(function(){
'use strict';
var KEY = 'echoes-of-unity-flightrec-v1';
var BUILD = '3.2.9'; /* fallback only — see the VERSION.txt fetch below */
var MAX_SAMPLES = 30, MAX_EVENTS = 20, STALE_MS = 15 * 60 * 1000;
var TICK_MS = 2000;

function now(){ return Date.now(); }
function store(){
  try { return window.localStorage || null; } catch(e){ return null; }
}
function readPrev(){
  var ls = store(); if(!ls) return null;
  try {
    var raw = ls.getItem(KEY);
    if(!raw) return null;
    var o = JSON.parse(raw);
    return (o && typeof o === 'object') ? o : null;
  } catch(e){ return null; }
}
function persist(){
  var ls = store(); if(!ls) return;
  try { ls.setItem(KEY, JSON.stringify(session)); } catch(e){ /* quota/private mode: go silent */ }
}
function call(fn){
  try { return (typeof fn === 'function') ? fn() : null; } catch(e){ return null; }
}
function glob(name){
  try { return window[name]; } catch(e){ return undefined; }
}

/* ---------- previous-session crash check (before rotating) ---------- */
var prev = readPrev();
var prevCrashed = !!(prev && prev.cleanShutdown !== true &&
                     typeof prev.lastBeat === 'number' &&
                     (now() - prev.lastBeat) < STALE_MS);

/* ---------- new session ---------- */
var session = {
  v: 1, build: BUILD, startedAt: now(), lastBeat: now(),
  cleanShutdown: false,
  header: { ua: '', preset: null },
  samples: [], events: []
};
try { session.header.ua = String(navigator.userAgent || '').slice(0, 140); } catch(e){}
persist(); // rotate storage immediately: this session is now the stored one

/* V3.2.5: derive the build stamp from the shipped VERSION.txt so
   it can never drift from the build again — catch 3's panel read
   "Build 3.2.3" while running V3.2.4 code because the hardcoded
   constant wasn't bumped in that push. The fetch resolves within
   milliseconds of boot and every sample re-persists the session,
   so the stored stamp is corrected long before any crash panel
   could be rendered from it. */
try {
  fetch('versions/VERSION.txt', { cache: 'no-store' }).then(function(r){
    return r.ok ? r.text() : null;
  }).then(function(t){
    if(!t) return;
    var v = String(t).trim();
    if(/^[0-9]+\.[0-9]+\.[0-9]+$/.test(v)){ BUILD = v; session.build = v; persist(); }
  }).catch(function(){});
} catch(e){}

function pushEvent(type, extra){
  try {
    var ev = { type: type, t: now(), up: Math.round((now() - session.startedAt) / 1000) };
    if(extra) for(var k in extra) ev[k] = extra[k];
    session.events.push(ev);
    if(session.events.length > MAX_EVENTS) session.events.splice(0, session.events.length - MAX_EVENTS);
    session.lastBeat = now();
    persist();
  } catch(e){}
}

/* ---------- clean-exit marker ---------- */
function markClean(){
  try { session.cleanShutdown = true; session.lastBeat = now(); persist(); } catch(e){}
}
function markAlive(){
  try { if(session.cleanShutdown){ session.cleanShutdown = false; persist(); } } catch(e){}
}
try {
  window.addEventListener('pagehide', markClean);
  document.addEventListener('visibilitychange', function(){
    if(document.hidden) markClean(); else markAlive();
  });
} catch(e){}

/* ---------- sampling ---------- */
var wasInWorld = false, lastPreset = null, prevKinLoaded = null, prevHumLoaded = null;
var ctxHooked = false;
/* V3.2.18: upload-burst attribution state (see takeSample). */
var prevUpMB = null, lastSamplePerf = 0, lastSampleT = 0;

function inWorld(){
  try {
    return !!(glob('worldBuilt') && typeof playerMesh !== 'undefined' && playerMesh);
  } catch(e){ return false; }
}
function diffNew(prevArr, curArr){
  if(!prevArr || !curArr) return null;
  var seen = {}, out = [];
  for(var i = 0; i < prevArr.length; i++) seen[prevArr[i]] = 1;
  for(var j = 0; j < curArr.length; j++) if(!seen[curArr[j]]) out.push(curArr[j]);
  return out;
}
function takeSample(){
  var s = { t: now(), up: Math.round((now() - session.startedAt) / 1000) };
  var pm = null;
  try { pm = (typeof playerMesh !== 'undefined') ? playerMesh : null; } catch(e){}
  if(pm && pm.position){
    s.x = +pm.position.x.toFixed(1); s.z = +pm.position.z.toFixed(1);
    s.area = null;
    try {
      if(Math.hypot(s.x, s.z - 16) < 130) s.area = 'Crosshaven';
      else if(typeof regionAt === 'function'){
        var r = regionAt(s.x, s.z);
        if(r && r.name) s.area = r.name;
      }
    } catch(e){}
  }
  var perf = call(function(){ return window.__perfAudit(); });
  if(perf){
    s.fps = perf.fps; s.avgMs = perf.frameAvgMs; s.p95Ms = perf.frameP95Ms;
    s.calls = perf.calls; s.tris = perf.triangles; s.tex = perf.textures;
    s.geo = perf.geometries; s.mesh = perf.meshes; s.skin = perf.skinned;
    s.cast = perf.shadowCasters; s.quality = perf.quality || null;
    s.pr = perf.pixelRatio; s.heapMB = perf.heapMB; // null on Safari — recorded as-is
    if(s.quality){
      if(!session.header.preset) session.header.preset = s.quality;
      if(lastPreset && s.quality !== lastPreset)
        pushEvent('preset-change', { from: lastPreset, to: s.quality });
      lastPreset = s.quality;
    }
  }
  var ta = call(function(){ return window.__tailorAudit(); });
  if(ta) s.tailor = { castOn: ta.castOn, managed: ta.managedMeshes, sweptOnce: !!ta.sweptOnce };
  var kx = call(function(){ return window.__ktx2Audit(); });
  if(kx) s.ktx2 = { state: kx.state, transcoded: kx.transcoded, failed: kx.failed, pending: kx.pending, capped: kx.cappedTextures };
  var q = call(function(){ return window.__glbQueueAudit(); });
  if(q) s.queue = { queued: q.queued, fetchInFlight: q.fetchInFlight, fetchWaiters: q.fetchWaiters, fetchOverflow: q.fetchOverflow, dropped: q.dropped || 0, broken: !!q.queueBroken, gov: q.gov || null };
  /* V3.2.18: upload-burst attribution. Catch 14 died ~6 s after a
     +37 MB upload step whose contents the recorder could not
     name. Now, when GPU uploads jump by more than 8 MB between
     consecutive samples, sculpt.js is asked (__upBurstInfo) which
     textures the census counted in that window, how much was the
     pre-warmer vs first-render binds, and the five largest are
     stored as an 'upload-burst' event for the crash panel.
     Cheap: the check is two number reads per sample; the
     attribution call happens only on burst samples. */
  var perfNow = 0;
  try { perfNow = performance.now(); } catch(e){}
  if(s.queue && s.queue.gov && s.queue.gov.upTotalMB != null){
    if(prevUpMB != null && lastSamplePerf){
      var dUp = s.queue.gov.upTotalMB - prevUpMB;
      if(dUp > 8){
        var bi = call(function(){ return window.__upBurstInfo(lastSamplePerf); });
        var det = '+' + dUp.toFixed(1) + 'MB in ~' + Math.max(1, Math.round((now() - lastSampleT) / 1000)) + 's';
        if(bi){
          det += ' · census ' + bi.totalMB + 'MB/' + bi.count + 'tex · warmer ' + bi.warmerMB + 'MB · binds ' + bi.bindMB + 'MB';
          if(bi.top && bi.top.length){
            det += ' · top: ' + bi.top.map(function(x){
              return x.cls + (x.tag ? ':' + String(x.tag).slice(-24) : '') + ' ' + x.mb + 'MB' + (x.w ? ' ' + x.w + 'x' + x.h : '');
            }).join(', ');
          }
        }
        pushEvent('upload-burst', { detail: det });
      }
    }
    prevUpMB = s.queue.gov.upTotalMB;
  }
  if(perfNow) lastSamplePerf = perfNow;
  lastSampleT = now();
  var kin = call(function(){ return window.__v4KinariAudit(); });
  var kinLod = call(function(){ return window.__v4KinariLodAudit(); });
  if(kin){
    s.kin = { loaded: (kin.templatesLoaded || []).length, failed: (kin.templatesFailed || []).length,
              swapped: kinLod ? kinLod.swapped : null, instances: kinLod ? kinLod.instances : null };
  }
  var hum = call(function(){ return window.__v4HumanoidAudit(); });
  var humLod = call(function(){ return window.__v4HumanoidLodAudit(); });
  if(hum){
    s.hum = { loaded: (hum.templatesLoaded || []).length, failed: (hum.templatesFailed || []).length,
              swapped: humLod ? humLod.swapped : null, instances: humLod ? humLod.instances : null };
  }
  var newTpl = [];
  if(kin && kin.templatesLoaded){
    var dk = diffNew(prevKinLoaded, kin.templatesLoaded);
    if(dk) for(var a = 0; a < dk.length; a++) newTpl.push('kin:' + dk[a]);
    prevKinLoaded = kin.templatesLoaded.slice();
  }
  if(hum && hum.templatesLoaded){
    var dh = diffNew(prevHumLoaded, hum.templatesLoaded);
    if(dh) for(var b = 0; b < dh.length; b++) newTpl.push('hum:' + dh[b]);
    prevHumLoaded = hum.templatesLoaded.slice();
  }
  if(newTpl.length){ s.newTpl = newTpl.slice(0, 8); s.lastTpl = newTpl[newTpl.length - 1]; }
  session.samples.push(s);
  if(session.samples.length > MAX_SAMPLES) session.samples.splice(0, session.samples.length - MAX_SAMPLES);
  session.lastBeat = now();
  persist();
  return s;
}
function hookContextEvents(){
  if(ctxHooked) return;
  try {
    var r = glob('renderer');
    if(r && r.domElement && r.domElement.addEventListener){
      r.domElement.addEventListener('webglcontextlost', function(){ pushEvent('webglcontextlost'); });
      r.domElement.addEventListener('webglcontextrestored', function(){ pushEvent('webglcontextrestored'); });
      ctxHooked = true;
    }
  } catch(e){}
}
function tick(){
  try {
    hookContextEvents();
    var iw = inWorld();
    if(iw && !wasInWorld){ pushEvent('world-entry'); takeSample(); }
    else if(!iw && wasInWorld){ pushEvent('world-exit'); hidePanel(); }
    else if(iw){ takeSample(); }
    wasInWorld = iw;
  } catch(e){ /* the recorder never breaks the game */ }
}
try { setInterval(tick, TICK_MS); } catch(e){}

/* ---------- crash readout panel (campsite) ---------- */
var panelEl = null;
function hidePanel(){ if(panelEl && panelEl.parentNode) panelEl.parentNode.removeChild(panelEl); panelEl = null; }
function fmtSample(s){
  if(!s) return '(no samples)';
  function n(v){ return (v === null || v === undefined) ? '–' : v; }
  var parts = [
    'area ' + n(s.area) + ' @ ' + n(s.x) + ',' + n(s.z),
    'q ' + n(s.quality) + ' pr ' + n(s.pr),
    'fps ' + n(s.fps) + ' avg ' + n(s.avgMs) + 'ms p95 ' + n(s.p95Ms) + 'ms',
    'calls ' + n(s.calls) + ' tris ' + (s.tris != null ? (s.tris / 1e6).toFixed(2) + 'M' : '–') +
      ' tex ' + n(s.tex) + ' geo ' + n(s.geo) + ' mesh ' + n(s.mesh) + ' skin ' + n(s.skin) + ' cast ' + n(s.cast),
    'heap ' + (s.heapMB != null ? s.heapMB + 'MB' : 'null')
  ];
  if(s.tailor) parts.push('tailor castOn ' + n(s.tailor.castOn) + ' managed ' + n(s.tailor.managed) + ' swept ' + (s.tailor.sweptOnce ? 'yes' : 'no'));
  if(s.ktx2) parts.push('ktx2 ' + n(s.ktx2.state) + ' transcoded ' + n(s.ktx2.transcoded) + ' failed ' + n(s.ktx2.failed) + ' pending ' + n(s.ktx2.pending) + ' capped ' + n(s.ktx2.capped));
  if(s.queue) parts.push('queue queued ' + n(s.queue.queued) + ' fetchInFlight ' + n(s.queue.fetchInFlight) + ' waiters ' + n(s.queue.fetchWaiters) + ' overflow ' + n(s.queue.fetchOverflow) + ' dropped ' + n(s.queue.dropped) + (s.queue.broken ? ' BROKEN' : ''));
  if(s.queue && s.queue.gov) parts.push('gov tex ' + n(s.queue.gov.totalMB) + '/' + n(s.queue.gov.ceilTotalMB) + 'MB tpl ' + n(s.queue.gov.tplMB) + '/' + n(s.queue.gov.ceilTplMB) + ' scen ' + n(s.queue.gov.sceneryMB) + '/' + n(s.queue.gov.ceilSceneryMB) + ' gated ' + n(s.queue.gov.gatedWaits) + ' gatedJobs ' + n(s.queue.gov.gatedJobs) + ' evict ' + n(s.queue.gov.evictions) + ' rel ' + n(s.queue.gov.releasedMB) + 'MB' + (s.queue.gov.fastLane != null ? ' fast ' + n(s.queue.gov.fastLane) + ' (' + n(s.queue.gov.fastLaneMB) + 'MB)' : ''));
  /* V3.2.6: upload-time view — up = GPU-uploaded MB across all
     scene-material textures (scen = GLB scenery subset, oth =
     canvas/other textures), rate = MB uploaded in the last
     10 s, warm = not-yet-uploaded textures still pending. */
  if(s.queue && s.queue.gov && s.queue.gov.upTotalMB != null) parts.push('up ' + n(s.queue.gov.upTotalMB) + 'MB scen ' + n(s.queue.gov.upScenMB) + ' oth ' + n(s.queue.gov.upOtherMB) + ' rate10s ' + n(s.queue.gov.upRateMB) + 'MB warm ' + n(s.queue.gov.warmPending) + ' (' + n(s.queue.gov.warmPendingMB) + 'MB) warmed ' + n(s.queue.gov.warmedMB) + 'MB');
  if(s.kin) parts.push('kinari loaded ' + n(s.kin.loaded) + ' failed ' + n(s.kin.failed) + ' swapped ' + n(s.kin.swapped) + '/' + n(s.kin.instances));
  if(s.hum) parts.push('npc loaded ' + n(s.hum.loaded) + ' failed ' + n(s.hum.failed) + ' swapped ' + n(s.hum.swapped) + '/' + n(s.hum.instances));
  if(s.lastTpl) parts.push('last template ' + s.lastTpl);
  return parts.join('\n');
}
function fmtClock(t){
  try { var d = new Date(t); return d.toTimeString().slice(0, 8); } catch(e){ return ''; }
}
function showPanel(){
  try {
    if(!document.body || panelEl) return;
    var samples = prev.samples || [], events = prev.events || [];
    var last = samples.length ? samples[samples.length - 1] : null;
    var lines = [];
    lines.push('The previous session ended WITHOUT a clean shutdown — it was');
    lines.push('likely killed (crash / memory) at ' + (last ? fmtClock(last.t) : fmtClock(prev.lastBeat)) + '.');
    lines.push('Build ' + (prev.build || '?') + ' · started ' + fmtClock(prev.startedAt) +
               ' · ' + samples.length + ' samples kept.');
    lines.push('');
    lines.push('— FINAL SAMPLE —');
    lines.push(fmtSample(last));
    if(events.length){
      lines.push('');
      lines.push('— EVENTS —');
      for(var i = 0; i < events.length; i++){
        var ev = events[i];
        lines.push(fmtClock(ev.t) + '  ' + ev.type + (ev.from ? ' (' + ev.from + ' → ' + ev.to + ')' : '') + (ev.detail ? ' — ' + ev.detail : ''));
      }
    }
    if(samples.length > 1){
      lines.push('');
      lines.push('— LAST SAMPLES (oldest first) —');
      var tail = samples.slice(-10);
      for(var j = 0; j < tail.length; j++){
        var s = tail[j];
        lines.push(fmtClock(s.t) + '  ' + (s.area || '?') + '  fps ' + (s.fps == null ? '–' : s.fps) +
          '  tex ' + (s.tex == null ? '–' : s.tex) + '  skin ' + (s.skin == null ? '–' : s.skin) +
          '  cast ' + (s.cast == null ? '–' : s.cast) +
          (s.queue ? '  q+' + s.queue.queued + '/w' + s.queue.fetchWaiters + '/ov' + s.queue.fetchOverflow : '') +
          (s.queue && s.queue.gov ? '  gov' + s.queue.gov.totalMB + 'MB' : '') +
          (s.queue && s.queue.gov && s.queue.gov.upTotalMB != null ? '  up' + s.queue.gov.upTotalMB + 'MB' : '') +
          (s.lastTpl ? '  ' + s.lastTpl : ''));
      }
    }
    lines.push('');
    lines.push('Tap "Copy report" above and paste the report to Muse — or screenshot this panel and send it.');

    var el = document.createElement('div');
    el.id = 'flightRecPanel';
    el.setAttribute('style',
      'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:99999;' +
      'width:min(94vw,560px);max-height:82vh;overflow:auto;box-sizing:border-box;' +
      'background:rgba(10,18,32,.96);border:2px solid #c9a227;border-radius:10px;' +
      'color:#f3e9cf;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;' +
      'padding:12px 14px;box-shadow:0 8px 32px rgba(0,0,0,.6);');
    var reportText = lines.join('\n');
    var head = document.createElement('div');
    head.setAttribute('style', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;');
    var title = document.createElement('div');
    title.textContent = '⚠ Previous session crash report — flight recorder';
    title.setAttribute('style', 'color:#f2c96b;font-weight:bold;font-size:13px;font-family:inherit;');
    var btns = document.createElement('div');
    btns.setAttribute('style', 'display:flex;gap:6px;flex:none;margin-left:8px;');
    /* V3.2.8: Copy report button (Phil's request, 2026-12-23) — copies
       the EXACT reportText rendered below so Phil can paste it to
       Muse instead of screenshotting two phone screens. The
       clipboard call stays inside the tap handler (iOS Safari only
       grants clipboard access from a user gesture); older Safari
       falls back to a temporary textarea + execCommand('copy').
       Success/failure is always shown on the button — never silent. */
    var copyBtn = document.createElement('button');
    copyBtn.textContent = 'Copy report';
    copyBtn.setAttribute('style', 'background:#c9a227;color:#101828;border:0;border-radius:6px;padding:4px 10px;font:bold 12px inherit;cursor:pointer;');
    copyBtn.addEventListener('click', function(){
      var done = function(ok){
        copyBtn.textContent = ok ? 'Copied ✓' : 'Copy failed — screenshot instead';
        setTimeout(function(){ copyBtn.textContent = 'Copy report'; }, 2500);
      };
      var fallbackCopy = function(){
        try {
          var ta = document.createElement('textarea');
          ta.value = reportText;
          ta.setAttribute('readonly', '');
          ta.setAttribute('style', 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;');
          document.body.appendChild(ta);
          ta.select();
          try { ta.setSelectionRange(0, ta.value.length); } catch(e){}
          var ok = false;
          try { ok = document.execCommand('copy'); } catch(e){}
          document.body.removeChild(ta);
          done(!!ok);
        } catch(e){ done(false); }
      };
      try {
        if(navigator.clipboard && typeof navigator.clipboard.writeText === 'function'){
          navigator.clipboard.writeText(reportText).then(function(){ done(true); }, fallbackCopy);
        } else { fallbackCopy(); }
      } catch(e){ fallbackCopy(); }
    });
    var btn = document.createElement('button');
    btn.textContent = 'Dismiss ✕';
    btn.setAttribute('style', 'background:#c9a227;color:#101828;border:0;border-radius:6px;padding:4px 10px;font:bold 12px inherit;cursor:pointer;');
    btn.addEventListener('click', hidePanel);
    btns.appendChild(copyBtn); btns.appendChild(btn);
    head.appendChild(title); head.appendChild(btns);
    var body = document.createElement('pre');
    body.textContent = reportText;
    body.setAttribute('style', 'margin:0;white-space:pre-wrap;word-break:break-word;font:inherit;');
    el.appendChild(head); el.appendChild(body);
    document.body.appendChild(el);
    panelEl = el;
  } catch(e){}
}
if(prevCrashed){
  try { console.log('[FlightRec] previous session crash report (build ' + (prev.build || '?') + '):\n' + fmtSample(prev.samples && prev.samples.length ? prev.samples[prev.samples.length - 1] : null)); } catch(e){}
  try { console.log('[FlightRec] full previous session:', prev); } catch(e){}
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showPanel);
  else showPanel();
  // the campsite UI may build after this script runs — retry briefly
  var tries = 0;
  var iv = setInterval(function(){
    tries++;
    if(panelEl || tries > 15){ clearInterval(iv); return; }
    showPanel();
  }, 1000);
}
/* debug handle (read-only snapshot) */
try { window.__flightRec = function(){ return JSON.parse(JSON.stringify(session)); }; } catch(e){}
})();
