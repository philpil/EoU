
/* ============================================================
   THREE.JS WORLD — Continent 1: Crosshaven & the eight regions
   Decorative trees/rocks use InstancedMesh (a few draw calls for
   hundreds of objects); only sanctuaries, houses, NPCs, gather
   nodes, shards and shades are individual objects.
   ============================================================ */
var scene, camera, renderer, clock, animId=null, worldBuilt=false;
var playerMesh, kinariMesh, npcs=[], gatherNodes=[], shades=[], colliders=[], shardMeshes=[], sanctuaryCrystals=[], wildKinari=[], landmarks=[];
var keys={}, moveTarget=null, camYaw=Math.PI, camPitch=0.30, camDist=8.5; // V2.6.39: closer, lower follow camera (was pitch 0.42 / dist 13 — Phil: "I feel like a bird following my character")
// ---- Camera auto-follow: swing behind the direction of travel ----
// When the player walks/runs steadily, camYaw eases toward directly
// behind the character so the view faces the way they are moving and
// they don't have to drag the camera round by hand. It only engages
// after the travel direction has been steady for a moment AND no
// manual camera drag has happened recently (camHoldT, refreshed by
// the drag handler), so looking around — standing still or moving —
// is never fought; once the player keeps moving steadily after
// letting go, the camera eases back in behind them.
var camHoldT=0;          // seconds of manual-camera grace remaining
var camSteadyT=0;        // how long the travel direction has been steady
var camSteadyYaw=null;   // smoothed travel direction being tracked
function camAngleDiff(a, b){ var d=a-b; while(d>Math.PI) d-=Math.PI*2; while(d<-Math.PI) d+=Math.PI*2; return d; }
function updateCamFollow(dt, moving, travelYaw){
  if(typeof player!=='undefined' && player && player.settings && player.settings.cameraFollow===false){ camSteadyT=0; camSteadyYaw=null; return; }
  if(camHoldT>0) camHoldT=Math.max(0, camHoldT-dt);
  if(!moving){ camSteadyT=0; camSteadyYaw=null; return; }
  if(camSteadyYaw===null){ camSteadyYaw=travelYaw; camSteadyT=0; return; }
  var dd=camAngleDiff(travelYaw, camSteadyYaw);
  if(Math.abs(dd)>0.45){ camSteadyYaw=travelYaw; camSteadyT=0; return; } // sharp turn — re-settle before aligning
  camSteadyYaw+=dd*Math.min(1, dt*6);
  camSteadyT+=dt;
  if(camHoldT>0 || camSteadyT<0.35) return; // respect recent manual look; require steady travel
  var diff=camAngleDiff(camSteadyYaw+Math.PI, camYaw); // camera belongs opposite the travel direction
  if(Math.abs(diff)<0.01) return;
  camYaw+=diff*Math.min(1, dt*2.4); // gentle swing — most of the way round in about a second
}
var LABEL_SPRITES=[]; // every floating 3D label — rescaled/faded per frame by camera distance (see updateLabels)
var joyVec={x:0,y:0};
var sprintToggle=false; // phone sprint toggle — tap the SPRINT button once, no holding
function setSprintToggle(on, silent){
  sprintToggle=!!on;
  var b=byId('sprintBtn');
  if(b){ b.classList.toggle('on', sprintToggle); b.setAttribute('aria-pressed', sprintToggle?'true':'false'); }
  var s=byId('sprintState'); if(s) s.textContent=sprintToggle?'ON':'OFF';
  if(!silent) toast(sprintToggle?'Sprint ON — you will run while you move. Tap SPRINT again to walk.':'Sprint OFF — walking pace.', 1600);
}
function toggleSprint(){ setSprintToggle(!sprintToggle); }
window.__getSprint=function(){ return {on:sprintToggle, shift:!!keys['shift']}; };
window.__testSprintToggle=function(){
  var before=sprintToggle;
  setSprintToggle(true, true);
  var onState=sprintToggle && byId('sprintBtn') && byId('sprintBtn').classList.contains('on');
  setSprintToggle(false, true);
  var offState=!sprintToggle;
  setSprintToggle(before, true);
  return {ok:!!(onState&&offState), onState:!!onState, offState:offState, restored:sprintToggle===before};
};
var cds={strike:0, skill:0, surge:0};

function labelSprite(text, color, scale){
  /* Measured and sized to the text (Phil playtest: long labels were
     cut off at both ends by the fixed 512px canvas). Very long
     labels wrap to two balanced lines; the sprite plane grows with
     the canvas, capped so a long name never becomes a billboard. */
  var measure=document.createElement('canvas').getContext('2d');
  measure.font='bold 44px sans-serif';
  var lines=[String(text)];
  if(measure.measureText(lines[0]).width>860){
    var words=lines[0].split(' '), best=null;
    for(var wi=1;wi<words.length;wi++){
      var a=words.slice(0,wi).join(' '), b=words.slice(wi).join(' ');
      var score=Math.max(measure.measureText(a).width,measure.measureText(b).width);
      if(!best||score<best.score) best={score:score,lines:[a,b]};
    }
    if(best) lines=best.lines;
  }
  var maxW=0;
  lines.forEach(function(ln){ maxW=Math.max(maxW,measure.measureText(ln).width); });
  var fontPx=44;
  if(maxW>980){ fontPx=Math.max(26,Math.floor(44*980/maxW)); }
  var c=document.createElement('canvas');
  c.width=Math.min(1024,Math.ceil(maxW*(fontPx/44))+40);
  c.height=lines.length>1?152:96;
  var g=c.getContext('2d'); g.font='bold '+fontPx+'px sans-serif'; g.textAlign='center';
  g.shadowColor='rgba(0,0,0,.9)'; g.shadowBlur=8; g.fillStyle=color||'#fff';
  if(lines.length>1){ g.fillText(lines[0],c.width/2,58); g.fillText(lines[1],c.width/2,58+fontPx+10); }
  else g.fillText(lines[0],c.width/2,60);
  var tex=new THREE.CanvasTexture(c);
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthWrite:false}));
  var s=scale||7;
  var w=Math.min(s*2.3, s*c.width/512), h=w*c.height/c.width;
  sp.scale.set(w,h,1);
  sp.userData.labelBase={w:w,h:h};
  sp.userData.labelText=String(text);
  sp.userData.labelLines=lines.length;
  LABEL_SPRITES.push(sp);
  return sp;
}
window.__labelAudit=function(){
  var longest=null;
  LABEL_SPRITES.forEach(function(sp){
    var txt=sp.userData.labelText||'';
    if(!longest||txt.length>longest.text.length)
      longest={text:txt,lines:sp.userData.labelLines,w:+sp.userData.labelBase.w.toFixed(2),h:+sp.userData.labelBase.h.toFixed(2)};
  });
  return {count:LABEL_SPRITES.length,longest:longest,
    wrapped:LABEL_SPRITES.filter(function(sp){ return sp.userData.labelLines>1; }).length};
};
/* A THREE.Sprite is sized in world units, so a label authored to read
   well from down the road balloons until it fills the screen and clips
   when the player walks right up to it. Every frame, each label is
   rescaled by its distance from the camera — near-constant on-screen
   size, clamped so distant labels stay close to their authored size —
   and faded out entirely when the player is right on top of it, fading
   back in as they step away. */
var _labelV=null;
function updateLabels(){
  if(!camera || !LABEL_SPRITES.length) return;
  if(!_labelV) _labelV=new THREE.Vector3();
  for(var i=0;i<LABEL_SPRITES.length;i++){
    var sp=LABEL_SPRITES[i], base=sp.userData.labelBase;
    if(!base) continue;
    sp.getWorldPosition(_labelV);
    var d=_labelV.distanceTo(camera.position);
    var f=Math.max(.34, Math.min(1.35, d/22));
    sp.scale.set(base.w*f, base.h*f, 1);
    var op = d<=3.5 ? 0 : (d<7.5 ? (d-3.5)/4 : 1);
    // Keep labels clear of the HUD: project to screen space and fade
    // any label that would land under the vitals panel (top-left),
    // the minimap/clock/quest column (top-right) or the top-centre
    // button row, instead of letting the HUD clip through it.
    if(op>0 && typeof innerWidth==='number'){
      _labelV.project(camera);
      if(_labelV.z<1){
        var sx2=(_labelV.x*.5+.5)*innerWidth, sy2=(-_labelV.y*.5+.5)*innerHeight;
        var underHUD = (sy2<128 && sx2<268) || (sy2<308 && sx2>innerWidth-196) || (sy2<64);
        if(underHUD) op=0;
      }
    }
    sp.material.opacity = op;
  }
}
/* V2.6.45: grounding check for the Crosshaven place labels registered
   by buildLayout (window.__placeLabels). Runs once the whole town is
   built (called after buildBatch6World on both init paths): a place
   label is grounded if it sits on a canal (distToCanal <= 5) or has a
   collider within 13 units — i.e. a built feature under or beside it.
   An ungrounded label is removed from the scene and from
   LABEL_SPRITES, with a console warning, so a place label can never
   outlive the feature it names. */
var _placeLabelsFinalized=false;
function finalizePlaceLabels(){
  if(_placeLabelsFinalized) return; _placeLabelsFinalized=true;
  var pending=window.__placeLabels||[];
  pending.forEach(function(pl){
    var grounded=(typeof distToCanal==='function' && distToCanal(pl.x,pl.z)<=5);
    if(!grounded && typeof colliders!=='undefined'){
      for(var i=0;i<colliders.length;i++){ if(Math.hypot(colliders[i].x-pl.x, colliders[i].z-pl.z)<=13){ grounded=true; break; } }
    }
    if(!grounded){
      if(pl.sp.parent) pl.sp.parent.remove(pl.sp);
      var ix=LABEL_SPRITES.indexOf(pl.sp); if(ix>=0) LABEL_SPRITES.splice(ix,1);
      if(window.console) console.warn('[labels] removed orphan place label "'+pl.name+'" at '+pl.x+','+pl.z+' — no built feature under it');
    }
  });
  window.__placeLabelsChecked=pending.length;
}
// Test hook: live label state for the first registered label.
window.__labelInfo=function(){
  var sp=LABEL_SPRITES[0]; if(!sp || !camera) return {count:LABEL_SPRITES.length};
  if(!_labelV) _labelV=new THREE.Vector3();
  sp.getWorldPosition(_labelV);
  return {count:LABEL_SPRITES.length, dist:+_labelV.distanceTo(camera.position).toFixed(1),
    scaleW:+sp.scale.x.toFixed(2), baseW:sp.userData.labelBase.w, opacity:+sp.material.opacity.toFixed(2)};
};
/* ============================================================
   RIGGED HUMANOID — a jointed character built from pivots:
   hips → torso → head, shoulders → elbows → hands (Unity Band
   on the left wrist), hips → knees → boots. Every joint is a
   THREE.Group so the animator can pose it; appearance (body,
   face, hair, outfit, accessory, height, build) is baked in
   from the same draft the editor edits.
   ============================================================ */
/* ============================================================
   V3.1.2 PHONE TAILORING - phone-class devices only.
   ------------------------------------------------------------
   Same predicate as the stylized-fx gate / V3.1.1 diagnostic:
   a touch device whose screen short side is < 500 CSS px.
   Desktop / iPad take every original path, untouched.
   The V3.1.1 diagnostic flag is GONE (its test is complete):
   the original water and grass run on phones again, lightened
   by this flag instead:
     - water animation updates (texture scroll, sea/moat vertex
       waves, foam breathing, waterfall scroll) run every 3rd
       frame, scroll offsets scaled x3 to compensate;
     - instanced-vegetation density is halved (vegDensityScale);
     - the sun shadow map is capped at 1024 (applySettings);
     - the sweeps below distance-gate shadow casters and
       instanced-mesh cells around the player (__tailorSweep).
   Companion hooks: assets/sculpt.js caps GLB textures at
   1024 px on phones; assets/world-objects-v4.js does not force
   castShadow on its swapped props on phones.
   TO REVERSE: set EOU_PHONE_TAILOR to false (one line).
   ============================================================ */
var EOU_PHONE_TAILOR = false;
try { EOU_PHONE_TAILOR = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
window.__eouPhoneTailor = EOU_PHONE_TAILOR; // V3.1.2 test hook
var __tailorFrame = 0;
/* Phone tailoring sweeps - every 2 s, phones only:
   (a) shadow casters: any mesh found casting is registered, then
       castShadow is switched off beyond 85 units of the player
       and restored within 70. The sun's shadow camera only spans
       +/-55 units around the player, so nothing visible changes;
       Balanced/Quality phones skip the shadow-pass vertex work
       for the thousands of casters outside the box.
   (b) instanced-mesh cells: cell-sized InstancedMeshes (instance-
       aware bounding-sphere radius < 400: tree cells, leaf/flower
       card cells, ground-veg cells, world-object instanced swaps)
       are hidden beyond 520 units and restored within 460, deep
       inside the fog band. Continent-wide single IMs (grass,
       reeds) have huge spheres and are never touched.
   Only objects the sweep itself switched are ever restored. */
var __tailorCasters = {}, __tailorHiddenIMs = {}, __tailorV = null;
function __tailorSweep(){
  if(typeof scene === 'undefined' || !scene) return;
  if(typeof playerMesh === 'undefined' || !playerMesh) return;
  if(typeof THREE === 'undefined') return;
  if(!__tailorV) __tailorV = new THREE.Vector3();
  var v = __tailorV, px = playerMesh.position.x, pz = playerMesh.position.z;
  scene.traverse(function(o){
    if(!(o.isMesh || o.isSkinnedMesh)) return;
    if(o.castShadow) __tailorCasters[o.uuid] = o;
    if(__tailorCasters[o.uuid]){
      o.getWorldPosition(v);
      var dx = v.x - px, dz = v.z - pz, d2 = dx * dx + dz * dz;
      if(o.castShadow && d2 > 85 * 85) o.castShadow = false;
      else if(!o.castShadow && d2 < 70 * 70) o.castShadow = true;
    }
    if(o.isInstancedMesh){
      var bs = o.boundingSphere;
      if(!bs && o.computeBoundingSphere){ o.computeBoundingSphere(); bs = o.boundingSphere; }
      if(bs && bs.radius > 0 && bs.radius < 400){
        v.copy(bs.center).applyMatrix4(o.matrixWorld);
        var ix = v.x - px, iz = v.z - pz, id2 = ix * ix + iz * iz;
        if(o.visible && id2 > 520 * 520){ o.visible = false; __tailorHiddenIMs[o.uuid] = o; }
        else if(!o.visible && __tailorHiddenIMs[o.uuid] && id2 < 460 * 460){ o.visible = true; delete __tailorHiddenIMs[o.uuid]; }
      }
    }
  });
}
if(EOU_PHONE_TAILOR) setInterval(function(){ try { __tailorSweep(); } catch (e) {} }, 2000);
window.__tailorAudit = function(){ var c = 0, h = 0, k; for(k in __tailorCasters) c++; for(k in __tailorHiddenIMs) h++; return { tailor: EOU_PHONE_TAILOR, managedCasters: c, hiddenIMs: h }; };

/* ============================================================
   WATER — gentle waves, flowing streams, foaming edges (v21)
   ------------------------------------------------------------
   Painterly, not simulated, and built for phones:
   • ONE shared wave texture (soft canvas wave bands) is cloned
     onto every water material; the game loop drifts each clone's
     offset a few thousandths a frame — every sea, bay, lake, pond,
     pool, moat and canal shimmers with the same gentle motion for
     the cost of a texture offset.
   • The two big surfaces (the sea ring and the Crosshaven moat
     ring) also swell on their vertices — a few thousand vertices
     total, updated in the loop, no shaders, no per-object effects.
   • The Greenhollow stream gets real UVs and a fast-scrolling
     clone, so its water visibly flows downhill along its course.
   • Foam rings (a shared broken-foam canvas texture on flat ring
     geometry) sit at the true waterlines — sea coast, both moat
     shores, the Willowmere pond — and foam discs sit in the moat
     under every bridge; their opacity breathes in the loop, so
     the foam laps instead of sitting still.
   ============================================================ */
var WATER_TEXS=[], WATER_ANIMS=[], FOAM_ANIMS=[], WATER_T=0;
var _waveTex=null, _foamTex=null;
function waveTexture(){
  if(_waveTex) return _waveTex;
  var c=document.createElement('canvas'); c.width=c.height=256;
  var g=c.getContext('2d');
  g.fillStyle='#eaf6fc'; g.fillRect(0,0,256,256);
  for(var i=0;i<46;i++){ // soft wavy bands
    var y0=Math.random()*256, amp=2+Math.random()*4, per=60+Math.random()*90, ph=Math.random()*7;
    g.strokeStyle='rgba(64,138,204,'+(0.24+Math.random()*0.24)+')'; g.lineWidth=3+Math.random()*5; // deep blue wave bands — contrast you can see in a still frame
    g.beginPath();
    for(var x=0;x<=256;x+=8){ var yy=y0+Math.sin(x/per*6.28+ph)*amp; if(x===0) g.moveTo(x,yy); else g.lineTo(x,yy); }
    g.stroke();
  }
  for(var j=0;j<380;j++){ // sparkle speckle
    g.fillStyle='rgba(255,255,255,'+(0.10+Math.random()*0.22)+')';
    g.fillRect(Math.random()*256, Math.random()*256, 1+Math.random()*3, 1+Math.random()*2);
  }
  var t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  if('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=8; _waveTex=t; return t;
}
function foamTexture(){
  if(_foamTex) return _foamTex;
  var c=document.createElement('canvas'); c.width=c.height=256;
  var g=c.getContext('2d');
  g.clearRect(0,0,256,256);
  for(var i=0;i<130;i++){ // broken blobs and streaks — foam, not a solid ring
    var x=Math.random()*256, y=Math.random()*256, r=3+Math.random()*11;
    g.fillStyle='rgba(255,255,255,'+(0.05+Math.random()*0.22)+')';
    g.beginPath(); g.ellipse(x, y, r, r*(0.35+Math.random()*0.4), Math.random()*3, 0, 7); g.fill();
  }
  for(var j=0;j<40;j++){
    g.strokeStyle='rgba(255,255,255,'+(0.06+Math.random()*0.16)+')'; g.lineWidth=1+Math.random()*2;
    var ax=Math.random()*256, ay=Math.random()*256;
    g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax+14-Math.random()*28, ay+6-Math.random()*12, ax+30-Math.random()*60, ay+10-Math.random()*20); g.stroke();
  }
  var t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  if('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace=THREE.SRGBColorSpace;
  _foamTex=t; return t;
}
function waterMat(color, opacity, rx, ry, sx, sy, shore){
  var t=waveTexture().clone(); t.needsUpdate=true; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx||1, ry||1);
  WATER_TEXS.push({t:t, sx:sx||0, sy:sy||0});
  var wm=new THREE.MeshStandardMaterial({color:color, roughness:.07, metalness:0, transparent:true, opacity:opacity, map:t});
  wm.envMapIntensity=1.65; wm.userData.envBase=1.65;
  if(typeof ART!=='undefined' && ART.derivedMaps){ var wdm=ART.derivedMaps(t); if(wdm){ wm.bumpMap=wdm.bump; wm.bumpScale=.06; } }
  // Batch D (V2.6.1): LivingWorld normal detail + in-shader shoreline
  // foam + distance sparkle replaces the flat foam ring meshes.
  if(typeof window!=='undefined' && window.LivingWorld){
    var lwn=window.LivingWorld.enhanceWater(wm, rx||1, ry||1, shore||{mode:0, foam:0, glint:.7});
    if(lwn) WATER_TEXS.push({t:lwn, sx:(sx||0)*.6+.0025, sy:(sy||0)*.6+.0018});
  }
  return wm;
}
function regWaterSurf(mesh, amp, freq){
  var pos=mesh.geometry.attributes.position;
  WATER_ANIMS.push({mesh:mesh, base:Float32Array.from(pos.array), amp:amp, f:freq, ph:Math.random()*6});
}
function foamMat(op){
  var t=foamTexture().clone(); t.needsUpdate=true; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(3,1);
  WATER_TEXS.push({t:t, sx:(0.002+Math.random()*0.005)*(Math.random()<.5?-1:1), sy:0});
  var m=new THREE.MeshBasicMaterial({map:t, transparent:true, opacity:op, depthWrite:false});
  FOAM_ANIMS.push({mat:m, base:op, ph:Math.random()*6});
  return m;
}
function foamRing(cx, cz, rIn, rOut, y, op){
  var m=new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 72), foamMat(op));
  m.rotation.x=-Math.PI/2; m.position.set(cx, y, cz); m.renderOrder=4; m.name='ground'; scene.add(m); return m;
}
function foamDisc(x, z, r, y, op){
  var m=new THREE.Mesh(new THREE.CircleGeometry(r, 24), foamMat(op));
  m.rotation.x=-Math.PI/2; m.position.set(x, y, z); m.renderOrder=4; m.name='ground'; scene.add(m); return m;
}
/* ---------- waterfalls (Batch D V2.6.1: layered curved sheets) ----------
   Three open-cylinder sheets per fall, painted streak textures
   scrolling at different speeds/opacities, a foam crest lip, an
   animated plunge-pool foam ring and crossed instanced mist
   planes at moderate strength — proof: batch-d-proof/REPORT.md §3.
   __fallTexs entries are {t, sp} (the loop scrolls each at its own
   speed); the static falls pass animated=false and never scroll. */
window.__fallTexs = window.__fallTexs || [];
var FALL_LAYERS=[{op:.96, sp:.95, rx:1.6, ry:2.2}, {op:.75, sp:1.35, rx:2.2, ry:3.0}, {op:.55, sp:1.8, rx:3.0, ry:3.8}];
function fallSheetMat(layer, animated){
  var tex;
  if(window.LivingWorld){ tex=window.LivingWorld.fallStreakTex().clone(); tex.needsUpdate=true; }
  else { tex=new THREE.CanvasTexture(document.createElement('canvas')); }
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(layer.rx, layer.ry);
  if(animated) window.__fallTexs.push({t:tex, sp:layer.sp});
  return new THREE.MeshStandardMaterial({map:tex, color:0xeaf7ff, roughness:.15, metalness:.02, transparent:true, opacity:layer.op, side:THREE.DoubleSide, depthWrite:false});
}
function waterfall(x, z, w, h, ry, animated, yOff){
  if(animated==null) animated=true;
  var g = new THREE.Group();
  var r = w*0.68, front = w*0.28;
  FALL_LAYERS.forEach(function(layer, li){
    var geo = new THREE.CylinderGeometry(r, r*1.08, h, 14, 1, true, -Math.PI*0.22, Math.PI*0.44);
    var m = new THREE.Mesh(geo, fallSheetMat(layer, animated));
    m.position.set(0, h/2, front - r + li*0.09);
    g.add(m);
  });
  // foam crest lip where the water leaves the rock
  var crestTex = foamTexture().clone(); crestTex.needsUpdate=true; crestTex.wrapS=crestTex.wrapT=THREE.RepeatWrapping; crestTex.repeat.set(4,1);
  WATER_TEXS.push({t:crestTex, sx:.012, sy:0});
  var crest = new THREE.Mesh(new THREE.CylinderGeometry(r+.05, r+.05, .5, 14, 1, true, -Math.PI*0.22, Math.PI*0.44),
    new THREE.MeshBasicMaterial({map:crestTex, transparent:true, opacity:.85, side:THREE.DoubleSide, depthWrite:false}));
  crest.position.set(0, h-.18, front - r); g.add(crest);
  // plunge-pool foam ring (breathes via FOAM_ANIMS, drifts via WATER_TEXS)
  var plunge = new THREE.Mesh(new THREE.RingGeometry(w*.16, w*.74, 26), foamMat(.8));
  plunge.rotation.x = -Math.PI/2; plunge.position.set(0, .12, front + w*.12); plunge.renderOrder = 4; plunge.name = 'ground'; g.add(plunge);
  // mist: 6 puffs x 2 crossed planes, ONE InstancedMesh per fall
  if(window.LivingWorld){
    var mistIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({map:window.LivingWorld.mistTex(), transparent:true, opacity:.32, depthWrite:false}), 12);
    var md = new THREE.Object3D(), mrng = vegRng(6000 + ((x*7+z*13)|0));
    for(var mi=0; mi<6; mi++){
      var mx=(mrng()-.5)*w*.85, mz=front + w*.1 + mrng()*w*.3, ms=(2.4+mrng()*1.8)*(w/4.4);
      for(var mp=0; mp<2; mp++){
        md.position.set(mx, .55+mrng()*.7, mz);
        md.rotation.set(0, mp*Math.PI/2 + (mrng()-.5)*.4, 0);
        md.scale.set(ms, ms*.55, 1); md.updateMatrix();
        mistIM.setMatrixAt(mi*2+mp, md.matrix);
      }
    }
    mistIM.renderOrder = 5; g.add(mistIM);
  }
  // rocky lip the water pours over
  var lip = new THREE.Mesh(new THREE.BoxGeometry(w+1.6, 1.1, 1.4), ART.stoneMat(0x6e6355, .95));
  lip.position.set(0, h+.3, -.5); g.add(lip);
  g.position.set(x, groundY(x, z) + (yOff||0), z); g.rotation.y = ry || 0;
  scene.add(g); return g;
}
// Test hook: terrain profile across a shoreline + water system state
window.__testTerrainWater=function(){
  function prof(cx, cz, ux, uz, r0, r1, step){
    var out=[];
    for(var r=r0; r<=r1; r+=step) out.push(+groundY(cx+ux*r, cz+uz*r).toFixed(2));
    return out;
  }
  return {
    plaza: +groundY(0,0).toFixed(2),
    moatMid: +groundY(0,177).toFixed(2),
    bridgeTop: BRIDGE_TOP,
    coastProfile: prof(0,0, 0.6,0.8, 860, 1010, 25),   // heading south-east to the rim
    pondProfile: prof(-498,-42, 1,0, 0, 60, 10),        // out of the Willowmere pond
    waterTexs: WATER_TEXS.length, waterSurfs: WATER_ANIMS.length, foamAnims: FOAM_ANIMS.length,
    lw: (typeof window!=='undefined' && window.LivingWorld) ? window.LivingWorld.stats() : null,
    lwCards: window.__lwCards || null, fallLayers: (window.__fallTexs || []).length
  };
};
var _blobTex=null;
function makeBlobShadow(size){
  if(!_blobTex){
    var bc=document.createElement('canvas'); bc.width=bc.height=128;
    var bg=bc.getContext('2d');
    var gr=bg.createRadialGradient(64,64,4, 64,64,62);
    gr.addColorStop(0,'rgba(10,16,10,0.55)'); gr.addColorStop(.55,'rgba(10,16,10,0.32)'); gr.addColorStop(1,'rgba(10,16,10,0)');
    bg.fillStyle=gr; bg.fillRect(0,0,128,128);
    _blobTex=new THREE.CanvasTexture(bc);
  }
  var m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
    new THREE.MeshBasicMaterial({map:_blobTex, transparent:true, depthWrite:false}));
  m.rotation.x=-Math.PI/2; m.name='blobshadow'; m.userData.noCast=true; m.renderOrder=3;
  return m;
}
/* ============================================================
   ART LIBRARY — Echoes of Unity asset art direction (v17)
   ------------------------------------------------------------
   One shared place for how every visible asset in the game is
   surfaced, so characters, Kinari, buildings and props all read
   as one stylised fantasy RPG instead of a pile of primitives:

   • Procedural canvas textures (wood grain, bark, cut stone,
     woven fabric, leather, plaster, shingles, foliage, skin) —
     generated once, cached, and shared by every material, so
     surfaces have grain and variation without any external
     asset files and without extra draw calls.
   • MeshStandardMaterial everywhere it matters, with per-
     surface roughness / metalness: gold and metal fittings
     actually shine, fabric and skin stay matte, crystals and
     ice stay glossy.
   • Sculpted-geometry helpers (smooth spheres, capsules,
     lathe profiles) so bodies are built from rounded,
     deliberate forms with smooth normals — never raw boxes
     and spheres left to read as placeholders.
   ============================================================ */
var ART = (function(){
  var texCache = {};
  function canvasTex(key, size, draw, repeat){
    if(texCache[key]) return texCache[key];
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d'); draw(g, size);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if(repeat) t.repeat.set(repeat[0], repeat[1]);
    if('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.userData.artKey = key;
    texCache[key] = t; return t;
  }
  // Deterministic little random so textures look the same every load
  function rng(seed){ var s = seed; return function(){ s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function speckle(g, size, n, cols, seed, aMax){
    var r = rng(seed);
    for(var i = 0; i < n; i++){
      g.fillStyle = cols[(r() * cols.length) | 0];
      g.globalAlpha = .05 + r() * (aMax || .16);
      var s = 1 + r() * 3;
      g.fillRect(r() * size, r() * size, s, s * (0.6 + r()));
    }
    g.globalAlpha = 1;
  }
  var woodTex = canvasTex('wood', 256, function(g, S){
    g.fillStyle = '#a87f52'; g.fillRect(0, 0, S, S);
    var r = rng(41);
    for(var x = 0; x < S; x += 2){ // long grain streaks
      var w = Math.sin(x * .11) * 10 + Math.sin(x * .031 + 2) * 16;
      g.fillStyle = (x % 14 < 7) ? '#966f42' : '#bb905c';
      g.globalAlpha = .16 + .12 * Math.abs(Math.sin(x * .05));
      g.fillRect(x + w * .12, 0, 2, S);
    }
    g.globalAlpha = 1;
    for(var k = 0; k < 5; k++){ // knots
      var kx = 20 + r() * (S - 40), ky = r() * S;
      for(var rad = 9; rad > 1; rad -= 2){
        g.strokeStyle = 'rgba(70,45,20,.35)'; g.lineWidth = 1.4;
        g.beginPath(); g.ellipse(kx, ky, rad * 1.5, rad, .3, 0, 7); g.stroke();
      }
    }
    speckle(g, S, 260, ['#7d5a33', '#c49a63', '#5f4126'], 42, .12);
  }, [1, 1]);
  var barkTex = canvasTex('bark', 256, function(g, S){
    g.fillStyle = '#6d4e30'; g.fillRect(0, 0, S, S);
    var r = rng(77);
    for(var i = 0; i < 46; i++){ // deep vertical fissures
      var x = r() * S, w = 2 + r() * 6;
      g.fillStyle = r() < .5 ? 'rgba(38,24,12,.55)' : 'rgba(140,105,66,.4)';
      g.fillRect(x, 0, w, S);
      g.fillStyle = 'rgba(30,18,8,.5)';
      g.fillRect(x + w * .4, 0, 1.4, S);
    }
    speckle(g, S, 380, ['#4a3319', '#8a6844', '#5d4126'], 78, .2);
  }, [1, 2]);
  var stoneTex = canvasTex('stone', 256, function(g, S){
    // Smooth pale dressed stone, painterly finish (board reference):
    // clean unweathered blocks, each with a whisper of its own tint,
    // soft joints, almost no surface noise — detail comes from the
    // block pattern and the light, not from grime or cracks.
    g.fillStyle = '#c2bba9'; g.fillRect(0, 0, S, S);
    var r = rng(100);
    var blockTints = ['rgba(255,250,238,.10)', 'rgba(214,204,182,.10)', 'rgba(238,232,216,.08)', 'rgba(198,190,168,.08)'];
    [[0, 0, .5, .5], [.5, 0, .5, .5], [.25, .5, .5, .5], [.75, .5, .25, .5], [0, .5, .25, .5]].forEach(function(b, bi){
      g.fillStyle = blockTints[bi % blockTints.length];
      g.fillRect(b[0] * S, b[1] * S, b[2] * S, b[3] * S);
    });
    speckle(g, S, 620, ['#b0a892', '#cdc5b2', '#a89f88'], 99, .11);
    // a soft sheen band across the top of each course — cut stone
    // catching the sun, the way the reference's pale masonry reads
    var sheen = g.createLinearGradient(0, 0, 0, S * .5);
    sheen.addColorStop(0, 'rgba(255,252,240,.13)'); sheen.addColorStop(.5, 'rgba(255,252,240,0)'); sheen.addColorStop(1, 'rgba(120,110,90,.05)');
    g.fillStyle = sheen; g.fillRect(0, 0, S, S * .5); g.fillRect(0, S * .5, S, S * .5);
    // ashlar block joints — dressed stone, not rubble; softer now
    g.strokeStyle = 'rgba(96,88,72,.34)'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(0, S * .5); g.lineTo(S, S * .5); g.moveTo(S * .5, 0); g.lineTo(S * .5, S * .5); g.moveTo(S * .25, S * .5); g.lineTo(S * .25, S); g.moveTo(S * .75, S * .5); g.lineTo(S * .75, S); g.stroke();
  }, [1, 1]);
  var fabricTex = canvasTex('fabric', 128, function(g, S){
    g.fillStyle = '#d8d5cf'; g.fillRect(0, 0, S, S);
    for(var y = 0; y < S; y += 3){ g.fillStyle = (y % 6) ? 'rgba(120,115,105,.16)' : 'rgba(255,255,255,.13)'; g.fillRect(0, y, S, 1); }
    for(var x = 0; x < S; x += 3){ g.fillStyle = (x % 6) ? 'rgba(120,115,105,.10)' : 'rgba(255,255,255,.08)'; g.fillRect(x, 0, 1, S); }
    speckle(g, S, 130, ['#b9b4aa', '#e9e6df'], 7, .1);
  }, [2, 2]);
  var leatherTex = canvasTex('leather', 128, function(g, S){
    g.fillStyle = '#c8a06b'; g.fillRect(0, 0, S, S);
    speckle(g, S, 900, ['#a87f4e', '#dbb57e', '#96703f'], 21, .18);
    var r = rng(22);
    g.strokeStyle = 'rgba(110,78,40,.35)'; g.lineWidth = 1;
    for(var i = 0; i < 9; i++){ var y = r() * S; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * .3, y + 5, S * .7, y - 5, S, y); g.stroke(); }
  }, [1, 1]);
  var plasterTex = canvasTex('plaster', 128, function(g, S){
    g.fillStyle = '#ede5d5'; g.fillRect(0, 0, S, S);
    speckle(g, S, 520, ['#ddd0b8', '#f7f1e2', '#d2c3a6'], 31, .1);
  }, [1, 1]);
  var roofTex = canvasTex('roof', 128, function(g, S){
    g.fillStyle = '#cfc8bd'; g.fillRect(0, 0, S, S);
    var row = 16;
    for(var y = 0; y < S + row; y += row){
      for(var x = 0; x < S; x += 16){
        var ox = ((y / row) % 2) ? 8 : 0;
        g.fillStyle = ((x + y) % 32) ? '#beb5a6' : '#d9d2c6';
        g.fillRect(x + ox - 8, y, 15, row - 2);
        g.fillStyle = 'rgba(90,80,66,.35)'; g.fillRect(x + ox - 8, y + row - 3, 15, 2);
      }
    }
    speckle(g, S, 200, ['#a89d8a', '#e2dccf'], 55, .12);
  }, [3, 2]);
  var leafTex = canvasTex('leaf', 128, function(g, S){
    // Plush billowing foliage (board reference): big soft overlapping
    // leaf-masses with sunlit tops and shaded bellies, not speckle —
    // crowns read as rounded cushions of green at a glance.
    g.fillStyle = '#c9dcba'; g.fillRect(0, 0, S, S);
    var r = rng(61);
    for(var i = 0; i < 52; i++){
      var bx2 = r() * S, by2 = r() * S, br = 9 + r() * 17;
      var grad = g.createRadialGradient(bx2 - br * .3, by2 - br * .35, br * .15, bx2, by2, br);
      grad.addColorStop(0, 'rgba(240,248,224,.34)');
      grad.addColorStop(.55, 'rgba(168,192,146,.16)');
      grad.addColorStop(1, 'rgba(110,138,96,.20)');
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(bx2, by2, br, br * .82, r() * 3, 0, 7); g.fill();
    }
    speckle(g, S, 320, ['#aebfa0', '#e6efdb', '#9db48d'], 61, .13);
  }, [1, 1]);
  var skinTex = canvasTex('skin', 128, function(g, S){
    g.fillStyle = '#e8ddda'; g.fillRect(0, 0, S, S);
    speckle(g, S, 500, ['#d9c9c4', '#f2e9e4'], 71, .08);
  }, [1, 1]);
  // Packed dirt — verges, tree-base rings, worn ground patches:
  // mottled earth with tiny embedded pebbles and root flecks.
  var dirtTex = canvasTex('dirt', 256, function(g, S){
    g.fillStyle = '#8a6b4a'; g.fillRect(0, 0, S, S);
    speckle(g, S, 1500, ['#6e5236', '#a07c55', '#7d5f3d', '#97744e'], 131, .22);
    var r = rng(132);
    for(var i = 0; i < 260; i++){ // tiny embedded pebbles
      g.fillStyle = r() < .5 ? 'rgba(196,186,170,.5)' : 'rgba(90,74,56,.5)';
      g.beginPath(); g.ellipse(r() * S, r() * S, 1.5 + r() * 2.6, 1 + r() * 1.8, r() * 3, 0, 7); g.fill();
    }
    for(var j = 0; j < 26; j++){ // faint root / straw flecks
      g.strokeStyle = 'rgba(70,52,30,.28)'; g.lineWidth = 1.1;
      var x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 16, y + (r() - .5) * 6); g.stroke();
    }
  }, [1, 1]);
  // Road surface — irregular cobbles set in packed earth, two dark
  // wheel ruts running the length of the tile, a pale foot-worn
  // centre, a broken line of edge stones, and the long edges faded
  // to transparency so the road melts into its verge instead of
  // ending in a hard line. Tile = one 7×7-unit square of road:
  // u runs across the road, v along it.
  var roadTex = canvasTex('road', 256, function(g, S){
    g.fillStyle = '#97835f'; g.fillRect(0, 0, S, S); // packed-earth mortar
    var r = rng(201);
    var rows = 6, rh = S / rows, cols2 = 5, cw = S / cols2;
    for(var ry2 = 0; ry2 < rows; ry2++){
      var off = (ry2 % 2) ? cw * .5 : 0;
      for(var cx2 = -1; cx2 < cols2 + 1; cx2++){
        var px = cx2 * cw + off + (r() - .5) * 3, py = ry2 * rh + (r() - .5) * 3;
        var w = cw * (.78 + r() * .16), h = rh * (.74 + r() * .18);
        g.fillStyle = ['#a68f66', '#9a8260', '#b09a70', '#8d7757', '#a3906b'][(r() * 5) | 0];
        g.beginPath(); g.ellipse(px + cw / 2, py + rh / 2, w / 2, h / 2, (r() - .5) * .3, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,244,214,.07)'; // worn highlight on each cobble
        g.beginPath(); g.ellipse(px + cw / 2 - w * .12, py + rh / 2 - h * .16, w * .3, h * .22, 0, 0, 7); g.fill();
      }
    }
    speckle(g, S, 900, ['#6e5a3c', '#c2ab7e', '#7d6845'], 202, .2);
    [.30, .70].forEach(function(u){ // wheel ruts
      var gr = g.createLinearGradient((u - .075) * S, 0, (u + .075) * S, 0);
      gr.addColorStop(0, 'rgba(74,58,36,0)'); gr.addColorStop(.5, 'rgba(74,58,36,.30)'); gr.addColorStop(1, 'rgba(74,58,36,0)');
      g.fillStyle = gr; g.fillRect((u - .075) * S, 0, .15 * S, S);
    });
    var gc = g.createLinearGradient(.40 * S, 0, .60 * S, 0); // foot-worn pale centre
    gc.addColorStop(0, 'rgba(240,226,190,0)'); gc.addColorStop(.5, 'rgba(240,226,190,.20)'); gc.addColorStop(1, 'rgba(240,226,190,0)');
    g.fillStyle = gc; g.fillRect(.40 * S, 0, .20 * S, S);
    for(var e = 0; e < 90; e++){ // broken line of pale edge stones
      var ex = (e % 2 ? .045 : .955) * S + (r() - .5) * 6, ey = r() * S;
      g.fillStyle = 'rgba(206,194,168,.55)';
      g.beginPath(); g.ellipse(ex, ey, 1.6 + r() * 2, 1.2 + r() * 1.6, r() * 3, 0, 7); g.fill();
    }
    g.globalCompositeOperation = 'destination-out'; // feather the long edges away
    var ge = g.createLinearGradient(0, 0, S, 0);
    ge.addColorStop(0, 'rgba(0,0,0,1)'); ge.addColorStop(.085, 'rgba(0,0,0,0)'); ge.addColorStop(.915, 'rgba(0,0,0,0)'); ge.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = ge; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
  }, [1, 1]);

  /* ---- Overhaul stage V1 (materials): more procedural surfaces.
     All near-neutral albedo so material colour stays in charge;
     each texture also yields derived bump + roughness maps (see
     derivedMaps), so every ART surface gets PBR variation from
     the same canvas recipe — no external files, shared textures. */
  var plankTex = canvasTex('plank', 256, function(g, S){
    g.fillStyle = '#b08a5c'; g.fillRect(0, 0, S, S);
    var r = rng(301), rows = 4, rh = S / rows;
    for(var i = 0; i < rows; i++){
      g.fillStyle = ['#a67f52', '#bb925f', '#9c774c', '#b3895a'][i];
      g.fillRect(0, i * rh, S, rh);
      for(var x = 0; x < S; x += 3){ // grain along the plank
        g.fillStyle = (x % 18 < 9) ? 'rgba(110,78,42,.20)' : 'rgba(214,178,128,.18)';
        g.fillRect(x, i * rh + 2 + Math.sin(x * .05 + i) * 2, 2, rh - 4);
      }
      g.fillStyle = 'rgba(52,34,16,.65)'; g.fillRect(0, i * rh + rh - 2, S, 2); // shadow gap
      g.fillStyle = 'rgba(255,240,210,.20)'; g.fillRect(0, i * rh, S, 2);       // worn top edge
      var jx = r() * S; g.fillStyle = 'rgba(52,34,16,.5)'; g.fillRect(jx, i * rh, 2, rh); // butt joint
      [18, S - 18].forEach(function(nx){ g.fillStyle = 'rgba(40,36,32,.8)';
        g.beginPath(); g.arc(nx, i * rh + rh / 2, 2.4, 0, 7); g.fill(); });       // nails
    }
    speckle(g, S, 300, ['#7d5a33', '#c9a26b'], 302, .12);
  }, [1, 1]);
  var thatchTex = canvasTex('thatch', 256, function(g, S){
    g.fillStyle = '#b39a5e'; g.fillRect(0, 0, S, S);
    var r = rng(311);
    for(var i = 0; i < 900; i++){ // straw strokes running down-slope
      var x = r() * S, y = r() * S, l = 14 + r() * 26;
      g.strokeStyle = ['rgba(128,102,52,.5)', 'rgba(206,178,110,.5)', 'rgba(94,74,38,.45)', 'rgba(226,204,142,.4)'][(r() * 4) | 0];
      g.lineWidth = 1 + r() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 5, y + l); g.stroke();
    }
    for(var y2 = 0; y2 < S; y2 += 42){ g.fillStyle = 'rgba(80,62,30,.30)'; g.fillRect(0, y2, S, 3); } // course shadow
  }, [2, 2]);
  var parchmentTex = canvasTex('parchment', 128, function(g, S){
    g.fillStyle = '#e9dcbc'; g.fillRect(0, 0, S, S);
    speckle(g, S, 700, ['#d8c69c', '#f4ead0', '#c9b183'], 321, .14);
    var r = rng(322);
    for(var i = 0; i < 12; i++){ g.strokeStyle = 'rgba(150,124,78,.20)'; g.lineWidth = 1;
      var y = r() * S; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * .3, y + 4, S * .7, y - 4, S, y); g.stroke(); }
  }, [1, 1]);
  var grassTex = canvasTex('grass', 256, function(g, S){
    g.fillStyle = '#a9bd96'; g.fillRect(0, 0, S, S);
    var r = rng(331);
    for(var i = 0; i < 2400; i++){ // blade strokes
      var x = r() * S, y = r() * S, l = 4 + r() * 8;
      g.strokeStyle = ['rgba(84,116,62,.55)', 'rgba(150,178,118,.55)', 'rgba(196,216,160,.5)', 'rgba(64,92,48,.5)'][(r() * 4) | 0];
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 4, y - l); g.stroke();
    }
    speckle(g, S, 240, ['#8aa874', '#c2d4a8'], 332, .14);
  }, [1, 1]);
  var rockTex = canvasTex('rock', 256, function(g, S){
    g.fillStyle = '#9a958c'; g.fillRect(0, 0, S, S);
    var r = rng(341);
    for(var i = 0; i < 60; i++){ // fractured facets
      var x = r() * S, y = r() * S, w = 18 + r() * 46, h = 12 + r() * 30;
      g.fillStyle = ['rgba(122,117,108,.5)', 'rgba(172,166,154,.45)', 'rgba(96,92,86,.45)', 'rgba(196,190,176,.4)'][(r() * 4) | 0];
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + (r() - .5) * 8); g.lineTo(x + w * .7, y + h); g.lineTo(x + w * .2, y + h * .9); g.closePath(); g.fill();
    }
    for(var j = 0; j < 26; j++){ g.strokeStyle = 'rgba(58,54,48,.4)'; g.lineWidth = 1.2;
      var cx = r() * S, cy = r() * S; g.beginPath(); g.moveTo(cx, cy);
      g.lineTo(cx + (r() - .5) * 44, cy + r() * 30); g.lineTo(cx + (r() - .5) * 60, cy + 30 + r() * 30); g.stroke(); }
    speckle(g, S, 800, ['#7c776d', '#b5afa2'], 342, .16);
  }, [1, 1]);
  var snowTex = canvasTex('snow', 128, function(g, S){
    g.fillStyle = '#f2f6fa'; g.fillRect(0, 0, S, S);
    speckle(g, S, 500, ['#dde8f2', '#ffffff', '#cddcee'], 351, .12);
    var r = rng(352);
    for(var i = 0; i < 160; i++){ g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(r() * S, r() * S, 1.4, 1.4); } // sparkle
  }, [1, 1]);
  var sandTex = canvasTex('sand', 128, function(g, S){
    g.fillStyle = '#e3d0a4'; g.fillRect(0, 0, S, S);
    speckle(g, S, 1600, ['#cbb384', '#f0e2bc', '#bfa678'], 361, .18);
    var r = rng(362);
    for(var i = 0; i < 10; i++){ g.strokeStyle = 'rgba(170,144,96,.28)'; g.lineWidth = 2;
      var y = r() * S; g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(S * .3, y + 5, S * .7, y - 5, S, y); g.stroke(); } // wind ripples
  }, [1, 1]);
  var metalTex = canvasTex('metal', 128, function(g, S){
    g.fillStyle = '#cfd2d4'; g.fillRect(0, 0, S, S);
    for(var y = 0; y < S; y += 2){ g.fillStyle = (y % 4) ? 'rgba(140,146,150,.20)' : 'rgba(240,244,246,.20)'; g.fillRect(0, y, S, 1); }
    speckle(g, S, 220, ['#a8adb0', '#e6eaec'], 371, .12);
  }, [1, 1]);
  var furTex = canvasTex('fur', 128, function(g, S){
    g.fillStyle = '#e6e1da'; g.fillRect(0, 0, S, S);
    var r = rng(381);
    for(var i = 0; i < 1500; i++){ // soft strand strokes, near-white so species colour rules
      var x = r() * S, y = r() * S, l = 5 + r() * 9;
      g.strokeStyle = ['rgba(176,168,156,.34)', 'rgba(246,242,236,.4)', 'rgba(150,142,130,.28)'][(r() * 3) | 0];
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 3, y + l); g.stroke();
    }
  }, [2, 2]);
  /* Derived PBR maps: bump (luminance relief) + roughness
     variation from the albedo canvas itself. Cached per canvas,
     cloned to match repeat/offset of the source texture. */
  var derivedCache = (typeof WeakMap === 'function') ? new WeakMap() : null;
  function derivedMaps(tex){
    if(!tex || !tex.image || !tex.image.getContext) return null;
    var src = tex.image, base = derivedCache ? derivedCache.get(src) : null;
    if(!base){
      // Derived maps cap at 128px: relief/roughness variation
      // reads fine small and texture memory stays phone-friendly.
      var w = Math.min(128, src.width), h = Math.min(128, src.height);
      var sg = src.getContext('2d'), data;
      try {
        if(w === src.width && h === src.height) data = sg.getImageData(0, 0, w, h).data;
        else { var tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
          var tg = tmp.getContext('2d'); tg.drawImage(src, 0, 0, w, h);
          data = tg.getImageData(0, 0, w, h).data; }
      } catch(e){ return null; }
      var bc = document.createElement('canvas'); bc.width = w; bc.height = h;
      var rc = document.createElement('canvas'); rc.width = w; rc.height = h;
      var bg = bc.getContext('2d'), rg = rc.getContext('2d');
      var bImg = bg.createImageData(w, h), rImg = rg.createImageData(w, h);
      for(var i = 0; i < w * h; i++){
        var lum = (data[i * 4] * .299 + data[i * 4 + 1] * .587 + data[i * 4 + 2] * .114);
        var b = Math.max(0, Math.min(255, 128 + (lum - 150) * 1.15));
        var rv = Math.max(150, Math.min(255, 238 - (lum - 120) * .38));
        bImg.data[i * 4] = bImg.data[i * 4 + 1] = bImg.data[i * 4 + 2] = b; bImg.data[i * 4 + 3] = 255;
        rImg.data[i * 4] = rImg.data[i * 4 + 1] = rImg.data[i * 4 + 2] = rv; rImg.data[i * 4 + 3] = 255;
      }
      bg.putImageData(bImg, 0, 0); rg.putImageData(rImg, 0, 0);
      base = {bump: bc, rough: rc, wraps: {}};
      if(derivedCache) derivedCache.set(src, base);
    }
    // Cache the wrapped texture objects too — one GPU upload per
    // canvas+repeat, however many materials share the surface.
    var wkey = tex.repeat.x + ',' + tex.repeat.y + ',' + tex.offset.x + ',' + tex.offset.y;
    if(!base.wraps[wkey]){
      function wrap(canvas){
        var t = new THREE.CanvasTexture(canvas);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.copy(tex.repeat); t.offset.copy(tex.offset);
        t.anisotropy = tex.anisotropy;
        return t;
      }
      base.wraps[wkey] = {bump: wrap(base.bump), rough: wrap(base.rough)};
    }
    return base.wraps[wkey];
  }
  var BUMP_SCALE = {stone:.05, road:.055, bark:.06, rock:.06, wood:.035, plank:.04, roof:.045,
    thatch:.05, fabric:.014, plaster:.02, leaf:.032, dirt:.04, grass:.035, sand:.028,
    snow:.02, leather:.02, skin:.008, parchment:.012, metal:.014, fur:.02};
  var matCache = {};
  function std(hex, o){
    o = o || {};
    var rough = (typeof o.rough === 'number' ? o.rough : .85);
    var metal = (typeof o.metal === 'number' ? o.metal : 0);
    var map = o.map || (metal >= .5 ? metalTex : null); // bare metal gets brushed grain
    // Shared-material cache: identical surfaces share one material
    // (fewer programs/state changes). Emissive and transparent
    // materials stay unique — game code recolours/fades those
    // per-instance (sanctuary crystals, windows, shades).
    var cacheKey = null;
    if(!o.emissive && !o.unique){
      cacheKey = [hex, rough, metal, map ? map.uuid : '-', o.flat ? 1 : 0, o.side || 0, o.transparent ? (o.opacity != null ? o.opacity : 1) : '-',
        (typeof o.env === 'number' ? o.env : '-')].join('|');
      if(matCache[cacheKey]) return matCache[cacheKey];
    }
    var m = new THREE.MeshStandardMaterial({
      color: hex, roughness: rough, metalness: metal, map: map
    });
    if(map){
      var dm = derivedMaps(map);
      if(dm){
        m.bumpMap = dm.bump;
        m.bumpScale = (typeof o.bump === 'number') ? o.bump
          : (BUMP_SCALE[map.userData.artKey] != null ? BUMP_SCALE[map.userData.artKey] : .03);
        m.roughnessMap = dm.rough;
      }
    }
    // Environment reflection by material class: metals and glossy
    // crystal/ice/water-adjacent surfaces pick up the sky; matte
    // cloth/plaster/fur only take a soft bounce.
    m.envMapIntensity = (typeof o.env === 'number') ? o.env
      : (metal >= .5 ? 1.15 : (rough < .3 ? .95 : (rough < .55 ? .6 : .34)));
    m.userData.envBase = m.envMapIntensity;
    if(o.emissive) m.emissive.setHex(o.emissive);
    if(typeof o.emissiveIntensity === 'number') m.emissiveIntensity = o.emissiveIntensity;
    if(o.flat) m.flatShading = true;
    if(o.transparent){ m.transparent = true; m.opacity = (typeof o.opacity === 'number' ? o.opacity : 1); }
    if(o.side) m.side = o.side;
    if(cacheKey) matCache[cacheKey] = m;
    return m;
  }
  function ball(r, w, h){ return new THREE.SphereGeometry(r, w || 20, h || 15); }
  function capsule(r, len){ return new THREE.CapsuleGeometry(r, len, 5, 12); }
  function sball(r, m, sx, sy, sz, x, y, z){
    var ms = new THREE.Mesh(ball(r), m);
    ms.scale.set(sx || 1, sy || 1, sz || 1);
    ms.position.set(x || 0, y || 0, z || 0);
    return ms;
  }
  return {
    woodTex: woodTex, barkTex: barkTex, stoneTex: stoneTex, fabricTex: fabricTex,
    leatherTex: leatherTex, plasterTex: plasterTex, roofTex: roofTex, leafTex: leafTex, skinTex: skinTex,
    dirtTex: dirtTex, roadTex: roadTex, plankTex: plankTex, thatchTex: thatchTex,
    parchmentTex: parchmentTex, grassTex: grassTex, rockTex: rockTex, snowTex: snowTex,
    sandTex: sandTex, metalTex: metalTex, furTex: furTex, derivedMaps: derivedMaps,
    texRepeat: function(tex, rx, ry){ var c = tex.clone(); c.needsUpdate = true;
      c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, ry);
      c.anisotropy = 8; c.userData.artKey = tex.userData.artKey; return c; },
    std: std, ball: ball, capsule: capsule, sball: sball,
    woodMat: function(hex, rough){ return std(hex == null ? 0xffffff : hex, {rough: rough == null ? .78 : rough, map: woodTex}); },
    stoneMat: function(hex, rough){ return std(hex == null ? 0xffffff : hex, {rough: rough == null ? .92 : rough, map: stoneTex}); }
  };
})();
/* Overhaul stage V1: retire MeshLambertMaterial from lit
   surfaces. One traverse after world build swaps every Lambert
   material for a shared ART MeshStandardMaterial (same colour,
   emissive, transparency, side, map), so castle slate, banners,
   sails, clouds, lamps and props all take the same PBR light,
   env bounce and fog as everything else. Idempotent; safe to
   re-run after dynamic builds. No lights are added or removed. */
var _lambertConverted = 0;
function applyMaterialStandard(root){
  if(!root) return 0;
  var n = 0;
  root.traverse(function(o){
    if(!o.isMesh || !o.material) return;
    var mats = Array.isArray(o.material) ? o.material : [o.material];
    var changed = false;
    var out = mats.map(function(m){
      if(!m || !m.isMeshLambertMaterial) return m;
      changed = true; n++;
      var em = (m.emissive && m.emissive.getHex() !== 0) ? m.emissive.getHex() : 0;
      return ART.std(m.color.getHex(), {
        rough: em ? .45 : .88, map: m.map || null,
        emissive: em, emissiveIntensity: em ? (m.emissiveIntensity != null ? m.emissiveIntensity : 1) : 0,
        transparent: !!m.transparent, opacity: (m.opacity != null ? m.opacity : 1),
        side: m.side, env: m.transparent ? .18 : undefined, unique: !!em
      });
    });
    if(changed) o.material = Array.isArray(o.material) ? out : out[0];
  });
  _lambertConverted += n;
  // Cloud materials were converted too — point the day/night
  // clock at the live replacements or clouds would stop tinting.
  if(window.__clouds && window.__cloudMats){
    var seen = [], byOpacity = {};
    window.__clouds.traverse(function(o){
      if(o.isMesh && o.material && !byOpacity[o.material.opacity]){
        byOpacity[o.material.opacity] = o.material; seen.push(o.material);
      }
    });
    if(seen.length >= 2) window.__cloudMats = [seen[0], seen[1]];
    else if(seen.length === 1) window.__cloudMats = [seen[0], seen[0]];
  }
  return n;
}
window.__materialsAudit = function(){
  var counts = {standard:0, lambert:0, basic:0, other:0, meshes:0};
  var mats = {}, texs = {}, bump = 0, roughMaps = 0;
  if(typeof scene !== 'undefined' && scene) scene.traverse(function(o){
    if(!o.isMesh) return; counts.meshes++;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(function(m){
      if(!m) return;
      if(m.isMeshStandardMaterial) counts.standard++;
      else if(m.isMeshLambertMaterial) counts.lambert++;
      else if(m.isMeshBasicMaterial) counts.basic++;
      else counts.other++;
      if(!mats[m.uuid]){ mats[m.uuid] = 1;
        if(m.bumpMap) bump++;
        if(m.roughnessMap) roughMaps++;
        ['map','bumpMap','roughnessMap','normalMap'].forEach(function(k){ if(m[k]) texs[m[k].uuid] = 1; });
      }
    });
  });
  return {counts: counts, uniqueMaterials: Object.keys(mats).length,
    uniqueTextures: Object.keys(texs).length, materialsWithBump: bump,
    materialsWithRoughnessMap: roughMaps, lambertConverted: _lambertConverted};
};
function humanoid(skin, tunic, hairColor, hairStyle, bodyId, accessory, opts){
  opts = opts || {};
  /* V4 humanoids: fused SDF segments, shared cached geometries,
     merged by material (assets/humanoids.js). Legacy builder
     below remains as fallback if that file failed to load. */
  if(window.EoUHumanoid){ try{ return EoUHumanoid.build(skin,tunic,hairColor,hairStyle,bodyId,accessory,opts); }
    catch(e){ if(window.console) console.warn('[V4 humanoid] fallback: '+e.message); } }
  var face = opts.face || 'bright';
  var height = (typeof opts.height === 'number') ? opts.height : 1;
  var buildF = (typeof opts.build === 'number') ? opts.build : 1;
  var grp = new THREE.Group();
  /* ---- Materials: standard PBR surfaces, one per substance ----
     Skin is satin (roughness .55) with a faint pore texture so it
     never reads as plastic; cloth is woven fabric at .92; leather
     carries grain; gold is real metal (.85 metalness, .3 rough). */
  var skinM = ART.std(skin, {rough:.55, map:ART.skinTex});
  var skinShadeM = ART.std(new THREE.Color(skin).multiplyScalar(.84).getHex(), {rough:.62, map:ART.skinTex});
  var tunicM = ART.std(tunic, {rough:.92, map:ART.fabricTex});
  var tunicDarkM = ART.std(new THREE.Color(tunic).multiplyScalar(.6).getHex(), {rough:.95, map:ART.fabricTex});
  var clothM = ART.std(opts.trouserColor!=null?opts.trouserColor:0x3f342a, {rough:.95, map:ART.fabricTex});
  var clothDarkM = ART.std(opts.trouserColor!=null?new THREE.Color(opts.trouserColor).multiplyScalar(.68).getHex():0x2a211b, {rough:.95, map:ART.fabricTex});
  var leatherM = ART.std(opts.bootColor!=null?opts.bootColor:0x8a5f36, {rough:.66, map:ART.leatherTex});
  var gloveM = opts.gloveColor!=null ? ART.std(opts.gloveColor, {rough:.8, map:ART.fabricTex}) : skinM;
  var leatherDarkM = ART.std(0x5f4126, {rough:.72, map:ART.leatherTex});
  var goldM = ART.std(0xd9a441, {rough:.3, metal:.85, emissive:0x2a1a00});
  var hairM = ART.std(hairColor, {rough:.48, map:ART.furTex});
  var hairDarkM = ART.std(new THREE.Color(hairColor).multiplyScalar(.7).getHex(), {rough:.55, map:ART.furTex});
  var bf = (bodyId==='slim' ? .84 : bodyId==='sturdy' ? 1.2 : 1) * buildF;
  var gender = opts.gender || 'boy';
  var shF = gender==='girl' ? .92 : 1.05;   // shoulder breadth
  var hipF = gender==='girl' ? 1.07 : 1;    // pelvis width
  var jawF = gender==='girl' ? .92 : 1;     // slimmer jaw
  function part(mesh, p){ mesh.userData.part = p; return mesh; }
  function box(w, h, d, m, x, y, z){ var ms = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); ms.position.set(x||0, y||0, z||0); return ms; }
  function ball(r, m, x, y, z, sx, sy, sz){ return ART.sball(r, m, sx, sy, sz, x, y, z); }
  function cap(r, len, m, x, y, z){ var ms = new THREE.Mesh(ART.capsule(r, len), m); ms.position.set(x||0, y||0, z||0); return ms; }

  // ---- Hips / pelvis (root of the body chain) ----
  var hips = new THREE.Group(); hips.position.y = .98; grp.add(hips);
  var pelvis = part(ball(.295, clothM, 0, .0, 0, 1.12*bf*hipF, .74, .88), 'cloth'); hips.add(pelvis);
  // Flared tunic skirt — an open lathed cone, not two flat slabs
  var skirtPts = [];
  [[.365,-.24],[.345,-.12],[.325,.02],[.30,.14]].forEach(function(p){ skirtPts.push(new THREE.Vector2(p[0]*bf, p[1])); }); // fitted overskirt — a short, close hem over the belt line, not a flared skirt
  var skirt = part(new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 18), tunicDarkM), 'tunicDark');
  skirt.scale.z = .86; hips.add(skirt);
  // Belt: a proper band with a metal buckle and hanging pouches
  var belt = new THREE.Mesh(new THREE.CylinderGeometry(.315*bf, .325*bf, .10, 18), leatherM);
  belt.scale.z = .84; belt.position.y = .13; hips.add(belt);
  var buckle = ball(.055, goldM, 0, .13, .265*bf+.02, 1.25, .8, .5); hips.add(buckle);
  var pouchL = ball(.085, leatherDarkM, -.26*bf, .02, .15, .95, 1.15, .7); hips.add(pouchL);
  var pouchR = ball(.085, leatherDarkM, .26*bf, .02, .15, .95, 1.15, .7); hips.add(pouchR);
  var pouchFlapL = ball(.07, leatherM, -.26*bf, .09, .17, .95, .5, .6); hips.add(pouchFlapL);
  var pouchFlapR = ball(.07, leatherM, .26*bf, .09, .17, .95, .5, .6); hips.add(pouchFlapR);

  // ---- Torso: a lathed profile — waist, chest, shoulders in one
  // smooth sculpted form, elliptical in cross-section ----
  var torso = new THREE.Group(); torso.position.y = .10; hips.add(torso);
  var prof = [[.02,0],[.285,.0],[.325,.15],[.35,.34],[.325,.50],[.235,.60],[.02,.635]];
  var lathePts = prof.map(function(p){ return new THREE.Vector2(p[0]*bf, p[1]); });
  var chest = part(new THREE.Mesh(new THREE.LatheGeometry(lathePts, 22), tunicM), 'tunic');
  chest.scale.z = .8; chest.position.y = .02; torso.add(chest);
  // Shoulder masses flow out of the torso silhouette
  var shPadL = part(ball(.125, tunicM, -.315*bf*shF, .545, 0, 1, .85, 1), 'tunic'); torso.add(shPadL);
  var shPadR = part(ball(.125, tunicM, .315*bf*shF, .545, 0, 1, .85, 1), 'tunic'); torso.add(shPadR);
  // Front chest panel — a curved shell following the lathe, with a
  // diagonal leather strap and gold buttons down its centre
  var panel = part(new THREE.Mesh(new THREE.CylinderGeometry(.352*bf, .335*bf, .36, 14, 1, true, -.58, 1.16), tunicDarkM), 'tunicDark');
  panel.scale.z = .8; panel.position.y = .36; panel.material.side = THREE.DoubleSide; torso.add(panel);
  var strap = cap(.032, .44, leatherM, .07, .36, .245*bf); strap.rotation.z = .52; strap.rotation.x = .12; torso.add(strap);
  [.50,.38,.26].forEach(function(by2){ var btn = new THREE.Mesh(ART.ball(.02, 10, 8), goldM); btn.position.set(-.045, by2, .272*bf+.008); torso.add(btn); });
  var collar = part(new THREE.Mesh(new THREE.TorusGeometry(.155*bf, .042, 10, 20), tunicDarkM), 'tunicDark');
  collar.rotation.x = Math.PI/2; collar.position.y = .625; collar.scale.y = 1; torso.add(collar);
  // Explorer pack + bedroll on the back — rounded, strapped, worn
  var pack = ball(.30, leatherM, 0, .34, -.31, .78*bf, .82, .34); torso.add(pack);
  var packFlap = ball(.26, leatherDarkM, 0, .47, -.335, .72*bf, .4, .3); torso.add(packFlap);
  var roll = cap(.075, .34*bf, ART.std(0x9a7a52, {rough:.9, map:ART.fabricTex}), 0, .665, -.30); roll.rotation.z = Math.PI/2; torso.add(roll);
  [-.16,.16].forEach(function(sx2){ var pst = box(.05, .3, .02, leatherDarkM, sx2*bf, .34, -.415); torso.add(pst); });
  // Neck: tapered, with a trapezius slope into the shoulders
  var trap = ball(.16, skinM, 0, .655, 0, 1.35*bf, .55, .8); torso.add(trap);
  var neck = part(new THREE.Mesh(new THREE.CylinderGeometry(.082, .105, .15, 14), skinM), 'skin'); neck.position.y = .72; torso.add(neck);

  // ---- Head: a designed face — cranium, jaw, chin, cheekbones,
  // brow ridge, lidded eyes with iris and glint, a bridged nose ----
  var head = new THREE.Group(); head.position.y = .78; torso.add(head);
  var skull = part(ball(.285, skinM, 0, .175, -.01, .96, 1.06, .94), 'skin'); head.add(skull);
  var jaw = part(ball(.195, skinM, 0, .045, .045, .98*jawF, .78, .88), 'skin'); head.add(jaw);
  var chin = ball(.055, skinM, 0, -.015, .155, 1, .68, .8); head.add(chin);
  var cheekboneL = ball(.07, skinM, -.175, .115, .155, 1, .75, .8); head.add(cheekboneL);
  var cheekboneR = ball(.07, skinM, .175, .115, .155, 1, .75, .8); head.add(cheekboneR);
  var browRidge = ball(.16, skinM, 0, .245, .175, 1.25, .42, .6); head.add(browRidge);
  // Nose: bridge + tip + wings, one continuous read from any angle
  var noseBridge = cap(.017, .05, skinM, 0, .175, .262); noseBridge.rotation.x = .28; head.add(noseBridge);
  var noseTip = part(ball(.034, skinM, 0, .122, .282), 'skin'); head.add(noseTip);
  var wingL = ball(.015, skinShadeM, -.03, .104, .262); head.add(wingL);
  var wingR = ball(.015, skinShadeM, .03, .104, .262); head.add(wingR);
  // Ears with an inner ear, set into the skull sides
  var earL = part(ball(.058, skinM, -.278, .165, 0, .42, 1, .68), 'skin'); head.add(earL);
  var earR = part(ball(.058, skinM, .278, .165, 0, .42, 1, .68), 'skin'); head.add(earR);
  var innerL = ball(.03, skinShadeM, -.292, .165, .008, .3, .7, .5); head.add(innerL);
  var innerR = ball(.03, skinShadeM, .292, .165, .008, .3, .7, .5); head.add(innerR);
  // Eyes: white, iris, pupil, glint — plus a skin eyelid shell whose
  // drop carries the expression (calm = heavy-lidded)
  var whiteM = ART.std(0xf6f1e7, {rough:.3});
  var irisM = ART.std(0x4a3220, {rough:.25});
  var pupilM = new THREE.MeshBasicMaterial({color:0x120d0a});
  var glintM = new THREE.MeshBasicMaterial({color:0xffffff});
  function eye(x){
    var eg = new THREE.Group(); eg.position.set(x, .20, .242);
    var w = new THREE.Mesh(ART.ball(.036, 12, 10), whiteM); w.scale.set(1, 1.0, .62); eg.add(w);
    var ir = new THREE.Mesh(ART.ball(.019, 10, 8), irisM); ir.position.set(0, .002, .02); eg.add(ir);
    var pu = new THREE.Mesh(ART.ball(.010, 8, 6), pupilM); pu.position.set(0, .002, .034); eg.add(pu);
    var gl = new THREE.Mesh(ART.ball(.007, 6, 5), glintM); gl.position.set(.009, .013, .037); eg.add(gl);
    var lid = ball(.046, skinShadeM, 0, 0, -.002, 1.08, 1, .7);
    lid.position.y = (face==='calm') ? .018 : .021; lid.scale.y = (face==='calm') ? .64 : .56; // heavier lids on every face — a calmer, less wide-eyed read
    eg.add(lid);
    return eg;
  }
  head.add(eye(-.10)); head.add(eye(.10));
  var browM = ART.std(new THREE.Color(hairColor).multiplyScalar(.8).getHex(), {rough:.6});
  function brow(x, ang){
    var b = cap(.012, .062, browM, x, .288, .252); b.rotation.z = Math.PI/2 + ang; b.rotation.y = x < 0 ? .18 : -.18; return b;
  }
  var lipM = ART.std(gender==='girl' ? 0xc06a72 : 0xa85a4c, {rough:.5});
  if(face==='calm'){
    head.add(brow(-.10, .06)); head.add(brow(.10, -.06));
    var mouthC = cap(.009, .045, lipM, 0, .045, .243); mouthC.rotation.z = Math.PI/2; head.add(mouthC);
  } else if(face==='bold'){
    head.add(brow(-.10, -.4)); head.add(brow(.10, .4));
    var mouthB = cap(.009, .052, lipM, 0, .042, .243); mouthB.rotation.z = Math.PI/2 - .07; head.add(mouthB);
  } else { // bright
    head.add(brow(-.10, .16)); head.add(brow(.10, -.16));
    var smile = new THREE.Mesh(new THREE.TorusGeometry(.052, .010, 8, 14, Math.PI), lipM);
    smile.position.set(0, .072, .246); smile.rotation.z = Math.PI; smile.rotation.x = .15; head.add(smile);
  }
  var cheekM = ART.std(0xdd8a72, {rough:.75});
  var cheekL = ball(.052, cheekM, -.15, .082, .228); cheekL.scale.set(1, .68, .42); head.add(cheekL);
  var cheekR = ball(.052, cheekM, .15, .082, .228); cheekR.scale.set(1, .68, .42); head.add(cheekR);
  var lip = ball(.036, lipM, 0, .05, .238, 1.05, .42, .5); head.add(lip);
  if(face!=='calm' || gender==='girl'){
    var lashM = new THREE.MeshBasicMaterial({color:0x1c1512});
    var lashL = box(.09, .013, .01, lashM, -.10, .246, .256); lashL.rotation.z = .12; head.add(lashL);
    var lashR = box(.09, .013, .01, lashM, .10, .246, .256); lashR.rotation.z = -.12; head.add(lashR);
  }
  // ---- Hair: a sculpted cap (a true partial sphere, not a ball
  // sunk into the skull) plus style-specific strands and locks ----
  var hairG = new THREE.Group(); head.add(hairG);
  function hairCap(r, drop){
    var geo = new THREE.SphereGeometry(r, 22, 16, 0, Math.PI*2, 0, Math.PI * (drop || .58));
    var m = new THREE.Mesh(geo, hairM); m.position.set(0, .185, -.015); m.rotation.x = -.18;
    m.scale.set(.99, 1.02, .97); return part(m, 'hair');
  }
  if(hairStyle==='long'){
    hairG.add(hairCap(.298, .62));
    for(var li = -2; li <= 2; li++){ // back fall: five rounded locks
      var lock = part(cap(.052, .34, li % 2 ? hairM : hairDarkM, li * .085, -.16, -.225 - Math.abs(li) * .012), 'hair');
      lock.rotation.x = .1; hairG.add(lock);
    }
    var sideLockL = part(cap(.045, .3, hairM, -.272, -.06, .03), 'hair'); hairG.add(sideLockL);
    var sideLockR = part(cap(.045, .3, hairM, .272, -.06, .03), 'hair'); hairG.add(sideLockR);
    for(var bs2 = 0; bs2 < 4; bs2++){ var bseg = part(ball(.072, hairDarkM, .10, -.30 - bs2 * .115, -.235), 'hair'); bseg.scale.set(.85, .9, .85); hairG.add(bseg); }
    var braidTie = new THREE.Mesh(new THREE.TorusGeometry(.058, .017, 8, 14), goldM); braidTie.position.set(.10, -.76, -.235); braidTie.rotation.x = .4; hairG.add(braidTie);
    var fringeL2 = part(cap(.03, .3, hairM, 0, .33, .235), 'hair'); fringeL2.rotation.z = Math.PI/2; fringeL2.rotation.x = .3; hairG.add(fringeL2);
  } else if(hairStyle==='knot'){
    hairG.add(hairCap(.295, .56));
    var bun = part(ball(.125, hairM, 0, .50, -.05, 1, .92, 1), 'hair'); hairG.add(bun);
    var tie = new THREE.Mesh(new THREE.TorusGeometry(.082, .02, 8, 16), goldM); tie.position.set(0, .425, -.04); tie.rotation.x = .5; hairG.add(tie);
    var stick = cap(.013, .26, goldM, .03, .54, -.04); stick.rotation.z = 1.05; hairG.add(stick);
    var fringeK2 = part(cap(.03, .28, hairM, 0, .325, .235), 'hair'); fringeK2.rotation.z = Math.PI/2; fringeK2.rotation.x = .3; hairG.add(fringeK2);
    var sideKL = part(cap(.035, .12, hairM, -.282, .15, .01), 'hair'); hairG.add(sideKL);
    var sideKR = part(cap(.035, .12, hairM, .282, .15, .01), 'hair'); hairG.add(sideKR);
  } else if(hairStyle==='ponytail'){ // canon girl: swept-back hair, tied tail down the back
    hairG.add(hairCap(.298, .60));
    var fringeP = part(cap(.03, .3, hairM, 0, .335, .235), 'hair'); fringeP.rotation.z = Math.PI/2; fringeP.rotation.x = .3; hairG.add(fringeP);
    var sidePL = part(cap(.04, .16, hairM, -.278, .08, .02), 'hair'); hairG.add(sidePL);
    var sidePR = part(cap(.04, .16, hairM, .278, .08, .02), 'hair'); hairG.add(sidePR);
    var tieP = new THREE.Mesh(new THREE.TorusGeometry(.075, .022, 8, 16), ART.std(0x2e7f86, {rough:.7}));
    tieP.position.set(0, .40, -.235); tieP.rotation.x = .7; hairG.add(tieP);
    var tailPts = [[0,.38,-.26,.085],[.01,.20,-.33,.078],[-.01,0,-.36,.068],[.01,-.20,-.35,.056],[0,-.38,-.31,.042]];
    tailPts.forEach(function(p, pi){
      var seg = part(ball(p[3], pi % 2 ? hairDarkM : hairM, p[0], p[1], p[2], .9, 1.25, .9), 'hair');
      hairG.add(seg);
    });
  } else if(hairStyle==='cap'){ // canon boy: explorer cap with leaf emblem over short hair
    hairG.add(hairCap(.292, .48));
    var sideCL = part(cap(.038, .1, hairM, -.283, .155, 0), 'hair'); hairG.add(sideCL);
    var sideCR = part(cap(.038, .1, hairM, .283, .155, 0), 'hair'); hairG.add(sideCR);
    var napeC = part(cap(.04, .2, hairDarkM, 0, .06, -.245), 'hair'); napeC.rotation.z = Math.PI/2; hairG.add(napeC);
    var capM = ART.std(tunic, {rough:.85, map:ART.fabricTex});
    var capDome = part(ball(.305, capM, 0, .225, -.02, 1.0, .78, .98), 'tunic'); hairG.add(capDome);
    var brim = part(ball(.19, capM, 0, .285, .30, 1.25, .16, 1.0), 'tunic'); hairG.add(brim);
    var emblem = part(ball(.055, ART.std(0x58a83e, {rough:.6}), 0, .345, .265, .75, 1.15, .35), 'tunic');
    emblem.rotation.z = .5; hairG.add(emblem);
    var capBtn = ball(.032, capM, 0, .465, -.02); hairG.add(capBtn);
  } else { // short — cropped cap with separated fringe strands
    hairG.add(hairCap(.292, .48)); // a higher hairline — a cap of hair, not a bowl pulled down over the skull
    for(var st2 = 0; st2 < 7; st2++){ // separated fringe strands, varied lengths and tones
      var str2 = part(cap(.024, .06 + (st2 % 3) * .022, st2 % 2 ? hairM : hairDarkM, -.162 + st2 * .054, .322 - (st2 % 2) * .012, .243), 'hair');
      str2.rotation.x = .42; str2.rotation.z = (st2 - 3) * .05; hairG.add(str2);
    }
    for(var sw2 = 0; sw2 < 3; sw2++){ // swept strands across the crown, breaking up the cap's smooth dome
      var swp = part(cap(.028, .13, sw2 % 2 ? hairDarkM : hairM, -.09 + sw2 * .09, .415, .10 - sw2 * .05), 'hair');
      swp.rotation.z = Math.PI/2 - .25; swp.rotation.x = .35 + sw2 * .22; hairG.add(swp);
    }
    var sideSL = part(cap(.038, .1, hairM, -.283, .155, 0), 'hair'); hairG.add(sideSL);
    var sideSR = part(cap(.038, .1, hairM, .283, .155, 0), 'hair'); hairG.add(sideSR);
    var nape = part(cap(.04, .2, hairDarkM, 0, .06, -.245), 'hair'); nape.rotation.z = Math.PI/2; hairG.add(nape);
  }
  // ---- Accessories ----
  var bandMesh = null;
  if(accessory==='bandana'){
    var bdMat = ART.std(0x7a2e2e, {rough:.9, map:ART.fabricTex});
    var bd = part(ball(.30, bdMat, 0, .235, -.01, .99, .8, .97), 'hair'); hairG.add(bd);
    var knot = ball(.05, bdMat, .295, .16, -.09, 1, 1.3, .8); hairG.add(knot);
    var tailB = cap(.028, .09, bdMat, .31, .05, -.1); tailB.rotation.z = .3; hairG.add(tailB);
  }
  if(accessory==='feather'){
    var fMat = ART.std(0x63b3ed, {rough:.6});
    var ft = ball(.16, fMat, .31, .44, 0, .28, 1.35, .1); ft.rotation.z = -.5; hairG.add(ft);
    var ftShaft = cap(.008, .3, ART.std(0xe8e2d2, {rough:.6}), .285, .40, 0); ftShaft.rotation.z = -.5; hairG.add(ftShaft);
    var ft2 = ball(.12, ART.std(0x8ad9c2, {rough:.6}), .365, .375, -.03, .26, 1.2, .09); ft2.rotation.z = -.75; hairG.add(ft2);
  }
  if(accessory==='scarf'){
    var scMat = ART.std(0xb8432c, {rough:.92, map:ART.fabricTex});
    var sc = new THREE.Mesh(new THREE.TorusGeometry(.195, .062, 12, 22), scMat); sc.rotation.x = Math.PI/2; sc.position.y = .655; torso.add(sc);
    var tail = cap(.045, .16, scMat, .145, .47, .235); tail.rotation.x = .18; torso.add(tail);
    var tail2 = cap(.038, .11, scMat, .20, .50, .22); tail2.rotation.x = .22; tail2.rotation.z = -.2; torso.add(tail2);
  }
  if(accessory==='pendant'){
    var cord = new THREE.Mesh(new THREE.TorusGeometry(.148, .013, 8, 22), leatherDarkM); cord.position.set(0, .52, .195); cord.rotation.x = .35; torso.add(cord);
    var pd = new THREE.Mesh(new THREE.OctahedronGeometry(.072), goldM); pd.position.set(0, .375, .295); torso.add(pd);
  }
  // Cloak: a curved sheet (bent plane, double-sided woven cloth with
  // a gold clasp at each shoulder) that the animator sways
  var cloakG = new THREE.Group(); cloakG.position.set(0, .60, -.27); torso.add(cloakG);
  (function(){
    var cg2 = new THREE.PlaneGeometry(.5*bf, .68, 6, 5);
    var pos = cg2.attributes.position;
    for(var vi = 0; vi < pos.count; vi++){
      var vx = pos.getX(vi);
      pos.setZ(vi, -(vx*vx) * 1.15 - .015);
    }
    cg2.computeVertexNormals();
    var cloak = part(new THREE.Mesh(cg2, ART.std(new THREE.Color(tunic).multiplyScalar(.6).getHex(), {rough:.95, map:ART.fabricTex, side:THREE.DoubleSide})), 'tunicDark');
    cloak.position.set(0, -.33, -.015); cloakG.add(cloak);
    var hem2 = box(.5*bf, .035, .02, goldM, 0, -.655, -.045); cloakG.add(hem2);
  })();
  var claspL = ball(.032, goldM, -.20*bf, .585, -.245); torso.add(claspL);
  var claspR = ball(.032, goldM, .20*bf, .585, -.245); torso.add(claspR);

  // ---- Arms: shoulder → elbow → hand. Rounded capsule limbs,
  // a palm with four capsule fingers and a thumb ----
  function makeArm(side){
    var sh = new THREE.Group(); sh.position.set(side*.40*bf*shF, .58, 0); torso.add(sh);
    var pad = part(ball(.115, tunicM, 0, .01, 0, 1, .9, 1), 'tunic'); sh.add(pad);
    var upper = part(cap(.082, .26, tunicM, 0, -.21, 0), 'tunic'); sh.add(upper);
    var el = new THREE.Group(); el.position.y = -.42; sh.add(el); // longer upper arm — hands now fall to mid-thigh, not the waist
    var elbowBall = ball(.068, tunicDarkM, 0, 0, 0); el.add(elbowBall);
    var fore = part(cap(.064, .24, gloveM, 0, -.185, 0), 'skin'); el.add(fore);
    var cuff = part(new THREE.Mesh(new THREE.TorusGeometry(.07, .02, 8, 16), tunicDarkM), 'tunicDark');
    cuff.rotation.x = Math.PI/2; cuff.position.y = -.06; el.add(cuff);
    var palm = part(ball(.082, gloveM, 0, -.46, .008, .95, .62, 1.12), 'skin'); el.add(palm); // a bigger, clearly visible hand
    for(var fgi = 0; fgi < 4; fgi++){
      var fg2 = cap(.0145, .05, gloveM, -.049 + fgi * .033, -.545, .024); fg2.rotation.x = .14; el.add(fg2);
      var tip = ball(.015, gloveM, -.049 + fgi * .033, -.585, .032); el.add(tip);
    }
    var thb = cap(.015, .046, gloveM, .08, -.51, .034); thb.rotation.z = -.55; thb.rotation.x = .2; el.add(thb);
    var wrap = new THREE.Mesh(new THREE.TorusGeometry(.068, .019, 8, 16), leatherM); wrap.rotation.x = Math.PI/2; wrap.position.y = -.395; el.add(wrap);
    if(side < 0){ // Unity Band on the left wrist — polished gold segments + a living gem
      bandMesh = new THREE.Mesh(new THREE.TorusGeometry(.086, .027, 12, 22), goldM); bandMesh.rotation.x = Math.PI/2; bandMesh.position.y = -.35; el.add(bandMesh);
      var gem = new THREE.Mesh(new THREE.OctahedronGeometry(.045), ART.std(0x8ad9c2, {rough:.2, emissive:0x2c7a64, emissiveIntensity:.9})); gem.position.set(0, -.35, .085); el.add(gem);
      for(var sgm = 0; sgm < 8; sgm++){ var sang = sgm/8 * Math.PI*2; var segm = new THREE.Mesh(new THREE.BoxGeometry(.028, .02, .028), sgm===0 ? gem.material : goldM); segm.position.set(Math.sin(sang) * .088, -.35, Math.cos(sang) * .088); el.add(segm); }
      bandMesh.userData.gem = gem;
    }
    return {sh:sh, el:el};
  }
  var armL = makeArm(-1), armR = makeArm(1);

  // ---- Legs: hip → knee → ankle → boot. Capsule thigh and shin;
  // the boot is sculpted — rounded toe, heel and a dark sole ----
  function makeLeg(side){
    var hip = new THREE.Group(); hip.position.set(side*.17*bf, -.06, 0); hips.add(hip);
    var thigh = part(cap(.112, .22, clothM, 0, -.20, 0), 'cloth'); hip.add(thigh);
    var knee = new THREE.Group(); knee.position.y = -.42; hip.add(knee);
    var kneeBall = ball(.082, clothDarkM, 0, 0, .01); knee.add(kneeBall);
    var shin = part(cap(.084, .20, clothDarkM, 0, -.185, 0), 'cloth'); knee.add(shin);
    var cuffB = new THREE.Mesh(new THREE.TorusGeometry(.10, .027, 8, 16), leatherM); cuffB.rotation.x = Math.PI/2; cuffB.position.y = -.345; knee.add(cuffB);
    var ankle = new THREE.Group(); ankle.position.y = -.40; knee.add(ankle);
    var bootMain = ball(.105, leatherM, 0, -.025, .03, .82, .52, 1.3); ankle.add(bootMain);
    var toe = ball(.082, leatherM, 0, -.042, .165, .95, .5, 1.0); ankle.add(toe);
    var heel = ball(.075, leatherDarkM, 0, -.05, -.095, .9, .55, .7); ankle.add(heel);
    var sole = box(.185, .032, .36, clothDarkM, 0, -.092, .05); ankle.add(sole);
    var bootStrap = new THREE.Mesh(new THREE.TorusGeometry(.088, .014, 8, 16), leatherDarkM); bootStrap.rotation.x = Math.PI/2; bootStrap.position.y = .01; ankle.add(bootStrap);
    var bootBuckle = ball(.02, goldM, .085, .005, .03, 1, .8, .5); ankle.add(bootBuckle);
    return {hip:hip, knee:knee, foot:ankle};
  }
  var legL = makeLeg(-1), legR = makeLeg(1);

  var blob = makeBlobShadow(1.3); blob.position.y = .045; grp.add(blob);
  grp.scale.set(1, height, 1);
  grp.userData.rig = { hips:hips, torso:torso, head:head, cloak:cloakG, hair:hairG,
    shoulderL:armL.sh, elbowL:armL.el, shoulderR:armR.sh, elbowR:armR.el,
    hipL:legL.hip, kneeL:legL.knee, hipR:legR.hip, kneeR:legR.knee,
    footL:legL.foot, footR:legR.foot,
    band:bandMesh, hipsBaseY:.98 };
  grp.userData.armL = armL.sh; grp.userData.armR = armR.sh; grp.userData.legL = legL.hip; grp.userData.legR = legR.hip;
  return grp;
}

/* ---------- Character animation ----------
   One pose solver for the player, NPCs and the editor preview.
   Locomotion (idle breathing / walk / run) is blended with a
   timed action overlay (strike, skill, surge, gather, bond,
   scan, mend, talk); every joint is damped toward its target
   so transitions are smooth, never snapping. */
var CHAR_ACTIONS = { strike:.45, skill:.7, surge:.9, gather:.55, bond:1.15, scan:.85, mend:.85, talk:1.0 };
var charAction = { name:null, t:0, dur:0 };
function triggerCharAction(name){
  if(!CHAR_ACTIONS[name]) return;
  charAction.name=name; charAction.t=0; charAction.dur=CHAR_ACTIONS[name];
}
function dampAngle(cur, target, lambda, dt){ return cur + (target-cur)*Math.min(1, lambda*dt); }
/* ---------- Speed-matched gait ----------
   The gait is driven by how fast the character is ACTUALLY moving
   over the ground, not by a fixed metronome. Stride amplitude grows
   with speed (a stroll swings the legs a little, a sprint a lot),
   and the phase advances by DISTANCE travelled: one step (half a
   cycle, π of phase) covers exactly one stride length on the
   ground, so a planted foot travels backwards under the body at
   the same speed the ground passes beneath it — no foot sliding,
   and steps per second rise and fall with travel speed. */
var LEG_LEN=.92; // hip pivot height above the ground
function gaitParams(speed){
  var run=Math.max(0, Math.min(1, (speed-6.4)/3.6));       // 0 at walk pace, 1 at full sprint
  var amp=Math.max(.38, Math.min(1.08, .34 + speed*.075)); // hip swing amplitude, radians
  return { run:run, amp:amp, stride:2*LEG_LEN*Math.sin(amp) };
}
function phaseForDistance(dist, speed){
  if(!(dist>0)) return 0;
  var g=gaitParams(Math.max(speed,.8));
  return dist*Math.PI/g.stride;
}
function angWrap(d){ while(d>Math.PI) d-=Math.PI*2; while(d<-Math.PI) d+=Math.PI*2; return d; }
function gBump(u, centre, width){ var d=angWrap(u-centre); return Math.exp(-(d*d)/(width*width)); }
/* Pose for one leg at leg-phase u, where the hip angle is
   A·sin(u) (positive = leg swung back). Heel strike lands at
   u = 3π/2 (leg at its front extreme), toe-off at u = π/2 (leg at
   its back extreme); stance is the half-cycle between them going
   forward through 2π, swing the other half. Returns hip swing,
   knee flexion and ankle pitch built from the real phases of a
   stride: heel strike → loading dip → mid-stance extension →
   push-off bend, then a high swing-through flexion that clears
   the ground and reaches forward for the next strike. */
function legPose(u, A, runF, envF, out){ legPose.__out = out;
  var cyc=((u%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
  var HS=Math.PI*1.5, TO=Math.PI*.5, HALF=Math.PI;
  var inStance = (cyc>=HS || cyc<=TO);
  var sf = inStance ? ((cyc>=HS ? cyc-HS : cyc+Math.PI*2-HS)/HALF) : 0;   // 0 heel strike → 1 toe-off
  var wf = inStance ? 0 : ((cyc-TO)/HALF);                                 // 0 toe-off → 1 heel strike
  var knee=.035;
  if(inStance){
    knee += (.20+.10*runF)*Math.exp(-Math.pow((sf-.16)/.14,2));           // loading response: knee softens as weight lands
    knee += (.34+.26*runF)*Math.pow(Math.max(0,(sf-.58)/.42),2);          // pre-swing: knee bends into push-off
  } else {
    knee += (.95+.45*runF)*Math.pow(Math.max(0, Math.sin(Math.PI*Math.pow(wf,.85))), 1.2); // swing-through flexion
  }
  knee *= envF;
  var foot=.02*envF;
  foot += -.20*envF*gBump(u, HS, .30);                                    // toe up into heel strike
  if(inStance) foot += (.50+.32*runF)*envF*Math.pow(Math.min(1, Math.max(0,(sf-.52)/.48)), 1.6); // heel rise → toe drive
  foot += (.20+.13*runF)*envF*gBump(u, TO+.34, .36);                      // plantarflexion carried out of toe-off
  foot += -.13*envF*gBump(u, TO+1.15, .55);                               // dorsiflex to clear the ground mid-swing
  var __o = legPose.__out; __o.hip = A*Math.sin(u); __o.knee = knee; __o.foot = foot; return __o;
}
var __legScratchL = {}, __legScratchR = {}, __poseT = {};
function animateHumanoid(mesh, dt, o){
  var rig = mesh && mesh.userData && mesh.userData.rig; if(!rig) return;
  o = o || {};
  var t = o.time || 0, move = o.move || 0, ph = o.phase || 0;
  var amp = Math.min(1, Math.abs(move));
  // Travel speed (units/sec) drives the stride: callers pass their
  // measured ground speed; fall back to the move blend for callers
  // that only know how hard they are trying to move.
  var spd = (typeof o.speed==='number') ? Math.abs(o.speed) : Math.abs(move)*6.4;
  var gait = gaitParams(spd);
  var envF = Math.min(1, amp*1.35);              // stride envelope — reaches full swing quickly, eases out at a stop
  var runF = gait.run * envF;
  var A = gait.amp * envF;                        // hip swing amplitude for this stride
  var sw = Math.sin(ph), cw = Math.cos(ph);
  var breath = Math.sin(t*1.7 + (o.seed||0));
  var legL = legPose(ph, A, runF, envF, __legScratchL), legR = legPose(ph+Math.PI, A, runF, envF, __legScratchR);
  var bobAmp = (.045 + .04*runF) * envF;
  // Locomotion targets — legs from the gait solver above; arms
  // counter-swing against the same-side leg, elbows pumping more
  // and holding a runner's bend as speed builds; pelvis rolls and
  // rotates with the stride while the torso counter-rotates and
  // leans into the run.
  var T = __poseT;
  T.hipL = legL.hip; T.hipR = legR.hip;
  T.kneeL = legL.knee + .04; T.kneeR = legR.knee + .04;
  T.footL = legL.foot; T.footR = legR.foot;
  T.shL = -sw*(.50+.38*runF)*envF; T.shR = sw*(.50+.38*runF)*envF;
  T.elL = -.30 - .18*envF - .52*runF - Math.max(0,-sw)*(.28+.25*runF)*envF;
  T.elR = -.30 - .18*envF - .52*runF - Math.max(0, sw)*(.28+.25*runF)*envF;
  T.shLz = .10 + .05*envF; T.shRz = -.10 - .05*envF;
  T.torsoX = .04*envF + runF*.13 + .02*Math.sin(ph*2)*envF + breath*.012*(1-amp);
  T.torsoY = sw*.06*envF; T.torsoZ = Math.sin(t*.45+(o.seed||0))*.028*(1-amp) + cw*.03*envF;
  T.headX = -.03*envF - runF*.05 + breath*.01; T.headY = -sw*.05*envF;
  T.hipsY = rig.hipsBaseY - bobAmp*Math.abs(sw) - .05*runF + breath*.008*(1-amp);
  T.hipsRotY = -.09*sw*envF; T.hipsRotZ = .05*Math.sin(ph+.6)*envF;
  T.rootY = 0;
  // Seated rider pose (Phil 2026-12-12): mounted characters SIT
  // astride the Kinari — thighs forward and spread, knees bent,
  // hands forward holding on, pelvis settled — never walking in
  // place above the mount. Blends in/out via rig.seatBlend so
  // mounting/dismounting eases; action overlays still apply.
  rig.seatBlend = dampAngle(rig.seatBlend||0, o.seated?1:0, 11, Math.max(dt,.016));
  if(rig.seatBlend>0.001){
    var sb=rig.seatBlend, rideBob=Math.sin(ph*2)*.028*envF + breath*.006;
    T.hipL=T.hipL*(1-sb)+(-1.28)*sb; T.hipR=T.hipR*(1-sb)+(-1.28)*sb;
    T.kneeL=T.kneeL*(1-sb)+(1.38)*sb; T.kneeR=T.kneeR*(1-sb)+(1.38)*sb;
    T.footL=T.footL*(1-sb)+(.18)*sb; T.footR=T.footR*(1-sb)+(.18)*sb;
    T.shL=T.shL*(1-sb)+(-.78+Math.sin(ph*2)*.05*envF)*sb;
    T.shR=T.shR*(1-sb)+(-.78+Math.cos(ph*2)*.05*envF)*sb;
    T.elL=T.elL*(1-sb)+(-.38)*sb; T.elR=T.elR*(1-sb)+(-.38)*sb;
    T.shLz=T.shLz*(1-sb)+(.20)*sb; T.shRz=T.shRz*(1-sb)+(-.20)*sb;
    T.torsoX=T.torsoX*(1-sb)+(.14+.10*runF)*sb;
    T.torsoY*= (1-sb); T.hipsRotY*=(1-sb); T.hipsRotZ=T.hipsRotZ*(1-sb)+Math.sin(ph)*.035*envF*sb;
    T.hipsY=T.hipsY*(1-sb)+(.60+rideBob)*sb;
    T.hipLz=.40*sb; T.hipRz=-.40*sb;
  } else { T.hipLz=0; T.hipRz=0; }
  // Action overlay — weight follows a smooth in/out envelope
  var act = o.action, w = 0, p = 0;
  if(act && act.name && act.dur>0){ p = Math.max(0, Math.min(1, act.t/act.dur)); w = Math.sin(Math.PI*p); }
  if(w>0){
    var chop = Math.sin(Math.PI*Math.min(1, p*1.15));
    if(act.name==='strike'){
      T.shR = T.shR*(1-w) + (-2.35)*w; T.elR = T.elR*(1-w) + (-.35)*w;
      T.torsoY += -.55*w; T.torsoX += .28*w; T.shL += -.4*w;
    } else if(act.name==='skill'){
      T.shL = T.shL*(1-w) + (-1.7)*w; T.shR = T.shR*(1-w) + (-1.7)*w;
      T.elL = T.elL*(1-w) + (-.3)*w; T.elR = T.elR*(1-w) + (-.3)*w; T.headX += -.12*w;
    } else if(act.name==='surge'){
      T.shLz += 1.15*w; T.shRz += -1.15*w; T.shL += -.5*w; T.shR += -.5*w; T.torsoX += -.08*w;
    } else if(act.name==='gather'){
      T.torsoX += .55*chop; T.shR = T.shR*(1-chop) + (-1.95)*chop; T.shL = T.shL*(1-chop) + (-1.35)*chop;
      T.elR += -.25*chop; T.hipsY -= .06*chop;
    } else if(act.name==='bond' || act.name==='scan'){
      T.shL = T.shL*(1-w) + (-1.35)*w; T.elL = T.elL*(1-w) + (-.12)*w;
      T.shR = T.shR*(1-w) + (-.45)*w; T.elR = T.elR*(1-w) + (-.5)*w; T.headX += -.07*w;
      if(rig.band){ var bs = 1 + .35*w; rig.band.scale.set(bs,bs,bs); if(rig.band.userData.gem) rig.band.userData.gem.scale.set(bs,bs,bs); }
    } else if(act.name==='mend'){
      T.shL = T.shL*(1-w) + (-.55)*w; T.shR = T.shR*(1-w) + (-.55)*w;
      T.elL = T.elL*(1-w) + (-2.05)*w; T.elR = T.elR*(1-w) + (-2.05)*w; T.headX += .14*w;
    } else if(act.name==='talk'){
      T.shR = T.shR*(1-w) + (-.65)*w; T.elR = T.elR*(1-w) + (-.95 + Math.sin(p*22)*.18)*w;
    }
  } else if(rig.band){ rig.band.scale.set(1,1,1); if(rig.band.userData.gem) rig.band.userData.gem.scale.set(1,1,1); }
  // Damp every joint toward its target — the smoothing layer.
  // Limbs ease a touch slower than before so strides roll through the
  // joints instead of snapping; cloak and hair lag behind as
  // secondary motion.
  // Damping stiffens with cadence: at a sprint the phase spins
  // several times a second, and lazy joints would lag behind it and
  // smear the foot plants the speed-matching works to keep clean.
  var omega = spd>0 ? Math.PI*spd/gait.stride : 0;
  var L = Math.max(12, Math.min(30, 11 + omega*.6));
  rig.hipL.rotation.z = dampAngle(rig.hipL.rotation.z, T.hipLz||0, L, dt);
  rig.hipR.rotation.z = dampAngle(rig.hipR.rotation.z, T.hipRz||0, L, dt);
  rig.hipL.rotation.x = dampAngle(rig.hipL.rotation.x, T.hipL, L, dt);
  rig.hipR.rotation.x = dampAngle(rig.hipR.rotation.x, T.hipR, L, dt);
  rig.kneeL.rotation.x = dampAngle(rig.kneeL.rotation.x, T.kneeL, L, dt);
  rig.kneeR.rotation.x = dampAngle(rig.kneeR.rotation.x, T.kneeR, L, dt);
  if(rig.footL) rig.footL.rotation.x = dampAngle(rig.footL.rotation.x, T.footL, L, dt);
  if(rig.footR) rig.footR.rotation.x = dampAngle(rig.footR.rotation.x, T.footR, L, dt);
  rig.shoulderL.rotation.x = dampAngle(rig.shoulderL.rotation.x, T.shL, L, dt);
  rig.shoulderR.rotation.x = dampAngle(rig.shoulderR.rotation.x, T.shR, L, dt);
  rig.shoulderL.rotation.z = dampAngle(rig.shoulderL.rotation.z, T.shLz, L, dt);
  rig.shoulderR.rotation.z = dampAngle(rig.shoulderR.rotation.z, T.shRz, L, dt);
  rig.elbowL.rotation.x = dampAngle(rig.elbowL.rotation.x, T.elL, L, dt);
  rig.elbowR.rotation.x = dampAngle(rig.elbowR.rotation.x, T.elR, L, dt);
  rig.torso.rotation.x = dampAngle(rig.torso.rotation.x, T.torsoX, 10, dt);
  rig.torso.rotation.y = dampAngle(rig.torso.rotation.y, T.torsoY, 10, dt);
  rig.head.rotation.x = dampAngle(rig.head.rotation.x, T.headX, 10, dt);
  rig.head.rotation.y = dampAngle(rig.head.rotation.y, T.headY, 10, dt);
  rig.hips.position.y = dampAngle(rig.hips.position.y, T.hipsY, 12, dt);
  rig.hips.rotation.y = dampAngle(rig.hips.rotation.y, T.hipsRotY, 10, dt);
  rig.hips.rotation.z = dampAngle(rig.hips.rotation.z, T.hipsRotZ, 10, dt);
  if(rig.cloak) rig.cloak.rotation.x = dampAngle(rig.cloak.rotation.x, .05 + amp*.20 + Math.sin(t*2.1+ph*.5)*.035*(1+amp), 6, dt);
  if(rig.hair){ rig.hair.rotation.x = dampAngle(rig.hair.rotation.x, Math.sin(t*1.9+(o.seed||0))*.02 + amp*Math.sin(ph)*.035, 6, dt); rig.hair.rotation.z = dampAngle(rig.hair.rotation.z, Math.sin(t*.7+(o.seed||0))*.016, 6, dt); }
  rig.torso.rotation.z = dampAngle(rig.torso.rotation.z, T.torsoZ, 8, dt);
  rig.torso.scale.y = 1 + .018*breath*(1-amp);
}

/* ---------- KINARI — special body plans ----------
   Five of the second-wave species cannot stand on the quadruped rig:
   Strideroot walks upright on two root-legs, Shardwyrm has no legs
   at all and swims through scree in jointed stone segments,
   Aurorowl hovers on small wings, Zephyray IS a wing with a ribbon
   tail, and Gloomweaver picks its way on six jointed legs. Each is
   built here as its own hierarchy with its own rig {mode, ...};
   updateKinariGait has a matching branch per mode. Forward is +X,
   same as every other Kinari. No per-Kinari lights beyond the single
   companion glow the quadruped builder already adds (wilds and
   residents pass noGlow, exactly as before). */
function buildSpecialKinari(k, noGlow){
  var grp = new THREE.Group();
  var base = new THREE.Color(k.color);
  var bellyHex = base.clone().lerp(new THREE.Color(0xffffff), .42).getHex();
  var darkHex = base.clone().multiplyScalar(.55).getHex();
  var bodyM = ART.std(k.color, {rough:.82, map:ART.furTex});
  var bellyM = ART.std(bellyHex, {rough:.9, map:ART.furTex});
  var darkM = ART.std(darkHex, {rough:.85, map:ART.furTex});
  var whiteM = ART.std(0xf6f1e7, {rough:.35});
  var irisM = ART.std(0x2a1a10, {rough:.16, env:1.2});
  var features = [];
  var bodyG = new THREE.Group(); grp.add(bodyG);
  function B(r, m, sx, sy, sz, x, y, z, parent){
    var ms = ART.sball(r, m, sx, sy, sz, x, y, z); (parent || bodyG).add(ms); return ms;
  }
  function cone(r, h, m, x, y, z, parent, seg){
    var ms = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg || 8), m);
    ms.position.set(x, y, z); (parent || bodyG).add(ms); return ms;
  }
  function capS(r, len, m, x, y, z, parent){
    var ms = new THREE.Mesh(ART.capsule(r, len), m);
    ms.position.set(x, y, z); (parent || bodyG).add(ms); return ms;
  }
  function eye(parent, x, y, z, r){
    var eg = new THREE.Group(); eg.position.set(x, y, z); parent.add(eg);
    var w = new THREE.Mesh(ART.ball(r, 12, 10), whiteM); w.scale.set(.62, 1, 1); eg.add(w);
    var ir = new THREE.Mesh(ART.ball(r*.55, 10, 8), irisM); ir.position.x = r*.42; eg.add(ir);
    var gl = new THREE.Mesh(ART.ball(r*.22, 6, 5), new THREE.MeshBasicMaterial({color:0xffffff})); gl.position.set(r*.5, r*.35, r*.3); eg.add(gl);
    return eg;
  }
  function jointLeg(parent, x, y, z, r, upperLen, lowerLen, mat, footMat){
    var hip = new THREE.Group(); hip.position.set(x, y, z); parent.add(hip);
    var upper = new THREE.Mesh(ART.capsule(r, upperLen), mat); upper.position.y = -upperLen/2 - r/2; hip.add(upper);
    var knee = new THREE.Group(); knee.position.y = -(upperLen + r); hip.add(knee);
    var lower = new THREE.Mesh(ART.capsule(r*.8, lowerLen), footMat || mat); lower.position.y = -lowerLen/2 - r/2; knee.add(lower);
    return {hip:hip, knee:knee};
  }
  var head = null, tailG = null, rig = null;

  if(k.id === 'strideroot'){ // ---- BIPED: an upright sapling that walks on root-feet
    features.push('upright biped stance', 'root-feet with toe roots', 'branch arms with leaf hands', 'acorn cap and sprout', 'big round eyes');
    var barkM = ART.std(0x8a6a48, {rough:.9, map:ART.woodTex});
    var leafM = ART.std(0x5da24f, {rough:.85});
    B(.26, bodyM, .92, 1.25, .92, 0, .78, 0);                    // round seed-body torso, standing tall
    B(.20, bellyM, .85, 1.0, .8, .06, .68, 0);                   // pale belly patch
    var legL = jointLeg(grp, 0, .55, .11, .05, .22, .18, barkM, barkM);
    var legR = jointLeg(grp, 0, .55, -.11, .05, .22, .18, barkM, barkM);
    [legL, legR].forEach(function(lg){ // toe roots splay from each foot (knee sits .27 up; the foot is .23 below it)
      for(var tr = -1; tr <= 1; tr++){ var toe = capS(.016, .07, barkM, .05, -.21, tr*.045, lg.knee); toe.rotation.z = 1.35; toe.rotation.y = tr*.4; }
    });
    function branchArm(side){ // branch arm: shoulder pivot at the torso, twig fingers + a leaf hand
      var sh = new THREE.Group(); sh.position.set(-.02, .95, side*.24); bodyG.add(sh);
      var up = new THREE.Mesh(ART.capsule(.038, .16), barkM); up.position.y = -.12; sh.add(up);
      var el = new THREE.Group(); el.position.y = -.26; sh.add(el);
      var fo = new THREE.Mesh(ART.capsule(.03, .13), barkM); fo.position.y = -.1; el.add(fo);
      var lf = new THREE.Mesh(new THREE.IcosahedronGeometry(.075, 0), leafM); lf.position.set(0, -.22, 0); lf.scale.set(1, .55, 1); el.add(lf);
      sh.rotation.x = side*.25;
      return {hip:sh, knee:el};
    }
    var armL = branchArm(1), armR = branchArm(-1);
    head = new THREE.Group(); head.position.set(.04, 1.22, 0); bodyG.add(head);
    B(.20, bodyM, .98, .92, .95, 0, 0, 0, head);                 // round head, nearly as wide as the torso
    B(.09, bellyM, 1.1, .75, .85, .13, -.07, 0, head);           // small muzzle-cheek patch
    eye(head, .11, .05, .105, .048); eye(head, .11, .05, -.105, .048); // big, friendly, forward eyes
    var cap = B(.155, ART.std(0xa4713a, {rough:.7}), 1, .55, 1, -.015, .145, 0, head); // acorn cap
    var stem = capS(.014, .05, barkM, -.02, .24, 0, head);
    var sprout = cone(.05, .13, leafM, -.02, .33, 0, head); sprout.rotation.z = -.3; // the sprout it is proudest of
    tailG = new THREE.Group(); tailG.position.set(-.22, .62, 0); bodyG.add(tailG); // a root-tail for balance
    var rt = capS(.03, .18, barkM, -.08, -.02, 0, tailG); rt.rotation.z = 1.1;
    rig = {mode:'biped', bodyG:bodyG, head:head, tail:tailG, legL:legL, legR:legR, armL:armL, armR:armR, baseY:0};
  }

  if(k.id === 'shardwyrm'){ // ---- SLITHER: a legless wyrm of jointed stone segments
    features.push('legless segmented stone body', 'crystal spikes on every segment', 'crystal head horn', 'forked tongue', 'slithering gait');
    var stoneM = ART.stoneMat(0xffffff, .95);
    var stoneD = ART.stoneMat(0x8f8474, .95);
    var crysM = ART.std(0xd8b25e, {rough:.3, metal:.15, emissive:0x6b4a00, emissiveIntensity:.5});
    var segs = [];
    var segR = [.30, .285, .26, .225, .185, .14];
    for(var si = 0; si < segR.length; si++){
      var sg = new THREE.Group(); sg.position.set(.42 - si*.30, .30, 0); bodyG.add(sg);
      var sm = new THREE.Mesh(ART.ball(segR[si], 14, 11), si % 2 ? stoneD : stoneM); sm.scale.set(1.15, .92, .98); sg.add(sm);
      var spike = cone(.045, .20 - si*.018, crysM, 0, segR[si]*.95, 0, sg); spike.rotation.z = -.35; // crystal spike rides each segment
      if(si > 0 && si < 5){ var side = cone(.032, .12, crysM, -.04, segR[si]*.6, segR[si]*.85, sg); side.rotation.x = .8; }
      segs.push(sg);
    }
    head = segs[0];
    B(.13, stoneD, 1.25, .7, .95, .22, .02, 0, head);            // blunt stone jaw-head, wider than tall
    eye(head, .16, .09, .14, .036); eye(head, .16, .09, -.14, .036);
    var horn = cone(.05, .26, crysM, .02, .30, 0, head); horn.rotation.z = -.5; // forehead crystal horn
    var tongueM = ART.std(0xc94f6d, {rough:.5});
    [.03, -.03].forEach(function(tz){ var tg = capS(.008, .09, tongueM, .42, -.06, tz, head); tg.rotation.z = 1.5; tg.rotation.y = tz*3; }); // forked tongue
    tailG = segs[segs.length - 1];
    rig = {mode:'slither', bodyG:bodyG, head:head, tail:tailG, segs:segs, baseY:0};
  }

  if(k.id === 'aurorowl'){ // ---- HOVER: a round owl that never quite lands
    features.push('round hovering body', 'huge forward eyes in a face disc', 'ice ear tufts', 'crescent ice crest', 'small flapping wings', 'dangling feet');
    var faceM = ART.std(0xf2ede2, {rough:.9});
    var aurM = ART.std(0x7fd8c8, {rough:.4, emissive:0x2c7a68, emissiveIntensity:.55});
    var iceM = ART.std(0xbfe6f5, {rough:.18, transparent:true, opacity:.88, emissive:0x2c5a74, emissiveIntensity:.35});
    B(.30, bodyM, .95, 1.05, .95, 0, .52, 0);                    // one round feather-ball of a body
    B(.235, bellyM, .8, .95, .85, .07, .44, 0);                  // pale belly
    head = new THREE.Group(); head.position.set(.13, .68, 0); bodyG.add(head);
    B(.185, faceM, .75, .95, 1.05, .04, 0, 0, head);             // heart-shaped face disc
    eye(head, .15, .03, .085, .052); eye(head, .15, .03, -.085, .052); // enormous eyes, close together
    var beak = cone(.032, .09, ART.std(0xf2a93c, {rough:.4}), .20, -.05, 0, head); beak.rotation.z = -Math.PI/2; // tiny beak between them
    [.5, -.5].forEach(function(sz){ var tuft = cone(.04, .20, iceM, -.06, .16, sz*1.5, head); tuft.rotation.x = sz*.9; tuft.rotation.z = -.3; }); // ice ear tufts
    var crest = new THREE.Mesh(new THREE.TorusGeometry(.09, .02, 6, 14, Math.PI), aurM); // aurora crescent crest
    crest.position.set(-.02, .17, 0); crest.rotation.y = Math.PI/2; crest.rotation.z = .4; head.add(crest);
    function owlWing(side){
      var wp = new THREE.Group(); wp.position.set(-.05, .58, side*.26); bodyG.add(wp);
      var w1 = B(.15, bodyM, 1.3, .3, .8, -.06, 0, side*.10, wp); w1.rotation.x = side*.3;
      var w2 = B(.11, darkM, 1.2, .26, .7, -.14, -.03, side*.16, wp); w2.rotation.x = side*.35;
      return wp;
    }
    var wingL = owlWing(1), wingR = owlWing(-1);
    [.09, -.09].forEach(function(fz){ var foot = B(.045, ART.std(0xf2a93c, {rough:.5}), 1.2, .5, .9, .08, .20, fz); }); // feet dangle, never used
    tailG = new THREE.Group(); tailG.position.set(-.27, .45, 0); bodyG.add(tailG);
    for(var tf = -1; tf <= 1; tf++){ var tfm2 = cone(.035, .2, darkM, -.08, 0, tf*.045, tailG); tfm2.rotation.z = 1.5; tfm2.scale.z = .4; } // short fan tail
    rig = {mode:'hover', bodyG:bodyG, head:head, tail:tailG, wingL:wingL, wingR:wingR, hoverH:.16};
  }

  if(k.id === 'zephyray'){ // ---- GLIDE: a sky-ray — the wings are the body
    features.push('wing-body glider plan', 'no legs at all', 'ribbon tail with feather fin', 'eyes on top of the head', 'slow deep wingbeats');
    var topM = ART.std(k.color, {rough:.7});
    B(.30, topM, 1.35, .42, .9, 0, .52, 0);                      // low, flat central body
    B(.24, bellyM, 1.2, .35, .8, .02, .47, 0);                   // white underside
    head = new THREE.Group(); head.position.set(.30, .56, 0); bodyG.add(head);
    B(.15, topM, 1.15, .6, .95, 0, 0, 0, head);                  // smooth ray head, no muzzle, no ears
    eye(head, .05, .075, .085, .034); eye(head, .05, .075, -.085, .034); // eyes ride on TOP, looking up-forward
    function rayWing(side){ // each wing: two tapering feather-plates on a shoulder pivot
      var wp = new THREE.Group(); wp.position.set(-.02, .53, side*.18); bodyG.add(wp);
      var w1 = B(.30, topM, 1.15, .16, 1.5, -.04, 0, side*.38, wp); w1.rotation.x = side*.12;
      var w2 = B(.24, darkM, 1.05, .13, 1.15, -.08, -.015, side*.72, wp); w2.rotation.x = side*.18;
      return wp;
    }
    var wingL2 = rayWing(1), wingR2 = rayWing(-1);
    tailG = new THREE.Group(); tailG.position.set(-.36, .52, 0); bodyG.add(tailG);
    var tailSegs = [];
    for(var ts = 0; ts < 3; ts++){ // whip-ribbon tail in three swaying joints
      var tg2 = new THREE.Group(); tg2.position.set(ts === 0 ? 0 : -.20, 0, 0); (ts === 0 ? tailG : tailSegs[ts-1]).add(tg2);
      var tm = capS(.026 - ts*.006, .16, darkM, -.1, 0, 0, tg2); tm.rotation.z = 1.5;
      tailSegs.push(tg2);
    }
    var fin = cone(.05, .22, ART.std(0x5fa8bf, {rough:.7}), -.24, .02, 0, tailSegs[2]); fin.rotation.z = 1.5; fin.scale.z = .35; // feather fin at the very tip
    rig = {mode:'glide', bodyG:bodyG, head:head, tail:tailG, wingL:wingL2, wingR:wingR2, tailSegs:tailSegs, hoverH:.22};
  }

  if(k.id === 'gloomweaver'){ // ---- HEX: a six-legged weaver with a lantern lure
    features.push('six jointed legs', 'great round abdomen', 'four eyes', 'hanging lantern lure', 'silk spinnerets', 'tripod gait');
    var abdM = ART.std(0x4a3a5e, {rough:.6});
    var glowM = ART.std(0xd8b4ff, {rough:.35, emissive:0x8a5ae0, emissiveIntensity:1.1});
    B(.34, abdM, 1.15, 1.05, 1.05, -.30, .52, 0);                // the great round abdomen behind
    [[-.18,.24],[ -.42,.18],[-.3,.3]].forEach(function(gs2){ var gsp = new THREE.Mesh(ART.ball(.024, 8, 6), glowM); gsp.position.set(gs2[0], .52 + gs2[1], (gs2[0] % .17) * 1.4); bodyG.add(gsp); }); // glow spots on the abdomen
    B(.20, bodyM, 1.05, .85, .9, .16, .46, 0);                   // cephalothorax, lower and forward
    head = new THREE.Group(); head.position.set(.32, .50, 0); bodyG.add(head);
    B(.115, bodyM, 1, .85, .95, 0, 0, 0, head);
    eye(head, .07, .03, .055, .038); eye(head, .07, .03, -.055, .038);       // two big eyes…
    eye(head, .085, .085, .028, .02); eye(head, .085, .085, -.028, .02);     // …and two small ones above
    [.3, -.3].forEach(function(fz){ var fang = cone(.014, .06, whiteM, .10, -.07, fz, head); fang.rotation.z = 2.6; }); // small silk fangs
    var lureStalk = capS(.012, .16, darkM, .10, .12, 0, head); lureStalk.rotation.z = -.5; // the lantern lure, on a stalk over the head
    var lure = new THREE.Mesh(ART.ball(.042, 10, 8), glowM); lure.position.set(.19, .22, 0); head.add(lure);
    var legs = [];
    [.22, .02, -.18].forEach(function(lx, li){ // three long jointed legs per side, splayed wide
      [1, -1].forEach(function(side){
        var hipG = new THREE.Group(); hipG.position.set(lx, .44, side*.16); bodyG.add(hipG);
        hipG.rotation.x = side*.62; // splay the hip outward; the knee bends back down toward the ground
        var lg = jointLeg(hipG, 0, 0, 0, .028, .24, .28, darkM, darkM);
        lg.knee.rotation.x = -side*.95;
        legs.push({hip:lg.hip, knee:lg.knee, side:side, idx:li});
      });
    });
    tailG = new THREE.Group(); tailG.position.set(-.62, .55, 0); bodyG.add(tailG); // spinnerets, where a tail would be
    [.04, -.04].forEach(function(sz){ var sp3 = cone(.02, .07, bellyM, -.02, 0, sz, tailG); sp3.rotation.z = 1.8; });
    rig = {mode:'hex', bodyG:bodyG, head:head, tail:tailG, legs:legs, baseY:0};
  }

  if(!noGlow){ var glow = new THREE.PointLight(k.color, .7, 5); glow.position.y = .6; grp.add(glow); }
  grp.userData.rig = rig;
  grp.userData.artFeatures = features;
  grp.userData.gSeed = Math.random() * 10;
  return grp;
}

/* ---------- KINARI — quadruped body ----------
   Kinari run on all fours: a horizontal body on four jointed legs
   (hip → knee → paw), a neck and head with muzzle and ears, and a
   tail that wags. The gait solver below drives the legs from the
   distance the Kinari actually travels — a diagonal trot at a
   stroll blending into a gallop (front pair together, back pair
   together, spine pitching) as it speeds up to keep pace with the
   player — so feet plant instead of gliding. Forward is +X. */
function makeKinariMesh(k, noGlow){
  // Species whose body plan cannot stand on the quadruped rig at all
  // — the biped, the legless wyrm, the hovering owl, the gliding ray
  // and the six-legged weaver — are built by buildSpecialKinari with
  // their own rigs and gaits (see updateKinariGait's mode branches).
  if(k.plan === 'biped' || k.plan === 'slither' || k.plan === 'hover' || k.plan === 'glide' || k.plan === 'hex'){
    return buildSpecialKinari(k, noGlow);
  }
  /* ==========================================================
     KINARI — sixteen species, sixteen body plans.
     Every species starts from its own proportions (body length,
     bulk, neck, head size, ear style, leg thickness) and then
     grows signature anatomy for its affinity — antlers and leaf
     mane for Leafkit, a flame tail and ember heart for
     Cinderpup, fins and a fluke for Ripplekin, curved horns and
     stone plates for Cragkid, wings and tail feathers for
     Breezebeak, ice shards and a plumed tail for Flurrynx, a
     nose ring and lightning brands for Rumblecalf, stalk eyes,
     glow spots and a mushroom cap for Mirekip. No species is a
     recoloured copy of another. The gait rig contract is
     unchanged: bodyG / head / tail groups and four legs, each
     {hip, knee}, forward +X.
     ========================================================== */
  var grp = new THREE.Group();
  var base = new THREE.Color(k.color);
  var bellyHex = base.clone().lerp(new THREE.Color(0xffffff), .42).getHex();
  var darkHex = base.clone().multiplyScalar(.55).getHex();
  var bodyM = ART.std(k.color, {rough:.82, map:ART.furTex});
  var bellyM = ART.std(bellyHex, {rough:.9, map:ART.furTex});
  var darkM = ART.std(darkHex, {rough:.85, map:ART.furTex});
  var whiteM = ART.std(0xf6f1e7, {rough:.35});
  var features = [];
  // Per-species body plan
  var P = { len:1.22, r:.335, y:.55, hx:.50, hy:.70, headR:.21, headSX:1.05, headSY:.95, headSZ:.92,
            neckTilt:-.7, legR:.052, pawW:1, ear:'point', muzzle:1 };
  switch(k.id){
    case 'leafkit':   P.len = 1.3;  P.r = .295; P.y = .575; P.hx = .54; P.hy = .76; P.headR = .185; P.legR = .066; P.ear = 'long'; break; // sturdy legs, not sticks
    case 'cinderpup': P.len = 1.08; P.r = .35;  P.y = .53;  P.hx = .50; P.hy = .68; P.headR = .225; P.legR = .056; P.ear = 'point'; break;
    case 'ripplekin': P.len = 1.62; P.r = .27;  P.y = .485; P.hx = .66; P.hy = .585; P.headR = .18;  P.legR = .042; P.pawW = 1.5; P.ear = 'fin'; P.neckTilt = -.95; break;
    case 'cragkid':   P.len = 1.02; P.r = .365; P.y = .56;  P.hx = .48; P.hy = .70; P.headR = .215; P.legR = .063; P.pawW = 1.15; P.ear = 'side'; break;
    case 'breezebeak':P.len = .98;  P.r = .295; P.y = .585; P.hx = .47; P.hy = .80; P.headR = .185; P.legR = .038; P.ear = 'none'; P.muzzle = .45; break;
    case 'flurrynx':  P.len = 1.34; P.r = .31;  P.y = .55;  P.hx = .53; P.hy = .71; P.headR = .20;  P.legR = .05;  P.ear = 'tuft'; break;
    case 'rumblecalf':P.len = 1.06; P.r = .385; P.y = .535; P.hx = .47; P.hy = .66; P.headR = .245; P.headSX = 1.0; P.headSZ = 1.12; P.legR = .066; P.pawW = 1.2; P.ear = 'cow'; P.muzzle = 1.3; break;
    case 'mirekip':   P.len = .96;  P.r = .36;  P.y = .50;  P.hx = .46; P.hy = .63; P.headR = .235; P.headSZ = 1.28; P.headSY = .82; P.legR = .05;  P.ear = 'droop'; P.muzzle = 1.25; break;
    case 'magmole':   P.len = .92;  P.r = .42;  P.y = .44;  P.hx = .42; P.hy = .54; P.headR = .24;  P.headSY = .85; P.headSZ = 1.05; P.legR = .07;  P.pawW = 1.5; P.ear = 'none'; P.muzzle = 1.35; break; // round and low: a dome that digs
    case 'tideback':  P.len = 1.25; P.r = .40;  P.y = .47;  P.hx = .55; P.hy = .60; P.headR = .165; P.legR = .05;  P.pawW = 2.0; P.ear = 'none'; P.muzzle = .8; P.neckTilt = -1.15; break; // long neck, small head, shell does the talking
    case 'volthare':  P.len = 1.0;  P.r = .275; P.y = .58;  P.hx = .48; P.hy = .74; P.headR = .185; P.legR = .045; P.pawW = 1.3; P.ear = 'none'; P.muzzle = .7; break; // lean and springy; ears built as rods below
  }
  function B(r, m, sx, sy, sz, x, y, z, parent){
    var ms = ART.sball(r, m, sx, sy, sz, x, y, z); (parent || bodyG).add(ms); return ms;
  }
  function cone(r, h, m, x, y, z, parent, seg){
    var ms = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg || 8), m);
    ms.position.set(x, y, z); (parent || bodyG).add(ms); return ms;
  }
  function capS(r, len, m, x, y, z, parent){
    var ms = new THREE.Mesh(ART.capsule(r, len), m);
    ms.position.set(x, y, z); (parent || bodyG).add(ms); return ms;
  }
  var bodyG = new THREE.Group(); grp.add(bodyG);
  // ---- Body: barrel, chest, hindquarters and a lighter belly ----
  B(.34, bodyM, P.len, P.r/.34*.88, .88, 0, P.y, 0);
  B(.265, bodyM, 1, .92, .92, P.len*.30, P.y+.005, 0);            // chest
  B(.27, bodyM, 1, .9, .9, -P.len*.30, P.y+.01, 0);               // hindquarters
  B(.30, bellyM, P.len*.92, .68, .78, .01, P.y-.085, 0);          // belly
  var neck = capS(.105, .16, bodyM, P.hx-.09, P.y+.10, 0); neck.rotation.z = P.neckTilt;
  // ---- Head ----
  var head = new THREE.Group(); head.position.set(P.hx, P.hy, 0); bodyG.add(head);
  B(P.headR, bodyM, P.headSX, P.headSY, P.headSZ, 0, 0, 0, head);
  var muzzle = B(P.headR*.52, bellyM, 1.2*P.muzzle, .78, .88*P.muzzle, P.headR*.78, -P.headR*.3, 0, head);
  var noseM = (k.id==='breezebeak') ? ART.std(0xf2c96b, {rough:.4}) : darkM;
  B(P.headR*.21, noseM, 1, .8, .9, P.headR*1.28*P.muzzle, -P.headR*.16, 0, head); // nose / beak base
  // Eyes — white, iris, glint; Mirekip's ride on stalks (added below)
  var irisM = ART.std(0x2a1a10, {rough:.16, env:1.2});
  function kinEye(x, y, z, r, parent){
    var eg = new THREE.Group(); eg.position.set(x, y, z); (parent || head).add(eg);
    var w = new THREE.Mesh(ART.ball(r, 12, 10), whiteM); w.scale.set(.62, 1, 1); eg.add(w);
    var ir = new THREE.Mesh(ART.ball(r*.55, 10, 8), irisM); ir.position.x = r*.42; eg.add(ir);
    var gl = new THREE.Mesh(ART.ball(r*.22, 6, 5), new THREE.MeshBasicMaterial({color:0xffffff})); gl.position.set(r*.5, r*.35, r*.3); eg.add(gl);
    return eg;
  }
  if(k.id !== 'mirekip'){
    kinEye(P.headR*.62, P.headR*.22, P.headR*.58, .036);
    kinEye(P.headR*.62, P.headR*.22, -P.headR*.58, .036);
    // brow tufts give each face its expression
    var bt1 = capS(.012, .04, darkM, P.headR*.6, P.headR*.48, P.headR*.55, head); bt1.rotation.x = .5; bt1.rotation.z = -.4;
    var bt2 = capS(.012, .04, darkM, P.headR*.6, P.headR*.48, -P.headR*.55, head); bt2.rotation.x = -.5; bt2.rotation.z = -.4;
  }
  // Ears by species style
  if(P.ear === 'point'){
    var e1 = cone(.072, .27, darkM, -P.headR*.18, P.headR*.95, P.headR*.48, head); e1.rotation.x = .18;
    var e2 = cone(.072, .27, darkM, -P.headR*.18, P.headR*.95, -P.headR*.48, head); e2.rotation.x = -.18;
    var ei1 = cone(.04, .16, bellyM, -P.headR*.14, P.headR*.88, P.headR*.52, head); ei1.rotation.x = .18;
    var ei2 = cone(.04, .16, bellyM, -P.headR*.14, P.headR*.88, -P.headR*.52, head); ei2.rotation.x = -.18;
  } else if(P.ear === 'long'){ // Leafkit's tall leaf-ears
    var le1 = capS(.045, .22, bodyM, -P.headR*.1, P.headR*1.15, P.headR*.42, head); le1.rotation.x = .22;
    var le2 = capS(.045, .22, bodyM, -P.headR*.1, P.headR*1.15, -P.headR*.42, head); le2.rotation.x = -.22;
  } else if(P.ear === 'tuft'){ // Flurrynx ear tufts
    var t1 = cone(.068, .22, bodyM, -P.headR*.15, P.headR*.9, P.headR*.5, head); t1.rotation.x = .15;
    var t2 = cone(.068, .22, bodyM, -P.headR*.15, P.headR*.9, -P.headR*.5, head); t2.rotation.x = -.15;
    var tf1 = cone(.02, .14, whiteM, -P.headR*.15, P.headR*1.2, P.headR*.5, head); tf1.rotation.x = .3;
    var tf2 = cone(.02, .14, whiteM, -P.headR*.15, P.headR*1.2, -P.headR*.5, head); tf2.rotation.x = -.3;
  } else if(P.ear === 'cow' || P.ear === 'side'){ // Rumblecalf / Cragkid sideways ears
    var ce1 = B(.085, bodyM, .55, 1.15, .8, -P.headR*.3, P.headR*.42, P.headR*.95, head); ce1.rotation.x = .5;
    var ce2 = B(.085, bodyM, .55, 1.15, .8, -P.headR*.3, P.headR*.42, -P.headR*.95, head); ce2.rotation.x = -.5;
  } else if(P.ear === 'droop'){ // Mirekip's hanging bog ears
    var d1 = capS(.038, .13, darkM, -P.headR*.35, P.headR*.35, P.headR*.8, head); d1.rotation.x = .35;
    var d2 = capS(.038, .13, darkM, -P.headR*.35, P.headR*.35, -P.headR*.8, head); d2.rotation.x = -.35;
  } else if(P.ear === 'fin'){ // Ripplekin gill-frills where ears would be
    for(var gf = 0; gf < 3; gf++){
      var g1 = cone(.028, .13, darkM, -P.headR*.3 - gf*.05, P.headR*.3 - gf*.12, P.headR*.72, head); g1.rotation.x = .7;
      var g2 = cone(.028, .13, darkM, -P.headR*.3 - gf*.05, P.headR*.3 - gf*.12, -P.headR*.72, head); g2.rotation.x = -.7;
    }
  }
  // ---- Tail (gait wags the group; species shape hangs off it) ----
  var tailG = new THREE.Group(); tailG.position.set(-P.len*.40, P.y+.09, 0); bodyG.add(tailG);
  // ---- Species signature anatomy ----
  if(k.id === 'leafkit'){
    features.push('twig antlers with living leaves', 'leaf mane', 'fawn spots', 'leaf-tipped tail');
    var antM = ART.std(0x8a5a2b, {rough:.8, map:ART.woodTex});
    var leafM = ART.std(0x4d9e4f, {rough:.85});
    [.5, -.5].forEach(function(sz){
      var a1 = capS(.02, .3, antM, -.02, .34, sz*.42, head); a1.rotation.z = .45; a1.rotation.x = sz*.5;
      var a2 = capS(.014, .16, antM, .06, .44, sz*.55, head); a2.rotation.z = -.2; a2.rotation.x = sz*.8;
      var lf = new THREE.Mesh(new THREE.IcosahedronGeometry(.055, 0), leafM); lf.position.set(.1, .52, sz*.62); lf.scale.set(1, .6, 1); head.add(lf);
    });
    for(var lm = 0; lm < 9; lm++){ // leaf mane around the neck — big overlapping leaves, readable from every angle including behind
      var la = lm/9 * Math.PI * 2;
      var lc2 = cone(.078, .27, lm % 2 ? leafM : ART.std(0x3d8a3f, {rough:.85}), .30, P.y+.13 + Math.sin(la)*.13, Math.cos(la)*.17); lc2.rotation.z = -.55; lc2.rotation.x = Math.cos(la)*.75;
    }
    for(var lm2 = 0; lm2 < 3; lm2++){ // a crest of leaves standing up behind the head — the silhouette from behind
      var lc3 = cone(.06, .22, leafM, .22 - lm2*.02, P.y+.30, (lm2-1)*.09); lc3.rotation.z = -.25;
    }
    for(var ds = 0; ds < 4; ds++){ // dorsal leaf ridge down the spine — body detail from above and behind
      B(.032, leafM, .5, .95, .95, .14 - ds*.17, P.y+.265 - ds*.008, 0, bodyG);
    }
    [[-.1,.2],[.08,.24],[.22,-.22],[-.24,-.2]].forEach(function(sp){ // fawn spots
      B(.028, whiteM, .35, .8, .8, sp[0], P.y+.16, sp[1]*(P.r+.02), bodyG);
    });
    B(.115, darkM, 1.3, 1.05, 1.05, -.12, .02, 0, tailG); // bushy tail: two puffs and a big leaf tip
    B(.09, bellyM, 1.25, 1, 1, -.26, .05, 0, tailG);
    var lt = cone(.085, .3, leafM, -.42, .1, 0, tailG); lt.rotation.z = 1.3;
  }
  if(k.id === 'cinderpup'){
    features.push('flame tail', 'glowing ember heart', 'back spines with ember tips', 'ash-dark paws');
    var embM = ART.std(0xff7a2c, {rough:.4, emissive:0xd9541e, emissiveIntensity:1.1});
    var embY = ART.std(0xffc46b, {rough:.4, emissive:0xe89a1e, emissiveIntensity:1.2});
    for(var bs = 0; bs < 4; bs++){ // back spines, ember-tipped
      var bx = .18 - bs * .17;
      var sp2 = cone(.045, .16, darkM, bx, P.y+.30, 0); sp2.rotation.z = -.25;
      var tip = cone(.022, .07, embM, bx-.02, P.y+.40, 0); tip.rotation.z = -.25;
    }
    var heart = new THREE.Mesh(new THREE.OctahedronGeometry(.075), embM); heart.position.set(.40, P.y-.02, 0); bodyG.add(heart);
    var f1 = cone(.085, .34, embM, -.16, .10, 0, tailG); f1.rotation.z = 1.95; // flame tail: outer + inner flame
    var f2 = cone(.05, .24, embY, -.20, .13, 0, tailG); f2.rotation.z = 1.95;
    B(.10, darkM, 1, .8, 1, .05, P.y+.24, 0); // ash saddle across the back
  }
  if(k.id === 'ripplekin'){
    features.push('dorsal fin', 'side fins', 'tail fluke', 'gill frills', 'serpentine body');
    var finM = ART.std(0x2f7ba0, {rough:.5, transparent:true, opacity:.92});
    var df = cone(.09, .34, finM, -.02, P.y+.30, 0); df.scale.z = .28; df.rotation.z = -.15;
    [.16, -.16].forEach(function(sz){ // side fins
      var sf = cone(.07, .26, finM, .30, P.y-.05, sz*1.6); sf.scale.z = .3; sf.rotation.x = sz > 0 ? 1.1 : -1.1; sf.rotation.z = -.6;
    });
    var fl1 = B(.09, finM, 1.5, .35, .8, -.22, .03, .07, tailG); fl1.rotation.y = .5;  // tail fluke
    var fl2 = B(.09, finM, 1.5, .35, .8, -.22, .03, -.07, tailG); fl2.rotation.y = -.5;
    capS(.035, .2, bodyM, -.08, 0, 0, tailG).rotation.z = 1.4;
  }
  if(k.id === 'cragkid'){
    features.push('curved stone horns', 'stone back plates', 'beard', 'forehead crystal', 'hoof paws');
    var hornM = ART.stoneMat(0xd8cfbc, .8);
    [.62, -.62].forEach(function(sz){
      var hn = new THREE.Mesh(new THREE.TorusGeometry(.15, .032, 8, 14, Math.PI * .95), hornM);
      hn.position.set(-.03, .14, sz); hn.rotation.y = Math.PI/2; hn.rotation.z = .4; head.add(hn);
    });
    var plateM = ART.stoneMat(0xffffff, .95);
    [[.16,.30,.16],[-.08,.33,.2],[-.3,.29,.15]].forEach(function(pl){
      var pm = new THREE.Mesh(new THREE.DodecahedronGeometry(pl[2]), plateM);
      pm.position.set(pl[0], P.y + pl[1], 0); pm.scale.set(1, .5, .9); pm.rotation.y = pl[0]*3; bodyG.add(pm);
    });
    var beard = cone(.055, .2, whiteM, P.headR*.75, -P.headR*.85, 0, head); beard.rotation.z = .15; beard.rotation.x = Math.PI;
    var fc = new THREE.Mesh(new THREE.OctahedronGeometry(.045), ART.std(0xc9a86a, {rough:.3, emissive:0x6b4a00, emissiveIntensity:.6}));
    fc.position.set(P.headR*.72, P.headR*.55, 0); head.add(fc);
  }
  if(k.id === 'breezebeak'){
    features.push('layered wings', 'crest feathers', 'tail feathers', 'kestrel beak');
    var beak = cone(.065, .26, ART.std(0xf2a93c, {rough:.4}), P.headR*1.35, -P.headR*.18, 0, head); beak.rotation.z = -Math.PI/2;
    var crestM = ART.std(0x5fa8bf, {rough:.7});
    for(var cr = 0; cr < 3; cr++){ var cf = cone(.032, .2 - cr*.03, crestM, -.06 - cr*.05, P.headR*1.05, 0, head); cf.rotation.z = .55 + cr*.18; }
    var wingM = ART.std(k.color, {rough:.8}), wingD = ART.std(darkHex, {rough:.85, map:ART.furTex});
    [.1, -.1].forEach(function(sz){ // wings: three layered feather shells per side
      for(var wf = 0; wf < 3; wf++){
        var wm2 = B(.16 - wf*.02, wf % 2 ? wingD : wingM, 1.5, .32, .75, .02 - wf*.11, P.y+.08 - wf*.045, sz*2.6);
        wm2.rotation.x = sz > 0 ? .35 : -.35; wm2.rotation.z = -.28;
      }
    });
    for(var tf3 = -1; tf3 <= 1; tf3++){ // long tail feathers
      var tfm = cone(.04, .42, crestM, -.2, .02, tf3*.05, tailG); tfm.rotation.z = 1.5; tfm.scale.z = .4; tfm.rotation.y = tf3*.25;
    }
    B(.20, bellyM, 1, .9, .8, .16, P.y-.03, 0); // pale breast
  }
  if(k.id === 'flurrynx'){
    features.push('ice crystal shards', 'plumed snow tail', 'ear tufts', 'white chest ruff');
    var iceM = ART.std(0xbfe6f5, {rough:.18, metal:.05, transparent:true, opacity:.88, emissive:0x2c5a74, emissiveIntensity:.35});
    [[.14,.30],[-.1,.32],[-.3,.27]].forEach(function(sh2){
      var ic = cone(.05, .24, iceM, sh2[0], P.y + sh2[1], 0); ic.rotation.z = -.3;
    });
    var icS = cone(.04, .17, iceM, .3, P.y+.2, .16); icS.rotation.z = -.5;
    var icS2 = cone(.04, .17, iceM, .3, P.y+.2, -.16); icS2.rotation.z = -.5;
    B(.17, whiteM, .9, .95, .95, .34, P.y-.02, 0); // chest ruff
    B(.085, whiteM, 1.25, 1.05, 1.05, -.1, .03, 0, tailG); // plumed tail: three puffs
    B(.105, whiteM, 1.2, 1, 1, -.24, .06, 0, tailG);
    B(.08, bellyM, 1.2, .95, .95, -.38, .09, 0, tailG);
  }
  if(k.id === 'rumblecalf'){
    features.push('nose ring', 'lightning brands', 'horn nubs', 'wide muzzle', 'tufted tail');
    var ring = new THREE.Mesh(new THREE.TorusGeometry(.05, .013, 8, 16), ART.std(0xd9a441, {rough:.3, metal:.85}));
    ring.position.set(P.headR*1.32, -P.headR*.5, 0); ring.rotation.y = .3; head.add(ring);
    [.5, -.5].forEach(function(sz){ var nub = cone(.04, .11, darkM, -.05, P.headR*.82, sz*1.15, head); nub.rotation.x = sz*1.2; });
    var brandM = ART.std(0xf2d13c, {rough:.4, emissive:0xa8860e, emissiveIntensity:.8});
    [.30, -.30].forEach(function(sz){ // a lightning bolt brand on each flank: three angled bars
      for(var lb2 = 0; lb2 < 3; lb2++){
        var bar = new THREE.Mesh(new THREE.BoxGeometry(.035, .11, .012), brandM);
        bar.position.set(.06 - lb2*.055, P.y+.1 - lb2*.055, sz); bar.rotation.z = .5; bar.rotation.y = sz > 0 ? 0 : Math.PI; bodyG.add(bar);
      }
    });
    B(.075, darkM, 1.2, 1, 1, -.14, -.02, 0, tailG); // tail tuft
    capS(.028, .16, darkM, -.04, .02, 0, tailG).rotation.z = 1.3;
    B(.13, bellyM, 1, .8, 1, P.headR*.8, -P.headR*.42, 0, head); // broad nose bridge
  }
  if(k.id === 'mirekip'){
    features.push('stalk eyes', 'bioluminescent spots', 'mushroom cap', 'wide bog mouth');
    var glowM = ART.std(0xc9a6ff, {rough:.35, emissive:0x7a4ae0, emissiveIntensity:1.0});
    [.42, -.42].forEach(function(sz){ // stalk eyes, big and glowing-rimmed
      var stalk = capS(.022, .07, bodyM, P.headR*.25, P.headR*.85, sz*1.35, head);
      kinEye(P.headR*.3, P.headR*1.12, sz*1.5, .05, head);
    });
    var mouth = new THREE.Mesh(new THREE.TorusGeometry(.11, .014, 6, 14, Math.PI), darkM);
    mouth.position.set(P.headR*1.05, -P.headR*.42, 0); mouth.rotation.y = Math.PI/2; mouth.rotation.z = Math.PI; head.add(mouth);
    [[.15,.28],[0,.33],[-.18,.29],[.3,.2],[-.32,.18]].forEach(function(sp3){ // glow spots along the back
      var gs = new THREE.Mesh(ART.ball(.026, 8, 6), glowM); gs.position.set(sp3[0], P.y + sp3[1], (sp3[0] % .2) * .8); bodyG.add(gs);
    });
    var stem = capS(.035, .08, ART.std(0xe8dcc2, {rough:.9}), -.12, P.y+.36, .1, bodyG);
    var capM = ART.std(0x8a6fc9, {rough:.6, emissive:0x2c1c5c, emissiveIntensity:.7});
    var mcap = B(.11, capM, 1, .55, 1, -.12, P.y+.44, .1, bodyG);
    B(.02, glowM, 1, .5, 1, -.16, P.y+.485, .1, bodyG);
  }
  if(k.id === 'magmole'){
    features.push('obsidian dome shell', 'glowing lava cracks', 'shovel snout', 'digging claws', 'ember nose');
    var shellM = ART.std(0x3d3230, {rough:.55});
    var lavaM = ART.std(0xff8a3c, {rough:.4, emissive:0xe85a10, emissiveIntensity:1.15});
    var dome = B(.40, shellM, 1.15, .78, 1.02, -.04, P.y+.13, 0); dome.rotation.z = .06; // the dome IS the silhouette
    [.30, .02, -.26].forEach(function(cx, ci){ // glowing cracks ring the dome like cooling lava seams
      var crack = new THREE.Mesh(new THREE.TorusGeometry(.335 - ci*.045, .013, 6, 22), lavaM);
      crack.position.set(cx, P.y+.16, 0); crack.rotation.y = Math.PI/2; crack.scale.set(1, .8, 1); bodyG.add(crack);
    });
    var noseGlow = new THREE.Mesh(ART.ball(.035, 8, 6), lavaM); noseGlow.position.set(P.headR*1.42, -P.headR*.1, 0); head.add(noseGlow); // ember nose tip
    var ridge = B(.30, darkM, .9, .3, .9, .02, P.headR*.72, 0, head); ridge.scale.y = .45; // heavy brow ridge over tiny eyes
    [.17, -.17].forEach(function(sz){ // oversized front digging claws, planted at the front paws
      for(var cl = -1; cl <= 1; cl++){
        var claw = cone(.026, .17, ART.std(0xe8dcc2, {rough:.5}), P.len*.30 + .13, .05, sz + cl*.055, bodyG); claw.rotation.z = 1.9; claw.rotation.y = cl*.3;
      }
    });
    B(.16, bellyM, .9, .6, .9, .1, P.y-.22, 0); // soot-pale underside, close to the ground
    var stub = cone(.05, .14, darkM, -.06, .02, 0, tailG); stub.rotation.z = 1.7; // barely a tail at all
  }
  if(k.id === 'tideback'){
    features.push('domed shell with ridge plates', 'coral garden', 'flipper limbs', 'long neck', 'barnacle spots');
    var shellM2 = ART.std(0x4d7a63, {rough:.6});
    var shellRim = ART.std(0x8a6f4d, {rough:.8});
    var dome2 = B(.42, shellM2, 1.28, .72, 1.04, -.03, P.y+.10, 0); // a shell, not a back
    var rim = new THREE.Mesh(new THREE.TorusGeometry(.46, .045, 8, 24), shellRim);
    rim.rotation.x = Math.PI/2; rim.position.set(-.03, P.y+.06, 0); rim.scale.set(1.28, 1.04, 1); bodyG.add(rim);
    [[.18,.30],[-.08,.33],[-.32,.28]].forEach(function(pl2){ // scute ridge plates down the dome
      var pm2 = new THREE.Mesh(new THREE.DodecahedronGeometry(.13), shellM2);
      pm2.position.set(pl2[0], P.y + pl2[1], 0); pm2.scale.set(1.2, .45, .9); bodyG.add(pm2);
    });
    var coralM = ART.std(0xe88aa0, {rough:.7}), coralM2 = ART.std(0xf2c96b, {rough:.7});
    [[.05,.40,.12],[-.18,.38,-.1],[.22,.36,-.14]].forEach(function(cp, ci2){ // the coral garden it carries
      var cor = cone(.035, .14 + ci2*.03, ci2 % 2 ? coralM2 : coralM, cp[0], P.y + cp[1], cp[2]); cor.rotation.z = -.2; cor.rotation.x = cp[2];
    });
    [[.3,.2],[-.05,-.24],[.12,.26],[-.28,-.18]].forEach(function(bn){ // barnacle dots
      B(.028, ART.std(0xe8e2d2, {rough:.9}), 1, .6, 1, bn[0], P.y+.26, bn[1], bodyG);
    });
    var neck2 = capS(.085, .3, bodyM, P.hx-.02, P.y+.12, 0); neck2.rotation.z = -1.0; // a real neck, reaching out of the shell
    B(.07, bellyM, 1, .8, 1, -.1, .02, 0, tailG); // small paddle tail
  }
  if(k.id === 'volthare'){
    features.push('lightning-rod ears', 'copper ear bands', 'zigzag chest bolt', 'long hind feet', 'powder-puff tail');
    var rodM = ART.std(0xd9a441, {rough:.3, metal:.85});
    var orbM = ART.std(0xffe066, {rough:.35, emissive:0xd9a410, emissiveIntensity:1.0});
    [.42, -.42].forEach(function(sz){ // tall ears ending in copper rods with glowing tips — built to drink lightning
      var ear = capS(.038, .34, bodyM, -P.headR*.15, P.headR*1.35, sz*1.05, head); ear.rotation.x = sz*.28;
      var band = new THREE.Mesh(new THREE.TorusGeometry(.045, .012, 6, 12), rodM);
      band.position.set(-P.headR*.15, P.headR*1.62, sz*1.28); band.rotation.x = Math.PI/2 - sz*.28; head.add(band);
      var rod = capS(.012, .14, rodM, -P.headR*.15, P.headR*1.95, sz*1.45, head); rod.rotation.x = sz*.28;
      var orb = new THREE.Mesh(ART.ball(.028, 8, 6), orbM); orb.position.set(-P.headR*.15, P.headR*2.12, sz*1.52); head.add(orb);
      var cheek = B(.07, bellyM, .7, 1, .7, -P.headR*.3, -P.headR*.3, sz*1.05, head); // cheek fur tufts
    });
    for(var zb = 0; zb < 3; zb++){ // a zigzag bolt blazed down the chest
      var zbar = new THREE.Mesh(new THREE.BoxGeometry(.03, .12, .012), orbM);
      zbar.position.set(P.len*.30 + .13, P.y+.08 - zb*.07, (zb % 2 ? .05 : -.05)); zbar.rotation.z = .55; zbar.rotation.y = Math.PI/2; bodyG.add(zbar);
    }
    [.17, -.17].forEach(function(sz){ // long hind feet, planted behind — the spring in the hop
      B(.075, darkM, 2.1, .45, .8, -P.len*.30 - .06, .045, sz, bodyG);
    });
    B(.105, whiteM, 1, 1, 1, -.1, .05, 0, tailG); // powder-puff tail
  }
  if(k.id === 'cragkid'){ // the one species with a plain short tail — a deliberate contrast
    var t1 = capS(.04, .2, darkM, -.09, .03, 0, tailG); t1.rotation.z = 1.15;
    var t2 = B(.055, darkM, 1.2, 1, 1, -.2, .07, 0, tailG);
  }
  // ---- Four jointed legs — hip pivot at the body, knee halfway ----
  function quadLeg(fx, side){
    var hip = new THREE.Group(); hip.position.set(fx, .50, side * .17); grp.add(hip);
    var upper = new THREE.Mesh(ART.capsule(P.legR, .16), bodyM); upper.position.y = -.135; hip.add(upper);
    var knee = new THREE.Group(); knee.position.y = -.27; hip.add(knee);
    var lower = new THREE.Mesh(ART.capsule(P.legR * .82, .15), darkM); lower.position.y = -.125; knee.add(lower);
    var pawM = (k.id === 'cragkid') ? ART.stoneMat(0x8a7f6d, .9) : darkM;
    var paw = (k.id === 'tideback') // Tideback walks on flippers, not paws: wide, flat paddles
      ? ART.sball(.06, darkM, 2.3, .3, 1.45, .05, -.27, 0)
      : ART.sball(.055, pawM, 1.15 * P.pawW, .5, .95, .03, -.265, 0);
    knee.add(paw);
    return {hip:hip, knee:knee};
  }
  var legFL = quadLeg(P.len * .30, -1), legFR = quadLeg(P.len * .30, 1),
      legBL = quadLeg(-P.len * .30, -1), legBR = quadLeg(-P.len * .30, 1);
  if(!noGlow){ var glow = new THREE.PointLight(k.color, .7, 5); glow.position.y = .6; grp.add(glow); }
  grp.userData.rig = { bodyG:bodyG, head:head, tail:tailG, legFL:legFL, legFR:legFR, legBL:legBL, legBR:legBR };
  if(k.id === 'tideback'){ grp.userData.rig.ampMul = .45; grp.userData.rig.bobMul = .5; } // flippers paddle slowly; the shell barely bobs
  if(k.id === 'volthare'){ grp.userData.rig.hop = true; } // a hare never trots — the gait runs in full gallop at any speed
  if(k.id === 'magmole'){ grp.userData.rig.ampMul = .6; grp.userData.rig.bobMul = .4; } // short legs under a heavy dome: small steps, little bounce
  grp.userData.artFeatures = features;
  grp.userData.gSeed = Math.random() * 10;
  return grp;
}
/* Art audit hook: builds every species off-stage and reports its
   mesh count and signature features, plus the humanoid's material
   census — proof each species is its own design, not a recolour. */
window.__artAudit = function(){
  var out = {};
  Object.keys(KINARI).forEach(function(id){
    var m = makeKinariMesh(KINARI[id], true), n = 0, std = 0;
    m.traverse(function(o){ if(o.isMesh){ n++; if(o.material && o.material.isMeshStandardMaterial) std++; } });
    out[id] = { meshes:n, standard:n === std ? n : std, features:(m.userData.artFeatures || []).slice() };
  });
  var h = humanoid(0xc9976f, 0x2e6b4f, 0x201612, 'long', 'standard', 'pendant', {face:'bright'});
  var hn = 0, hs = 0;
  h.traverse(function(o){ if(o.isMesh){ hn++; if(o.material && o.material.isMeshStandardMaterial) hs++; } });
  out._humanoid = { meshes:hn, standard:hs };
  return out;
};

/* Drives one Kinari's legs/body from its real travel: measures the
   distance the mesh covered since the last call, advances the gait
   phase by that distance (one step = one stride on the ground, so
   no gliding), and poses trot → gallop by speed. */
function updateKinariGait(mesh, dt, t){
  var rig=mesh.userData.rig; if(!rig || !mesh.visible) return;
  var u=mesh.userData;
  if(u.gLx===undefined){ u.gLx=mesh.position.x; u.gLz=mesh.position.z; u.gPh=Math.random()*6; u.gSpd=0; u.gEnv=0; }
  var dx=mesh.position.x-u.gLx, dz=mesh.position.z-u.gLz; u.gLx=mesh.position.x; u.gLz=mesh.position.z;
  var dist=Math.min(Math.hypot(dx,dz), Math.max(8*dt,.002));
  var inst=dt>0?dist/dt:0;
  u.gSpd += (inst-u.gSpd)*Math.min(1,dt*8);
  var spd=u.gSpd;
  var runF=Math.max(0, Math.min(1, (spd-2.2)/2.4));
  var amp=Math.max(.3, Math.min(.95, .3+spd*.16));
  var stride=2*.5*Math.sin(amp)*(1+.9*runF); // gallop stride lengthens as the spine extends
  if(dist>0.0001) u.gPh += dist*Math.PI/stride;
  var envT=Math.min(1, spd/1.1);
  u.gEnv += (envT-u.gEnv)*Math.min(1,dt*7);
  var env=u.gEnv, ph=u.gPh;
  if(rig.hop) runF=Math.max(runF, .85); // Volthare: gallop phasing at any speed — it hops, it never trots
  var A=amp*env*(rig.ampMul||1);
  // ---- Special body plans: each moves the way its body says it should ----
  if(rig.mode === 'slither'){
    // No legs: a travelling wave runs down the stone segments, phase-
    // lagged front to back, so the wyrm swims through the scree. The
    // wave never fully stops — a resting wyrm still breathes sideways.
    var wave = ph*1.6 + t*.7;
    for(var sgi=0; sgi<rig.segs.length; sgi++){
      var sg2=rig.segs[sgi];
      sg2.rotation.y = Math.sin(wave - sgi*.85 + (u.gSeed||0)) * (.10 + .24*env);
      sg2.position.y = .30 + Math.sin(wave - sgi*.85 - .7) * .028 * env;
    }
    rig.bodyG.position.y = .012*Math.sin(t*1.8+(u.gSeed||0))*(1-env);
    return;
  }
  if(rig.mode === 'biped'){
    // Two root-legs stride alternately; the branch arms swing against
    // them, and the whole sapling bobs twice per stride and sways
    // side to side like something still learning to be a tree.
    var bA=.8*env;
    rig.legL.hip.rotation.z = bA*Math.sin(ph);
    rig.legR.hip.rotation.z = bA*Math.sin(ph+Math.PI);
    rig.legL.knee.rotation.z = -(.10 + .85*Math.pow(Math.max(0,-Math.cos(ph)),1.5)*env);
    rig.legR.knee.rotation.z = -(.10 + .85*Math.pow(Math.max(0,-Math.cos(ph+Math.PI)),1.5)*env);
    rig.armL.hip.rotation.z = -.65*bA*Math.sin(ph+Math.PI);
    rig.armR.hip.rotation.z = -.65*bA*Math.sin(ph);
    rig.armL.knee.rotation.z = -.3 - .25*env*Math.max(0,Math.sin(ph));
    rig.armR.knee.rotation.z = -.3 - .25*env*Math.max(0,Math.sin(ph+Math.PI));
    rig.bodyG.position.y = Math.abs(Math.sin(ph))*.05*env + .012*Math.sin(t*2.1+(u.gSeed||0))*(1-env);
    rig.bodyG.rotation.x = .055*Math.sin(ph)*env;
    rig.bodyG.rotation.z = -.04*env;
    rig.head.rotation.z = .03*Math.sin(t*1.6+(u.gSeed||0))*(1-env) - .02*env;
    rig.tail.rotation.y = .4*Math.sin(ph)*env + .2*Math.sin(t*1.9+(u.gSeed||0))*(1-env);
    return;
  }
  if(rig.mode === 'hover' || rig.mode === 'glide'){
    // Wings, not legs: the body rides at hover height and the wings
    // beat — fast and shallow for the little owl, slow and deep for
    // the ray, which mostly glides and only rows the air to climb.
    var fs = rig.mode==='hover' ? 8.5 : 2.6, fa = rig.mode==='hover' ? .6 : .48;
    var f = Math.sin(t*fs*(0.75+0.5*env) + (u.gSeed||0)) * fa * (rig.mode==='glide' ? (.45+.55*env) : 1);
    rig.wingL.rotation.x = -f; rig.wingR.rotation.x = f;
    rig.bodyG.position.y = (rig.hoverH||.18) + Math.sin(t*2.2+(u.gSeed||0))*.04 + .05*env;
    rig.bodyG.rotation.z = -.14*env + .02*Math.sin(t*1.7+(u.gSeed||0))*(1-env); // lean into travel
    rig.bodyG.rotation.x = .04*Math.sin(t*fs*(0.75+0.5*env) + (u.gSeed||0)) * (1-env*.5);
    rig.head.rotation.z = .14*env*.6 + .04*Math.sin(t*1.3+(u.gSeed||0))*(1-env); // head stays level while the body leans
    rig.tail.rotation.y = .3*Math.sin(t*2.0+(u.gSeed||0))*(1-env*.4);
    if(rig.tailSegs) for(var tsi=0; tsi<rig.tailSegs.length; tsi++) rig.tailSegs[tsi].rotation.y = Math.sin(t*2.4 - tsi*.8 + (u.gSeed||0))*.22;
    return;
  }
  if(rig.mode === 'hex'){
    // Tripod gait: two alternating groups of three legs, the way real
    // six-legged things walk — the body stays low and level, rolling
    // a fraction with each tripod change.
    for(var lgi=0; lgi<rig.legs.length; lgi++){
      var lg2=rig.legs[lgi];
      var tri = ((lg2.idx + (lg2.side>0?0:1)) % 2 === 0) ? 0 : Math.PI;
      lg2.hip.rotation.z = .5*env*Math.sin(ph + tri);
      lg2.knee.rotation.z = -.4*env*Math.pow(Math.max(0,-Math.cos(ph + tri)), 1.3);
    }
    rig.bodyG.position.y = .012*Math.abs(Math.sin(ph))*env + .008*Math.sin(t*1.9+(u.gSeed||0))*(1-env);
    rig.bodyG.rotation.x = .035*Math.sin(ph)*env;
    rig.head.rotation.y = .15*Math.sin(t*.9+(u.gSeed||0))*(1-env); // four eyes, always scanning
    rig.tail.rotation.y = .25*Math.sin(t*2.2+(u.gSeed||0));
    return;
  }
  function qleg(leg, uu){
    leg.hip.rotation.z = A*Math.sin(uu);
    var fold=Math.pow(Math.max(0,-Math.cos(uu)), 1.5); // lower leg folds back through the swing
    leg.knee.rotation.z = -((.12+.88*fold)*(.3+.7*env)*(1+.25*runF) + .03);
  }
  qleg(rig.legFL, ph);
  qleg(rig.legFR, ph + Math.PI*(1-runF) + .35*runF);
  qleg(rig.legBL, ph + Math.PI);
  qleg(rig.legBR, ph + (Math.PI+.35)*runF);
  rig.bodyG.position.y = (rig.bobMul||1) * env*(-.028*Math.abs(Math.sin(ph))*(1-runF) + .05*runF*Math.sin(ph+.6));
  rig.bodyG.rotation.z = env*(.03*Math.sin(ph*2)*(1-runF) + .10*runF*Math.sin(ph+.9));
  rig.bodyG.scale.y = 1 + .02*Math.sin(t*2.1+(u.gSeed||0))*(1-env);
  rig.head.rotation.z = -rig.bodyG.rotation.z*.6 + .03*Math.sin(t*1.4+(u.gSeed||0))*(1-env);
  rig.tail.rotation.y = .35*Math.sin(t*2.3+(u.gSeed||0))*(1-env*.6) + .18*Math.sin(ph)*env;
  rig.tail.rotation.z = .25*runF*env;
}
/* ---------- SANCTUARY BUILDINGS ----------
   One per hometown/region, plus Crosshaven's Great Sanctuary: a round
   stone temple — stepped platform, pillars, ring beam and a conical
   roof — with the region's essence crystal floating above an altar at
   its heart. A dormant sanctuary is dim stone and grey crystal; when
   the player visits in person and attunes it (Interact), the crystal
   lights in its affinity colour, the trim turns gold, the roof takes
   the region's tint, a light wakes inside, and the matching Unity
   Band segment lights with sanctuary transport unlocked. */
var sanctuaries=[], residents=[], effects=[], departures=[];
function makeSanctuary(x, z, colorHex, big, name, regionId){
  var g = new THREE.Group();
  var R = big ? 5.8 : 5.0;
  /* Dressed stone with real block joints and grain, a shingled
     roof, and polished gold trim — all MeshStandardMaterial, so
     the temple catches the sun like the rest of the rebuilt
     world. refreshSanctuaryVisuals() recolours these same
     materials when a sanctuary is attuned. */
  var stoneMat = ART.stoneMat(0xffffff, .92);
  var stoneDarkMat = ART.stoneMat(0xb9b0a0, .95);
  var roofMat = ART.std(0x46524c, {rough:.82, map:ART.roofTex});
  var trimMat = ART.std(0x8a8272, {rough:.45, metal:.35, emissive:0x000000});
  var goldMat = ART.std(0xd9a441, {rough:.3, metal:.85});
  // Stepped circular platform — three dressed steps with a bevel ring
  var base = new THREE.Mesh(new THREE.CylinderGeometry(R+.85, R+1.15, .4, 30), stoneDarkMat); base.position.y = .2; g.add(base);
  var step2 = new THREE.Mesh(new THREE.CylinderGeometry(R+.35, R+.6, .35, 30), stoneMat); step2.position.y = .52; g.add(step2);
  var plat = new THREE.Mesh(new THREE.CylinderGeometry(R, R+.22, .4, 30), stoneMat); plat.position.y = .82; g.add(plat);
  var trim = new THREE.Mesh(new THREE.TorusGeometry(R+.12, .085, 10, 44), trimMat); trim.rotation.x = Math.PI/2; trim.position.y = 1.0; g.add(trim);
  // Floor inlay — a gold compass ring around the altar
  var inlay = new THREE.Mesh(new THREE.TorusGeometry(1.7, .045, 8, 36), goldMat); inlay.rotation.x = Math.PI/2; inlay.position.y = 1.03; g.add(inlay);
  // Fluted pillars: shaft, collar rings, capital and foot
  var NP = 6, pilGeo = new THREE.CylinderGeometry(.27, .34, 3.0, 14),
      capGeo = new THREE.CylinderGeometry(.44, .30, .30, 14), footGeo = new THREE.CylinderGeometry(.36, .44, .26, 14),
      ringGeo = new THREE.TorusGeometry(.30, .035, 8, 18);
  for(var i = 0; i < NP; i++){
    var a = i/NP * Math.PI*2 + .26;
    var px = Math.cos(a) * (R-1.05), pz = Math.sin(a) * (R-1.05);
    var pil = new THREE.Mesh(pilGeo, stoneMat); pil.position.set(px, 2.5, pz); g.add(pil);
    var cap = new THREE.Mesh(capGeo, stoneDarkMat); cap.position.set(px, 4.12, pz); g.add(cap);
    var foot = new THREE.Mesh(footGeo, stoneDarkMat); foot.position.set(px, 1.12, pz); g.add(foot);
    var pr1 = new THREE.Mesh(ringGeo, stoneDarkMat); pr1.rotation.x = Math.PI/2; pr1.position.set(px, 1.45, pz); g.add(pr1);
    var pr2 = new THREE.Mesh(ringGeo, stoneDarkMat); pr2.rotation.x = Math.PI/2; pr2.position.set(px, 3.8, pz); g.add(pr2);
  }
  // Ring beam + shingled conical roof with a crystal finial
  var beam = new THREE.Mesh(new THREE.TorusGeometry(R-1.05, .28, 12, 36), stoneMat); beam.rotation.x = Math.PI/2; beam.position.y = 4.32; g.add(beam);
  var beamTrim = new THREE.Mesh(new THREE.TorusGeometry(R-1.05, .07, 8, 36), goldMat); beamTrim.rotation.x = Math.PI/2; beamTrim.position.y = 4.05; g.add(beamTrim);
  var roof = new THREE.Mesh(new THREE.ConeGeometry(R+.55, 2.3, 30), roofMat); roof.position.y = 5.6; g.add(roof);
  var roofRib = new THREE.Mesh(new THREE.TorusGeometry(R+.18, .06, 8, 36), stoneDarkMat); roofRib.rotation.x = Math.PI/2; roofRib.position.y = 4.62; g.add(roofRib);
  var finMat = ART.std(0x596058, {rough:.25, emissive:0x0c0e0c});
  var fin = new THREE.Mesh(new THREE.OctahedronGeometry(.34), finMat); fin.position.y = 7.0; fin.userData.baseY = 7.0; g.add(fin); sanctuaryCrystals.push(fin);
  // The essence crystal at the heart of the building, above its altar
  var cryMat = ART.std(0x596058, {rough:.22, emissive:0x0c0e0c});
  var cry = new THREE.Mesh(new THREE.OctahedronGeometry(big ? .85 : .62), cryMat);
  cry.position.y = 2.45; cry.userData.baseY = 2.45; g.add(cry); sanctuaryCrystals.push(cry);
  var cryBase = new THREE.Mesh(new THREE.OctahedronGeometry(big ? .4 : .3), goldMat); cryBase.position.y = 1.78; g.add(cryBase);
  var altar = new THREE.Mesh(new THREE.CylinderGeometry(.8, 1.05, .75, 14), stoneDarkMat); altar.position.y = 1.35; g.add(altar);
  var altarTop = new THREE.Mesh(new THREE.CylinderGeometry(.92, .92, .1, 14), stoneMat); altarTop.position.y = 1.76; g.add(altarTop);
  var light = new THREE.PointLight(colorHex, 0, 17); light.position.y = 2.7; g.add(light);
  var entry = {id:regionId || 'crosshaven', color:colorHex, crystalMats:[cryMat, finMat], trimMat:trimMat, roofMat:roofMat,
             roofColor:new THREE.Color(colorHex).multiplyScalar(.5).getHex(), light:light, satellites:[]};
  if(big){ // Crosshaven's Great Sanctuary carries one small crystal per region
    for(var si = 0; si < 8; si++){
      var sa = si/8 * Math.PI*2, sm2 = ART.std(0x4a5052, {rough:.25, emissive:0x14161a});
      var sc2 = new THREE.Mesh(new THREE.OctahedronGeometry(.34), sm2);
      sc2.position.set(Math.cos(sa) * (R-1.05), 3.2, Math.sin(sa) * (R-1.05)); sc2.userData.baseY = 3.2; g.add(sc2); sanctuaryCrystals.push(sc2);
      entry.satellites.push({mat:sm2, region:REGIONS[si].id, color:KINARI[REGIONS[si].kinari].color});
    }
  }
  /* V3 sanctuary dressing: accent banners on poles, offering
     bowls, lantern posts and a flower ring — emissive only, no
     new lights; crystal/trim/roof recolouring untouched */
  (function archSanct(){
    var accentM=ART.std(colorHex,{rough:.92,map:ART.fabricTex});
    var poleM=ART.woodMat(0x6b4a2a,.85);
    var lantM=ART.std(0xffd98a,{rough:.4,emissive:0xa86f14,emissiveIntensity:.85});
    [-1,1].forEach(function(sd){
      var px=sd*(R+1.7), pz=R*.55;
      var pole=new THREE.Mesh(new THREE.CylinderGeometry(.07,.1,4.4,7),poleM);
      pole.position.set(px,2.2,pz); pole.castShadow=true; g.add(pole);
      var ban=new THREE.Mesh(new THREE.BoxGeometry(.95,1.9,.07),accentM);
      ban.position.set(px+sd*.52,3.35,pz); g.add(ban);
      var fin2=new THREE.Mesh(new THREE.OctahedronGeometry(.16),goldMat);
      fin2.position.set(px,4.55,pz); g.add(fin2);
    });
    for(var li=0;li<4;li++){
      var la=li/4*Math.PI*2+.78, lx=Math.cos(la)*(R+1.15), lz=Math.sin(la)*(R+1.15);
      var lp=new THREE.Mesh(new THREE.CylinderGeometry(.06,.09,2.3,7),poleM);
      lp.position.set(lx,1.15,lz); lp.castShadow=true; g.add(lp);
      var lg2=new THREE.Mesh(new THREE.BoxGeometry(.3,.4,.3),lantM);
      lg2.position.set(lx,2.5,lz); g.add(lg2);
      var cap2=new THREE.Mesh(new THREE.ConeGeometry(.34,.3,4),poleM);
      cap2.position.set(lx,2.85,lz); cap2.rotation.y=Math.PI/4; g.add(cap2);
    }
    [-1.35,1.35].forEach(function(bx){
      var bowl=new THREE.Mesh(new THREE.CylinderGeometry(.42,.24,.3,10),stoneDarkMat);
      bowl.position.set(bx,1.18,R-1.9); g.add(bowl);
      var offer=new THREE.Mesh(new THREE.SphereGeometry(.3,9,7),accentM);
      offer.scale.y=.55; offer.position.set(bx,1.36,R-1.9); g.add(offer);
    });
    for(var fi4=0;fi4<14;fi4++){
      var fa2=fi4/14*Math.PI*2+.2;
      var fl2=new THREE.Mesh(new THREE.IcosahedronGeometry(.15,0),
        ART.std([0xffffff,0xf2c14e,colorHex][fi4%3],{rough:.7}));
      fl2.position.set(Math.cos(fa2)*(R+.75),.32,Math.sin(fa2)*(R+.75)); g.add(fl2);
    }
  })();
  sanctuaries.push(entry);
  /* V2.5.3: register for the Blender sanctuary swap
     (assets/sanctuary-v4.js); procedural temple is the fallback. */
  (window.__sanctuarySpots = window.__sanctuarySpots || []).push(
    {group:g, regionId:entry.id, big:!!big, swapped:false});
  archTag(g);
  var label = labelSprite(name, '#ffe9a3', big ? 15 : 11); label.position.y = big ? 8.6 : 7.9; g.add(label);
  g.position.set(x, groundY(x, z), z); scene.add(g);
  colliders.push({x:x, z:z, r:big ? 5.2 : 4.4});
  return g;
}

function refreshSanctuaryVisuals(){
  sanctuaries.forEach(function(s){
    var attuned = s.id==='crosshaven' ? true : !!(player && player.band && player.band[s.id]);
    s.crystalMats.forEach(function(m){
      if(attuned){ m.color.setHex(s.color); m.emissive.setHex(s.color); }
      else { m.color.setHex(0x596058); m.emissive.setHex(0x0c0e0c); }
    });
    if(s.trimMat){ s.trimMat.color.setHex(attuned?0xf2c96b:0x8a8272); s.trimMat.emissive.setHex(attuned?0x7a5516:0x000000); }
    if(s.roofMat) s.roofMat.color.setHex(attuned? s.roofColor : 0x46524c);
    if(s.light) s.light.intensity = attuned? 1.2 : 0;
    s.satellites.forEach(function(sat){
      var on=!!(player && player.band && player.band[sat.region]);
      if(on){ sat.mat.color.setHex(sat.color); sat.mat.emissive.setHex(sat.color); }
      else { sat.mat.color.setHex(0x4a5052); sat.mat.emissive.setHex(0x14161a); }
    });
  });
  /* V2.5.3: Blender sanctuary lights/crests follow the same flags */
  if(window.__sanctuaryRefresh) window.__sanctuaryRefresh();
}
/* ---------- UNITY BAND PORTAL ----------
   A ring of affinity light that opens at a bond spot (and again at the
   home sanctuary when the Kinari arrives). Purely an effect: it spins
   up, holds, and fades — the loop drives it via the effects list.
   FREEZE FIX: the portal's PointLight is NOT created per portal. In
   Three.js, adding or removing a light changes the scene's light
   count, which forces EVERY MeshStandardMaterial in the world to
   recompile its shader — in a scene this size that stalls the main
   thread for a long moment, and a single bond fired it up to five
   times (portal opens, portal fades, arrival portal opens, the new
   resident's own glow light, arrival portal fades), which is why the
   game seemed to freeze while a Kinari teleported. Instead, a small
   pool of portal lights is created ONCE when the world builds (see
   initWorld) and simply moved/recoloured/faded per portal, so the
   light count never changes after the first frame. If every pooled
   light is busy, the portal still plays — ring and disc only. */
var portalLightPool=[];
function initPortalLights(){
  if(!scene || portalLightPool.length) return;
  for(var i=0;i<4;i++){
    var pl=new THREE.PointLight(0xffffff, 0, 9);
    scene.add(pl);
    portalLightPool.push({light:pl, busy:false});
  }
}
function acquirePortalLight(x, y, z, colorHex){
  initPortalLights(); // safety net — normally already built by initWorld
  for(var i=0;i<portalLightPool.length;i++){
    var slot=portalLightPool[i];
    if(!slot.busy){
      slot.busy=true;
      slot.light.color.setHex(colorHex);
      slot.light.position.set(x, y, z);
      slot.light.intensity=1.3;
      return slot;
    }
  }
  return null;
}
function releasePortalLight(slot){
  if(!slot) return;
  slot.light.intensity=0;
  slot.busy=false;
}
function spawnPortal(x, z, colorHex, dur){
  if(!scene) return;
  var g=new THREE.Group();
  var col=new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), .35);
  var ringMat=new THREE.MeshBasicMaterial({color:col, transparent:true, opacity:.95}); ringMat.userData.baseOp=.95;
  var ring=new THREE.Mesh(new THREE.TorusGeometry(1.15,.09,10,36), ringMat); ring.position.y=1.15; g.add(ring);
  var discMat=new THREE.MeshBasicMaterial({color:colorHex, transparent:true, opacity:.38, side:THREE.DoubleSide}); discMat.userData.baseOp=.38;
  var disc=new THREE.Mesh(new THREE.CircleGeometry(1.05, 28), discMat); disc.position.y=1.15; g.add(disc);
  var gy=groundY(x,z);
  var slot=acquirePortalLight(x, gy+1.3, z, colorHex);
  g.position.set(x, gy, z);
  scene.add(g);
  effects.push({group:g, t:0, dur:dur||1.6, mats:[ringMat, discMat], light:slot?slot.light:null, lightSlot:slot});
  /* V2.6.3 Batch E: particle swirl + motes ride the same portal. */
  if(window.EoUEffects) EoUEffects.portal(x, gy+1.15, z, colorHex, dur||1.6);
}
/* ---------- SANCTUARY RESIDENTS ----------
   Bonded wild Kinari live at the player's home-region sanctuary.
   They wander its grounds, wear a "· Sanctuary" label, and can be
   greeted with Interact. */
function spawnResident(inst){
  if(!scene || !inst) return null;
  for(var i=0;i<residents.length;i++) if(residents[i].instanceId===inst.id) return residents[i];
  /* V2.6.45: Crosshaven residents now gather at the real Great
     Sanctuary — the temple at (0,0), gathering point (0,16), the same
     spot attuning and sanctuary travel use. The old (-48,-90) anchor
     was a stale pre-rebuild position with nothing built on it. */
  var home=(inst.homeRegion==='crosshaven') ? {x:0, z:16, name:'Crosshaven'} : regionById(inst.homeRegion || draft.homeRegion), k=KINARI[inst.species];
  var a=Math.random()*Math.PI*2;
  // noGlow=true, like the wild Kinari: a resident must not bring its
  // own PointLight into the scene. Each one added mid-game changed
  // the light count and forced a full shader recompile of the whole
  // world on the exact frame the bonded Kinari arrived — the other
  // half of the teleport freeze. The sanctuary's own light and
  // crystal light the residents.
  var m=makeKinariMesh(k, true); m.scale.set(.85,.85,.85);
  var spot=findDry(home.x+Math.cos(a)*3.4, home.z+Math.sin(a)*3.4, home.x, home.z);
  var x=spot[0], z=spot[1];
  m.position.set(x, groundY(x,z), z);
  var lab=labelSprite(k.name+' · Sanctuary', k.css, 5.5); lab.position.y=1.9; m.add(lab);
  scene.add(m);
  var res={mesh:m, species:inst.species, instanceId:inst.id, ax:home.x, az:home.z, x:x, z:z, phase:Math.random()*6};
  residents.push(res); return res;
}
function syncResidents(){
  if(!player || !scene) return;
  ensureCollection();
  var want={};
  getCollection().forEach(function(inst){ if(inst.id!==player.activeKinariId) want[inst.id]=inst; });
  for(var ri=residents.length-1; ri>=0; ri--){
    if(!want[residents[ri].instanceId]){ scene.remove(residents[ri].mesh); residents.splice(ri,1); }
  }
  Object.keys(want).forEach(function(id){ spawnResident(want[id]); });
  syncResidentsListFromCollection();
}
var ROAD_START = 120; // roads end at Crosshaven's edge — the Grand Gate shore
function distToRoad(x, z){
  var best=1e9;
  REGIONS.forEach(function(r){
    // distance from point to segment (Crosshaven's edge)-(r.x,r.z):
    // the roads no longer run through the city to the centre — inside
    // Crosshaven you walk the plaza on foot.
    var rl=Math.hypot(r.x, r.z); if(!rl) return;
    var ax=r.x/rl*ROAD_START, az=r.z/rl*ROAD_START;
    var vx=r.x-ax, vz=r.z-az, wx=x-ax, wz=z-az;
    var t=Math.max(0, Math.min(1, (wx*vx+wz*vz)/(vx*vx+vz*vz)));
    var dx=wx-vx*t, dz=wz-vz*t, d=Math.hypot(dx,dz);
    if(d<best) best=d;
  });
  return best;
}
// Distance to a road's centre LINE through Crosshaven (used inside the
// city, where the road itself now stops at the gate, to keep houses
// and facilities clear of the gate approaches).
function distToRoadLine(x, z){
  var best=1e9;
  REGIONS.forEach(function(r){
    var rl=Math.hypot(r.x, r.z); if(!rl) return;
    var d=Math.abs(x*(r.z/rl) - z*(r.x/rl));
    if(d<best) best=d;
  });
  return best;
}
/* ---------- TERRAIN ----------
   One height function for the whole continent, sampled by the ground
   mesh, every placed object and every moving character each frame.
   Gameplay ground stays flat (Crosshaven plaza, region hearts, roads,
   the Meadow Trail spawn); the wilds between roll into gentle hills;
   the rim rises, then falls away to a sandy shore under the sea; and
   shallow basins are carved where the lakes, pools and lagoon sit.
   RAISED LAND (v21): on top of all that, dry land is lifted
   LAND_LIFT units above the water (see the end of groundY), and the
   lift is cancelled inside every water body over a short horizontal
   run — so the continent stands up out of the sea, and at every
   river bank, lake shore and beach the ground drops steeply over
   ~15–25 units from bank-top to water, instead of sloping gently
   for hundreds. A short flatter sand strip sits at the waterline
   (the shore patches and the height-banded sand vertex colour). */
var LAND_LIFT=2.3;
function smoothstep(a, b, x){ var t=Math.max(0, Math.min(1, (x-a)/(b-a))); return t*t*(3-2*t); }
var WATER_BASINS=[
  {x:102,  z:516, s:52, d:1.05},  // Sapphire Bay, Azure Reach
  {x:225,  z:555, s:48, d:1.0},   // Azure archipelago channels — the Reach is
  {x:-135, z:585, s:48, d:1.0},   // mostly open water between its isles
  {x:30,   z:744, s:52, d:1.0},
  {x:114,  z:378, s:42, d:1.0},
  {x:150,  z:470, s:44, d:1.0},
  {x:-90,  z:470, s:44, d:1.0},
  {x:180,  z:660, s:44, d:1.0},
  {x:-120, z:690, s:42, d:1.0},
  {x:-498, z:-42, s:27, d:.8},    // Greenhollow pond at Willowmere
  {x:663,  z:-693, s:57, d:.5},   // Frostmere's Aurora Lake (frozen, shallow)
  {x:-450, z:540, s:19, d:.55},   // Duskmire bog pools — the Mire is
  {x:-567, z:447, s:19, d:.55},   // threaded with swamp water throughout
  {x:-420, z:423, s:19, d:.55},
  {x:-435, z:455, s:21, d:.55},
  {x:-565, z:555, s:21, d:.55},
  {x:-465, z:575, s:19, d:.55},
  {x:-535, z:405, s:19, d:.55}
];
var SKY_R = null; // filled lazily (regionById lives in the first script)
/* ---------- ORGANIC REGION BORDERS ----------
   Regions are not circles. A gentle warp bends every distance field,
   so biome borders wobble and flow into each other like the borders
   on the prototype maps — and because the terrain colours, the
   full-screen map and the minimap all share this warp and this
   nearest-region rule, the three always agree, with no gaps. */
function warpX(x, z){ return x + 90*Math.sin(z*0.007+1.3) + 48*Math.sin(z*0.0157-0.6) + 36*Math.sin((x+z)*0.0037); }
function warpZ(x, z){ return z + 90*Math.cos(x*0.0063-0.7) + 48*Math.cos(x*0.0143+2.0) + 36*Math.cos((x-z)*0.0043); }
function regionAt(x, z){ // nearest region in warped space — borders bend, never gap
  var wx=warpX(x, z), wz=warpZ(x, z), best=null, bd=1e18;
  for(var i=0; i<REGIONS.length; i++){
    var d=(wx-REGIONS[i].x)*(wx-REGIONS[i].x) + (wz-REGIONS[i].z)*(wz-REGIONS[i].z);
    if(d<bd){ bd=d; best=REGIONS[i]; }
  }
  return best;
}
function groundY(x, z){
  var r=Math.hypot(x, z);
  var mask=smoothstep(114, 192, r); // Crosshaven plaza stays level
  for(var i=0; i<REGIONS.length; i++){
    var rd2=Math.hypot(x-REGIONS[i].x, z-REGIONS[i].z);
    mask*=smoothstep(132, 222, rd2); // region hearts (sanctuaries, houses, spawn) stay level
  }
  var rd=distToRoad(x, z);
  mask*=smoothstep(9, 22, rd); // roads stay level
  mask*=1-smoothstep(918, 1008, r); // calm, smooth shoreline
  var n=Math.sin(x*.007+1.7)*Math.cos(z*.0057-.6)*1.9
      + Math.sin(x*.0157-.8)*Math.sin(z*.013+2.1)*.85
      + Math.sin((x-z)*.0043+.4)*.7;
  var h=n*mask;
  h+=smoothstep(798, 948, r)*3.6*(1-smoothstep(942, 1014, r))*Math.max(mask, .15); // rim hills…
  h-=smoothstep(960, 1032, r)*4.2; // …falling away to the shore and under the sea
  var bf=.3+.7*smoothstep(5, 15, rd); // basins stay shallow where a road passes
  for(var j=0; j<WATER_BASINS.length; j++){
    var b=WATER_BASINS[j], bd=Math.hypot(x-b.x, z-b.z);
    var bt=bd/(b.s*1.3);
    h-=b.d*bf*Math.exp(-(bt*bt*bt)); // super-gaussian: flat floor, steep bank, no long shallow tail
  }
  // Greenhollow's river gets a real carved channel, so its water sits
  // in a bed with banks instead of draping the hills as a blue strip.
  if(typeof STREAM_PTS!=='undefined'){
    var sd=1e9;
    for(var s2=0;s2<STREAM_PTS.length-1;s2++){
      var ax=STREAM_PTS[s2][0], az=STREAM_PTS[s2][1], bx=STREAM_PTS[s2+1][0], bz=STREAM_PTS[s2+1][1];
      var vx=bx-ax, vz=bz-az, wx=x-ax, wz=z-az;
      var tt=Math.max(0, Math.min(1, (wx*vx+wz*vz)/((vx*vx+vz*vz)||1)));
      var dd=Math.hypot(wx-vx*tt, wz-vz*tt); if(dd<sd) sd=dd;
    }
    // (V2.4.0: the channel profile is applied after the land lift
    // below, so bed depth is consistent along the whole course.)
  }
  // Crosshaven is an island city: a ring of lake water (the moat) around
  // the plaza, held back only where a road bridge crosses it.
  var moat=Math.exp(-Math.pow((r-177)/22.5, 2));
  h-=moat*1.6*smoothstep(4.2, 9.5, rd);
  // Skyridge rides high — a sky terrace above the northern approach;
  // the road climbs its southern slope like a land bridge.
  if(!SKY_R) SKY_R=regionById('skyridge');
  h+=11*smoothstep(174, 90, Math.hypot(x-SKY_R.x, z-SKY_R.z));
  // Frostmere is the highest ground on the continent.
  h+=2.6*smoothstep(360, 135, Math.hypot(x-615, z+615));
  // Stonefall is a cliff mesa — its heart rises in one tall bench, and
  // the road climbs the bench face to Terrace Fields and the Quarry.
  h+=6.5*smoothstep(190, 80, Math.hypot(x-600, z-30));
  // Ashen Crown — Embercrag's volcano cone stands on a broad rise
  // south-east of Cinderhold (the cone mesh itself sits on top).
  h+=7*smoothstep(170, 60, Math.hypot(x-705, z-669));
  // Horizon curvature — past the region hearts the land falls away
  // in a long, gentle arc, the shoulder of a round world: the rim
  // dips below the sightline into haze, so the continent's edge is
  // never a flat line ruled against the sky. Everything that stands
  // on the ground reads groundY(), so the whole world curves as one.
  var droopT=smoothstep(760, 1030, r); h-=6.0*droopT*droopT;
  // === Raised land / sharp banks ===
  // Dry land stands LAND_LIFT above the water. The lift fades out
  // inside every water body over a short run, so each shoreline is a
  // steep bank: full height on the bank top, water level at the
  // waterline, the basin floor below. The sea rim fades over
  // 898–952 (with the rim falloff and droop above, the coast drops
  // ~4 units in ~60), each basin over ~1.45× its radius, the moat
  // over ~22 units either side of its centreline, and the stream
  // over ~5–13 units from its centreline (kept partial, so the road
  // ford stays a shallow ford, not a gorge).
  var lift=LAND_LIFT;
  lift*=1-smoothstep(898, 952, r);
  var maxInf=0;
  for(var j2=0; j2<WATER_BASINS.length; j2++){
    var bb2=WATER_BASINS[j2], bd2=Math.hypot(x-bb2.x, z-bb2.z);
    var inf2=Math.exp(-Math.pow(bd2/(bb2.s*1.45), 2));
    if(inf2>maxInf) maxInf=inf2;
  }
  lift*=1-maxInf*.97;
  lift*=1-Math.exp(-Math.pow((r-177)/22, 2))*.97; // the moat ring
  if(typeof sd==='number' && isFinite(sd) && sd<1e8) lift*=.55+.45*smoothstep(6, 14, sd); // stream banks keep most of their lift
  h+=lift;
  // V2.4.0 river channel: one consistent profile along the whole
  // Greenhollow river — flat bed at y=-0.85 (water surface y=0.06,
  // so ~0.9 deep everywhere), banks rising through the waterline
  // at sd=4.8 (the 9.6-wide water ribbon and the 9.6-wide map
  // stroke now agree), up to the natural bank by sd=8.2. The old
  // carve left the eastern reach with its bed at y=+0.45, above
  // the water: a shallow sheet that the minimap drew as a river.
  // Where the Greenhollow road crosses (near -236,16) the bed
  // rises to a shallow ford at y=+0.15 with stepping stones.
  if(typeof sd==='number' && isFinite(sd) && sd<14){
    var fordD=Math.hypot(x+236,z-16);
    var bed=-0.85+1.0*Math.exp(-(fordD*fordD)/(11*11));
    var prof=bed+(2.05-bed)*Math.pow(smoothstep(3.6,8.2,sd),0.7);
    if(prof<h) h=prof;
  }
  return h;
}
window.__groundY=groundY;
/* ---------- RAISED WALKWAYS — bridges & docks ----------
   groundY() is the terrain, but the Crosshaven moat bridges are built
   geometry: a wooden deck whose top sits at y=0.53, spanning the moat
   ring (radius 123–231) along every road out of the island. Anything that
   walks must stand on the deck while crossing, not on the terrain
   underneath it — otherwise legs sink through the planks. deckY()
   returns the walkable surface height of any raised walkway under a
   point (bridge decks, harbour docks), or -Infinity on open ground;
   standY() is the height feet should actually be at. The ends ramp
   down over ~3 units so stepping on and off has no visible pop. */
var BRIDGE_TOP=LAND_LIFT+0.53; // the deck rides .53 above the raised plaza (plaza ground is now LAND_LIFT)
function deckY(x, z){
  var best=-Infinity;
  for(var i=0; i<REGIONS.length; i++){
    var r=REGIONS[i], rl=Math.hypot(r.x, r.z); if(!rl) continue;
    var ux=r.x/rl, uz=r.z/rl;
    var rad=x*ux + z*uz;            // distance along the road, from Crosshaven
    var lat=-x*uz + z*ux;           // sideways offset from the road centre
    if(rad>118.5 && rad<235.5 && Math.abs(lat)<=4.3){
      // Full deck height across the whole deck (rad 123–231); the stand
      // height ramps up over the last few units of road approach and
      // back down after the far end, so feet are never below the planks
      // while on the bridge and there's no pop stepping on or off.
      var h=BRIDGE_TOP * smoothstep(118.5, 123, rad) * (1 - smoothstep(231, 235.5, rad));
      if(h>best) best=h;
    }
  }
  // Sapphire Bay's harbour platform — a timber deck over the bay;
  // feet belong on its top (.5), never at water level on its edge.
  var sbd=Math.hypot(x-78, z-537); if(sbd<15 && .5>best) best=.5;
  // Harbour docks — two wooden jetties on Crosshaven's south shore
  if(Math.abs(x+18)<=1.6 && Math.abs(z-198)<=10 && 0.475>best) best=0.475;
  if(Math.abs(x-21)<=1.6 && Math.abs(z-195)<=8 && 0.475>best) best=0.475;
  // V2.6.35: flight dock decks + stair ramps (flight-dock-v4.js
  // registers window.__dockDeckY once the docks are placed).
  if(window.__dockDeckY){ var dk=window.__dockDeckY(x, z); if(dk>best) best=dk; }
  return best;
}
function standY(x, z){
  var g=groundY(x, z), d=deckY(x, z);
  return d>g ? d : g;
}
window.__deckY=deckY;
window.__standY=standY;
// Test hook: reports the standing height at a bridge mid-span vs the
// terrain beneath it — feet belong at standY, on top of the deck.
window.__testBridge=function(){
  var r=regionById('greenhollow'), rl=Math.hypot(r.x, r.z), ux=r.x/rl, uz=r.z/rl;
  var bx=ux*177, bz=uz*177;
  return { bridgeX:Math.round(bx), bridgeZ:Math.round(bz),
    ground:groundY(bx,bz), deck:deckY(bx,bz), stand:standY(bx,bz),
    onDeck: standY(bx,bz) >= BRIDGE_TOP-0.01 && standY(bx,bz) > groundY(bx,bz)+0.3,
    offBridgeDeck: deckY(ux*60, uz*60) };
};
// Test hook: the castle — gates on every road, the wall solid
// between gates and open at them, the keep standing inside.
window.__testCastle=function(){
  var WR=window.__wallR||121, gs=window.__gatePts||[];
  var gate=null; gs.forEach(function(g){ if(g.id==='greenhollow') gate=g; }); gate=gate||gs[0];
  var wax=Math.cos(2.0)*WR, waz=Math.sin(2.0)*WR; // a wedge midpoint — wall, not a gate
  var wallBlocked=false, gateBlocked=false, keepOk=false;
  colliders.forEach(function(c){
    if(Math.hypot(wax-c.x, waz-c.z)<c.r+1) wallBlocked=true;
    if(gate && Math.hypot(gate.x-c.x, gate.z-c.z)<c.r+0.5) gateBlocked=true;
    if(Math.hypot(27-c.x, -27-c.z)<2 && c.r>=10) keepOk=true;
  });
  // Visual gap check — the reported bug was SEE-THROUGH slits beside
  // the gates: the collider chain was solid but the wall MESH wasn't.
  // For every gate, walk the wall circle on both sides of the opening
  // (arc offsets 5→20 units) and require every sample to be covered
  // by a visible wall piece (a curtain segment or a gate cheek,
  // within its half-length) or by the gate tower itself. Also
  // require a collider near every covered sample, so sight and
  // solidity agree, and no collider inside the clear opening.
  var segs=window.__wallSegPts||[];
  var visualGaps=[], colliderGaps=[];
  gs.forEach(function(g){
    var ga=Math.atan2(g.z, g.x), s=(g.id==='azure')? 1.25 : 1;
    var ux=Math.cos(ga), uz=Math.sin(ga), tx=-uz, tz=ux;
    [-1,1].forEach(function(sd){
      for(var off=5; off<=20.01; off+=1){
        var a2=ga + sd*off/WR, px=Math.cos(a2)*WR, pz=Math.sin(a2)*WR;
        var covered=false;
        for(var si=0; si<segs.length && !covered; si++){
          if(Math.hypot(px-segs[si].x, pz-segs[si].z) < segs[si].len/2 + 1.3) covered=true;
        }
        if(!covered){ // the gate tower: centre at tangent ±7.8·s, rim reaches ~3.3·s
          var twx=g.x+tx*sd*7.8*s, twz=g.z+tz*sd*7.8*s;
          if(Math.hypot(px-twx, pz-twz) < 3.3*s + .6) covered=true;
        }
        if(!covered) visualGaps.push(g.id+(sd<0?'L':'R')+'@'+off);
        else {
          var solid=false;
          for(var ci=0; ci<colliders.length && !solid; ci++){
            if(Math.hypot(px-colliders[ci].x, pz-colliders[ci].z) < colliders[ci].r + 1.2) solid=true;
          }
          if(!solid) colliderGaps.push(g.id+(sd<0?'L':'R')+'@'+off);
        }
      }
    });
  });
  return { gates:gs.length, gatePts:gs, wallStats:window.__wallStats||null,
    wallBlocked:wallBlocked, gateOpen:!!gate && !gateBlocked,
    visualGaps:visualGaps.length, visualGapList:visualGaps.slice(0,12),
    colliderGaps:colliderGaps.length, colliderGapList:colliderGaps.slice(0,12),
    gateStand: gate? +standY(gate.x, gate.z).toFixed(2) : null,
    gateGround: gate? +groundY(gate.x, gate.z).toFixed(2) : null,
    keepOk:keepOk, colliders:colliders.length };
};
/* ---------- WATER — nothing spawns in it ----------
   Every water body in the world: the sea rim, Azure Reach's lagoon,
   Frostmere's frozen lake, Greenhollow's pond and stream corridor,
   and Duskmire's bog pools. Any placement (trees, rocks, Kinari,
   gather nodes, shades, landmarks, fences, flowers, dressing) must
   pass isWet() first; findDry() nudges a wet spot to dry land. */
var WATER_SPOTS=[
  {x:102,  z:516, r:76},   // Sapphire Bay (disc mesh, r84)
  {x:225,  z:555, r:72},   // Azure archipelago channels & bays
  {x:-135, z:585, r:72},
  {x:30,   z:744, r:78},
  {x:114,  z:378, r:62},
  {x:150,  z:470, r:66},
  {x:-90,  z:470, r:66},
  {x:180,  z:660, r:66},
  {x:-120, z:690, r:62},
  {x:663,  z:-693, r:84},  // Frostmere frozen lake (disc mesh, r78)
  {x:-498, z:-42, r:45},   // Greenhollow grove pond (disc mesh, r39)
  {x:-450, z:540, r:32},   // Duskmire bog pools
  {x:-567, z:447, r:28},
  {x:-420, z:423, r:30},
  {x:-435, z:455, r:30},
  {x:-565, z:555, r:30},
  {x:-465, z:575, r:28},
  {x:-535, z:405, r:28},
  {x:687,  z:693, r:76}    // Embercrag lava — nothing stands in it either
];
var STREAM_PTS=[[-498,-42],[-420,-18],[-336,0],[-258,12],[-222,18]]; // Greenhollow's river, running east to Crosshaven
// Crosshaven's canals — proper banked water channels cut across the
// plaza island (see buildLayout). Their centrelines, for isWet().
var CANAL_SEGS=[
  {ax:-28.9, az:72.8, bx:28.9, bz:41.2},   // Canal Walk channel
  {ax:-72.4, az:-48.8, bx:-11.6, bz:-23.2} // Upper Terrace channel
];
function distToSeg(x, z, ax, az, bx, bz){
  var vx=bx-ax, vz=bz-az, wx=x-ax, wz=z-az;
  var tt=Math.max(0, Math.min(1, (wx*vx+wz*vz)/((vx*vx+vz*vz)||1)));
  return Math.hypot(wx-vx*tt, wz-vz*tt);
}
function distToCanal(x, z){
  var best=1e9;
  for(var i=0;i<CANAL_SEGS.length;i++){ var d=distToSeg(x, z, CANAL_SEGS[i].ax, CANAL_SEGS[i].az, CANAL_SEGS[i].bx, CANAL_SEGS[i].bz); if(d<best) best=d; }
  return best;
}
function isWet(x, z, pad){
  pad = pad||0;
  var rr0=Math.hypot(x,z);
  // Crosshaven's moat. The ONLY dry way across is a bridge deck, and a
  // deck is 8.6 wide — so the exception is the deck's true half-width
  // (4.3 from a road centreline), not a wide margin. The old 7.5
  // margin classified the water beside every bridge as dry land,
  // which is how roadside Kinari, gather nodes, lanterns and scatter
  // trees ended up standing in the moat.
  if(rr0>129-pad && rr0<231+pad && distToRoad(x,z) > 4.3) return true;
  if(rr0 > 936-pad) return true; // shoreline & sea
  if(groundY(x,z) < -0.45) return true;       // carved basins sit below this
  for(var i=0;i<WATER_SPOTS.length;i++){ if(Math.hypot(x-WATER_SPOTS[i].x, z-WATER_SPOTS[i].z) < WATER_SPOTS[i].r+pad) return true; }
  for(var s2=0;s2<STREAM_PTS.length-1;s2++){
    if(distToSeg(x, z, STREAM_PTS[s2][0], STREAM_PTS[s2][1], STREAM_PTS[s2+1][0], STREAM_PTS[s2+1][1]) < 9.6+pad) return true;
  }
  if(distToCanal(x, z) < 2.4+pad) return true; // the canals are water too
  return false;
}
// If a point lies in the moat annulus but NOT on a bridge deck, slide
// it along its road to the nearer shore — road content (Kinari,
// gather nodes, landmarks) belongs on the banks, never in the lake
// and never perched on a bridge deck edge.
function offMoat(x, z){
  var r=Math.hypot(x, z);
  if(r<=108 || r>=252) return [x, z];
  if(distToRoad(x, z) <= 4.3) return [x, z]; // on a bridge deck — dry footing
  var bux=0, buz=0, bd=1e9;
  REGIONS.forEach(function(rg){
    var rl=Math.hypot(rg.x, rg.z); if(!rl) return;
    var ux=rg.x/rl, uz=rg.z/rl;
    var ax=ux*ROAD_START, az=uz*ROAD_START, vx=rg.x-ax, vz=rg.z-az, wx=x-ax, wz=z-az;
    var t=Math.max(0, Math.min(1, (wx*vx+wz*vz)/(vx*vx+vz*vz)));
    var d=Math.hypot(wx-vx*t, wz-vz*t);
    if(d<bd){ bd=d; bux=ux; buz=uz; }
  });
  if(!bux && !buz) return [x, z];
  var rad=x*bux + z*buz, lat=-x*buz + z*bux;
  var nr = rad<177 ? 100 : 256; // the nearer shore
  return [bux*nr - buz*lat, buz*nr + bux*lat];
}
function findDry(x, z, towardX, towardZ){
  if(!isWet(x,z,1.5)) return [x,z];
  // Walk toward a known-dry anchor (road centre / region heart) until dry
  var tx=(typeof towardX==='number'? towardX : 0), tz=(typeof towardZ==='number'? towardZ : 0);
  for(var s=1;s<=16;s++){
    var f=s/16, nx=x+(tx-x)*f, nz=z+(tz-z)*f;
    if(!isWet(nx,nz,1.5)) return [nx,nz];
  }
  // Spiral search as a last resort
  for(var rr=9; rr<78; rr+=9){ for(var aa=0; aa<8; aa++){ var px=x+Math.cos(aa/8*6.283)*rr, pz=z+Math.sin(aa/8*6.283)*rr; if(!isWet(px,pz,1.5)) return [px,pz]; } }
  return [tx,tz];
}
window.__isWet=isWet;

/* ============================================================
   V2.4.0 — TOWN PLANS, SOLID PLACEMENT GRID, COLLISION RESOLVE
   Every town (Crosshaven + the eight region towns) gets one
   deterministic street plan: a paved market square with stalls
   around a fountain, a main street running from the square
   toward the arrival point (road junction / sanctuary / plaza),
   key buildings in adjacent rows facing the square or street,
   cottages continuing those rows, a cross street to the inn
   and Kinari Centre, district-tinted aprons, paths to the
   sanctuary and flight roost, signposts and street lamps.
   Building ids/kinds/interiors are unchanged — only positions
   move, and doors/quest targets/interact points all derive
   from the building record, so they follow automatically.
   The solid grid records every solid footprint as it is placed
   so later scatter (trees, rocks, fences, lamps, gather nodes)
   cannot land inside something already standing.
   ============================================================ */
var TOWN_PLANS={}, TOWN_PLANS_READY=false;
var TOWN_KIT_SLOTS={
  townhall:[-19,0,'U'], tavern:[-4,17,'-V'], kinari:[-4,-17,'V'],
  med:[17,10.5,'-V'], workshop:[17,-10.5,'V'],
  signature:[26.5,10.5,'-V'], watchtower:[26.5,-10.5,'V'], home:[36,10.5,'-V']
};
var TOWN_COTTAGE_SLOTS=[
  [-19,8.2,'U'],[-19,-8.2,'U'],[5,17,'-V'],[5,-17,'V'],
  [-13,17,'-V'],[-13,-17,'V'],[45.5,10.5,'-V'],[14,17,'-V']
];
var TOWN_STALL_LOCAL=[[-8.5,8.5],[8.5,8.5],[-8.5,-8.5],[8.5,-8.5]];
var TOWN_LAMP_LOCAL=[[-11.5,11.5],[11.5,11.5],[-11.5,-11.5],[11.5,-11.5],
  [21.8,6.3],[21.8,-6.3],[31.3,6.3],[31.3,-6.3],[40.8,6.3],[-8.5,13.8],[-8.5,-13.8]];
function townPoint(plan,u,v){
  var vv=v*(plan.mirror||1);
  return [plan.cx+u*plan.ux+vv*plan.vx, plan.cz+u*plan.uz+vv*plan.vz];
}
function townFaceVec(plan,face){
  var m=plan.mirror||1;
  if(face==='U') return [plan.ux,plan.uz];
  if(face==='-U') return [-plan.ux,-plan.uz];
  if(face==='V') return [plan.vx*m,plan.vz*m];
  return [-plan.vx*m,-plan.vz*m];
}
function townSlotWorld(plan,def,doorDist){
  var p=townPoint(plan,def[0],def[1]), f=townFaceVec(plan,def[2]);
  return {x:p[0],z:p[1],u:def[0],v:def[1],face:def[2],
    ry:Math.atan2(f[0],f[1]),doorX:p[0]+f[0]*(doorDist||4.6),doorZ:p[1]+f[1]*(doorDist||4.6)};
}
function townFixedObstacles(sid){
  var obs=[];
  if(sid==='crosshaven'){
    obs=[[0,0,9],[27,-27,15],[52,-14,7],[72,78,6],[-81,-87,4.5],[-70,-66,3.5],[-70,-74,3.5],
         [-24,-20,4.5],[0,-58,4.5],[15,18,2.5],[-18,-15,2.5],[58,-38,3.5]];
    return obs;
  }
  var r=regionById(sid);
  obs.push([r.x,r.z,10]); // sanctuary
  var fo=(typeof B4_FLIGHT_OFFSET!=='undefined')?B4_FLIGHT_OFFSET[sid]:null;
  if(fo) obs.push([r.x+fo[0],r.z+fo[1],4]);
  var wo=(typeof B4_WAYPOINT_OFFSET!=='undefined')?B4_WAYPOINT_OFFSET[sid]:null;
  if(wo) obs.push([r.x+wo[0],r.z+wo[1],4]);
  r.subs.forEach(function(s,i){ if(i!==r.townSub) obs.push([r.x+s[1],r.z+s[2],8]); });
  // home-town start point (tutorial.js formula) + fixed quest NPC posts
  var ts=r.subs[r.townSub], tx=r.x+ts[1], tz=r.z+ts[2];
  var dx=tx-r.x, dz=tz-r.z, len=Math.hypot(dx,dz);
  if(len<20) obs.push([tx+26,tz+10,4.5]); else obs.push([tx+dx/len*26,tz+dz/len*26,4.5]);
  if(sid==='greenhollow'){ obs.push([-426,114,5]); obs.push([r.x+21,r.z+66,3]); obs.push([r.x-27,r.z+90,3]); }
  else if(sid==='embercrag'){ obs.push([r.x+9,r.z+30,3]); }
  else obs.push([r.x+27,r.z+27,3]);
  return obs;
}
function townPlanScore(sid,cx,cz,ang,mirror,obs){
  var plan={cx:cx,cz:cz,ux:Math.cos(ang),uz:Math.sin(ang),mirror:mirror};
  plan.vx=-plan.uz; plan.vz=plan.ux;
  var score=0, viol=0;
  var pts=[];
  Object.keys(TOWN_KIT_SLOTS).forEach(function(k){ if(k!=='home'||sid==='crosshaven') pts.push({def:TOWN_KIT_SLOTS[k],r:4.9,road:8.2}); });
  TOWN_COTTAGE_SLOTS.slice(0,5).forEach(function(d){ pts.push({def:d,r:3.2,road:7.2}); });
  if(sid!=='crosshaven'){ pts.push({def:[36,10.5,'-V'],r:3.2,road:7.2});
    pts.push({def:[-22,17,'-V'],r:3.4,road:7.2}); pts.push({def:[-22,-17,'V'],r:3.4,road:7.2}); }
  TOWN_STALL_LOCAL.forEach(function(d){ pts.push({def:[d[0],d[1],'U'],r:2.4,road:5.5}); });
  pts.push({def:[0,0,'U'],r:2.5,road:6});
  pts.push({def:[11,-11,'U'],r:1.3,road:4});
  pts.push({def:[-11,11,'U'],r:1.7,road:4});
  pts.forEach(function(pt){
    var p=townPoint(plan,pt.def[0],pt.def[1]), x=p[0], z=p[1];
    var rd=distToRoad(x,z);
    if(rd<pt.road){ score+=(pt.road-rd)*90+120; viol++; }
    if(sid==='crosshaven'){ var rl=distToRoadLine(x,z); if(rl<pt.road){ score+=(pt.road-rl)*90+120; viol++; } }
    var cd=distToCanal(x,z);
    if(cd<pt.r+3){ score+=(pt.r+3-cd)*70+90; viol++; }
    for(var i=0;i<obs.length;i++){
      var d=Math.hypot(x-obs[i][0],z-obs[i][1]);
      if(d<obs[i][2]+pt.r){ score+=(obs[i][2]+pt.r-d)*80+110; viol++; }
    }
    if(isWet(x,z,1.5)){ score+=600; viol++; }
    if(Math.hypot(x,z)>112 && sid==='crosshaven'){ score+=90; viol++; }
  });
  // square corners + street end: paving may cross a road at a
  // junction, but must not sit in water or on a fixed structure
  [[13,13],[13,-13],[-13,13],[-13,-13],[40,0]].forEach(function(d){
    var p=townPoint(plan,d[0],d[1]);
    if(isWet(p[0],p[1],0.5)){ score+=70; viol++; }
    for(var i=0;i<obs.length;i++){
      if(Math.hypot(p[0]-obs[i][0],p[1]-obs[i][1])<obs[i][2]+1){ score+=60; viol++; }
    }
  });
  return {score:score,viol:viol};
}
function townPlan(sid){
  if(TOWN_PLANS[sid]) return TOWN_PLANS[sid];
  var plan=null;
  if(sid==='crosshaven'){
    // Market square in the north-west wedge between the Duskmire
    // and Greenhollow gate roads; main street runs south-east to
    // the Great Sanctuary and plaza. Searched offline against the
    // castle, canals, fountain, road lines and fixed facilities.
    var ang=325*Math.PI/180;
    plan={sid:sid,cx:-78,cz:38,ux:Math.cos(ang),uz:Math.sin(ang),mirror:1,
      angle:ang,arrival:[0,0],sanctuary:[0,0],flight:[-70,-66],streetLen:80,score:0,viol:0};
  } else {
    var r=regionById(sid), centre=settlementCentre(sid);
    var cx0=centre[0], cz0=centre[1];
    // nearest point on this region's road
    var rl=Math.hypot(r.x,r.z), ax=r.x/rl*ROAD_START, az=r.z/rl*ROAD_START;
    var vx=r.x-ax, vz=r.z-az;
    var t=Math.max(0,Math.min(1,((cx0-ax)*vx+(cz0-az)*vz)/(vx*vx+vz*vz)));
    var jx=ax+vx*t, jz=az+vz*t, roadDist=Math.hypot(cx0-jx,cz0-jz);
    var arrival, baseAng;
    if(roadDist>=9 && roadDist<=46){ arrival=[jx,jz]; baseAng=Math.atan2(jz-cz0,jx-cx0); }
    else { arrival=[r.x,r.z]; baseAng=Math.atan2(r.z-cz0,r.x-cx0); }
    var obs=townFixedObstacles(sid);
    var offsets=[[0,0]];
    for(var oi=0;oi<8;oi++){ var oa=oi/8*Math.PI*2;
      offsets.push([Math.cos(oa)*12,Math.sin(oa)*12]);
      offsets.push([Math.cos(oa)*20,Math.sin(oa)*20]);
      offsets.push([Math.cos(oa)*28,Math.sin(oa)*28]);
      offsets.push([Math.cos(oa)*36,Math.sin(oa)*36]); }
    var angOffs=[0,7.5,-7.5,15,-15,22.5,-22.5,30,-30,45,-45,60,-60,75,-75,90,-90,120,-120,150,-150,180];
    var best=null;
    offsets.forEach(function(off){
      angOffs.forEach(function(ao){
        [1,-1].forEach(function(mirror){
          var ang=baseAng+ao*Math.PI/180;
          var res=townPlanScore(sid,cx0+off[0],cz0+off[1],ang,mirror,obs);
          var total=res.score+Math.hypot(off[0],off[1])*0.55+Math.abs(ao)*0.32;
          if(!best||total<best.total) best={total:total,score:res.score,viol:res.viol,
            cx:cx0+off[0],cz:cz0+off[1],ang:ang,mirror:mirror,angOff:ao,off:off};
        });
      });
    });
    var fo=(typeof B4_FLIGHT_OFFSET!=='undefined')?B4_FLIGHT_OFFSET[sid]:[0,0];
    plan={sid:sid,cx:best.cx,cz:best.cz,ux:Math.cos(best.ang),uz:Math.sin(best.ang),
      mirror:best.mirror,angle:best.ang,arrival:arrival,sanctuary:[r.x,r.z],
      flight:[r.x+fo[0],r.z+fo[1]],streetLen:42,score:best.score,viol:best.viol,
      roadJunction:[jx,jz],roadDist:roadDist,angOff:best.angOff,centreOffset:best.off};
  }
  plan.vx=-plan.uz; plan.vz=plan.ux;
  plan.square=[plan.cx,plan.cz];
  plan.slots={};
  Object.keys(TOWN_KIT_SLOTS).forEach(function(k){ plan.slots[k]=townSlotWorld(plan,TOWN_KIT_SLOTS[k]); });
  var cotDefs=(sid==='crosshaven')?TOWN_COTTAGE_SLOTS:
    [TOWN_COTTAGE_SLOTS[0],TOWN_COTTAGE_SLOTS[1],TOWN_COTTAGE_SLOTS[2],TOWN_COTTAGE_SLOTS[3],
     [36,10.5,'-V']];
  plan.cottages=cotDefs.map(function(d){ return townSlotWorld(plan,d,3.2); });
  plan.regionHouses=(sid==='crosshaven')?[]:
    [[-22,17,'-V'],[-22,-17,'V']].map(function(d){ return townSlotWorld(plan,d,3.2); });
  plan.stalls=TOWN_STALL_LOCAL.map(function(d){
    var p=townPoint(plan,d[0],d[1]);
    return {x:p[0],z:p[1],u:d[0],v:d[1],ry:Math.atan2(plan.cx-p[0],plan.cz-p[1])};
  });
  var bp=townPoint(plan,11,-11); plan.board={x:bp[0],z:bp[1],ry:Math.atan2(-plan.vx*(plan.mirror||1),-plan.vz*(plan.mirror||1))};
  var wp=townPoint(plan,-11,11); plan.well={x:wp[0],z:wp[1]};
  plan.fountain={x:plan.cx,z:plan.cz};
  plan.lamps=TOWN_LAMP_LOCAL.map(function(d){ var p=townPoint(plan,d[0],d[1]); return {x:p[0],z:p[1]}; });
  plan.signs=[[13.5,7],[40,6.5]].map(function(d){ var p=townPoint(plan,d[0],d[1]); return {x:p[0],z:p[1],u:d[0],v:d[1]}; });
  plan.streetEnd=townPoint(plan,plan.streetLen,0);
  TOWN_PLANS[sid]=plan;
  return plan;
}
function allTownPlans(){
  var out=[townPlan('crosshaven')];
  REGIONS.forEach(function(r){ out.push(townPlan(r.id)); });
  return out;
}
/* ---- solid placement grid ---- */
var SOLID_GRID={}, SOLID_CELL=10, SOLIDS_READY=false;
function addSolid(x,z,r,kind){
  var key=Math.floor(x/SOLID_CELL)+':'+Math.floor(z/SOLID_CELL);
  (SOLID_GRID[key]=SOLID_GRID[key]||[]).push({x:x,z:z,r:r,kind:kind||''});
}
function solidClear(x,z,r){
  var cx=Math.floor(x/SOLID_CELL), cz=Math.floor(z/SOLID_CELL);
  for(var i=cx-2;i<=cx+2;i++)for(var j=cz-2;j<=cz+2;j++){
    var cell=SOLID_GRID[i+':'+j]; if(!cell) continue;
    for(var k=0;k<cell.length;k++){
      var s=cell[k], dx=x-s.x, dz=z-s.z, rr=r+s.r;
      if(dx*dx+dz*dz<rr*rr) return false;
    }
  }
  return true;
}
function ensureSolids(){
  if(SOLIDS_READY) return;
  SOLIDS_READY=true;
  allTownPlans().forEach(function(plan){
    Object.keys(plan.slots).forEach(function(k){
      if(k==='home'&&plan.sid!=='crosshaven') return;
      addSolid(plan.slots[k].x,plan.slots[k].z,k==='watchtower'?3.6:4.9,'building');
    });
    plan.cottages.forEach(function(c){ addSolid(c.x,c.z,3.2,'cottage'); });
    plan.regionHouses.forEach(function(c){ addSolid(c.x,c.z,3.4,'cottage'); });
    plan.stalls.forEach(function(s){ addSolid(s.x,s.z,2.4,'stall'); });
    addSolid(plan.fountain.x,plan.fountain.z,2.5,'fountain');
    addSolid(plan.board.x,plan.board.z,1.3,'board');
    addSolid(plan.well.x,plan.well.z,1.7,'well');
    plan.signs.forEach(function(s){ addSolid(s.x,s.z,0.6,'sign'); });
    addSolid(plan.sanctuary[0],plan.sanctuary[1],7,'sanctuary');
  });
  addSolid(27,-27,12.5,'castle'); addSolid(52,-14,5.3,'fountain');
  addSolid(72,78,8.5,'research'); addSolid(-81,-87,2.6,'airship');
  addSolid(0,-58,19,'arena'); addSolid(-24,-20,2.8,'desk');
  if(typeof TRIAL_DEFS!=='undefined') REGIONS.forEach(function(r){ var td=TRIAL_DEFS[r.id];
    if(td) addSolid(r.x+td.arena[0],r.z+td.arena[1],19,'arena'); });
}
/* Is a point inside any town's street plan (square, streets,
   building rows)? Scatter vegetation/props must keep out. */
function inTownBuilding(x,z,pad){
  // inside a planned building/stall footprint (front-wall aware radii)
  var plans=allTownPlans();
  for(var i=0;i<plans.length;i++){
    var pl=plans[i];
    if(Math.hypot(x-pl.cx,z-pl.cz)>70) continue;
    var kit=Object.keys(pl.slots).filter(function(k){return k!=='home'||pl.sid==='crosshaven';}).map(function(k){return pl.slots[k];});
    var sets=[[kit,3.6],[pl.cottages,2.6],[pl.regionHouses,2.6],[pl.stalls,2.2]];
    for(var j=0;j<sets.length;j++){
      var arr=sets[j][0], rr=sets[j][1]+(pad||0);
      for(var k=0;k<arr.length;k++) if(Math.hypot(x-arr[k].x,z-arr[k].z)<rr) return true;
    }
    if(Math.hypot(x-pl.fountain.x,z-pl.fountain.z)<2.6+(pad||0)) return true;
  }
  return false;
}
function inTownPlan(x,z,pad){
  pad=pad||0;
  var plans=allTownPlans();
  for(var i=0;i<plans.length;i++){
    var p=plans[i], dx=x-p.cx, dz=z-p.cz;
    var du=dx*p.ux+dz*p.uz, dv=(dx*p.vx+dz*p.vz)*(p.mirror||1);
    var uMax=(p.sid==='crosshaven'?84:52);
    if(du>-30-pad&&du<uMax+pad&&Math.abs(dv)<30+pad) return true;
  }
  return false;
}
/* ---- collision resolution (circles, segments, oriented boxes) ---- */
var COLL_HASH=null, COLL_HASH_LEN=-1, COLL_CELL=16;
function collHash(){
  if(COLL_HASH&&COLL_HASH_LEN===colliders.length) return COLL_HASH;
  COLL_HASH={}; COLL_HASH_LEN=colliders.length;
  colliders.forEach(function(c){
    var minx,miny,maxx,maxy;
    if(c.seg){ minx=Math.min(c.x,c.x2)-c.r; maxx=Math.max(c.x,c.x2)+c.r;
               miny=Math.min(c.z,c.z2)-c.r; maxy=Math.max(c.z,c.z2)+c.r; }
    else if(c.obb){ var d=Math.hypot(c.hw,c.hd); minx=c.x-d;maxx=c.x+d;miny=c.z-d;maxy=c.z+d; }
    else { minx=c.x-c.r;maxx=c.x+c.r;miny=c.z-c.r;maxy=c.z+c.r; }
    for(var i=Math.floor(minx/COLL_CELL);i<=Math.floor(maxx/COLL_CELL);i++)
      for(var j=Math.floor(miny/COLL_CELL);j<=Math.floor(maxy/COLL_CELL);j++){
        var key=i+':'+j; (COLL_HASH[key]=COLL_HASH[key]||[]).push(c);
      }
  });
  return COLL_HASH;
}
function collidersNear(x,z){
  var h=collHash(), cx=Math.floor(x/COLL_CELL), cz=Math.floor(z/COLL_CELL), out=[], seen=[];
  for(var i=cx-1;i<=cx+1;i++)for(var j=cz-1;j<=cz+1;j++){
    var cell=h[i+':'+j]; if(!cell) continue;
    for(var k=0;k<cell.length;k++) if(seen.indexOf(cell[k])<0){ seen.push(cell[k]); out.push(cell[k]); }
  }
  return out;
}
function resolveOneCollider(pos,radius,c){
  var dx=pos.x-c.x, dz=pos.z-c.z;
  if(c.seg){
    var vx=c.x2-c.x, vz=c.z2-c.z, L2=vx*vx+vz*vz||1;
    var t=Math.max(0,Math.min(1,(dx*vx+dz*vz)/L2));
    var qx=c.x+vx*t, qz=c.z+vz*t;
    dx=pos.x-qx; dz=pos.z-qz;
    var d=Math.hypot(dx,dz), rr=c.r+radius;
    if(d<rr){ if(d<0.001){ pos.x=qx+rr; } else { pos.x=qx+dx/d*rr; pos.z=qz+dz/d*rr; } return true; }
    return false;
  }
  if(c.obb){
    var cos=Math.cos(c.ry), sin=Math.sin(c.ry);
    var lx=dx*cos-dz*sin, lz=dx*sin+dz*cos;
    var qx2=Math.max(-c.hw,Math.min(c.hw,lx)), qz2=Math.max(-c.hd,Math.min(c.hd,lz));
    if(qx2===lx&&qz2===lz){
      // centre inside the box: leave by the shallowest face
      var px=c.hw+radius-Math.abs(lx), pz=c.hd+radius-Math.abs(lz);
      if(px<pz) lx=(lx>=0?1:-1)*(c.hw+radius); else lz=(lz>=0?1:-1)*(c.hd+radius);
    } else {
      var ex=lx-qx2, ez=lz-qz2, ed=Math.hypot(ex,ez);
      if(ed>=radius) return false;
      if(ed<0.001){ lz=c.hd+radius; }
      else { lx=qx2+ex/ed*radius; lz=qz2+ez/ed*radius; }
    }
    pos.x=c.x+lx*cos+lz*sin;
    pos.z=c.z-lx*sin+lz*cos;
    return true;
  }
  var d2=Math.hypot(dx,dz), rr2=c.r+radius;
  if(d2<rr2){
    if(d2<0.001){ pos.x=c.x+rr2; pos.z=c.z; }
    else { pos.x=c.x+dx/d2*rr2; pos.z=c.z+dz/d2*rr2; }
    return true;
  }
  return false;
}
function resolveColliders(pos,radius){
  for(var pass=0;pass<2;pass++){
    var near=collidersNear(pos.x,pos.z), moved=false;
    for(var i=0;i<near.length;i++) if(resolveOneCollider(pos,radius,near[i])) moved=true;
    if(!moved) break;
  }
  return pos;
}
function colliderClear(x,z,radius){
  var probe={x:x,z:z};
  var near=collidersNear(x,z);
  for(var i=0;i<near.length;i++){
    var c=near[i], copy={x:x,z:z};
    if(resolveOneCollider(copy,radius,c)) return false;
  }
  return true;
}
/* A guaranteed-clear standing spot near (x,z): spawn, teleport,
   travel-arrival and interior-exit points all pass through here
   so nobody materialises inside a building/tree/fence or in
   water, and nobody is trapped by push-out between two solids. */
function clearSpot(x,z,radius){
  radius=radius||0.4;
  if(colliderClear(x,z,radius)&&!isWet(x,z,0.5)) return [x,z];
  for(var rr=1;rr<=24;rr+=1){
    for(var ai=0;ai<16;ai++){
      var a=ai/16*Math.PI*2+rr*0.37;
      var nx=x+Math.cos(a)*rr, nz=z+Math.sin(a)*rr;
      if(colliderClear(nx,nz,radius)&&!isWet(nx,nz,0.5)) return [nx,nz];
    }
  }
  var dry=findDry(x,z,x,z);
  return dry;
}
window.__townPlan=townPlan;
window.__clearSpot=clearSpot;
window.__resolveColliders=resolveColliders;
window.__dryAudit=function(){
  var bad=[], tot=0;
  function chk(kind,x,z){ tot++; if(isWet(x,z,1)) bad.push(kind+'@'+Math.round(x)+','+Math.round(z)); }
  (window.__treePts||[]).forEach(function(p){ chk('tree',p[0],p[1]); });
  (window.__rockPts||[]).forEach(function(p){ chk('rock',p[0],p[1]); });
  gatherNodes.forEach(function(n){ chk('gather',n.x,n.z); });
  wildKinari.forEach(function(w){ chk('kinari',w.ax,w.az); if(typeof w.x==='number') chk('kinari-live',w.x,w.z); });
  shades.forEach(function(sh){ chk('shade',sh.position.x,sh.position.z); });
  landmarks.forEach(function(l){ chk('landmark',l.x,l.z); });
  npcs.forEach(function(n){ chk('npc',n.x,n.z); });
  shardMeshes.forEach(function(sm){ chk('shard',sm.x,sm.z); });
  (window.__housePts||[]).forEach(function(p){ chk('house',p[0],p[1]); });
  (window.__lampPts||[]).forEach(function(p){ if(!p.platform) chk('lamp',p.x,p.z); });
  return {checked:tot, wet:bad.length, bad:bad.slice(0,24)};
};
function __castFor(o){ // V2.6.26 P2: characters always cast; genuinely tiny fittings (world radius < ~0.3) do not — their shadows are unreadable at gameplay distance
  if(o.isSkinnedMesh) return true;
  var g=o.geometry; if(!g) return true;
  if(!g.boundingSphere) g.computeBoundingSphere();
  var sc=Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
  return g.boundingSphere.radius * sc >= 0.3;
}
function enableShadows(root){ if(!root) return; root.traverse(function(o){ if(o.isMesh && !o.userData.noCast){ o.castShadow=__castFor(o); } }); }
function scatterPos(minR, maxR){
  ensureSolids();
  for(var tries=0; tries<26; tries++){
    var a=Math.random()*Math.PI*2, r=minR+Math.random()*(maxR-minR);
    var x=Math.cos(a)*r, z=Math.sin(a)*r;
    if(Math.hypot(x,z)<102) continue; // Crosshaven's island shore — no scatter in the city or its moat
    var rrC=Math.hypot(x,z); if(rrC>111 && rrC<136) continue; // the castle wall ring and the moat's inner bank stay clear of scatter
    var nearCentre=false;
    REGIONS.forEach(function(rg){ if(Math.hypot(x-rg.x,z-rg.z)<45) nearCentre=true; });
    if(nearCentre) continue;
    if(distToRoad(x,z)<6) continue;
    if(inTownPlan(x,z,2)) continue; // V2.4.0: no scatter in town streets/squares/building rows
    if(!solidClear(x,z,0.8)) continue; // …or inside a solid footprint already placed
    if(isWet(x,z,6)) continue;      // shoreline band: vegetation stops well back from the water's edge
    if(groundY(x,z)<0.3) continue;  // …and never on a beach or in a carved basin
    return [x,z];
  }
  return null;
}
/* ---------- Streamed world building ----------
   The continent (radius 1,020, thousands of instanced trees, grass
   and props) is far too much to build in one synchronous block —
   that froze the page solid on load. initWorld is therefore async:
   between stages it yields to the browser (buildStep), so the page
   keeps painting and the loading overlay can show real progress,
   stage by stage, while the world streams in around the spawn. */
function setBuildProgress(pct, label){
  var f=byId('wlFill'), l=byId('wlLabel');
  if(f) f.style.width=Math.max(0, Math.min(100, pct))+'%';
  if(l && label) l.textContent=label;
}
function buildYield(){ return new Promise(function(res){ requestAnimationFrame(function(){ setTimeout(res, 0); }); }); }
async function buildStep(pct, label){ setBuildProgress(pct, label); await buildYield(); }
/* ============================================================
   WORLD DETAIL PASS (v19) — the poster's named places, built.
   ------------------------------------------------------------
   Every named place on the fantasy world map poster gets a
   distinct, recognisable landmark model at its real position
   (region centre + its sub-location offset): towers, spires,
   a castle, a harbour, a quarry, ruins, a giant tree, animated
   waterfalls. On top of that: per-region architecture (no more
   one house recoloured), clustered forests, per-region ground
   detail, beach rims, glowing bog pools, sea-route buoys and a
   brighter turquoise sea. Everything follows the ART rules —
   MeshStandardMaterial, shared procedural textures, shared
   geometries where repeated, instancing for scatter — and every
   placement is dry-checked (isWet/findDry) except the harbour
   and ice floe, which stand on their own platforms in the water
   by design and are never registered as dry landmarks.
   ============================================================ */
var detailPlaces = [];
window.__detailPlaces = detailPlaces;
/* ================================================================
   GROUND TEXTURE PASS — the ground itself, worn and lived-in.
   The road surfaces carry their own texture (see ART.roadTex and
   the road build in initWorld); this pass textures everything the
   roads and landmarks stand on:
   • Road edges — dirt verge patches, scattered edge stones and
     grass tufts sampled along both sides of every road, so the
     road blends into the terrain instead of ending in a clean line.
   • Tree & stone bases — a dirt ring, a drift of leaf litter and an
     exposed root at every scattered tree; a dirt ring, pebbles and
     tufts around every scattered rock, so they sit IN the ground.
   • Water edges — wet-earth, foam, sand (or ice / basalt) patches,
     shoreline pebbles and reeds sampled by HEIGHT around every
     water spot, both moat shores, the continent rim, the
     Greenhollow stream banks and Embercrag's lava flows, so each
     shoreline is found where the land actually meets the water.
   Everything is instanced (a dozen InstancedMeshes, shared
   geometry/materials) and every placement is height- and
   wet-checked: detail hugs the shore but never stands in water.
   ================================================================ */
/* ================================================================
   VEGETATION / TERRAIN / WATER OVERHAUL (V2 stage)
   ----------------------------------------------------------------
   Trees are no longer a cylinder + three icosahedron balls. Each
   region has its own sculpted tree type (broadleaf, snow pine,
   palm, twisted moss, charred, scrub, wind-bent) in 3 seeded
   variants; a variant is ONE merged vertex-coloured geometry
   (tapered leaning trunk, branches, layered displaced canopy,
   fruit/blossom accents) instanced across the whole continent,
   so thousands of trees cost a couple of dozen draw calls.
   Ground vegetation (grass blades, ferns, flowers, reeds,
   mushrooms, bushes) is likewise merged-geometry InstancedMesh
   with a shared wind-sway vertex shader (onBeforeCompile, time
   uniform driven from the game loop — no per-instance CPU work).
   Quality presets scale ground-vegetation counts.
   ================================================================ */
var VEG_TIME={value:0};
var VEG_DENSITY_IMS=[]; // {im, full} scaled by quality preset
function vegSway(mat, amp, heightRef){
  mat.onBeforeCompile=function(sh){
    sh.uniforms.uVegTime=VEG_TIME;
    sh.vertexShader='uniform float uVegTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+
      '{\n'+
      '#ifdef USE_INSTANCING\n  vec4 iwp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);\n#else\n  vec4 iwp = modelMatrix * vec4(0.0,0.0,0.0,1.0);\n#endif\n'+
      '  float swayPh = iwp.x*0.35 + iwp.z*0.41;\n'+
      '  float swayAmt = smoothstep(0.0, '+heightRef.toFixed(2)+', position.y) * '+amp.toFixed(3)+';\n'+
      '  transformed.x += sin(uVegTime*1.7 + swayPh) * swayAmt;\n'+
      '  transformed.z += cos(uVegTime*1.3 + swayPh*1.3) * swayAmt * 0.6;\n'+
      '}\n');
  };
  mat.customProgramCacheKey=function(){ return 'vegsway'+amp+'_'+heightRef; };
  return mat;
}
// Seeded RNG so variants are stable between loads.
function vegRng(seed){ var s=seed>>>0||1; return function(){ s=(s*16807)%2147483647; return (s-1)/2147483646; }; }
// Merged-geometry builder: parts are transformed primitives with a
// flat vertex colour (plus per-vertex noise), concatenated into one
// BufferGeometry. Non-indexed, flat-shaded painterly facets.
function vegBuilder(){
  var pos=[], nor=[], col=[], uvA=[], tmpM=new THREE.Matrix4(), tmpQ=new THREE.Quaternion(),
      tmpE=new THREE.Euler(), tmpV=new THREE.Vector3(), tmpS=new THREE.Vector3(), tmpC=new THREE.Color();
  function add(geo, color, x, y, z, rx, ry, rz, sx, sy, sz, noise, rnd){
    var g=geo.index?geo.toNonIndexed():geo;
    tmpE.set(rx||0, ry||0, rz||0); tmpQ.setFromEuler(tmpE);
    tmpM.compose(tmpV.set(x||0,y||0,z||0), tmpQ, tmpS.set(sx==null?1:sx, sy==null?1:sy, sz==null?1:sz));
    var p=g.attributes.position, n=g.attributes.normal, gu=g.attributes.uv, nm=new THREE.Matrix3().getNormalMatrix(tmpM), nv=new THREE.Vector3();
    tmpC.setHex(color);
    for(var i=0;i<p.count;i++){
      tmpV.fromBufferAttribute(p,i).applyMatrix4(tmpM);
      pos.push(tmpV.x,tmpV.y,tmpV.z);
      nv.fromBufferAttribute(n,i).applyMatrix3(nm).normalize();
      nor.push(nv.x,nv.y,nv.z);
      var f=1+(noise? (rnd()-.5)*noise : 0);
      col.push(Math.min(1,tmpC.r*f), Math.min(1,tmpC.g*f), Math.min(1,tmpC.b*f));
      if(gu) uvA.push(gu.getX(i), gu.getY(i)); else uvA.push(0,0);
    }
    if(g!==geo) g.dispose();
  }
  function build(){
    var g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
    if(uvA.length===pos.length/3*2) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA,2));
    return g;
  }
  return {add:add, build:build, tris:function(){ return pos.length/9; }};
}
// Displaced icosphere canopy blob — irregular, never a faceted ball.
function vegBlob(r, seed, squash){
  var g=new THREE.SphereGeometry(r,7,5), rnd=vegRng(seed), p=g.attributes.position, v=new THREE.Vector3(), seen={};
  for(var i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    var key=v.x.toFixed(3)+','+v.y.toFixed(3)+','+v.z.toFixed(3);
    if(seen[key]==null) seen[key]=0.78+rnd()*0.45;
    v.multiplyScalar(seen[key]); v.y*=squash||0.82;
    p.setXYZ(i,v.x,v.y,v.z);
  }
  g.computeVertexNormals(); return g;
}
function vegTrunk(b, rnd, lean, h, r0, color, segs){
  var x=0, y=0, dx=lean;
  for(var i=0;i<segs;i++){
    var t=i/segs, segH=h/segs, rA=r0*(1-t*.55), rB=r0*(1-(t+1/segs)*.55);
    // NOTE: no random Y rotation here — Euler XYZ applies it after the
    // lean tilt, swinging each segment's lean to a random azimuth and
    // disconnecting the trunk (Phil playtest 2026-12-12, Wind Pine).
    // Facet variation comes from thetaStart instead.
    b.add(new THREE.CylinderGeometry(rB, rA, segH*1.3, 7, 1, false, rnd()*3), color,
      x+dx*segH*.5, y+segH*.5, 0, 0, 0, -Math.atan2(dx,1)*.9, 1,1,1, .22, rnd);
    x+=dx*segH; y+=segH; dx*=0.82;
  }
  // root flare
  for(var k=0;k<4;k++){ var a=k/4*Math.PI*2+rnd();
    b.add(new THREE.ConeGeometry(r0*.55, r0*2.4, 5), color, Math.cos(a)*r0*.9, r0*.5, Math.sin(a)*r0*.9,
      Math.sin(a)*.9, 0, -Math.cos(a)*.9, 1,1,1, .2, rnd); }
  return {topX:x, topY:y};
}
function vegBranch(b, rnd, x, y, ang, len, r, color){
  var tilt=0.7+rnd()*0.5;
  b.add(new THREE.CylinderGeometry(r*.45, r, len, 6), color,
    x+Math.cos(ang)*Math.sin(tilt)*len*.5, y+Math.cos(tilt)*len*.5, Math.sin(ang)*Math.sin(tilt)*len*.5,
    Math.sin(ang)*tilt, 0, -Math.cos(ang)*tilt, 1,1,1, .22, rnd);
  return [x+Math.cos(ang)*Math.sin(tilt)*len, y+Math.cos(tilt)*len, Math.sin(ang)*Math.sin(tilt)*len];
}
var VEG_TREE_TYPES={
  greenhollow:{kind:'broadleaf', trunk:0x6e4f30, canopy:[0x2f6b35,0x3a7d3f,0x4d9448], accent:0xf29ac0, h:3.1, r:.34, blobs:5, blobR:1.45},
  crosshaven:{kind:'broadleaf', trunk:0x6e4f30, canopy:[0x356f3a,0x448544,0x57a04e], accent:0xf2c96b, h:3.0, r:.33, blobs:5, blobR:1.42},
  frostmere:{kind:'pine', trunk:0x5a4230, canopy:[0x2c5a4a,0x35685a,0x3f7a66], snow:0xeef4f8, h:3.6, r:.3},
  azure:{kind:'palm', trunk:0x8a6c48, canopy:[0x3d9e57,0x4db368,0x67c47a], accent:0x8a5a2b, h:3.8, r:.26},
  duskmire:{kind:'twisted', trunk:0x4a3d33, canopy:[0x3d5a3a,0x4a6b42,0x5d7a4a], moss:0x6b8a52, h:2.9, r:.38, blobs:4, blobR:1.25},
  embercrag:{kind:'charred', trunk:0x2e2622, canopy:[0x5a4a3a,0x6b5540,0x7a6248], ember:0xff7a2c, h:3.0, r:.32, blobs:2, blobR:.95},
  stonefall:{kind:'scrub', trunk:0x7a5c3d, canopy:[0x5d7a3d,0x6d8a48,0x7d9a55], accent:0xc9a86a, h:2.0, r:.36, blobs:5, blobR:1.35},
  skyridge:{kind:'windbent', trunk:0x7a6248, canopy:[0x4d9448,0x5da856,0x74bc66], accent:0xffffff, h:2.8, r:.3, blobs:5, blobR:1.3, lean:.34},
  stormvale:{kind:'windbent', trunk:0x5c4a38, canopy:[0x3a6b42,0x47804e,0x558f5a], accent:0xf2d13c, h:2.9, r:.32, blobs:5, blobR:1.35, lean:.3}
};
function vegTreeGeometry(typeId, variant){
  var T=VEG_TREE_TYPES[typeId]||VEG_TREE_TYPES.greenhollow;
  var rnd=vegRng(1000+variant*7717+typeId.length*131+typeId.charCodeAt(0)*17);
  var b=vegBuilder(), lean=(T.lean||0.06)*(0.7+rnd()*0.7)*(variant===1?-1:1);
  var top=vegTrunk(b, rnd, lean, T.h*(0.92+rnd()*.16), T.r, T.trunk, 3);
  var i, a, end;
  if(T.kind==='pine'){
    for(i=0;i<4;i++){
      var ty=T.h*0.42+i*T.h*0.19, tr=1.75-i*0.34;
      b.add(new THREE.ConeGeometry(tr, 1.7, 9), T.canopy[i%3], top.topX*(ty/T.h), ty+0.8, 0, (rnd()-.5)*.07, rnd()*3, (rnd()-.5)*.07, 1,1,1, .3, rnd);
      b.add(new THREE.ConeGeometry(tr*.72, 1.15, 9), T.snow, top.topX*(ty/T.h), ty+1.18, 0, 0, rnd()*3, 0, 1,1,1, .08, rnd);
    }
    b.add(new THREE.ConeGeometry(.34,.9,7), T.snow, top.topX, T.h+1.55, 0, 0,0,0, 1,1,1, .08, rnd);
  } else if(T.kind==='palm'){
    var fronds=8;
    for(i=0;i<fronds;i++){
      a=i/fronds*Math.PI*2+rnd()*.4;
      // drooping frond: two flattened tapered segments
      b.add(new THREE.ConeGeometry(.34, 2.3, 5), T.canopy[i%3],
        top.topX+Math.cos(a)*1.0, top.topY+0.42, Math.sin(a)*1.0,
        Math.sin(a)*1.15, 0, -Math.cos(a)*1.15, 1,1,.32, .3, rnd);
      // second frond segment starts inside the first segment's tip
      // (tip ≈ radial 2.05, y +0.89) so the frond reads continuous
      b.add(new THREE.ConeGeometry(.2, 1.5, 5), T.canopy[(i+1)%3],
        top.topX+Math.cos(a)*2.45, top.topY+0.62, Math.sin(a)*2.45,
        Math.sin(a)*1.75, 0, -Math.cos(a)*1.75, 1,1,.3, .3, rnd);
    }
    for(i=0;i<3;i++){ a=rnd()*6.28;
      b.add(new THREE.SphereGeometry(.17,7,6), T.accent, top.topX+Math.cos(a)*.3, top.topY-.22, Math.sin(a)*.3, 0,0,0, 1,1,1, .15, rnd); }
  } else {
    var nb=T.kind==='charred'?5:4, tips=[];
    for(i=0;i<nb;i++){
      a=i/nb*Math.PI*2+rnd()*.8;
      end=vegBranch(b, rnd, top.topX*.78, T.h*(0.62+rnd()*.2), a, 1.5+rnd()*.8, T.r*.5, T.trunk);
      tips.push(end);
      if(T.kind==='charred') // bare twig forks + ember tips
        vegBranch(b, rnd, end[0], end[1], a+.6, .8, T.r*.22, T.trunk);
    }
    var blobs=T.blobs||5;
    for(i=0;i<blobs;i++){
      var tip=tips[i%tips.length];
      var bx=i===0?top.topX:tip[0]+(rnd()-.5)*.7, by=i===0?top.topY+1.15:tip[1]+.45+rnd()*.4, bz=i===0?0:tip[2]+(rnd()-.5)*.7;
      if(T.kind==='windbent'){ bx+=0.35; }
      if(T.kind==='scrub'){ by=Math.min(by, T.h+1.0); }
      b.add(vegBlob(T.blobR*(0.75+rnd()*.45), 500+variant*97+i*13, T.kind==='scrub'?.62:.82),
        T.canopy[i%3], bx, by, bz, rnd()*.4, rnd()*3, rnd()*.4, 1,1,1, .34, rnd);
    }
    if(T.kind==='twisted') for(i=0;i<5;i++){ a=rnd()*6.28; // hanging moss
      b.add(new THREE.ConeGeometry(.16, 1.0+rnd()*.7, 5), T.moss,
        top.topX+Math.cos(a)*1.2, T.h+0.15, Math.sin(a)*1.2, Math.PI, 0, 0, 1,1,1, .3, rnd); }
    if(T.kind==='charred') for(i=0;i<4;i++){ var t2=tips[i%tips.length];
      b.add(new THREE.SphereGeometry(.09,6,5), T.ember, t2[0], t2[1]+.1, t2[2], 0,0,0, 1,1,1, .1, rnd); }
    if(T.accent && T.kind!=='charred') for(i=0;i<7;i++){ a=rnd()*6.28; var rr2=T.blobR*(0.8+rnd()*.5);
      b.add(new THREE.SphereGeometry(.1,6,5), T.accent,
        top.topX+Math.cos(a)*rr2, top.topY+0.75+rnd()*1.1, Math.sin(a)*rr2, 0,0,0, 1,1,1, .12, rnd); }
  }
  var g=b.build(); g.userData.tris=b.tris(); return g;
}
var _vegTreeMat=null, _vegTreeGeos={};
function vegTreeMaterial(){
  if(_vegTreeMat) return _vegTreeMat;
  _vegTreeMat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.93, metalness:0, flatShading:true,
    map:(typeof window!=='undefined' && window.LivingWorld)? window.LivingWorld.canopyTex() : null});
  _vegTreeMat.envMapIntensity=.35; _vegTreeMat.userData.envBase=.35;
  vegSway(_vegTreeMat, .045, 4.5);
  return _vegTreeMat;
}
// Plant a list of {x,z,sc} trees, typed by region, 3 variants each.
function plantTrees(list){
  if(!list.length) return 0;
  // V2.4.0: every trunk is solid (Phil could run through trees)
  list.forEach(function(t){ colliders.push({x:t.x,z:t.z,r:0.4*t.sc+0.15,kind:'tree'}); });
  var groups={}, dummy=new THREE.Object3D(), tmpC=new THREE.Color();
  list.forEach(function(t, idx){
    var reg=regionAt(t.x, t.z), typeId=VEG_TREE_TYPES[reg.id]?reg.id:'greenhollow';
    var variant=idx%3;
    // Spatial cells (320 units) so frustum culling can skip
    // off-screen forest instead of drawing the whole continent.
    var key=typeId+':'+variant+':'+Math.floor(t.x/320)+':'+Math.floor(t.z/320);
    (groups[key]=groups[key]||[]).push(t);
  });
  var total=0;
  Object.keys(groups).forEach(function(key){
    var parts=key.split(':'), typeId=parts[0], variant=+parts[1], items=groups[key];
    var geoKey=typeId+':'+variant;
    if(!_vegTreeGeos[geoKey]) _vegTreeGeos[geoKey]=vegTreeGeometry(typeId, variant);
    var im=new THREE.InstancedMesh(_vegTreeGeos[geoKey], vegTreeMaterial(), items.length);
    items.forEach(function(t, i){
      dummy.position.set(t.x, groundY(t.x,t.z)-.22, t.z);
      dummy.scale.set(t.sc, t.sc*(0.94+((i*37)%10)/10*.18), t.sc);
      dummy.rotation.set(0, (i*2.399)%6.28, 0);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      tmpC.setHSL(.29, .18, .94+((i*53)%10)/10*.1); // gentle per-tree tint variation
      im.setColorAt(i, tmpC);
    });
    im.castShadow=true; im.receiveShadow=true;
    im.name='veg-trees-'+key;
    scene.add(im); total+=items.length;
  });
  window.__vegTreeIMs=(window.__vegTreeIMs||0)+Object.keys(groups).length;
  buildLeafCards(list);
  return total;
}
/* Batch D (V2.6.1): leaf-cluster cards surfaced over the canopy
   blobs + painted flower cards, from the proof in
   batch-d-proof/REPORT.md §1. One InstancedMesh per card type per
   320-unit cell — the trees' own culling grid — so a whole view
   only ever pays for the cells on screen (+2 tris per card).
   Cards are registered in VEG_DENSITY_IMS, so the quality presets
   scale them exactly like grass (45/75/100%). Palm crowns are
   fronds already and charred trees are bare: no cards there. */
var _lwCardMats=null;
function lwCardMats(){
  if(_lwCardMats) return _lwCardMats;
  var leaf=new THREE.MeshStandardMaterial({map:window.LivingWorld.leafCardTex(), alphaTest:.42, side:THREE.DoubleSide, roughness:.95, metalness:0});
  leaf.envMapIntensity=.3; leaf.userData.envBase=.3; vegSway(leaf, .03, .6);
  var flower=new THREE.MeshStandardMaterial({map:window.LivingWorld.flowerCardTex(), alphaTest:.4, side:THREE.DoubleSide, roughness:.85, metalness:0});
  flower.envMapIntensity=.35; flower.userData.envBase=.35; vegSway(flower, .03, .6);
  _lwCardMats={leaf:leaf, flower:flower};
  return _lwCardMats;
}
function buildLeafCards(list){
  if(typeof window==='undefined' || !window.LivingWorld || !list.length) return;
  var mats=lwCardMats();
  var leafCells={}, flowerCells={}, dummy=new THREE.Object3D(), tmpC=new THREE.Color(), tmpC2=new THREE.Color();
  var density=window.LivingWorld.density();
  list.forEach(function(t, idx){
    var reg=regionAt(t.x, t.z), T=VEG_TREE_TYPES[reg.id]?VEG_TREE_TYPES[reg.id]:VEG_TREE_TYPES.greenhollow;
    if(T.kind==='palm'||T.kind==='charred') return;
    var rnd=vegRng(7000+idx*131);
    var gy=groundY(t.x,t.z)-.22, sc=t.sc;
    var centres=[];
    if(T.kind==='pine'){
      for(var ti=0; ti<3; ti++) centres.push([t.x, gy+(T.h*(.5+ti*.19))*sc, t.z, (1.6-ti*.3)*sc]);
    } else {
      centres.push([t.x, gy+(T.h+1.05)*sc, t.z, T.blobR*1.15*sc]);
      centres.push([t.x+.8*sc, gy+(T.h*.78)*sc, t.z+.3*sc, T.blobR*.85*sc]);
      centres.push([t.x-.8*sc, gy+(T.h*.82)*sc, t.z-.3*sc, T.blobR*.8*sc]);
    }
    var per=Math.max(6, Math.round(22*density));
    var cellKey=Math.floor(t.x/320)+':'+Math.floor(t.z/320);
    var arr=leafCells[cellKey]=leafCells[cellKey]||[];
    centres.forEach(function(cn){
      var n=Math.max(2, Math.round(per/centres.length));
      for(var k=0;k<n;k++){
        var th=rnd()*Math.PI*2, ph=Math.acos(2*rnd()-1);
        var dx=Math.sin(ph)*Math.cos(th), dy=Math.cos(ph), dz=Math.sin(ph)*Math.sin(th);
        if(dy<-.55) dy=-.55+rnd()*.2; // keep cards off the underside rim (proof tuning note)
        arr.push({x:cn[0]+dx*cn[3]*1.04, y:cn[1]+dy*cn[3]*.8, z:cn[2]+dz*cn[3]*1.04,
          rx:(rnd()-.5)*.9, ry:rnd()*Math.PI*2, rz:(rnd()-.5)*.9,
          s:(.8+rnd()*.55)*sc, tint:.82+rnd()*.3});
      }
    });
    if(T.accent && T.kind!=='pine'){
      var farr=flowerCells[cellKey]=flowerCells[cellKey]||[];
      for(var f=0; f<4; f++){
        var fa=rnd()*Math.PI*2;
        farr.push({x:t.x+Math.cos(fa)*T.blobR*sc*1.05, y:gy+(T.h+.45+rnd()*.6)*sc, z:t.z+Math.sin(fa)*T.blobR*sc*1.05,
          rx:-.3, ry:rnd()*Math.PI*2, rz:0, s:1.15*sc*(0.85+rnd()*.4), tint:1});
      }
    }
  });
  var leafTotal=0, flowerTotal=0;
  function emit(cells, geo, mat, name){
    var total=0;
    Object.keys(cells).forEach(function(key){
      var items=cells[key]; if(!items.length) return;
      var im=new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach(function(cd, i){
        dummy.position.set(cd.x, cd.y, cd.z);
        dummy.rotation.set(cd.rx, cd.ry, cd.rz);
        dummy.scale.set(cd.s, cd.s, cd.s);
        dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
        tmpC.setHSL(.29, .2, .5*cd.tint+.28); im.setColorAt(i, tmpC);
      });
      im.name=name+'-'+key; im.castShadow=false; im.receiveShadow=false;
      if(im.computeBoundingSphere) im.computeBoundingSphere();
      scene.add(im); VEG_DENSITY_IMS.push({im:im, full:items.length}); total+=items.length;
    });
    return total;
  }
  leafTotal=emit(leafCells, new THREE.PlaneGeometry(1.15,1.15), mats.leaf, 'lw-leafcards');
  flowerTotal=emit(flowerCells, new THREE.PlaneGeometry(.95,.95), mats.flower, 'lw-flowercards');
  window.__lwCards=window.__lwCards||{leaf:0, flower:0};
  window.__lwCards.leaf+=leafTotal; window.__lwCards.flower+=flowerTotal;
}
// Ground vegetation geometries (merged, vertex-coloured).
function vegGrassGeometry(){
  var b=vegBuilder(), rnd=vegRng(4242);
  for(var i=0;i<5;i++){
    var a=i/5*Math.PI*2+rnd()*.6, lean=.18+rnd()*.3, h=.55+rnd()*.4;
    b.add(new THREE.ConeGeometry(.06, h, 3), i%2?0x69b455:0x4d9448,
      Math.cos(a)*.13, h*.5, Math.sin(a)*.13, Math.sin(a)*lean, 0, -Math.cos(a)*lean, 1,1,.55, .35, rnd);
  }
  return b.build();
}
function vegFernGeometry(){
  var b=vegBuilder(), rnd=vegRng(777);
  for(var i=0;i<8;i++){
    var a=i/8*Math.PI*2+rnd()*.5;
    b.add(new THREE.ConeGeometry(.17, 1.05, 5), i%2?0x3d8a4a:0x2f7040,
      Math.cos(a)*.34, .3, Math.sin(a)*.34, Math.sin(a)*1.05, 0, -Math.cos(a)*1.05, 1,1,.3, .3, rnd);
  }
  return b.build();
}
function vegFlowerGeometry(){
  var b=vegBuilder(), rnd=vegRng(99);
  b.add(new THREE.CylinderGeometry(.02,.03,.42,5), 0x4d9448, 0,.21,0, 0,0,.08, 1,1,1, .2, rnd);
  for(var i=0;i<5;i++){ var a=i/5*Math.PI*2;
    b.add(new THREE.SphereGeometry(.075,6,5), 0xffffff, Math.cos(a)*.1, .46, Math.sin(a)*.1, 0,0,0, 1,.55,1, .06, rnd); }
  b.add(new THREE.SphereGeometry(.07,7,6), 0xf2c96b, 0,.48,0, 0,0,0, 1,.7,1, .06, rnd);
  b.add(new THREE.ConeGeometry(.09,.3,4), 0x57a04e, .08,.12,0, 0,0,-.8, 1,1,.5, .3, rnd);
  return b.build();
}
function vegReedGeometry(){
  var b=vegBuilder(), rnd=vegRng(31337);
  for(var i=0;i<6;i++){
    var a=rnd()*6.28, rr=rnd()*.16, h=1.15+rnd()*.6;
    b.add(new THREE.CylinderGeometry(.018,.035,h,4), i%2?0x6b8a42:0x87a04e,
      Math.cos(a)*rr, h*.5, Math.sin(a)*rr, (rnd()-.5)*.16, 0, (rnd()-.5)*.16, 1,1,1, .3, rnd);
    if(i<2) b.add(new THREE.CylinderGeometry(.05,.05,.3,6), 0x7a5230,
      Math.cos(a)*rr, h+.05, Math.sin(a)*rr, (rnd()-.5)*.16, 0, (rnd()-.5)*.16, 1,1,1, .15, rnd);
  }
  return b.build();
}
function vegMushroomGeometry(){
  var b=vegBuilder(), rnd=vegRng(5150);
  [[0,0,1],[.3,.14,.65],[-.26,.2,.5]].forEach(function(m){
    b.add(new THREE.CylinderGeometry(.09*m[2],.14*m[2],.42*m[2],7), 0xe8dcc2, m[0],.21*m[2],m[1], 0,0,0, 1,1,1, .12, rnd);
    b.add(new THREE.SphereGeometry(.3*m[2],9,6,0,Math.PI*2,0,Math.PI/2), 0x8a6fc9, m[0],.4*m[2],m[1], 0,0,0, 1,.75,1, .15, rnd);
    b.add(new THREE.SphereGeometry(.05*m[2],6,5), 0xf2e8ff, m[0]+.1*m[2],.58*m[2],m[1]+.08, 0,0,0, 1,.5,1, .05, rnd);
  });
  return b.build();
}
function vegBushGeometry(variant){
  var b=vegBuilder(), rnd=vegRng(600+variant*37);
  for(var i=0;i<4;i++){
    var a=i/4*Math.PI*2+rnd();
    b.add(vegBlob(.62+rnd()*.3, 900+variant*31+i*7, .72), [0x2f6b35,0x3a7d3f,0x4d9448][i%3],
      Math.cos(a)*.4, .42+rnd()*.2, Math.sin(a)*.4, rnd()*.4, rnd()*3, 0, 1,1,1, .34, rnd);
  }
  for(var j=0;j<5;j++){ a=rnd()*6.28;
    b.add(new THREE.SphereGeometry(.07,6,5), 0xc94f6d, Math.cos(a)*.75, .55+rnd()*.4, Math.sin(a)*.75, 0,0,0, 1,1,1, .1, rnd); }
  return b.build();
}
function vegRockGeometry(variant){
  var g=new THREE.DodecahedronGeometry(1,0), rnd=vegRng(1200+variant*91), p=g.attributes.position, v=new THREE.Vector3(), seen={};
  for(var i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    var key=v.x.toFixed(3)+','+v.y.toFixed(3)+','+v.z.toFixed(3);
    if(seen[key]==null) seen[key]=0.72+rnd()*0.55;
    v.multiplyScalar(seen[key]); v.y*=0.78;
    p.setXYZ(i,v.x,v.y,v.z);
  }
  g.computeVertexNormals();
  var b=vegBuilder();
  b.add(g, 0xffffff, 0,.32,0, 0, variant*1.1, 0, 1,1,1, .16, rnd);
  b.add(new THREE.DodecahedronGeometry(.42,0), 0xd8d2c4, .72,.12,.3, .4,1,.2, 1,.7,1, .16, rnd);
  return b.build();
}
var _vegGroundMat=null;
function vegGroundMaterial(){
  if(_vegGroundMat) return _vegGroundMat;
  _vegGroundMat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.95, metalness:0, flatShading:true});
  _vegGroundMat.envMapIntensity=.3; _vegGroundMat.userData.envBase=.3;
  vegSway(_vegGroundMat, .06, .8);
  return _vegGroundMat;
}
function vegDensityScale(){
  var q=(typeof player!=='undefined'&&player&&player.settings&&player.settings.quality)||'balanced';
  var f=q==='performance'?.45:(q==='quality'?1:.75);
  if(EOU_PHONE_TAILOR) f*=.5; // V3.1.2 phone tailoring: half the instanced vegetation on phones - same systems and look, fewer instances drawn
  return f;
}
function applyVegDensity(){
  var f=vegDensityScale();
  VEG_DENSITY_IMS.forEach(function(e){ e.im.count=Math.max(1, Math.floor(e.full*f)); });
}
window.__vegAudit=function(){
  var triInfo={};
  Object.keys(_vegTreeGeos).forEach(function(k){ triInfo[k]=_vegTreeGeos[k].userData.tris; });
  return {treeVariants:Object.keys(_vegTreeGeos).length, treeTris:triInfo,
    treeIMs:window.__vegTreeIMs||0, densityIMs:VEG_DENSITY_IMS.length,
    densityScale:vegDensityScale(),
    counts:VEG_DENSITY_IMS.map(function(e){ return e.im.name+':'+e.im.count+'/'+e.full; })};
};

function buildGroundTexture(){
  if(!scene) return;
  var dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  var counts = {};
  // Flat ground patch instanced mesh: list entries [x, y, z, sx, sy, rot]
  function patchIM(geo, mat, list, cols, key){
    if(!list.length){ counts[key] = 0; return null; }
    var im = new THREE.InstancedMesh(geo, mat, list.length);
    for(var i = 0; i < list.length; i++){
      var p = list[i];
      dummy.position.set(p[0], p[1], p[2]);
      dummy.scale.set(p[3], p[4], 1);
      dummy.rotation.set(-Math.PI/2, 0, p[5] || 0);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      if(cols) im.setColorAt(i, cols[i]);
    }
    im.count = list.length; im.receiveShadow = true;
    scene.add(im); counts[key] = list.length; return im;
  }
  // Upright instanced mesh: list entries [x, y, z, s] (+ optional sy, rotY, tilt)
  function propIM(geo, mat, list, cols, key, shadow){
    if(!list.length){ counts[key] = 0; return null; }
    var im = new THREE.InstancedMesh(geo, mat, list.length);
    for(var i = 0; i < list.length; i++){
      var p = list[i];
      dummy.position.set(p[0], p[1], p[2]);
      dummy.scale.set(p[3], p[4] || p[3], p[3]);
      dummy.rotation.set(p[6] || 0, p[5] || 0, p[7] || 0);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      if(cols) im.setColorAt(i, cols[i]);
    }
    im.count = list.length; if(shadow) im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im); counts[key] = list.length; return im;
  }
  var dirtMat = ART.std(0xffffff, {rough:1, map:ART.dirtTex});
  dirtMat.polygonOffset = true; dirtMat.polygonOffsetFactor = -1; dirtMat.polygonOffsetUnits = -1;
  var patchGeo = new THREE.CircleGeometry(1, 10);
  (function(){ // jitter the rim — no two patches are the same perfect oval, and none reads as a placed "blob"
    var pp=patchGeo.attributes.position;
    for(var pvi=1; pvi<pp.count; pvi++){ var pl=Math.hypot(pp.getX(pvi), pp.getY(pvi)); if(pl>.5){ var ps=.72+((pvi*37)%10)/10*.5; pp.setX(pvi, pp.getX(pvi)*ps); pp.setY(pvi, pp.getY(pvi)*ps); } }
    patchGeo.computeVertexNormals();
  })();
  var cDirt = new THREE.Color(0x8a6b4a), cDirtD = new THREE.Color(0x6e5236), cWorn = new THREE.Color(0x7d8a4d);

  /* ---------- 1) Road edges ---------- */
  var verge = [], vergeCol = [], edgeStone = [], edgeTuft = [], edgeTuftCol = [];
  REGIONS.forEach(function(r){
    var len = Math.hypot(r.x, r.z), ux = r.x/len, uz = r.z/len, px = -uz, pz = ux;
    for(var d = ROAD_START + 8; d < len - 14; d += 3.6){
      for(var side = -1; side <= 1; side += 2){
        var off = 3.6 + Math.random()*1.1;
        var x = ux*d + px*off*side, z = uz*d + pz*off*side;
        var rr = Math.hypot(x, z);
        if(rr > 116 && rr < 246) continue; // the moat crossing is bridge deck only
        if(isWet(x, z, .5)) continue;
        // No height gate here: groundY() holds every road corridor
        // level at ≈0 by design, so a beach-style height test would
        // strip the verge from almost every road. isWet() above is
        // the water protection — the corridor itself is dry land.
        var gy = groundY(x, z);
        if(Math.random() < .82){ // worn dirt verge hugging the road's edge
          verge.push([x, gy+.045, z, .55 + Math.random()*.65, .45 + Math.random()*.5, Math.random()*3]);
          // Instance colours MULTIPLY the dirt texture (already a mid
          // brown), so they are near-white tints, not browns — a brown
          // here would double-darken the patch to near-black.
          if(Math.random() < .45) tmpC.setRGB(.82, .92, .66); // worn grass
          else tmpC.setRGB(1.0, .9, .74);                      // bare dirt
          tmpC.offsetHSL(0, 0, (Math.random()-.5)*.07);
          vergeCol.push(tmpC.clone());
        }
        if(Math.random() < .4){ // a stone kicked to the roadside
          var sx = ux*d + px*(3.5 + Math.random()*1.8)*side, sz = uz*d + pz*(3.5 + Math.random()*1.8)*side;
          if(!isWet(sx, sz, .5)) edgeStone.push([sx, groundY(sx, sz)+.09, sz, .5 + Math.random()*1.1, .45 + Math.random()*.6, Math.random()*3]);
        }
        if(Math.random() < .55){ // grass tuft where feet step off the road
          var tx = ux*d + px*(4 + Math.random()*2.2)*side, tz = uz*d + pz*(4 + Math.random()*2.2)*side;
          if(!isWet(tx, tz, .5) && groundY(tx, tz) > -.1){
            edgeTuft.push([tx, groundY(tx, tz)+.2, tz, .8 + Math.random()*1.2]);
            edgeTuftCol.push(new THREE.Color(0x3f7a3a).lerp(new THREE.Color(0x69b455), Math.random()));
          }
        }
      }
    }
  });
  patchIM(patchGeo, dirtMat, verge, vergeCol, 'verge');
  propIM(new THREE.DodecahedronGeometry(.2), ART.stoneMat(0xa89c8c, .95), edgeStone, null, 'edgeStones');
  propIM(vegGrassGeometry(), vegGroundMaterial(), edgeTuft.map(function(r){ return [r[0], r[1]-.22, r[2], r[3]]; }), edgeTuftCol, 'edgeTufts');

  /* ---------- 2) Tree & stone bases ---------- */
  var treePts = window.__treePts || [], rockPts = window.__rockPts || [];
  var ring = [], ringCol = [], litter = [], litterCol = [], roots = [];
  var cMoss = new THREE.Color(0x4d7038);
  var litterPalette = [0x7a6b35, 0x8a7a3a, 0x6b7a35, 0x9a7a3c, 0x5d7038];
  treePts.forEach(function(p){
    var gy = groundY(p[0], p[1]), reg = regionAt(p[0], p[1]);
    var rs = .68 + Math.random()*.45;
    ring.push([p[0], gy+.04, p[1], rs, rs*(0.8 + Math.random()*.4), Math.random()*3]);
    tmpC.setRGB(.96, .9, .8).lerp(new THREE.Color(reg.ground).lerp(new THREE.Color(0xffffff), .6), .35).offsetHSL(0, 0, (Math.random()-.5)*.06);
    if(reg.id === 'duskmire' || reg.id === 'greenhollow') tmpC.lerp(new THREE.Color(0x7d9a5e), .3); // moss in the wet woods
    ringCol.push(tmpC.clone());
    var la = Math.random()*Math.PI*2, ld = .3 + Math.random()*.7; // leaf litter drifted to one side
    litter.push([p[0] + Math.cos(la)*ld, gy+.052, p[1] + Math.sin(la)*ld, .55 + Math.random()*.6, .45 + Math.random()*.5, Math.random()*3]);
    litterCol.push(new THREE.Color(litterPalette[(Math.random()*litterPalette.length)|0]).offsetHSL(0, 0, (Math.random()-.5)*.05));
    if(Math.random() < .8){ // one exposed root reaching out of the ring
      var ra = Math.random()*Math.PI*2;
      roots.push([p[0] + Math.cos(ra)*.5, gy+.09, p[1] + Math.sin(ra)*.5, .8 + Math.random()*.7, -ra]);
    }
  });
  patchIM(patchGeo, dirtMat, ring, ringCol, 'treeRings');
  patchIM(new THREE.CircleGeometry(1, 8), ART.std(0xffffff, {rough:1, map:ART.leafTex}), litter, litterCol, 'leafLitter');
  (function(){ // roots lie flat, pointing outward — their own loop (rotY matters, not rotZ)
    if(!roots.length){ counts.roots = 0; return; }
    var im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .15, .2), ART.std(0xffffff, {rough:.95, map:ART.barkTex}), roots.length);
    roots.forEach(function(p, i){
      dummy.position.set(p[0], p[1], p[2]);
      dummy.scale.set(p[3], 1, 1);
      dummy.rotation.set(0, p[4], 0);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    });
    im.count = roots.length; im.receiveShadow = true; scene.add(im); counts.roots = roots.length;
  })();
  var rockRing = [], rockRingCol = [], peb = [], pebCol = [], rockTuft = [], rockTuftCol = [];
  rockPts.forEach(function(p){
    var gy = groundY(p[0], p[1]);
    rockRing.push([p[0], gy+.04, p[1], .8 + Math.random()*.5, .7 + Math.random()*.4, Math.random()*3]);
    rockRingCol.push(new THREE.Color(0xf2ede2).lerp(new THREE.Color(0xbfb49c), Math.random()*.5));
    for(var i = 0; i < 3; i++){ // pebbles shed around the stone
      var a = Math.random()*Math.PI*2, dd = .7 + Math.random()*1.1;
      var qx = p[0] + Math.cos(a)*dd, qz = p[1] + Math.sin(a)*dd;
      if(isWet(qx, qz, .3)) continue;
      peb.push([qx, groundY(qx, qz)+.06, qz, .5 + Math.random()*.9, .4 + Math.random()*.5, Math.random()*3]);
      pebCol.push(new THREE.Color(0x8f887a).offsetHSL(0, 0, (Math.random()-.5)*.09));
    }
    for(var j = 0; j < 2; j++){ // tufts gripping the stone's base
      var a2 = Math.random()*Math.PI*2, dd2 = .8 + Math.random()*.8;
      var tx2 = p[0] + Math.cos(a2)*dd2, tz2 = p[1] + Math.sin(a2)*dd2;
      if(isWet(tx2, tz2, .3) || groundY(tx2, tz2) < .2) continue;
      rockTuft.push([tx2, groundY(tx2, tz2)+.2, tz2, .7 + Math.random()*.9]);
      rockTuftCol.push(new THREE.Color(0x3f7a3a).lerp(new THREE.Color(0x69b455), Math.random()));
    }
  });
  patchIM(patchGeo, dirtMat, rockRing, rockRingCol, 'rockRings');
  propIM(new THREE.DodecahedronGeometry(.17), ART.stoneMat(0xffffff, .95), peb, pebCol, 'rockPebbles');
  propIM(vegGrassGeometry(), vegGroundMaterial(), rockTuft.map(function(r){ return [r[0], r[1]-.22, r[2], r[3]]; }), rockTuftCol, 'rockTufts');

  /* ---------- 3) Water edges ---------- */
  var shore = [], shoreCol = [], shorePeb = [], shorePebCol = [], lavaPeb = [], reeds = [], reedCol = [];
  // Bright values: they multiply the mid-brown dirt texture, landing
  // as wet earth / sand / foam / ice / basalt on the ground.
  var cWet = new THREE.Color(0x8a6f52), cSand = new THREE.Color(0xe8d3a2), cFoam = new THREE.Color(0xf7f3e6),
      cIce = new THREE.Color(0xeaf6ff), cBasalt = new THREE.Color(0x77655a);
  // One shoreline sample: a patch (and maybe pebbles / reeds) wherever
  // the land at (x, z) sits in the waterline height band.
  function shoreSample(x, z, kind){
    var gy = groundY(x, z);
    if(gy < -.3 || gy > 2.9) return; // the band now climbs the steep bank: wet at the waterline, sand strip, sandy bank top
    shore.push([x, Math.max(gy, -.06)+.045, z, .65 + Math.random()*.8, .55 + Math.random()*.6, Math.random()*3]);
    if(kind === 'lava') tmpC.copy(cBasalt).offsetHSL(0, 0, (Math.random()-.5)*.05);
    else if(kind === 'ice') tmpC.copy(cIce).offsetHSL(0, 0, (Math.random()-.5)*.04);
    else if(gy < .1) tmpC.copy(Math.random() < .4 ? cFoam : cWet); // foam flecks in the wet band
    else if(gy < .55) tmpC.copy(cWet).lerp(cSand, (gy + .3)/.85*.6); // wet sand darkening to dry
    else tmpC.copy(cSand).offsetHSL(0, 0, (Math.random()-.5)*.05);
    shoreCol.push(tmpC.clone());
    if(Math.random() < .45 && gy > -.05 && gy < 1.6){ // shoreline pebbles
      var px2 = x + (Math.random()-.5)*2.4, pz2 = z + (Math.random()-.5)*2.4, pg = groundY(px2, pz2);
      if(pg > -.1 && pg < 2.3){
        if(kind === 'lava') lavaPeb.push([px2, pg+.07, pz2, .5 + Math.random()*.9, .4 + Math.random()*.5, Math.random()*3]);
        else { shorePeb.push([px2, pg+.06, pz2, .5 + Math.random()*.9, .4 + Math.random()*.5, Math.random()*3]);
               shorePebCol.push(new THREE.Color(kind === 'ice' ? 0xcfe0ea : 0x9a927f).offsetHSL(0, 0, (Math.random()-.5)*.08)); }
      }
    }
    if(kind !== 'lava' && kind !== 'ice' && Math.random() < .3 && gy > -.08 && gy < .5){ // reeds at the waterline
      reeds.push([x, gy+.5, z, .8 + Math.random()*.7, 1 + Math.random()*.9, Math.random()*3, (Math.random()-.5)*.14, (Math.random()-.5)*.14]);
      reedCol.push(new THREE.Color(0x5d7a35).lerp(new THREE.Color(0xa89a55), Math.random()*.6));
    }
  }
  function shoreRing(cx, cz, r, kind){
    var n = Math.max(14, Math.round(r*1.15));
    for(var i = 0; i < n; i++){
      var a = (i/n)*Math.PI*2 + (Math.random()-.5)*.05;
      var rr = r + (Math.random()-.5)*12;
      if(Math.random() < .24) continue; // broken, scattered shoreline — never a neat dotted line (the Willowmere pond shore)
      shoreSample(cx + Math.cos(a)*rr, cz + Math.sin(a)*rr, kind);
    }
  }
  WATER_SPOTS.forEach(function(wp){ // every lake, bay, pond and pool, ringed at several radii — the height band finds the true waterline
    var kind = 'water', reg = regionAt(wp.x, wp.z);
    if(reg.id === 'embercrag') kind = 'lava'; else if(reg.id === 'frostmere') kind = 'ice';
    [.55, .8, 1, 1.14].forEach(function(f){ shoreRing(wp.x, wp.z, wp.r*f, kind); });
  });
  shoreRing(0, 0, 126, 'water'); shoreRing(0, 0, 235, 'water'); // both shores of the Crosshaven moat
  shoreRing(0, 0, 162, 'water'); shoreRing(0, 0, 196, 'water'); // the moat's true waterlines on the new steep banks
  shoreRing(0, 0, 972, 'water'); // the continent's rim — sand and foam where the land runs out
  shoreRing(0, 0, 940, 'water'); shoreRing(0, 0, 956, 'water'); // the coast waterline, where the raised land drops to the sea
  (function(){ // the Greenhollow stream's banks
    for(var s2 = 0; s2 < STREAM_PTS.length - 1; s2++){
      var ax = STREAM_PTS[s2][0], az = STREAM_PTS[s2][1], bx2 = STREAM_PTS[s2+1][0], bz2 = STREAM_PTS[s2+1][1];
      var vx = bx2-ax, vz = bz2-az, vl = Math.hypot(vx, vz) || 1, nx = -vz/vl, nz = vx/vl;
      var steps = Math.floor(vl/7);
      for(var st = 0; st <= steps; st++){
        for(var sd = -1; sd <= 1; sd += 2){
          var off = (4.8 + Math.random()*2)*sd;
          shoreSample(ax + vx*st/steps + nx*off, az + vz*st/steps + nz*off, 'water');
        }
      }
    }
  })();
  (function(){ // Embercrag's lava flows and the Ashen Crown's foot — basalt crust and glowing pebbles along the molten edges
    var ec = regionById('embercrag'), vx2 = ec.x + 90, vz2 = ec.z + 54;
    shoreRing(vx2, vz2, 31, 'lava');
    [[[vx2, vz2],[ec.x+55, ec.z+40],[ec.x+20, ec.z+30],[ec.x-15, ec.z+38]],
     [[vx2, vz2],[ec.x+120, ec.z+80],[ec.x+90, ec.z+130],[ec.x+72, ec.z+78]]].forEach(function(flow){
      for(var s2 = 0; s2 < flow.length - 1; s2++){
        var ax = flow[s2][0], az = flow[s2][1], bx2 = flow[s2+1][0], bz2 = flow[s2+1][1];
        var vx = bx2-ax, vz = bz2-az, vl = Math.hypot(vx, vz) || 1, nx = -vz/vl, nz = vx/vl;
        var steps = Math.floor(vl/6);
        for(var st = 0; st <= steps; st++){
          for(var sd = -1; sd <= 1; sd += 2){
            var off = (3.1 + Math.random()*1.6)*sd;
            shoreSample(ax + vx*st/steps + nx*off, az + vz*st/steps + nz*off, 'lava');
          }
        }
      }
    });
  })();
  var wetMat = ART.std(0xd8c49c, {rough:.42, map:ART.sandTex, env:.7}); // damp sheen on the waterline band
  wetMat.polygonOffset = true; wetMat.polygonOffsetFactor = -1; wetMat.polygonOffsetUnits = -1;
  patchIM(patchGeo, wetMat, shore, shoreCol, 'shorePatches');
  propIM(new THREE.DodecahedronGeometry(.17), ART.stoneMat(0xffffff, .95), shorePeb, shorePebCol, 'shorePebbles');
  propIM(new THREE.DodecahedronGeometry(.17), ART.std(0x3a2a22, {rough:.8, emissive:0xd9541e, emissiveIntensity:.55}), lavaPeb, null, 'lavaPebbles');
  (function(){ var im=propIM(vegReedGeometry(), vegGroundMaterial(), reeds.map(function(r){ return [r[0], r[1]-.5, r[2], r[3], r[4], r[5], r[6], r[7]]; }), reedCol, 'reeds'); if(im){ im.name='veg-reeds'; VEG_DENSITY_IMS.push({im:im, full:reeds.length}); } })();
  window.__groundTexCounts = counts;
}
/* ================================================================
   STREET LAMPS — Crosshaven, the roads and every town, lit at
   night while the wilds stay dark.
   ----------------------------------------------------------------
   The old dressing pass put four lanterns on each road and
   nothing in the towns, so night fell evenly everywhere. This
   pass places lamps where people actually live and walk:
   • every road out of Crosshaven, a lamp roughly every 33 units,
     alternating sides, plus a lamp at each Grand Gate shore;
   • Crosshaven's plaza in three rings, flanking every named
     facility (Market Street, Canal Walk, the Research Hub, the
     harbour shore…), and along both canal banks;
   • a ring around every sanctuary, Crosshaven's included;
   • every town and named place in every region — a ring of five
     around each main settlement, a pair at each smaller place,
     and four lamps standing on Sapphire Bay's harbour platform.
   Styles follow the region: warm lantern gold in Crosshaven and
   Greenhollow, violet glow in Duskmire, storm-yellow in
   Stormvale, ember orange in Embercrag, ice-crystal cyan in
   Frostmere, pale sky-gold in Skyridge.
   Performance: everything visual is SIX InstancedMeshes (base,
   post, cap, glass, halo, ground pool) sharing materials — the
   glass is an unlit material whose brightness, the halo opacity
   and the pool opacity are all driven from the day/night clock
   in updateDayNight(), so lamps are dim glass by day and glow
   from dusk. Real light comes from a POOL of six PointLights
   that updateDayNight() keeps re-assigning to the lamps nearest
   the player — never one light per lamp. Every placement is
   dry-checked, kept off the road surface, and kept clear of
   every collider and house (Sapphire Bay's platform lamps are
   the one deliberate exception: they stand on the harbour
   platform over the water, like its houses).
   ================================================================ */
function buildStreetLamps(){
  if(!scene) return;
  var STYLE = {
    crosshaven:{glass:0xffd98a, post:0x4a3826, cap:0x2e4a6b},
    greenhollow:{glass:0xffd98a, post:0x4a3826, cap:0x3d5c34},
    duskmire:{glass:0xc9a0ff, post:0x39334a, cap:0x2c2440},
    azure:{glass:0xffe9b0, post:0x5c4a34, cap:0xc45a7a},
    stonefall:{glass:0xffd98a, post:0x54483a, cap:0x6e3b2a},
    stormvale:{glass:0xf7e86b, post:0x3d4657, cap:0x2e3a4d},
    embercrag:{glass:0xff9a3c, post:0x2c2320, cap:0x1f1a17},
    skyridge:{glass:0xfff3cf, post:0x6b6252, cap:0x7a94a8},
    frostmere:{glass:0xaee9ff, post:0x8fa5b5, cap:0xd6ecf7}
  };
  var pts = [];
  function clearOf(x, z){
    for(var i = 0; i < colliders.length; i++){
      var c = colliders[i], dx = x - c.x, dz = z - c.z, rr = c.r + ((c.kind==='tree'||c.kind==='rock')?1.7:1.1);
      if(dx*dx + dz*dz < rr*rr) return false;
    }
    var hp = window.__housePts || [];
    for(var j = 0; j < hp.length; j++){
      var hx = x - hp[j][0], hz = z - hp[j][1];
      if(hx*hx + hz*hz < 30) return false;
    }
    for(var k = 0; k < pts.length; k++){
      var lx = x - pts[k].x, lz = z - pts[k].z;
      if(lx*lx + lz*lz < 49) return false; // lamps never crowd: 7+ units apart
    }
    return true;
  }
  function okLamp(x, z, roadLamp){
    if(isWet(x, z, 1.2)) return false;
    if(groundY(x, z) < 0.2) return false;
    if(distToCanal(x, z) < 4) return false;
    if(distToRoad(x, z) < 4.4) return false; // beside the road, never on it
    if(!roadLamp && Math.hypot(x, z) < 130 && distToRoadLine(x, z) < 6) return false; // Crosshaven gate approaches stay clear
    if(inTownBuilding(x, z, 0.4)) return false; // never inside a town building/stall
    return clearOf(x, z);
  }
  function tryAdd(x, z, st, ax, az, roadLamp){
    var cx = x, cz = z;
    if(!okLamp(cx, cz, roadLamp)){
      var d = findDry(cx, cz, ax, az); cx = d[0]; cz = d[1];
      if(!okLamp(cx, cz, roadLamp)){
        var placed = false;
        for(var rr = 3; rr <= 9 && !placed; rr += 3){
          for(var aa = 0; aa < 8 && !placed; aa++){
            var nx = x + Math.cos(aa/8*6.283)*rr, nz = z + Math.sin(aa/8*6.283)*rr;
            if(okLamp(nx, nz, roadLamp)){ cx = nx; cz = nz; placed = true; }
          }
        }
        if(!placed) return false;
      }
    }
    pts.push({x:cx, z:cz, y:groundY(cx, cz), glass:st.glass, post:st.post, cap:st.cap, platform:false});
    return true;
  }
  function ring(cx, cz, st, n, rad, phase, ax, az){
    for(var i = 0; i < n; i++){
      var a = phase + i/n*Math.PI*2;
      tryAdd(cx + Math.cos(a)*rad, cz + Math.sin(a)*rad, st, ax, az, false);
    }
  }
  var chSt = STYLE.crosshaven;
  // ---- The roads: a lamp every ~33 units, alternating sides,
  // plus one at each Grand Gate shore (plaza side and wild side).
  REGIONS.forEach(function(r){
    var st = STYLE[r.id] || chSt;
    var len = Math.hypot(r.x, r.z), ux = r.x/len, uz = r.z/len, px = -uz, pz = ux;
    var side = 1;
    for(var d = 246; d < len - 52; d += 33){
      side = -side;
      if(!tryAdd(ux*d + px*5.6*side, uz*d + pz*5.6*side, st, r.x, r.z, true)){
        tryAdd(ux*d - px*5.6*side, uz*d - pz*5.6*side, st, r.x, r.z, true);
      }
    }
    [112, 240].forEach(function(gd, gi){
      var gs = gi === 0 ? 1 : -1;
      tryAdd(ux*gd + px*5.8*gs, uz*gd + pz*5.8*gs, chSt, ux*gd, uz*gd, true);
    });
  });
  // ---- Crosshaven: plaza rings, facility lamps, harbour shore,
  // and lamps along both canal banks.
  [[26, 8, .3], [52, 12, .55], [86, 14, .15]].forEach(function(rg){
    for(var i = 0; i < rg[1]; i++){
      var a = rg[2] + i/rg[1]*Math.PI*2;
      tryAdd(Math.cos(a)*rg[0], Math.sin(a)*rg[0], chSt, 0, 0, false);
    }
  });
  CH_SUBS.forEach(function(cs){
    tryAdd(cs[1] + 6.5, cs[2] + 2, chSt, cs[1], cs[2], false);
    tryAdd(cs[1] - 6.5, cs[2] - 2, chSt, cs[1], cs[2], false);
  });
  townPlan('crosshaven').lamps.forEach(function(lp){ tryAdd(lp.x, lp.z, chSt, 0, 0, false); });
  tryAdd(-18, 121, chSt, -18, 108, false); // the harbour shore
  tryAdd(21, 120, chSt, 21, 108, false);
  CANAL_SEGS.forEach(function(seg){
    var mx = (seg.ax + seg.bx)/2, mz = (seg.az + seg.bz)/2;
    var vx = seg.bx - seg.ax, vz = seg.bz - seg.az, vl = Math.hypot(vx, vz) || 1;
    var nx = -vz/vl, nz = vx/vl;
    [.3, .7].forEach(function(f){
      var qx = seg.ax + vx*f, qz = seg.az + vz*f;
      tryAdd(qx + nx*4.6, qz + nz*4.6, chSt, qx, qz, false);
      tryAdd(qx - nx*4.6, qz - nz*4.6, chSt, qx, qz, false);
    });
  });
  // ---- Sanctuaries: a welcoming ring at every temple.
  ring(0, 0, chSt, 6, 12.5, .4, 0, 0);
  REGIONS.forEach(function(r){ ring(r.x, r.z, STYLE[r.id] || chSt, 4, 11.5, (r.x % 7)*.3, r.x, r.z); });
  // ---- Towns and named places: a ring of five around each main
  // settlement, a pair at every smaller named place.
  REGIONS.forEach(function(r){
    var st = STYLE[r.id] || chSt;
    var townIdx = (typeof r.townSub === 'number' ? r.townSub : 1);
    r.subs.forEach(function(s, si){
      var cx = r.x + s[1], cz = r.z + s[2];
      if(si === townIdx){
        // V2.4.0: lamps line the market square and main/cross streets
        townPlan(r.id).lamps.forEach(function(lp){ tryAdd(lp.x, lp.z, st, r.x, r.z, false); });
      }
      else { tryAdd(cx + 8, cz + 3, st, r.x, r.z, false); tryAdd(cx - 7, cz - 5, st, r.x, r.z, false); }
    });
  });
  // ---- Sapphire Bay: four lamps on the harbour platform itself,
  // standing on its deck like the houses do (fixed deck height).
  (function(){
    var az = regionById('azure'), bay = null;
    az.subs.forEach(function(s){ if(s[0] === 'Sapphire Bay') bay = [az.x + s[1], az.z + s[2]]; });
    if(!bay) return;
    [[-9, -7], [9.5, -5], [-4, 9.5], [10.5, 8]].forEach(function(off){
      var x = bay[0] + off[0], z = bay[1] + off[1], clash = false;
      for(var k = 0; k < pts.length; k++){ var dx = x - pts[k].x, dz = z - pts[k].z; if(dx*dx + dz*dz < 49) clash = true; }
      if(!clash) pts.push({x:x, z:z, y:.55, glass:STYLE.azure.glass, post:STYLE.azure.post, cap:STYLE.azure.cap, platform:true});
    });
  })();
  if(!pts.length) return;
  pts.forEach(function(lp){ colliders.push({x:lp.x,z:lp.z,r:0.34,kind:'lamp'}); addSolid(lp.x,lp.z,0.6,'lamp'); });
  window.__lampPts = pts;
  window.__lampCount = pts.length;
  // ---- Instanced lamp furniture: flared base, tapered post,
  // lantern cap, glowing glass, soft halo, pool of light.
  var dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  var N = pts.length;
  var baseIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.17, .22, .34, 8), ART.stoneMat(0xffffff, .95), N);
  var postIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .095, 2.7, 7), ART.woodMat(0xffffff, .8), N);
  var capIM  = new THREE.InstancedMesh(new THREE.ConeGeometry(.44, .42, 8), ART.std(0xffffff, {rough:.55, metal:.35}), N);
  var glassMat = new THREE.MeshBasicMaterial({color:0xffffff});
  glassMat.color.setScalar(.25); // dim glass until the first dusk
  var glassIM = new THREE.InstancedMesh(new THREE.SphereGeometry(.23, 10, 8), glassMat, N);
  var haloMat = new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending});
  var haloIM = new THREE.InstancedMesh(new THREE.SphereGeometry(.62, 10, 8), haloMat, N);
  var poolCv = document.createElement('canvas'); poolCv.width = poolCv.height = 128;
  var pg = poolCv.getContext('2d');
  var grad = pg.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,.85)'); grad.addColorStop(.45, 'rgba(255,255,255,.32)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  pg.fillStyle = grad; pg.fillRect(0, 0, 128, 128);
  var poolTex = new THREE.CanvasTexture(poolCv);
  var poolMat = new THREE.MeshBasicMaterial({map:poolTex, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending});
  poolMat.polygonOffset = true; poolMat.polygonOffsetFactor = -3; poolMat.polygonOffsetUnits = -3;
  var poolIM = new THREE.InstancedMesh(new THREE.CircleGeometry(6.2, 20), poolMat, N);
  poolIM.renderOrder = 2;
  pts.forEach(function(p, i){
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(p.x, p.y + .17, p.z); dummy.updateMatrix(); baseIM.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y + 1.62, p.z); dummy.updateMatrix(); postIM.setMatrixAt(i, dummy.matrix);
    tmpC.setHex(p.post); baseIM.setColorAt(i, tmpC); postIM.setColorAt(i, tmpC);
    dummy.position.set(p.x, p.y + 3.05, p.z); dummy.updateMatrix(); glassIM.setMatrixAt(i, dummy.matrix);
    tmpC.setHex(p.glass); glassIM.setColorAt(i, tmpC); haloIM.setColorAt(i, tmpC); poolIM.setColorAt(i, tmpC);
    dummy.position.set(p.x, p.y + 3.38, p.z); dummy.updateMatrix(); capIM.setMatrixAt(i, dummy.matrix);
    tmpC.setHex(p.cap); capIM.setColorAt(i, tmpC);
    dummy.position.set(p.x, p.y + 3.05, p.z); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); haloIM.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(-Math.PI/2, 0, 0);
    var ps = p.platform ? .55 : (.9 + (i % 5)*.07);
    dummy.scale.set(ps, ps, ps);
    dummy.position.set(p.x, p.y + .1, p.z); dummy.updateMatrix(); poolIM.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
  });
  baseIM.count = postIM.count = capIM.count = glassIM.count = haloIM.count = poolIM.count = N;
  postIM.castShadow = true;
  scene.add(baseIM); scene.add(postIM); scene.add(capIM); scene.add(glassIM); scene.add(haloIM); scene.add(poolIM);
  window.__lampMats = {glass:glassMat, pool:poolMat, halo:haloMat};
  // ---- The pooled real lights: six PointLights that
  // updateDayNight() keeps moving to the lamps nearest the
  // player, so lit streets cost six lights however many lamps
  // there are.
  window.__lampLights = [];
  for(var li = 0; li < 6; li++){
    var pl = new THREE.PointLight(0xffd98a, 0, 21, 1.7);
    pl.userData.on = false;
    scene.add(pl);
    window.__lampLights.push(pl);
  }
}
function buildWorldDetail(){
  if(!scene) return;
  var S = function(c, o){ return ART.std(c, o || {}); };
  // ---- shared materials ----
  var stoneM  = ART.stoneMat(0xd9d2c2, .95), stoneDk = ART.stoneMat(0x8f887a, .97),
      darkRock= S(0x3c3430, {rough:.95, map:ART.barkTex}), woodM = ART.woodMat(0xb08a5c, .82),
      woodDk  = ART.woodMat(0x7d5f3a, .85), goldM = S(0xd9a441, {rough:.3, metal:.85}),
      slateM  = S(0x3d4657, {rough:.8, map:ART.roofTex}), blueRoof = S(0x2e5f9e, {rough:.7, map:ART.roofTex}),
      iceM    = S(0xbfe2f2, {rough:.18, metal:.05}), iceGlow = S(0x9fd8f2, {rough:.15, emissive:0x2c6a8a, emissiveIntensity:.5}),
      coralM  = S(0xcf8296, {rough:.7}), coralDk = S(0xb96a7e, {rough:.75}), // coral, toned down from the old saturated pink
      lavaM   = S(0xe85d1e, {rough:.55, emissive:0x8a2c00, emissiveIntensity:.9}),
      emberM  = S(0xff8a3c, {rough:.4, emissive:0xa83c00, emissiveIntensity:1}),
      sandM   = S(0xdcc493, {rough:1}), leafM = S(0x3d7d3a, {rough:.92, map:ART.leafTex, flat:true}),
      leafLt  = S(0x5da24e, {rough:.92, map:ART.leafTex, flat:true}),
      lampM   = S(0xd8e2ea, {rough:.3, emissive:0xa86f14, emissiveIntensity:.04}),
      stormM  = S(0xf2d13c, {rough:.35, emissive:0xa8860e, emissiveIntensity:.8});
  (window.__winMats=window.__winMats||[]).push(lampM);
  // ---- tiny geometry helpers (target group first) ----
  function bx(g, mat, w, h, d, x, y, z, ry){ var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if(ry) m.rotation.y = ry; g.add(m); return m; }
  function cy(g, mat, rt, rb, h, seg, x, y, z){ var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); g.add(m); return m; }
  function cn(g, mat, r, h, seg, x, y, z){ var m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat); m.position.set(x, y, z); g.add(m); return m; }
  function sph(g, mat, r, x, y, z){ var m = new THREE.Mesh(ART.ball(r, 12, 9), mat); m.position.set(x, y, z); g.add(m); return m; }
  function oct(g, mat, r, x, y, z){ var m = new THREE.Mesh(new THREE.OctahedronGeometry(r), mat); m.position.set(x, y, z); g.add(m); return m; }
  function labelAbove(g, name, color, y, s){ var lb = labelSprite(name, color || '#ffffff', s || 8); lb.position.y = y; g.add(lb); return lb; }
  // Place a landmark group: dry-nudged toward (tx,tz) unless it is a
  // platform build standing in water on purpose ('water' / 'float').
  function put(name, x, z, tx, tz, mode){
    var px = x, pz = z, py = null;
    if(mode === 'town'){ py = null; } // deliberate town-square placement (V2.4.0)
    else if(mode === 'water'){ py = 0; }
    else if(mode === 'float'){ py = .1; }
    else if(mode === 'crag'){ py = groundY(x, z); } // rim places where the horizon droop dips the shore: the landmark stands on its own rock crag at its exact named spot
    else { var d = findDry(x, z, tx, tz); px = d[0]; pz = d[1];
      // V2.4.0: landmarks never stand inside a town plan or another
      // solid — spiral outward to the first clear dry spot.
      if(inTownPlan(px,pz,0)||!solidClear(px,pz,3)){
        outer: for(var rr=4;rr<=44;rr+=4) for(var ai=0;ai<16;ai++){
          var aa=ai/16*Math.PI*2+rr*.31, nx=x+Math.cos(aa)*rr, nz=z+Math.sin(aa)*rr;
          if(!inTownPlan(nx,nz,0)&&solidClear(nx,nz,3)&&!isWet(nx,nz,1.5)){ px=nx; pz=nz; break outer; }
        }
      }
    }
    var g = new THREE.Group();
    g.position.set(px, py !== null ? py : groundY(px, pz), pz);
    archTag(g); /* V3: landmark architecture merges by material */
    scene.add(g);
    detailPlaces.push({name:name, x:px, z:pz, mode:mode || 'dry'});
    return g;
  }
  function collide(x, z, r){ colliders.push({x:x, z:z, r:r, kind:'landmark'}); addSolid(x,z,r,'landmark'); }
  function subPos(r, name){ for(var i = 0; i < r.subs.length; i++) if(r.subs[i][0] === name) return [r.x + r.subs[i][1], r.z + r.subs[i][2]]; return [r.x, r.z]; }

  /* Waterfalls moved to top level (Batch D) — see waterfall() below foamDisc. */

  /* ================================================================
     1) LANDMARKS — one distinct silhouette per named place
     ================================================================ */
  var GH = regionById('greenhollow'), DM = regionById('duskmire'), AZ = regionById('azure'),
      SF = regionById('stonefall'), SV = regionById('stormvale'), EC = regionById('embercrag'),
      SK = regionById('skyridge'), FM = regionById('frostmere');
  var P, g;

  // ---- GREENHOLLOW ----
  P = subPos(GH, 'Fernbridge'); g = put('Fernbridge', P[0], P[1], GH.x, GH.z); g.userData.woType='fernbridge'; (window.__woSpots=window.__woSpots||[]).push(g);
  (function(){ // an arched wooden bridge on stone piers, lanterns on its posts
    [-3.4, 3.4].forEach(function(px){ bx(g, stoneM, 1.6, 2.2, 3.4, px, .4, 0); });
    for(var s = -3; s <= 3; s++){ var seg = bx(g, woodM, 1.15, .22, 3.0, s*1.02, 1.9 - Math.abs(s)*.16, 0); seg.rotation.z = -s*.1; }
    [-1.42, 1.42].forEach(function(pz){ bx(g, woodDk, 7.4, .13, .13, 0, 2.95, pz); bx(g, woodDk, 7.4, .1, .1, 0, 2.45, pz); }); // Fernbridge handrails
    [-3.2, 0, 3.2].forEach(function(px){ cy(g, woodDk, .07, .09, 1.15, 6, px, 2.35, 1.42); cy(g, woodDk, .07, .09, 1.15, 6, px, 2.35, -1.42); });
    [-3.2, 3.2].forEach(function(px){ cy(g, woodDk, .09, .11, 2.6, 6, px, 2.6, 1.35); sph(g, lampM, .2, px, 4.05, 1.35); cy(g, woodDk, .09, .11, 2.6, 6, px, 2.6, -1.35); sph(g, lampM, .2, px, 4.05, -1.35); });
    collide(g.position.x, g.position.z, 2.2);
  })();
  P = subPos(GH, "The Ancients' Grove"); g = put("The Ancients' Grove", P[0], P[1], GH.x, GH.z);
  (function(){ // THE giant tree — a trunk you could build a house in, roots, a vast layered canopy
    var barkM = S(0x6e4f30, {rough:.97, map:ART.barkTex});
    cy(g, barkM, 2.5, 3.6, 13, 12, 0, 6.5, 0);
    for(var r = 0; r < 6; r++){ var ra = r/6*Math.PI*2, root = bx(g, barkM, 3.6, .9, 1.1, Math.cos(ra)*3.1, .3, Math.sin(ra)*3.1, -ra); root.rotation.z = Math.cos(ra)*.18; }
    [[0,15.5,0,5.6],[3.8,13.6,1.6,4.1],[-3.9,14.2,-1.2,4.3],[1.2,17.6,-2.8,4.0],[-2.2,17.2,2.6,3.8]].forEach(function(cn2){ var cm = sph(g, Math.random()<.5?leafM:leafLt, cn2[3], cn2[0], cn2[1], cn2[2]); cm.scale.y = .72; });
    // A lower canopy tier at head height from the path, so the crown
    // reads from ground level instead of starting out of frame.
    [[5.6,10.6,2.6,3.5],[-5.4,11.2,-2.2,3.7],[.4,12.4,5.2,3.9],[1.6,10.4,-4.8,3.3],[-3.4,9.8,4.4,3.1]].forEach(function(cn3){ var cm2 = sph(g, Math.random()<.5?leafM:leafLt, cn3[3], cn3[0], cn3[1], cn3[2]); cm2.scale.y = .7; });
    for(var lb2 = 0; lb2 < 3; lb2++){ var la2 = lb2*2.2+.9, br3 = cy(g, barkM, .13, .24, 5.2, 6, Math.cos(la2)*2.9, 9.6, Math.sin(la2)*2.9); br3.rotation.z = Math.cos(la2)*.95; br3.rotation.x = -Math.sin(la2)*.95; }
    for(var vn = 0; vn < 6; vn++){ var va = vn/6*Math.PI*2+ .4, vine = cn(g, leafM, .16, 2.4, 5, Math.cos(va)*5.4, 8.6, Math.sin(va)*5.4); vine.rotation.x = Math.PI; } // hanging vines
    for(var b = 0; b < 4; b++){ var ba = b*1.7+.4, br = cy(g, barkM, .16, .3, 4.6, 6, Math.cos(ba)*2.6, 12.4, Math.sin(ba)*2.6); br.rotation.z = Math.cos(ba)*.8; br.rotation.x = -Math.sin(ba)*.8; }
    var doorGlow = bx(g, lampM, .8, 1.3, .14, 0, 1.15, 3.32);
    for(var m = 0; m < 7; m++){ var ma = m/7*Math.PI*2, mg = new THREE.Group(); cy(mg, S(0xe8dcc2,{rough:.9}), .07, .1, .3, 6, 0, .15, 0); var cap = sph(mg, S(0x7fd8a8,{rough:.5, emissive:0x1c5c34, emissiveIntensity:.7}), .26, 0, .34, 0); cap.scale.y = .55; mg.position.set(Math.cos(ma)*4.6, 0, Math.sin(ma)*4.6); g.add(mg); }
    collide(g.position.x, g.position.z, 4.2);
  })();
  P = subPos(GH, 'Willowmere'); // the pond itself — willows ring its shore, a dock reaches in
  (function(){
    for(var i = 0; i < 6; i++){
      var a = i/6*Math.PI*2 + .5, wx = P[0] + Math.cos(a)*46, wz = P[1] + Math.sin(a)*46;
      var wg = put('Willowmere willow', wx, wz, GH.x, GH.z);
      cy(wg, S(0x5c4630,{rough:.95, map:ART.barkTex}), .3, .48, 3.4, 7, 0, 1.7, 0);
      var wc = sph(wg, leafLt, 2.5, 0, 4.6, 0); wc.scale.y = .62;
      for(var d = 0; d < 5; d++){ var da = d/5*Math.PI*2, drip = cn(wg, leafM, .34, 2.6, 6, Math.cos(da)*2.0, 3.1, Math.sin(da)*2.0); drip.rotation.x = Math.PI; }
    }
    var dg = new THREE.Group(); dg.position.set(P[0]+30, groundY(P[0]+30, P[1]+16), P[1]+16); dg.rotation.y = -.6; scene.add(dg);
    bx(dg, woodM, 9, .22, 2.2, 0, .3, 0);
    [-4, 0, 4].forEach(function(px){ cy(dg, woodDk, .12, .12, .8, 6, px, -.1, .8); cy(dg, woodDk, .12, .12, .8, 6, px, -.1, -.8); });
  })();
  // Mosslight Falls — a second, wider animated fall beside the original
  waterfall(-279, 13.5, 4.6, 7.6, Math.PI/2);
  P = subPos(GH, 'Meadow Trail'); g = put('Meadow Trail trailhead', P[0]+10, P[1]-12, GH.x, GH.z);
  (function(){ // trailhead arch where the journey begins
    [-2.2, 2.2].forEach(function(px){ cy(g, woodDk, .16, .2, 3.6, 7, px, 1.8, 0); });
    var beam = bx(g, woodM, 5.6, .4, .5, 0, 3.7, 0); sph(g, lampM, .24, 0, 3.25, .3);
    bx(g, woodDk, 1.1, .7, .7, 3.4, .35, .8); bx(g, woodM, .9, .55, .9, -3.6, .28, -.6);
  })();

  // ---- DUSKMIRE ----
  P = subPos(DM, 'Reedhollow'); g = put('Reedhollow', P[0], P[1], DM.x, DM.z);
  (function(){ // bog-stilt huts: platforms on poles, thatch cones, reed bundles
    [[0,0],[5.5,2.5],[-4.5,4.5]].forEach(function(hp, hi){
      var hg = new THREE.Group(); hg.position.set(hp[0], 0, hp[1]); hg.rotation.y = hi*1.3; g.add(hg);
      [[-1.3,-1.1],[1.3,-1.1],[-1.3,1.1],[1.3,1.1]].forEach(function(pp){ cy(hg, woodDk, .11, .13, 1.7, 6, pp[0], .85, pp[1]); });
      bx(hg, woodM, 3.6, .24, 3.2, 0, 1.75, 0);
      bx(hg, S(0x5c5244,{rough:.95, map:ART.plasterTex}), 3.1, 1.7, 2.7, 0, 2.7, 0);
      cn(hg, S(0xcbb27e,{rough:1, map:ART.thatchTex}), 2.6, 1.9, 8, 0, 4.5, 0);
      bx(hg, lampM, .5, .6, .08, .8, 2.7, 1.4);
    });
    for(var rd = 0; rd < 8; rd++){ var rdx = (Math.random()-.5)*16, rdz = (Math.random()-.5)*16; cn(g, leafM, .3, 2.6+Math.random(), 5, rdx, 1.2, rdz); }
    collide(g.position.x, g.position.z, 4.5);
  })();
  P = subPos(DM, 'The Mirewoods'); g = put('The Mirewoods', P[0], P[1], DM.x, DM.z);
  (function(){ // a stand of huge twisted swamp trees with hanging moss and glow fungi
    [[0,0],[7,-4],[-6,-6],[3,7],[-8,4]].forEach(function(tp, ti){
      var tg = new THREE.Group(); tg.position.set(tp[0], 0, tp[1]); tg.rotation.y = ti*1.1; g.add(tg);
      var tr = cy(tg, S(0x4a423a,{rough:.97, map:ART.barkTex}), .5, .85, 5.6, 7, 0, 2.8, 0); tr.rotation.z = .07*ti;
      for(var b = 0; b < 3; b++){ var ba = b*2.1+ti, br2 = cy(tg, tr.material, .08, .16, 3.0, 5, Math.cos(ba)*1.1, 6.1, Math.sin(ba)*1.1); br2.rotation.z = Math.cos(ba)*.85; br2.rotation.x = -Math.sin(ba)*.85; var moss = cn(tg, S(0x5c6e4a,{rough:1}), .3, 1.9, 5, Math.cos(ba)*2.1, 5.2, Math.sin(ba)*2.1); moss.rotation.x = Math.PI; }
      var mush = sph(tg, S(0xa68ae0,{rough:.5, emissive:0x3c2472, emissiveIntensity:.9}), .3, .8, .5, .5); mush.scale.y = .5;
    });
    collide(g.position.x, g.position.z, 3.5);
  })();
  P = subPos(DM, 'The Sunken Temple'); g = put('The Sunken Temple', P[0], P[1], DM.x, DM.z);
  (function(){ // drowned temple: tilted columns, a fallen lintel, a glowing umbral crystal
    [[-3.6,-2.6],[3.6,-2.6],[-3.6,2.6],[3.6,2.6],[0,-3.4]].forEach(function(cp, ci){
      var col = cy(g, stoneDk, .55, .68, ci%2 ? 2.2 : 3.6, 10, cp[0], (ci%2 ? 1.1 : 1.8)-.5, cp[1]); col.rotation.z = (ci%2 ? .13 : .04);
      bx(g, stoneM, 1.5, .4, 1.5, cp[0], .05, cp[1]);
    });
    var lin = bx(g, stoneM, 8.6, .8, 1.4, .6, .5, 3.9); lin.rotation.z = .1;
    bx(g, stoneDk, 6.4, .5, 5.6, 0, .1, 0);
    var cry = oct(g, S(0x8a6fc9,{rough:.2, emissive:0x4a2c8a, emissiveIntensity:1}), .7, 0, 1.7, 0); cry.userData.baseY = 1.7; sanctuaryCrystals.push(cry);
    collide(g.position.x, g.position.z, 4.6);
  })();
  P = subPos(DM, 'Mirelight Bog'); g = put('Mirelight Bog lamps', P[0]+14, P[1]+10, DM.x, DM.z);
  (function(){ // lantern posts ringing the bog so the dry path reads at dusk
    for(var i = 0; i < 5; i++){ var a = i/5*Math.PI*2; cy(g, woodDk, .09, .12, 2.8, 6, Math.cos(a)*7, 1.4, Math.sin(a)*7); sph(g, S(0xc9a0ff,{rough:.4, emissive:0x5c3a9e, emissiveIntensity:1}), .24, Math.cos(a)*7, 3.0, Math.sin(a)*7); }
  })();

  // ---- AZURE REACH ----
  P = subPos(AZ, 'Tidewatch'); g = put('Tidewatch', P[0], P[1], AZ.x, AZ.z);
  (function(){ // lighthouse isle: sand rim, striped tower, lamp room, keeper's hut
    var rim = cy(g, sandM, 13, 14.5, 1.0, 20, 0, -.35, 0); rim.name = 'ground';
    cy(g, S(0xf2ead6,{rough:.85, map:ART.plasterTex}), 1.5, 1.9, 6.4, 12, 0, 3.2, 0);
    cy(g, coralDk, 1.62, 1.98, 1.5, 12, 0, 2.2, 0); cy(g, coralDk, 1.56, 1.9, 1.5, 12, 0, 4.6, 0);
    cy(g, slateM, 1.15, 1.15, .5, 12, 0, 6.65, 0);
    sph(g, lampM, .62, 0, 7.5, 0);
    cn(g, slateM, 1.2, 1.3, 10, 0, 8.6, 0);
    bx(g, S(0xf2ead6,{rough:.9, map:ART.plasterTex}), 3.2, 2.0, 2.6, 4.6, 1.0, 2.2, .4);
    cn(g, coralM, 2.4, 1.4, 4, 4.6, 2.7, 2.2, .4+Math.PI/4);
    collide(g.position.x, g.position.z, 3.2);
  })();
  P = subPos(AZ, 'Sapphire Bay'); g = put('Sapphire Bay', P[0], P[1], AZ.x, AZ.z, 'water');
  (function(){ // harbour town on a timber platform over the bay: piers, boats, lighthouse, coral roofs
    var plat = cy(g, woodM, 15, 16, .8, 18, 0, .1, 0); plat.name = 'ground';
    // Timber piles under the platform, down into the bay, with cross-bracing — the harbour stands ON something
    for(var pa = 0; pa < 10; pa++){ var pax = Math.cos(pa/10*Math.PI*2)*12.6, paz = Math.sin(pa/10*Math.PI*2)*12.6; cy(g, woodDk, .34, .44, 2.8, 7, pax, -1.15, paz); }
    [[0,0],[7,7],[-7,-7],[7,-7],[-7,7]].forEach(function(pp){ cy(g, woodDk, .34, .44, 2.8, 7, pp[0], -1.15, pp[1]); });
    for(var pb = 0; pb < 6; pb++){ var pba = pb/6*Math.PI*2, brc = bx(g, woodDk, 8.4, .22, .22, Math.cos(pba)*8.9, -.75, Math.sin(pba)*8.9, -pba); }
    var rim2 = cy(g, sandM, 16.5, 17.5, .5, 18, 0, -.25, 0); rim2.name = 'ground';
    [[-6,-4,.3],[5,-6,-.4],[-1,6,.9],[8,3,2.2]].forEach(function(hp){
      var hg = new THREE.Group(); hg.position.set(hp[0], .5, hp[1]); hg.rotation.y = hp[2]; g.add(hg);
      bx(hg, S(0xf2ead6,{rough:.9, map:ART.plasterTex}), 3.6, 2.2, 3.0, 0, 1.1, 0);
      [[-1.72,-1.42],[1.72,-1.42],[-1.72,1.42],[1.72,1.42]].forEach(function(cp){ bx(hg, woodDk, .2, 2.2, .2, cp[0], 1.1, cp[1]); }); // timber corner posts
      var sr1 = bx(hg, S(0xbf7f8f,{rough:.82, map:ART.roofTex}), 2.7, .15, 3.7, -1.08, 3.0, 0); sr1.rotation.z = .6;
      var sr2 = bx(hg, S(0xbf7f8f,{rough:.82, map:ART.roofTex}), 2.7, .15, 3.7, 1.08, 3.0, 0); sr2.rotation.z = -.6; // a gabled coral-tile roof, not a pink cone
      bx(hg, woodDk, .32, .2, 3.8, 0, 3.82, 0);
      bx(hg, woodDk, .95, 1.7, .1, -.8, .85, 1.53); // door
      bx(hg, lampM, .55, .65, .08, .9, 1.25, 1.54);
    });
    // lighthouse on its own rock at the harbour mouth
    var lg2 = new THREE.Group(); lg2.position.set(-11, 0, 9); g.add(lg2);
    cy(lg2, stoneDk, 2.2, 2.9, 1.2, 9, 0, .2, 0);
    cy(lg2, S(0xf2ead6,{rough:.85, map:ART.plasterTex}), 1.0, 1.3, 4.6, 10, 0, 3.0, 0);
    cy(lg2, coralDk, 1.1, 1.36, 1.1, 10, 0, 2.4, 0);
    sph(lg2, lampM, .5, 0, 5.7, 0); cn(lg2, slateM, .95, 1.0, 8, 0, 6.6, 0);
    // piers + boats
    [[13, 4, 0],[-13, -6, .7],[4, -14, 1.57]].forEach(function(pp){
      var pier = bx(g, woodM, 7, .3, 2.2, pp[0], .45, pp[1]); pier.rotation.y = pp[2];
    });
    [[16, 7],[-16, -3],[7, -17]].forEach(function(bp, bi){
      var boat = new THREE.Group(); boat.position.set(bp[0], .3, bp[1]); boat.rotation.y = bi*1.2; g.add(boat);
      bx(boat, woodDk, 1.7, .62, 3.9, 0, .25, -.25); // hull
      var bow = cn(boat, woodDk, .84, 1.6, 4, 0, .25, 2.15); bow.rotation.x = Math.PI/2; bow.rotation.y = Math.PI/4; // a tapered bow
      bx(boat, woodM, 1.9, .14, .3, 0, .6, -2.05); // stern board
      [-.88, .88].forEach(function(gx){ bx(boat, woodM, .12, .12, 4.4, gx, .58, 0); }); // gunwale rails
      cy(boat, woodDk, .05, .05, 3.4, 5, 0, 2.0, -.2);
      var sailShape = new THREE.Shape(); sailShape.moveTo(0, 0); sailShape.lineTo(0, 2.5); sailShape.lineTo(1.75, .3); sailShape.lineTo(0, 0);
      var sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), S(0xf2ead6,{rough:.9, side:THREE.DoubleSide})); sail.position.set(.07, .8, -.2); sail.rotation.y = Math.PI/2; boat.add(sail); // a real triangular sail
      var boom = cy(boat, woodDk, .035, .035, 1.9, 5, .07, .82, .55); boom.rotation.x = Math.PI/2;
    });
    collide(g.position.x, g.position.z, 6);
  })();
  P = subPos(AZ, 'Coral Spire'); g = put('Coral Spire', P[0], P[1], AZ.x, AZ.z);
  (function(){ // a tower of living coral rising off its isle
    var rim3 = cy(g, sandM, 12, 13.5, .9, 18, 0, -.3, 0); rim3.name = 'ground';
    cn(g, coralM, 2.6, 11, 9, 0, 5.5, 0);
    cn(g, coralDk, 1.7, 7.5, 8, 2.6, 3.7, 1.4); cn(g, coralM, 1.3, 5.6, 7, -2.4, 2.8, -1.2);
    for(var i = 0; i < 6; i++){ var a = i/6*Math.PI*2; cn(g, i%2?coralM:coralDk, .5, 1.6+Math.random(), 6, Math.cos(a)*4.6, .8, Math.sin(a)*4.6); }
    var tip = oct(g, S(0x9fd8e8,{rough:.2, emissive:0x2c6a8a, emissiveIntensity:.7}), .55, 0, 11.6, 0); tip.userData.baseY = 11.6; sanctuaryCrystals.push(tip);
    collide(g.position.x, g.position.z, 3.6);
  })();
  P = subPos(AZ, 'The Blue Grotto'); g = put('The Blue Grotto', P[0], P[1], AZ.x, AZ.z);
  (function(){ // a rock arch over a glowing turquoise pool
    [-3.6, 3.6].forEach(function(px){ var rk = sph(g, stoneDk, 2.2, px, .6, 0); rk.scale.y = 1.25; });
    var arch = bx(g, stoneDk, 9.4, 1.8, 3.0, 0, 3.6, 0); arch.rotation.z = .03;
    var pool = cy(g, S(0x2fd8d0,{rough:.1, emissive:0x0e7a78, emissiveIntensity:.85, transparent:true, opacity:.92}), 3.1, 3.3, .16, 18, 0, .12, 0); pool.name = 'ground';
    for(var i = 0; i < 4; i++){ var a = i*1.9; cn(g, coralM, .4, 1.2, 6, Math.cos(a)*4.4, .6, Math.sin(a)*4.4); }
    collide(g.position.x, g.position.z, 3.4);
  })();

  // ---- STONEFALL ----
  P = subPos(SF, 'The Great Quarry'); g = put('The Great Quarry', P[0], P[1], SF.x, SF.z);
  (function(){ // terraced quarry pit: stepped stone rings descending, a crane, cut blocks
    [11, 8.6, 6.2, 3.8].forEach(function(rr, ri){ var ring = cy(g, ri%2?stoneM:stoneDk, rr, rr+.7, 1.15, 18, 0, -.4-ri*1.05, 0); ring.name = 'ground'; });
    bx(g, S(0x6e5a34,{rough:.9}), .5, 9, .5, -6.5, 4.5, -4); var jib = bx(g, woodDk, 7.5, .4, .4, -3.4, 8.6, -4); jib.rotation.z = .12;
    cy(g, woodDk, .04, .04, 3.4, 4, -.2, 6.8, -4); bx(g, stoneM, 1.3, 1.3, 1.3, -.2, 4.9, -4);
    [[4,3],[5.6,1.4],[-3,5.5]].forEach(function(bp){ bx(g, stoneM, 1.4, 1.1, 1.4, bp[0], .55, bp[1], bp[0]); });
    collide(g.position.x, g.position.z, 5);
  })();
  P = subPos(SF, 'Stonebridge'); g = put('Stonebridge', P[0], P[1], SF.x, SF.z); g.userData.woType='stonebridge'; (window.__woSpots=window.__woSpots||[]).push(g);
  (function(){ // a proper stone bridge: two towers, arched deck, parapets
    [-5.2, 5.2].forEach(function(px){ bx(g, stoneM, 2.0, 5.4, 2.6, px, 2.2, 0); cn(g, slateM, 1.9, 1.7, 4, px, 5.8, 0, Math.PI/4); });
    for(var s = -4; s <= 4; s++){ var seg = bx(g, stoneM, 1.35, .5, 3.4, s*1.28, 3.4-Math.abs(s)*.22, 0); seg.rotation.z = -s*.075; }
    [-1.55, 1.55].forEach(function(pz){ bx(g, stoneDk, 11.5, .55, .35, 0, 4.15, pz); });
    collide(g.position.x, g.position.z, 3);
  })();
  P = subPos(SF, 'Ruined Bastion'); g = put('Ruined Bastion', P[0], P[1], SF.x, SF.z);
  (function(){ // broken fortress walls and a toppled tower
    bx(g, stoneDk, 9, 3.4, 1.2, 0, 1.7, -3.6); bx(g, stoneDk, 1.2, 2.4, 8, -4.4, 1.2, 0);
    bx(g, stoneM, 6, 1.6, 1.1, 1.6, .8, 3.8, .2);
    var tw = cy(g, stoneDk, 1.5, 1.7, 4.6, 9, 5.6, 1.4, 3.4); tw.rotation.z = 1.25;
    cy(g, stoneM, 1.6, 1.9, 3.2, 9, -5.8, 1.6, 3.2);
    [[2,1],[-2,-1],[4,-3]].forEach(function(rp){ bx(g, stoneM, 1.2, .9, 1.0, rp[0], .45, rp[1], rp[0]*2); });
    collide(g.position.x, g.position.z, 4.5);
  })();
  P = subPos(SF, 'Terrace Fields'); g = put('Terrace Fields terraces', P[0]+16, P[1]+14, SF.x, SF.z);
  (function(){ // stepped crop terraces with hay bales
    [0, 1, 2].forEach(function(ti){
      bx(g, stoneDk, 12-ti*2.4, .7, 3.4, 0, .35+ti*.72, -ti*3.1);
      bx(g, S(0x69b455,{rough:1}), 11.4-ti*2.4, .22, 2.9, 0, .8+ti*.72, -ti*3.1);
    });
    [[-3.4,2.8],[2.8,3.4]].forEach(function(bp){ var bale = cy(g, S(0xc9a86a,{rough:1}), .75, .75, 1.1, 10, bp[0], .75, bp[1]); bale.rotation.z = Math.PI/2; });
  })();
  // Stonefall cliff waterfall — animated, beside the static fall, with strata bands on the cliff face
  waterfall(SF.x+126, SF.z+24, 4.2, 12, -Math.PI/2);
  (function(){
    var sg = new THREE.Group(); sg.position.set(SF.x+96, groundY(SF.x+96, SF.z+118), SF.z+118); scene.add(sg);
    [0xe0d6c2, 0xb09a72, 0x8a7a5e, 0xcbb489, 0x77694f].forEach(function(cc, ci){
      cy(sg, S(cc, {rough:.97, map:ART.stoneTex || ART.leatherTex}), 7-ci*.7, 7.6-ci*.7, 2.6, 9, 0, 1.3+ci*2.6, 0);
    });
    collide(sg.position.x, sg.position.z, 6.5);
    detailPlaces.push({name:'Stonefall strata cliff', x:sg.position.x, z:sg.position.z, mode:'dry'});
  })();

  // ---- STORMVALE ----
  P = subPos(SV, 'Stormwatch Tower'); g = put('Stormwatch Tower', P[0], P[1], SV.x, SV.z);
  (function(){ // tall storm-dark watch tower with battlements and a storm lantern
    cy(g, S(0x4c5468,{rough:.92, map:ART.stoneTex || ART.leatherTex}), 2.0, 2.6, 10.5, 10, 0, 5.25, 0);
    cy(g, slateM, 2.7, 2.7, .8, 10, 0, 10.9, 0);
    for(var b = 0; b < 6; b++){ var ba = b/6*Math.PI*2; bx(g, stoneDk, .7, 1.1, .7, Math.cos(ba)*2.45, 11.8, Math.sin(ba)*2.45); }
    sph(g, stormM, .5, 0, 12.9, 0);
    cy(g, goldM, .06, .06, 2.2, 5, 0, 14.2, 0);
    bx(g, lampM, .6, .8, .1, 0, 6.4, 2.35);
    collide(g.position.x, g.position.z, 3.1);
  })();
  P = subPos(SV, 'The Conductor Spire'); g = put('The Conductor Spire', P[0], P[1], SV.x, SV.z, 'crag');
  (function(){ // a black spire drinking the lightning, on a storm crag at the continent's edge: gold rings, crackling orb
    cy(g, darkRock, 4.6, 6.8, 3.4, 9, 0, 1.2, 0);
    cy(g, stoneDk, 4.7, 5.0, .55, 10, 0, 3.15, 0);
    var top = new THREE.Group(); top.position.y = 3.4; g.add(top);
    cn(top, darkRock, 3.4, 15, 9, 0, 7.5, 0);
    [4.5, 8.5, 12].forEach(function(hy, hi){ var ring = new THREE.Mesh(new THREE.TorusGeometry(3.3-hi*.75, .16, 8, 22), goldM); ring.rotation.x = Math.PI/2; ring.position.y = hy; top.add(ring); });
    var orb = sph(top, stormM, .95, 0, 16.4, 0);
    cy(top, goldM, .07, .07, 3.4, 5, 0, 18.6, 0);
    [[-4.4,2],[4.2,-2.6],[0,5]].forEach(function(rp){ cn(top, darkRock, .8, 3.4, 6, rp[0], 1.7, rp[1]); });
    collide(g.position.x, g.position.z, 4.5);
  })();
  P = subPos(SV, 'Thunder Moor'); g = put('Thunder Moor stones', P[0], P[1], SV.x, SV.z);
  (function(){ // a ring of storm-struck standing stones
    for(var i = 0; i < 7; i++){ var a = i/7*Math.PI*2, st = bx(g, stoneDk, .9, 2.6+Math.random()*1.4, .6, Math.cos(a)*5.2, 1.4, Math.sin(a)*5.2, -a); st.rotation.z = (Math.random()-.5)*.14; }
    sph(g, stormM, .4, 0, .5, 0);
  })();
  P = subPos(SV, 'Voltstead'); g = put('Voltstead conductor', P[0]+13, P[1]-11, SV.x, SV.z);
  (function(){ // Voltstead's town conductor mast with copper dome houses at its feet
    cy(g, darkRock, .3, .5, 8.6, 8, 0, 4.3, 0);
    [2.6, 5.2].forEach(function(hy){ var ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, .12, 8, 18), S(0xc47f42,{rough:.4, metal:.8})); ring.rotation.x = Math.PI/2; ring.position.y = hy; g.add(ring); });
    sph(g, stormM, .55, 0, 9.2, 0);
    [[-4.6,2.6],[4.4,3.4]].forEach(function(hp){ bx(g, stoneDk, 3.0, 2.0, 2.6, hp[0], 1.0, hp[1]); var dome = sph(g, S(0xc47f42,{rough:.35, metal:.8}), 1.6, hp[0], 2.1, hp[1]); dome.scale.y = .6; });
    collide(g.position.x, g.position.z, 2.4);
  })();

  // ---- EMBERCRAG ----
  P = subPos(EC, 'Cinderhold'); g = put('Cinderhold forge', P[0]+14, P[1]-12, EC.x, EC.z);
  (function(){ // black-rock forge hall: lava-trimmed door, tall chimney, ember windows
    bx(g, darkRock, 6.4, 3.6, 5.0, 0, 1.8, 0);
    bx(g, S(0x2a2320,{rough:.95}), 7.0, .5, 5.6, 0, 3.85, 0);
    bx(g, darkRock, 1.1, 4.6, 1.1, 2.2, 5.6, -1.4);
    sph(g, S(0x9a958c,{rough:1, transparent:true, opacity:.45}), 1.1, 2.2, 8.6, -1.4);
    bx(g, lavaM, 1.3, 2.2, .14, 0, 1.1, 2.56);
    [-1.9, 1.9].forEach(function(wx){ bx(g, emberM, .8, .8, .12, wx, 2.3, 2.54); });
    var chan = bx(g, lavaM, .8, .12, 6.5, -3.9, .1, 2.5); chan.rotation.y = .5;
    collide(g.position.x, g.position.z, 4.2);
  })();
  P = subPos(EC, 'Emberwatch'); g = put('Emberwatch', P[0], P[1], EC.x, EC.z, 'crag');
  (function(){ // watch tower on a black crag over the volcanic shore, ember beacon lit
    cy(g, darkRock, 3.6, 5.2, 3.2, 9, 0, 1.1, 0);
    cy(g, stoneDk, 3.7, 4.1, .5, 10, 0, 2.95, 0);
    var top = new THREE.Group(); top.position.y = 3.2; g.add(top);
    cy(top, darkRock, 1.7, 2.3, 8.6, 9, 0, 4.3, 0);
    cy(top, stoneDk, 2.3, 2.3, .7, 9, 0, 8.9, 0);
    sph(top, emberM, .55, 0, 10.1, 0);
    bx(top, lavaM, .5, 3.4, .14, 0, 2.6, 2.02);
    collide(g.position.x, g.position.z, 3.2);
  })();
  P = subPos(EC, 'Cinder Fields'); g = put('Cinder Fields vents', P[0], P[1], EC.x, EC.z);
  (function(){ // basalt columns and smoking ember vents
    [[0,0,4.6],[3.4,1.8,3.4],[-3.2,2.4,3.9],[1.8,-3.4,2.8],[-2.6,-2.8,3.1]].forEach(function(bc){
      cy(g, darkRock, .85, 1.0, bc[2], 6, bc[0], bc[2]/2, bc[1]);
    });
    sph(g, emberM, .5, .6, .4, -1.2);
    collide(g.position.x, g.position.z, 3);
  })();
  P = subPos(EC, 'Ashen Crown'); g = put('Ashen Crown rim', P[0]-24, P[1]+20, EC.x, EC.z);
  (function(){ // jagged lava-rock spires on the volcano's shoulder (the cone itself already stands at the Crown)
    [[0,0],[5,3],[-4.6,4.4],[3,-5]].forEach(function(rp, ri){ cn(g, darkRock, 1.1, 4.4-ri*.7, 6, rp[0], 2, rp[1]); });
    sph(g, emberM, .45, 1.4, .35, 1.8);
  })();

  // ---- SKYRIDGE ----
  P = subPos(SK, 'Aerlith'); g = put('Aerlith castle', P[0], P[1], SK.x, SK.z);
  (function(){ // Aerlith castle: pale walls, blue spires, gold finials, banners
    var wall = S(0xe9e2d2, {rough:.88, map:ART.plasterTex});
    bx(g, wall, 8.6, 4.2, 6.4, 0, 2.1, 0);
    bx(g, wall, 4.6, 6.4, 4.6, 0, 3.2, 0);
    cn(g, blueRoof, 3.6, 3.4, 4, 0, 8.1, 0, Math.PI/4);
    [[-4,-2.8],[4,-2.8],[-4,2.8],[4,2.8]].forEach(function(cp){
      cy(g, wall, .95, 1.15, 6.8, 9, cp[0], 3.4, cp[1]);
      cn(g, blueRoof, 1.5, 2.6, 9, cp[0], 8.1, cp[1]);
      sph(g, goldM, .22, cp[0], 9.7, cp[1]);
    });
    sph(g, goldM, .3, 0, 10.4, 0);
    [-2.6, 2.6].forEach(function(bx2){ var ban = bx(g, S(0x2e5f9e,{rough:.85}), .8, 1.7, .06, bx2, 2.6, 3.24); });
    bx(g, lampM, .7, .9, .1, 0, 2.2, 3.24);
    collide(g.position.x, g.position.z, 5.6);
  })();
  P = subPos(SK, 'Windrest'); g = put('Windrest', P[0], P[1], SK.x, SK.z);
  (function(){ // a windmill village green: turning-style sails, sky cottages
    cy(g, S(0xe9e2d2,{rough:.9, map:ART.plasterTex}), 1.3, 1.8, 6.2, 10, 0, 3.1, 0);
    cn(g, blueRoof, 1.9, 1.8, 10, 0, 7.1, 0);
    var hub2 = new THREE.Group(); hub2.position.set(0, 6.2, 1.55); g.add(hub2);
    for(var s = 0; s < 4; s++){ var sail = bx(hub2, S(0xf2ead6,{rough:.9}), .55, 3.1, .06, 0, 0, 0); sail.geometry.translate(0, 1.55, 0); var piv = new THREE.Group(); piv.rotation.z = s*Math.PI/2 + .4; piv.add(sail); hub2.add(piv); }
    [[6.5,3],[-6,4.5]].forEach(function(hp){ bx(g, S(0xe9e2d2,{rough:.9, map:ART.plasterTex}), 3.2, 2.1, 2.7, hp[0], 1.05, hp[1]); cn(g, blueRoof, 2.6, 1.6, 4, hp[0], 2.9, hp[1], Math.PI/4); });
    collide(g.position.x, g.position.z, 3);
  })();
  P = subPos(SK, 'Cloudspire Peak'); g = put('Cloudspire Peak', P[0], P[1], SK.x, SK.z);
  (function(){ // a needle of rock crowned with a sky crystal
    cn(g, stoneDk, 3.2, 13, 8, 0, 6.5, 0);
    cn(g, stoneM, 1.8, 8, 7, 1.8, 4, 1.2);
    var cry = oct(g, iceGlow, .9, 0, 14.2, 0); cry.userData.baseY = 14.2; sanctuaryCrystals.push(cry);
    collide(g.position.x, g.position.z, 3.4);
  })();
  P = subPos(SK, 'Skybridge Flats'); g = put('Skybridge Flats', P[0], P[1], SK.x, SK.z); g.userData.woType='rope-bridge'; (window.__woSpots=window.__woSpots||[]).push(g);
  (function(){ // rope bridge strung between two floating islets above the flats
    [-9, 9].forEach(function(ix){
      var isle = new THREE.Group(); isle.position.set(ix, 6.5, 0); isle.userData.woKeep=true; g.add(isle);
      cy(isle, leafLt, 4.4, 3.6, .7, 9, 0, 0, 0);
      var under = cn(isle, stoneDk, 3.6, 4.6, 9, 0, -2.6, 0); under.rotation.x = Math.PI;
    });
    for(var s = -4; s <= 4; s++){ bx(g, woodM, 1.9, .16, 1.6, s*1.95, 6.9-Math.abs(s)*.14, 0); }
    [-.75, .75].forEach(function(pz){ cy(g, woodDk, .05, .05, 1, 4, 0, 7.6, pz).rotation.z = Math.PI/2; });
    var skyLamp=sph(g, lampM, .22, 0, 7.6, 0); skyLamp.userData.woKeep=true;
  })();

  // ---- FROSTMERE ----
  P = subPos(FM, 'Frosthollow'); g = put('Frosthollow', P[0], P[1], FM.x, FM.z);
  (function(){ // ice-blue crystal halls: translucent walls, crystal spire roofs, snow caps
    [[0,0,1],[6,3,.7],[-5.4,4.2,.8]].forEach(function(hp, hi){
      var hg = new THREE.Group(); hg.position.set(hp[0], 0, hp[1]); hg.scale.setScalar(hp[2]); hg.rotation.y = hi*1.2; g.add(hg);
      cy(hg, S(0xd8edf7,{rough:.22, metal:.05, transparent:true, opacity:.93}), 1.95, 2.2, 2.7, 6, 0, 1.35, 0); // a faceted ice drum for walls — no box
      [[0,4.7,1.05],[-1.35,3.8,.72],[1.3,4.0,.82],[.25,3.4,.55],[-.5,3.55,.5]].forEach(function(sp){ var oc = oct(hg, iceGlow, sp[2], sp[0], sp[1], 0); oc.scale.y = 1.9; }); // crystal spires grown from the roof
      bx(hg, S(0xffffff,{rough:.6}), 4.4, .3, 4.0, 0, .16, 0); // snow skirt banked at the base
      bx(hg, lampM, .6, .8, .1, 0, 1.4, 2.06);
    });
    collide(g.position.x, g.position.z, 4.6);
  })();
  P = subPos(FM, 'Glacierpoint'); g = put('Glacierpoint', P[0], P[1], FM.x, FM.z, 'float');
  (function(){ // an ice floe of towering glacier spires at the continent's edge
    var floe = cy(g, iceM, 13, 15, .8, 16, 0, -.3, 0); floe.name = 'ground';
    [[0,0,11],[4.6,2.4,7.6],[-4.2,3.4,8.4],[2,-4.8,6.2],[-3.8,-3.6,5.4]].forEach(function(sp2){
      cn(g, iceGlow, 1.7, sp2[2], 6, sp2[0], sp2[2]/2+.2, sp2[1]);
    });
    collide(g.position.x, g.position.z, 5);
  })();
  P = subPos(FM, 'Icetide Ruins'); g = put('Icetide Ruins', P[0], P[1], FM.x, FM.z);
  (function(){ // frozen ruins: ice-locked broken columns and a cracked arch
    [[-3.4,-2.4],[3.4,-2.4],[-3.4,2.4],[3.4,2.4]].forEach(function(cp, ci){
      cy(g, iceM, .55, .7, ci%2 ? 2.0 : 3.4, 8, cp[0], (ci%2 ? 1.0 : 1.7), cp[1]);
      bx(g, stoneM, 1.4, .35, 1.4, cp[0], .15, cp[1]);
    });
    var lin = bx(g, iceM, 8.2, .7, 1.2, 0, 3.6, -2.4); lin.rotation.z = .05;
    var fallen = cy(g, iceM, .55, .65, 3.2, 8, 1.8, .6, 3.6); fallen.rotation.z = Math.PI/2.2;
    collide(g.position.x, g.position.z, 4.2);
  })();
  P = subPos(FM, 'Aurora Lake'); // aurora ribbons over the frozen lake + crystal shore
  (function(){
    var ag = new THREE.Group(); ag.position.set(P[0], groundY(P[0], P[1]) + 15, P[1]); scene.add(ag);
    [[0x5fe8b0, 0, 0], [0x7fb2ff, 4, -3], [0xc99ae0, -4, 3]].forEach(function(rb, ri){
      var rib = new THREE.Mesh(new THREE.PlaneGeometry(46-ri*7, 5.5, 24, 1), new THREE.MeshBasicMaterial({color:rb[0], transparent:true, opacity:.17, side:THREE.DoubleSide, depthWrite:false}));
      var posA = rib.geometry.attributes.position;
      for(var vi = 0; vi < posA.count; vi++){ posA.setZ(vi, Math.sin(posA.getX(vi)*.22 + ri*2)*1.6); }
      rib.geometry.computeVertexNormals();
      rib.position.set(rb[1], ri*2.2, rb[2]); rib.rotation.y = .5; ag.add(rib);
    });
    detailPlaces.push({name:'Aurora Lake aurora', x:P[0], z:P[1], mode:'sky'});
    for(var i = 0; i < 5; i++){
      var a = i/5*Math.PI*2 + .7, cx2 = P[0] + Math.cos(a)*88, cz2 = P[1] + Math.sin(a)*88;
      var cg2 = put('Aurora shore crystal', cx2, cz2, FM.x, FM.z);
      cn(cg2, iceGlow, .7, 2.8+Math.random()*1.6, 6, 0, 1.4, 0);
    }
  })();
  P = subPos(FM, 'Pinewhite'); g = put('Pinewhite snowpines', P[0]+15, P[1]+13, FM.x, FM.z);
  (function(){ // a stand of snow-laden pines around the town
    [[0,0],[5,2],[-4.4,3.4],[2.6,-4.6],[-3.4,-3.8],[7,-2.4]].forEach(function(tp){
      cy(g, S(0x5c4630,{rough:.95, map:ART.barkTex}), .22, .34, 2.2, 6, tp[0], 1.1, tp[1]);
      cn(g, S(0x2e5c46,{rough:.95, map:ART.leafTex}), 1.7, 3.2, 8, tp[0], 3.6, tp[1]);
      var cap = cn(g, S(0xffffff,{rough:.7}), 1.15, 1.9, 8, tp[0], 4.6, tp[1]);
    });
  })();

  // ---- CROSSHAVEN extras: compass-star monument + more market life ----
  g = put('Compass-Star Monument', -14, 52, 0, 0); g.userData.woType='compass-monument'; (window.__woSpots=window.__woSpots||[]).push(g);
  (function(){
    cy(g, stoneM, 2.6, 3.1, .7, 8, 0, .35, 0);
    cy(g, goldM, .3, .42, 3.4, 8, 0, 2.4, 0);
    var star = oct(g, goldM, .85, 0, 4.9, 0); star.scale.set(1, 1.5, .35); star.userData.baseY = 4.9; star.userData.woKeep=true; sanctuaryCrystals.push(star);
    [0, Math.PI/2].forEach(function(ra){ var arm = bx(g, goldM, 3.4, .16, .16, 0, 4.35, 0); arm.rotation.y = ra; });
    collide(g.position.x, g.position.z, 3.1);
  })();
  [[0, 11.5, .9],[0, -11.5, -.5]].forEach(function(sp2){
    var spt = townPoint(townPlan('crosshaven'), sp2[0], sp2[1]);
    var st = put('Market stall', spt[0], spt[1], 0, 0, 'town');
    st.rotation.y = Math.atan2(townPlan('crosshaven').cx-spt[0], townPlan('crosshaven').cz-spt[1]);
    sp2 = [spt[0], spt[1], sp2[2]];
    bx(st, woodM, 3.4, 1, 1.6, 0, .5, 0);
    var awn = bx(st, S(sp2[2] > 0 ? 0x2e6b4f : 0xb8432c, {rough:.9}), 3.8, .14, 2.2, 0, 2.15, 0); awn.rotation.z = .06;
    [-1.6, 1.6].forEach(function(px){ cy(st, woodDk, .06, .06, 2.2, 5, px, 1.1, .8); });
    bx(st, woodDk, .9, .6, .9, 2.4, .3, .6);
    collide(sp2[0], sp2[1], 2.2);
  });
  [[-30, 210], [33, 208]].forEach(function(bp){ // two more harbour boats riding the moat
    var boat = new THREE.Group(); boat.position.set(bp[0], .05, bp[1]); boat.rotation.y = bp[0]*.02; boat.userData.woType='sailboat'; (window.__woSpots=window.__woSpots||[]).push(boat); scene.add(boat);
    bx(boat, woodDk, 1.7, .7, 4.4, 0, .15, 0);
    cy(boat, woodDk, .06, .06, 3.4, 5, 0, 2, 0);
    var sail = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.2), S(0xf2ead6,{rough:.9, side:THREE.DoubleSide})); sail.position.set(.45, 2.1, 0); boat.add(sail);
    detailPlaces.push({name:'Harbour boat', x:bp[0], z:bp[1], mode:'water'});
  });

  /* ================================================================
     2) PER-REGION ARCHITECTURE — two region-styled buildings per
        region near its town, so no two regions build alike.
     ================================================================ */
  function regionHouse(r, dx, dz, slot){
    // V2.4.0: region-styled houses join the town's cottage rows
    // (plan slots) instead of landing at random near the square.
    var hx = slot ? slot.x : r.x+dx, hz = slot ? slot.z : r.z+dz;
    var g = new THREE.Group(); g.position.set(hx, groundY(hx, hz)-.1, hz);
    g.rotation.y = slot ? slot.ry : Math.random()*Math.PI*2;
    scene.add(g);
    (window.__housePts = window.__housePts || []).push([hx, hz]);
    /* V2.5.0: Blender cottage with regional palette (house-v4.js) */
    (window.__houseSpots = window.__houseSpots || []).push(
      {group:g, region:r.id, mi:1, scale:0.84, kind:'region'});
    colliders.push({x:hx, z:hz, r:3.76});
    return g;
  }
  REGIONS.forEach(function(r){
    var ts = r.subs[(typeof r.townSub === 'number' ? r.townSub : 1)];
    var bx2 = ts[1], bz2 = ts[2];
    for(var hi = 0; hi < 2; hi++){
      var g = regionHouse(r, bx2 + (hi ? 17 : -15), bz2 + (hi ? -13 : 16), townPlan(r.id).regionHouses[hi]);
      if(r.id === 'greenhollow'){ // timber log cottage, mossy shingle roof
        [[-1.9, 0], [-.95, 0], [0, 0], [.95, 0], [1.9, 0]].forEach(function(lg3){ var log = cy(g, ART.woodMat(0x9a7a56, .85), .34, .34, 3.6, 7, lg3[0], 1.15, -1.55); log.rotation.x = Math.PI/2; var log2 = cy(g, ART.woodMat(0x8a6c48, .85), .34, .34, 3.6, 7, lg3[0], 1.85, -1.55); log2.rotation.x = Math.PI/2; });
        bx(g, ART.woodMat(0xa8835e, .82), 4.4, 2.4, 3.4, 0, 1.5, .2);
        cn(g, S(0x4d7a44,{rough:.95, map:ART.roofTex}), 3.6, 2.0, 4, 0, 3.7, .2, Math.PI/4);
        bx(g, lampM, .55, .65, .08, 1, 1.6, 1.95);
      } else if(r.id === 'frostmere'){ // ice-blue crystal hall
        cy(g, S(0xd8edf7,{rough:.22, metal:.05, transparent:true, opacity:.93}), 2.0, 2.25, 2.7, 6, 0, 1.35, 0); // ice drum walls
        [[0,4.6,1.0],[-1.3,3.8,.7],[1.3,3.95,.78]].forEach(function(sp){ var oc2 = oct(g, iceGlow, sp[2], sp[0], sp[1], 0); oc2.scale.y = 1.9; });
        bx(g, S(0xffffff,{rough:.6}), 4.6, .3, 4.1, 0, .16, 0); // snow skirt
        bx(g, lampM, .6, .8, .1, 0, 1.4, 2.1);
      } else if(r.id === 'embercrag'){ // black-rock house, lava trim
        bx(g, darkRock, 4.4, 2.6, 3.6, 0, 1.3, 0);
        bx(g, S(0x2a2320,{rough:.95}), 4.8, .4, 4.0, 0, 2.8, 0);
        bx(g, lavaM, 4.5, .22, .14, 0, 2.45, 1.83);
        bx(g, emberM, .7, .7, .12, 1.1, 1.5, 1.84); bx(g, ART.woodMat(0x5c422a, .85), .95, 1.7, .1, -.8, .95, 1.84);
        // Roof, chimney and a second window — a house, not a trimmed box
        var er1 = bx(g, S(0x241e1b,{rough:.95, map:ART.roofTex}), 2.8, .18, 4.2, -1.14, 3.3, 0); er1.rotation.z = .58;
        var er2 = bx(g, S(0x241e1b,{rough:.95, map:ART.roofTex}), 2.8, .18, 4.2, 1.14, 3.3, 0); er2.rotation.z = -.58;
        bx(g, darkRock, .55, 1.4, .55, 1.4, 3.7, -1.0); // chimney
        var esm = sph(g, S(0x9a958c,{rough:1, transparent:true, opacity:.38}), .55, 1.4, 4.9, -1.0); esm.scale.y = .8; // chimney smoke
        bx(g, emberM, .62, .62, .12, -1.55, 1.55, 1.84); // second ember window
        bx(g, lavaM, .3, .1, 2.6, -2.6, .06, 1.2); // a lava runnel in the yard
      } else if(r.id === 'azure'){ // coral & plaster shore house
        bx(g, S(0xf2ead6,{rough:.9, map:ART.plasterTex}), 4.2, 2.3, 3.4, 0, 1.15, 0);
        cn(g, coralM, 3.4, 1.9, 4, 0, 3.25, 0, Math.PI/4);
        cn(g, coralDk, .4, 1.1, 6, 2.4, .55, 1.6); cn(g, coralM, .32, .9, 6, -2.4, .45, -1.4);
        bx(g, lampM, .55, .65, .08, .9, 1.35, 1.76);
      } else if(r.id === 'stonefall'){ // stone quarry house, slab roof
        bx(g, ART.stoneMat(0xcabfa8, .97), 4.6, 2.5, 3.8, 0, 1.25, 0);
        bx(g, stoneDk, 5.1, .35, 4.3, 0, 2.68, 0);
        bx(g, stoneM, .7, 1.6, .7, 1.5, 3.4, -1.1);
        bx(g, lampM, .55, .65, .08, -1, 1.5, 1.96);
      } else if(r.id === 'stormvale'){ // storm-dark tower house with a lightning rod
        cy(g, S(0x4c5468,{rough:.92, map:ART.leafTex}), 1.9, 2.2, 4.6, 9, 0, 2.3, 0);
        cn(g, slateM, 2.7, 2.2, 9, 0, 5.7, 0);
        cy(g, goldM, .05, .05, 1.9, 4, 0, 7.6, 0); sph(g, stormM, .2, 0, 8.6, 0);
        bx(g, lampM, .5, .65, .1, 0, 1.6, 2.02);
      } else if(r.id === 'duskmire'){ // bog-stilt hut
        [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2], [1.4, 1.2]].forEach(function(pp){ cy(g, woodDk, .11, .13, 1.8, 6, pp[0], .9, pp[1]); });
        bx(g, woodM, 3.8, .24, 3.4, 0, 1.85, 0);
        bx(g, S(0x5c5244,{rough:.95, map:ART.plasterTex}), 3.3, 1.7, 2.9, 0, 2.8, 0);
        cn(g, S(0xcbb27e,{rough:1, map:ART.thatchTex}), 2.8, 2.0, 8, 0, 4.65, 0);
        bx(g, lampM, .5, .6, .08, .8, 2.8, 1.5);
      } else { // skyridge — white sky dwelling, blue dome, pennant
        bx(g, S(0xe9e2d2,{rough:.9, map:ART.plasterTex}), 4.0, 2.3, 3.3, 0, 1.15, 0);
        var dome = sph(g, blueRoof, 2.2, 0, 2.3, 0); dome.scale.y = .55;
        cy(g, goldM, .04, .04, 1.3, 4, 0, 4.1, 0);
        var pen = bx(g, S(0xb8432c,{rough:.85}), .9, .4, .05, .45, 4.5, 0);
        bx(g, lampM, .55, .65, .08, .9, 1.35, 1.7);
      }
    }
  });

  /* ================================================================
     3) DENSER DRESSING — clustered forests, per-region ground
        detail (instanced), glowing bog pools, sea-route buoys
     ================================================================ */
  // Clustered forest — trees grow in woods, not evenly scattered:
  // grove centres are scattered, then each grove is planted thick.
  (function(){
    var NT2 = 850;
    var clusterList = [];
    var placed = 0, centres = 0, guard = 0;
    while(placed < NT2 && centres < 60 && guard < 400){
      guard++;
      var c = scatterPos(130, WORLD_R-40); if(!c) continue;
      centres++;
      var inGrove = 14 + Math.floor(Math.random()*10);
      for(var i = 0; i < inGrove && placed < NT2; i++){
        var a = Math.random()*Math.PI*2, rr = Math.sqrt(Math.random())*30;
        var x = c[0] + Math.cos(a)*rr, z = c[1] + Math.sin(a)*rr;
        if(Math.hypot(x, z) > WORLD_R-26 || Math.hypot(x, z) < 112) continue;
        if(isWet(x, z, 4) || groundY(x, z) < .3 || distToRoad(x, z) < 6) continue;
        if(inTownPlan(x, z, 2) || !solidClear(x, z, 1.5)) continue;
        addSolid(x, z, 1.5, 'tree');
        (window.__treePts = window.__treePts || []).push([x, z]);
        clusterList.push({x:x, z:z, sc:.85 + Math.random()*.95});
        placed++;
      }
    }
    plantTrees(clusterList);
    window.__clusterTrees = placed;
  })();
  // Per-region ground detail, instanced: Frostmere/Skyridge crystals,
  // Azure shore coral, Duskmire glow-shrooms, Embercrag lava rocks.
  (function(){
    var dummy = new THREE.Object3D();
    function scatterIn(regionIds, tries, accept){
      var out = [];
      for(var i = 0; i < tries; i++){
        var a = Math.random()*Math.PI*2, rr = 60 + Math.sqrt(Math.random())*230;
        var r = regionIds[Math.floor(Math.random()*regionIds.length)];
        var x = r.x + Math.cos(a)*rr, z = r.z + Math.sin(a)*rr;
        if(regionAt(x, z) !== r) continue;
        if(isWet(x, z, 2) || distToRoad(x, z) < 5 || groundY(x, z) < .2) continue;
        if(inTownPlan(x, z, 1) || !solidClear(x, z, 0.8)) continue; // never on paving/building plots
        if(accept && !accept(x, z)) continue;
        out.push([x, z]);
      }
      return out;
    }
    var cryPts = scatterIn([FM, SK], 900);
    var cryIM = new THREE.InstancedMesh(new THREE.ConeGeometry(.5, 2.0, 6), iceGlow, Math.max(1, cryPts.length));
    cryPts.forEach(function(p, i){ var s = .7+Math.random()*1.1; dummy.position.set(p[0], groundY(p[0], p[1])+.8*s, p[1]); dummy.scale.set(s, s, s); dummy.rotation.set((Math.random()-.5)*.2, Math.random()*3, (Math.random()-.5)*.2); dummy.updateMatrix(); cryIM.setMatrixAt(i, dummy.matrix); });
    cryIM.count = cryPts.length; scene.add(cryIM);
    // Coral on the dry shore ring around Azure's water spots
    var coralPts = [];
    WATER_SPOTS.forEach(function(wp){
      if(Math.hypot(wp.x-AZ.x, wp.z-AZ.z) > 330) return;
      for(var i = 0; i < 60; i++){
        var a = Math.random()*Math.PI*2, rr = wp.r + 2 + Math.random()*15;
        var x = wp.x + Math.cos(a)*rr, z = wp.z + Math.sin(a)*rr;
        // Shore test by height, not by the (deliberately conservative)
        // water-spot discs: ground above .3 stands clear of the water
        // plane (.03) even where two bay discs overlap on the chart.
        var gy = groundY(x, z);
        if(gy < .3 || gy > 2.4 || distToRoad(x, z) < 4) continue;
        if(inTownPlan(x, z, 1) || !solidClear(x, z, 0.8)) continue;
        coralPts.push([x, z]);
      }
    });
    var coralIM = new THREE.InstancedMesh(new THREE.ConeGeometry(.45, 1.3, 7), coralM, Math.max(1, coralPts.length));
    coralPts.forEach(function(p, i){ var s = .7+Math.random()*1.2; dummy.position.set(p[0], groundY(p[0], p[1])+.5*s, p[1]); dummy.scale.set(s, s, s); dummy.rotation.set(0, Math.random()*3, 0); dummy.updateMatrix(); coralIM.setMatrixAt(i, dummy.matrix); });
    coralIM.count = coralPts.length; scene.add(coralIM);
    // Glow-shrooms ringing Duskmire's bog pools
    var mushPts = [];
    WATER_SPOTS.forEach(function(wp){
      if(Math.hypot(wp.x-DM.x, wp.z-DM.z) > 190) return;
      for(var i = 0; i < 22; i++){
        var a = Math.random()*Math.PI*2, rr = wp.r + 3 + Math.random()*9;
        var x = wp.x + Math.cos(a)*rr, z = wp.z + Math.sin(a)*rr;
        if(isWet(x, z, 1)) continue;
        if(inTownPlan(x, z, 1) || distToRoad(x, z) < 4 || !solidClear(x, z, 0.8)) continue;
        mushPts.push([x, z]);
      }
    });
    var mushMat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.55, emissive:0x3c2472, emissiveIntensity:.55, flatShading:true}); var mushIM = new THREE.InstancedMesh(vegMushroomGeometry(), mushMat, Math.max(1, mushPts.length)); mushIM.name='veg-mushrooms';
    mushPts.forEach(function(p, i){ var s = .7+Math.random()*1.3; dummy.position.set(p[0], groundY(p[0], p[1])-.03, p[1]); dummy.scale.set(s, s, s); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); mushIM.setMatrixAt(i, dummy.matrix); });
    mushIM.count = mushPts.length; scene.add(mushIM);
    var lavaPts = scatterIn([EC], 500);
    var lavaIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.6), S(0x3a2a22, {rough:.8, emissive:0xd9541e, emissiveIntensity:.55}), Math.max(1, lavaPts.length));
    lavaPts.forEach(function(p, i){ var s = .6+Math.random()*1.1; dummy.position.set(p[0], groundY(p[0], p[1])+.3*s, p[1]); dummy.scale.set(s, s, s); dummy.rotation.set(Math.random(), Math.random()*3, Math.random()); dummy.updateMatrix(); lavaIM.setMatrixAt(i, dummy.matrix); });
    lavaIM.count = lavaPts.length; scene.add(lavaIM);
    window.__detailCounts = {crystals:cryPts.length, coral:coralPts.length, shrooms:mushPts.length, lavaRocks:lavaPts.length};
    window.__detailPts = cryPts.concat(coralPts, mushPts, lavaPts);
  })();
  // Duskmire bog pools get a faint umbral glow at their heart
  WATER_SPOTS.forEach(function(wp){
    if(Math.hypot(wp.x-DM.x, wp.z-DM.z) > 190) return;
    var glow = new THREE.Mesh(new THREE.CircleGeometry(wp.r*.45, 18), new THREE.MeshBasicMaterial({color:0x8a6fc9, transparent:true, opacity:.16, depthWrite:false}));
    glow.rotation.x = -Math.PI/2; glow.position.set(wp.x, .07, wp.z); glow.name = 'ground'; scene.add(glow);
  });
  // Sea-route buoys — a dotted sailing lane between the Azure isles
  (function(){
    var buoyM = S(0xd94848, {rough:.5}), buoyTop = S(0xffffff, {rough:.4, emissive:0x888888, emissiveIntensity:.3});
    var routes = [
      [subPos(AZ, 'Sapphire Bay'), subPos(AZ, 'Tidewatch')],
      [subPos(AZ, 'Sapphire Bay'), subPos(AZ, 'Coral Spire')],
      [subPos(AZ, 'Sapphire Bay'), subPos(AZ, 'The Blue Grotto')],
      [subPos(AZ, 'Tidewatch'), [0, 246]]
    ];
    routes.forEach(function(rt){
      var dx = rt[1][0]-rt[0][0], dz = rt[1][1]-rt[0][1], len = Math.hypot(dx, dz), n = Math.floor(len/30);
      for(var i = 1; i < n; i++){
        var bg = new THREE.Group();
        bg.position.set(rt[0][0]+dx*i/n, .3, rt[0][1]+dz*i/n);
        var b1 = sph(bg, buoyM, .42, 0, 0, 0); b1.scale.y = .8;
        sph(bg, buoyTop, .16, 0, .5, 0);
        scene.add(bg);
      }
    });
  })();
  window.__detailBuilt = detailPlaces.length;
}
window.__detailAudit = function(){
  var wet = [];
  detailPlaces.forEach(function(p){ if(p.mode === 'dry' && isWet(p.x, p.z, 1)) wet.push(p.name + '@' + Math.round(p.x) + ',' + Math.round(p.z)); });
  return {places: detailPlaces.length, wet: wet.length, bad: wet.slice(0, 20), counts: window.__detailCounts || {}, clusterTrees: window.__clusterTrees || 0, fallTexs: (window.__fallTexs || []).length};
};


async function initWorld(){
  if(worldBuilt){
    if(playerMesh){ scene.remove(playerMesh); }
    if(kinariMesh){ scene.remove(kinariMesh); }
    playerMesh=humanoid(new THREE.Color(draft.skin).getHex(), playerTunicHex(), new THREE.Color(draft.hairColor).getHex(), draft.hairStyle, draft.body, draft.accessory, playerHumanoidOpts());
    playerMesh.position.set(SPAWN.x,0,SPAWN.z); scene.add(playerMesh);
    if(player) ensureCollection();
    kinariMesh=makeKinariMesh(getCompanionDef()); kinariMesh.position.set(SPAWN.x-1.4,0,SPAWN.z+1); scene.add(kinariMesh);
    enableShadows(playerMesh); enableShadows(kinariMesh);
    shades.forEach(function(s){ if(s.userData.dead) respawnShade(s); });
    refreshSanctuaryVisuals(); syncResidents();
    if(typeof buildBatch4World==='function') buildBatch4World();
    if(typeof buildBatch5World==='function') buildBatch5World();
    if(typeof buildBatch6World==='function') buildBatch6World();
    if(typeof finalizePlaceLabels==='function') finalizePlaceLabels();
    applyMaterialStandard(scene);
    mergeArchStatic(); archLoadProps();
    if(typeof syncBatch4Visuals==='function') syncBatch4Visuals(true);
    startGameLoop(); return;
  }
  worldBuilt=true;
  var wlEl=byId('worldLoading'); if(wlEl) wlEl.classList.add('on');
  setBuildProgress(2, 'Waking the continent…');
  await buildYield();
  var wrap=byId('gameCanvasWrap'); wrap.innerHTML='';
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0x9fc8e8);
  scene.fog=new THREE.Fog(0xbdd9ea, 300, 1500); // pale blue atmospheric haze (board reference) — distance melts into sky, not green
  camera=new THREE.PerspectiveCamera(55, innerWidth/innerHeight, .1, 3600);
  renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth<820 ? 1.6 : 2)); // phones render fewer pixels per frame — the biggest single frame-rate win there
  // Richer rendering: sRGB output, filmic tone mapping, soft shadows
  if('outputEncoding' in renderer) renderer.outputEncoding=THREE.sRGBEncoding;
  if('toneMapping' in renderer){ renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.2; } // brighter high-key daylight
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  if(window.Sculpt && Sculpt.envLighting) Sculpt.envLighting(renderer, scene); // V1 foundations: PMREM sky bounce, no new lights
  wrap.appendChild(renderer.domElement);
  clock=new THREE.Clock();

  // Warmer sun, softer sky/ground ambient, gentle warm fill.
  // References are kept on window so the day/night cycle (in the
  // game loop) can relight the whole scene from the in-game clock.
  var hemi=new THREE.HemisphereLight(0xfff3d6, 0x3a5c40, .95); scene.add(hemi); window.__hemi=hemi;
  var amb=new THREE.AmbientLight(0xffe9c4, .22); scene.add(amb); window.__amb=amb;
  var sun=new THREE.DirectionalLight(0xffdf9e, 1.3);
  sun.position.set(120,180,80);
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.camera.left=-55; sun.shadow.camera.right=55; sun.shadow.camera.top=55; sun.shadow.camera.bottom=-55; // V2.6.26 P2: tighter box, sharper shadows
  sun.shadow.camera.near=10; sun.shadow.camera.far=420; sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.6; sun.shadow.radius=4;
  scene.add(sun); scene.add(sun.target);
  window.__sun=sun;
  var fill=new THREE.DirectionalLight(0xbfe0ff, .28); fill.position.set(-90,60,-120); scene.add(fill); window.__fill=fill;
  // The explorer's lantern — ONE warm point light that fades up as
  // darkness falls, so the player and their Kinari stay readable at
  // night and nearby ground pools with light. Off by day.
  var lantern=new THREE.PointLight(0xffb36b, 0, 30, 1.35); scene.add(lantern); window.__lantern=lantern;
  // Portal lights live here from the very first frame (intensity 0
  // until a portal borrows one), so opening/closing a portal later
  // never changes the scene's light count — see spawnPortal.
  initPortalLights();

  // ---- Sky — a real sky, not a flat backdrop: a gradient dome
  // (deep zenith blue melting through soft mid-sky to a warm, hazy
  // horizon), the sun drawn into it as a disc with a warm glow, and
  // a layer of soft cloud puffs drifting far overhead. The dome and
  // clouds follow the player (see the game loop), so the horizon
  // stays a horizon wherever you stand. ----
  var skyMat=new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite:false,
    uniforms:{
      sunDir:{ value:new THREE.Vector3(120,180,80).normalize() },
      // Day/night palette — the defaults are the daytime values; the
      // cycle in the game loop rewrites these uniforms every frame.
      uZen:{ value:new THREE.Color(0.19,0.40,0.74) },
      uMid:{ value:new THREE.Color(0.50,0.72,0.91) },
      uHor:{ value:new THREE.Color(0.90,0.96,0.88) },
      uSunCol:{ value:new THREE.Color(1.0,0.86,0.56) },
      uSunI:{ value:1.0 }
    },
    vertexShader:'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:[
      'varying vec3 vDir; uniform vec3 sunDir; uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uSunCol; uniform float uSunI;',
      'void main(){',
      ' float h=clamp(vDir.y,-1.0,1.0);',
      ' vec3 col=mix(uHor, uMid, smoothstep(0.0,0.22,h));',
      ' col=mix(col, uZen, smoothstep(0.18,0.65,h));',
      ' col=mix(uHor*0.72, col, smoothstep(-0.10,0.01,h));',
      ' float s=max(dot(normalize(vDir), normalize(sunDir)), 0.0);',
      ' col+=uSunCol*pow(s,240.0)*1.25*uSunI;',
      ' col+=uSunCol*pow(s,8.0)*0.15*uSunI;',
      ' gl_FragColor=vec4(col,1.0); }'
    ].join('\n')
  });
  window.__skyMat=skyMat;
  var skyDome=new THREE.Mesh(new THREE.SphereGeometry(3100, 28, 14), skyMat);
  skyDome.name='sky'; skyDome.frustumCulled=false; skyDome.userData.noCast=true; scene.add(skyDome);
  window.__sky=skyDome;
  var cloudGroup=new THREE.Group(); cloudGroup.name='clouds';
  var cloudMat=new THREE.MeshLambertMaterial({color:0xffffff, transparent:true, opacity:.9});
  var cloudShadeM=new THREE.MeshLambertMaterial({color:0xdfe9f2, transparent:true, opacity:.85});
  for(var ci=0; ci<24; ci++){
    var cg=new THREE.Group();
    var puffs=4+Math.floor(Math.random()*3);
    for(var cp=0; cp<puffs; cp++){
      var pr=14+Math.random()*20;
      var pm=new THREE.Mesh(new THREE.SphereGeometry(pr,14,10), cp%2?cloudShadeM:cloudMat);
      // Puffs stack UP as well as across — a domed, cauliflower top over
      // a shaded base, not a row of flat pills.
      pm.position.set((cp-(puffs-1)/2)*pr*.92, (cp===0? 2.5 : Math.random()*pr*.30), (Math.random()-.5)*16);
      pm.scale.y=.68; pm.userData.noCast=true; cg.add(pm);
      if(cp===1){ var top=new THREE.Mesh(new THREE.SphereGeometry(pr*.55,12,9), cloudMat); top.position.set(pm.position.x, pm.position.y+pr*.42, pm.position.z); top.scale.y=.75; top.userData.noCast=true; cg.add(top); }
    }
    var ca=Math.random()*Math.PI*2, cr2=200+Math.random()*1150;
    cg.position.set(Math.cos(ca)*cr2, 125+Math.random()*85, Math.sin(ca)*cr2);
    cloudGroup.add(cg);
  }
  scene.add(cloudGroup); window.__clouds=cloudGroup; window.__cloudMats=[cloudMat, cloudShadeM];

  // Stars and the moon — children of the sky dome, so they ride
  // along with the player for free. Both start invisible; the
  // day/night cycle fades them in as the sun drops.
  (function(){
    var starGeo=new THREE.BufferGeometry(); var sp2=[];
    for(var si=0; si<850; si++){
      var sx=(Math.random()*2-1), sy=Math.random()*0.92+0.06, sz=(Math.random()*2-1);
      var sl=Math.hypot(sx, sy, sz)||1;
      sp2.push(sx/sl*2880, sy/sl*2880, sz/sl*2880);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp2, 3));
    var starMat=new THREE.PointsMaterial({color:0xdfeaff, size:2.6, sizeAttenuation:false, transparent:true, opacity:0, depthWrite:false, fog:false});
    var stars=new THREE.Points(starGeo, starMat);
    stars.frustumCulled=false; stars.userData.noCast=true;
    skyDome.add(stars); window.__stars=starMat;
    var mc=document.createElement('canvas'); mc.width=mc.height=128;
    var mg=mc.getContext('2d');
    var grad=mg.createRadialGradient(64,64,10, 64,64,62);
    grad.addColorStop(0,'rgba(238,244,255,1)'); grad.addColorStop(0.55,'rgba(214,228,252,0.95)');
    grad.addColorStop(0.72,'rgba(170,196,238,0.35)'); grad.addColorStop(1,'rgba(170,196,238,0)');
    mg.fillStyle=grad; mg.fillRect(0,0,128,128);
    mg.globalAlpha=0.16; mg.fillStyle='#8fa8cc'; // faint maria
    [[48,52,11],[76,70,8],[58,82,6],[84,44,5]].forEach(function(c){ mg.beginPath(); mg.arc(c[0],c[1],c[2],0,7); mg.fill(); });
    var moonTex=new THREE.CanvasTexture(mc);
    var moonMat=new THREE.SpriteMaterial({map:moonTex, transparent:true, opacity:0, depthWrite:false, fog:false});
    var moon=new THREE.Sprite(moonMat); moon.scale.set(340,340,1); moon.userData.noCast=true;
    skyDome.add(moon); window.__moon=moon; window.__moonMat=moonMat;
  })();

  // Sea beyond the continent, then the continent itself — a subdivided
  // ground mesh displaced by groundY() and coloured per-vertex, so the
  // land rolls, each region's biome tints its ground, meadows vary
  // patch by patch, and the rim runs down to a real shoreline.
  var sea=new THREE.Mesh(new THREE.RingGeometry(0.5, 2700, 128, 18), waterMat(0x2f9fd0, .96, 12, 12, .006, .004, {mode:1, x:0, z:0, r:933, w:30, foam:.85, glint:1}));
  sea.rotation.x=-Math.PI/2; sea.position.y=-.35; sea.name='sea'; scene.add(sea);
  regWaterSurf(sea, .16, .011); // the open sea swells gently on its vertices
  // Batch D: the flat sea foam ring is retired — the foam band now
  // lives in the sea's shader, hugging the r=933 shoreline.
  await buildStep(9, 'Shaping the continent…');
  var gGeo=new THREE.PlaneGeometry(2340, 2340, 250, 250);
  gGeo.rotateX(-Math.PI/2);
  (function paintTerrain(){
    var pos=gGeo.attributes.position, cols=[];
    var cGrassA=new THREE.Color(0x55803f), cGrassB=new THREE.Color(0x3d6b35), cRock=new THREE.Color(0x7d7a6d),
        cSand=new THREE.Color(0xcbb489), cDeep=new THREE.Color(0x2c5a4a), tmp=new THREE.Color(), bc=new THREE.Color(), rc=new THREE.Color(),
        cSnow=new THREE.Color(0xe8eef2), cSkyG=new THREE.Color(0x7fae7d), cMeadow=new THREE.Color(0x6d8a3f);
    for(var vi=0; vi<pos.count; vi++){
      var vx=pos.getX(vi), vz=pos.getZ(vi), vr=Math.hypot(vx, vz), vh=groundY(vx, vz);
      pos.setY(vi, vh);
      var patch=.5+.5*Math.sin(vx*.018+2.0)*Math.cos(vz*.016-1.0)+.25*Math.sin(vx*.0043)*Math.sin(vz*.0057+3.0);
      tmp.copy(cGrassB).lerp(cGrassA, Math.max(0, Math.min(1, patch)));
      // Large-scale variation that reads at PLAY zoom, not just up
      // close: broad meadow/dry patches tens of units across drift
      // over the small detail.
      var bigPatch=.5+.5*Math.sin(vx*.0031+1.2)*Math.cos(vz*.0027-.4)+.3*Math.sin((vx+vz)*.0016+2.2);
      tmp.lerp(cMeadow, Math.max(0, Math.min(1, (bigPatch-.45)*.8))*.38);
      // Organic biome blend: every vertex takes a distance-weighted
      // mix of ALL regions in warped space (regionAt's warp), so the
      // biome colours bend and flow into each other across shared,
      // wavy borders — no circles, and no unclaimed gaps between them.
      var wx=warpX(vx, vz), wz=warpZ(vx, vz), wr2=0, wg2=0, wb2=0, wsum=0;
      for(var ri2=0; ri2<REGIONS.length; ri2++){
        var rg=REGIONS[ri2], dd=Math.hypot(wx-rg.x, wz-rg.z), w=1/Math.pow(dd+60, 4);
        rc.setHex(rg.ground); wr2+=rc.r*w; wg2+=rc.g*w; wb2+=rc.b*w; wsum+=w;
      }
      var cd0=Math.hypot(wx, wz), w0=1/Math.pow(cd0+60, 4); // Crosshaven's hub green
      rc.setHex(0x6f7f4c); wr2+=rc.r*w0; wg2+=rc.g*w0; wb2+=rc.b*w0; wsum+=w0;
      bc.setRGB(wr2/wsum, wg2/wsum, wb2/wsum);
      tmp.lerp(bc, .78);
      // Frostmere wears real snow — bright, slightly blue-white ground
      // with the biome tint only ghosting through — and Skyridge's
      // isles get pale sky-meadow variation instead of flat sage.
      var fmd=Math.hypot(wx-615, wz+615);
      if(fmd<460) tmp.lerp(cSnow, smoothstep(460, 190, fmd)*.82*(0.75+0.25*Math.sin(vx*.05)*Math.cos(vz*.045)));
      var skd=Math.hypot(wx, wz+450);
      if(skd<340) tmp.lerp(cSkyG, smoothstep(340, 150, skd)*.4);
      // Azure Reach beaches: low ground in the Reach turns to sand, so
      // every isle and bay wears a pale beach rim above the waterline.
      var azr=regionById('azure');
      if(Math.hypot(wx-azr.x, wz-azr.z)<430 && vh<0.65) tmp.lerp(cSand, smoothstep(.65, .05, vh)*.85);
      if(vh>4.4) tmp.lerp(cRock, smoothstep(4.4, 7.5, vh)*.45); // only true high ground reads as rock now the land itself is raised
      if(vr>900) tmp.lerp(cSand, smoothstep(900, 978, vr)*.75);
      // The waterline sand strip — a SHORT flat band right at the
      // water's edge wherever land actually meets water (coast,
      // basins, the moat ring, the stream): sand by height, gated by
      // proximity to real water so inland hollows stay grass.
      if(vh<1.15 && vh>-.55){
        var prox=0;
        if(vr>845) prox=1;
        else if(Math.abs(vr-177)<48) prox=1;
        else { for(var bi2=0; bi2<WATER_BASINS.length; bi2++){ var bb3=WATER_BASINS[bi2]; if(Math.hypot(vx-bb3.x, vz-bb3.z) < bb3.s*2.6){ prox=1; break; } } }
        if(!prox && typeof STREAM_PTS!=='undefined'){ for(var si3=0; si3<STREAM_PTS.length-1; si3++){ if(distToSeg(vx, vz, STREAM_PTS[si3][0], STREAM_PTS[si3][1], STREAM_PTS[si3+1][0], STREAM_PTS[si3+1][1])<26){ prox=1; break; } } }
        if(prox) tmp.lerp(cSand, smoothstep(1.15, .3, vh)*.8);
      }
      if(vh<-.4) tmp.lerp(cDeep, Math.min(1, (-vh-.4)/2.2)*.6);
      cols.push(tmp.r, tmp.g, tmp.b);
    }
    gGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    gGeo.computeVertexNormals();
    // Slope pass (materials stage): steep faces read as bare rock,
    // gentle high ground in the north keeps its snow — landform
    // detail from the normals themselves, no extra geometry.
    (function slopeTint(){
      var nrm=gGeo.attributes.normal, col=gGeo.attributes.color, tc=new THREE.Color(), rock=new THREE.Color(0x6f6a5e), snow=new THREE.Color(0xeef4f8);
      for(var vi2=0; vi2<pos.count; vi2++){
        var ny=nrm.getY(vi2), hx=pos.getX(vi2), hz=pos.getZ(vi2), hy=pos.getY(vi2);
        tc.setRGB(col.getX(vi2), col.getY(vi2), col.getZ(vi2));
        if(ny<.86){ // cliff strata: banded rock by height on steep faces
          var strata=.5+.5*Math.sin(hy*2.6+Math.sin(hx*.02)*1.5);
          tc.lerp(rock.clone().offsetHSL(0,0,(strata-.5)*.14), Math.min(.8, (.86-ny)*2.6));
        }
        var fmd2=Math.hypot(hx-615, hz+615);
        if(fmd2<420 && ny>.9 && hy>1.2) tc.lerp(snow, .45*smoothstep(420, 200, fmd2));
        // snow sparkle: sparse bright glints in Frostmere
        if(fmd2<400 && hy>.8 && Math.sin(hx*12.9898+hz*78.233)>0.986) tc.lerp(new THREE.Color(0xffffff), .8);
        // wet band: darkened damp earth just above the waterline
        if(hy>-.2 && hy<.55) tc.multiplyScalar(.82+.18*smoothstep(-.2,.55,hy));
        // ash drifts in Embercrag, bog-dark hollows in Duskmire
        var ecd=Math.hypot(hx-615, hz-615);
        if(ecd<380 && ny>.92) tc.lerp(new THREE.Color(0x8a8078), .3*smoothstep(380,170,ecd)*(.5+.5*Math.sin(hx*.03)*Math.cos(hz*.026)));
        var dmd=Math.hypot(hx+480, hz-500);
        if(dmd<360 && hy<1.4) tc.lerp(new THREE.Color(0x3d4a38), .35*smoothstep(360,160,dmd));
        col.setXYZ(vi2, tc.r, tc.g, tc.b);
      }
      col.needsUpdate=true;
    })();
  })();
  // Fine ground grain, tiled over the vertex colours, so the surface
  // has texture at boot level as well as patch colour at play zoom.
  var gTexC=document.createElement('canvas'); gTexC.width=gTexC.height=256;
  (function(){ var gg=gTexC.getContext('2d'); gg.fillStyle='#f4f1ea'; gg.fillRect(0,0,256,256);
    // Soft painterly ground detail (materials stage): broad tonal
    // blotches + fine blade strokes at low contrast, so the tile
    // melts into the vertex colours instead of reading as dots.
    var seed=987654321; function rnd(){ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; }
    for(var gb=0; gb<70; gb++){ var bx=rnd()*256, by=rnd()*256, br=18+rnd()*42;
      var gr=gg.createRadialGradient(bx,by,2,bx,by,br);
      var tone=rnd()<.5?'120,116,96':'255,252,240';
      gr.addColorStop(0,'rgba('+tone+','+(0.05+rnd()*0.07)+')'); gr.addColorStop(1,'rgba('+tone+',0)');
      gg.fillStyle=gr; gg.beginPath(); gg.ellipse(bx,by,br,br*.7,rnd()*3,0,7); gg.fill(); }
    for(var gi=0; gi<3200; gi++){ var gx=rnd()*256, gy=rnd()*256, gl=3+rnd()*6;
      gg.strokeStyle=(gi%3?'rgba(110,108,88,':'rgba(255,255,250,')+(0.05+rnd()*0.10)+')';
      gg.lineWidth=1; gg.beginPath(); gg.moveTo(gx,gy); gg.lineTo(gx+(rnd()-.5)*3,gy-gl); gg.stroke(); }
    for(var gj=0; gj<240; gj++){ gg.fillStyle='rgba(105,98,80,'+(0.04+rnd()*0.07)+')';
      gg.beginPath(); gg.ellipse(rnd()*256,rnd()*256,2+rnd()*4,1+rnd()*2,rnd()*3,0,7); gg.fill(); }
  })();
  var gTex=new THREE.CanvasTexture(gTexC); gTex.wrapS=gTex.wrapT=THREE.RepeatWrapping; gTex.repeat.set(150,150); gTex.anisotropy=8; gTex.userData.artKey='grass';
  if('colorSpace' in gTex && THREE.SRGBColorSpace) gTex.colorSpace=THREE.SRGBColorSpace;
  var groundMat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, metalness:0, map:gTex});
  groundMat.envMapIntensity=.3; groundMat.userData.envBase=.3;
  if(ART.derivedMaps){ var gdm=ART.derivedMaps(gTex); if(gdm){ groundMat.bumpMap=gdm.bump; groundMat.bumpScale=.03; groundMat.roughnessMap=gdm.rough; } }
  var ground=new THREE.Mesh(gGeo, groundMat);
  ground.receiveShadow=true; ground.name='ground'; scene.add(ground);
  if(window.EoUTerrain) ground.material=EoUTerrain.material('ground',0xffffff,2340/EoUTerrain.config.scale.ground,2340/EoUTerrain.config.scale.ground,{vertexColors:true,groundBlend:true,boost:[2.05,1.78,2.35]});

  await buildStep(20, 'Raising landmarks and waters…');
  // Region signature features — the biome tint now lives in the
  // terrain's vertex colours; these are the landmark waters & wonders.
  REGIONS.forEach(function(r){
    if(r.id==='azure'){ [[72,-39,84],[195,0,66],[-165,30,66],[0,189,72],[84,-177,60],[120,-85,58],[-120,-85,58],[150,105,58],[-150,135,56]].forEach(function(d){ var w=new THREE.Mesh(new THREE.CircleGeometry(d[2], 30), waterMat(0x35a3d4, .84, 3, 3, .009, .006, {mode:2, x:r.x+d[0], z:r.z+d[1], r:d[2], w:9, foam:.8, glint:.9})); w.rotation.x=-Math.PI/2; w.position.set(r.x+d[0],.03,r.z+d[1]); w.name='ground'; scene.add(w); }); }
    if(r.id==='embercrag'){ var lavaTex=ART.texRepeat(ART.rockTex, 8, 8); WATER_TEXS.push({t:lavaTex, sx:.008, sy:.005}); var lv=new THREE.Mesh(new THREE.CircleGeometry(66, 28), ART.std(0xe06a24, {rough:.4, map:lavaTex, emissive:0xb84a08, emissiveIntensity:1.5, env:.6})); lv.rotation.x=-Math.PI/2; lv.position.set(r.x+72,.06,r.z+78); lv.name='lava-lake'; scene.add(lv); foamRing(r.x+72, r.z+78, 52, 66, .1, .28);
      // Batch D: lava keeps its crust + foam ring, gains the normal layer only.
      if(window.LivingWorld){ var lvn=window.LivingWorld.normalTex(8, 8); lv.material.normalMap=lvn; lv.material.normalScale=new THREE.Vector2(.7,.7); WATER_TEXS.push({t:lvn, sx:.006, sy:.004}); } }
    if(r.id==='frostmere'){ var lk=new THREE.Mesh(new THREE.CircleGeometry(78, 28), ART.std(0xd8ecf5, {rough:.16, map:ART.texRepeat(ART.snowTex, 10, 10), env:1.15})); lk.rotation.x=-Math.PI/2; lk.position.set(r.x+48, groundY(r.x+48, r.z-78)+.06, r.z-78); lk.name='ground'; scene.add(lk); }
    // sub-location labels
    r.subs.forEach(function(s){
      var lb=labelSprite(s[0], '#ffffff', 8.5);
      // The Ancients' Grove label stands BESIDE the giant trunk and
      // high, so the trunk never swallows it.
      var lox = s[0]==="The Ancients' Grove" ? -13 : 0, loz = s[0]==="The Ancients' Grove" ? 9 : 0, loy = s[0]==="The Ancients' Grove" ? 7.5 : 0;
      lb.position.set(r.x+s[1]+lox, 4.6+loy+groundY(r.x+s[1], r.z+s[2]), r.z+s[2]+loz); scene.add(lb);
    });
  });

  // Greenhollow's grove pond, Duskmire's bog pools, and the stream that
  // runs from the pond down past the Meadow Trail — all sitting in the
  // basins groundY() carves for them, so the water meets a real shore.
  var pond=new THREE.Mesh(new THREE.CircleGeometry(39, 26), waterMat(0x3f8fc4, .87, 3, 3, .011, .007, {mode:1, x:-498, z:-42, r:23.5, w:7, foam:.8, glint:.7}));
  pond.rotation.x=-Math.PI/2; pond.position.set(-498, .03, -42); pond.name='ground'; scene.add(pond);
  // Batch D: pond foam ring retired — shader band at the true
  // waterline (r≈23.5, where the banks cross the surface).
  [[-450,540,27],[-567,447,22.5],[-420,423,25.5],[-435,455,24],[-565,555,24],[-465,575,22],[-535,405,22]].forEach(function(p){
    var pool=new THREE.Mesh(new THREE.CircleGeometry(p[2], 20), waterMat(0x3d5a52, .9, 2, 2, .004, .003, {mode:2, x:p[0], z:p[1], r:p[2], w:6, foam:.55, glint:.5}));
    pool.rotation.x=-Math.PI/2; pool.position.set(p[0], .03, p[1]); pool.name='ground'; scene.add(pool);
  });
  (function(){
    // V2.4.0: subdivided ribbon at the true channel width (9.6,
    // half-width 4.8 — the same width the minimap/full map stroke)
    // on one flat water level (y=0.06) over the carved bed, instead
    // of a 7.8-wide sheet draped over the terrain at five points.
    var pts=STREAM_PTS, verts=[], idx=[], uvs=[], vi=0, dist=0;
    for(var si2=0; si2<pts.length-1; si2++){
      var a2=pts[si2], b2=pts[si2+1];
      var segLen=Math.hypot(b2[0]-a2[0],b2[1]-a2[1]);
      var steps=Math.max(2,Math.round(segLen/6));
      for(var st2=(si2===0?0:1); st2<=steps; st2++){
        var f=st2/steps;
        var px=a2[0]+(b2[0]-a2[0])*f, pz=a2[1]+(b2[1]-a2[1])*f;
        var dx=b2[0]-a2[0], dz=b2[1]-a2[1], dl=Math.hypot(dx,dz)||1;
        var nx=-dz/dl*4.8, nz=dx/dl*4.8;
        verts.push(px+nx,0.06,pz+nz, px-nx,0.06,pz-nz);
        uvs.push((dist+segLen*f)/9,0,(dist+segLen*f)/9,1);
        if(vi>0){ var a3=(vi-1)*2; idx.push(a3,a3+1,a3+2,a3+1,a3+3,a3+2); }
        vi++;
      }
      dist+=segLen;
    }
    var sg=new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    sg.setIndex(idx); sg.computeVertexNormals();
    var streamMat=waterMat(0x4aa3c7, .84, 1, 1, -.32, 0, {mode:0, foam:0, glint:.5}); // fast u-scroll — the stream flows from the pond toward Crosshaven
    streamMat.side=THREE.DoubleSide;
    var stream=new THREE.Mesh(sg, streamMat);
    stream.name='ground'; scene.add(stream);
    // Ford stepping stones where the Greenhollow road crosses, and
    // a small pool disc where the river ends east of the ford.
    var stoneM=ART.stoneMat(0xb8ab90,.95);
    [[-240,13.5],[-237.5,15],[-235,16.5],[-232.5,18]].forEach(function(sp){
      var stn=new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.25,.5,9),stoneM);
      stn.position.set(sp[0],0.18,sp[1]); stn.castShadow=true; stn.receiveShadow=true;
      scene.add(stn);
    });
    var endPool=new THREE.Mesh(new THREE.CircleGeometry(5.2,20),streamMat);
    endPool.rotation.x=-Math.PI/2; endPool.position.set(-222,0.06,18); endPool.name='ground';
    scene.add(endPool);
    var fordLab=labelSprite('River Ford','#dff5e9',6);
    fordLab.position.set(-236,3.4,16); scene.add(fordLab);
  })();


  // ---- Prototype-map layout: island Crosshaven, sky isles, islets ----
  (function buildLayout(){
    var waterM=waterMat(0x3f8fc4, .88, 5, 5, .01, .006, {mode:1, x:0, z:0, r:160.5, w:15, r2:196, w2:15, foam:.85, glint:.8});
    var woodM=ART.woodMat(0xcfa878, .78);
    var woodD=ART.woodMat(0xa87f52, .82);
    var deckM=ART.std(0xcfa878, {rough:.78, map:ART.texRepeat(ART.plankTex, 1, 9)}); // bridge decks: plank run along the span
    var stoneM2=ART.stoneMat(0xe6dfd2, .92);
    // The moat — Crosshaven's lake RING (the plaza island sits inside
    // it). A ring, not a disc: the old full disc also painted a blue
    // annulus across the island's dry shore inside the waterline.
    var moat=new THREE.Mesh(new THREE.RingGeometry(130, 224, 144, 5), waterM); // finer segments — no hard faceted polygon edges
    moat.rotation.x=-Math.PI/2; moat.position.y=.02; moat.name='ground'; scene.add(moat);
    regWaterSurf(moat, .05, .05); // the moat ripples gently on its vertices too
    // Batch D: both moat foam rings retired — shader bands at the
    // two revetment waterlines (r≈160.5 and r≈196).
    // Bridges on every road out of the island (N/E/W/S and the diagonals)
    REGIONS.forEach(function(r){
      var ang=Math.atan2(r.x, r.z);
      var bg=new THREE.Group();
      var deck=new THREE.Mesh(new THREE.BoxGeometry(8.6,.5,108), deckM); deck.position.y=.28; bg.add(deck);
      [-4.1,4.1].forEach(function(off){ var rail=new THREE.Mesh(new THREE.BoxGeometry(.28,.8,108), woodD); rail.position.set(off,.85,0); bg.add(rail); });
      for(var bp2=-48; bp2<=48; bp2+=12){ var post=new THREE.Mesh(new THREE.BoxGeometry(8.2,1.1,.5), woodD); post.position.set(0,-.3,bp2); bg.add(post); }
      // Rail posts along both handrails, and stone piers dropping
      // into the moat — the deck is carried, not a floating slab.
      for(var rp3=-48; rp3<=48; rp3+=8){ [-4.1,4.1].forEach(function(off){ var rpost=new THREE.Mesh(new THREE.BoxGeometry(.22,1.05,.22), woodD); rpost.position.set(off,.95,rp3); bg.add(rpost); }); }
      [-38,-13,13,38].forEach(function(pz3){ var pier=new THREE.Mesh(new THREE.CylinderGeometry(1.15,1.5,3.6,8), stoneM2); pier.position.set(0,-1.5,pz3); bg.add(pier); });
      archTag(bg);
      bg.position.set(Math.sin(ang)*177, LAND_LIFT, Math.cos(ang)*177); bg.rotation.y=ang; scene.add(bg);
      foamDisc(Math.sin(ang)*177, Math.cos(ang)*177, 6.4, .07, .5); // foam swirling where the bridge crosses the moat
    });
    // ---- THE CASTLE — walls, gates, a true moat, and the keep ----
    // Crosshaven is a castle now, not an open plaza town: a stone
    // curtain wall rings the island at WALL_R, with battlements, a
    // tower at every wedge midpoint between roads, and a gatehouse
    // on every road where it leaves the city — the Grand Gate (the
    // Azure road, south) grander than the rest. Every bridge starts
    // at its gate and crosses the moat, and the moat's banks are
    // faced in stone so the water reads as a dug moat hugging the
    // walls, not a vague lake. Repeated pieces share geometries and
    // materials throughout, and the merlons are one InstancedMesh.
    var WALL_R=121;
    window.__wallR=WALL_R;
    var wallMat=stoneM2;
    var trimMat=ART.stoneMat(0xcfc4ae, .95);
    var slateMat=new THREE.MeshLambertMaterial({color:0x2e4a6b});
    var goldMat=new THREE.MeshLambertMaterial({color:0xd9a441, emissive:0x6a4a08});
    var unitBox=new THREE.BoxGeometry(1,1,1);
    var gateDirs=REGIONS.map(function(r){ var l=Math.hypot(r.x, r.z); return {ux:r.x/l, uz:r.z/l, id:r.id, name:r.name}; });
    window.__gatePts=gateDirs.map(function(gd){ return {id:gd.id, x:+(gd.ux*WALL_R).toFixed(1), z:+(gd.uz*WALL_R).toFixed(1)}; });
    // Moat revetment — vertical stone faces at both true waterlines
    // (foam rings already lap there), so the moat reads as a
    // channelled ring: an inner bank under the walls, an outer bank
    // on the far shore, water held between them.
    [159.5, 198.5].forEach(function(rr9){
      var revMat=ART.stoneMat(0xbfb49c, .97); revMat.side=THREE.DoubleSide;
      var rev=new THREE.Mesh(new THREE.CylinderGeometry(rr9, rr9, 2.3, 128, 1, true), revMat);
      rev.position.y=-.15; rev.name='ground'; scene.add(rev);
    });
    // Curtain wall — chord segments with a parapet, instanced
    // merlons along the outer lip, and a chain of colliders so the
    // wall is solid: the gates (and their bridges) are the only
    // way in or out.
    var wallSegCount=0;
    var wallSegPts=[]; // every visible wall piece (segments + gate cheeks), for __testCastle's gap check
    window.__wallSegPts=wallSegPts;
    var wallGroup=new THREE.Group(); archTag(wallGroup); scene.add(wallGroup);
    window.__castleWallGroup=wallGroup; // V2.5.16 castle kit swap registration
    (function buildWall(){
      var step=0.098, WALL_H=6.4;
      for(var a=0; a<Math.PI*2-0.001; a+=step){
        var mid=a+step/2, mx=Math.cos(mid)*WALL_R, mz=Math.sin(mid)*WALL_R;
        if(distToRoadLine(mx, mz)<8.6) continue; // a gate opening
        var segLen=2*WALL_R*Math.sin(step/2)+0.7, gy=groundY(mx, mz);
        var seg=new THREE.Mesh(unitBox, wallMat);
        seg.scale.set(segLen, WALL_H, 2.4); seg.position.set(mx, gy+WALL_H/2-.5, mz); seg.rotation.y=-mid-Math.PI/2; wallGroup.add(seg);
        var par=new THREE.Mesh(unitBox, trimMat);
        par.scale.set(segLen, .8, 3.1); par.position.set(mx, gy+WALL_H-.1, mz); par.rotation.y=-mid-Math.PI/2; wallGroup.add(par);
        wallSegPts.push({x:mx, z:mz, len:segLen});
        (window.__castleWallPieces=window.__castleWallPieces||[]).push({x:mx, z:mz, len:segLen, y:gy-.5, rot:-mid-Math.PI/2, kind:'seg'});
        wallSegCount++;
      }
      var merlonAngs=[];
      for(var ma=0; ma<Math.PI*2; ma+=0.0182){
        if(distToRoadLine(Math.cos(ma)*WALL_R, Math.sin(ma)*WALL_R)<8.8) continue;
        merlonAngs.push(ma);
      }
      var merlonIM=new THREE.InstancedMesh(new THREE.BoxGeometry(1.15,.95,.55), trimMat, merlonAngs.length);
      var dummy=new THREE.Object3D();
      merlonAngs.forEach(function(ma2, mi2){
        dummy.position.set(Math.cos(ma2)*(WALL_R+1.05), groundY(Math.cos(ma2)*WALL_R, Math.sin(ma2)*WALL_R)+6.78, Math.sin(ma2)*(WALL_R+1.05));
        dummy.rotation.set(0, -ma2-Math.PI/2, 0); dummy.updateMatrix();
        merlonIM.setMatrixAt(mi2, dummy.matrix);
      });
      merlonIM.count=merlonAngs.length; scene.add(merlonIM);
      window.__castleMerlonIM=merlonIM;
      var colCount=0;
      for(var ca=0; ca<Math.PI*2; ca+=0.038){
        var cx=Math.cos(ca)*WALL_R, cz=Math.sin(ca)*WALL_R;
        if(distToRoadLine(cx, cz)<7.6) continue; // the gate gaps stay open
        colliders.push({x:cx, z:cz, r:2.9}); colCount++;
      }
      window.__wallStats={segments:wallSegCount, merlons:merlonAngs.length, colliders:colCount};
    })();
    // Wall towers — shared geometry, slate roofs, gold finials.
    var towerBodyGeo=new THREE.CylinderGeometry(1, 1.18, 1, 10);
    var towerRimGeo=new THREE.CylinderGeometry(1.22, 1.22, .5, 10);
    var towerRoofGeo=new THREE.ConeGeometry(1.55, 2.3, 10);
    function wallTower(x, z, h, rr){
      var g=new THREE.Group();
      var body=new THREE.Mesh(towerBodyGeo, wallMat); body.scale.set(rr, h, rr); body.position.y=h/2-.4; g.add(body);
      var rim=new THREE.Mesh(towerRimGeo, trimMat); rim.scale.set(rr, 1, rr); rim.position.y=h-.35; g.add(rim);
      var roof=new THREE.Mesh(towerRoofGeo, slateMat); roof.scale.set(rr, 1, rr); roof.position.y=h+.8; g.add(roof);
      var fin=new THREE.Mesh(new THREE.OctahedronGeometry(.32), goldMat); fin.position.y=h+2.1; g.add(fin);
      archTag(g); g.position.set(x, groundY(x, z), z); scene.add(g);
      colliders.push({x:x, z:z, r:rr+.5});
      (window.__castleTowers=window.__castleTowers||[]).push({g:g, x:x, z:z, h:h, rr:rr});
      return g;
    }
    // A tower at every wedge midpoint between gates.
    var gateAngles=gateDirs.map(function(gd){ return Math.atan2(gd.uz, gd.ux); }).sort(function(a,b){ return a-b; });
    for(var wi=0; wi<gateAngles.length; wi++){
      var wa1=gateAngles[wi], wa2=gateAngles[(wi+1)%gateAngles.length]+(wi===gateAngles.length-1? Math.PI*2 : 0);
      var midA=(wa1+wa2)/2;
      wallTower(Math.cos(midA)*WALL_R, Math.sin(midA)*WALL_R, 10, 2.7);
    }
    // Gatehouses — one per road: twin towers flanking the wall gap,
    // a battlemented lintel over the bridge deck (opening 9+ wide
    // and 5.5+ high, so the deck and the explorer pass cleanly),
    // hanging banners, and the compass-star in gold over the arch.
    // Each bridge now visibly starts at its gate.
    var bannerMats=[new THREE.MeshLambertMaterial({color:0xb8432c, side:THREE.DoubleSide}), new THREE.MeshLambertMaterial({color:0x2e6b6e, side:THREE.DoubleSide})];
    // Gate planters — shared geometry/materials: a dressed-stone box,
    // a plush shrub and a trio of flower heads, the board reference's
    // foreground dressing, flanking every gate inside the walls.
    var shrubM=ART.std(0x4d8a4f, {rough:.95, map:ART.leafTex});
    var flowerMats=[0xf5efdd, 0xf2c14e, 0xe2703a].map(function(c){ return new THREE.MeshLambertMaterial({color:c}); });
    var planterBoxGeo=new THREE.BoxGeometry(1.7,.62,1.0);
    var shrubGeo=new THREE.IcosahedronGeometry(.52,1);
    var flowerGeo=new THREE.IcosahedronGeometry(.11,0);
    var cheekCount=0;
    gateDirs.forEach(function(gd, gi){
      var grand=gd.id==='azure';
      var s=grand? 1.25 : 1;
      var gx=gd.ux*WALL_R, gz=gd.uz*WALL_R, gy=groundY(gx, gz);
      var tx=-gd.uz, tz=gd.ux; // the wall's tangent at this gate
      wallTower(gx+tx*7.8*s, gz+tz*7.8*s, grand? 12.5 : 10.5, grand? 3.1 : 2.7);
      wallTower(gx-tx*7.8*s, gz-tz*7.8*s, grand? 12.5 : 10.5, grand? 3.1 : 2.7);
      // WALL CHEEKS — the gap fix. The curtain wall is built from
      // chord segments on a fixed angular grid and skips any segment
      // whose centre falls in the gate opening; depending on how a
      // gate's angle lands on that grid, the first surviving segment
      // could start up to ~14 units from the road line while the
      // gate tower's rim only reaches ~11 — a see-through slit
      // beside the gate (the collider chain, on a finer grid, stayed
      // solid, so the wall LOOKED open where it was actually shut).
      // Each gate now gets a cheek wall on BOTH sides: a full-height
      // wall piece centred on the circle between tower and curtain
      // wall, spanning from inside the tower's rim to well past the
      // worst-case first segment, built a touch proud (radius +0.06,
      // thickness 2.55 vs 2.4) so it reads as a reinforced gate cheek
      // and never z-fights the segments it overlaps. Its colliders
      // sit on the same span, so sight and solidity agree exactly.
      var gateAng=Math.atan2(gd.uz, gd.ux);
      [-1,1].forEach(function(sd){
        var cOff=sd*12.8*s, cLen=16.4*s;
        var ca=gateAng + cOff/WALL_R;
        var cx2=Math.cos(ca)*(WALL_R+.06), cz2=Math.sin(ca)*(WALL_R+.06);
        var cgy=groundY(cx2, cz2);
        var cheek=new THREE.Mesh(unitBox, wallMat);
        cheek.scale.set(cLen, 6.4, 2.55); cheek.position.set(cx2, cgy+6.4/2-.5, cz2); cheek.rotation.y=-ca-Math.PI/2; wallGroup.add(cheek);
        var cpar=new THREE.Mesh(unitBox, trimMat);
        cpar.scale.set(cLen, .8, 3.25); cpar.position.set(cx2, cgy+6.4-.1, cz2); cpar.rotation.y=-ca-Math.PI/2; wallGroup.add(cpar);
        wallSegPts.push({x:cx2, z:cz2, len:cLen});
        (window.__castleWallPieces=window.__castleWallPieces||[]).push({x:cx2, z:cz2, len:cLen, y:cgy-.5, rot:-ca-Math.PI/2, kind:'cheek'});
        [-cLen/4, 0, cLen/4].forEach(function(off){
          var a2=ca + off/WALL_R;
          colliders.push({x:Math.cos(a2)*WALL_R, z:Math.sin(a2)*WALL_R, r:2.9});
        });
        cheekCount++;
        // A flower planter just inside the wall beside each gate
        // tower — the gate every traveller passes, dressed.
        var px=gd.ux*(WALL_R-6)+tx*sd*7.6*s, pz=gd.uz*(WALL_R-6)+tz*sd*7.6*s;
        var pgy=groundY(px, pz);
        var pg=new THREE.Group();
        var pbox=new THREE.Mesh(planterBoxGeo, trimMat); pbox.position.y=.31; pg.add(pbox);
        var shrub=new THREE.Mesh(shrubGeo, shrubM); shrub.position.y=.88; shrub.scale.y=.8; pg.add(shrub);
        [[-.45,.95,.1],[.4,1.02,-.12],[.02,1.12,.28]].forEach(function(fp, fi2){
          var fl=new THREE.Mesh(flowerGeo, flowerMats[(gi+fi2)%3]); fl.position.set(fp[0], fp[1], fp[2]); pg.add(fl);
        });
        archTag(pg); pg.position.set(px, pgy, pz); pg.rotation.y=Math.atan2(gd.ux, gd.uz); scene.add(pg);
        colliders.push({x:px, z:pz, r:1.15});
      });
      var g=new THREE.Group();
      [-1,1].forEach(function(sd){
        var post=new THREE.Mesh(unitBox, wallMat);
        post.scale.set(1.7*s, 5.9*s, 3.3); post.position.set(sd*5.35*s, 5.9*s/2-.3, 0); g.add(post);
        var pcap=new THREE.Mesh(unitBox, trimMat);
        pcap.scale.set(2.1*s, .55, 3.7); pcap.position.set(sd*5.35*s, 5.9*s-.05, 0); g.add(pcap);
      });
      var lintel=new THREE.Mesh(unitBox, wallMat);
      lintel.scale.set(12.6*s, 1.55*s, 3.4); lintel.position.y=6.65*s-.3; g.add(lintel);
      var lstep=new THREE.Mesh(unitBox, trimMat);
      lstep.scale.set(10.6*s, .8, 3.0); lstep.position.y=7.8*s-.3; g.add(lstep);
      for(var mi3=-2; mi3<=2; mi3++){
        var mer=new THREE.Mesh(unitBox, trimMat);
        mer.scale.set(1.05, .85, .5); mer.position.set(mi3*2.35*s, 8.2*s+.12, 1.25); g.add(mer);
      }
      var star=new THREE.Mesh(new THREE.CylinderGeometry(.95*s, .95*s, .3, 8), goldMat);
      star.rotation.x=Math.PI/2; star.position.set(0, 6.65*s-.3, 1.8); g.add(star);
      [-1,1].forEach(function(sd2){
        var ban=new THREE.Mesh(new THREE.PlaneGeometry(1.15*s, 2.3*s), bannerMats[gi%2]);
        ban.position.set(sd2*3.3*s, 4.1*s, 1.72); g.add(ban);
        /* V3 gate lanterns (emissive only) */
        var gl2=new THREE.Mesh(unitBox, ART.std(0xffd98a,{rough:.4,emissive:0xa86f14,emissiveIntensity:.95}));
        gl2.scale.set(.34*s,.48*s,.34*s); gl2.position.set(sd2*4.6*s,4.9*s,1.85); g.add(gl2);
        var gcap=new THREE.Mesh(new THREE.ConeGeometry(.34*s,.3*s,4), slateMat);
        gcap.position.set(sd2*4.6*s,5.3*s,1.85); gcap.rotation.y=Math.PI/4; g.add(gcap);
      });
      archTag(g); g.position.set(gx, gy, gz); g.rotation.y=Math.atan2(gd.ux, gd.uz);
      scene.add(g);
      (window.__castleGates=window.__castleGates||[]).push({g:g, id:gd.id, grand:grand, s:s, x:gx, z:gz});
      if(gd.id!=='azure'){ // the south gate is the Grand Gate — its label rides in CH_SUBS
        var gl=labelSprite(gd.name+' Gate', '#dff5e9', 6.5);
        gl.position.set(gx, gy+10.8, gz); scene.add(gl);
      }
    });
    if(window.__wallStats) window.__wallStats.cheeks=cheekCount;
    // The Castle — Crosshaven's keep on the Upper Terrace side,
    // replacing the old lone citadel tower: a great stone keep with
    // battlements, four corner towers, a taller central tower
    // carrying the sanctuary crystal, a gabled great hall facing
    // the plaza, banners, and lamplit windows that glow at dusk
    // with the rest of the city's windows.
    var cit=new THREE.Group();
    var plat=new THREE.Mesh(unitBox, trimMat); plat.scale.set(21, 1, 21); plat.position.y=.5; cit.add(plat);
    var keep=new THREE.Mesh(unitBox, wallMat); keep.scale.set(13, 9, 11); keep.position.y=5.5; cit.add(keep);
    [[0,-5.3,13.4,.6],[0,5.3,13.4,.6],[-6.3,0,.6,11.2],[6.3,0,.6,11.2]].forEach(function(pw){
      var par2=new THREE.Mesh(unitBox, trimMat); par2.scale.set(pw[2], .9, pw[3]); par2.position.set(pw[0], 10.45, pw[1]); cit.add(par2);
    });
    for(var km=-5; km<=5; km+=2){ [-5.3, 5.3].forEach(function(kz){ var mer2=new THREE.Mesh(unitBox, trimMat); mer2.scale.set(1.1, .8, .5); mer2.position.set(km, 11.3, kz); cit.add(mer2); }); }
    [[-6.5,-5.5],[6.5,-5.5],[-6.5,5.5],[6.5,5.5]].forEach(function(cn){
      var tw=new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, 13.5, 10), wallMat); tw.position.set(cn[0], 7.75, cn[1]); cit.add(tw);
      var trim=new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, .55, 10), trimMat); trim.position.set(cn[0], 14.2, cn[1]); cit.add(trim);
      var rf=new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.4, 10), slateMat); rf.position.set(cn[0], 16.1, cn[1]); cit.add(rf);
      var fin2=new THREE.Mesh(new THREE.OctahedronGeometry(.34), goldMat); fin2.position.set(cn[0], 18.1, cn[1]); cit.add(fin2);
    });
    var tower=new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.0, 16.5, 12), wallMat); tower.position.y=9.25; cit.add(tower);
    var tTrim=new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, .6, 12), trimMat); tTrim.position.y=17.2; cit.add(tTrim);
    var tRoof=new THREE.Mesh(new THREE.ConeGeometry(3.6, 4.6, 12), slateMat); tRoof.position.y=19.8; cit.add(tRoof);
    var tCry=new THREE.Mesh(new THREE.OctahedronGeometry(.55), new THREE.MeshLambertMaterial({color:0x8ad9c2, emissive:0x2c7a64})); tCry.position.y=23; tCry.userData.baseY=23; cit.add(tCry); sanctuaryCrystals.push(tCry);
    var hall=new THREE.Mesh(unitBox, wallMat); hall.scale.set(9.5, 5.5, 7); hall.position.set(0, 3.75, 8.6); cit.add(hall);
    var slabGeoK=new THREE.BoxGeometry(6.4, .18, 8.2);
    var hsl1=new THREE.Mesh(slabGeoK, slateMat); hsl1.position.set(-2.35, 8.6, 8.6); hsl1.rotation.z=.68; cit.add(hsl1);
    var hsl2=new THREE.Mesh(slabGeoK, slateMat); hsl2.position.set(2.35, 8.6, 8.6); hsl2.rotation.z=-.68; cit.add(hsl2);
    var doorK=new THREE.Mesh(unitBox, ART.woodMat(0x6e4a2c, .8)); doorK.scale.set(1.9, 3.1, .18); doorK.position.set(0, 2.55, 12.2); cit.add(doorK);
    var paneMK=ART.std(0xa9c8e2, {rough:.16, metal:.3, emissive:0xa86f14, emissiveIntensity:.04});
    (window.__winMats=window.__winMats||[]).push(paneMK);
    [[-3.6,12.16],[3.6,12.16]].forEach(function(wp2){ var win=new THREE.Mesh(unitBox, paneMK); win.scale.set(1.0, 1.3, .12); win.position.set(wp2[0], 4.4, wp2[1]); cit.add(win); });
    [[-4.2,-5.56],[4.2,-5.56]].forEach(function(wp3){ var win2=new THREE.Mesh(unitBox, paneMK); win2.scale.set(1.0, 1.3, .12); win2.position.set(wp3[0], 6.4, wp3[1]); cit.add(win2); });
    [[-6.56,-2],[6.56,2]].forEach(function(wp4){ var win3=new THREE.Mesh(unitBox, paneMK); win3.scale.set(.12, 1.3, 1.0); win3.position.set(wp4[0], 6.4, wp4[1]); cit.add(win3); });
    [-1,1].forEach(function(sd3){
      var ban2=new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.6), bannerMats[sd3<0? 0 : 1]);
      ban2.position.set(sd3*1.9, 3.6, 12.24); cit.add(ban2);
    });
    archTag(cit); cit.position.set(27, groundY(27,-27), -27); cit.rotation.y=-Math.PI/4; scene.add(cit);
    window.__castleKeep=cit;
    colliders.push({x:27, z:-27, r:12.5});
    // The plaza fountain — the board reference's centrepiece (a
    // circular fountain plaza): a dressed-stone basin ring with a
    // raised rim, still water, a two-tier centrepiece and the gold
    // compass-star floating over it, in the open wedge between the
    // east and south-east gate roads, clear of roads, canals, the
    // keep and the sanctuary.
    (function buildFountain(){
      var fx=52, fz=-14, fgy=groundY(fx, fz);
      var fg=new THREE.Group();
      var basin=new THREE.Mesh(new THREE.CylinderGeometry(4.7, 5.0, .95, 24, 1, true), wallMat); basin.position.y=.48; fg.add(basin);
      var rim=new THREE.Mesh(new THREE.TorusGeometry(4.7, .3, 10, 28), trimMat); rim.rotation.x=Math.PI/2; rim.position.y=.98; fg.add(rim);
      var floor=new THREE.Mesh(new THREE.CylinderGeometry(4.75, 4.75, .18, 24), trimMat); floor.position.y=.1; fg.add(floor);
      var fwater=new THREE.Mesh(new THREE.CircleGeometry(4.45, 24), waterM); fwater.rotation.x=-Math.PI/2; fwater.position.y=.8; fwater.name='ground'; fwater.userData.woKeep=true; fg.add(fwater);
      var ped=new THREE.Mesh(new THREE.CylinderGeometry(.55, .8, 1.7, 12), wallMat); ped.position.y=1.55; fg.add(ped);
      var bowl=new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.15, .5, 16), trimMat); bowl.position.y=2.45; fg.add(bowl);
      var bwater=new THREE.Mesh(new THREE.CircleGeometry(1.5, 16), waterM); bwater.rotation.x=-Math.PI/2; bwater.position.y=2.68; bwater.name='ground'; bwater.userData.woKeep=true; fg.add(bwater);
      var fstar=new THREE.Mesh(new THREE.OctahedronGeometry(.5), goldMat); fstar.position.y=3.6; fstar.userData.baseY=3.6; fstar.userData.woKeep=true; fg.add(fstar); sanctuaryCrystals.push(fstar);
      fg.userData.woType='compass-fountain'; (window.__woSpots=window.__woSpots||[]).push(fg); archTag(fg); fg.position.set(fx, fgy, fz); scene.add(fg);
      colliders.push({x:fx, z:fz, r:5.3});
      var flab=labelSprite('Compass Fountain', '#dff5e9', 6.5); flab.position.set(fx, fgy+6.4, fz); scene.add(flab);
    })();
    var citLab=labelSprite('Crosshaven Castle', '#bff0dd', 10); citLab.position.set(27, groundY(27,-27)+24.5, -27); scene.add(citLab);
    // Harbour on the south shore — docks reaching into the moat, two boats
    var dock=new THREE.Mesh(new THREE.BoxGeometry(3.2,.35,20), woodM); dock.position.set(-18,.3,198); scene.add(dock);
    var dock2=new THREE.Mesh(new THREE.BoxGeometry(3.2,.35,16), woodM); dock2.position.set(21,.3,195); scene.add(dock2);
    [[-18,206],[21,202]].forEach(function(bp3){
      var boat=new THREE.Group();
      var hull=new THREE.Mesh(new THREE.BoxGeometry(1.7,.7,4.4), woodD); hull.position.y=.15; boat.add(hull);
      var mast=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,3.4,6), woodD); mast.position.y=2; boat.add(mast);
      var sail=new THREE.Mesh(new THREE.PlaneGeometry(1.7,2.2), new THREE.MeshLambertMaterial({color:0xf2ead6, side:THREE.DoubleSide})); sail.position.set(.45,2.1,0); boat.add(sail);
      boat.userData.woType='sailboat'; (window.__woSpots=window.__woSpots||[]).push(boat); archTag(boat); boat.position.set(bp3[0], .05, bp3[1]); boat.rotation.y=.4; scene.add(boat);
    });
    var harLab=labelSprite('Crosshaven Harbour', '#bff0dd', 9); harLab.position.set(0, 4.5, 200); scene.add(harLab);
    // Canals — real channels cut across the plaza island, not flat
    // blue strips: each is a recessed water ribbon flanked by raised
    // stone banks with end caps, and CANAL_SEGS (above) keeps every
    // spawn out of the water. These were the "random blue strips".
    [[0,57,.5],[-42,-36,-.4]].forEach(function(cn2){
      var cg=new THREE.Group();
      var cwat=new THREE.Mesh(new THREE.BoxGeometry(66,.07,2.4), waterM); cwat.position.y=.05; cwat.name='ground'; cg.add(cwat);
      [-1.5,1.5].forEach(function(boff){
        var bank=new THREE.Mesh(new THREE.BoxGeometry(66,.17,.55), stoneM2); bank.position.set(0,.1,boff); cg.add(bank);
      });
      // Stone balustrade along both banks (the reference's canal-side
      // dressing): one InstancedMesh of balusters per canal plus a
      // smooth top rail each side, with a gap at the midpoint where
      // the paths cross the channel.
      var balIM=new THREE.InstancedMesh(new THREE.BoxGeometry(.13,.72,.13), trimMat, 40);
      var bdum=new THREE.Object3D(), bidx=0;
      for(var bx2=-31.5; bx2<=31.5; bx2+=3.15){
        if(Math.abs(bx2)<2.6) continue; // the crossing gap
        [-1.92,1.92].forEach(function(boff2){
          if(bidx>=40) return;
          bdum.position.set(bx2, .55, boff2); bdum.rotation.set(0,0,0); bdum.updateMatrix();
          balIM.setMatrixAt(bidx++, bdum.matrix);
        });
      }
      balIM.count=bidx; cg.add(balIM);
      [-1.92,1.92].forEach(function(boff3){
        [-17.6,17.6].forEach(function(rcx){
          var rail=new THREE.Mesh(unitBox, trimMat);
          rail.scale.set(29.5, .11, .2); rail.position.set(rcx, .95, boff3); cg.add(rail);
        });
      });
      [-33,33].forEach(function(eoff){
        var cap=new THREE.Mesh(new THREE.BoxGeometry(.55,.17,3.55), stoneM2); cap.position.set(eoff,.1,0); cg.add(cap);
      });
      archTag(cg); cg.position.set(cn2[0], groundY(cn2[0], cn2[1]), cn2[1]); cg.rotation.y=cn2[2]; scene.add(cg);
    });
    // Crosshaven facilities — the places the key art names: market
    // stalls on Market Street and the Research Hub tower.
    [[15.5,8.6],[15.5,-8.6]].map(function(off){ return townPoint(townPlan('crosshaven'),off[0],off[1]); })
    .forEach(function(sp2, si2){
      var stall=new THREE.Group();
      var counter=new THREE.Mesh(new THREE.BoxGeometry(3.4,1,1.6), woodM); counter.position.y=.5; stall.add(counter);
      var awn=new THREE.Mesh(new THREE.BoxGeometry(3.8,.14,2.2), new THREE.MeshLambertMaterial({color:si2? 0x2e6b4f : 0xb8432c})); awn.position.y=2.15; awn.rotation.z=.06; stall.add(awn);
      [-1.6,1.6].forEach(function(px9){ var pole2=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,2.2,6), woodD); pole2.position.set(px9,1.1,.8); stall.add(pole2); });
      archTag(stall); stall.position.set(sp2[0], groundY(sp2[0],sp2[1]), sp2[1]); stall.rotation.y=townPlan('crosshaven').angle+(si2?0:Math.PI); scene.add(stall);
      colliders.push({x:sp2[0], z:sp2[1], r:2.2, kind:'stall'}); addSolid(sp2[0],sp2[1],2.2,'stall');
    });
    var hub=new THREE.Group();
    var hubBase=new THREE.Mesh(new THREE.BoxGeometry(5,6.5,5), stoneM2); hubBase.position.y=3.25; hub.add(hubBase);
    var hubRoof=new THREE.Mesh(new THREE.ConeGeometry(3.9,2.4,4), new THREE.MeshLambertMaterial({color:0x2e4a6b})); hubRoof.position.y=7.7; hubRoof.rotation.y=Math.PI/4; hub.add(hubRoof);
    var hubOrb=new THREE.Mesh(new THREE.OctahedronGeometry(.55), new THREE.MeshLambertMaterial({color:0x9fd8e8, emissive:0x2c5a74})); hubOrb.position.y=9.6; hubOrb.userData.baseY=9.6; hub.add(hubOrb); sanctuaryCrystals.push(hubOrb);
    archTag(hub); hub.position.set(72, groundY(72,78), 78); scene.add(hub);
    /* V2.5.4: Blender research centre swaps into this group;
       research UI/topics/interact (v220.js near 72,78) unchanged.
       Main collider matches rotunda plinth; benches, crates and
       lamp posts solid. Local [px,pz,r], front +z, rotated to
       face Crosshaven centre. */
    (window.__researchSpot = {group:hub, x:72, z:78});
    colliders.push({x:72, z:78, r:4.7, kind:'research'});
    var hubRy=Math.atan2(-72,-78);
    [[-3.1,5.7,.85],[3.1,5.7,.85],[-2.35,5.15,.5],[2.35,5.15,.5],
     [-3.4,6.6,.35],[3.4,6.6,.35],[0,5.6,1.1]].forEach(function(off){
      colliders.push({x:72+Math.cos(hubRy)*off[0]+Math.sin(hubRy)*off[1],
                      z:78-Math.sin(hubRy)*off[0]+Math.cos(hubRy)*off[1],
                      r:off[2],kind:'researchprop'});
    });
    /* V2.6.38: the old procedural moored skyship (sphere balloon +
       gondola) that stood over the Upper Terrace shore by the
       Crosshaven flight point is REMOVED — the Meshy balloon on
       the flight dock replaces it, so the flight point no longer
       shows two balloons. Its collider went with it. */
    // Crosshaven place labels — Grand Gate, Market Street, Canal Walk, Upper Terrace
    /* V2.6.45: place labels can no longer drift free of the features
       they name. The two canal labels are positioned from CANAL_SEGS
       themselves (midpoint of their channel), and every CH_SUBS label
       is registered for a grounding check in finalizePlaceLabels(),
       which runs after the whole town is built: a label with no built
       feature under it is removed with a console warning instead of
       floating over empty ground — the failure Phil reported on
       2026-12-18. */
    CH_SUBS.forEach(function(cs){
      var lx=cs[1], lz=cs[2];
      if(cs[0]==='Canal Walk' && typeof CANAL_SEGS!=='undefined' && CANAL_SEGS[0]){ lx=(CANAL_SEGS[0].ax+CANAL_SEGS[0].bx)/2; lz=(CANAL_SEGS[0].az+CANAL_SEGS[0].bz)/2; }
      if(cs[0]==='Upper Terrace' && typeof CANAL_SEGS!=='undefined' && CANAL_SEGS[1]){ lx=(CANAL_SEGS[1].ax+CANAL_SEGS[1].bx)/2; lz=(CANAL_SEGS[1].az+CANAL_SEGS[1].bz)/2; }
      var lb=labelSprite(cs[0], '#dff5e9', 7.5); lb.position.set(lx, cs[0]==='Grand Gate' ? groundY(lx, lz)+11.2 : cs[0]==='Research Hub' ? groundY(lx, lz)+9.2 : 4.6, lz); scene.add(lb);
      (window.__placeLabels = window.__placeLabels || []).push({sp:lb, name:cs[0], x:lx, z:lz});
    });
    // Skyridge — floating islands above the northern approach, bobbing gently
    var sky=regionById('skyridge');
    [[-96,-24,12.5],[84,-66,15],[18,-120,13],[-54,48,16.5],[108,36,11.5],[-132,78,14]].forEach(function(isl){
      var ig=new THREE.Group();
      var top=new THREE.Mesh(new THREE.CylinderGeometry(6.5,5.2,.9,9), ART.std(0x86b877, {rough:1, map:ART.grassTex})); top.position.y=0; ig.add(top);
      var under=new THREE.Mesh(new THREE.ConeGeometry(5.2,7,9), new THREE.MeshLambertMaterial({color:0x7d7a6d})); under.rotation.x=Math.PI; under.position.y=-3.9; ig.add(under);
      if(isl[0]%2===0){ var tt2=new THREE.Mesh(new THREE.CylinderGeometry(.22,.3,1.6,6), woodD); tt2.position.set(1.5,1.2,1); ig.add(tt2); var tc=new THREE.Mesh(new THREE.ConeGeometry(1.4,3.2,7), new THREE.MeshLambertMaterial({color:0x4d8a5f})); tc.position.set(1.5,3.4,1); ig.add(tc); }
      ig.position.set(sky.x+isl[0], isl[2], sky.z+isl[1]); ig.userData.baseY=isl[2];
      scene.add(ig); sanctuaryCrystals.push(ig);
    });
    // Azure Reach — tiny offshore islets (a tree or two is allowed here)
    var az=regionById('azure');
    [[144,-90,11],[-120,120,9],[60,138,8]].forEach(function(isl, ii){
      var disc=new THREE.Mesh(new THREE.CylinderGeometry(isl[2], isl[2]*.8, 1.1, 12), new THREE.MeshLambertMaterial({color:0x77b06a}));
      disc.position.set(az.x+isl[0], .1, az.z+isl[1]); disc.name='ground'; scene.add(disc);
      if(ii<2){ var pg=new THREE.Group(); var pt=new THREE.Mesh(new THREE.CylinderGeometry(.16,.24,2.2,6), woodD); pt.rotation.z=.18; pt.position.y=1.1; pg.add(pt); for(var lf=0; lf<4; lf++){ var fr=new THREE.Mesh(new THREE.ConeGeometry(.32,2.0,5), new THREE.MeshLambertMaterial({color:0x3f9e57})); var fa3=lf/4*Math.PI*2; fr.position.set(Math.cos(fa3)*.8, 2.5, Math.sin(fa3)*.8); fr.rotation.set(Math.sin(fa3)*.9, 0, Math.cos(fa3)*.9); pg.add(fr); } pg.position.set(az.x+isl[0]+2, .6, az.z+isl[1]-1); scene.add(pg); }
    });
    // Waterfalls — Mosslight Falls on Greenhollow's river, and Stonefall's cliff fall.
    // Batch D: the old static flat planes are now the same layered
    // sheets as the animated falls, without scroll (proof §3).
    waterfall(-279, 6, 3.0, 6.5, Math.PI/2, false, -1.05);
    var fallLab=labelSprite('Mosslight Falls', '#dff5e9', 8); fallLab.position.set(-279, groundY(-279,6)+6.4, 6); scene.add(fallLab);
    var sf=regionById('stonefall');
    waterfall(sf.x+120, sf.z+24, 3.4, 11, -Math.PI/2, false, -2.1);
    // Stonefall's cliffs — a wall of tall rock pillars along the
    // mesa's southern face, so the region reads as big tall cliffs
    // from the road, not gentle hills.
    var cliffM=new THREE.MeshLambertMaterial({color:0x8a7f6d});
    var cliffD=new THREE.MeshLambertMaterial({color:0x6e6355});
    [[-40,120,26],[30,132,32],[100,118,24],[-110,96,20],[170,90,28],[60,150,22],[-150,20,24],[-130,-50,20]].forEach(function(cf, ci3){
      var pillar=new THREE.Mesh(new THREE.CylinderGeometry(cf[2]*.62, cf[2], cf[2]*1.15, 7), ci3%2? cliffD : cliffM);
      var cx2=sf.x+cf[0], cz2=sf.z+cf[1];
      pillar.position.set(cx2, groundY(cx2,cz2)+cf[2]*.42, cz2);
      pillar.rotation.y=ci3*1.3; scene.add(pillar);
      colliders.push({x:cx2, z:cz2, r:cf[2]*.8});
    });
    // Embercrag's volcano — Ashen Crown: a broad dark cone with a
    // glowing crater, and two lava flows running down its flanks as
    // proper emissive rivers ending in the lava lake.
    var ecR=regionById('embercrag');
    var vx2=ecR.x+90, vz2=ecR.z+54, vBase=groundY(vx2, vz2);
    var vGeo=new THREE.CylinderGeometry(8.5, 30, 24, 28, 6);
    (function(){ // strata: each height band of the cone is pushed in/out, so the flanks read as layered rock shelves, not a smooth cone
      var vp=vGeo.attributes.position;
      for(var vpi=0; vpi<vp.count; vpi++){
        var vy=vp.getY(vpi), vx3=vp.getX(vpi), vz3=vp.getZ(vpi), vl=Math.hypot(vx3, vz3)||1;
        var push=1 + (Math.sin(vy*1.35)*1.15 + Math.sin(vy*.5+2)*.8)*.045 + Math.sin(Math.atan2(vz3, vx3)*5+vy)*.03;
        vp.setX(vpi, vx3*push); vp.setZ(vpi, vz3*push);
      }
      vGeo.computeVertexNormals();
    })();
    var cone=new THREE.Mesh(vGeo, ART.std(0x4a382e, {rough:.97, map:ART.rockTex, flat:true}));
    cone.position.set(vx2, vBase+10.5, vz2); scene.add(cone);
    var crater=new THREE.Mesh(new THREE.CircleGeometry(8.5, 18), new THREE.MeshLambertMaterial({color:0xff7a2c, emissive:0xa83c00}));
    crater.rotation.x=-Math.PI/2; crater.position.set(vx2, vBase+22.6, vz2); scene.add(crater);
    // A jagged crater rim you can see from the ground, and glowing
    // cracks running down the flanks from it.
    var vrim=new THREE.Mesh(new THREE.TorusGeometry(8.4, 1.0, 8, 26), cone.material);
    vrim.rotation.x=Math.PI/2; vrim.position.set(vx2, vBase+22.3, vz2); vrim.scale.set(1, 1, .72); scene.add(vrim);
    var crackM=new THREE.MeshStandardMaterial({color:0xff6a1e, roughness:.4, emissive:0xff4400, emissiveIntensity:1.5});
    for(var ci2=0; ci2<5; ci2++){
      var ca2=ci2/5*Math.PI*2+.7;
      var crack=new THREE.Mesh(new THREE.BoxGeometry(.5, 13, .18), crackM);
      crack.position.set(vx2+Math.cos(ca2)*16.5, vBase+13.5, vz2+Math.sin(ca2)*16.5);
      crack.rotation.y=-ca2+Math.PI/2; crack.rotation.x=Math.sin(ca2)*.42; crack.rotation.z=-Math.cos(ca2)*.42;
      scene.add(crack);
    }
    var smoke=new THREE.Mesh(new THREE.SphereGeometry(3.4,10,8), new THREE.MeshLambertMaterial({color:0x9a958c, transparent:true, opacity:.5}));
    smoke.position.set(vx2, vBase+27, vz2); smoke.userData.baseY=vBase+27; scene.add(smoke); sanctuaryCrystals.push(smoke);
    colliders.push({x:vx2, z:vz2, r:27});
    [[[vx2,vz2],[ecR.x+55,ecR.z+40],[ecR.x+20,ecR.z+30],[ecR.x-15,ecR.z+38]],
     [[vx2,vz2],[ecR.x+120,ecR.z+80],[ecR.x+90,ecR.z+130],[ecR.x+72,ecR.z+78]]].forEach(function(flow){
      var fv=[], fi=[];
      for(var fvi=0; fvi<flow.length; fvi++){
        var fp=flow[fvi], fq=flow[Math.min(fvi+1, flow.length-1)], fo=flow[Math.max(fvi-1, 0)];
        var fdx=fq[0]-fo[0], fdz=fq[1]-fo[1], fdl=Math.hypot(fdx, fdz)||1, fnx=-fdz/fdl*3.1, fnz=fdx/fdl*3.1; // a wider river of lava, not a painted stripe
        fv.push(fp[0]+fnx, groundY(fp[0]+fnx, fp[1]+fnz)+.09, fp[1]+fnz, fp[0]-fnx, groundY(fp[0]-fnx, fp[1]-fnz)+.09, fp[1]-fnz);
        if(fvi>0){ var fa=(fvi-1)*2; fi.push(fa, fa+1, fa+2, fa+1, fa+3, fa+2); }
      }
      var fg=new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fv, 3));
      fg.setIndex(fi); fg.computeVertexNormals();
      var fm=new THREE.Mesh(fg, new THREE.MeshStandardMaterial({color:0xd94f12, roughness:.32, emissive:0xff5a00, emissiveIntensity:1.2, side:THREE.DoubleSide}));
      scene.add(fm);
    });
    // Duskmire — bare dead trees standing in the bog (on dry ground only)
    var dm=regionById('duskmire');
    // A boardwalk over the boggiest ground by Mirelight Bog — planks
    // following the terrain from the sanctuary toward Reedhollow.
    for(var bw=0; bw<12; bw++){
      var bwx=dm.x+14+bw*4.4, bwz=dm.z-6-bw*2.6;
      var plank=new THREE.Mesh(new THREE.BoxGeometry(4.6,.22,2.6), woodM);
      plank.position.set(bwx, groundY(bwx,bwz)+.35, bwz); plank.rotation.y=.53; scene.add(plank);
    }
    [[-42,90],[66,48],[-90,-12],[36,-90],[102,102]].forEach(function(off){
      var dp=findDry(dm.x+off[0], dm.z+off[1], dm.x, dm.z);
      var dg=new THREE.Group();
      var tr=new THREE.Mesh(new THREE.CylinderGeometry(.14,.3,3.6,6), new THREE.MeshLambertMaterial({color:0x4a423a})); tr.position.y=1.8; tr.rotation.z=.09; dg.add(tr);
      var br1=new THREE.Mesh(new THREE.CylinderGeometry(.05,.09,1.7,5), tr.material); br1.position.set(.6,3.6,0); br1.rotation.z=-.8; dg.add(br1);
      var br2=new THREE.Mesh(new THREE.CylinderGeometry(.04,.07,1.3,5), tr.material); br2.position.set(-.5,3.2,.2); br2.rotation.z=.9; dg.add(br2);
      dg.position.set(dp[0], groundY(dp[0],dp[1]), dp[1]); scene.add(dg);
    });
    // Border transition zones — soft named seams where regions meet
    TRANSITIONS.forEach(function(tz){
      var lb=labelSprite(tz[0], '#d9e8cf', 7.5); lb.position.set(tz[1], groundY(tz[1],tz[2])+4.2, tz[2]); scene.add(lb);
    });
  })();

  await buildStep(32, 'Building Crosshaven…');
  // Crosshaven plaza
  var plaza=new THREE.Mesh(new THREE.CircleGeometry(114, 44), ART.std(0xd8c9a8, {rough:.95, map:ART.texRepeat(ART.stoneTex, 30, 30)}));
  plaza.rotation.x=-Math.PI/2; plaza.position.y=groundY(0,0)+.035; plaza.name='ground'; scene.add(plaza);
  if(window.EoUTerrain) plaza.material=EoUTerrain.material('pavement',0xd8c9a8,228/EoUTerrain.config.scale.pavement,228/EoUTerrain.config.scale.pavement,{boost:[1.2,1.18,1.14]});

  // Roads — from Crosshaven's EDGE (the Grand Gate shore, where the
  // bridges land) to every region. They no longer cut through the
  // city: inside Crosshaven you walk the plaza on foot.
  // Each road wears the cobble-and-packed-earth road texture (wheel
  // ruts, foot-worn centre, edges feathered to nothing), tinted per
  // region — pale sand toward Azure, ash-dark toward Embercrag,
  // snow-dusted toward Frostmere — and the strip is DRAPED over
  // groundY() segment by segment, so it climbs the Skyridge terrace
  // and the Stonefall mesa with the land instead of vanishing under
  // the hills on a flat plane.
  var roadTints={greenhollow:0xffffff, duskmire:0xd8cfe0, azure:0xf5e6c4, stonefall:0xddd6c8, stormvale:0xccd0da, embercrag:0xc4a184, skyridge:0xefe9dc, frostmere:0xf6f9fb};
  REGIONS.forEach(function(r){
    var len=Math.hypot(r.x, r.z), ux=r.x/len, uz=r.z/len;
    var segLen=len-ROAD_START;
    var geo=new THREE.PlaneGeometry(7, segLen, 1, Math.max(8, Math.round(segLen/6)));
    geo.rotateX(-Math.PI/2);
    var rm;
    if(window.EoUTerrain){
      rm=EoUTerrain.material('road',roadTints[r.id]||0xffffff,
        7/EoUTerrain.config.scale.road,segLen/EoUTerrain.config.scale.road,
        {featherU:true,boost:[1.16,1.13,1.09]});
    } else {
      var rt=ART.roadTex.clone(); rt.needsUpdate=true; rt.userData.artKey='road'; rt.anisotropy=8; rt.repeat.set(1, Math.max(1, Math.round(segLen/7)));
      rm=ART.std(roadTints[r.id]||0xffffff, {rough:1, map:rt, transparent:true});
      rm.polygonOffset=true; rm.polygonOffsetFactor=-2; rm.polygonOffsetUnits=-2;
    }
    var road=new THREE.Mesh(geo, rm);
    var mx=(ux*ROAD_START+r.x)/2, mz=(uz*ROAD_START+r.z)/2, rot=Math.atan2(-ux, -uz);
    var rp2=geo.attributes.position, cs=Math.cos(rot), sn=Math.sin(rot);
    for(var rvi=0; rvi<rp2.count; rvi++){
      var lx=rp2.getX(rvi), lz=rp2.getZ(rvi);
      var wx=mx + lx*cs + lz*sn, wz=mz - lx*sn + lz*cs;
      rp2.setY(rvi, groundY(wx, wz)+.055);
    }
    geo.computeVertexNormals();
    road.position.set(mx, 0, mz);
    road.rotation.y=rot;
    road.receiveShadow=true;
    road.name='ground'; scene.add(road);
  });

  await buildStep(42, 'Raising the sanctuaries…');
  // Sanctuaries — Crosshaven's great sanctuary + one per region
  makeSanctuary(0, 0, 0x8ad9c2, true, 'Crosshaven', 'crosshaven');
  var hubLight=new THREE.PointLight(0x8ad9c2, 1.1, 26); hubLight.position.set(0,3,0); scene.add(hubLight);
  REGIONS.forEach(function(r){ makeSanctuary(r.x, r.z, KINARI[r.kinari].color, false, r.name+' Sanctuary', r.id); });

  // Houses — Crosshaven ring + a few per region
  var wallMats=[0x8a6a4a].map(function(c){return ART.std(c, {rough:.94, map:ART.plasterTex});}); // legacy handle — house() builds its own per-cottage materials
  var roofMat=ART.std(0x6e3b2a, {rough:.88, map:ART.roofTex}); // legacy handle — house() builds its own
  var baseGeo=new THREE.BoxGeometry(4.6,3,4), roofGeo=new THREE.ConeGeometry(3.9,2.2,4), doorGeo=new THREE.BoxGeometry(.9,1.7,.1);
  var doorMat=new THREE.MeshLambertMaterial({color:0x4a2f1d});
  function house(x, z, rot, mi){
    /* A cottage, not a box with a cone on it: a rubble-stone
       foundation, plastered walls with dark timber framing,
       a shingled gable roof with a chimney, framed windows with
       warm lamplight in them, and an arched door with a step. */
    var h = new THREE.Group();
    var wallM = ART.std([0xcbb59a, 0xd8c4a2, 0xbf9f78][mi % 3], {rough:.94, map:ART.plasterTex});
    var regH = regionAt(x, z); // cottages dress for their region: snow-pale walls in Frostmere, black rock in Embercrag
    if(regH.id==='frostmere') wallM = ART.std(0xdcebf2, {rough:.8, map:ART.plasterTex});
    if(regH.id==='embercrag') wallM = ART.std(0x4a423c, {rough:.95, map:ART.barkTex});
    var foundM = ART.stoneMat(0xd8d2c6, .95);
    var timberM = ART.woodMat(0x9a7a56, .8);
    var roofM = ART.std([0xa85a44, 0x7a4a5c, 0x5c6e7a][mi % 3], {rough:.88, map:ART.roofTex});
    if(regH.id==='frostmere') roofM = ART.std(0xbcd9ea, {rough:.5, map:ART.roofTex}); // snow-dusted ice-blue shingles
    // Regional material identity (materials stage): each region's
    // cottages wear its own wall/roof substance, not just a tint.
    if(regH.id==='azure'){ wallM = ART.std(0xf2ead6, {rough:.9, map:ART.plasterTex}); roofM = ART.std(0x2e7f8a, {rough:.72, map:ART.roofTex}); }
    if(regH.id==='duskmire'){ wallM = ART.std(0x9a8fa8, {rough:.96, map:ART.plasterTex}); roofM = ART.std(0x8a7a5c, {rough:1, map:ART.thatchTex}); }
    if(regH.id==='greenhollow' && mi % 3 === 0) roofM = ART.std(0xcbb27e, {rough:1, map:ART.thatchTex});
    if(regH.id==='stonefall'){ wallM = ART.std(0xb8a88e, {rough:.96, map:ART.stoneTex}); roofM = ART.std(0x6e5a44, {rough:.92, map:ART.roofTex}); }
    if(regH.id==='stormvale') roofM = ART.std(0x3d4a63, {rough:.62, map:ART.roofTex, env:.55}); // wet slate
    if(regH.id==='skyridge'){ wallM = ART.std(0xe8e2d2, {rough:.9, map:ART.plasterTex}); roofM = ART.std(0x4a8a9a, {rough:.7, map:ART.roofTex}); }
    if(regH.id==='embercrag') roofM = ART.std(0x3a3230, {rough:.9, map:ART.rockTex});
    var found = new THREE.Mesh(new THREE.BoxGeometry(5.0, .7, 4.4), foundM); found.position.y = .3; h.add(found);
    var base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.9, 4), wallM); base.position.y = 2.05; h.add(base);
    // Timber frame: corner posts, top plate, and a cross brace each face
    [[-2.24,-1.94],[2.24,-1.94],[-2.24,1.94],[2.24,1.94]].forEach(function(cn){
      var post = new THREE.Mesh(new THREE.BoxGeometry(.3, 2.9, .3), timberM); post.position.set(cn[0], 2.05, cn[1]); h.add(post);
    });
    var plate = new THREE.Mesh(new THREE.BoxGeometry(4.75, .28, 4.15), timberM); plate.position.y = 3.55; h.add(plate);
    var sill = new THREE.Mesh(new THREE.BoxGeometry(4.75, .24, 4.15), timberM); sill.position.y = .72; h.add(sill);
    // Gabled roof: two sloped shingled slabs + gable ends + ridge + chimney
    var slabGeo = new THREE.BoxGeometry(3.1, .16, 4.7);
    var slabL = new THREE.Mesh(slabGeo, roofM); slabL.position.set(-1.25, 4.45, 0); slabL.rotation.z = .72; h.add(slabL);
    var slabR = new THREE.Mesh(slabGeo, roofM); slabR.position.set(1.25, 4.45, 0); slabR.rotation.z = -.72; h.add(slabR);
    var ridge = new THREE.Mesh(new THREE.BoxGeometry(.34, .22, 4.8), timberM); ridge.position.y = 5.45; h.add(ridge);
    [1.93, -2.09].forEach(function(gz){
      var tri = new THREE.Shape(); tri.moveTo(-2.3, 0); tri.lineTo(2.3, 0); tri.lineTo(0, 1.5); tri.closePath();
      var gable = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, {depth:.16, bevelEnabled:false}), wallM);
      gable.position.set(0, 3.55, gz); h.add(gable);
    });
    var chim = new THREE.Mesh(new THREE.BoxGeometry(.62, 1.5, .62), foundM); chim.position.set(1.15, 5.1, -.9); h.add(chim);
    var chimCap = new THREE.Mesh(new THREE.BoxGeometry(.8, .16, .8), timberM); chimCap.position.set(1.15, 5.9, -.9); h.add(chimCap);
    // Arched door with iron handle + a stone step
    var doorM = ART.woodMat(0xa8835e, .75);
    var door = new THREE.Mesh(new THREE.BoxGeometry(.95, 1.75, .1), doorM); door.position.set(-.8, 1.5, 2.03); h.add(door);
    var arch = new THREE.Mesh(new THREE.CircleGeometry(.475, 16, 0, Math.PI), doorM);
    arch.position.set(-.8, 2.375, 2.04); h.add(arch);
    var knob = new THREE.Mesh(ART.ball(.045, 8, 6), ART.std(0xd9a441, {rough:.3, metal:.85})); knob.position.set(-.45, 1.5, 2.1); h.add(knob);
    var step = new THREE.Mesh(new THREE.BoxGeometry(1.5, .18, .7), foundM); step.position.set(-.8, .68, 2.35); h.add(step);
    // Door awning + flower planters — the board reference's cottage
    // dressing: a sloped matte-cloth awning over the door (coral,
    // red and teal in rotation) and a dressed-stone planter with a
    // plush shrub flanking the step on both sides.
    var awnM = ART.std([0xd96f4a, 0xb8432c, 0x2e6b6e][mi % 3], {rough:.92, map:ART.fabricTex});
    var awn = new THREE.Mesh(new THREE.BoxGeometry(1.8, .07, 1.0), awnM); awn.position.set(-.8, 2.78, 2.42); awn.rotation.x = .42; h.add(awn);
    var shrubCM = (regH.id==='frostmere') ? 0x9fc4ae : (regH.id==='embercrag' ? 0x66713c : 0x4d8a4f);
    var shrubM2 = ART.std(shrubCM, {rough:.95, map:ART.leafTex});
    [-2.05, .5].forEach(function(px2){
      var pbox = new THREE.Mesh(new THREE.BoxGeometry(.95, .42, .55), foundM); pbox.position.set(px2, .82, 2.28); h.add(pbox);
      var shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(.44, 1), shrubM2); shrub.position.set(px2, 1.22, 2.28); shrub.scale.y = .78; h.add(shrub);
    });
    // Windows: timber frames, cross muntins, warm lamplight panes —
    // reflective blue-tinted glass by day (board reference)
    var paneM = ART.std(0xa9c8e2, {rough:.16, metal:.3, emissive:0xa86f14, emissiveIntensity:.04});
    (window.__winMats=window.__winMats||[]).push(paneM);
    function window_(wx, wz, ry){
      var wg = new THREE.Group();
      var fr = new THREE.Mesh(new THREE.BoxGeometry(.86, 1.0, .08), timberM); wg.add(fr);
      var pane = new THREE.Mesh(new THREE.BoxGeometry(.68, .82, .1), paneM); wg.add(pane);
      var mullV = new THREE.Mesh(new THREE.BoxGeometry(.07, .84, .12), timberM); wg.add(mullV);
      var mullH = new THREE.Mesh(new THREE.BoxGeometry(.7, .07, .12), timberM); wg.add(mullH);
      var sillW = new THREE.Mesh(new THREE.BoxGeometry(1.0, .1, .18), timberM); sillW.position.y = -.56; wg.add(sillW);
      wg.position.set(wx, 2.25, wz); wg.rotation.y = ry; h.add(wg);
    }
    window_(1.05, 2.03, 0); window_(-1.55, -2.03, Math.PI); window_(2.33, .4, Math.PI/2); window_(-2.33, -.6, -Math.PI/2);
    /* V3 cottage dressing: shutters + flower box on the front
       window, a woodpile by the side wall, stepping stones to the
       door, hanging lantern by the awning */
    [-.52,.52].forEach(function(sx){
      var shut=new THREE.Mesh(new THREE.BoxGeometry(.34,.95,.06),awnM);
      shut.position.set(1.05+sx,2.25,2.06); h.add(shut);
    });
    var fbox=new THREE.Mesh(new THREE.BoxGeometry(1.0,.22,.3),timberM); fbox.position.set(1.05,1.62,2.14); h.add(fbox);
    [-.32,0,.32].forEach(function(fx2,fi3){
      var fl=new THREE.Mesh(new THREE.IcosahedronGeometry(.13,0),
        ART.std([0xe2703a,0xf2c14e,0xe2547a][fi3%3],{rough:.7}));
      fl.position.set(1.05+fx2,1.82,2.16); h.add(fl);
    });
    for(var lg=0;lg<6;lg++){
      var log=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,1.15,7),timberM);
      log.rotation.x=Math.PI/2;
      log.position.set(2.62,.32+Math.floor(lg/3)*.27,-1.15+(lg%3)*.3); h.add(log);
    }
    [[-.8,3.15],[-.72,3.95],[-.84,4.75]].forEach(function(sp3){
      var stone2=new THREE.Mesh(new THREE.CylinderGeometry(.42,.48,.1,9),foundM);
      stone2.position.set(sp3[0],.1,sp3[1]); h.add(stone2);
    });
    var hlant=new THREE.Mesh(new THREE.BoxGeometry(.24,.34,.24),
      ART.std(0xffd98a,{rough:.4,emissive:0xa86f14,emissiveIntensity:.9}));
    hlant.position.set(.15,2.45,2.42); h.add(hlant);
    archTag(h);
    h.position.set(x, groundY(x, z) - .12, z); h.rotation.y = rot; scene.add(h);
    /* V2.5.0: Blender cottage swaps into this group (house-v4.js);
       procedural cottage above is the fallback. */
    (window.__houseSpots = window.__houseSpots || []).push(
      {group:h, region:regH.id, mi:mi, scale:0.84, kind:'cottage'});
    colliders.push({x:x, z:z, r:3.76, obb:true, hw:2.71, hd:2.54, ry:rot, kind:'cottage'});
    [[-1.72,3.04],[-0.12,3.04]].forEach(function(pp){ /* porch posts */
      colliders.push({x:x+pp[0]*Math.cos(rot)+pp[1]*Math.sin(rot),
                      z:z-pp[0]*Math.sin(rot)+pp[1]*Math.cos(rot), r:.18, kind:'porch'});
    });
    addSolid(x, z, 3.54, 'cottage');
    (window.__housePts = window.__housePts || []).push([x, z]);
  }

  // Crosshaven houses sit in the wedges BETWEEN the eight gate roads
  // (the Residential District side of the plaza) — never on a road or
  // a gate approach, never in a canal, and clear of the citadel, the
  // Great Sanctuary and the named facilities. The old ring placement
  // dropped houses straight onto the diagonal roads.
  // V2.4.0: cottages stand in adjacent rows facing the market
  // square, cross street and main street (town plan slots), not
  // scattered in wedges/rings. Wild cottages keep their spots but
  // must clear town plans and every solid already placed.
  ensureSolids();
  (function crosshavenHouses(){
    townPlan('crosshaven').cottages.forEach(function(c,i){ house(c.x, c.z, c.ry, i); });
  })();
  REGIONS.forEach(function(r, ri){
    for(var hj=0; hj<3; hj++){
      var a=(hj/3)*Math.PI*2 + ri*.8 + .9, rr=72+hj*15, hx=0, hz=0, placedH=false;
      for(var attempt=0; attempt<24 && !placedH; attempt++){
        hx=r.x+Math.cos(a)*rr; hz=r.z+Math.sin(a)*rr;
        if(!isWet(hx, hz, 2.5) && distToRoad(hx, hz)>=8.5 && !inTownPlan(hx,hz,4) && solidClear(hx,hz,3.2)){ placedH=true; }
        else a+=.55;
      }
      if(!placedH){ var hd=findDry(hx, hz, r.x, r.z); hx=hd[0]; hz=hd[1]; }
      house(hx, hz, -a, ri+hj);
    }
    townPlan(r.id).cottages.forEach(function(c,tj){ house(c.x, c.z, c.ry, ri*3+tj+1); });
  });

  await buildStep(52, 'Planting the forests…');
  // Decorative forest & rocks — instanced for performance. The
  // forest is deliberately dense (2,500 trees): with the continent
  // 3× bigger, thick woodland belts break up the long sightlines so
  // you can never see clear across the map — there is always a
  // treeline, a hill or haze between you and the far side.
  var dummy=new THREE.Object3D();
  var NT=2500;
  var tmpC=new THREE.Color();
  var forestList=[];
  var placed=0, guard=0;
  while(placed<NT && guard<NT*30){
    guard++;
    var p=scatterPos(120, WORLD_R-24); if(!p) continue;
    if(!solidClear(p[0],p[1],1.5)) continue; // trunks never intersect each other/houses/rocks
    addSolid(p[0],p[1],1.5,'tree');
    (window.__treePts=window.__treePts||[]).push(p);
    forestList.push({x:p[0], z:p[1], sc:.85+Math.random()*.95});
    placed++;
  }
  plantTrees(forestList);
  var NR=460;
  var rockMatV=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.96, flatShading:true}); rockMatV.envMapIntensity=.3; rockMatV.userData.envBase=.3;
  var rockIMs=[0,1,2].map(function(v){ var m=new THREE.InstancedMesh(vegRockGeometry(v), rockMatV, NR); m.castShadow=true; m.receiveShadow=true; m.name='veg-rocks-'+v; return m; });
  var rockCounts=[0,0,0];
  var rp=0; guard=0;
  while(rp<NR && guard<NR*30){
    guard++;
    var p2=scatterPos(120, WORLD_R-24); if(!p2) continue;
    if(!solidClear(p2[0],p2[1],1.2)) continue;
    addSolid(p2[0],p2[1],1.2,'rock');
    (window.__rockPts=window.__rockPts||[]).push(p2);
    var s2=.6+Math.random()*1.1;
    colliders.push({x:p2[0],z:p2[1],r:0.8*s2+0.15,kind:'rock'});
    dummy.position.set(p2[0],groundY(p2[0],p2[1])+.35*s2,p2[1]); dummy.scale.set(s2,s2,s2); dummy.rotation.set(Math.random(),Math.random()*3,Math.random()); dummy.updateMatrix();
    rockIMs[rp%3].setMatrixAt(rockCounts[rp%3]++, dummy.matrix);
    tmpC.setHex([0x8f867a,0x9a8a74,0x7d7468,0xa89a84][rp%4]).offsetHSL(0,0,(Math.random()-.5)*.05); rockIMs[rp%3].setColorAt(rockCounts[rp%3]-1, tmpC);
    rp++;
  }
  rockIMs.forEach(function(m,i){ m.count=rockCounts[i]; scene.add(m); });

  // Grass — thousands of small tufts so the ground reads as living
  // meadow, not a painted disc: varied greens everywhere, brightest in
  // Greenhollow, kept off the roads, the plaza and the water.
  var NG=6000;
  var grassIM=new THREE.InstancedMesh(vegGrassGeometry(), vegGroundMaterial(), NG); grassIM.name='veg-grass';
  var gp2=0; guard=0;
  var gA=new THREE.Color(0x69b455), gB=new THREE.Color(0x3f7a3a);
  while(gp2<NG && guard<NG*24){
    guard++;
    var gp3=scatterPos(110, WORLD_R-30); if(!gp3) continue;
    (window.__grassPts=window.__grassPts||[]).push(gp3);
    var gy3=groundY(gp3[0], gp3[1]); if(gy3<.25) continue;
    var gs=.8+Math.random()*1.1;
    dummy.position.set(gp3[0], gy3-.03, gp3[1]); dummy.scale.set(gs,gs,gs); dummy.rotation.set((Math.random()-.5)*.25, Math.random()*3, (Math.random()-.5)*.25); dummy.updateMatrix();
    grassIM.setMatrixAt(gp2, dummy.matrix);
    tmpC.copy(gB).lerp(gA, Math.random());
    if(Math.hypot(gp3[0]+450, gp3[1]-30)<255) tmpC.lerp(new THREE.Color(0x86cc62), .35);
    grassIM.setColorAt(gp2, tmpC);
    gp2++;
  }
  grassIM.count=gp2; scene.add(grassIM); VEG_DENSITY_IMS.push({im:grassIM, full:gp2});
  // Meadow flowers dotted through Greenhollow
  var NF=340;
  var flowerIM=new THREE.InstancedMesh(vegFlowerGeometry(), vegGroundMaterial(), NF); flowerIM.name='veg-flowers-gh';
  var fCols=[new THREE.Color(0xffffff), new THREE.Color(0xf2c96b), new THREE.Color(0xc99ae0), new THREE.Color(0xf29ac0)];
  for(var fi=0; fi<NF; fi++){
    var fa=Math.random()*Math.PI*2, fr2=Math.sqrt(Math.random())*234;
    var fx=-450+Math.cos(fa)*fr2, fz=30+Math.sin(fa)*fr2;
    for(var ftry=0;ftry<8&&(distToRoad(fx,fz)<4||isWet(fx,fz,2.5)||inTownPlan(fx,fz,1));ftry++){
      fa+=.7; fx=-450+Math.cos(fa)*fr2; fz=30+Math.sin(fa)*fr2;
    }
    if(distToRoad(fx,fz)<4 || isWet(fx,fz,2.5)){ var fd=findDry(fx,fz,-450,30); fx=fd[0]; fz=fd[1]; }
    (window.__flowerPts=window.__flowerPts||[]).push([fx,fz]);
    var fs=.7+Math.random()*.9;
    dummy.position.set(fx, groundY(fx,fz)-.02, fz); dummy.scale.set(fs,fs,fs); dummy.rotation.set(0,0,0); dummy.updateMatrix();
    flowerIM.setMatrixAt(fi, dummy.matrix);
    flowerIM.setColorAt(fi, fCols[fi%4]);
  }
  scene.add(flowerIM); VEG_DENSITY_IMS.push({im:flowerIM, full:NF});

  await buildStep(64, 'Marking gather groves…');
  // Interactive gather nodes. The decorative forest is instanced and
  // inert, so every gatherable tree/rock is MARKED — a gold ring at its
  // base and a floating name ("Meadow Oak · Chop") — so players can
  // always tell a usable node from scenery.
  var trunkGeo=new THREE.CylinderGeometry(.26,.46,2.6,8), crownGeo=new THREE.IcosahedronGeometry(1.55,1);
  var trunkMat=ART.std(0xffffff, {rough:.95, map:ART.barkTex});
  var leafMats=[0x2f6b35,0x3a7d3f,0x2a5c46].map(function(c){return ART.std(c, {rough:.92, map:ART.leafTex, flat:true});});
  var rockGeo=new THREE.DodecahedronGeometry(.95), rockMat=ART.stoneMat(0x9c9081, .95);
  function gatherLabel(text){
    var c=document.createElement('canvas'); c.width=256; c.height=56;
    var g=c.getContext('2d'); g.font='bold 25px sans-serif'; g.textAlign='center';
    g.shadowColor='rgba(0,0,0,.9)'; g.shadowBlur=6; g.fillStyle='#ffe9a3'; g.fillText(text,128,37);
    var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c), transparent:true, depthWrite:false}));
    sp.scale.set(5.6, 1.22, 1);
    sp.userData.labelBase={w:5.6, h:1.22};
    LABEL_SPRITES.push(sp);
    return sp;
  }
  function addGatherMarker(mesh, type, label){
    var ring=new THREE.Mesh(new THREE.TorusGeometry(type==='tree'?1.05:.95, .07, 8, 22), new THREE.MeshLambertMaterial({color:0xf2c96b, emissive:0x7a5516}));
    ring.rotation.x=Math.PI/2; ring.position.y=(type==='tree' ? .14 : -.33); mesh.add(ring);
    var lab=gatherLabel((label||(type==='tree'?'Tree':'Rock'))+(type==='tree'?' · Chop':' · Mine'));
    lab.position.y=(type==='tree' ? 7.1 : 1.9); mesh.add(lab);
  }
  function makeTreeNode(x, z, label, road){
    var t=new THREE.Group();
    var regId=regionAt(x,z).id, typeId=VEG_TREE_TYPES[regId]?regId:'greenhollow';
    var gk=typeId+':'+(Math.abs(Math.round(x+z))%3);
    if(!_vegTreeGeos[gk]) _vegTreeGeos[gk]=vegTreeGeometry(typeId, Math.abs(Math.round(x+z))%3);
    var treeMesh=new THREE.Mesh(_vegTreeGeos[gk], vegTreeMaterial());
    treeMesh.scale.set(1.12,1.12,1.12); treeMesh.position.y=-.2; treeMesh.castShadow=true;
    t.add(treeMesh);
    t.position.set(x, groundY(x, z), z); scene.add(t);
    addGatherMarker(t, 'tree', label);
    gatherNodes.push({mesh:t, x:x, z:z, hp:3, type:'tree', road:!!road, label:label});
    colliders.push({x:x, z:z, r:.7, kind:'gather'}); addSolid(x,z,1.5,'gather');
  }
  function makeRockNode(x, z, label, road, bonus){
    var rk=new THREE.Mesh(rockGeo, rockMat); rk.position.set(x, groundY(x, z)+.45, z); scene.add(rk);
    addGatherMarker(rk, 'rock', label);
    gatherNodes.push({mesh:rk, x:x, z:z, hp:3, type:'rock', road:!!road, label:label, bonus:bonus||null});
    colliders.push({x:x, z:z, r:1, kind:'gather'}); addSolid(x,z,1.3,'gather');
  }
  // A generous spread in every region — 6 trees + 4 rocks each
  REGIONS.forEach(function(r){
    var placedN=0, triesN=0;
    while(placedN<10 && triesN<48){
      triesN++;
      var a=Math.random()*Math.PI*2, rr=54+Math.random()*132;
      var x=r.x+Math.cos(a)*rr, z=r.z+Math.sin(a)*rr;
      if(distToRoad(x,z)<5) continue;
      if(isWet(x,z,3.5)) continue;
      if(inTownPlan(x,z,2)||!solidClear(x,z,1.5)) continue;
      if(placedN<6) makeTreeNode(x, z, TREE_NAMES[r.id], false);
      else makeRockNode(x, z, ROCK_NAMES[r.id], false, (r.id==='embercrag'||r.id==='skyridge')?'essence':null);
      placedN++;
    }
  });
  // Starter grove — guaranteed wood & stone within a few steps of the
  // Meadow Trail spawn, so the very first quest can always be done.
  function gatherSpot(x,z){
    if(!inTownPlan(x,z,1)&&solidClear(x,z,1.5)&&!isWet(x,z,2)) return [x,z];
    for(var rr=3;rr<=30;rr+=3) for(var ai=0;ai<12;ai++){
      var a=ai/12*Math.PI*2, nx=x+Math.cos(a)*rr, nz=z+Math.sin(a)*rr;
      if(!inTownPlan(nx,nz,1)&&solidClear(nx,nz,1.5)&&!isWet(nx,nz,2)&&distToRoad(nx,nz)>=5) return [nx,nz];
    }
    return [x,z];
  }
  [[-408,96,'tree'],[-447,102,'tree'],[-387,123,'tree'],[-468,135,'tree'],
   [-444,132,'rock'],[-390,93,'rock'],[-459,90,'rock']].forEach(function(gd){
    var gp=gatherSpot(gd[0],gd[1]);
    if(gd[2]==='tree') makeTreeNode(gp[0],gp[1],'Meadow Oak',false);
    else makeRockNode(gp[0],gp[1],'Field Stone',false,null);
  });

  await buildStep(74, 'Stocking the roads…');
  // ---- Road content: a named landmark, roadside gathering, wild Kinari and roaming shades on every road ----
  REGIONS.forEach(function(r){
    var len=Math.hypot(r.x, r.z), ux=r.x/len, uz=r.z/len, px=-uz, pz=ux;
    function rp(t, off){ return [ux*len*t + px*off, uz*len*t + pz*off]; }
    // Named landmark beside the road's midpoint (never in water)
    var lp=rp(.52, 10);
    if(isWet(lp[0], lp[1], 3)){ var lp2=rp(.52, -10); if(!isWet(lp2[0], lp2[1], 3)) lp=lp2; else lp=findDry(lp[0], lp[1], ux*len*.52, uz*len*.52); }
    lp=offMoat(lp[0], lp[1]); // beside the road, on a shore — never in the moat
    if(isWet(lp[0], lp[1], 2)) lp=findDry(lp[0], lp[1], ux*len*.52, uz*len*.52);
    var lg=new THREE.Group();
    var pilGeo=new THREE.BoxGeometry(.9,4.6,.9), pilMat=ART.stoneMat(0xb8ab90, .95);
    var p1=new THREE.Mesh(pilGeo, pilMat); p1.position.set(-1.8,2.3,0); lg.add(p1);
    var p2=new THREE.Mesh(pilGeo, pilMat); p2.position.set(1.8,2.3,0); lg.add(p2);
    var lintel=new THREE.Mesh(new THREE.BoxGeometry(4.6,.8,.9), pilMat); lintel.position.y=4.9; lg.add(lintel);
    // Depth and stonework: a second beam behind the first, pillar
    // bases and capstones, and moss hanging off the join — the arch
    // is a built thing standing on the ground, not a flat frame.
    var beam2=new THREE.Mesh(new THREE.BoxGeometry(4.6,.8,.9), pilMat); beam2.position.set(0,4.9,1.0); lg.add(beam2);
    [-1.8,1.8].forEach(function(px){ var bs=new THREE.Mesh(new THREE.BoxGeometry(1.5,.7,1.9), pilMat); bs.position.set(px,.35,.45); lg.add(bs); var cp2=new THREE.Mesh(new THREE.BoxGeometry(1.3,.45,1.9), pilMat); cp2.position.set(px,4.72,.45); lg.add(cp2); });
    var vine2=new THREE.Mesh(new THREE.ConeGeometry(.3,1.7,6), new THREE.MeshLambertMaterial({color:0x4d7a44})); vine2.position.set(-1.75,3.7,.55); vine2.rotation.x=Math.PI; lg.add(vine2);
    var vine3=vine2.clone(); vine3.position.set(1.9,3.9,.5); lg.add(vine3);
    var lc=new THREE.Mesh(new THREE.OctahedronGeometry(.5), new THREE.MeshLambertMaterial({color:KINARI[r.kinari].color, emissive:KINARI[r.kinari].color}));
    lc.position.y=3.4; lc.userData.baseY=3.4; lg.add(lc); sanctuaryCrystals.push(lc);
    var llab=labelSprite(LANDMARKS[r.id], '#ffe9a3', 10); llab.position.y=6.6; lg.add(llab);
    lg.position.set(lp[0],groundY(lp[0],lp[1]),lp[1]); lg.rotation.y=Math.atan2(ux,uz);
    scene.add(lg); landmarks.push({x:lp[0], z:lp[1], name:LANDMARKS[r.id], region:r.id});
    colliders.push({x:lp[0], z:lp[1], r:2.6, kind:'landmark'}); addSolid(lp[0],lp[1],2.8,'landmark');
    // Roadside gather nodes, flavoured for the region (kept out of water)
    [[.28,-6.5,'tree'],[.46,6.5,'rock'],[.63,-7,'rock'],[.82,6.5,'tree']].forEach(function(spec){
      var gp=rp(spec[0], spec[1]);
      if(isWet(gp[0], gp[1], 2)){ var alt=rp(spec[0], -spec[1]); gp = isWet(alt[0], alt[1], 2) ? findDry(gp[0], gp[1], ux*len*spec[0], uz*len*spec[0]) : alt; }
      gp=offMoat(gp[0], gp[1]);
      if(isWet(gp[0], gp[1], 2)) gp=findDry(gp[0], gp[1], ux*len*spec[0], uz*len*spec[0]);
      // V2.4.0: never inside a town plan or another solid — slide along the road
      for(var sh=0;sh<8&&(inTownPlan(gp[0],gp[1],1)||!solidClear(gp[0],gp[1],1.5));sh++){
        gp=rp(spec[0]+(sh+1)*0.025*(sh%2? -1:1), spec[1]);
        gp=offMoat(gp[0],gp[1]);
      }
      if(spec[2]==='tree') makeTreeNode(gp[0], gp[1], TREE_NAMES[r.id], true);
      else makeRockNode(gp[0], gp[1], ROCK_NAMES[r.id], true, (r.id==='embercrag'||r.id==='skyridge')?'essence':null);
    });
    // Wild Kinari roaming the road — FOUR per road now, so every stretch
    // holds several of the region's species and duplicates are there to
    // be bonded. Each one respawns ~20s after it leaves through a portal.
    [[.24,7],[.44,-7],[.64,7],[.84,-7]].forEach(function(spec, slot){
      // Two species share every road now: the starter Kinari takes
      // slots 0 and 2, the region's second species slots 1 and 3 —
      // same dry-land placement rules for both.
      var sp2 = (typeof wildSpeciesForSlot==='function') ? wildSpeciesForSlot(r, slot + (r.id.length*3)) : r.kinari;
      var wp=rp(spec[0], spec[1]);
      if(isWet(wp[0], wp[1], 2)){ var alt2=rp(spec[0], -spec[1]); wp = isWet(alt2[0], alt2[1], 2) ? findDry(wp[0], wp[1], ux*len*spec[0], uz*len*spec[0]) : alt2; }
      wp=offMoat(wp[0], wp[1]); // road Kinari anchor on a shore, never in the moat
      if(isWet(wp[0], wp[1], 2)) wp=findDry(wp[0], wp[1], ux*len*spec[0], uz*len*spec[0]);
      var wm=makeKinariMesh(KINARI[sp2], true); wm.position.set(wp[0],0,wp[1]); wm.scale.set(.85,.85,.85);
      var wl=labelSprite('Wild '+KINARI[sp2].name, KINARI[sp2].css, 5.5); wl.position.y=1.9; wm.add(wl);
      var ring=new THREE.Mesh(new THREE.TorusGeometry(.62,.06,8,20), new THREE.MeshLambertMaterial({color:0xf2c96b, emissive:0x6b4a00}));
      ring.rotation.x=Math.PI/2; ring.position.y=.12; ring.visible=false; wm.add(ring);
      scene.add(wm);
      wildKinari.push({mesh:wm, ring:ring, species:sp2, region:r.id, ax:wp[0], az:wp[1], x:wp[0], z:wp[1], phase:Math.random()*6, respawnAt:0});
    });
    // Wild Kinari roaming the region itself — two more per region
    [[102,.7],[132,2.6]].forEach(function(spec, slot){
      // One of the region's starter species, one of its second species
      var sp3 = (typeof wildSpeciesForSlot==='function') ? wildSpeciesForSlot(r, slot + 4 + (r.id.length*5)) : r.kinari;
      var wx=r.x+Math.cos(spec[1])*spec[0], wz=r.z+Math.sin(spec[1])*spec[0];
      if(isWet(wx, wz, 2) || distToRoad(wx, wz)<5){ var dry=findDry(wx, wz, r.x, r.z); wx=dry[0]; wz=dry[1]; }
      var wm2=makeKinariMesh(KINARI[sp3], true); wm2.position.set(wx,0,wz); wm2.scale.set(.85,.85,.85);
      var wl2=labelSprite('Wild '+KINARI[sp3].name, KINARI[sp3].css, 5.5); wl2.position.y=1.9; wm2.add(wl2);
      var ring2=new THREE.Mesh(new THREE.TorusGeometry(.62,.06,8,20), new THREE.MeshLambertMaterial({color:0xf2c96b, emissive:0x6b4a00}));
      ring2.rotation.x=Math.PI/2; ring2.position.y=.12; ring2.visible=false; wm2.add(ring2);
      scene.add(wm2);
      wildKinari.push({mesh:wm2, ring:ring2, species:sp3, region:r.id, ax:wx, az:wz, x:wx, z:wz, phase:Math.random()*6, respawnAt:0});
    });
    // Roaming Hollow shades on the road (kept on dry road)
    [[.56,3],[.87,-3]].forEach(function(spec){
      var sp=rp(spec[0], spec[1]);
      if(isWet(sp[0], sp[1], 1)){ var dsp=findDry(sp[0], sp[1], ux*len*spec[0], uz*len*spec[0]); sp=dsp; }
      var rsh=makeShade(r); rsh.position.set(sp[0],0,sp[1]);
      rsh.userData.anchor={x:sp[0], z:sp[1]}; rsh.userData.road=true;
      scene.add(rsh); shades.push(rsh);
    });
  });

  await buildStep(84, 'Dressing the wilds…');
  // ---- Set dressing: fences, road lanterns, bushes, wildflower
  // meadows and per-region props. Every placement is dry-checked —
  // nothing decorative stands in water either. ----
  (function buildDressing(){
    var dummy2=new THREE.Object3D();
    // Fences: post-and-rail runs BESIDE the roads — every run parallel
    // to its road, set a few paces off the road's edge, at random
    // intervals along it, on a random side. No more fences scattered
    // at random angles across the land. The moat/bridge span (radius
    // shore (past radius ~252) onward, so no fence stands in the moat,
    // and runs stop short of each region heart.
    var runs=[];
    REGIONS.forEach(function(r){
      var lenR=Math.hypot(r.x, r.z); if(!lenR) return;
      var uxR=r.x/lenR, uzR=r.z/lenR;         // road direction
      var pxR=-uzR, pzR=uxR;                  // sideways, off the road
      var angR=Math.atan2(-uzR, uxR);         // run direction = road direction
      var pos=258+Math.random()*30;
      while(pos < lenR-78){
        var runLen=8+Math.random()*8;
        var side=(Math.random()<.5? -1: 1), off=6.8+Math.random()*1.6;
        runs.push({x:uxR*pos+pxR*side*off, z:uzR*pos+pzR*side*off, ang:angR, len:runLen});
        pos += runLen + 10 + Math.random()*18; // random gaps between runs
      }
    });
    var dryRuns=[];
    runs.forEach(function(rn){
      var mx2=rn.x+Math.cos(rn.ang)*rn.len/2, mz2=rn.z-Math.sin(rn.ang)*rn.len/2;
      if(isWet(rn.x, rn.z, 1) || isWet(mx2, mz2, 1)) return;
      if(Math.hypot(rn.x, rn.z)>954) return;
      dryRuns.push(rn);
    });
    var postIM=new THREE.InstancedMesh(new THREE.BoxGeometry(.22,1.15,.22), ART.woodMat(0xb08a5c, .85), Math.max(1,dryRuns.length*9));
    var railIM=new THREE.InstancedMesh(new THREE.BoxGeometry(2.3,.14,.1), ART.woodMat(0xc49a68, .85), Math.max(1,dryRuns.length*16));
    window.__fenceRuns=dryRuns.length;
    var pi2=0, rai=0;
    window.__fencePts=[];
    dryRuns.forEach(function(rn){
      var dx2=Math.cos(rn.ang), dz2=-Math.sin(rn.ang), n=Math.floor(rn.len/2.2);
      var prevPost=null;
      for(var s3=0; s3<=n; s3++){
        var px3=rn.x+dx2*s3*2.2, pz3=rn.z+dz2*s3*2.2;
        // V2.4.0: no fence post inside a tree/rock/house/town plan
        if(isWet(px3,pz3,1)||inTownPlan(px3,pz3,1)||!solidClear(px3,pz3,0.6)){ prevPost=null; continue; }
        dummy2.position.set(px3, groundY(px3,pz3)+.55, pz3); dummy2.rotation.set(0, rn.ang, 0); dummy2.scale.set(1,1,1); dummy2.updateMatrix();
        if(pi2<postIM.count) postIM.setMatrixAt(pi2++, dummy2.matrix);
        window.__fencePts.push([px3,pz3]);
        addSolid(px3,pz3,0.6,'fence');
        if(prevPost){
          // segment collider: the rails block movement, not just posts
          colliders.push({x:prevPost[0],z:prevPost[1],x2:px3,z2:pz3,r:0.32,seg:true,kind:'fence'});
          for(var lvl=0; lvl<2; lvl++){
            var rx3=(prevPost[0]+px3)/2, rz3=(prevPost[1]+pz3)/2;
            dummy2.position.set(rx3, groundY(rx3,rz3)+(.42+lvl*.42), rz3); dummy2.updateMatrix();
            if(rai<railIM.count) railIM.setMatrixAt(rai++, dummy2.matrix);
          }
        }
        prevPost=[px3,pz3];
      }
    });
    postIM.count=pi2; railIM.count=rai; postIM.castShadow=true; railIM.castShadow=true;
    scene.add(postIM); scene.add(railIM);
    window.__fenceCount=pi2;
    // Road lanterns: a post + warm glowing orb every ~55 units along
    // each road, alternating sides, flipped if a side is wet.
    var lampIM=new THREE.InstancedMesh(new THREE.CylinderGeometry(.09,.12,2.6,6), new THREE.MeshLambertMaterial({color:0x3d3227}), 40);
    var orbIM=new THREE.InstancedMesh(new THREE.SphereGeometry(.26,10,8), new THREE.MeshLambertMaterial({color:0xffd98a, emissive:0xa86f14}), 40);
    var li2=0;
    REGIONS.forEach(function(r){
      var len2=Math.hypot(r.x, r.z), ux2=r.x/len2, uz2=r.z/len2, px4=-uz2, pz4=ux2;
      [.18,.4,.62,.84].forEach(function(tt, idx){
        var side=(idx%2===0? 5.4 : -5.4);
        var lx=ux2*len2*tt+px4*side, lz=uz2*len2*tt+pz4*side;
        if(isWet(lx,lz,1.5)){ lx=ux2*len2*tt-px4*side; lz=uz2*len2*tt-pz4*side; }
        if(isWet(lx,lz,1.5) || li2>=40) return;
        if(inTownPlan(lx,lz,1)||!solidClear(lx,lz,0.6)) return;
        addSolid(lx,lz,0.6,'lamp'); colliders.push({x:lx,z:lz,r:0.32,kind:'lamp'});
        dummy2.rotation.set(0,0,0); dummy2.scale.set(1,1,1);
        dummy2.position.set(lx, groundY(lx,lz)+1.3, lz); dummy2.updateMatrix(); lampIM.setMatrixAt(li2, dummy2.matrix);
        dummy2.position.set(lx, groundY(lx,lz)+2.75, lz); dummy2.updateMatrix(); orbIM.setMatrixAt(li2, dummy2.matrix);
        li2++;
      });
    });
    lampIM.count=li2; orbIM.count=li2; scene.add(lampIM); scene.add(orbIM);
    // Bushes — soft green mounds scattered on dry wild land
    var bushIMs=[0,1].map(function(v){ var m=new THREE.InstancedMesh(vegBushGeometry(v), vegGroundMaterial(), 620); m.name='veg-bush-'+v; return m; }); var bushCounts=[0,0];
    var bi2=0, bg2=0, bA=new THREE.Color(0x4d8a44), bB=new THREE.Color(0x2f6b35), tmpB=new THREE.Color();
    while(bi2<620 && bg2<620*24){
      bg2++;
      var bp=scatterPos(114, WORLD_R-36); if(!bp) continue;
      (window.__bushPts=window.__bushPts||[]).push(bp);
      var bs2=.7+Math.random()*1.2;
      dummy2.position.set(bp[0], groundY(bp[0],bp[1])-.05, bp[1]); dummy2.scale.set(bs2, bs2, bs2); dummy2.rotation.set(0, Math.random()*3, 0); dummy2.updateMatrix();
      bushIMs[bi2%2].setMatrixAt(bushCounts[bi2%2]++, dummy2.matrix);
      tmpB.copy(bB).lerp(bA, Math.random()); bushIMs[bi2%2].setColorAt(bushCounts[bi2%2]-1, new THREE.Color(0xffffff).lerp(tmpB,.35));
      bi2++;
    }
    bushIMs.forEach(function(m,i){ m.count=bushCounts[i]; m.castShadow=true; scene.add(m); VEG_DENSITY_IMS.push({im:m, full:bushCounts[i]}); });
    // Batch D: painted flower cards + a few leaf cards on the bushes,
    // replacing the pastel-ball flower read (proof §1). Bush points
    // were collected in window.__bushPts in placement order.
    if(window.LivingWorld && window.__bushPts && window.__bushPts.length){
      var bmats=lwCardMats(), bdummy=new THREE.Object3D(), btmp=new THREE.Color();
      var bLeaf=[], bFlower=[];
      window.__bushPts.forEach(function(bp, bi){
        var brnd=vegRng(9100+bi*57), bgy=groundY(bp[0],bp[1]), bs=.7+((bi*29)%13)/13*1.0;
        for(var bk=0; bk<5; bk++){
          var bth=brnd()*Math.PI*2, bph=Math.acos(2*brnd()-1);
          bLeaf.push({x:bp[0]+Math.sin(bph)*Math.cos(bth)*.78*bs, y:bgy+.45*bs+Math.cos(bph)*.5*bs, z:bp[1]+Math.sin(bph)*Math.sin(bth)*.78*bs,
            rx:(brnd()-.5)*.9, ry:brnd()*6.28, rz:(brnd()-.5)*.9, s:.62*bs*(0.8+brnd()*.5), tint:.85+brnd()*.3});
        }
        for(var bf=0; bf<3; bf++){
          var bfa=brnd()*Math.PI*2;
          bFlower.push({x:bp[0]+Math.cos(bfa)*.8*bs, y:bgy+(.55+brnd()*.45)*bs, z:bp[1]+Math.sin(bfa)*.8*bs,
            rx:-.3, ry:brnd()*6.28, rz:0, s:1.05*bs, tint:1});
        }
      });
      function bemit(items, geo, mat, name){
        if(!items.length) return 0;
        var im=new THREE.InstancedMesh(geo, mat, items.length);
        items.forEach(function(cd, i){
          bdummy.position.set(cd.x, cd.y, cd.z); bdummy.rotation.set(cd.rx, cd.ry, cd.rz);
          bdummy.scale.set(cd.s, cd.s, cd.s); bdummy.updateMatrix(); im.setMatrixAt(i, bdummy.matrix);
          btmp.setHSL(.29, .2, .5*cd.tint+.28); im.setColorAt(i, btmp);
        });
        im.name=name; if(im.computeBoundingSphere) im.computeBoundingSphere();
        scene.add(im); VEG_DENSITY_IMS.push({im:im, full:items.length});
        return items.length;
      }
      var bLeafN=bemit(bLeaf, new THREE.PlaneGeometry(1.0,1.0), bmats.leaf, 'lw-bush-leafcards');
      var bFlowerN=bemit(bFlower, new THREE.PlaneGeometry(.9,.9), bmats.flower, 'lw-bush-flowercards');
      window.__lwCards=window.__lwCards||{leaf:0,flower:0};
      window.__lwCards.leaf+=bLeafN; window.__lwCards.flower+=bFlowerN;
      window.__lwCards.bushes=window.__bushPts.length;
    }
    // Wildflower meadows continent-wide — region-tinted drifts
    var wfIM=new THREE.InstancedMesh(vegFlowerGeometry(), vegGroundMaterial(), 1250); wfIM.name='veg-wildflowers';
    var wi2=0, wg2=0;
    var wfCols=[0xffffff,0xf2c96b,0xc99ae0,0xf29ac0,0xff9a6a,0x9fd8e8].map(function(c){ return new THREE.Color(c); });
    while(wi2<1250 && wg2<1250*24){
      wg2++;
      var wp2=scatterPos(114, WORLD_R-36); if(!wp2) continue;
      (window.__flowerPts=window.__flowerPts||[]).push(wp2);
      var ws2=.7+Math.random()*1.1;
      dummy2.position.set(wp2[0], groundY(wp2[0],wp2[1])-.02, wp2[1]); dummy2.scale.set(ws2,ws2,ws2); dummy2.rotation.set(0,0,0); dummy2.updateMatrix();
      wfIM.setMatrixAt(wi2, dummy2.matrix);
      var nr2=REGIONS[0], nd2=1e9;
      REGIONS.forEach(function(rg){ var d2=Math.hypot(wp2[0]-rg.x, wp2[1]-rg.z); if(d2<nd2){ nd2=d2; nr2=rg; } });
      wfIM.setColorAt(wi2, wfCols[(REGIONS.indexOf(nr2)+wi2)%wfCols.length]);
      wi2++;
    }
    wfIM.count=wi2; scene.add(wfIM); VEG_DENSITY_IMS.push({im:wfIM, full:wi2});
    window.__flowerCount=340+wi2;
    // Ferns in the damp woods (Greenhollow/Duskmire/Azure shade) and
    // a second, denser grass layer in the meadows — instanced, sway
    // shader, quality-scaled like the rest of the ground vegetation.
    (function(){
      var fernIM=new THREE.InstancedMesh(vegFernGeometry(), vegGroundMaterial(), 900);
      fernIM.name='veg-ferns';
      var fi3=0, fg3=0, fCol=new THREE.Color();
      while(fi3<900 && fg3<900*26){
        fg3++;
        var fp=scatterPos(114, WORLD_R-36); if(!fp) continue;
        (window.__fernPts=window.__fernPts||[]).push(fp);
        var frg=regionAt(fp[0],fp[1]);
        if(frg.id!=='greenhollow' && frg.id!=='duskmire' && frg.id!=='azure' && Math.random()<.82) continue;
        var fs3=.8+Math.random()*1.1;
        dummy2.position.set(fp[0], groundY(fp[0],fp[1])-.03, fp[1]);
        dummy2.scale.set(fs3,fs3,fs3); dummy2.rotation.set(0,Math.random()*3,0); dummy2.updateMatrix();
        fernIM.setMatrixAt(fi3, dummy2.matrix);
        fCol.setHSL(.33,.4,.9+Math.random()*.18); fernIM.setColorAt(fi3, fCol);
        fi3++;
      }
      fernIM.count=fi3; scene.add(fernIM);
      VEG_DENSITY_IMS.push({im:fernIM, full:fi3});
      window.__fernCount=fi3;
    })();
    // Per-region props, each on dry ground near the region heart
    function prop(mesh, r, ang, dist){
      var px5=r.x+Math.cos(ang)*dist, pz5=r.z+Math.sin(ang)*dist;
      for(var ptry=0;ptry<10&&(inTownPlan(px5,pz5,1)||distToRoad(px5,pz5)<5||!solidClear(px5,pz5,1));ptry++){
        ang+=.45; px5=r.x+Math.cos(ang)*dist; pz5=r.z+Math.sin(ang)*dist;
      }
      if(isWet(px5,pz5,2)){ var dd=findDry(px5,pz5,r.x,r.z); px5=dd[0]; pz5=dd[1]; }
      (window.__propPts=window.__propPts||[]).push([px5,pz5]);
      mesh.position.set(px5, groundY(px5,pz5), pz5); mesh.castShadow=true; scene.add(mesh);
    }
    REGIONS.forEach(function(r, ri3){
      var a3=ri3*1.13+.6;
      if(r.id==='embercrag'){ for(var ci=0;ci<3;ci++){ var coal=new THREE.Mesh(new THREE.DodecahedronGeometry(.55), new THREE.MeshLambertMaterial({color:0x3a2a22, emissive:0xd9541e})); coal.position.y=.4; var cg=new THREE.Group(); cg.add(coal); prop(cg, r, a3+ci*.5, 60+ci*9); } }
      else if(r.id==='frostmere' || r.id==='skyridge'){ for(var ii2=0;ii2<3;ii2++){ var cry=new THREE.Mesh(new THREE.ConeGeometry(.5,1.9,6), new THREE.MeshPhongMaterial({color:KINARI[r.kinari].color, shininess:120, specular:0xffffff, transparent:true, opacity:.85})); cry.position.y=.95; var cg2=new THREE.Group(); cg2.add(cry); prop(cg2, r, a3+ii2*.55, 57+ii2*9); } }
      else if(r.id==='azure'){ for(var ai2=0;ai2<3;ai2++){ var coral=new THREE.Mesh(new THREE.ConeGeometry(.45,1.3,7), new THREE.MeshLambertMaterial({color:0xf29ac0})); coral.position.y=.65; var cg3=new THREE.Group(); cg3.add(coral); prop(cg3, r, a3+ai2*.5, 63+ai2*9); } }
      else if(r.id==='duskmire'){ for(var mi2=0;mi2<4;mi2++){ var mush=new THREE.Group(); var stem=new THREE.Mesh(new THREE.CylinderGeometry(.14,.2,.5,7), new THREE.MeshLambertMaterial({color:0xe8dcc2})); stem.position.y=.25; mush.add(stem); var cap=new THREE.Mesh(new THREE.SphereGeometry(.42,10,6,0,Math.PI*2,0,Math.PI/2), new THREE.MeshLambertMaterial({color:0x8a6fc9, emissive:0x2c1c5c})); cap.position.y=.48; mush.add(cap); prop(mush, r, a3+mi2*.45, 54+mi2*7.5); } }
      else if(r.id==='stonefall'){ for(var hi2=0;hi2<2;hi2++){ var bale=new THREE.Mesh(new THREE.CylinderGeometry(.8,.8,1.2,12), new THREE.MeshLambertMaterial({color:0xc9a86a})); bale.rotation.z=Math.PI/2; bale.position.y=.8; var bg3=new THREE.Group(); bg3.add(bale); prop(bg3, r, a3+hi2*.7, 60+hi2*12); } }
      else if(r.id==='stormvale'){ for(var si3=0;si3<2;si3++){ var pole=new THREE.Group(); var pm=new THREE.Mesh(new THREE.CylinderGeometry(.09,.13,3.4,7), new THREE.MeshLambertMaterial({color:0x8a5a2b})); pm.position.y=1.7; pole.add(pm); var tip=new THREE.Mesh(new THREE.SphereGeometry(.22,8,8), new THREE.MeshLambertMaterial({color:0xf2d13c, emissive:0xa8860e})); tip.position.y=3.5; pole.add(tip); prop(pole, r, a3+si3*.7, 60+si3*12); } }
      else { for(var gi2=0;gi2<3;gi2++){ var tuft=new THREE.Mesh(new THREE.ConeGeometry(.7,1.5,7), new THREE.MeshLambertMaterial({color:0x69b455})); tuft.position.y=.7; var gg2=new THREE.Group(); gg2.add(tuft); prop(gg2, r, a3+gi2*.5, 57+gi2*9); } }
    });
  })();

  await buildStep(88, 'Raising the named landmarks…');
  buildWorldDetail();

  await buildStep(90, 'Wearing in the roads and shores…');
  buildGroundTexture();
  if(typeof applyVegDensity==='function') applyVegDensity();

  await buildStep(91, 'Lighting the streets…');
  buildStreetLamps();

  await buildStep(93, 'Raising resonance waypoints, roosts and harbours…');
  if(typeof buildBatch4World==='function') buildBatch4World();
  if(typeof buildBatch5World==='function') buildBatch5World();
  if(typeof buildBatch6World==='function') buildBatch6World();
  if(typeof finalizePlaceLabels==='function') finalizePlaceLabels();
    applyMaterialStandard(scene);
    mergeArchStatic(); archLoadProps();

  // Drifting motes
  var pGeo=new THREE.BufferGeometry(); var pos=[];
  for(var j=0;j<500;j++){ pos.push((Math.random()-.5)*1920, 1+Math.random()*7, (Math.random()-.5)*1920); }
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  scene.add(new THREE.Points(pGeo, new THREE.PointsMaterial({color:0xffe9a3, size:.5, transparent:true, opacity:.75})));

  // Ember Shards for "Rekindle the Ember" — around the Ashen Plateau & Cinder Fields
  var ec=regionById('embercrag');
  var shardMat=new THREE.MeshLambertMaterial({color:0xff8a3c, emissive:0xa83c00});
  [[-90,-72],[-42,78],[54,-90]].forEach(function(off, i){
    var shd=findDry(ec.x+off[0], ec.z+off[1], ec.x, ec.z), shx=shd[0], shz=shd[1];
    var sm=new THREE.Mesh(new THREE.OctahedronGeometry(.65), shardMat);
    sm.position.set(shx, 1.1, shz); scene.add(sm);
    var lb=labelSprite('Ember Shard', '#ffb27a', 5.5); lb.position.set(shx, 2.8, shz); scene.add(lb);
    shardMeshes.push({mesh:sm, label:lb, x:shx, z:shz, idx:i});
  });

  // NPCs
  var gh=regionById('greenhollow');
  var npcData=[
    {name:'Warden Tila', role:'warden', x:gh.x+21, z:gh.z+66, skin:0xa06a42, tunic:0x2e6b4f, hair:0x201612},
    {name:'Sella the Herbalist', role:'sella', x:gh.x-27, z:gh.z+90, skin:0xf2c9a0, tunic:0x33565e, hair:0x8a5a2b},
    {name:'Crosshaven Keeper', role:'keeper', x:15, z:18, skin:0xe0ac7e, tunic:0x6b4a8a, hair:0xb8b0a4},
    {name:'Unity Trials Herald', role:'herald', x:-18, z:-15, skin:0xc9976f, tunic:0x8a6a2a, hair:0x4a2f1d},
    {name:'Elder Kaen', role:'kaen', hero:'kaen', x:ec.x+9, z:ec.z+30, skin:0xe0ac7e, tunic:0x7a2e2e, hair:0xb8b0a4}
  ];
  REGIONS.forEach(function(r){
    if(r.id==='greenhollow' || r.id==='embercrag') return;
    npcData.push({name:r.name+' Guide', role:'guide', region:r.id, x:r.x+27, z:r.z+27, skin:0xc9976f, tunic:0x2e4a6b, hair:0x201612});
  });
  npcData.forEach(function(n){
    var nearR=REGIONS[0], ndist=1e9; REGIONS.forEach(function(rg){ var dd2=Math.hypot(n.x-rg.x, n.z-rg.z); if(dd2<ndist){ ndist=dd2; nearR=rg; } });
    var nd2=findDry(n.x, n.z, nearR.x, nearR.z); n.x=nd2[0]; n.z=nd2[1];
    // Never stand an NPC inside a cottage corner: if a house stands
    // within 8 units, step clear of it and re-settle on dry ground.
    var hpList=window.__housePts||[];
    for(var hpi=0; hpi<hpList.length; hpi++){
      var hdx=n.x-hpList[hpi][0], hdz=n.z-hpList[hpi][1];
      if(hdx*hdx+hdz*hdz<64){ n.x+= (hdx>=0?9.5:-9.5); n.z+= (hdz>=0?5:-5); var nd3=findDry(n.x, n.z, nearR.x, nearR.z); n.x=nd3[0]; n.z=nd3[1]; }
    }
    var m=humanoid(n.skin, n.tunic, n.hair, 'short', 'standard', 'none', {name:n.name, role:n.role, hero:n.hero});
    m.position.set(n.x,groundY(n.x,n.z),n.z); m.rotation.y=Math.atan2(-n.x,-n.z);
    var label=labelSprite(n.name, '#ffe9a3', 6.5); label.position.y=2.7; m.add(label);
    scene.add(m); npcs.push({mesh:m, name:n.name, role:n.role, region:n.region, x:n.x, z:n.z});
    colliders.push({x:n.x, z:n.z, r:.8});
  });

  // Wandering NPCs — travellers, traders and pilgrims walking the roads
  // and region paths. Each has a home stretch (a point along a road, a
  // plaza corner, a region path), strolls to a nearby point, pauses,
  // strolls on. They are ordinary npcs for Interact purposes: walk up
  // and Talk. No static collider — they move.
  var wanderData=[
    {name:'Pell the Cartographer', road:'greenhollow', f:.42, roam:20, skin:0xc9976f, tunic:0x8a6a2a, hair:0x4a2f1d, hairStyle:'knot',
     lines:['Mind the moat bridges — fine oak, those. I paced every one for the new continent charts.','Every road out of Crosshaven, I have walked twice. The land is stitching itself back together, Explorer.','If you are lost, follow a road. Roads remember where they are going, even when we do not.']},
    {name:'Mira the Trader', road:'azure', f:.5, roam:18, skin:0xa06a42, tunic:0x33565e, hair:0x201612, hairStyle:'long',
     lines:['Salt fish, rope, lamp oil — I walk the Azure road with whatever the boats bring in. Fair prices, mostly.','The tide roads flood at the edges, so keep to the high path. The Kinari do.','Buy low in Crosshaven, sell high in Tidewatch. That is the whole of my philosophy.']},
    {name:'Joren the Scout', road:'stonefall', f:.55, roam:22, skin:0xe0ac7e, tunic:0x2e4a6b, hair:0x8a5a2b, hairStyle:'short',
     lines:['Stonefall road is quiet today. Too quiet, some days — keep your Kinari close past the Great Quarry.','I scout for the Trials Herald. When the eight sanctuaries burn bright again, the Trials begin.','See a shade on the road? Drive it off. The roads stay safe because people like us bother.']},
    {name:'Sister Alba', road:'frostmere', f:.48, roam:18, skin:0xf2c9a0, tunic:0x6b4a8a, hair:0xb8b0a4, hairStyle:'long',
     lines:['I carry aurora-water from Frostmere to the sanctuaries. It keeps the crystals bright, they say.','Cold roads, warm hearts. That is Frostmere in a sentence.','Every attuned sanctuary is a lamp lit against Severance. Walk on, lamp-lighter.']},
    {name:'Old Fenwick', road:'duskmire', f:.52, roam:16, skin:0xc9976f, tunic:0x3a5a34, hair:0xb8b0a4, hairStyle:'short',
     lines:['Mind the bog pools, young Explorer. The dry path is the one with lanterns. Mostly.','I have walked the Mire since before the Severance. It was gloomy then, too. We manage.','Mirekip watches from the reeds. Patient little thing. Scan it proper before you try to bond.']},
    {name:'Tamsin the Bard', plaza:true, roam:15, skin:0xe0ac7e, tunic:0x7a2e2e, hair:0xc98a3d, hairStyle:'long',
     lines:['I am collecting verses for the Reconnection Ballad. Eight regions, eight verses — I have two and a half.','Sing on the road and the road feels shorter. That is not magic, just arithmetic of the heart.','When you attune a sanctuary, tell me where. It goes in the ballad.']},
    {name:'Wren the Courier', road:'stormvale', f:.45, roam:20, skin:0xa06a42, tunic:0x2e6b4f, hair:0x201612, hairStyle:'knot',
     lines:['Letters for Voltstead, storm-glass for Crosshaven. My bag is never empty and my boots never dry.','Thunder Pass road — walk it briskly and do not wave anything metal about.','Fastest feet on the continent, me. Present company possibly excepted.']},
    {name:'Rurik the Smith', road:'embercrag', f:.5, roam:18, skin:0x7a4b2a, tunic:0x5c422a, hair:0x201612, hairStyle:'short',
     lines:['Cinderhold forge takes commissions, if your coin is good and your patience better.','Kaen keeps the plateau; I keep the fires under it. Fair division.','A shard from the Cinder Fields sings when it cools. Listen for it.']},
    {name:'Nia the Fisher', road:'azure', f:.78, roam:14, skin:0x54331d, tunic:0x2e6b8f, hair:0x201612, hairStyle:'long',
     lines:['The Sapphire Bay fish bite at dawn. Everything else is just feeding them, really.','Ripplekin stole my bait bucket once. We are friends now. That is how bonding works, I find.','Watch the water from the bridge — some days you can see straight to the Blue Grotto.']},
    {name:'Brother Cole', plaza:true, roam:13, skin:0xf2c9a0, tunic:0x8a6a2a, hair:0x4a2f1d, hairStyle:'short',
     lines:['The Great Sanctuary keeps a candle for every region. Eight candles, Explorer. Count them sometime.','Pilgrims walk all eight roads before the Trials. I am on my second circuit.','Attune a sanctuary and its light reaches further than you would think.']},
    {name:'Haldor the Pilgrim', road:'skyridge', f:.4, roam:16, skin:0xc9976f, tunic:0x33565e, hair:0xb8b0a4, hairStyle:'knot',
     lines:['The Skybridge Flats climb toward Aerlith. My knees file a formal complaint every time.','They say the sky isles drift a hand-span a year. I intend to notice, eventually.','Breezebeak rides the updrafts over this road. Scan one if your heart is light.']},
    {name:'Petra the Herbalist', home:true, roam:17, skin:0xe0ac7e, tunic:0x2e6b4f, hair:0x7a2e2e, hairStyle:'long',
     lines:['Greenhollow grows a remedy for everything except impatience. Still working on that one.','Sella taught me herbs; I teach the Kinari which berries are safe. Fair trade.','Gather from the gold-ringed trees, Explorer — the plain forest is habitat, not firewood.']}
  ];
  wanderData.forEach(function(wd, wi){
    var hx, hz, anchorR;
    if(wd.plaza){ hx=(wi%2? -39:33); hz=(wi%2? 39:-45); anchorR={x:0,z:0}; }
    else if(wd.home){ var ghR=regionById('greenhollow'); hx=ghR.x+78; hz=ghR.z+102; anchorR=ghR; }
    else { var rr2=regionById(wd.road); hx=rr2.x*wd.f; hz=rr2.z*wd.f; anchorR=rr2; }
    var dryA=findDry(hx, hz, anchorR.x, anchorR.z); hx=dryA[0]; hz=dryA[1];
    var wm=humanoid(wd.skin, wd.tunic, wd.hair, wd.hairStyle||'short', 'standard', 'none', {name:wd.name, role:'wanderer', hairStyleGiven:!!wd.hairStyle});
    wm.position.set(hx, standY(hx,hz), hz); wm.rotation.y=Math.random()*Math.PI*2;
    var wlab=labelSprite(wd.name, '#ffe9a3', 6.5); wlab.position.y=2.7; wm.add(wlab);
    scene.add(wm); enableShadows(wm);
    npcs.push({mesh:wm, name:wd.name, role:'wanderer', region:wd.road||null, x:hx, z:hz,
      wander:true, hx:hx, hz:hz, tx:hx, tz:hz, roam:(wd.roam||16)*2,
      state:'wait', wait:1+Math.random()*4, pauseT:0, speed:1.5+Math.random()*.8,
      walkPhase:Math.random()*6, moveBlend:0, lines:wd.lines, lineIdx:wi%wd.lines.length});
  });
  // Test hook: the wandering population, for verifying they exist & roam.
  window.__wanderers=function(){ return npcs.filter(function(n){ return n.wander; }).map(function(n){ return {name:n.name, x:Math.round(n.x), z:Math.round(n.z), state:n.state}; }); };

  await buildStep(92, 'Waking the shades…');
  // Shades — three trouble each region (never in water)
  REGIONS.forEach(function(r){
    for(var si=0; si<3; si++){
      var sh=makeShade(r);
      var sx2=0, sz2=0, okS=false;
      for(var tr2=0; tr2<14 && !okS; tr2++){
        var a=Math.random()*Math.PI*2, rr=84+Math.random()*90;
        sx2=r.x+Math.cos(a)*rr; sz2=r.z+Math.sin(a)*rr;
        okS=!isWet(sx2, sz2, 2);
      }
      if(!okS){ var ds2=findDry(sx2, sz2, r.x, r.z); sx2=ds2[0]; sz2=ds2[1]; }
      sh.position.set(sx2, 0, sz2);
      scene.add(sh); shades.push(sh);
    }
  });

  // Soft shadows on everything solid built so far (ground & water excluded)
  scene.traverse(function(o){ if(o.isMesh && o.name!=='ground' && o.name!=='sea' && !o.userData.noCast) o.castShadow=__castFor(o); });

  // Player + Kinari spawn on the Meadow Trail, Greenhollow
  if(player) ensureCollection();
  playerMesh=humanoid(new THREE.Color(draft.skin).getHex(), playerTunicHex(), new THREE.Color(draft.hairColor).getHex(), draft.hairStyle, draft.body, draft.accessory, playerHumanoidOpts());
  playerMesh.position.set(SPAWN.x,0,SPAWN.z); scene.add(playerMesh);
  kinariMesh=makeKinariMesh(getCompanionDef()); kinariMesh.position.set(SPAWN.x-1.4,0,SPAWN.z+1); scene.add(kinariMesh);
  enableShadows(playerMesh); enableShadows(kinariMesh);

  refreshSanctuaryVisuals(); syncResidents();
  // A returning explorer's saved position is applied here, at the
  // end of the streamed build — the caller set pendingSpawn before
  // calling initWorld(), when the player mesh did not exist yet.
  if(pendingSpawn && playerMesh){
    var cs3=clearSpot(pendingSpawn.x,pendingSpawn.z,0.4);
    playerMesh.position.set(cs3[0], 0, cs3[1]);
    if(kinariMesh) kinariMesh.position.set(cs3[0]-1.4, 0, cs3[1]+1);
    pendingSpawn=null;
    syncShardVisibility();
  }
  if(typeof syncBatch4Visuals==='function') syncBatch4Visuals(true);
  bindWorldInput();
  setBuildProgress(100, 'Welcome to Continent 1');
  if(wlEl) wlEl.classList.remove('on');
  startGameLoop();
}
function makeShade(homeRegion){
  var grp = new THREE.Group();
  /* A Hollow Shade rebuilt as a wispy wraith, not a ball with eyes:
     a torn, tapering shroud (lathed, open at the hem), a dim ember
     core showing through it, three horn-wisps, trailing tendrils
     and long clawed arms reaching forward. */
  var shroudM = ART.std(0x2a2536, {rough:.92, transparent:true, opacity:.94});
  var pts = [];
  [[.02,-.62],[.34,-.58],[.44,-.3],[.40,.05],[.46,.42],[.38,.78],[.20,1.02],[.02,1.08]].forEach(function(p){ pts.push(new THREE.Vector2(p[0], p[1])); });
  var shroud = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), shroudM);
  shroud.position.y = .95; shroud.material.side = THREE.DoubleSide; grp.add(shroud);
  var core = new THREE.Mesh(ART.ball(.16, 10, 8), ART.std(0xff5544, {rough:.4, emissive:0xa01808, emissiveIntensity:.8, transparent:true, opacity:.85}));
  core.position.set(0, 1.05, .1); grp.add(core);
  for(var tw = 0; tw < 3; tw++){ // horn-wisps curling off the crown
    var wa = (tw - 1) * .5;
    var wisp = new THREE.Mesh(ART.capsule(.028, .2), shroudM);
    wisp.position.set(wa * .35, 2.12, -.02); wisp.rotation.z = -wa * .9; grp.add(wisp);
  }
  for(var td = 0; td < 5; td++){ // torn tendrils at the hem
    var ta = td/5 * Math.PI * 2;
    var ten = new THREE.Mesh(new THREE.ConeGeometry(.055, .42, 6), shroudM);
    ten.position.set(Math.cos(ta) * .3, .22, Math.sin(ta) * .3); ten.rotation.x = Math.PI + Math.sin(ta) * .25; ten.rotation.z = Math.cos(ta) * .25; grp.add(ten);
  }
  [-1, 1].forEach(function(sd){ // long arms, clawed
    var arm = new THREE.Mesh(ART.capsule(.045, .34), shroudM);
    arm.position.set(sd * .42, .95, .22); arm.rotation.z = sd * .5; arm.rotation.x = -.7; grp.add(arm);
    for(var cl = 0; cl < 3; cl++){
      var claw = new THREE.Mesh(new THREE.ConeGeometry(.018, .12, 5), shroudM);
      claw.position.set(sd * .55, .68, .48 + (cl - 1) * .05); claw.rotation.x = 1.9; grp.add(claw);
    }
  });
  var eyeMat = new THREE.MeshBasicMaterial({color:0xff6655});
  var e1 = new THREE.Mesh(ART.ball(.065, 8, 6), eyeMat); e1.position.set(-.15, 1.5, .40); e1.scale.set(1, 1.3, .5); grp.add(e1);
  var e2 = e1.clone(); e2.position.x = .15; grp.add(e2);
  var label = labelSprite('Hollow Shade', '#ff9c86', 5); label.position.y = 2.6; grp.add(label);
  grp.userData = {hp:30, maxHp:30, dead:false, atkT:0, home:homeRegion};
  return grp;
}

function respawnShade(sh){
  if(sh.userData.anchor){
    var aa=Math.random()*Math.PI*2, ar=2+Math.random()*5;
    var ax2=sh.userData.anchor.x+Math.cos(aa)*ar, az2=sh.userData.anchor.z+Math.sin(aa)*ar;
    if(isWet(ax2, az2, 1)){ var dd2=findDry(ax2, az2, sh.userData.anchor.x, sh.userData.anchor.z); ax2=dd2[0]; az2=dd2[1]; }
    sh.position.set(ax2, 0, az2);
    sh.userData.hp=sh.userData.maxHp; sh.userData.dead=false; sh.visible=true;
    return;
  }
  var r=sh.userData.home || regionById('greenhollow');
  var nx=0, nz=0, okR=false;
  for(var tr3=0; tr3<14 && !okR; tr3++){
    var a=Math.random()*Math.PI*2, rr=84+Math.random()*90;
    nx=r.x+Math.cos(a)*rr; nz=r.z+Math.sin(a)*rr; okR=!isWet(nx, nz, 2);
  }
  if(!okR){ var dd3=findDry(nx, nz, r.x, r.z); nx=dd3[0]; nz=dd3[1]; }
  sh.position.set(nx, 0, nz);
  sh.userData.hp=sh.userData.maxHp; sh.userData.dead=false; sh.visible=true;
}
function syncShardVisibility(){
  if(!player) return;
  shardMeshes.forEach(function(s){
    var taken = s.idx < player.shards;
    s.mesh.visible=!taken; if(s.label) s.label.visible=!taken;
  });
}

// ---------- INPUT ----------
var inputBound=false;
function bindWorldInput(){
  if(inputBound) return; inputBound=true;
  addEventListener('keydown', function(e){
    keys[e.key.toLowerCase()]=true;
    if(byId('gameScreen').classList.contains('active')){
      if(e.key===' '){ e.preventDefault(); doAttack(); }
      var lk=e.key.toLowerCase();
      if(lk==='e') doInteract();
      if(lk==='q') doSkill();
      if(lk==='f') doSurge();
      if(lk==='r') doMend();
      if(lk==='b') toggleRadial();
      if(lk==='t') openBandModal();
      if(e.key==='Escape'){ closeModals(); if(typeof closeBandMenu==='function') closeBandMenu(); if(typeof toggleRadial==='function') toggleRadial(false); }
    }
  });
  addEventListener('keyup', function(e){ keys[e.key.toLowerCase()]=false; });
  addEventListener('resize', function(){
    if(camera&&renderer){ camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight); }
  });
  // ---- Camera drag: owns ONE pointer, and never the joystick's ----
  // The camera only ever follows the single pointer that pressed on the
  // canvas itself. The joystick's pointer is tracked separately (joyId,
  // declared with the joystick below): its moves are checked and ignored
  // here, so pushing the stick around can never pitch the camera down
  // to the floor — joystick input drives movement only.
  var dragging=false, camDragId=null, lastX=0, lastY=0, downX=0, downY=0;
  renderer.domElement.addEventListener('pointerdown', function(e){
    if(e.target!==renderer.domElement) return;
    if(typeof joyActive!=='undefined' && joyActive && e.pointerId===joyId) return;
    dragging=true; camDragId=e.pointerId; lastX=downX=e.clientX; lastY=downY=e.clientY;
  });
  addEventListener('pointerup', function(e){
    if(!dragging || e.pointerId!==camDragId) return;
    if(Math.hypot(e.clientX-downX, e.clientY-downY)<14 && e.target===renderer.domElement){
      var rect=renderer.domElement.getBoundingClientRect();
      var mouse=new THREE.Vector2(((e.clientX-rect.left)/rect.width)*2-1, -((e.clientY-rect.top)/rect.height)*2+1);
      var rc=new THREE.Raycaster(); rc.setFromCamera(mouse, camera);
      var hits=rc.intersectObjects(scene.children.filter(function(o){return o.name==='ground';}));
      if(hits.length) moveTarget=hits[0].point;
    }
    dragging=false; camDragId=null;
  });
  addEventListener('pointercancel', function(e){ if(e.pointerId===camDragId){ dragging=false; camDragId=null; } });
  addEventListener('pointermove', function(e){
    if(!dragging || e.pointerId!==camDragId) return;
    if(typeof joyActive!=='undefined' && joyActive && e.pointerId===joyId) return;
    var dx=e.clientX-lastX, dy=e.clientY-lastY; lastX=e.clientX; lastY=e.clientY;
    if(Math.abs(dx)+Math.abs(dy)>2){ var _sens=(player&&player.settings&&player.settings.cameraSensitivity)||1; camYaw-=dx*.005*_sens; camPitch=Math.min(1.1,Math.max(.12,camPitch+dy*.004*_sens)); moveTarget=null; camHoldT=1.6; }
  });
  // Exposed for testing the joystick/camera separation.
  window.__getCam=function(){ return {yaw:camYaw, pitch:camPitch, dist:camDist, dragging:dragging, dragId:camDragId}; };
  window.__testCamFollow=function(){
    // Steps the real auto-follow logic with synthetic frames:
    // 1) steady travel must swing the camera to behind the character;
    // 2) a recent manual drag must block alignment completely;
    // 3) constantly changing direction must never build up alignment.
    var sYaw=camYaw, sHold=camHoldT, sSteady=camSteadyT, sSY=camSteadyYaw;
    camYaw=0; camHoldT=0; camSteadyT=0; camSteadyYaw=null;
    for(var i=0;i<240;i++) updateCamFollow(1/60, true, 0); // travel yaw 0 -> camera belongs at PI
    var aligned=Math.abs(camAngleDiff(Math.PI, camYaw))<0.05, yawAfterAlign=camYaw;
    camYaw=0; camHoldT=1.6; camSteadyT=1; camSteadyYaw=0;
    for(var j=0;j<30;j++) updateCamFollow(1/60, true, 0); // 0.5s, all inside the manual grace period
    var heldStill=(camYaw===0);
    camYaw=0.3; camHoldT=0; camSteadyT=0; camSteadyYaw=null;
    for(var k=0;k<120;k++) updateCamFollow(1/60, true, (k%2)? 2.6 : -2.6); // zig-zag: never steady
    var noFight=(camYaw===0.3);
    camYaw=sYaw; camHoldT=sHold; camSteadyT=sSteady; camSteadyYaw=sSY;
    return { ok:!!(aligned&&heldStill&&noFight), aligned:aligned, yawAfterAlign:+yawAfterAlign.toFixed(3),
      heldStill:heldStill, noFight:noFight, restored:camYaw===sYaw };
  };
  window.__testJoystickCamera=function(){
    // Drives the real joystick handlers with synthetic pointer events —
    // a hard push down on the stick — and reports whether the camera
    // pitch/yaw moved. It must not: the stick is movement-only input.
    var joyEl=byId('joystick');
    if(!joyEl || typeof PointerEvent==='undefined') return {ok:false, reason:'no joystick or PointerEvent'};
    var before={yaw:camYaw, pitch:camPitch};
    var r=joyEl.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    function pev(type, x, y){ return new PointerEvent(type, {pointerId:9871, clientX:x, clientY:y, bubbles:true, cancelable:true, pointerType:'touch', isPrimary:true}); }
    joyEl.dispatchEvent(pev('pointerdown', cx, cy));
    // Drag the stick hard down and sideways, well past the disc edge,
    // with window-level moves too (the path the camera handler hears).
    for(var s=1; s<=6; s++){
      var mx=cx+14*s, my=cy+22*s;
      joyEl.dispatchEvent(pev('pointermove', mx, my));
      dispatchEvent(pev('pointermove', mx, my));
    }
    var during={yaw:camYaw, pitch:camPitch, joy:window.__getJoyVec()};
    joyEl.dispatchEvent(pev('pointerup', cx+84, cy+132));
    dispatchEvent(pev('pointerup', cx+84, cy+132));
    return { ok: during.pitch===before.pitch && during.yaw===before.yaw && Math.abs(during.joy.y)>0.5,
      pitchBefore:before.pitch, pitchDuring:during.pitch, yawBefore:before.yaw, yawDuring:during.yaw,
      joyVec:during.joy, cam:window.__getCam() };
  };
  renderer.domElement.addEventListener('wheel', function(e){ camDist=Math.min(18,Math.max(5,camDist+e.deltaY*.02)); }, {passive:true}); // V2.6.39: zoom range re-centred on the new 8.5 default (was 6-22)

  // ---- Joystick: robust release — never gets stuck ----
  // Every end path (pointerup, pointercancel, lost capture, touch end/cancel,
  // finger leaving, window blur, page hidden) funnels into resetJoystick(),
  // which zeroes movement and re-centres the stick immediately.
  var joy=byId('joystick'), stick=byId('stick'), joyId=null, joyActive=false;
  function centerStick(){
    if(!stick) return;
    stick.style.transform='translate(0px,0px)';
  }
  function resetJoystick(){
    joyId=null; joyActive=false; joyVec={x:0,y:0};
    if(typeof moveTarget!=='undefined'){ /* keep tap-to-move target; only stick input stops */ }
    centerStick();
  }
  // Exposed for testing / debugging the touch-end handling.
  window.__resetJoystick = resetJoystick;
  window.__getJoyVec = function(){ return {x:joyVec.x, y:joyVec.y, active:joyActive, id:joyId}; };
  function moveJoy(e){
    var r=joy.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    var dx=e.clientX-cx, dy=e.clientY-cy, len=Math.hypot(dx,dy), max=(r.width/2)-14;
    if(len>max && len>0){ dx*=max/len; dy*=max/len; }
    // Dead zone so a resting thumb doesn't drift
    if(Math.hypot(dx,dy)<6){ dx=0; dy=0; }
    stick.style.transform='translate('+dx+'px,'+dy+'px)';
    joyVec={x:dx/max, y:dy/max};
  }
  function joyEnd(e){
    if(e && e.pointerId!=null && joyId!==null && e.pointerId!==joyId) return;
    resetJoystick();
  }
  joy.addEventListener('pointerdown', function(e){
    e.preventDefault();
    e.stopPropagation(); // the stick's touches are movement-only — never camera input
    joyId=e.pointerId; joyActive=true;
    try{ joy.setPointerCapture(e.pointerId); }catch(err){}
    moveJoy(e);
  });
  joy.addEventListener('pointermove', function(e){ if(joyActive && e.pointerId===joyId) moveJoy(e); });
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  joy.addEventListener('lostpointercapture', function(){ resetJoystick(); });
  // Finger leaving the joystick area with no button held ends the input too;
  // while held, movement stays clamped to the disc edge (standard stick behaviour)
  joy.addEventListener('pointerleave', function(e){ if(joyActive && !e.buttons) resetJoystick(); });
  joy.addEventListener('pointerout', function(e){ if(joyActive && !e.buttons) resetJoystick(); });
  // Touch fallbacks (older webviews that don't fire pointercancel reliably)
  joy.addEventListener('touchend', function(){ resetJoystick(); }, {passive:true});
  joy.addEventListener('touchcancel', function(){ resetJoystick(); }, {passive:true});
  // Global safety nets: an end anywhere, blur, or hiding the page stops movement
  addEventListener('pointerup', joyEnd);
  addEventListener('pointercancel', joyEnd);
  addEventListener('blur', function(){ resetJoystick(); });
  document.addEventListener('visibilitychange', function(){ if(document.hidden) resetJoystick(); });
  centerStick();
  byId('tAttack').addEventListener('click', doAttack);
  byId('tSkill').addEventListener('click', doSkill);
  byId('tInteract').addEventListener('click', doContextInteract);
  byId('abAttack').addEventListener('click', doAttack);
  byId('abSkill').addEventListener('click', doSkill);
  byId('abSurge').addEventListener('click', doSurge);
  byId('abGather').addEventListener('click', doContextInteract);
  byId('abHeal').addEventListener('click', doMend);
  var abi2=byId('abInteract'); if(abi2) abi2.addEventListener('click', doContextInteract);
  var abb2=byId('abBag'); if(abb2) abb2.addEventListener('click', function(e){ e.stopPropagation(); toggleRadial(); });
  var ib=byId('interactBtn'); if(ib) ib.addEventListener('click', doContextInteract);
  var bb=byId('bandMenuBtn'); if(bb) bb.addEventListener('click', function(e){ e.stopPropagation(); toggleRadial(); });
  var bd=byId('bandMenuBackdrop'); if(bd) bd.addEventListener('click', closeBandMenu);
  var bm=byId('bmMend'); if(bm) bm.addEventListener('click', function(){ doMend(); renderBandMenu(); });
  var bmi=byId('bmMendInfo'); if(bmi) bmi.addEventListener('click', function(){ toast('Mend costs '+(getKinari().id==='ripplekin'?10:15)+' Unity and restores 30 Health. Unity refills as you explore.'); });
  var bks=byId('bmKinariSkill'); if(bks) bks.addEventListener('click', function(){ closeBandMenu(); doSkill(); });
  var bsg=byId('bmSurge'); if(bsg) bsg.addEventListener('click', function(){ closeBandMenu(); doSurge(); });
  var btr=byId('bmTravel'); if(btr) btr.addEventListener('click', function(){ closeBandMenu(); openBandModal(); });
  var bwo=byId('bmWorld'); if(bwo) bwo.addEventListener('click', function(){ closeBandMenu(); renderCodexKinari(); openModal('worldModal'); });
  var bho=byId('bmHow'); if(bho) bho.addEventListener('click', function(){ closeBandMenu(); openModal('howModal'); });
  var bpa=byId('bmPause'); if(bpa) bpa.addEventListener('click', function(){ closeBandMenu(); byId('btnPause').click(); });
  var bcol=byId('bmCollection'); if(bcol) bcol.addEventListener('click', function(){ openCollection(); });
  var spb=byId('sprintBtn'); if(spb) spb.addEventListener('click', function(e){ e.stopPropagation(); toggleSprint(); });
  document.querySelectorAll('#bandMenuSheet .bm-home-btn').forEach(function(nb){ nb.addEventListener('click', function(){ setBandPanel(nb.getAttribute('data-bmpanel')); }); });
  document.querySelectorAll('#bandMenuSheet .bm-back').forEach(function(bb2){ bb2.addEventListener('click', function(e){ e.stopPropagation(); closeBandMenu(); toggleRadial(true); }); });
  var bcb=byId('bmCloseBubble'); if(bcb) bcb.addEventListener('click', closeBandMenu);
  var bom=byId('bmOpenMap'); if(bom) bom.addEventListener('click', function(){ closeBandMenu(); openFullMap(); });
  var bct=byId('btnConfirmTransfer'); if(bct) bct.addEventListener('click', doTransfer);
  var bxt=byId('btnCancelTransfer'); if(bxt) bxt.addEventListener('click', function(){ pendingTransferId=null; closeModals(); openCollection(); });
}

// ---------- ACTIONS ----------
function nearest(list, maxD){
  var best=null, bd=maxD;
  list.forEach(function(o){ if(o.mesh && !o.mesh.visible) return; var d=Math.hypot(playerMesh.position.x-o.x, playerMesh.position.z-o.z); if(d<bd){bd=d;best=o;} });
  return best;
}
function nearestShard(maxD){
  var best=null, bd=maxD;
  shardMeshes.forEach(function(s){ if(!s.mesh.visible) return; var d=Math.hypot(playerMesh.position.x-s.x, playerMesh.position.z-s.z); if(d<bd){bd=d;best=s;} });
  return best;
}
var currentWild=null, lastNoneToast=0, currentBondDest=null;
function bondDestinations(){
  // Choose-a-sanctuary (mockup): home region by default, plus every
  // linked sanctuary and Crosshaven. Full sanctuaries are listed
  // but cannot be chosen until upgraded.
  ensureProgress();
  var ids=[draft.homeRegion];
  REGIONS.forEach(function(r){ if(r.id!==draft.homeRegion && player.band && player.band[r.id]) ids.push(r.id); });
  ids.push('crosshaven');
  return ids.map(function(id){
    var res=residentsAt(id).length, cap=sanctCapacity(id);
    return {id:id, label:sanctLabel(id), residents:res, capacity:cap, full:res>=cap};
  });
}
function nearestWild(maxD){
  var best=null, bd=maxD;
  wildKinari.forEach(function(w){ var d=Math.hypot(playerMesh.position.x-w.mesh.position.x, playerMesh.position.z-w.mesh.position.z); if(d<bd){bd=d;best=w;} });
  return best;
}
function wildState(w){ if(!player||!player.codex) return ''; return (player.codex[w.species]==='scanned' || player.codex[w.species]==='bonded') ? 'scanned' : ''; }
function countSpecies(species){ return getCollection().filter(function(i){ return i.species===species; }).length; }
function openKinariPanel(w){
  if(!player.codex) player.codex={};
  currentWild=w;
  var k=KINARI[w.species], info=WILD_INFO[w.species], st=wildState(w);
  byId('kinName').textContent = 'Wild '+k.name+' · The '+regionById(w.region).name+' Road';
  var btns=byId('kinBtns'); btns.innerHTML='';
  function addBtn(label, fn, primary){
    var b=document.createElement('button'); b.type='button'; b.className='btn'+(primary?' primary':''); b.textContent=label;
    b.addEventListener('click', fn); btns.appendChild(b); return b;
  }
  if(st==='scanned'){
    var owned=countSpecies(w.species);
    byId('kinText').innerHTML = '<b>Behaviour:</b> '+info.behaviour+'<br><b>Approach:</b> '+info.clue+'<br><span style="color:var(--muted)">The ★ approach is the one its behaviour suggests.</span>'
      + (owned ? '<br><span style="color:var(--gold2)">You already have '+owned+' '+k.name+' in your collection — duplicates are welcome; each one is its own Kinari in your bag.</span>' : '');
    var dests=bondDestinations();
    if(!currentBondDest || !dests.some(function(d){ return d.id===currentBondDest && !d.full; })){
      var firstOpen=dests.filter(function(d){ return !d.full; })[0];
      currentBondDest=firstOpen ? firstOpen.id : draft.homeRegion;
    }
    if(dests.length>1){
      var destWrap=document.createElement('div'); destWrap.className='bond-dest';
      destWrap.innerHTML='<div class="bond-dest-title">Send '+k.name+' to live at:</div>';
      dests.forEach(function(d){
        var db=document.createElement('button'); db.type='button';
        db.className='btn bond-dest-btn'+(currentBondDest===d.id?' primary':'');
        db.disabled=d.full;
        db.textContent=(currentBondDest===d.id?'✦ ':'')+d.label+' — '+d.residents+' / '+d.capacity+' residents'+(d.full?' (full — upgrade to house more)':'');
        db.addEventListener('click', function(){ currentBondDest=d.id; openKinariPanel(w); });
        destWrap.appendChild(db);
      });
      btns.appendChild(destWrap);
    }
    addBtn((info.approach==='care'?'★ ':'')+'Care — Offer trail treats (1 Essence)', function(){ bondWild('care'); });
    addBtn((info.approach==='challenge'?'★ ':'')+'Challenge — A friendly trial (15 Unity)', function(){ bondWild('challenge'); });
    addBtn((info.approach==='help'?'★ ':'')+'Help — Lend a hand on its road', function(){ bondWild('help'); });
    addBtn('Leave It Be', function(){ closeModals(); });
  } else {
    byId('kinText').textContent = 'A wild '+k.name+' — '+k.species+' of the '+regionById(w.region).name+' road. '+k.desc+' Your Unity Band hums: scan it first to learn its behaviour before you approach. Bonding is never by combat alone.';
    addBtn('Scan with the Unity Band', function(){
      triggerCharAction('scan');
      player.codex[w.species]='scanned'; tone(920,.25); gainXP(10);
      bumpStat('scans',1); gainHonour(w.region, 10, 'Kinari scanned'); checkAchievements();
      toast('Scanned '+k.name+' — its behaviour is recorded in your World Codex. +10 XP', 3200);
      updateHUD(); openKinariPanel(w);
    }, true);
    addBtn('Step Back', function(){ closeModals(); });
  }
  openModal('kinariModal');
}
function bondWild(method){
  var w=currentWild; if(!w||!player) return;
  if(!player.codex) player.codex={};
  var k=KINARI[w.species], info=WILD_INFO[w.species];
  if(method==='care'){
    if(player.essence<1){ toast('Care needs 1 Essence for trail treats — gather from trees, rocks and shades first.'); return; }
    player.essence-=1;
  }
  if(method==='challenge'){
    if(player.unity<15){ toast('A fair challenge needs 15 Unity — let your bond energy recover first.'); return; }
    player.unity-=15;
  }
  if(method==='help'){
    if(nearestShade(8)){ toast('A Hollow shade is troubling '+k.name+' nearby — drive it off first, then help.'); return; }
  }
  triggerCharAction('bond');
  player.codex[w.species]='bonded';
  player.gold+=10; closeModals(); tone(720,.3);
  gainXP(method===info.approach ? 40 : 30);
  var how = method==='care' ? 'You kneel, offer the treats slowly, and let '+k.name+' come to you. It does — nose first, then trust.'
    : method==='challenge' ? 'The trial is fair and joyful — a contest of nerve, not harm. '+k.name+' yields with a delighted cry, and chooses you.'
    : 'You set its road to rights together, side by side. By the end, '+k.name+' is walking in step with you.';
  // The Unity Band opens a portal: the bonded Kinari steps through to
  // the player's home-region sanctuary, where it will live. The loop
  // animates the departure and the arrival. Every bond adds a NEW
  // individual to the collection — duplicates included.
  ensureCollection(); ensureProgress();
  var destId=currentBondDest||draft.homeRegion;
  var destFull=residentsAt(destId).length>=sanctCapacity(destId);
  if(destFull){
    var openDest=bondDestinations().filter(function(d){ return !d.full; })[0];
    if(openDest){ destId=openDest.id; toast(sanctLabel(currentBondDest||draft.homeRegion)+' is full — '+k.name+' will live at '+openDest.label+' instead. Upgrade a sanctuary to house more Kinari.', 5200); }
  }
  var inst=makeKinariInstance(w.species, {homeRegion:destId, originRegion:w.region});
  inst.metAt=currentAreaName();
  player.collection.push(inst);
  w.bondedInstanceId=inst.id;
  syncResidentsListFromCollection();
  bumpStat('bonds',1); if(typeof dexNoteBonded==='function') dexNoteBonded(w.species);
  gainHonour(w.region, 40, 'Kinari bonded');
  checkAchievements();
  var homeR=(destId==='crosshaven') ? {name:'Crosshaven Great'} : regionById(destId);
  spawnPortal(w.mesh.position.x, w.mesh.position.z, k.color, 1.9);
  /* V2.6.3 Batch E: bond sparkle burst around the newly bonded Kinari. */
  if(window.EoUEffects) EoUEffects.burst(w.mesh.position.x, w.mesh.position.y+1.0, w.mesh.position.z, k.color, 1);
  w.departing=true;
  departures.push({w:w, t:0, dur:1.5, species:w.species, instanceId:inst.id});
  toast('Bonded! '+k.name+' joins your collection ('+player.collection.length+' Kinari) · +10 Coins', 4200);
  showDialogue(k.name+' — Bonded', how+' Then your Unity Band flares — a portal of '+k.element+' light opens beside '+k.name+', and it steps through to the '+homeR.name+' Sanctuary, where it will live. It is now in your Kinari Collection — open the Unity Band menu (gold ✦ button) and tap View Kinari Collection to see it, heal it, or make it your active companion, from anywhere.');
  updateHUD();
}
function openResidentPanel(rs){
  currentWild=null;
  var k=KINARI[rs.species], inst=findInstance(rs.instanceId), home=regionById((inst&&inst.homeRegion)||draft.homeRegion);
  var others=residentsAt((inst&&inst.homeRegion)||draft.homeRegion).filter(function(i){ return i.id!==rs.instanceId; }).map(function(i){ return KINARI[i.species].name; });
  byId('kinName').textContent = k.name+' — Your '+home.name+' Sanctuary';
  byId('kinText').textContent = k.name+' lives here at your '+home.name+' sanctuary — it came through the Unity Band portal the moment you bonded, and this is its home now. It wanders the sanctuary grounds, bright-eyed and glad to see you.'
    + (inst ? ' Bond Level '+inst.bondLevel+' · Health '+Math.ceil(inst.hp)+' / '+inst.maxHp+'. You can heal it or make it your companion from the Kinari Collection in the Unity Band menu — no need to travel here.' : '')
    + (others.length ? ' Also living here: '+others.join(', ')+'.' : ' Bond more wild Kinari on the roads and they will come through the portal to join it here.');
  var btns=byId('kinBtns'); btns.innerHTML='';
  function addBtn(label, fn, primary){
    var b=document.createElement('button'); b.type='button'; b.className='btn'+(primary?' primary':''); b.textContent=label;
    b.addEventListener('click', fn); btns.appendChild(b); return b;
  }
  addBtn('Greet '+k.name, function(){
    triggerCharAction('bond'); tone(840,.2); closeModals();
    toast(k.name+' bounds over, delighted — the bond holds strong at your '+home.name+' sanctuary.', 3000);
  }, true);
  addBtn('View in Kinari Collection', function(){ closeModals(); openCollection(); });
  addBtn('Travel On', function(){ closeModals(); });
  openModal('kinariModal');
}
// ---------- Unity Band menu ----------
function isBandMenuOpen(){ var m=byId('bandMenu'); return !!(m && m.classList.contains('open')); }
function renderBandMenu(){
  if(!player) return;
  ensureCollection();
  if(typeof renderBatch2Panels==='function') renderBatch2Panels();
  var k=getCompanionDef();
  var set=function(id,v){ var el=byId(id); if(el) el.textContent=v; };
  set('bmWood', player.wood); set('bmStone', player.stone); set('bmEssence', player.essence); set('bmCoins', player.gold);
  set('bmShards', player.shards);
  var sr=byId('bmShardRow'); if(sr) sr.style.display=(player.quest>=3 && player.quest<=5)?'':'none';
  var cr=byId('bmCharmRow'); if(cr) cr.style.display=player.flameCharm?'':'none';
  var actI=getActiveInstance();
  set('bmKinariLine', k.name+' the '+k.species+' · '+k.skill+' / '+k.surge+(actI ? ' · Bond Lv '+actI.bondLevel+' · HP '+Math.ceil(actI.hp)+'/'+actI.maxHp : ''));
  set('bmKinariBond', 'Active companion');
  var homeR2=regionById(draft.homeRegion);
  set('bmResidentsLine', 'At your '+homeR2.name+' Sanctuary');
  var rn=getCollection().filter(function(i){ return i.id!==player.activeKinariId; }).map(function(i){ return KINARI[i.species].name; });
  set('bmResidents', rn.length ? rn.join(' · ') : 'None yet');
  set('bmCollectionCount', player.collection.length+' Kinari');
  // Portrait tiles on the Kinari sub-page — one per bonded Kinari,
  // each a cached render of that species' own 3D model. Tapping a
  // tile opens that Kinari's detail view.
  var strip=byId('bmKinariStrip');
  if(strip){
    strip.innerHTML='';
    var tiles=getCollection().slice();
    tiles.sort(function(a,b){ if(a.id===player.activeKinariId) return -1; if(b.id===player.activeKinariId) return 1; return 0; });
    tiles.forEach(function(inst){
      var k2=KINARI[inst.species];
      var url2=(typeof kinariPortraitURLFor==='function') ? kinariPortraitURLFor(inst.species) : null;
      var tile=document.createElement('button'); tile.type='button';
      tile.className='bm-kin-tile'+(inst.id===player.activeKinariId?' live':'');
      tile.setAttribute('aria-label', k2.name+' — see this Kinari up close');
      tile.innerHTML=(url2 ? '<img src="'+url2+'" alt="">' : '<span class="bm-kin-fallback" style="color:'+k2.css+'" aria-hidden="true">'+k2.name.charAt(0)+'</span>')
        +'<span class="bm-kin-name" style="color:'+k2.css+'">'+k2.name+'</span>'
        +'<span class="bm-kin-sub">'+(inst.id===player.activeKinariId ? '✦ Active' : (jobForInstance(inst.id) ? '🔨 Working' : 'Bond Lv '+(inst.bondLevel||1)))+'</span>';
      (function(id){ tile.addEventListener('click', function(){ openKinariDetail(id); }); })(inst.id);
      strip.appendChild(tile);
    });
  }
  var q=questInfo(); set('bmQuestTitle', q[0]); set('bmQuestText', q[1]);
  var ks=byId('bmKinariSkill'); if(ks) ks.textContent=k.skill+(cds.skill>0?' ('+cds.skill.toFixed(1)+'s)':'');
  var sg=byId('bmSurge'); if(sg) sg.textContent=k.surge+(cds.surge>0?' ('+cds.surge.toFixed(1)+'s)':' · 25 Unity');
  renderSanctuariesList();
}
function openBandMenu(){ renderBandMenu(); showSanctListView(); setBandPanel('home'); var m=byId('bandMenu'); if(m) m.classList.add('open'); }
function closeBandMenu(){ stopSanctDetailTimer(); var m=byId('bandMenu'); if(m) m.classList.remove('open'); }
function toggleBandMenu(){ if(isBandMenuOpen()) closeBandMenu(); else openBandMenu(); }
// Midway menu sub-pages — only one page shows at a time. The menu
// opens on its home page (just the destinations); each destination
// is its own sub-page with a Back button returning here.
function setBandPanel(name){
  document.querySelectorAll('#bandMenuSheet .bm-panel').forEach(function(p){ p.classList.toggle('active', p.getAttribute('data-bmpanel')===name); });
  if(name!=='sanct') stopSanctDetailTimer();
  if(name==='sanct'){ showSanctListView(); renderSanctuariesList(); }
  if(typeof renderBatch2Panels==='function') renderBatch2Panels(true);
}
function kinariAtSanctuary(regionId){
  // Kinari live at the sanctuary chosen when they were bonded (home
  // region by default; any linked sanctuary, Crosshaven included).
  return residentsAt(regionId);
}
function teleportToSanctuary(regionId){
  if(!player || !playerMesh) return;
  if(typeof b6Inside!=='undefined'&&b6Inside){ b6Inside=null; b6Return=null; if(typeof b6CamSave!=='undefined'&&b6CamSave){ camDist=b6CamSave.dist; camPitch=b6CamSave.pitch; b6CamSave=null; } }
  var label, x, z;
  if(regionId==='crosshaven'){ label='Crosshaven — Great Sanctuary'; x=0; z=16; }
  else {
    var r=regionById(regionId);
    if(!player.band || !player.band[r.id]){ toast(r.name+' Sanctuary is not linked yet — visit it in person and attune it (Interact) first.'); return; }
    label=r.name+' Sanctuary'; x=r.x; z=r.z+14;
  }
  var cs=clearSpot(x,z,0.4); x=cs[0]; z=cs[1];
  if(typeof spawnPortal==='function') spawnPortal(playerMesh.position.x, playerMesh.position.z, 0xd9a441, 1.5);
  playerMesh.position.set(x, 0, z); moveTarget=null;
  if(kinariMesh) kinariMesh.position.set(x-1.4, 0, z+1);
  if(typeof drawMinimap==='function'){ try{ drawMinimap(); }catch(e){} } // redraw NOW — never show the pre-teleport area
  closeBandMenu(); closeModals();
  if(typeof spawnPortal==='function') spawnPortal(x, z, 0xd9a441, 1.5);
  bumpStat('teleports',1); checkAchievements();
  toast('The Unity Band carries you to '+label+'.');
  updateHUD();
}
// ---------- SANCTUARY JOBS ----------
// Per the design docs, sanctuaries are homes for bonded Kinari, and
// sanctuary jobs use suitable non-rostered Kinari (residents — never
// the active companion), with a daily limit of three jobs per day.
// That cap is kept exactly: player.jobsToday counts jobs STARTED
// today across all sanctuaries, and resets when the in-game day
// rolls over at midnight (see updateDayNight). Each sanctuary has
// three work slots. A job's duration and reward are stated up front,
// before it is started. Jobs run on real timestamps (endsAt), so
// progress persists in the save and a job can finish while the game
// is closed — it waits, ready to collect. A working Kinari is in
// exactly one place: it cannot be made active companion or
// transferred until its job is done and collected.
var SANCT_JOBS_PER_DAY=3, SANCT_JOB_REST_PCT=0.3, SANCT_RECOVER_SECS=120;
// Job catalogue from Phil's sanctuary mockup (Overview/Kinari/Jobs/
// Upgrades; Garden/Forge/Gathering/Rest cards with Assigned /
// Available / Recovering state pills). Garden takes two helpers and
// loves Verdant and Tide Kinari; a Good match earns half as much
// again. Legacy job ids from earlier saves map onto the catalogue
// with identical rewards, so in-flight jobs finish gracefully.
var SANCT_JOBS=[
  {id:'garden',    icon:'🌿', name:'Garden',    secs:60,  reward:{essence:6},          affinities:['Verdant','Tide'], maxHelpers:2,
   desc:'Grow food with Verdant and Tide Kinari.', produce:'Berries · Herbs — produces food materials'},
  {id:'forge',     icon:'🔨', name:'Forge',     secs:180, reward:{gold:18, essence:3}, affinities:['Ember','Terra'],  maxHelpers:1,
   desc:'Refine materials and craft items.', produce:'Refined materials for the sanctuary'},
  {id:'gathering', icon:'🧺', name:'Gathering', secs:120, reward:{gold:14},             affinities:[],                 maxHelpers:1,
   desc:'Collect resources around the sanctuary.', produce:'Sanctuary supplies from the surrounding land'},
  {id:'rest',      icon:'🌙', name:'Rest',      secs:60,  reward:{},                    affinities:[],                 maxHelpers:1,
   desc:'Recover energy and build bonds.', produce:'Full health, a deeper bond, and recovery cleared'}
];
var SANCT_JOB_LEGACY={tend:'garden', gather:'gathering', repair:'forge'};
var sanctJobSeq=1;
function sanctJobDef(jobId){
  var id=SANCT_JOB_LEGACY[jobId]||jobId;
  for(var i=0;i<SANCT_JOBS.length;i++) if(SANCT_JOBS[i].id===id) return SANCT_JOBS[i];
  return SANCT_JOBS[0];
}
function jobGoodMatch(def, inst){ return !!(def.affinities.length && KINARI[inst.species] && def.affinities.indexOf(KINARI[inst.species].element)>=0); }
function jobRewardFor(def, goodMatch){
  var r={}, k;
  for(k in def.reward) r[k]=goodMatch ? Math.round(def.reward[k]*1.5) : def.reward[k];
  return r;
}
function jobStateAt(sanctId, def){
  // Mockup state pill for a job card at one sanctuary.
  var here=jobsAtSanctuary(sanctId).filter(function(j){ return sanctJobDef(j.jobId).id===def.id; });
  if(here.length) return {key:'assigned', label:'Assigned', jobs:here};
  var resting=residentsAt(sanctId).filter(kinariRecovering);
  if(def.id==='rest' && resting.length) return {key:'recovering', label:'Recovering', jobs:[]};
  return {key:'available', label:'Available', jobs:[]};
}
function sanctWellbeing(id){
  var res=residentsAt(id);
  if(!res.length) return 'Quiet — no Kinari live here yet.';
  var tired=res.filter(function(i){ return i.hp<i.maxHp*SANCT_JOB_REST_PCT; }).length;
  var resting=res.filter(kinariRecovering).length;
  if(tired) return 'Needs care — '+tired+' Kinari '+(tired===1?'is':'are')+' very tired. Heal or rest them.';
  if(resting) return 'Resting — '+resting+' Kinari recovering after work, safe at home.';
  return 'Comfortable — Fed, safe and in a familiar habitat.';
}
function sanctRewardText(reward){
  var parts=[];
  if(reward.gold) parts.push('+'+reward.gold+' Coins');
  if(reward.essence) parts.push('+'+reward.essence+' Essence');
  if(reward.wood) parts.push('+'+reward.wood+' Wood');
  if(reward.stone) parts.push('+'+reward.stone+' Stone');
  return parts.join(' · ');
}
function ensureSanctJobs(){
  if(!player) return;
  if(!Array.isArray(player.sanctuaryJobs)) player.sanctuaryJobs=[];
  if(typeof player.gameDay!=='number' || player.gameDay<1) player.gameDay=1;
  if(player.jobsDay!==player.gameDay){ player.jobsDay=player.gameDay; player.jobsToday=0; }
  if(typeof player.jobsToday!=='number') player.jobsToday=0;
  // Drop jobs whose Kinari is no longer in the collection (old saves,
  // transfers made before this guard existed) — never strand a slot.
  player.sanctuaryJobs=player.sanctuaryJobs.filter(function(j){ return j && findInstance(j.instanceId); });
  player.sanctuaryJobs.forEach(function(j){ var m=/^j(\d+)_/.exec(j.id||''); if(m) sanctJobSeq=Math.max(sanctJobSeq, parseInt(m[1],10)+1); });
}
function jobsAtSanctuary(sanctId){ ensureSanctJobs(); return player.sanctuaryJobs.filter(function(j){ return j.sanctuaryId===sanctId; }); }
function jobForInstance(instId){ ensureSanctJobs(); for(var i=0;i<player.sanctuaryJobs.length;i++) if(player.sanctuaryJobs[i].instanceId===instId) return player.sanctuaryJobs[i]; return null; }
function isKinariWorking(instId){ return !!jobForInstance(instId); }
function sanctJobsLeftToday(){ ensureSanctJobs(); return Math.max(0, SANCT_JOBS_PER_DAY-(player.jobsToday||0)); }
function sanctJobReady(job){ return Date.now()>=job.endsAt; }
function fmtJobClock(ms){
  var s=Math.max(0, Math.ceil(ms/1000));
  var m=Math.floor(s/60), ss=s%60;
  return m+':'+(ss<10?'0':'')+ss;
}
function kinariWorkBlock(inst, sanctId, jobId){
  // Why this Kinari cannot be put to work right now, or '' if it can.
  // The Rest job is the exception: it is FOR tired/recovering Kinari.
  if(!player) return 'No explorer yet';
  if(inst.id===player.activeKinariId) return 'Travelling with you — only Kinari living at a sanctuary can work';
  if((inst.homeRegion||draft.homeRegion)!==sanctId) return 'Lives at another sanctuary';
  if(jobForInstance(inst.id)) return 'Already working';
  var def=jobId ? sanctJobDef(jobId) : null;
  if(kinariRecovering(inst) && (!def || def.id!=='rest'))
    return 'Recovering after its last job — ready in '+fmtJobClock(inst.recoveringUntil-Date.now())+', or assign the Rest job';
  if((inst.energy==null?80:inst.energy)<20 && (!def || def.id!=='rest'))
    return 'Too tired to work — energy low. Feed or Rest '+KINARI[inst.species].name+' first';
  if(inst.hp < inst.maxHp*SANCT_JOB_REST_PCT && (!def || def.id!=='rest'))
    return 'Too tired to work — heal '+KINARI[inst.species].name+' in the Kinari Collection, or assign the Rest job';
  return '';
}
function kinariStateLabel(inst){
  if(inst.id===player.activeKinariId) return {key:'active', label:'✦ Travelling with you'};
  var job=jobForInstance(inst.id);
  if(job) return {key:'working', label:'🔨 Working: '+sanctJobDef(job.jobId).name+(sanctJobReady(job)?' — ready to collect':'')};
  if(kinariRecovering(inst)) return {key:'recovering', label:'🌙 Recovering '+fmtJobClock(inst.recoveringUntil-Date.now())};
  return {key:'available', label:'Available'};
}
function assignSanctJob(sanctId, instId, jobId){
  if(!player) return false;
  ensureSanctJobs();
  var inst=findInstance(instId); if(!inst) return false;
  var def=sanctJobDef(jobId);
  var block=kinariWorkBlock(inst, sanctId, def.id);
  if(block){ toast(block+'.'); return false; }
  if(jobsAtSanctuary(sanctId).length>=sanctSlots(sanctId)){ toast('All '+sanctSlots(sanctId)+' work slots at this sanctuary are busy — upgrade the sanctuary for another slot.'); return false; }
  var sameJob=jobsAtSanctuary(sanctId).filter(function(j){ return sanctJobDef(j.jobId).id===def.id; }).length;
  if(sameJob>=def.maxHelpers){ toast(def.name+' already has its '+(def.maxHelpers===1?'helper':def.maxHelpers+' helpers')+' here.'); return false; }
  if(sanctJobsLeftToday()<=0){ toast('That is the day\u2019s three sanctuary jobs used — the limit resets when a new in-game day dawns.'); return false; }
  var now=Date.now(), good=jobGoodMatch(def, inst);
  player.sanctuaryJobs.push({id:'j'+(sanctJobSeq++)+'_'+instId, instanceId:instId, sanctuaryId:sanctId, jobId:def.id,
    startedAt:now, endsAt:now+def.secs*1000, notified:false, goodMatch:good});
  player.jobsToday=(player.jobsToday||0)+1;
  saveGame(false);
  tone(660,.2);
  var rewardText=def.id==='rest' ? 'full health and a deeper bond' : sanctRewardText(jobRewardFor(def, good))+(good?' (Good match bonus)':'');
  toast(KINARI[inst.species].name+' starts work: '+def.name+' — done in '+Math.round(def.secs/60)+' min, reward '+rewardText+'.', 4200);
  return true;
}
function collectSanctJob(jobKey){
  if(!player) return false;
  ensureSanctJobs();
  var job=null;
  for(var i=0;i<player.sanctuaryJobs.length;i++) if(player.sanctuaryJobs[i].id===jobKey) job=player.sanctuaryJobs[i];
  if(!job || !sanctJobReady(job)) return false;
  var def=sanctJobDef(job.jobId), inst=findInstance(job.instanceId);
  var reward=jobRewardFor(def, !!job.goodMatch);
  if(reward.gold) player.gold+=reward.gold;
  if(reward.essence) player.essence+=reward.essence;
  if(reward.wood) player.wood+=reward.wood;
  if(reward.stone) player.stone+=reward.stone;
  player.sanctuaryJobs=player.sanctuaryJobs.filter(function(j){ return j.id!==jobKey; });
  bumpStat('jobs',1);
  sanctState(job.sanctuaryId).harmony+=2;
  if(job.sanctuaryId!=='crosshaven') gainHonour(job.sanctuaryId, 15, 'sanctuary work');
  var tail='';
  if(inst && def.id==='rest'){
    inst.hp=inst.maxHp; inst.recoveringUntil=0;
    gainBondXP(inst, 10);
    bumpStat('rests',1);
    tail=' — fully rested, health restored and your bond deepens';
  } else if(inst){
    // After work comes recovery: two minutes resting at the
    // sanctuary before this Kinari is Available again (the Rest
    // job clears it early). Working/recovering Kinari cannot be
    // made companion or transferred.
    inst.recoveringUntil=Date.now()+SANCT_RECOVER_SECS*1000;
    tail=' — now recovering for '+Math.round(SANCT_RECOVER_SECS/60)+' min';
  }
  saveGame(false);
  tone(880,.25);
  toast((inst? KINARI[inst.species].name : 'Your Kinari')+' finished '+def.name+(def.id==='rest' ? tail+'.' : ' — reward collected: '+sanctRewardText(reward)+(job.goodMatch?' (Good match)':'')+tail+'.'), 4600);
  checkAchievements();
  updateHUD();
  return true;
}
function cancelSanctJob(jobKey){
  // The mockup's Change button: free the helper to choose another.
  // The day's started-job count is not refunded — stated in the toast.
  if(!player) return false;
  ensureSanctJobs();
  var job=null;
  player.sanctuaryJobs.forEach(function(j){ if(j.id===jobKey) job=j; });
  if(!job) return false;
  var inst=findInstance(job.instanceId);
  player.sanctuaryJobs=player.sanctuaryJobs.filter(function(j){ return j.id!==jobKey; });
  saveGame(false);
  toast((inst? KINARI[inst.species].name : 'Your Kinari')+' steps away from '+sanctJobDef(job.jobId).name+' — choose a new helper. (Today\u2019s started-job count stays used.)', 4200);
  return true;
}
var sanctJobCheckT=0;
function checkSanctJobs(dt){
  // Runs from the game loop (throttled): when a job finishes while
  // playing, say so once — the reward itself is collected from the
  // sanctuary page, so nothing is granted silently.
  if(!player) return;
  sanctJobCheckT-=dt; if(sanctJobCheckT>0) return; sanctJobCheckT=1;
  ensureSanctJobs();
  var changed=false;
  player.sanctuaryJobs.forEach(function(j){
    if(!j.notified && sanctJobReady(j)){
      j.notified=true; changed=true;
      var inst=findInstance(j.instanceId), def=sanctJobDef(j.jobId);
      var where=j.sanctuaryId==='crosshaven' ? 'Crosshaven' : regionById(j.sanctuaryId).name;
      toast((inst? KINARI[inst.species].name : 'A Kinari')+' has finished '+def.name+' at the '+where+' Sanctuary — '+(def.id==='rest' ? 'collect its rest in the Sanctuaries page.' : 'its reward ('+sanctRewardText(jobRewardFor(def, !!j.goodMatch))+') is ready to collect in the Sanctuaries page.'), 4600);
      tone(760,.2);
    }
  });
  if(changed) saveGame(false);
}
// ---------- SANCTUARIES LIST + DETAIL (residents & work slots) ----------
var sanctDetailId=null, sanctDetailTimer=null;
function showSanctListView(){
  sanctDetailId=null; stopSanctDetailTimer();
  var l=byId('bmSanctList'), d=byId('bmSanctDetail'), h=byId('bmSanctHint');
  if(l) l.style.display='';
  if(d) d.style.display='none';
  if(h) h.style.display='';
}
function stopSanctDetailTimer(){ if(sanctDetailTimer){ clearInterval(sanctDetailTimer); sanctDetailTimer=null; } }
function openSanctuaryDetail(id){
  sanctDetailId=id; sanctDetailTab='overview'; sanctAssignJobId=null;
  var l=byId('bmSanctList'), d=byId('bmSanctDetail'), h=byId('bmSanctHint');
  if(l) l.style.display='none';
  if(h) h.style.display='none';
  if(d) d.style.display='';
  renderSanctuaryDetail();
  stopSanctDetailTimer();
  sanctDetailTimer=setInterval(updateSanctJobTimers, 1000);
}
function sanctDetailLabel(id){
  if(id==='crosshaven') return {label:'Crosshaven — Great Sanctuary', sub:'Central hub · always linked', linked:true};
  var r=regionById(id), on=!!(player.band && player.band[r.id]);
  return {label:r.name+' Sanctuary', sub:r.affinity+' segment '+(on?'lit':'dark')+(r.id===draft.homeRegion?' · Your home sanctuary':''), linked:on};
}
// Sanctuary detail tabs (mockup: Overview | Kinari | Jobs |
// Upgrades, Residents x/y + Resting pills top-right). Phone-stacked:
// tab row wraps, cards stack, one column throughout.
var sanctDetailTab='overview', sanctAssignJobId=null, sanctAssignInstId=null;
function sanctPillsHTML(id){
  var res=residentsAt(id);
  return '<span class="sanct-pill on">Residents '+res.length+' / '+sanctCapacity(id)+'</span>'
       + '<span class="sanct-pill resting">🌙 Resting '+restingCount(id)+'</span>';
}
function renderSanctuaryDetail(){
  var d=byId('bmSanctDetail'); if(!d || !player || !sanctDetailId) return;
  ensureSanctJobs(); ensureProgress();
  var id=sanctDetailId, info=sanctDetailLabel(id);
  var residentsHere=residentsAt(id);
  var jobs=jobsAtSanctuary(id);
  var left=sanctJobsLeftToday();
  var st=sanctState(id);
  var html='';
  html+='<button class="btn sanct-back" id="sanctBackBtn" type="button">← All Sanctuaries</button>';
  html+='<div class="sanct-detail-head"><div><b>'+info.label+'</b><small>'+info.sub+' · Level '+st.level+' sanctuary</small></div>'
      + '<div class="sanct-head-pills"><span class="sanct-pill'+(info.linked?' on':'')+'">'+(info.linked?'● Linked':'○ Not linked')+'</span>'+sanctPillsHTML(id)+'</div></div>';
  html+='<div class="sanct-tabs" role="tablist" aria-label="Sanctuary sections">'
      + ['overview','kinari','jobs','upgrades'].map(function(t){
          return '<button type="button" role="tab" aria-selected="'+(sanctDetailTab===t)+'" class="sanct-tab'+(sanctDetailTab===t?' sel':'')+'" data-sanct-tab="'+t+'">'+t.charAt(0).toUpperCase()+t.slice(1)+'</button>';
        }).join('')
      + '</div>';

  if(sanctDetailTab==='overview'){
    var ready=jobs.filter(sanctJobReady).length;
    html+='<div class="sanct-sec-title">Overview</div>';
    html+='<div class="sanct-overview-grid">'
      + '<div class="sanct-stat"><b>Level '+st.level+'</b><span>Sanctuary level</span></div>'
      + '<div class="sanct-stat"><b>'+residentsHere.length+' / '+sanctCapacity(id)+'</b><span>Residents</span></div>'
      + '<div class="sanct-stat"><b>'+restingCount(id)+'</b><span>Resting / recovering</span></div>'
      + '<div class="sanct-stat"><b>'+jobs.length+' / '+sanctSlots(id)+'</b><span>Work slots busy'+(ready?' · '+ready+' ready':'' )+'</span></div>'
      + '<div class="sanct-stat"><b>'+st.harmony+'</b><span>Harmony</span></div>'
      + '<div class="sanct-stat"><b>'+left+' left</b><span>Jobs today ('+(player.jobsToday||0)+' of '+SANCT_JOBS_PER_DAY+' started)</span></div>'
      + '</div>';
    html+='<p class="sr-status" style="color:#d7e4d7">Wellbeing: '+sanctWellbeing(id)+'</p>';
    if(id==='crosshaven') html+='<p class="bm-panel-hint">The Great Sanctuary is the continent’s hub — and now a home too: when you bond a Kinari you may choose to send it here, as well as to any linked regional sanctuary.</p>';
    else if(!info.linked) html+='<p class="bm-panel-hint">Not linked yet — visit this sanctuary in person and attune it (Interact) to open instant travel and upgrades here. You can still see who lives here and put them to work.</p>';
    html+='<div class="sanct-actions sanct-overview-actions">';
    if(info.linked) html+='<button class="btn primary" id="sanctDetailTeleport" type="button">✦ Teleport Here</button>';
    html+='<button class="btn" id="sanctViewHabitat" type="button">🌿 View Habitat</button>';
    html+='</div>';
  }

  if(sanctDetailTab==='kinari'){
    html+='<div class="sanct-sec-title">Kinari living here</div>';
    if(!residentsHere.length){
      var natives = id==='crosshaven' ? '' : ' Native Kinari here: '+KINARI[regionById(id).kinari].name+(regionById(id).kinari2 ? ' and '+KINARI[regionById(id).kinari2].name : '')+'.';
      html+='<div class="sanct-empty-note">No Kinari live here yet. Bond wild Kinari out on the roads and choose this sanctuary as their home through the portal.'+natives+'</div>';
    } else {
      var idleHere=residentsHere.filter(function(i){ return !jobForInstance(i.id); });
      var bulkDests=moveDestinations(id);
      if(bulkDests.length&&idleHere.length){
        html+='<p class="sr-status" style="color:#d7e4d7">Spread residents across attuned sanctuaries so more can work at once — each sanctuary has its own work slots. Moving cancels a working Kinari’s job (slot freed, no reward); recovery carries over; it is not a Codex transfer.</p><div class="job-opts">';
        bulkDests.forEach(function(destId){
          var res2=residentsAt(destId).length, cap2=sanctCapacity(destId);
          var free2=sanctSlots(destId)-jobsAtSanctuary(destId).length;
          html+='<button type="button" class="btn" data-sanct-move-all="'+destId+'"'+(res2>=cap2?' disabled':'')+'><b>⛩ Move all idle ('+idleHere.length+') → '+sanctLabel(destId)+'</b><span>Residents '+res2+' / '+cap2+' · '+free2+' free work slots</span></button>';
        });
        html+='</div>';
      }
      residentsHere.forEach(function(inst){
        var k=KINARI[inst.species], state=kinariStateLabel(inst);
        var rp=(typeof kinariPortraitURLFor==='function') ? kinariPortraitURLFor(inst.species) : null;
        html+='<div class="sanct-resident"><div class="sr-head">'
          +(rp ? '<img class="sr-pic" src="'+rp+'" alt="'+k.name+' — a render of its 3D model">' : '')
          +'<div style="flex:1;min-width:0"><b style="color:'+k.css+'">'+k.name+'</b> <span style="color:var(--muted)">— '+k.species+'</span><small>'+k.element+' affinity</small></div>'
          +'<span class="job-state-pill '+state.key+'">'+state.label+'</span></div>'
          +'<div class="sr-meta"><span>♥ Bond Level <b style="color:#fff">'+(inst.bondLevel||1)+'</b></span><span>Health <b style="color:#fff">'+Math.ceil(inst.hp)+' / '+inst.maxHp+'</b></span></div>';
        var job=jobForInstance(inst.id);
        if(job){
          var jd=sanctJobDef(job.jobId), ready=sanctJobReady(job);
          html+='<p class="sr-status" style="color:'+(ready?'var(--gold2)':'#cfe4ff')+'">'+(ready ? '✓ Finished '+jd.name+' — collect it from the Jobs tab.' : '🔨 Working — '+jd.name+' · <span data-job-countdown="'+job.id+'">'+fmtJobClock(job.endsAt-Date.now())+'</span> left')+'</p>';
        } else if(kinariRecovering(inst)){
          html+='<p class="sr-status" style="color:#d9c8ff">🌙 Recovering — Available again in <span data-rec-countdown="'+inst.id+'">'+fmtJobClock(inst.recoveringUntil-Date.now())+'</span>, or assign the Rest job to clear it.</p>'
            +'<div class="job-opts"><button type="button" class="btn" data-job-assign="rest" data-job-inst="'+inst.id+'"><b>🌙 Rest</b><span>1 min · full health, deeper bond, recovery cleared</span></button></div>';
        } else {
          var block=kinariWorkBlock(inst, id);
          if(block) html+='<p class="sr-status" style="color:var(--muted)">'+block+'.</p>';
          else if(jobs.length>=sanctSlots(id)) html+='<p class="sr-status" style="color:var(--muted)">Available — all '+sanctSlots(id)+' work slots here are busy right now.</p>';
          else if(left<=0) html+='<p class="sr-status" style="color:var(--muted)">Available — today’s three sanctuary jobs are all used. The limit resets when a new in-game day dawns.</p>';
          else {
            html+='<p class="sr-status" style="color:#d7e4d7">Available — put '+k.name+' to work:</p><div class="job-opts">';
            SANCT_JOBS.forEach(function(jd2){
              var good=jobGoodMatch(jd2, inst);
              html+='<button type="button" class="btn" data-job-assign="'+jd2.id+'" data-job-inst="'+inst.id+'"><b>'+jd2.icon+' '+jd2.name+(good?' · Good match':'')+'</b><span>'+jd2.desc+' Takes '+Math.round(jd2.secs/60)+' min · '+(jd2.id==='rest'?'full health + bond':sanctRewardText(jobRewardFor(jd2,good)))+'</span></button>';
            });
            html+='</div>';
          }
        }
        html+='<div class="job-opts"><button type="button" class="btn" data-sanct-move-toggle="'+inst.id+'"><b>⛩ Move to…</b><span>Another attuned sanctuary — residents, capacity and free work slots shown</span></button></div>';
        if(sanctMoveInstId===inst.id) html+=sanctMoveHTML(inst,id);
        html+='</div>';
      });
    }
  }

  if(sanctDetailTab==='jobs'){
    html+='<div class="sanct-sec-title">Sanctuary Jobs</div>';
    html+='<div class="sanct-jobs-line">Jobs started today: <b>'+(player.jobsToday||0)+' of '+SANCT_JOBS_PER_DAY+'</b> · <b>'+left+'</b> left, across all sanctuaries. The daily limit is three jobs a day; it resets when a new in-game day dawns. Only Kinari living here can work here — never your active companion. A working or recovering Kinari can’t be made your companion or transferred. After work, a Kinari recovers for '+Math.round(SANCT_RECOVER_SECS/60)+' minutes; the Rest job clears recovery early.</div>';
    SANCT_JOBS.forEach(function(def){
      var state=jobStateAt(id, def);
      var here=state.jobs;
      var desc=def.id==='gathering' ? 'Collect resources around '+(id==='crosshaven'?'Crosshaven':regionById(id).name)+'.' : def.desc;
      html+='<div class="work-slot job-card"><div class="ws-head"><div><b>'+def.icon+' '+def.name+'</b><small>'+desc+'</small></div>'
          + '<span class="job-state-pill '+state.key+'">'+state.label+'</span></div>'
          + '<p class="sr-status" style="color:var(--muted);font-size:13px;margin:6px 0 0">Harvest: '+def.produce+' · Takes '+Math.round(def.secs/60)+' min · '
          + (def.id==='rest' ? 'Reward: full health + bond' : 'Reward '+sanctRewardText(def.reward)+(def.affinities.length?' · Good match ('+def.affinities.join(' / ')+') earns half as much again':''))+'</p>';
      // Assigned Kinari rows (mockup: portrait + helper / Good match + Change)
      html+='<div class="job-assigned-title">Assigned Kinari</div>';
      for(var slotI=0; slotI<def.maxHelpers; slotI++){
        var job=here[slotI];
        if(job){
          var inst=findInstance(job.instanceId), ready=sanctJobReady(job);
          var rp2=inst && typeof kinariPortraitURLFor==='function' ? kinariPortraitURLFor(inst.species) : null;
          var total=Math.max(1, job.endsAt-job.startedAt), pct=ready?100:Math.max(0,Math.min(100,(Date.now()-job.startedAt)/total*100));
          html+='<div class="job-assigned-row" data-job-slot="'+job.id+'">'
            +(rp2?'<img class="sr-pic" src="'+rp2+'" alt="">':'')
            +'<div style="flex:1;min-width:0"><b style="color:'+(inst?KINARI[inst.species].css:'#fff')+'">'+(inst?KINARI[inst.species].name:'Kinari')+'</b>'
            +'<small>'+(inst?KINARI[inst.species].element+' helper':'')+(job.goodMatch?' · Good match':'')+(ready?' · ✓ Finished':' · <span data-job-countdown="'+job.id+'">'+fmtJobClock(job.endsAt-Date.now())+'</span> left')+'</small>'
            +'<div class="ws-bar"><i data-job-bar="'+job.id+'" style="width:'+pct+'%"></i></div></div>'
            +(ready ? '<button type="button" class="btn primary" data-job-collect="'+job.id+'">Collect'+(def.id==='rest'?' Rest':' — '+sanctRewardText(jobRewardFor(def,!!job.goodMatch)))+'</button>'
                    : '<button type="button" class="btn" data-job-change="'+job.id+'">Change</button>')
            +'</div>';
        } else {
          html+='<div class="job-assigned-row empty"><div style="flex:1;min-width:0"><b>Empty helper slot</b><small>Assign a resident Kinari</small></div>'
            +'<button type="button" class="btn" data-job-pick="'+def.id+'">Assign Kinari</button></div>';
          if(sanctAssignJobId===def.id){
            var eligible=residentsHere.filter(function(i){ return !kinariWorkBlock(i, id, def.id); });
            html+='<div class="job-picker">';
            if(!residentsHere.length) html+='<p class="sr-status" style="color:var(--muted)">No Kinari live here yet — bond one and choose this sanctuary as its home.</p>';
            else if(!eligible.length) html+='<p class="sr-status" style="color:var(--muted)">No resident can take this job right now (working, recovering, or too tired).</p>';
            else eligible.forEach(function(i2){
              var good2=jobGoodMatch(def, i2);
              html+='<button type="button" class="btn" data-job-assign="'+def.id+'" data-job-inst="'+i2.id+'"><b style="color:'+KINARI[i2.species].css+'">'+KINARI[i2.species].name+'</b><span>'+KINARI[i2.species].element+' helper'+(good2?' · Good match':'')+' · Bond Lv '+(i2.bondLevel||1)+' · HP '+Math.ceil(i2.hp)+'/'+i2.maxHp+'</span></button>';
            });
            html+='</div>';
          }
        }
      }
      html+='<p class="sr-status" style="color:#d7e4d7;font-size:13px;margin:8px 0 0">Wellbeing: '+sanctWellbeing(id)+'</p>';
      html+='</div>';
    });
  }

  if(sanctDetailTab==='upgrades'){
    var next=sanctNextLevel(id);
    html+='<div class="sanct-sec-title">Upgrades</div>';
    html+='<div class="work-slot"><div class="ws-head"><div><b>'+info.label+' — Level '+st.level+'</b><small>'+sanctLevelDef(id).label+'</small></div>'
        + '<span class="job-state-pill available">Harmony '+st.harmony+'</span></div>'
        + '<p class="sr-status" style="color:#d7e4d7">Houses <b>'+sanctCapacity(id)+' Kinari</b> · <b>'+sanctSlots(id)+' work slots</b>. Delivering essence helps your sanctuaries grow, unlocking new jobs, facilities and opportunities.</p>';
    if(next){
      html+='<p class="sr-status" style="color:#d7e4d7"><b>Level '+st.level+' → Level '+next.level+'</b><br>• More Kinari can be housed ('+sanctCapacity(id)+' → '+next.capacity+')<br>• New job roles available — another work slot ('+sanctSlots(id)+' → '+next.slots+')<br>• Unlocks new facilities<br>• Increases regional harmony</p>'
        + '<button type="button" class="btn primary" id="sanctUpgradeBtn" '+(player.essence<next.cost?'disabled':'')+'>✦ Upgrade — Deliver '+next.cost+' Essence (you have '+player.essence+')</button>';
      if(!info.linked && id!==draft.homeRegion) html+='<p class="sr-status" style="color:var(--muted)">Attune this sanctuary in person before it can grow.</p>';
    } else {
      html+='<p class="sr-status" style="color:var(--gold2)">This sanctuary stands at its highest level — a grand home for its Kinari.</p>';
    }
    html+='</div>';
  }

  d.innerHTML=html;
  var back=byId('sanctBackBtn'); if(back) back.addEventListener('click', function(){ showSanctListView(); renderSanctuariesList(); });
  d.querySelectorAll('[data-sanct-tab]').forEach(function(b){
    b.addEventListener('click', function(){ sanctDetailTab=b.getAttribute('data-sanct-tab'); sanctAssignJobId=null; renderSanctuaryDetail(); });
  });
  var tp=byId('sanctDetailTeleport'); if(tp) tp.addEventListener('click', function(){ teleportToSanctuary(id); });
  var vh=byId('sanctViewHabitat');
  if(vh) vh.addEventListener('click', function(){
    if(info.linked){ teleportToSanctuary(id); }
    else {
      var r=regionById(id);
      closeBandMenu();
      if(typeof setWaypoint==='function') setWaypoint(r.x, r.z, true);
      toast('Waypoint set for the '+r.name+' Sanctuary habitat — follow the gold beacon to see it in person.', 4200);
    }
  });
  var up=byId('sanctUpgradeBtn');
  if(up) up.addEventListener('click', function(){ if(upgradeSanctuary(id)){ renderSanctuaryDetail(); renderBandMenu(); } });
  d.querySelectorAll('[data-job-pick]').forEach(function(b){
    b.addEventListener('click', function(){
      var jid=b.getAttribute('data-job-pick');
      sanctAssignJobId=(sanctAssignJobId===jid?null:jid);
      renderSanctuaryDetail();
    });
  });
  d.querySelectorAll('[data-job-assign]').forEach(function(b){
    b.addEventListener('click', function(){
      if(assignSanctJob(id, b.getAttribute('data-job-inst'), b.getAttribute('data-job-assign'))){ sanctAssignJobId=null; renderSanctuaryDetail(); }
    });
  });
  d.querySelectorAll('[data-job-collect]').forEach(function(b){
    b.addEventListener('click', function(){
      if(collectSanctJob(b.getAttribute('data-job-collect'))){ renderSanctuaryDetail(); renderBandMenu(); }
    });
  });
  d.querySelectorAll('[data-job-change]').forEach(function(b){
    b.addEventListener('click', function(){
      var job=null;
      player.sanctuaryJobs.forEach(function(j){ if(j.id===b.getAttribute('data-job-change')) job=j; });
      if(job && cancelSanctJob(job.id)){ sanctAssignJobId=sanctJobDef(job.jobId).id; renderSanctuaryDetail(); }
    });
  });
  d.querySelectorAll('[data-sanct-move-toggle]').forEach(function(b){
    b.addEventListener('click', function(){
      var iid=b.getAttribute('data-sanct-move-toggle');
      sanctMoveInstId=(sanctMoveInstId===iid?null:iid);
      renderSanctuaryDetail();
    });
  });
  d.querySelectorAll('[data-sanct-move]').forEach(function(b){
    b.addEventListener('click', function(){
      var res=moveSanctuaryResident(b.getAttribute('data-sanct-move-inst'), b.getAttribute('data-sanct-move'));
      if(res.ok){ sanctMoveInstId=null; renderSanctuaryDetail(); renderBandMenu(); }
    });
  });
  d.querySelectorAll('[data-sanct-move-all]').forEach(function(b){
    b.addEventListener('click', function(){
      moveAllIdleResidents(id, b.getAttribute('data-sanct-move-all'));
      sanctMoveInstId=null; renderSanctuaryDetail(); renderBandMenu();
    });
  });
}
function updateSanctJobTimers(){
  // Once a second while the detail page is open: tick countdowns and
  // progress bars in place; re-render once when a job flips to ready
  // or a recovery ends, so states never go stale on screen.
  var d=byId('bmSanctDetail'); if(!d || !sanctDetailId || d.style.display==='none') return;
  if(!isBandMenuOpen()){ stopSanctDetailTimer(); return; }
  var needsRender=false, now=Date.now();
  ensureSanctJobs();
  player.sanctuaryJobs.forEach(function(j){
    if(j.sanctuaryId!==sanctDetailId) return;
    if(sanctJobReady(j)){
      var slot=d.querySelector('[data-job-slot="'+j.id+'"]');
      if(slot && !slot.querySelector('[data-job-collect]')) needsRender=true;
    }
  });
  d.querySelectorAll('[data-rec-countdown]').forEach(function(el){
    var inst=findInstance(el.getAttribute('data-rec-countdown'));
    if(!inst || !kinariRecovering(inst)) needsRender=true;
    else el.textContent=fmtJobClock(inst.recoveringUntil-now);
  });
  if(needsRender){ renderSanctuaryDetail(); return; }
  d.querySelectorAll('[data-job-countdown]').forEach(function(el){
    var job=null;
    player.sanctuaryJobs.forEach(function(j){ if(j.id===el.getAttribute('data-job-countdown')) job=j; });
    if(job) el.textContent=fmtJobClock(job.endsAt-now);
  });
  d.querySelectorAll('[data-job-bar]').forEach(function(el){
    var job=null;
    player.sanctuaryJobs.forEach(function(j){ if(j.id===el.getAttribute('data-job-bar')) job=j; });
    if(job){ var total=Math.max(1, job.endsAt-job.startedAt); el.style.width=Math.max(0, Math.min(100, (now-job.startedAt)/total*100))+'%'; }
  });
}
function renderSanctuariesList(){
  var list=byId('bmSanctList'); if(!list || !player) return;
  if(sanctDetailId){ renderSanctuaryDetail(); if(!sanctDetailTimer) sanctDetailTimer=setInterval(updateSanctJobTimers, 1000); return; }
  ensureSanctJobs();
  list.innerHTML='';
  function card(opts){
    var c=document.createElement('div'); c.className='sanct-card'+(opts.linked?' linked':'');
    c.setAttribute('role','button'); c.setAttribute('tabindex','0');
    c.setAttribute('aria-label', opts.label+' — view Kinari and work slots');
    var kinHtml;
    if(opts.id==='crosshaven') kinHtml=residentsAt('crosshaven').length ? 'Kinari here: <b>'+residentsAt('crosshaven').map(function(inst){ return KINARI[inst.species].name; }).join('</b> · <b>')+'</b>' : 'Hub sanctuary — bond a Kinari and you may choose to send it here, or to any linked regional sanctuary.';
    else if(opts.kinari.length) kinHtml='Kinari here: <b>'+opts.kinari.map(function(inst){ var j=jobForInstance(inst.id); return KINARI[inst.species].name+' · Bond Lv '+(inst.bondLevel||1)+' · HP '+Math.ceil(inst.hp)+'/'+inst.maxHp+(j ? (sanctJobReady(j) ? ' · ✓ work ready to collect' : ' · 🔨 working') : ''); }).join('</b> · <b>')+'</b>';
    else kinHtml='Kinari here: <b>none yet</b> · Native Kinari: '+KINARI[regionById(opts.id).kinari].name+(opts.id===draft.homeRegion ? ' · Your home sanctuary' : '');
    var jobsHere=jobsAtSanctuary(opts.id);
    kinHtml+='<br>Level <b>'+sanctState(opts.id).level+'</b> · Residents <b>'+residentsAt(opts.id).length+' / '+sanctCapacity(opts.id)+'</b>'+(restingCount(opts.id)?' · 🌙 Resting <b>'+restingCount(opts.id)+'</b>':'');
    if(jobsHere.length) kinHtml+='<br>Work: <b>'+jobsHere.filter(function(j){ return !sanctJobReady(j); }).length+' working · '+jobsHere.filter(function(j){ return sanctJobReady(j); }).length+' ready to collect</b> of '+sanctSlots(opts.id)+' slots';
    c.innerHTML='<div class="sanct-head"><div><b>'+opts.label+'</b><small>'+opts.sub+'</small></div><span class="sanct-pill'+(opts.linked?' on':'')+'">'+(opts.linked?'● Linked':'○ Not linked')+'</span></div>'
      +'<p class="sanct-kinari">'+kinHtml+'</p><div class="sanct-view-hint">Tap to view Kinari &amp; work slots ›</div><div class="sanct-actions"></div>';
    var acts=c.querySelector('.sanct-actions');
    var b=document.createElement('button'); b.type='button'; b.className='btn'+(opts.linked?' primary':'');
    b.textContent=opts.linked ? '✦ Teleport Here' : 'Visit in person to attune';
    b.disabled=!opts.linked;
    (function(id){ b.addEventListener('click', function(e){ e.stopPropagation(); teleportToSanctuary(id); }); })(opts.id);
    acts.appendChild(b);
    (function(id){
      c.addEventListener('click', function(){ openSanctuaryDetail(id); });
      c.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); openSanctuaryDetail(id); } });
    })(opts.id);
    list.appendChild(c);
  }
  card({id:'crosshaven', label:'Crosshaven — Great Sanctuary', sub:'Central hub · always linked', linked:true, kinari:residentsAt('crosshaven')});
  REGIONS.forEach(function(r){
    var on=!!(player.band && player.band[r.id]);
    card({id:r.id, label:r.name+' Sanctuary', sub:r.affinity+' segment '+(on?'lit':'dark')+(r.id===draft.homeRegion?' · Your home sanctuary':''), linked:on, kinari:kinariAtSanctuary(r.id)});
  });
}
// Test hook: sanctuary midway-menu state for automated checks
window.__testSanctuariesMenu=function(){
  if(!player) return {ok:false, reason:'no player'};
  showSanctListView();
  renderSanctuariesList();
  var cards=document.querySelectorAll('#bmSanctList .sanct-card');
  var linked=0; cards.forEach(function(c){ if(c.classList.contains('linked')) linked++; });
  return {ok:cards.length===9, cards:cards.length, linked:linked, bandLit:bandCount(),
          homeKinari:kinariAtSanctuary(draft.homeRegion).map(function(i){ return i.species; })};
};
// Test hook: sanctuary detail + jobs — opens the home sanctuary detail,
// reports residents/slots, and (with {assign:true}) starts, fast-
// forwards and collects a real job through the real functions.
window.__testSanctuaryJobs=function(opts){
  if(!player) return {ok:false, reason:'no player'};
  opts=opts||{};
  ensureSanctJobs();
  var homeId=draft.homeRegion;
  openSanctuaryDetail(homeId);
  sanctDetailTab='jobs'; renderSanctuaryDetail();
  var residentsHere=kinariAtSanctuary(homeId);
  var out={ok:true, detailOpen:sanctDetailId===homeId,
           detailInDom:!!byId('bmSanctDetail') && byId('bmSanctDetail').style.display!=='none',
           residents:residentsHere.map(function(i){ return i.species; }),
           slotsRendered:document.querySelectorAll('#bmSanctDetail .job-card').length,
           jobsToday:player.jobsToday||0, jobsLeft:sanctJobsLeftToday(), gameDay:player.gameDay||1,
           activeJobs:player.sanctuaryJobs.map(function(j){ return j.jobId+'@'+j.sanctuaryId; })};
  if(opts.assign){
    var eligible=residentsHere.filter(function(i){ return !kinariWorkBlock(i, homeId); })[0];
    if(!eligible){ out.assignOk=false; out.assignNote='no eligible resident'; return out; }
    var goldBefore=player.gold, essBefore=player.essence;
    out.assignOk=assignSanctJob(homeId, eligible.id, 'tend');
    var job=jobForInstance(eligible.id);
    out.workingAfterAssign=!!job;
    out.blockedCompanion=isKinariWorking(eligible.id);
    if(job){
      job.endsAt=Date.now()-1; // fast-forward through the real ready/collect path
      out.readyAfterFastForward=sanctJobReady(job);
      out.collectOk=collectSanctJob(job.id);
    }
    out.rewardDelta={gold:player.gold-goldBefore, essence:player.essence-essBefore};
    out.jobsTodayAfter=player.jobsToday||0;
    out.workingAfterCollect=isKinariWorking(eligible.id);
    out.recoveringAfterCollect=kinariRecovering(eligible);
    out.blockedWhileRecovering=!!kinariWorkBlock(eligible, homeId, 'garden');
    out.restAllowedWhileRecovering=!kinariWorkBlock(eligible, homeId, 'rest');
    eligible.recoveringUntil=0; // leave the test Kinari Available again
    var saved=readSave();
    out.savedJobs=(saved && saved.player) ? (saved.player.sanctuaryJobs||[]).length : -1;
    renderSanctuaryDetail();
  }
  return out;
};
// ---------- Kinari Collection — remote bag, heal, transfer, active ----------
var HEAL_COST=12;
var pendingTransferId=null;
function openCollection(){ closeBandMenu(); renderCollection(); openModal('collectionModal'); }
function renderCollection(){
  if(!player) return;
  ensureCollection();
  var list=byId('collectionList'); if(!list) return;
  list.innerHTML='';
  var coll=getCollection().slice();
  // Active companion first, then by species, then bond level
  coll.sort(function(a,b){ if(a.id===player.activeKinariId) return -1; if(b.id===player.activeKinariId) return 1; if(a.species!==b.species) return a.species<b.species?-1:1; return (b.bondLevel||1)-(a.bondLevel||1); });
  var sub=byId('collectionSub');
  if(sub) sub.textContent='Every Kinari you have bonded, wherever you are — '+coll.length+' in total. Each picture is a render of that Kinari\u2019s own 3D model — tap it to see the Kinari up close. Only one travels with you as your active companion; the rest live at the sanctuary you chose for them. Duplicates are listed separately.';
  if(!coll.length){
    var e=document.createElement('div'); e.className='coll-empty';
    e.textContent='No Kinari yet. Scan and bond wild Kinari on the roads and they will appear here.';
    list.appendChild(e);
  }
  coll.forEach(function(inst, idx){
    var k=KINARI[inst.species];
    var origin=inst.originRegion ? regionById(inst.originRegion) : null;
    var homeR=regionById(inst.homeRegion||draft.homeRegion);
    var isActive=inst.id===player.activeKinariId;
    var sameSpecies=coll.filter(function(i){ return i.species===inst.species; });
    var dupNote = sameSpecies.length>1 ? ' · #'+(sameSpecies.indexOf(inst)+1)+' of '+sameSpecies.length+' '+k.name : '';
    var card=document.createElement('div'); card.className='coll-card'+(isActive?' active-comp':'');
    var pct=Math.max(0, Math.min(100, inst.hp/inst.maxHp*100));
    var purl=(typeof kinariPortraitURLFor==='function') ? kinariPortraitURLFor(inst.species) : null;
    card.innerHTML='<div class="coll-top"><button type="button" class="coll-pic" data-coll-pic="'+inst.id+'" aria-label="See '+k.name+' up close" title="See '+k.name+' up close">'
      +(purl ? '<img src="'+purl+'" alt="'+k.name+' — a render of its 3D model">' : '<span class="coll-fallback" style="color:'+k.css+'" aria-hidden="true">'+k.name.charAt(0)+'</span>')
      +'</button><div class="coll-main"><div class="coll-head"><div><b style="color:'+k.css+'">'+k.name+'</b> <span style="color:var(--muted)">— '+k.species+'</span>'
      +'<small>'+k.element+' affinity · From '+(origin? origin.name+' ('+origin.affinity+')' : homeR.name)+dupNote+'</small></div>'
      +'<span class="coll-badge'+(isActive?' live':'')+'">'+(isActive?'✦ Active companion':(jobForInstance(inst.id)?'🔨 Working at sanctuary':(kinariRecovering(inst)?'🌙 Recovering':'At sanctuary')))+'</span></div>'
      +'<div class="coll-meta"><span>♥ Bond Level <b style="color:#fff">'+(inst.bondLevel||1)+'</b></span><span>Health <b style="color:#fff">'+Math.ceil(inst.hp)+' / '+inst.maxHp+'</b></span><span>Home: '+homeR.name+' Sanctuary</span><span>Lives: '+instanceHomeLabel(inst)+'</span>'+(inst.starter?'<span>First bond</span>':'')+'</div>'
      +'<div class="coll-hpbar"><i class="'+(pct<35?'low':'')+'" style="width:'+pct+'%"></i></div>'
      +'<div class="coll-viewhint">Tap the picture to see '+k.name+' up close ›</div>'
      +'</div></div>'
      +'<div class="coll-actions"></div>';
    var picBtn=card.querySelector('[data-coll-pic]');
    if(picBtn) picBtn.addEventListener('click', function(){ openKinariDetail(inst.id); });
    var acts=card.querySelector('.coll-actions');
    function abtn(label, fn, primary, disabled){
      var b=document.createElement('button'); b.type='button'; b.className='btn'+(primary?' primary':''); b.textContent=label; b.disabled=!!disabled;
      b.addEventListener('click', fn); acts.appendChild(b); return b;
    }
    var working=!!jobForInstance(inst.id), recovering=kinariRecovering(inst);
    if(isActive) abtn('✦ Travelling With You', function(){}, true, true);
    else if(working) abtn('🔨 Working — Job In Progress', function(){ setActiveCompanion(inst.id); }, false, false);
    else if(recovering) abtn('🌙 Recovering — '+fmtJobClock(inst.recoveringUntil-Date.now()), function(){ setActiveCompanion(inst.id); }, false, false);
    else abtn('Make Active Companion', function(){ setActiveCompanion(inst.id); });
    var full=inst.hp>=inst.maxHp;
    abtn(full ? '♥ Fully Healed' : '✚ Heal — '+HEAL_COST+' Coins', function(){ healInstance(inst.id); }, false, full);
    abtn(working ? 'Working — No Transfer' : (recovering ? 'Recovering — No Transfer' : (inst.starter ? 'First Bond — Kept' : 'Transfer')), function(){ askTransfer(inst.id); }, false, inst.starter && !working && !recovering);
    list.appendChild(card);
  });
  var note=byId('collectionNote');
  if(note) note.textContent='Healing costs '+HEAL_COST+' coins and restores a Kinari to full health (you have '+player.gold+' coins). Transferring releases a Kinari for good and the sanctuary thanks you with 8 coins and 2 Essence. Your first bond can never be transferred.';
}
// ---------- Kinari detail — the same portrait, larger ----------
// Opened by tapping a Kinari's picture in the Collection, a tile on
// the Band menu's Kinari page, or a sanctuary resident. Shows the
// cached per-species portrait render at full size with the Kinari's
// description, moves and bond gift, plus the same Heal / Make
// Active / Transfer actions as its Collection card.
var kinariDetailId=null;
function openKinariDetail(id){
  if(!player || !findInstance(id)) return;
  kinariDetailId=id;
  if(typeof closeBandMenu==='function') closeBandMenu();
  renderKinariDetail();
  openModal('kinariDetailModal');
}
function closeKinariDetail(){
  var m=byId('kinariDetailModal'); if(m) m.classList.remove('open');
  kinariDetailId=null;
}
function renderKinariDetail(){
  var wrap=byId('kinariDetailBody'); if(!wrap) return;
  var inst=kinariDetailId ? findInstance(kinariDetailId) : null;
  if(!inst){ wrap.innerHTML='<div class="coll-empty">This Kinari is no longer in your collection.</div>'; return; }
  var k=KINARI[inst.species];
  var origin=inst.originRegion ? regionById(inst.originRegion) : null;
  var homeR=(inst.homeRegion==='crosshaven') ? {name:'Crosshaven Great'} : regionById(inst.homeRegion||draft.homeRegion);
  var isActive=inst.id===player.activeKinariId;
  var working=!!jobForInstance(inst.id);
  var pct=Math.max(0, Math.min(100, inst.hp/inst.maxHp*100));
  var purl=(typeof kinariPortraitURLFor==='function') ? kinariPortraitURLFor(inst.species) : null;
  var gifts=[];
  if(k.atk) gifts.push('+'+k.atk+' Attack');
  if(k.def) gifts.push('+'+k.def+' Defence');
  if(k.spd) gifts.push('+'+k.spd+' Speed');
  if(k.hp) gifts.push('+'+k.hp+' Health');
  if(k.unity) gifts.push('+'+k.unity+' Unity');
  if(k.gather) gifts.push('Double Essence from gathering');
  var recovering=kinariRecovering(inst);
  var status=isActive ? '✦ Active companion — travelling with you' : (working ? '🔨 Working at the '+homeR.name+' Sanctuary' : (recovering ? '🌙 Recovering at the '+homeR.name+' Sanctuary — Available in '+fmtJobClock(inst.recoveringUntil-Date.now()) : 'At your '+homeR.name+' Sanctuary'));
  wrap.innerHTML='<div class="kd-hero"><div class="kd-pic">'
    +(purl ? '<img src="'+purl+'" alt="'+k.name+' — a render of its 3D model">' : '<span class="coll-fallback" style="color:'+k.css+'" aria-hidden="true">'+k.name.charAt(0)+'</span>')
    +'</div><div class="kd-main">'
    +'<h2 style="margin:0 0 2px;color:'+k.css+'">'+k.name+'</h2>'
    +'<p style="margin:0;color:var(--muted)">'+k.species+' · '+k.element+' affinity'+(inst.starter?' · Your first bond':'')+'</p>'
    +'<p style="margin:6px 0 0;color:var(--gold2);font-weight:700;font-size:14px">'+status+'</p>'
    +'<div class="coll-meta"><span>♥ Bond Level <b style="color:#fff">'+(inst.bondLevel||1)+'</b></span><span>Health <b style="color:#fff">'+Math.ceil(inst.hp)+' / '+inst.maxHp+'</b></span><span>From '+(origin? origin.name : homeR.name)+'</span><span>Home: '+homeR.name+' Sanctuary</span></div>'
    +'<div class="coll-hpbar"><i class="'+(pct<35?'low':'')+'" style="width:'+pct+'%"></i></div>'
    +'<p style="margin:10px 0 0;color:#d7e4d7;font-size:14.5px;line-height:1.55">'+k.desc+'</p>'
    +'<div class="coll-meta" style="margin-top:8px"><span>Moves: <b style="color:#fff">'+k.skill+'</b> (5s) · <b style="color:#fff">'+k.surge+'</b> (11s, 25 Unity)</span></div>'
    +'<div class="coll-meta"><span>Bond gift: '+(gifts.length? gifts.join(' · ') : k.bond)+'</span></div>'
    +'</div></div><div class="kd-actions"></div>';
  var acts=wrap.querySelector('.kd-actions');
  function abtn(label, fn, primary, disabled){
    var b=document.createElement('button'); b.type='button'; b.className='btn'+(primary?' primary':''); b.textContent=label; b.disabled=!!disabled;
    b.addEventListener('click', fn); acts.appendChild(b); return b;
  }
  if(isActive) abtn('✦ Travelling With You', function(){}, true, true);
  else if(working) abtn('🔨 Working — Job In Progress', function(){ setActiveCompanion(inst.id); renderKinariDetail(); }, false, false);
  else if(recovering) abtn('🌙 Recovering — '+fmtJobClock(inst.recoveringUntil-Date.now()), function(){ setActiveCompanion(inst.id); renderKinariDetail(); }, false, false);
  else abtn('Make Active Companion', function(){ setActiveCompanion(inst.id); renderKinariDetail(); });
  var full=inst.hp>=inst.maxHp;
  abtn(full ? '♥ Fully Healed' : '✚ Heal — '+HEAL_COST+' Coins', function(){ healInstance(inst.id); renderKinariDetail(); }, false, full);
  abtn(working ? 'Working — No Transfer' : (recovering ? 'Recovering — No Transfer' : (inst.starter ? 'First Bond — Kept' : 'Transfer')), function(){ askTransfer(inst.id); }, false, inst.starter && !working && !recovering);
}
(function wireKinariDetail(){
  var b=byId('kdBackCollection');
  if(b) b.addEventListener('click', function(){ closeKinariDetail(); openCollection(); });
})();
function refreshCompanionMesh(){
  if(!scene || !player) return;
  var def=getCompanionDef();
  var px=playerMesh? playerMesh.position.x : 0, pz=playerMesh? playerMesh.position.z : SPAWN.z;
  if(kinariMesh){ scene.remove(kinariMesh); }
  kinariMesh=makeKinariMesh(def);
  kinariMesh.position.set(px-1.4, 0, pz+1);
  enableShadows(kinariMesh);
  scene.add(kinariMesh);
}
function setActiveCompanion(id){
  if(typeof mountState!=='undefined'&&mountState.mounted) dismount();
  var inst=findInstance(id); if(!inst || !player || id===player.activeKinariId) return;
  if(isKinariWorking(id)){ toast(KINARI[inst.species].name+' is working at its sanctuary — collect its job from the Sanctuaries page before it can travel with you.'); return; }
  if(kinariRecovering(inst)){ toast(KINARI[inst.species].name+' is recovering after sanctuary work — Available in '+fmtJobClock(inst.recoveringUntil-Date.now())+', or clear it with the Rest job.'); return; }
  var prev=getActiveInstance();
  player.activeKinariId=id;
  if(playerMesh) spawnPortal(playerMesh.position.x, playerMesh.position.z, KINARI[inst.species].color, 1.4);
  refreshCompanionMesh();
  syncResidents();
  triggerCharAction('bond'); tone(880,.25);
  toast(KINARI[inst.species].name+' is now your active companion'+(prev? ' — '+KINARI[prev.species].name+' returns home through the portal ('+instanceHomeLabel(prev).toLowerCase()+').' : '.'), 4200);
  renderCollection(); updateHUD();
}
function healInstance(id){
  var inst=findInstance(id); if(!inst || !player) return;
  if(inst.hp>=inst.maxHp){ toast(KINARI[inst.species].name+' is already at full health.'); return; }
  if(player.gold<HEAL_COST){ toast('Healing costs '+HEAL_COST+' coins — you have '+player.gold+'. Earn coins from quests and bonding.'); return; }
  player.gold-=HEAL_COST;
  inst.hp=inst.maxHp; bumpStat('heals',1); checkAchievements();
  triggerCharAction('mend'); tone(620,.25);
  toast(KINARI[inst.species].name+' healed to full health ('+inst.maxHp+' HP) for '+HEAL_COST+' coins. ♥', 3600);
  renderCollection(); updateHUD();
}
function askTransfer(id){
  var inst=findInstance(id); if(!inst || !player) return;
  if(isKinariWorking(id)){ toast(KINARI[inst.species].name+' is working at its sanctuary — it cannot be transferred until its job is done and collected.'); return; }
  if(kinariRecovering(inst)){ toast(KINARI[inst.species].name+' is recovering after sanctuary work — it cannot be transferred until it has rested.'); return; }
  if(inst.starter){ toast('Your first bond is for life — '+KINARI[inst.species].name+' can never be transferred.'); return; }
  if(getCollection().length<=1){ toast('This is your only Kinari — bond another before transferring.'); return; }
  pendingTransferId=id;
  var k=KINARI[inst.species];
  byId('transferText').textContent=k.name+' (Bond Level '+(inst.bondLevel||1)+', '+instanceHomeLabel(inst)+') will leave your collection for good and return to the wild roads. This cannot be undone. The sanctuary thanks you with 8 coins and 2 Essence.';
  byId('btnConfirmTransfer').textContent='Yes — Transfer '+k.name;
  openModal('transferModal');
}
function doTransfer(){
  var inst=findInstance(pendingTransferId); pendingTransferId=null;
  closeModals();
  if(!inst || !player) return;
  if(inst.id===player.activeKinariId){
    // Never strand the player: promote the starter (or first remaining) first
    var rest=getCollection().filter(function(i){ return i.id!==inst.id; });
    if(!rest.length){ toast('This is your only Kinari — bond another before transferring.'); openCollection(); return; }
    player.activeKinariId=(rest.filter(function(i){ return i.starter; })[0]||rest[0]).id;
    refreshCompanionMesh();
  }
  player.collection=player.collection.filter(function(i){ return i.id!==inst.id; });
  player.gold+=8; player.essence+=2; bumpStat('transfers',1); if(typeof dexNoteTransferred==='function') dexNoteTransferred(inst.species); checkAchievements();
  syncResidents();
  tone(420,.25);
  toast(KINARI[inst.species].name+' transferred — it returns to the wild roads a friend. +8 Coins · +2 Essence · '+player.collection.length+' Kinari remain.', 4600);
  openCollection(); updateHUD();
}
// Test hook: collection summary for automated checks
window.__testCollection=function(){
  if(!player) return {ok:false, reason:'no player'};
  ensureCollection();
  return {ok:true, count:getCollection().length, active:getActiveInstance()? getActiveInstance().species : null,
          species:getCollection().map(function(i){ return i.species; }),
          wildTotal:wildKinari.length, wildVisible:wildKinari.filter(function(w){ return w.mesh.visible && !w.goneHome; }).length,
          fences:(window.__fenceCount||0), flowers:(window.__flowerCount||0)};
};
// Test hook: Kinari menu portraits — every Collection card and Band
// menu tile carries a real data-URL render, the cache holds one
// entry per distinct bonded species, and the detail view opens
// with the larger version of the same picture.
window.__testKinariPortraits=function(){
  if(!player) return {ok:false, reason:'no player'};
  ensureCollection();
  renderCollection();
  var imgs=document.querySelectorAll('#collectionList .coll-pic img');
  var dataImgs=0; imgs.forEach(function(im){ if(im.src && im.src.indexOf('data:image/')===0) dataImgs++; });
  renderBandMenu();
  var tiles=document.querySelectorAll('#bmKinariStrip .bm-kin-tile');
  var tileImgs=0; tiles.forEach(function(t){ var im=t.querySelector('img'); if(im && im.src.indexOf('data:image/')===0) tileImgs++; });
  var first=getCollection()[0];
  var detailOk=false, detailImg=false;
  if(first){
    openKinariDetail(first.id);
    var dm=byId('kinariDetailModal');
    detailOk=!!(dm && dm.classList.contains('open'));
    var di=document.querySelector('#kinariDetailBody .kd-pic img');
    detailImg=!!(di && di.src.indexOf('data:image/')===0);
    closeKinariDetail();
  }
  var distinct={}; getCollection().forEach(function(i){ distinct[i.species]=1; });
  return {ok: dataImgs===getCollection().length && tileImgs===tiles.length && tiles.length===getCollection().length && detailOk && detailImg,
          collPortraits:dataImgs, tilePortraits:tileImgs, tiles:tiles.length, collection:getCollection().length,
          cacheSpecies:Object.keys(_kinariPortraitCache||{}), distinctSpecies:Object.keys(distinct).length,
          detailOk:detailOk, detailImg:detailImg};
};
function doAttune(r){
  if(!player || player.band[r.id]) return;
  triggerCharAction('bond');
  player.band[r.id]=true; player.discovered[r.id]=true;
  markRegionVisited(r.id, false);
  gainHonour(r.id, 150, 'sanctuary attuned');
  sanctState(r.id).harmony+=5;
  spawnPortal(r.x, r.z, KINARI[r.kinari].color, 1.8);
  refreshSanctuaryVisuals();
  if(typeof syncBatch4Visuals==='function') syncBatch4Visuals(true);
  gainXP(15); tone(980,.3);
  toast(r.name+' Sanctuary attuned — its crystal wakes, the '+r.affinity+' segment of your Unity Band lights up, and sanctuary transport is open! ('+bandCount()+'/8 regions reconnected)', 5200);
  if(r.id===draft.homeRegion) setTimeout(function(){ toast('This is your home sanctuary — your bonded Kinari live here, sent through the portal when you bond them.', 4200); }, 5400);
  updateHUD();
}
// ---------- Single contextual Interact ----------
// Works out what Interact should do right now, nearest first.
// Returns {icon,label,sub,action} — used by both the button face and the press.
function contextAction(){
  if(!playerMesh || !player) return {icon:'✦', label:'Interact', sub:'', kind:'none'};
  var npc=nearest(npcs, 3.8);
  if(npc) return {icon:'»', label:'Talk', sub:npc.name, kind:'talk', target:npc};
  var att=null;
  for(var ai=0; ai<REGIONS.length; ai++){ var ar=REGIONS[ai]; if(player.band && !player.band[ar.id] && Math.hypot(playerMesh.position.x-ar.x, playerMesh.position.z-ar.z)<9){ att=ar; break; } }
  if(att) return {icon:'✦', label:'Attune', sub:att.name+' Sanctuary', kind:'attune', target:att};
  var res0=nearest(residents, 5.2);
  if(res0) return {icon:'♥', label:'Greet', sub:KINARI[res0.species].name+' · Sanctuary', kind:'resident', target:res0};
  var wk=nearestWild(3.8);
  if(wk){ var st=wildState(wk); return {icon:'◈', label: st==='bonded'?'Greet':st==='scanned'?'Bond':'Scan', sub:KINARI[wk.species].name, kind:'wild', target:wk}; }
  if(typeof nearestBatch4==='function'){ var b4=nearestBatch4(6.2); if(b4) return b4; }
  if(typeof nearestBatch5==='function'){ var b5=nearestBatch5(6.2); if(b5) return b5; }
  if(typeof nearestBatch6==='function'){ var b6i=nearestBatch6(6.2); if(b6i) return b6i; }
  var shard=nearestShard(3.2);
  if(shard) return {icon:'◆', label:'Collect', sub:'Ember Shard', kind:'shard', target:shard};
  if(typeof nearestVeil==='function'){ var veil=nearestVeil(5.2); if(veil) return {icon:'◈', label:'Pass Veil', sub:'Veilwalk / Veil Sense', kind:'veil', target:veil}; }
  if(typeof nearestTalent==='function'){ var tspot=nearestTalent(5.2); if(tspot) return {icon:affIcon(TALENT_AFF[tspot.talent]||''), label:TALENT_DEFS[tspot.talent].verb, sub:tspot.talent+' · '+getCompanionDef().name, kind:'talent', target:tspot}; }
  if(typeof mountState!=='undefined' && mountState.mounted) return {icon:'🐾', label:(mountAbility()==='Power Leap'?'Power Leap':'Dismount'), sub:getCompanionDef().name+' · '+mountAbility(), kind:'mount', target:null};
  // Gathering vs combat: whichever is genuinely nearer wins. A shade
  // only steals the button when it is right on top of you (within 2.6);
  // otherwise a marked tree/rock in reach is what Interact means. The
  // gather radius is generous (5.4) so nodes are easy to use on a phone.
  var res=nearest(gatherNodes, 5.4);
  var shade=nearestShade(4.4);
  if(res && shade){
    var dg=Math.hypot(playerMesh.position.x-res.x, playerMesh.position.z-res.z);
    var ds=Math.hypot(playerMesh.position.x-shade.position.x, playerMesh.position.z-shade.position.z);
    if(!(ds<2.6 || dg>ds+1.2)) shade=null;
  }
  if(shade){
    if(cds.strike<=0) return {icon:'⚔', label:'Strike', sub:'Hollow Shade', kind:'strike', target:shade};
    if(cds.skill<=0) return {icon:'◈', label:getCompanionDef().skill, sub:'Hollow Shade', kind:'skill', target:shade};
    if(cds.surge<=0 && player.unity>=25) return {icon:'✦', label:getCompanionDef().surge, sub:'Hollow Shade', kind:'surge', target:shade};
    return {icon:'⚔', label:'Strike', sub: cds.strike>0 ? cds.strike.toFixed(1)+'s' : 'Hollow Shade', kind:'strike', target:shade};
  }
  if(res) return {icon:'⛏', label: res.type==='tree'?'Chop':'Mine', sub: (res.label||(res.type==='tree'?'Tree':'Stone'))+' · '+res.hp+' hit'+(res.hp===1?'':'s'), kind:'gather', target:res};
  return {icon:'✦', label:'Interact', sub:'', kind:'none'};
}
function doContextInteract(){
  if(!playerMesh || !player) return;
  // If the Band menu is open, Interact closes it first (tap-outside behaviour)
  if(isBandMenuOpen()){ closeBandMenu(); return; }
  var ctx=contextAction();
  if(ctx.kind==='talk'){ talkTo(ctx.target); return; }
  if(ctx.kind==='attune'){ doAttune(ctx.target); return; }
  if(ctx.kind==='resident'){ openResidentPanel(ctx.target); return; }
  if(ctx.kind==='wild'){ openKinariPanel(ctx.target); return; }
  if(ctx.kind==='b4'){ doBatch4Interact(ctx.target); return; }
  if(ctx.kind==='b5'){ doBatch5Interact(ctx.target); return; }
  if(ctx.kind==='b6'){ doBatch6Interact(ctx.target); return; }
  if(ctx.kind==='shard'){ collectShard(ctx.target); return; }
  if(ctx.kind==='veil'){ passVeil(ctx.target); return; }
  if(ctx.kind==='talent'){ useTalent(ctx.target); return; }
  if(ctx.kind==='mount'){ if(mountAbility()==='Power Leap' && mountState.alt<.2){ mountState.alt=2.3; toast('🐾 Power Leap!'); tone(760,.2); } else dismount('You slip down from '+getCompanionDef().name+'.'); return; }
  if(ctx.kind==='strike'){ doAttack(); return; }
  if(ctx.kind==='skill'){ doSkill(); return; }
  if(ctx.kind==='surge'){ doSurge(); return; }
  if(ctx.kind==='gather'){ gather(ctx.target); return; }
  // Nothing in reach — say so, so a press never feels broken or ignored.
  var nowT=Date.now();
  if(nowT-lastNoneToast>3500){
    lastNoneToast=nowT;
    toast('Nothing in reach — step closer to a gold-ringed tree or rock, a person, a wild Kinari or a shade.', 2400);
  }
}
function doInteract(){ doContextInteract(); }
// Test hook: walks the real wood-gathering path end to end — teleports
// beside the nearest standing tree node and presses Interact (the same
// call the button and the E key make) until the wood lands in the bag.
window.__testGatherWood=function(){
  if(!player || !playerMesh) return {ok:false, reason:'no player in world'};
  var tree=null, bd=1e9;
  gatherNodes.forEach(function(n){ if(n.type==='tree' && n.mesh.visible){ var d=Math.hypot(playerMesh.position.x-n.x, playerMesh.position.z-n.z); if(d<bd){ bd=d; tree=n; } } });
  if(!tree) return {ok:false, reason:'no visible tree node'};
  playerMesh.position.set(tree.x+1.6, groundY(tree.x+1.6, tree.z), tree.z);
  moveTarget=null;
  var before=player.wood, presses=0;
  while(player.wood===before && presses<6){ doContextInteract(); presses++; }
  return {ok:player.wood>before, before:before, after:player.wood, gatheredWood:player.gathered.wood, presses:presses, tree:tree.label||'tree', ctxLabel:contextAction().label, ctxKind:contextAction().kind};
};
// Test hook: walks the real sanctuary-attune path — teleports beside the
// Greenhollow sanctuary building and presses Interact (the same call the
// button and the E key make), then reports the Band state.
window.__testAttune=function(){
  if(!player || !playerMesh) return {ok:false, reason:'no player in world'};
  var r=regionById('greenhollow');
  var wasAttuned=!!player.band[r.id];
  playerMesh.position.set(r.x+6.5, groundY(r.x+6.5, r.z), r.z);
  moveTarget=null;
  var ctx=contextAction();
  doContextInteract();
  return {ok:!!player.band[r.id], wasAttuned:wasAttuned, ctxKind:ctx.kind, ctxLabel:ctx.label, bandLit:bandCount()};
};
// Test hook: walks the real bond-portal path — stands beside the first
// unbonded wild Kinari, scans it, bonds by its recommended approach, and
// reports the portal departure state and the home sanctuary residents.
window.__testBondPortal=function(){
  if(!player || !playerMesh) return {ok:false, reason:'no player in world'};
  var w=null;
  wildKinari.forEach(function(x){ if(!w && !x.goneHome && wildState(x)!=='bonded') w=x; });
  if(!w) return {ok:false, reason:'no unbonded wild kinari'};
  player.essence=Math.max(player.essence, 3);
  player.unity=player.maxUnity;
  playerMesh.position.set(w.mesh.position.x+1.5, groundY(w.mesh.position.x+1.5, w.mesh.position.z), w.mesh.position.z);
  moveTarget=null;
  if(!player.codex) player.codex={};
  player.codex[w.species]='scanned'; currentWild=w;
  bondWild(WILD_INFO[w.species].approach);
  return {ok:!!w.departing, species:w.species, codex:player.codex[w.species],
          residents:(player.sanctuaryResidents||[]).slice(), departing:!!w.departing,
          portalEffects:effects.length, home:regionById(draft.homeRegion).name};
};
function collectShard(sh){
  if(player.quest<4){ toast('An Ember Shard, warm to the touch. Elder Kaen at the Ashen Plateau will want to know of this — speak to him first.'); return; }
  if(player.quest>4){ return; }
  triggerCharAction('bond');
  sh.mesh.visible=false; if(sh.label) sh.label.visible=false;
  player.shards++;
  checkAchievements();
  tone(980,.25);
  gainXP(15);
  if(player.shards>=3){ player.quest=5; toast('All 3 Ember Shards found! Return to Elder Kaen at the Ashen Plateau.', 4600); }
  else toast('Ember Shard collected — '+player.shards+' / 3', 2600);
  updateHUD();
}
function gather(res){
  triggerCharAction('gather');
  res.hp--;
  tone(res.type==='tree'?300:180,.08);
  var k=getKinari();
  if(res.hp<=0){
    /* V2.6.3 Batch E: gather puff as the node gives way. */
    if(window.EoUEffects) EoUEffects.puff(res.x, (typeof groundY==='function'?groundY(res.x,res.z):0)+1.0, res.z, res.type==='tree'?0x69b455:0xc9b18a);
    res.mesh.visible=false;
    if(res.type==='tree'){ player.wood++; player.gathered.wood++; gainXP(12); toast('You felled '+(res.label?('a '+res.label):'a tree')+'. +1 Wood · +12 XP'); }
    else { player.stone++; player.gathered.stone++; gainXP(12); if(res.bonus==='essence'){ player.essence+=1; toast('You split the '+(res.label||'rock')+'. +1 Stone · +1 Essence · +12 XP'); } else { toast('You split the '+(res.label||'rock')+'. +1 Stone · +12 XP'); } }
    if(Math.random()<.6 || k.gather){ player.essence+= (k.gather?2:1); }
    var _scout=getActiveInstance(); if(_scout&&hasPerk(_scout,'scout')&&Math.random()<.35){ player.essence+=1; toast('◈ Affinity Scout finds extra essence. +1 Essence',1800); }
    if(typeof equipmentGatherBonus==='function' && equipmentGatherBonus()>0 && Math.random()<equipmentGatherBonus()/10){ if(res.type==='tree') player.wood++; else player.stone++; toast('Your gloves find a little extra — +1 '+(res.type==='tree'?'Wood':'Stone')+'.', 1800); }
    bumpStat('gathers',1); checkAchievements();
    setTimeout(function(){ res.hp=3; res.mesh.visible=true; }, k.gather?9000:16000);
    checkQuestGather();
  } else {
    toast((res.type==='tree'?'Chopping ':'Mining ')+(res.label||(res.type==='tree'?'tree':'rock'))+' — '+res.hp+' more hit'+(res.hp===1?'':'s')+' for '+(res.type==='tree'?'Wood':'Stone'), 1400);
    if(res.mesh) { res.mesh.rotation.z=.03; setTimeout(function(){res.mesh.rotation.z=0;},120); }
  }
  updateHUD();
}
function checkQuestGather(){
  if(player.quest===0 && player.gathered.wood>=3 && player.gathered.stone>=2){
    player.quest=1; gainHonour(draft.homeRegion, 50, 'homeland provisions'); checkAchievements();
    toast('Provisions gathered! Now drive off 2 Hollow shades troubling '+getRegion().name+'.', 4200); tone(520,.2);
  }
  updateHUD();
}
function talkTo(npc){
  if(player){ if(!player.metNpcs) player.metNpcs={}; player.metNpcs[npc.name]=true; }
  triggerCharAction('talk');
  tone(440,.1);
  var k=getKinari();
  if(npc.stallholder){ toast(npc.name+': “'+(STALL_KEEPER_LINES[npc.stall.kind]||'Welcome, Explorer.')+'”',3600); openShop(npc.stall.kind,npc.stall.settlement); updateHUD(); return; }
  if(npc.b6 && typeof talkBatch6==='function'){ talkBatch6(npc); updateHUD(); return; }
  if(npc.b5 && typeof talkBatch5==='function'){ talkBatch5(npc); updateHUD(); return; }
  if(npc.role==='wanderer'){
    npc.pauseT=9; // they stop and chat rather than wandering off mid-sentence
    var wlines=npc.lines && npc.lines.length ? npc.lines : ['Fine roads, these — every one of them leads somewhere worth going.'];
    var wli=(npc.lineIdx||0)%wlines.length; npc.lineIdx=wli+1;
    showDialogue(npc.name, wlines[wli]);
    updateHUD(); return;
  }
  if(npc.role==='kaen'){
    if(player.quest<=3){
      if(player.quest<2){ showDialogue('Elder Kaen','You walk far from your homeland, Explorer. I am Kaen, keeper of the Ashen Plateau. Hmm — your Unity Band is dark, and Crosshaven\u2019s roads grow cold. But first things first: prove your homeland stands, then we will talk of embers.'); updateHUD(); return; }
      player.quest=4;
      showDialogue('Elder Kaen','So Crosshaven sent word, and the road brought you to my plateau. Then hear my charge — Rekindle the Ember. The plateau\u2019s heart-fire died when Severance broke our sanctuary. Three Ember Shards lie scattered around the Ashen Plateau and Cinder Fields, still warm. Find all 3 and bring them back to me, and Embercrag will burn bright again.');
    } else if(player.quest===4){
      showDialogue('Elder Kaen','The shards, Explorer. Three of them — around the Ashen Plateau and out in the Cinder Fields, glowing like banked coals. You carry '+player.shards+' of 3. Follow the orange glow; your Band will stir near them.');
    } else if(player.quest===5){
      player.quest=6; player.gold+=120; player.flameCharm=true; player.band['embercrag']=true; player.discovered['embercrag']=true;
      markRegionVisited('embercrag', false); gainHonour('embercrag', 200, 'Rekindle the Ember'); checkAchievements();
      if(typeof refreshSanctuaryVisuals==='function') refreshSanctuaryVisuals();
      gainXP(80);
      showDialogue('Elder Kaen','Three shards… and the heart-fire takes! Look — the Ember segment of your Unity Band burns again. Take this Flame Charm, forged in the first fire I ever lit, and 120 coins for the road. Embercrag stands with Crosshaven once more. Seven sanctuaries remain, Explorer — and Severance will not give them up quietly.');
      toast('Quest complete — Rekindle the Ember! +Flame Charm · +120 Coins · +80 XP', 5200); tone(720,.3);
    } else {
      showDialogue('Elder Kaen','The heart-fire burns because of you, '+player.name+'. Keep reconnecting the regions — each sanctuary you attune is another light Severance cannot put out.');
    }
  } else if(npc.role==='keeper'){
    if(player.quest===2){
      player.quest=3; player.gold+=30; gainXP(30);
      markRegionVisited('crosshaven', false); checkAchievements();
      showDialogue('Crosshaven Keeper','Welcome to Crosshaven, heart of the continent — every road you will ever walk starts at this plaza. Word of your homeland deed reached us. Take 30 coins, and a charge: Elder Kaen of Embercrag, far to the south-east, guards a sanctuary gone dark. Seek him at the Ashen Plateau. And remember — every sanctuary you attune lights your Band and opens its transport link. Press T to travel between them.');
      toast('Crosshaven reached! +30 Coins · New quest: Rekindle the Ember', 4600);
    } else if(player.quest<2){
      showDialogue('Crosshaven Keeper','You have come far ahead of your charge, Explorer — but Crosshaven welcomes you. Finish your homeland\u2019s business in Greenhollow, then return and I will set you on the road properly.');
    } else {
      showDialogue('Crosshaven Keeper','Crosshaven stands because Explorers like you walk its roads, '+player.name+'. Sanctuaries attuned: '+bandCount()+' of 8. The Unity Trials will be called when the continent is whole again — be ready.');
    }
  } else if(npc.role==='herald'){
    showDialogue('Unity Trials Herald','When all eight regions stand reconnected, the Unity Trials will be called — the greatest test of bond and Explorer alike. I keep the Trials\u2019 rolls here in Crosshaven. Train well; the chairman expects a worthy field.');
  } else if(npc.role==='warden'){
    if(player.quest===0) showDialogue('Warden Tila','There you are — and '+k.name+' chose well, I think. Our homeland needs shoring up before you walk the long roads: gather 3 wood and 2 stone from the gold-ringed Meadow Oaks and Field Stones around the Meadow Trail — the ring and the name mark the ones you can use; the plain forest trees are just forest. Press E beside one, three chops each.');
    else if(player.quest===1) showDialogue('Warden Tila','Provisions are in. Now the shades — they creep down the Forest Path at dusk. Strike (Space), '+k.skill+' (Q), '+k.surge+' (F): three moves, each ready in its own time. Drive off two of them.');
    else showDialogue('Warden Tila','Greenhollow breathes easier because of you, '+player.name+'. The Ancient Grove is quiet again. Walk the east road when you are ready — Crosshaven waits.');
  } else if(npc.role==='sella'){
    showDialogue('Sella the Herbalist','Your '+k.species+' looks bright-eyed — a good sign. If you are hurt, Mend with R; it draws on your Unity. And remember how bonding truly works out there: scan a wild Kinari, learn its ways, then bond by care and food, by challenge, or by helping it — never by combat alone.');
  } else if(npc.role==='flightkeeper'){
    if(typeof talkFlightKeeper==='function') talkFlightKeeper(npc);
  } else if(npc.role==='guide'){
    var r=regionById(npc.region);
    showDialogue(npc.name,'Welcome to '+r.name+', Explorer. '+r.desc+' Our sanctuary — the stone temple with the great crystal — stands at the region\u2019s heart. Visit it and attune it with Interact, and your Unity Band will light its '+r.affinity+' segment and open a transport link back here. A dormant sanctuary is dim; an attuned one burns bright. Wild '+KINARI[r.kinari].name+' roam these parts, if your bond ever seeks company.');
  }
  updateHUD();
}
function nearestShade(maxD){
  var best=null, bd=maxD;
  shades.forEach(function(s){ if(s.userData.dead) return; var d=Math.hypot(playerMesh.position.x-s.position.x, playerMesh.position.z-s.position.z); if(d<bd){bd=d;best=s;} });
  return best;
}
function damageShade(sh, dmg, label){
  /* V2.6.3 Batch E: hit sparks at the strike point. */
  if(window.EoUEffects) EoUEffects.hit(sh.position.x, sh.position.y+1.2, sh.position.z, sh.userData.b5kind?0xd9a4ff:0xb9a7ff);
  sh.userData.hp-=dmg;
  if(typeof showDamageNumber==='function') showDamageNumber(dmg, false);
  sh.position.x += (sh.position.x-playerMesh.position.x)*.1;
  sh.position.z += (sh.position.z-playerMesh.position.z)*.1;
  if(sh.userData.hp<=0 && !sh.userData.dead){
    sh.userData.dead=true; sh.visible=false;
    if(sh.userData.b5kind){ player.kills++; if(typeof onBatch5ShadeDefeated==='function') onBatch5ShadeDefeated(sh); updateHUD(); return; }
    player.kills++; player.essence+=2; gainXP(25);
    toast('Shade dispersed! +2 Essence · +25 XP', 2600); tone(760,.2);
    gainBondXP(getActiveInstance(), 10);
    setTimeout(function(){ respawnShade(sh); }, 12000);
    checkAchievements();
    if(player.quest===1 && player.kills>=2){ player.quest=2; gainHonour(draft.homeRegion, 50, 'trail cleared'); toast(getRegion().name+' is safe. Walk the road to Crosshaven and speak with the Keeper.', 4800); tone(560,.2); }
  } else { if(sh.userData.b5kind && typeof onBatch5ShadeHit==='function') onBatch5ShadeHit(sh); toast(label+' — '+(sh.userData.b5name||'shade')+' at '+Math.max(0,Math.ceil(sh.userData.hp))+' HP', 1100); }
  updateHUD();
}
function swingArms(){ triggerCharAction('strike'); }
function doAttack(){
  if(!playerMesh||!player||cds.strike>0) return;
  cds.strike=.5*(typeof v220CdMul==='function'?v220CdMul():1); triggerCharAction('strike');
  var sh=nearestShade(2.9);
  if(sh){ tone(220,.08); damageShade(sh, Math.round((player.atk + Math.floor(Math.random()*5))*(typeof v220StrikeMul==='function'?v220StrikeMul():1)), 'Strike hits'); }
}
function doSkill(){
  if(!playerMesh||!player||cds.skill>0) return;
  var act=getActiveInstance();
  if(act && act.hp<=0){ toast(getCompanionDef().name+' is exhausted — heal it from the Kinari Collection in the Unity Band menu.'); return; }
  var sh=nearestShade(4.4);
  if(!sh){ toast(getCompanionDef().name+' looks around — no shade in range for '+getCompanionDef().skill+'.'); return; }
  cds.skill=5*(typeof v220CdMul==='function'?v220CdMul():1); tone(880,.22); triggerCharAction('skill'); if(typeof kinariAction==='function') kinariAction('skill',.55);
  act.energy=Math.max(0,(act.energy==null?80:act.energy)-4); damageShade(sh, Math.round(player.atk*1.8*(hasPerk(act,'guardian')?1.15:1)), getCompanionDef().name+' uses '+getCompanionDef().skill+'!');
}
function doSurge(){
  if(!playerMesh||!player||cds.surge>0) return;
  var act2=getActiveInstance();
  if(act2 && act2.hp<=0){ toast(getCompanionDef().name+' is exhausted — heal it from the Kinari Collection in the Unity Band menu.'); return; }
  var surgeCost=hasPerk(act2,'resonance')?20:25;
  if(player.unity<surgeCost){ toast('Bond Surge needs '+surgeCost+' Unity.'); return; }
  if((act2.energy==null?80:act2.energy)<10){ toast(getCompanionDef().name+' is too tired to surge — Feed or Rest to restore energy.'); return; }
  var hit=[];
  shades.forEach(function(s){ if(!s.userData.dead && Math.hypot(playerMesh.position.x-s.position.x, playerMesh.position.z-s.position.z)<5.6) hit.push(s); });
  if(!hit.length){ toast('No shades near enough for '+getCompanionDef().surge+'.'); return; }
  cds.surge=11*(typeof v220CdMul==='function'?v220CdMul():1); if(typeof kinariAction==='function') kinariAction('surge',.8); player.unity-=surgeCost; act2.energy=Math.max(0,(act2.energy==null?80:act2.energy)-10+(hasPerk(act2,'resonance')?8:0)); tone(660,.35); triggerCharAction('surge');
  hit.slice().forEach(function(s){ damageShade(s, Math.round(player.atk*2.6*(hasPerk(act2,'guardian')?1.15:1)), getCompanionDef().surge+' tears through'); });
  updateHUD();
}
function doMend(){
  var cost = getCompanionDef().id==='ripplekin' ? 10 : 15;
  if(!player || player.unity<cost){ toast('Mend needs '+cost+' Unity.'); return; }
  if(player.hp>=player.maxHp){ toast('You are already at full health.'); return; }
  triggerCharAction('mend');
  player.unity-=cost; player.hp=Math.min(player.maxHp, player.hp+30);
  toast('You mend your wounds. +30 Health'); tone(540,.18); updateHUD();
}

// ---------- GAME LOOP ----------
/* ---------- DAY / NIGHT CYCLE ----------
   One full in-game day lasts 24 real minutes: the clock runs at
   60×, so 1 real second is 1 in-game minute and 1 real minute is
   1 in-game hour (minutes swapped for seconds). timeHours is the
   time of day in hours (0–24); it advances while playing, is
   written into every save, and Continue resumes at the saved time.
   A new journey starts at 08:00. updateDayNight() relights the
   whole scene from the clock each frame: the directional light is
   the sun by day and the moon by night, the sky-dome palette, fog,
   hemisphere/ambient/fill light, clouds, stars, the moon sprite
   and the explorer's lantern all follow — no extra lights are
   added beyond the one lantern, so night costs almost nothing.
   Night ambient lift (18:00–06:00): an extra boost is added to
   the existing hemisphere/ambient/fill lights only, ramped in
   smoothly through dusk (18:00→19:48) and out through dawn
   (04:12→06:00) so there is no jump at 18:00 or 06:00. Daytime
   (06:00–18:00) is untouched. The lift keeps the world, player
   and Kinari readable anywhere at night while the sky, stars
   and moon stay night-dark, and lamps still read as brightest. */
var timeHours = 8;
var lastClockText = '', lastTimeSaveH = 8, lastDayHour = 8;
function fmtClock(h){ var hh=Math.floor(h)%24, mm=Math.floor((h-Math.floor(h))*60); return (hh<10?'0':'')+hh+':'+(mm<10?'0':'')+mm; }
function phaseName(h){
  if(h<4.5) return 'Deep Night'; if(h<6) return 'First Light'; if(h<7.5) return 'Dawn';
  if(h<11.5) return 'Morning'; if(h<14) return 'Midday'; if(h<17) return 'Afternoon';
  if(h<18.75) return 'Golden Hour'; if(h<20) return 'Dusk'; if(h<22) return 'Evening'; return 'Night';
}
var DN = { // pre-allocated palette — the cycle lerps between these, no per-frame allocation
  zenDay:new THREE.Color(0.15,0.37,0.79), zenNight:new THREE.Color(0.012,0.028,0.085),
  midDay:new THREE.Color(0.47,0.71,0.93), midNight:new THREE.Color(0.045,0.085,0.19),
  horDay:new THREE.Color(0.86,0.93,0.99), horNight:new THREE.Color(0.09,0.13,0.23),
  horDusk:new THREE.Color(0.99,0.52,0.24),
  sunHigh:new THREE.Color(0xffdf9e), sunLow:new THREE.Color(0xff9a4d), moonCol:new THREE.Color(0x93b4e6),
  fogDay:new THREE.Color(0xbdd9ea), fogNight:new THREE.Color(0x0d1626), fogDusk:new THREE.Color(0xdfa06a),
  hemiSkyDay:new THREE.Color(0xfff3d6), hemiSkyNight:new THREE.Color(0x2c3e63),
  hemiGndDay:new THREE.Color(0x3a5c40), hemiGndNight:new THREE.Color(0x0c1420),
  ambDay:new THREE.Color(0xffe9c4), ambNight:new THREE.Color(0x8fa8d8),
  cloudDay:new THREE.Color(0xffffff), cloudNight:new THREE.Color(0x46586f),
  cloudShDay:new THREE.Color(0xdfe9f2), cloudShNight:new THREE.Color(0x39485e),
  tmpA:new THREE.Color(), tmpB:new THREE.Color(), tmpC:new THREE.Color(),
  // Per-region atmosphere (materials stage): fog tint + range and
  // ground-bounce tint, lerped in updateDayNight by where the
  // player stands. Identity through air and light, not recolour.
  regionAir:{
    greenhollow:{fog:new THREE.Color(0xc4e2c8), near:300, far:1500, gnd:new THREE.Color(0x3f6b3a)},
    duskmire:{fog:new THREE.Color(0x8d84a8), near:170, far:920, gnd:new THREE.Color(0x3a3348)},
    azure:{fog:new THREE.Color(0xbfe6f2), near:330, far:1650, gnd:new THREE.Color(0x4a7a72)},
    stonefall:{fog:new THREE.Color(0xe2d2ae), near:280, far:1400, gnd:new THREE.Color(0x7a6242)},
    stormvale:{fog:new THREE.Color(0xaebdd2), near:240, far:1250, gnd:new THREE.Color(0x46536b)},
    embercrag:{fog:new THREE.Color(0xe8b48a), near:220, far:1150, gnd:new THREE.Color(0x6e4530)},
    skyridge:{fog:new THREE.Color(0xcfeaf2), near:320, far:1600, gnd:new THREE.Color(0x5f8a72)},
    frostmere:{fog:new THREE.Color(0xe4f0f8), near:260, far:1350, gnd:new THREE.Color(0x9db8c8)},
    crosshaven:{fog:new THREE.Color(0xbdd9ea), near:300, far:1500, gnd:new THREE.Color(0x3a5c40)}
  },
  sunDir:new THREE.Vector3(), moonDir:new THREE.Vector3(), lightDir:new THREE.Vector3()
};
function updateDayNight(dt){
  if(!player) return;
  timeHours = (timeHours + dt/60) % 24; // 1 real second = 1 in-game minute
  var t = timeHours;
  // Midnight rollover: a new in-game day begins — the sanctuary
  // jobs-per-day limit (three a day, per the design docs) resets.
  if(lastDayHour - t > 12){
    player.gameDay = (player.gameDay || 1) + 1;
    player.jobsToday = 0; player.jobsDay = player.gameDay;
    if(playerMesh) toast('A new day dawns over the continent — sanctuary jobs have reset (3 available today).', 3600);
    saveGame(false);
  }
  lastDayHour = t;
  var sunAng = ((t - 6.5)/12.5) * Math.PI;           // sunrise 06:30 → sunset 19:00 — a long, gradual dusk
  var elev = Math.sin(sunAng);
  DN.sunDir.set(Math.cos(sunAng)*0.85, elev, 0.38).normalize();
  var moonAng = ((t >= 19 ? t - 19 : t + 5)/12) * Math.PI; // moonrise 19:00 → moonset 07:00
  DN.moonDir.set(Math.cos(moonAng)*0.8, Math.sin(moonAng), -0.3).normalize();
  var dayF = smoothstep(-0.14, 0.52, elev);          // wide band: light falls gradually through dusk, not off a cliff after 18:00
  var nightF = smoothstep(0.10, -0.34, elev);        // 0 by day → 1 in full night
  var duskF = Math.max(0, 1 - Math.abs(elev)/0.42);  // peaks as the sun crosses the horizon
  // Night ambient lift — clock-based, 18:00→06:00 only. 0 all day
  // (06:00–18:00, so daytime lighting is exactly as before), ramps
  // 0→1 through dusk 18:00→19:48, holds 1 through deep night, then
  // ramps 1→0 through dawn 04:12→06:00. Smoothstepped both ends,
  // so no visible jump at 18:00 or 06:00.
  var nightLift = 0;
  if(t >= 18) nightLift = smoothstep(18, 19.8, t);
  else if(t < 6) nightLift = t < 4.2 ? 1 : 1 - smoothstep(4.2, 6, t);
  var sun = window.__sun;
  if(sun && playerMesh){
    var sunI = 1.52 * smoothstep(-0.10, 0.55, elev); // high-key midday sun (board reference)
    var moonI = 0.34 * nightF;
    if(sunI >= moonI){
      DN.lightDir.copy(DN.sunDir);
      sun.intensity = sunI;
      sun.color.copy(DN.tmpA.copy(DN.sunLow).lerp(DN.sunHigh, Math.max(0, Math.min(1, elev*2.2))));
    } else {
      DN.lightDir.copy(DN.moonDir);
      sun.intensity = moonI;
      sun.color.copy(DN.moonCol);
    }
    sun.position.set(playerMesh.position.x + DN.lightDir.x*170, Math.max(14, DN.lightDir.y*170), playerMesh.position.z + DN.lightDir.z*170);
    sun.target.position.set(playerMesh.position.x, 0, playerMesh.position.z);
    sun.target.updateMatrixWorld();
  }
  var sm = window.__skyMat;
  if(sm){
    sm.uniforms.uZen.value.copy(DN.tmpA.copy(DN.zenNight).lerp(DN.zenDay, dayF));
    sm.uniforms.uMid.value.copy(DN.tmpA.copy(DN.midNight).lerp(DN.midDay, dayF));
    sm.uniforms.uHor.value.copy(DN.tmpA.copy(DN.horNight).lerp(DN.horDay, dayF)).lerp(DN.horDusk, duskF*0.6);
    sm.uniforms.uSunCol.value.setRGB(1.0, 0.86 - duskF*0.36, 0.56 - duskF*0.34);
    sm.uniforms.uSunI.value = Math.max(0, Math.min(1, elev*3)) * (1 - nightF);
    sm.uniforms.sunDir.value.copy(DN.sunDir);
  }
  if(window.__stars) window.__stars.opacity = nightF * 0.95;
  if(window.__moon){
    window.__moon.position.copy(DN.moonDir).multiplyScalar(2720);
    window.__moonMat.opacity = nightF * 0.95;
  }
  if(window.__hemi){
    // Base 0.46 at night / 1.08 by day, plus the night lift (+0.34
    // at full night → 0.80) so ground and foliage never go near-
    // black, while staying clearly below daytime brightness.
    window.__hemi.intensity = 0.46 + dayF*0.62 + nightLift*0.34;
    window.__hemi.color.copy(DN.tmpA.copy(DN.hemiSkyNight).lerp(DN.hemiSkyDay, dayF));
    window.__hemi.groundColor.copy(DN.tmpA.copy(DN.hemiGndNight).lerp(DN.hemiGndDay, dayF));
    // Lift the hemisphere ground colour a touch with the boost too,
    // so upward-facing ground bounce doesn't stay near-black in woods.
    if(nightLift > 0) window.__hemi.groundColor.lerp(DN.tmpB.set(0x24344d), nightLift*0.45);
  }
  if(window.__amb){
    // Base 0.17 at night / 0.25 by day, plus the night lift (+0.28
    // at full night → 0.45) in the existing cool night-blue, so the
    // player and Kinari stay readable with no lamp or lantern nearby.
    window.__amb.intensity = 0.17 + dayF*0.08 + nightLift*0.28;
    window.__amb.color.copy(DN.tmpA.copy(DN.ambNight).lerp(DN.ambDay, dayF));
  }
  if(window.__fill) window.__fill.intensity = 0.06 + dayF*0.22 + nightLift*0.12;
  if(window.__cloudMats){
    window.__cloudMats[0].color.copy(DN.tmpA.copy(DN.cloudNight).lerp(DN.cloudDay, dayF));
    window.__cloudMats[1].color.copy(DN.tmpA.copy(DN.cloudShNight).lerp(DN.cloudShDay, dayF));
    window.__cloudMats[0].opacity = 0.58 + dayF*0.38; // fuller, brighter cumulus by day
    window.__cloudMats[1].opacity = 0.52 + dayF*0.36;
  }
  var indoors = (typeof b6Inside !== 'undefined' && !!b6Inside);
  if(renderer) renderer.toneMappingExposure = 1.10 + dayF*0.13 + duskF*0.03 + (indoors ? 0.05 : 0);
  if(scene && scene.fog){
    scene.fog.color.copy(DN.tmpA.copy(DN.fogNight).lerp(DN.fogDay, dayF)).lerp(DN.fogDusk, duskF*0.35);
    // Regional air: tint + range ease toward the region under the
    // player (Crosshaven hub air near the centre), stronger by day.
    var air = DN.regionAir.crosshaven;
    if(playerMesh && Math.hypot(playerMesh.position.x, playerMesh.position.z) > 240 && typeof regionAt === 'function'){
      var regNow = regionAt(playerMesh.position.x, playerMesh.position.z);
      if(regNow && DN.regionAir[regNow.id]) air = DN.regionAir[regNow.id];
    }
    scene.fog.color.lerp(air.fog, dayF*0.38);
    var fogFar = air.far * (0.72 + dayF*0.28), fogNear = air.near * (0.8 + dayF*0.2);
    scene.fog.near += (fogNear - scene.fog.near) * Math.min(1, dt*0.8 + 0.02);
    scene.fog.far += (fogFar - scene.fog.far) * Math.min(1, dt*0.8 + 0.02);
    if(window.__hemi && dayF > 0.05) window.__hemi.groundColor.lerp(air.gnd, dayF*0.35);
    if(scene.background && scene.background.isColor) scene.background.copy(scene.fog.color);
  }
  if(indoors && window.__amb){
    // Warm interior balance: lamplit rooms stay golden at any hour
    // (emissive + ambient only — light count never changes).
    window.__amb.color.lerp(DN.tmpC.set(0xffd9a0), 0.55);
    window.__amb.intensity += 0.14;
    if(window.__hemi) window.__hemi.intensity += 0.08;
  }
  if(window.__lantern && playerMesh){
    window.__lantern.intensity = nightF*2.9 + duskF*0.8; // a real pool of warm light around the explorer at night
    window.__lantern.position.set(playerMesh.position.x, playerMesh.position.y + 2.6, playerMesh.position.z);
  }
  // Street lamps follow the same clock: dim glass by day, then
  // from dusk the glass brightens, the halos and the pools of
  // light on the ground fade up, and the six pooled PointLights
  // are re-assigned (a few times a second) to the lamps nearest
  // the player — so Crosshaven, the roads and the towns are
  // genuinely lit at night while the wilds stay dark, for the
  // cost of six lights however many lamps there are.
  var lampGlow = Math.max(nightF, duskF*0.55);
  window.__lampGlow = lampGlow;
  if(window.__lampMats){
    window.__lampMats.glass.color.setScalar(0.22 + lampGlow*0.95);
    window.__lampMats.pool.opacity = lampGlow*0.5;
    window.__lampMats.halo.opacity = lampGlow*0.3;
  }
  if(window.__lampLights && window.__lampPts && playerMesh){
    DN.lampT = (DN.lampT || 0) + dt;
    var lampOn = lampGlow > 0.03;
    if(DN.lampT > 0.22 || !lampOn){
      DN.lampT = 0;
      var usedL = {};
      for(var li = 0; li < window.__lampLights.length; li++){
        var L = window.__lampLights[li], bestI = -1, bestD = 1e18;
        for(var pi = 0; pi < window.__lampPts.length; pi++){
          if(usedL[pi]) continue;
          var lp = window.__lampPts[pi];
          var dd = (lp.x - playerMesh.position.x)*(lp.x - playerMesh.position.x) + (lp.z - playerMesh.position.z)*(lp.z - playerMesh.position.z);
          if(dd < bestD){ bestD = dd; bestI = pi; }
        }
        if(bestI >= 0){
          usedL[bestI] = 1;
          var bp = window.__lampPts[bestI];
          L.position.set(bp.x, bp.y + 3.05, bp.z);
          L.color.setHex(bp.glass);
          L.userData.on = lampOn && bestD < 3600; // a pooled light only burns within 60 units
        } else L.userData.on = false;
      }
    }
    for(var lj = 0; lj < window.__lampLights.length; lj++){
      window.__lampLights[lj].intensity = window.__lampLights[lj].userData.on ? lampGlow*1.25 : 0;
    }
  }
  // Cottage & landmark window panes share this clock too: dark glass
  // by day, warm lamplight only from dusk (materials register
  // themselves on window.__winMats when a house is built).
  if(window.__winMats){ var wGlow=0.04+Math.max(nightF, duskF*0.7)*1.05; for(var wi=0; wi<window.__winMats.length; wi++){ window.__winMats[wi].emissiveIntensity=wGlow; } }
  // HUD clock + full-map clock — text updates only when the minute changes
  var ct = fmtClock(t);
  if(ct !== lastClockText){
    lastClockText = ct;
    var icon = elev > 0 ? '☀' : '☾';
    var hc = byId('hudClock'); if(hc) hc.textContent = icon + ' ' + ct;
    var fc = byId('fullMapClock'); if(fc) fc.textContent = icon + ' ' + ct + ' · ' + phaseName(t);
  }
  // The clock alone is worth a silent save once a game hour, so a
  // crash or a closed tab still resumes near the saved time of day.
  var dh = Math.abs(t - lastTimeSaveH); if(dh > 12) dh = 24 - dh;
  if(dh >= 1){ lastTimeSaveH = t; if(playerMesh) saveGame(false); }
}

/* ================================================================
   V2.6.26 P0 — dev performance overlay + audit hook.
   window.__perfAudit() returns a JSON snapshot (frame stats,
   renderer.info, heap, scene counts, player position, quality).
   The overlay is a DOM panel toggled by Settings -> Graphics ->
   Performance Overlay (default off) or ?perf=1. It updates at
   2 Hz from cached counters; when off it costs one boolean check
   per frame. Dev tool only — not a player feature.
   ================================================================ */
var __perfRing = [];           // last 240 raw frame times (ms)
var __perfCounts = null, __perfCountsAt = 0;
var __perfOverlayEl = null, __perfOverlayAt = 0;
var __perfForced = /[?&]perf=1/.test(location.search);
function __perfFrame(ms){
  if(ms > 250) ms = 250;
  __perfRing.push(ms);
  if(__perfRing.length > 240) __perfRing.shift();
}
function __perfSceneCounts(){
  var now = performance.now();
  if(__perfCounts && now - __perfCountsAt < 2000) return __perfCounts;
  __perfCountsAt = now;
  var c = { objects:0, meshes:0, skinned:0, mixers:0, casters:0, lights:0 };
  if(typeof scene !== 'undefined' && scene){
    scene.traverse(function(o){
      c.objects++;
      if(o.isLight) c.lights++;
      if(o.userData && o.userData.v4anim) c.mixers++;
      if(o.isMesh || o.isSkinnedMesh){
        c.meshes++;
        if(o.isSkinnedMesh) c.skinned++;
        if(o.castShadow) c.casters++;
      }
    });
  }
  __perfCounts = c;
  return c;
}
window.__perfAudit = function(){
  var sorted = __perfRing.slice().sort(function(a,b){ return a-b; });
  var avg = sorted.length ? sorted.reduce(function(a,b){ return a+b; }, 0) / sorted.length : 0;
  var p95 = sorted.length ? sorted[Math.min(sorted.length-1, Math.floor(sorted.length*.95))] : 0;
  var s = (typeof player !== 'undefined' && player && player.settings) ? player.settings : {};
  var counts = __perfSceneCounts();
  var out = {
    version: 'V2.6.26',
    fps: avg ? +(1000/avg).toFixed(1) : null,
    frameAvgMs: +avg.toFixed(2), frameP95Ms: +p95.toFixed(2),
    framesSampled: sorted.length,
    calls: null, triangles: null, geometries: null, textures: null, programs: null,
    heapMB: (performance && performance.memory) ? +(performance.memory.usedJSHeapSize/1048576).toFixed(1) : null,
    objects: counts.objects, meshes: counts.meshes, skinned: counts.skinned,
    v4AnimRoots: counts.mixers, shadowCasters: counts.casters, lights: counts.lights,
    player: (typeof playerMesh !== 'undefined' && playerMesh) ? { x:+playerMesh.position.x.toFixed(1), z:+playerMesh.position.z.toFixed(1) } : null,
    quality: s.quality || null,
    pixelRatio: (typeof renderer !== 'undefined' && renderer) ? renderer.getPixelRatio() : null
  };
  if(typeof renderer !== 'undefined' && renderer){
    out.calls = renderer.info.render.calls;
    out.triangles = renderer.info.render.triangles;
    out.geometries = renderer.info.memory.geometries;
    out.textures = renderer.info.memory.textures;
    out.programs = (renderer.info.programs || []).length;
  }
  return out;
};
/* V2.6.26 P5: adaptive quality (balanced only). If the rolling
   frame p95 stays above 40 ms for 5 s, step the pixel ratio down
   (x0.85, x0.7, x0.55 of the preset base), min 10 s between steps.
   Never steps up mid-session; any manual settings change re-applies
   the full preset ratio via applySettings. */
var __adLevel = 0, __adBadSince = 0, __adLastStep = 0, __adLastEval = 0;
var __AD_SCALE = [1, .85, .7, .55];
function __adaptiveTick(){
  var now = performance.now();
  if(now - __adLastEval < 1000) return;
  __adLastEval = now;
  if(document.hidden) return;
  if(typeof player === 'undefined' || !player || !player.settings) return;
  if(player.settings.quality !== 'balanced') { __adLevel = 0; __adBadSince = 0; return; }
  if(__perfRing.length < 40 || __adLevel >= 3) return;
  var sorted = __perfRing.slice().sort(function(a,b){ return a-b; });
  var p95 = sorted[Math.min(sorted.length-1, Math.floor(sorted.length*.95))];
  if(p95 > 40){
    if(!__adBadSince) __adBadSince = now;
    else if(now - __adBadSince > 5000 && now - __adLastStep > 10000){
      __adLevel++;
      __adLastStep = now; __adBadSince = 0;
      var narrow = innerWidth < 700;
      var base = Math.min(devicePixelRatio || 1, narrow ? 1.6 : 1.75);
      try { renderer.setPixelRatio(Math.max(.6, base * __AD_SCALE[__adLevel])); } catch(e){}
    }
  } else __adBadSince = 0;
}
function __perfTick(){
  var on = __perfForced;
  if(!on && typeof player !== 'undefined' && player && player.settings) on = !!player.settings.perfOverlay;
  if(!on){ if(__perfOverlayEl) __perfOverlayEl.style.display = 'none'; return; }
  var now = performance.now();
  if(now - __perfOverlayAt < 500) return;
  __perfOverlayAt = now;
  if(!__perfOverlayEl){
    __perfOverlayEl = document.createElement('div');
    __perfOverlayEl.id = 'perfOverlay';
    __perfOverlayEl.style.cssText = 'position:fixed;top:6px;left:6px;z-index:9999;pointer-events:none;font:11px/1.5 monospace;color:#d8f3d0;background:rgba(10,16,10,.62);padding:6px 8px;border-radius:6px;white-space:pre;';
    document.body.appendChild(__perfOverlayEl);
  }
  __perfOverlayEl.style.display = '';
  var a = window.__perfAudit();
  __perfOverlayEl.textContent =
    'fps ' + a.fps + '  avg ' + a.frameAvgMs + 'ms  p95 ' + a.frameP95Ms + 'ms\n' +
    'calls ' + a.calls + '  tris ' + (a.triangles != null ? (a.triangles/1000000).toFixed(2) + 'M' : '-') + '\n' +
    'tex ' + a.textures + '  geo ' + a.geometries + '  heap ' + a.heapMB + 'MB\n' +
    'mesh ' + a.meshes + '  skin ' + a.skinned + '  cast ' + a.shadowCasters + '\n' +
    'q ' + a.quality + '  pr ' + a.pixelRatio;
}
function startGameLoop(){ if(!animId && worldBuilt){ clock.getDelta(); animId=requestAnimationFrame(loop); } }
function stopGameLoop(){ if(animId){ cancelAnimationFrame(animId); animId=null; } }
var walkPhase=0, miniT=0, posSaveT=0, cdUiT=0, animMove=0;
var prevPX=null, prevPZ=0, speedSm=0; // measured ground speed, for the speed-matched gait
// Wandering NPCs: stroll to a point near home, pause, stroll on.
// They face their heading, keep their feet on the ground (standY, so
// they cross bridges on the deck too), stay out of the water, and stop
// for a while when the player talks to them (pauseT).
function updateWanderer(n, dt){
  var m=n.mesh;
  if(n.pauseT>0){ n.pauseT-=dt; n.moveBlend+=(0-n.moveBlend)*Math.min(1,dt*8); m.position.y=standY(m.position.x, m.position.z); n.x=m.position.x; n.z=m.position.z; return; }
  if(n.state==='wait'){
    n.wait-=dt;
    n.moveBlend+=(0-n.moveBlend)*Math.min(1,dt*8);
    if(n.wait<=0){
      var aa=Math.random()*Math.PI*2, rr=4+Math.random()*n.roam;
      var cand=findDry(n.hx+Math.cos(aa)*rr, n.hz+Math.sin(aa)*rr, n.hx, n.hz);
      if(!colliderClear(cand[0],cand[1],0.4)){ n.wait=0.5; }
      else { n.tx=cand[0]; n.tz=cand[1]; n.state='walk'; }
    }
  } else {
    var dx=n.tx-m.position.x, dz=n.tz-m.position.z, d=Math.hypot(dx,dz);
    if(d<0.6){ n.state='wait'; n.wait=2+Math.random()*5; }
    else {
      var step=Math.min(d, n.speed*dt);
      var nx2=m.position.x+dx/d*step, nz2=m.position.z+dz/d*step;
      if(isWet(nx2, nz2, .5)){
        // The target is dry, but the straight path to it wades through
        // water (a pond, the stream, the moat). Stop at the water's
        // edge and pick a fresh target after a pause instead.
        n.state='wait'; n.wait=1+Math.random()*2;
        n.moveBlend+=(0-n.moveBlend)*Math.min(1,dt*8);
      } else {
        m.position.x=nx2; m.position.z=nz2;
        var targetYaw=Math.atan2(dx, dz), cur=m.rotation.y, diff=targetYaw-cur;
        while(diff>Math.PI) diff-=Math.PI*2; while(diff<-Math.PI) diff+=Math.PI*2;
        m.rotation.y=cur+diff*Math.min(1, dt*6);
        n.walkPhase+=phaseForDistance(step, n.speed);
        n.moveBlend+=(0.75-n.moveBlend)*Math.min(1,dt*6);
      }
    }
  }
  resolveColliders(m.position,0.35);
  m.position.y=standY(m.position.x, m.position.z);
  n.x=m.position.x; n.z=m.position.z;
}
function loop(){
  animId=requestAnimationFrame(loop);
  var dtRaw=clock.getDelta();
  var dt=Math.min(dtRaw, .05);
  var t=clock.elapsedTime;
  __perfFrame(dtRaw*1000); __perfTick(); __adaptiveTick();
  if(!playerMesh){ renderer.render(scene,camera); return; }

  // Cooldowns tick down independently
  cds.strike=Math.max(0, cds.strike-dt); cds.skill=Math.max(0, cds.skill-dt); cds.surge=Math.max(0, cds.surge-dt);
  cdUiT-=dt;
  if(cdUiT<=0){
    cdUiT=.1;
    byId('cdAttack').textContent = cds.strike>0 ? cds.strike.toFixed(1)+'s' : '';
    byId('cdSkill').textContent = cds.skill>0 ? cds.skill.toFixed(1)+'s' : '';
    byId('cdSurge').textContent = cds.surge>0 ? cds.surge.toFixed(1)+'s' : '';
    byId('abAttack').disabled = cds.strike>0; byId('abSkill').disabled = cds.skill>0; byId('abSurge').disabled = cds.surge>0;
  }

  // Movement input
  var mx=0, mz=0;
  if(keys['w']||keys['arrowup']) mz-=1;
  if(keys['s']||keys['arrowdown']) mz+=1;
  if(keys['a']||keys['arrowleft']) mx-=1;
  if(keys['d']||keys['arrowright']) mx+=1;
  if(joyVec.x||joyVec.y){ mx+=joyVec.x; mz+=joyVec.y; }
  /* V2.6.38: balloon flight locks locomotion (flight-dock-v4.js
     sets window.__flightLock while boarding/flying/disembarking).
     Camera look-around and menus stay available; only movement
     input and click-to-move are held. */
  if(window.__flightLock){ mx=0; mz=0; moveTarget=null; }
  var moving=false;
  var preMoveX=playerMesh.position.x, preMoveZ=playerMesh.position.z;
  var sprint = ((keys['shift'] || sprintToggle) ? 1.55 : 1);
  var speed=(6.4 + (player?player.spd*.14:0)) * sprint * (typeof mountSpeedMul==='function'?mountSpeedMul():1) * (typeof b6SpeedMul==='function'?b6SpeedMul():1) * (typeof v220SpeedMul==='function'?v220SpeedMul():1) * dt;
  if(mx||mz){
    moveTarget=null;
    var len=Math.hypot(mx,mz); mx/=len; mz/=len;
    var sin=Math.sin(camYaw), cos=Math.cos(camYaw);
    var wx = mx*cos + mz*sin, wz = -mx*sin + mz*cos;
    playerMesh.position.x += wx * speed;
    playerMesh.position.z += wz * speed;
    playerMesh.rotation.y=Math.atan2(wx, wz);
    moving=true;
  } else if(moveTarget){
    var dx=moveTarget.x-playerMesh.position.x, dz=moveTarget.z-playerMesh.position.z;
    var d=Math.hypot(dx,dz);
    if(d<.5){ moveTarget=null; }
    else { playerMesh.position.x+=dx/d*speed; playerMesh.position.z+=dz/d*speed; playerMesh.rotation.y=Math.atan2(dx,dz); moving=true; }
  }
  if(typeof mountState!=='undefined' && mountState.mounted && typeof mountCanTraverse==='function' && !mountCanTraverse(playerMesh.position.x,playerMesh.position.z)){
    playerMesh.position.x=preMoveX; playerMesh.position.z=preMoveZ; moveTarget=null;
  }
  var rad=Math.hypot(playerMesh.position.x, playerMesh.position.z);
  var maxR=WORLD_R-6;
  if(rad>maxR && !(typeof b6Inside!=='undefined'&&b6Inside)){ playerMesh.position.x*=maxR/rad; playerMesh.position.z*=maxR/rad; }
  if(typeof b6ClampInside==='function') b6ClampInside();
  // V2.4.0: full collision resolve — circles, fence segments and
  // oriented building boxes, with a player radius. Flying mounts
  // (altitude > 2.2) pass over obstacles; ground mounts are wider.
  var flying=(typeof mountState!=='undefined'&&mountState.mounted&&(mountState.alt||0)>2.2);
  if(!flying && !window.__flightLock) resolveColliders(playerMesh.position,
    (typeof mountState!=='undefined'&&mountState.mounted)?0.55:0.38);
  // Character animation — damped locomotion blend + timed action overlay.
  // The gait phase advances by the distance the character ACTUALLY
  // covered this frame (after collisions and click-to-move), so the
  // stride rate always matches the ground passing underneath: slow
  // steps for a slow walk, a fast turnover at a sprint, and planted
  // feet that do not slide.
  var moveTargetBlend = moving ? (sprint>1 ? 1.3 : .8) : 0;
  animMove += (moveTargetBlend-animMove)*Math.min(1, dt*9);
  if(Math.abs(animMove)<.01 && !moving) animMove=0;
  if(prevPX===null){ prevPX=playerMesh.position.x; prevPZ=playerMesh.position.z; }
  var distF=Math.min(Math.hypot(playerMesh.position.x-prevPX, playerMesh.position.z-prevPZ), 16*dt);
  prevPX=playerMesh.position.x; prevPZ=playerMesh.position.z;
  var instS = dt>0 ? distF/dt : 0;
  speedSm += (instS-speedSm)*Math.min(1, dt*10);
  if(distF>0.0001) walkPhase += phaseForDistance(distF, Math.max(speedSm,.8));
  if(charAction.name){ charAction.t+=dt; if(charAction.t>=charAction.dur){ charAction.name=null; charAction.t=0; charAction.dur=0; } }
  animateHumanoid(playerMesh, dt, {time:t, move:animMove, phase:walkPhase, speed:speedSm, seated:(typeof mountState!=='undefined'&&mountState.mounted), action: charAction.name? charAction : null});
  playerMesh.position.y=(typeof b6FloorY==='function'&&b6FloorY()!=null)?b6FloorY():standY(playerMesh.position.x, playerMesh.position.z);
  npcs.forEach(function(n, ni){
    if(n.wander){
      var __wdx = n.mesh.position.x - playerMesh.position.x, __wdz = n.mesh.position.z - playerMesh.position.z;
      if(__wdx*__wdx + __wdz*__wdz > 3600){
        n.__steerAcc = (n.__steerAcc || 0) + dt;
        if(n.__steerAcc >= .2){ updateWanderer(n, n.__steerAcc); n.__steerAcc = 0; }
      } else updateWanderer(n, dt);
    }
    if(n.stallholder){
      var present=(timeHours>=6&&timeHours<22)||n.stall.kind==='food';
      n.away=!present;
      if(n.collider) n.collider.r=present?.55:0;
      if(!present){ n.mesh.visible=false; if(n.label)n.label.visible=false; return; }
      var pdx=playerMesh.position.x-n.x, pdz=playerMesh.position.z-n.z;
      var pd=Math.hypot(pdx,pdz);
      if(n.label) n.label.visible=pd<18;
      var targetRy=pd<8?Math.atan2(pdx,pdz):n.baseRy+Math.sin(t*.35+n.phase)*.38;
      var dry=targetRy-n.mesh.rotation.y;
      while(dry>Math.PI)dry-=Math.PI*2; while(dry<-Math.PI)dry+=Math.PI*2;
      n.mesh.rotation.y+=dry*Math.min(1,dt*3);
      var cyc=(t+n.phase)%11;
      animateHumanoid(n.mesh, dt, {time:t, move:0, phase:0, speed:0, seed:ni*1.7+1,
        action:(cyc<1.4&&pd<30)?{name:'gather',t:cyc,dur:1.4}:null});
      return;
    }
    animateHumanoid(n.mesh, dt, {time:t, move:n.wander? n.moveBlend : 0, phase:n.wander? n.walkPhase : 0, speed:n.wander? n.speed : 0, seed:ni*1.7+1});
  });

  // Kinari follows — but never through water. The follow lerp cuts
  // corners, which used to drag the companion through the moat beside
  // the bridges; now a wet step is pulled back toward the (dry)
  // player, so the companion crosses on the deck like everything else.
  var kx=(typeof mountState!=='undefined'&&mountState.mounted)?playerMesh.position.x:playerMesh.position.x - Math.sin(playerMesh.rotation.y)*1.5 - .7;
  var kz=(typeof mountState!=='undefined'&&mountState.mounted)?playerMesh.position.z:playerMesh.position.z - Math.cos(playerMesh.rotation.y)*1.5;
  var knx=kinariMesh.position.x + (kx-kinariMesh.position.x)*Math.min(1,dt*4);
  var knz=kinariMesh.position.z + (kz-kinariMesh.position.z)*Math.min(1,dt*4);
  if(!(typeof b6Inside!=='undefined'&&b6Inside) && isWet(knx, knz, .5) && !isWet(playerMesh.position.x, playerMesh.position.z, .5)){
    var kDry=findDry(knx, knz, playerMesh.position.x, playerMesh.position.z);
    knx=kDry[0]; knz=kDry[1];
  }
  kinariMesh.position.x=knx; kinariMesh.position.z=knz;
  if(!(typeof mountState!=='undefined'&&mountState.mounted) && !window.__flightLock)
    resolveColliders(kinariMesh.position,0.34);
  kinariMesh.position.y=((typeof b6FloorY==='function'&&b6FloorY()!=null)?b6FloorY():standY(kinariMesh.position.x, kinariMesh.position.z))+.02;
  kinariMesh.rotation.y=playerMesh.rotation.y - Math.PI/2;
  updateKinariGait(kinariMesh, dt, t);
  if(getCompanionDef().id==='ripplekin' && player && player.hp<player.maxHp) { player.hp=Math.min(player.maxHp, player.hp + dt*.5); }
  // Day/night cycle — advances the in-game clock (24 real minutes
  // per day) and relights the scene: sun/moon + shadow frustum
  // follow the player so soft shadows stay crisp at any hour. The
  // clock is fed the RAW frame time (capped at 1s), not the
  // gameplay-clamped dt, so a day really lasts 24 real minutes
  // even on a slow phone whose frames run long.
  updateDayNight(Math.min(dtRaw, 1));
  // Sky dome and clouds ride along with the player, and the clouds
  // drift slowly overhead — the horizon never gets closer.
  if(window.__sky && playerMesh) window.__sky.position.set(playerMesh.position.x, 0, playerMesh.position.z);
  if(window.__clouds && playerMesh){
    window.__clouds.position.x=playerMesh.position.x; window.__clouds.position.z=playerMesh.position.z;
    window.__clouds.rotation.y += dt*.0016;
  }

  // Wild Kinari wander their stretch of road; a bonded slot respawns a
  // fresh wild Kinari ~20s later, so the world stays populated and
  // duplicates of every species remain there to be bonded.
  wildKinari.forEach(function(w){
    if(w.goneHome){
      w.mesh.visible=false;
      if(w.respawnAt && t>=w.respawnAt){
        w.goneHome=false; w.respawnAt=0; w.departing=false;
        w.mesh.scale.set(.85,.85,.85); w.mesh.rotation.y=0;
        w.mesh.position.set(w.ax, groundY(w.ax,w.az), w.az);
        w.mesh.visible=true;
        spawnPortal(w.ax, w.az, KINARI[w.species].color, 1.1);
      }
      return;
    }
    if(w.departing) return; // the departure animation below owns this mesh
    var bonded = false;
    if(w.ring) w.ring.visible=false;
    var tx=w.ax+Math.sin(t*.25+w.phase)*3.2, tz=w.az+Math.cos(t*.2+w.phase)*3.2;
    // The anchor is dry-checked at spawn, but the wander offset around
    // it was not — a Kinari anchored near the Duskmire bridge could
    // drift its 3.2 units sideways into the moat and stand in the
    // water. Clamp the target through the same dry-land check as
    // placement, and ease back to the anchor if a step ever lands wet.
    if(isWet(tx,tz,1)){ var wDry=findDry(tx,tz,w.ax,w.az); tx=wDry[0]; tz=wDry[1]; }
    var dx=tx-w.mesh.position.x, dz=tz-w.mesh.position.z;
    w.mesh.position.x+=dx*Math.min(1,dt*.5); w.mesh.position.z+=dz*Math.min(1,dt*.5);
    if(isWet(w.mesh.position.x, w.mesh.position.z, .5)){
      w.mesh.position.x+=(w.ax-w.mesh.position.x)*.3; w.mesh.position.z+=(w.az-w.mesh.position.z)*.3;
    }
    if(Math.abs(dx)+Math.abs(dz)>.2) w.mesh.rotation.y=Math.atan2(dx,dz)-Math.PI/2;
    w.mesh.position.y = standY(w.mesh.position.x, w.mesh.position.z) + .02;
    updateKinariGait(w.mesh, dt, t);
    w.x=w.mesh.position.x; w.z=w.mesh.position.z;
  });

  // Sanctuary crystals idle animation + shard spin
  sanctuaryCrystals.forEach(function(c, i){ c.rotation.y += dt*.8; c.position.y = (c.userData.baseY||1.2) + Math.sin(t*1.6+i)*0.12; });
  var __wStep = !EOU_PHONE_TAILOR || ((__tailorFrame = (__tailorFrame + 1) % 3) === 0); var __wDt = dt * (EOU_PHONE_TAILOR ? 3 : 1); // V3.1.2: on phones the water updates below run every 3rd frame, scroll offsets x3 to compensate
  if(__wStep) (window.__fallTexs||[]).forEach(function(ftx){ if(ftx && ftx.t) ftx.t.offset.y -= __wDt*(ftx.sp||.85); else if(ftx) ftx.offset.y -= __wDt*.85; }); // waterfalls fall: each sheet layer scrolls at its own speed (Batch D)
  // Water motion — one shared system: wave textures drift on every
  // water surface, the sea and moat swell on their vertices, and the
  // foam rings/discs breathe, so shorelines lap instead of sitting
  // still. All cheap: texture offsets, ~3k vertices, opacity values.
  WATER_T += dt;
  if(typeof VEG_TIME!=='undefined') VEG_TIME.value=WATER_T;
  if(typeof window!=='undefined' && window.LivingWorld) window.LivingWorld.time.value=WATER_T;
  if(__wStep) for(var wti=0; wti<WATER_TEXS.length; wti++){ var we2=WATER_TEXS[wti]; we2.t.offset.x=(we2.t.offset.x+__wDt*we2.sx)%1; we2.t.offset.y=(we2.t.offset.y+__wDt*we2.sy)%1; }
  if(__wStep) for(var wai=0; wai<WATER_ANIMS.length; wai++){
    var wa2=WATER_ANIMS[wai];
    if(wa2.mesh.visible===false) continue;
    if(playerMesh){ // V2.6.26 P8: freeze vertex waves on water far beyond sight (sphere-aware: the sea still animates at its shores)
      if(!wa2.mesh.geometry.boundingSphere) wa2.mesh.geometry.computeBoundingSphere();
      var __wdx=wa2.mesh.position.x-playerMesh.position.x, __wdz=wa2.mesh.position.z-playerMesh.position.z;
      var __wr=wa2.mesh.geometry.boundingSphere.radius*Math.max(Math.abs(wa2.mesh.scale.x), Math.abs(wa2.mesh.scale.z)) + 240;
      if(__wdx*__wdx + __wdz*__wdz > __wr*__wr) continue;
    }
    var wp3=wa2.mesh.geometry.attributes.position;
    for(var wvi=0; wvi<wp3.count; wvi++){
      var wx3=wa2.base[wvi*3], wy3=wa2.base[wvi*3+1];
      wp3.setZ(wvi, Math.sin(wx3*wa2.f+WATER_T*1.25+wa2.ph)*wa2.amp + Math.cos(wy3*wa2.f*.9+WATER_T*.85)*wa2.amp*.7);
    }
    wp3.needsUpdate=true; wa2.mesh.geometry.computeVertexNormals();
  }
  if(__wStep) for(var wfi=0; wfi<FOAM_ANIMS.length; wfi++){ var wf3=FOAM_ANIMS[wfi]; wf3.mat.opacity=wf3.base*(.72+.28*Math.sin(WATER_T*.9+wf3.ph)); }
  shardMeshes.forEach(function(s){ if(s.mesh.visible){ s.mesh.rotation.y += dt*1.6; s.mesh.position.y = groundY(s.x, s.z) + 1.1 + Math.sin(t*2+s.idx*2)*.18; } });

  // Portal effects — spin up, hold, fade out
  for(var ei=effects.length-1; ei>=0; ei--){
    var ef=effects[ei]; ef.t+=dt; var ep=Math.min(1, ef.t/ef.dur);
    ef.group.rotation.y += dt*2.6;
    var es=.35+.65*Math.min(1, ep*2.2); ef.group.scale.set(es,es,es);
    var eop = ep<.65 ? 1 : 1-(ep-.65)/.35;
    ef.mats.forEach(function(mt){ mt.opacity=eop*mt.userData.baseOp; });
    if(ef.light) ef.light.intensity=1.3*eop;
    if(ep>=1){
      // Return the pooled light (never remove it — the scene's light
      // count must stay constant) and dispose the ring/disc geometry
      // and materials so repeated portals don't leak GPU resources.
      releasePortalLight(ef.lightSlot);
      ef.group.traverse(function(o){ if(o.isMesh){ if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); } });
      scene.remove(ef.group); effects.splice(ei,1);
    }
  }
  // Kinari departures — a bonded Kinari rises, shrinks and spins into
  // the portal, then arrives at the home sanctuary through a second one
  for(var di=departures.length-1; di>=0; di--){
    var dp=departures[di]; dp.t+=dt; var dpp=Math.min(1, dp.t/dp.dur);
    var dm=dp.w.mesh;
    dm.position.y = groundY(dm.position.x, dm.position.z) + dpp*1.7;
    var dsc=.85*(1-dpp*.88); dm.scale.set(Math.max(.02,dsc), Math.max(.02,dsc), Math.max(.02,dsc));
    dm.rotation.y += dt*6;
    if(dpp>=1){
      dm.visible=false; dp.w.goneHome=true; dp.w.departing=false;
      dp.w.respawnAt=t+20; // a fresh wild Kinari wanders in ~20s later
      departures.splice(di,1);
      var arrived=findInstance(dp.instanceId);
      var destD=(arrived && arrived.homeRegion==='crosshaven') ? {x:0, z:16, name:'Crosshaven Great'} : regionById((arrived&&arrived.homeRegion)||draft.homeRegion); // V2.6.45: real Great Sanctuary gathering point (0,16), not the stale (-48,-90)
      spawnPortal(destD.x+2.5, destD.z+2.5, KINARI[dp.species].color, 1.7);
      if(arrived) spawnResident(arrived); else syncResidents();
      toast(KINARI[dp.species].name+' has gone through the portal to the '+destD.name+' Sanctuary — find it any time in your Kinari Collection.', 4600); tone(880,.25);
      updateHUD();
    }
  }
  // Sanctuary residents wander their home grounds
  residents.forEach(function(rs){
    var rtx=rs.ax+Math.sin(t*.3+rs.phase)*3.4, rtz=rs.az+Math.cos(t*.24+rs.phase)*3.4;
    if(isWet(rtx,rtz,1)){ var rDry=findDry(rtx,rtz,rs.ax,rs.az); rtx=rDry[0]; rtz=rDry[1]; }
    var rdx=rtx-rs.mesh.position.x, rdz=rtz-rs.mesh.position.z;
    rs.mesh.position.x+=rdx*Math.min(1,dt*.5); rs.mesh.position.z+=rdz*Math.min(1,dt*.5);
    if(isWet(rs.mesh.position.x, rs.mesh.position.z, .5)){
      rs.mesh.position.x+=(rs.ax-rs.mesh.position.x)*.3; rs.mesh.position.z+=(rs.az-rs.mesh.position.z)*.3;
    }
    if(Math.abs(rdx)+Math.abs(rdz)>.2) rs.mesh.rotation.y=Math.atan2(rdx,rdz)-Math.PI/2;
    rs.mesh.position.y=standY(rs.mesh.position.x, rs.mesh.position.z)+.02;
    updateKinariGait(rs.mesh, dt, t);
    rs.x=rs.mesh.position.x; rs.z=rs.mesh.position.z;
  });

  // Shades AI
  shades.forEach(function(sh){
    if(sh.userData.dead) return;
    sh.position.y=standY(sh.position.x, sh.position.z)+.18+Math.sin(t*2+sh.position.x)*.12;
    var dx=playerMesh.position.x-sh.position.x, dz=playerMesh.position.z-sh.position.z, d=Math.hypot(dx,dz);
    var shSpd=2.2*(sh.userData.speedMul||1), shRange=sh.userData.aggro||14;
    if(d<shRange && d>1.7*(sh.userData.scaleMul||1)){ sh.position.x+=dx/d*dt*shSpd; sh.position.z+=dz/d*dt*shSpd; }
    else if(d>=14){ sh.position.x+=Math.sin(t*.6+sh.position.z)*dt*.5; sh.position.z+=Math.cos(t*.5+sh.position.x)*dt*.5; }
    if(isWet(sh.position.x, sh.position.z, .5)){ // shades never drift into water
      var anchorW=sh.userData.anchor || (sh.userData.home ? {x:sh.userData.home.x, z:sh.userData.home.z} : {x:-450, z:30});
      sh.position.x+=(anchorW.x-sh.position.x)*.25; sh.position.z+=(anchorW.z-sh.position.z)*.25;
    }
    sh.userData.atkT-=dt;
    if(d<=1.9*(sh.userData.scaleMul||1)+.4 && sh.userData.atkT<=0 && player){
      sh.userData.atkT=1.4;
      var dmg=Math.max(1, Math.round((9 - Math.floor(player.def*.6)) * (sh.userData.dmgMul||1) * ((player.settings&&player.settings.difficulty==='easy')?.6:(player.settings&&player.settings.difficulty==='hard')?1.5:1)));
      player.hp-=dmg; tone(140,.15);
      if(typeof showDamageNumber==='function') showDamageNumber(dmg, true);
      if(player.settings && player.settings.vibration!==false && navigator.vibrate) navigator.vibrate(40);
      // Your active companion takes knocks alongside you — its health
      // lives in the collection, and healing there restores it.
      var actC=getActiveInstance();
      if(actC && actC.hp>0){
        actC.hp=Math.max(0, actC.hp-4);
        if(actC.hp<=0) toast(getCompanionDef().name+' is exhausted! Heal it from the Kinari Collection in the Unity Band menu.', 4200);
      }
      updateHUD();
      toast('The shade strikes you for '+dmg+'!', 1300);
      if(player.hp<=0){
        player.hp=player.maxHp; player.unity=player.maxUnity;
        if(typeof arenaDefeat==='function' && arenaDefeat()){
          /* taken out of the arena to its gate, healed, no reward */
        } else {
          playerMesh.position.set(0,0,30); moveTarget=null;
          toast('The Hollow overwhelms you… Crosshaven\u2019s ward pulls you back to the Great Sanctuary. Health restored.', 4600);
        }
        updateHUD();
      }
    }
  });

  // Unity regen
  if(player && player.unity<player.maxUnity){ player.unity=Math.min(player.maxUnity, player.unity+dt*1.6); if(Math.floor(t*2)!==Math.floor((t-dt)*2)) updateHUD(); }

  // Position autosave — silent and infrequent. Position is only persisted
  // so Continue resumes roughly where you stopped; it is never announced.
  // Progress changes save (and may show the pill, throttled) via updateHUD.
  posSaveT-=dt;
  if(posSaveT<=0){
    posSaveT=10;
    if(player && playerMesh && lastSavedPos && Math.hypot(playerMesh.position.x-lastSavedPos.x, playerMesh.position.z-lastSavedPos.z)>6){ saveGame(false); }
    else if(player && playerMesh && !lastSavedPos){ saveGame(false); }
  }

  // Interaction prompt + single Interact button face (contextual)
  var promptEl=byId('prompt');
  var ctxNow=contextAction();
  var ibEl=byId('interactBtn'), icEl=byId('interactIcon'), ilEl=byId('interactLabel'), isEl=byId('interactSub');
  if(ibEl && icEl && ilEl){
    // ctxNow.icon is a plain glyph for most actions, but the talent branch
    // supplies affinity SVG markup (affIcon) — markup must be set as HTML,
    // not textContent, or it spills across the screen as raw text. Only
    // touch the icon node when the icon actually changes (per-frame block).
    if(icEl._eouIcon!==ctxNow.icon){ icEl._eouIcon=ctxNow.icon; if(ctxNow.icon && ctxNow.icon.charAt(0)==='<') icEl.innerHTML=ctxNow.icon; else icEl.textContent=ctxNow.icon; }
    ilEl.textContent=ctxNow.label;
    if(isEl) isEl.textContent=ctxNow.sub||'';
    ibEl.classList.toggle('ready', ctxNow.kind!=='none');
  }
  if(ctxNow.kind==='talk'){ promptEl.textContent='Interact — Talk to '+ctxNow.target.name; promptEl.classList.add('show'); }
  else if(ctxNow.kind==='attune'){ promptEl.textContent='Interact — Attune the '+ctxNow.target.name+' Sanctuary'; promptEl.classList.add('show'); }
  else if(ctxNow.kind==='resident'){ promptEl.textContent='Interact — Greet '+KINARI[ctxNow.target.species].name+' at your sanctuary'; promptEl.classList.add('show'); }
  else if(ctxNow.kind==='wild'){ promptEl.textContent='Interact — '+ctxNow.label+' '+KINARI[ctxNow.target.species].name; promptEl.classList.add('show'); }
  else if(ctxNow.kind==='shard'){ promptEl.textContent='Interact — Ember Shard'; promptEl.classList.add('show'); }
  else if(ctxNow.kind==='b4'){ promptEl.textContent='Interact — '+ctxNow.label+' '+(ctxNow.sub||''); promptEl.classList.add('show'); }
  else if(ctxNow.kind==='gather'||ctxNow.kind==='talent'||ctxNow.kind==='veil'||ctxNow.kind==='mount'){ promptEl.textContent='Interact — '+ctxNow.label+' '+(ctxNow.sub||''); promptEl.classList.add('show'); }
  else if(ctxNow.kind==='strike'||ctxNow.kind==='skill'||ctxNow.kind==='surge'){ promptEl.textContent='Interact — '+ctxNow.label+' the shade'; promptEl.classList.add('show'); }
  else promptEl.classList.remove('show');
  if(player && player.settings && player.settings.hints===false) promptEl.classList.remove('show');

  // Camera auto-follow — ease behind the direction of travel when the
  // player is moving steadily and hasn't dragged the camera recently
  updateCamFollow(dt, moving, playerMesh.rotation.y);

  // Camera follow — rides the terrain with the player and never dips
  // under a hillside behind them
  var cx=playerMesh.position.x + Math.sin(camYaw)*Math.cos(camPitch)*camDist;
  var cz=playerMesh.position.z + Math.cos(camYaw)*Math.cos(camPitch)*camDist;
  var cy=playerMesh.position.y + 1.8 + Math.sin(camPitch)*camDist;
  cy=Math.max(cy, groundY(cx, cz)+1.4);
  /* V2.5.5: inside an arena, keep the camera inside the walls so
     the portcullis never fills the view during a battle */
  if(typeof b5Runtime!=='undefined'&&b5Runtime.arenaInside&&typeof arenaSpot==='function'){
    var aSpot=arenaSpot(b5Runtime.arenaInside);
    if(aSpot&&Math.hypot(cx-aSpot.x,cz-aSpot.z)>11.2) cy=Math.max(cy,groundY(aSpot.x,aSpot.z)+11);
  }
  camera.position.set(cx,cy,cz);
  camera.lookAt(playerMesh.position.x, playerMesh.position.y+1.6, playerMesh.position.z);
  updateLabels();

  miniT-=dt;
  if(miniT<=0){ miniT=.1; drawMinimap(); }
  try{ updateWaypoint(dt, t); }catch(e){}
  try{ checkSanctJobs(dt); }catch(e){}
  try{ updateProgressTick(dtRaw); }catch(e){}
  try{ updateBatch2HUD(dt); }catch(e){}
  try{ updateBatch3(dt,t); }catch(e){}
  try{ updateBatch4(dt,t); }catch(e){}
  try{ updateBatch5(dt,t); }catch(e){}
  if(window.__v1Tick) __v1Tick(dt,t); // V1 foundations: GLB mixers
  renderer.render(scene,camera);
}
// Organic biome layer for the maps, rendered once to an offscreen
// canvas and cached. Every PIXEL of the continent disc is painted by
// the same warped nearest-region rule (regionAt — warpX/warpZ) the 3D
// terrain uses, so both maps show the new blended continent exactly
// as the world is built: organic interlocking region shapes with
// shared wavy borders and no gaps — never the old per-region circles.
// A second pass darkens the pixels where two regions meet, so the
// shared borders read as borders on both the minimap and the
// full-screen map. Crosshaven is painted as it is in the world: the
// island hub at the centre, ringed by its lake moat (the bridges and
// roads are drawn over the moat by the map renderers themselves).
var biomeCache={};
function biomeLayer(size, cell, alpha, pad){
  var key=size+'_'+pad;
  if(biomeCache[key]) return biomeCache[key];
  var oc=document.createElement('canvas'); oc.width=size; oc.height=size;
  var og=oc.getContext('2d'), C=size/2, sc=size/(2*(WORLD_R+pad));
  var img=og.createImageData(size, size), data=img.data;
  var ids=new Int16Array(size*size);
  var regionRGB=REGIONS.map(function(rg){ return [(rg.ground>>16)&255, (rg.ground>>8)&255, rg.ground&255]; });
  var HUB=[111,127,76], MOAT=[63,143,196]; // Crosshaven hub green / moat water — same colours as the terrain & full map
  for(var py=0; py<size; py++){
    for(var px=0; px<size; px++){
      var wx2=(px+.5-C)/sc, wz2=(py+.5-C)/sc, rr=Math.hypot(wx2, wz2);
      var idx=py*size+px, o=idx*4;
      if(rr>WORLD_R){ ids[idx]=-1; data[o+3]=0; continue; }
      var rgb;
      if(rr>147 && rr<211){ ids[idx]=-2; rgb=MOAT; }        // Crosshaven's moat — the true water band, hugging the castle walls (the wall ring itself is drawn over this by both map renderers)
      else if(rr<=147){ ids[idx]=-3; rgb=HUB; }             // the island city and its banks
      else { var ri=REGIONS.indexOf(regionAt(wx2, wz2)); ids[idx]=ri; rgb=regionRGB[ri]; }
      data[o]=rgb[0]; data[o+1]=rgb[1]; data[o+2]=rgb[2]; data[o+3]=255;
    }
  }
  // Shared-border pass: a land pixel touching a different region is
  // darkened, tracing the wavy border both regions share.
  for(var by=0; by<size; by++){
    for(var bx=0; bx<size; bx++){
      var bi=by*size+bx, id=ids[bi];
      if(id<0) continue;
      var touches=(bx+1<size && ids[bi+1]>=0 && ids[bi+1]!==id) || (by+1<size && ids[bi+size]>=0 && ids[bi+size]!==id);
      if(touches){ var bo=bi*4; data[bo]=data[bo]*.62; data[bo+1]=data[bo+1]*.62; data[bo+2]=data[bo+2]*.62; }
    }
  }
  og.putImageData(img, 0, 0);
  biomeCache[key]=oc;
  return oc;
}
// Map colour for each of the world's water bodies (WATER_SPOTS is the
// same list isWet() uses in the world): open water blue, Frostmere's
// frozen lake pale ice, Duskmire's bog pools swamp-dark, and
// Embercrag's crater lava orange — so both maps' water matches the
// world's water, spot for spot.
function mapWaterRadius(wp){
  // WATER_SPOTS radii are placement-exclusion radii, wider than the
  // visible water (pond disc r39 vs spot r45, bog pools ~r24 vs
  // r30, frozen lake r78 vs r84, lava r66 vs r76) — except Azure,
  // whose bay discs (r84) are wider than their spots (r76). Draw
  // the water that is actually there (V2.4.0 map audit).
  var reg=regionAt(wp.x,wp.z);
  return wp.r*(reg.id==='azure'?1.08:0.88);
}
function mapWaterColor(x, z, r){
  if(x>600 && z>600) return '#d96a2c';  // Embercrag lava
  if(x>600 && z<-600) return '#d8ecf5'; // Frostmere's frozen Aurora Lake
  if(x<-300 && z>300 && r<=45) return '#51628c'; // Duskmire bog pools
  return '#3f8fc4';
}
// ---------- WAYPOINT ----------
// One gold waypoint, set by tapping the full-screen map. It lives on
// player.waypoint ({x,z} or null), so it is written by saveGame(),
// restored by Continue, and survives opening/closing either map. It
// renders three ways, all from that one value: a diamond on the full
// map, a diamond (or a rim marker, when off the close view) on the
// heading-up minimap, and a beacon in the 3D world — a gold diamond
// over a ring with a soft light shaft, built ONCE and only moved /
// shown / hidden afterwards. It deliberately uses NO PointLight:
// adding or removing a light mid-game recompiles every material in
// the scene (that was the sanctuary-teleport freeze), and a beacon
// reads perfectly well with bright emissive-style basic materials.
var wpBeacon=null; // {group, diamond, inner, ring, beam, baseY}
var wpHintT=0;
function getWaypoint(){ return (player && player.waypoint) ? player.waypoint : null; }
function waypointDist(){ var wp=getWaypoint(); if(!wp || !playerMesh) return null; return Math.hypot(wp.x-playerMesh.position.x, wp.z-playerMesh.position.z); }
function waypointBearingDeg(){ // compass bearing, clockwise from north (-Z is north on both maps)
  var wp=getWaypoint(); if(!wp || !playerMesh) return 0;
  return Math.atan2(wp.x-playerMesh.position.x, -(wp.z-playerMesh.position.z))*180/Math.PI;
}
function waypointCardinal(deg){
  var dirs=['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(((deg%360)+360)%360/45)%8];
}
function buildWaypointBeacon(){
  if(wpBeacon || typeof THREE==='undefined' || !scene) return wpBeacon;
  var grp=new THREE.Group(); grp.name='waypointBeacon'; grp.visible=false;
  var gold=new THREE.MeshBasicMaterial({color:0xf2c96b});
  var ring=new THREE.Mesh(new THREE.RingGeometry(2.3, 3.1, 40), new THREE.MeshBasicMaterial({color:0xf2c96b, transparent:true, opacity:.9, side:THREE.DoubleSide, depthWrite:false}));
  ring.rotation.x=-Math.PI/2; ring.position.y=.14; grp.add(ring);
  var disc=new THREE.Mesh(new THREE.CircleGeometry(2.3, 32), new THREE.MeshBasicMaterial({color:0xf2c96b, transparent:true, opacity:.16, depthWrite:false}));
  disc.rotation.x=-Math.PI/2; disc.position.y=.12; grp.add(disc);
  var beam=new THREE.Mesh(new THREE.CylinderGeometry(.34, .6, 30, 12, 1, true), new THREE.MeshBasicMaterial({color:0xf2c96b, transparent:true, opacity:.3, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide}));
  beam.position.y=15; grp.add(beam);
  var diamond=new THREE.Mesh(new THREE.OctahedronGeometry(1.2), gold);
  diamond.scale.set(1, 1.55, 1); diamond.position.y=5.4; grp.add(diamond);
  var inner=new THREE.Mesh(new THREE.OctahedronGeometry(.55), new THREE.MeshBasicMaterial({color:0xfff3cf}));
  inner.scale.set(1, 1.55, 1); inner.position.y=5.4; grp.add(inner);
  var lab=labelSprite('◆ Waypoint', '#f2c96b', 8); lab.position.y=8.6; grp.add(lab);
  scene.add(grp);
  wpBeacon={group:grp, diamond:diamond, inner:inner, ring:ring, beam:beam, baseY:0};
  return wpBeacon;
}
function syncWaypointBeacon(){
  var wp=getWaypoint();
  if(!wp){ if(wpBeacon) wpBeacon.group.visible=false; return; }
  var b=buildWaypointBeacon(); if(!b) return;
  var y=(typeof standY==='function') ? standY(wp.x, wp.z) : 0;
  if(typeof isWet==='function' && isWet(wp.x, wp.z, 0)) y=Math.max(y, .8); // float over water/lava, never sunk in it
  b.baseY=y;
  b.group.position.set(wp.x, y, wp.z);
  b.group.visible=true;
}
function refreshWaypointUI(){
  var wp=getWaypoint();
  var st=byId('fmWpStatus'), cb=byId('fmClearWaypoint');
  if(st){
    if(wp){ var d=waypointDist(); st.innerHTML='Waypoint set — <b>'+(d!==null ? Math.round(d)+'m · '+waypointCardinal(waypointBearingDeg()) : 'on the continent')+'</b>. Tap the map to move it, tap it to clear.'; }
    else st.textContent='No waypoint set — tap the map to place one.';
  }
  if(cb) cb.disabled=!wp;
  updateWaypointHint(true);
  if(typeof drawMinimap==='function'){ try{ drawMinimap(); }catch(e){} }
  if(typeof isFullMapOpen==='function' && isFullMapOpen() && typeof drawFullMap==='function'){ try{ drawFullMap(); }catch(e){} }
}
function setWaypoint(x, z, silent){
  if(!player) return;
  var r=Math.hypot(x, z), maxR=WORLD_R-8;
  if(r>maxR){ x*=maxR/r; z*=maxR/r; }
  player.waypoint={x:+x.toFixed(1), z:+z.toFixed(1)};
  if(!silent){ bumpStat('waypoints',1); checkAchievements(); }
  syncWaypointBeacon();
  refreshWaypointUI();
  if(typeof saveGame==='function') saveGame(false);
  if(!silent && typeof toast==='function') toast('◆ Waypoint set — '+(waypointDist()!==null ? Math.round(waypointDist())+'m '+waypointCardinal(waypointBearingDeg()) : '')+'. Follow the gold beacon, or the ◆ on your minimap.', 2600);
}
function clearWaypoint(silent){
  if(!player || !player.waypoint) return;
  player.waypoint=null;
  syncWaypointBeacon();
  refreshWaypointUI();
  if(typeof saveGame==='function') saveGame(false);
  if(!silent && typeof toast==='function') toast('Waypoint cleared.', 1500);
}
function updateWaypointHint(force){
  var hint=byId('waypointHint'); if(!hint) return;
  var wp=getWaypoint();
  if(!wp || !playerMesh){ hint.classList.remove('show'); return; }
  hint.classList.add('show');
  var d=waypointDist(), deg=waypointBearingDeg();
  var txt=byId('wpText'); if(txt) txt.textContent='Waypoint · '+Math.round(d)+'m · '+waypointCardinal(deg);
  var ar=byId('wpArrow');
  if(ar && playerMesh){
    // Arrow is relative to the way the explorer faces, so "up" always
    // means "straight ahead" — turn until the arrow points up.
    var facing=Math.atan2(Math.sin(playerMesh.rotation.y), -Math.cos(playerMesh.rotation.y))*180/Math.PI;
    var rel=deg-facing;
    ar.style.transform='rotate('+rel.toFixed(0)+'deg)';
  }
}
// Per-frame (throttled where it touches the DOM): keep the beacon
// bobbing and turning, keep the hint fresh, and arrive-clear when the
// explorer walks right up to the marker.
function updateWaypoint(dt, t){
  var wp=getWaypoint();
  if(!wp){ if(wpBeacon && wpBeacon.group.visible) wpBeacon.group.visible=false; var h0=byId('waypointHint'); if(h0) h0.classList.remove('show'); return; }
  if(!wpBeacon || !wpBeacon.group.visible) syncWaypointBeacon();
  if(wpBeacon){
    wpBeacon.diamond.rotation.y+=dt*1.8; wpBeacon.inner.rotation.y-=dt*2.6;
    var bobY=wpBeacon.baseY+5.4+Math.sin(t*2.1)*.38;
    wpBeacon.diamond.position.y=bobY; wpBeacon.inner.position.y=bobY;
    wpBeacon.beam.material.opacity=.26+.1*Math.sin(t*2.1);
    var rs=1+.07*Math.sin(t*2.6); wpBeacon.ring.scale.set(rs, rs, 1);
  }
  wpHintT-=dt;
  if(wpHintT<=0){
    wpHintT=.15;
    updateWaypointHint(false);
    var st=byId('fmWpStatus');
    if(st && typeof isFullMapOpen==='function' && isFullMapOpen()){
      var d2=waypointDist();
      if(d2!==null) st.innerHTML='Waypoint set — <b>'+Math.round(d2)+'m · '+waypointCardinal(waypointBearingDeg())+'</b>. Tap the map to move it, tap it to clear.';
    }
    var dd=waypointDist();
    if(dd!==null && dd<6){ clearWaypoint(true); if(typeof toast==='function') toast('◆ Waypoint reached — nice exploring!', 2400); }
  }
}
(function initWaypointUI(){
  var cb=byId('wpClearBtn'); if(cb) cb.addEventListener('click', function(e){ e.stopPropagation(); clearWaypoint(false); });
  var fm=byId('fmClearWaypoint'); if(fm) fm.addEventListener('click', function(e){ e.stopPropagation(); clearWaypoint(false); });
})();
// Test hook: set a waypoint, verify the beacon + save round-trip, restore.
window.__testWaypoint=function(){
  if(!player) return {ok:false, reason:'no player'};
  var prev=player.waypoint ? {x:player.waypoint.x, z:player.waypoint.z} : null;
  setWaypoint(-300, -120, true);
  var wp=getWaypoint(), d=waypointDist();
  var beaconOk=!!(wpBeacon && wpBeacon.group.visible && Math.abs(wpBeacon.group.position.x-(-300))<.2 && Math.abs(wpBeacon.group.position.z-(-120))<.2);
  var saved=null; try{ saved=readSave(); }catch(e){}
  var saveOk=!!(saved && saved.player && saved.player.waypoint && Math.abs(saved.player.waypoint.x-(-300))<.2);
  var hintShown=!!(byId('waypointHint') && byId('waypointHint').classList.contains('show'));
  clearWaypoint(true);
  var cleared=!getWaypoint() && !(wpBeacon && wpBeacon.group.visible);
  if(prev) setWaypoint(prev.x, prev.z, true);
  return {ok:!!(wp && beaconOk && saveOk && hintShown && cleared), beaconOk:beaconOk, saveOk:saveOk, hintShown:hintShown, cleared:cleared, dist:(d===null?null:Math.round(d))};
};
window.__waypoint=function(){ var wp=getWaypoint(); return wp ? {x:wp.x, z:wp.z, dist:(waypointDist()===null?null:Math.round(waypointDist())), cardinal:waypointCardinal(waypointBearingDeg())} : null; };

// ---------- MINIMAP — close-up, heading-up ----------
// The corner minimap is a CLOSE view: MINI_VIEW_R world units from
// the explorer to the rim, so nearby roads, water, trees, rocks and
// places read in real detail. It is also HEADING-UP: the world is
// drawn through a transform rotated by the character's facing, so
// the map turns as the character turns, up on the map is always the
// way the explorer faces, and the player marker sits fixed at the
// centre pointing up. Place labels are drawn afterwards in screen
// space, so they stay upright and readable at any heading, and a
// small N needle on the rim keeps north findable. The full-screen
// map stays north-up over the whole continent, as before.
var MINI_VIEW_R = 120;
function drawMinimap(){
  var cv=byId('minimap'); if(!cv||!playerMesh) return;
  var g=cv.getContext('2d'), W=cv.width, C=W/2, scale=C/MINI_VIEW_R;
  var px=playerMesh.position.x, pz=playerMesh.position.z, realYaw=playerMesh.rotation.y, yaw=(player&&player.settings&&player.settings.minimapRotation===false)?Math.PI:realYaw;
  if(typeof b6Inside!=='undefined'&&b6Inside){
    g.clearRect(0,0,W,W); g.fillStyle='#2a2118'; g.fillRect(0,0,W,W);
    g.save(); g.beginPath(); g.arc(C,C,C-2,0,7); g.clip();
    g.fillStyle='#e8dcc2'; g.fillRect(C-52,C-40,104,80);
    g.strokeStyle='#6b4a2a'; g.lineWidth=5; g.strokeRect(C-52,C-40,104,80);
    g.fillStyle='#8a6a45'; g.fillRect(C-8,C+36,16,8);
    var rx=C+(px-b6Inside.ox)/B6_ROOM_W*104, rz=C+(pz-b6Inside.oz)/B6_ROOM_D*80;
    g.fillStyle='#d9a441'; g.beginPath(); g.arc(rx,rz,6,0,7); g.fill();
    g.strokeStyle='#fff'; g.lineWidth=2; g.stroke();
    g.fillStyle='#ffe9a3'; g.font='bold 13px sans-serif'; g.textAlign='center';
    g.fillText('🏠 Indoors',C,C-52);
    g.restore(); return;
  }
  g.clearRect(0,0,W,W);
  g.fillStyle='#17384a'; g.fillRect(0,0,W,W); // the sea, same as the full map
  g.save();
  g.beginPath(); g.arc(C,C,C-2,0,7); g.clip();
  g.translate(C,C); g.rotate(yaw+Math.PI); g.scale(scale,scale); g.translate(-px,-pz);
  function dot(x,z,color,r){ g.fillStyle=color; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); }
  function near(x, z, m){ var dx=x-px, dz=z-pz; return dx*dx+dz*dz < (MINI_VIEW_R+(m||0))*(MINI_VIEW_R+(m||0)); }
  // The blended continent — a higher-resolution pass of the shared
  // biome layer (cached under its own key), drawn in world space so
  // the rotation carries the ground itself.
  var pad=24, ext=WORLD_R+pad;
  g.drawImage(biomeLayer(512, 1, 1, pad), -ext, -ext, ext*2, ext*2);
  // All the world's water near the player, spot for spot, plus the river
  WATER_SPOTS.forEach(function(wp){ if(near(wp.x, wp.z, wp.r)) dot(wp.x, wp.z, mapWaterColor(wp.x, wp.z, wp.r), mapWaterRadius(wp)); });
  g.strokeStyle='#3f8fc4'; g.globalAlpha=.85; g.lineWidth=9.6; g.lineCap='round';
  g.beginPath();
  STREAM_PTS.forEach(function(p, i){ if(i===0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); });
  g.stroke(); g.globalAlpha=1;
  // Skyridge floats: a pale halo of isles around its heart
  var skr=regionById('skyridge');
  if(near(skr.x, skr.z, 90)){
    g.fillStyle='rgba(234,246,255,.5)';
    [[0,0],[46,-20],[-42,-30],[24,34],[-30,26]].forEach(function(o){ g.beginPath(); g.arc(skr.x+o[0], skr.z+o[1], 26, 0, 7); g.fill(); });
  }
  // Bridges across the moat at their true deck width, then the roads
  // at their true 7-unit width — at this zoom they read as roads,
  // not hairlines. Both start at Crosshaven's edge, never the centre.
  g.strokeStyle='#7a5c38'; g.lineWidth=8.6; g.lineCap='round';
  REGIONS.forEach(function(r){ var rl=Math.hypot(r.x, r.z); g.beginPath(); g.moveTo(r.x/rl*118, r.z/rl*118); g.lineTo(r.x/rl*238, r.z/rl*238); g.stroke(); });
  g.strokeStyle='#b39b6d'; g.lineWidth=7;
  REGIONS.forEach(function(r){ g.beginPath(); g.moveTo(r.x/Math.hypot(r.x, r.z)*120, r.z/Math.hypot(r.x, r.z)*120); g.lineTo(r.x, r.z); g.stroke(); });
  // Crosshaven's castle — the wall ring with a gap at every gate,
  // gold gate markers, and the keep, drawn as they stand in the world.
  g.strokeStyle='#d8d2c6'; g.lineWidth=3.4; g.lineCap='butt';
  var mgAngs=REGIONS.map(function(r){ return Math.atan2(r.z, r.x); }).sort(function(a,b){ return a-b; });
  for(var mgi=0; mgi<mgAngs.length; mgi++){
    var ma1=mgAngs[mgi]+0.075, ma2=(mgi===mgAngs.length-1 ? mgAngs[0]+Math.PI*2 : mgAngs[mgi+1])-0.075;
    g.beginPath(); g.arc(0, 0, 121, ma1, ma2); g.stroke();
  }
  g.fillStyle='#f2c96b';
  REGIONS.forEach(function(r){ var mrl=Math.hypot(r.x, r.z); g.fillRect(r.x/mrl*121-2.6, r.z/mrl*121-2.6, 5.2, 5.2); });
  g.fillStyle='#e6dfd2'; g.fillRect(27-4, -27-4, 8, 8);
  // Trees and rocks around the player — the scatter the world itself
  // planted, so the close view shows the actual woodland and stone.
  var tp=window.__treePts||[];
  g.fillStyle='rgba(34,78,36,.6)'; g.beginPath();
  for(var ti=0; ti<tp.length; ti++){ var tdx=tp[ti][0]-px, tdz=tp[ti][1]-pz; if(tdx*tdx+tdz*tdz < (MINI_VIEW_R+4)*(MINI_VIEW_R+4)){ g.moveTo(tp[ti][0]+2.3, tp[ti][1]); g.arc(tp[ti][0], tp[ti][1], 2.3, 0, 7); } }
  g.fill();
  var rp=window.__rockPts||[];
  g.fillStyle='rgba(122,116,102,.65)'; g.beginPath();
  for(var ri2=0; ri2<rp.length; ri2++){ var rdx=rp[ri2][0]-px, rdz=rp[ri2][1]-pz; if(rdx*rdx+rdz*rdz < (MINI_VIEW_R+4)*(MINI_VIEW_R+4)){ g.moveTo(rp[ri2][0]+1.6, rp[ri2][1]); g.arc(rp[ri2][0], rp[ri2][1], 1.6, 0, 7); } }
  g.fill();
  // Towns & notable places, sanctuaries, quest markers, landmarks,
  // Kinari, gather nodes, people and shades — world-sized dots
  REGIONS.forEach(function(r){
    r.subs.forEach(function(sb, si){
      var isTown=(si===r.townSub), sx2=r.x+sb[1], sz2=r.z+sb[2];
      if(near(sx2, sz2, 0)) dot(sx2, sz2, isTown ? '#ffe9a3' : '#ffffff', isTown ? 3.4 : 2.4);
    });
  });
  REGIONS.forEach(function(r){ if(near(r.x, r.z, 0)) dot(r.x, r.z, player && player.band[r.id] ? '#f2c96b' : '#8a8f8c', 4.4); });
  if(near(0, 0, 0)) dot(0,0,'#8ad9c2',5.5);
  if(player && player.quest>=3 && player.quest<=5){
    var ec=regionById('embercrag'); if(near(ec.x+9, ec.z+30, 0)) dot(ec.x+9, ec.z+30, '#ff8a3c', 5);
    if(player.quest===4) shardMeshes.forEach(function(s){ if(s.mesh.visible && near(s.x, s.z, 0)) dot(s.x, s.z, '#ffb27a', 3.6); });
  }
  landmarks.forEach(function(l){ if(near(l.x, l.z, 0)) dot(l.x,l.z,'#f2c96b',4.2); });
  wildKinari.forEach(function(w){ if(near(w.mesh.position.x, w.mesh.position.z, 0)) dot(w.mesh.position.x, w.mesh.position.z, KINARI[w.species].css, 3.4); });
  gatherNodes.forEach(function(n2){ if(n2.road && n2.mesh.visible && near(n2.x, n2.z, 0)) dot(n2.x,n2.z,'#aebfae',2.2); });
  npcs.forEach(function(n){ if(near(n.x, n.z, 0)) dot(n.x,n.z,'#ffe9a3',2.8); });
  shades.forEach(function(s){ if(!s.userData.dead && near(s.position.x, s.position.z, 0)) dot(s.position.x,s.position.z,'#ff5544',2.8); });
  if(typeof drawBatch4Minimap==='function'){ try{ drawBatch4Minimap(g, near, dot); }catch(e){} }
  // Waypoint — a gold diamond in world space, so the heading-up
  // rotation carries it exactly like every other marker. It pulses
  // (Date.now, since this renderer has no clock of its own) and wears
  // a pale ring so it never blends into a sanctuary diamond.
  var wpM=getWaypoint();
  if(wpM && near(wpM.x, wpM.z, 10)){
    var pulse=.5+.5*Math.sin(Date.now()/280), wr=6.4+pulse*1.6;
    g.fillStyle='#f2c96b'; g.strokeStyle='rgba(20,14,2,.85)'; g.lineWidth=1.1;
    g.beginPath(); g.moveTo(wpM.x, wpM.z-wr); g.lineTo(wpM.x+wr*.72, wpM.z); g.lineTo(wpM.x, wpM.z+wr); g.lineTo(wpM.x-wr*.72, wpM.z); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle='rgba(255,243,207,'+(.55+.35*pulse)+')'; g.lineWidth=1.4;
    g.beginPath(); g.arc(wpM.x, wpM.z, wr+3.4, 0, 7); g.stroke();
  }
  g.restore();
  // ---- Screen-space overlays (never rotate) ----
  // Nearby place labels, upright on dark pills. Screen position comes
  // from the same heading-up transform, worked by hand.
  var cy=Math.cos(yaw), sy=Math.sin(yaw);
  function toScreen(x, z){ var dx=x-px, dz=z-pz; return [C + scale*(-cy*dx + sy*dz), C + scale*(-(sy*dx + cy*dz))]; }
  g.font='700 9px "Source Sans 3", sans-serif'; g.textAlign='center';
  function mapLabel(text, x, z){
    if(!near(x, z, -14)) return;
    var s=toScreen(x, z); if(s[0]<16 || s[0]>W-16 || s[1]<12 || s[1]>W-6) return;
    var w=g.measureText(text).width;
    g.fillStyle='rgba(6,16,12,.55)'; g.fillRect(s[0]-w/2-3.5, s[1]-13.5, w+7, 11);
    g.fillStyle='#ffe9a3'; g.fillText(text, s[0], s[1]-5);
  }
  REGIONS.forEach(function(r){
    r.subs.forEach(function(sb){ mapLabel(sb[0], r.x+sb[1], r.z+sb[2]); });
    mapLabel(r.name, r.x, r.z);
  });
  if(near(0, 0, -14)) mapLabel('Crosshaven', 0, 0);
  // North needle on the rim — north swings around the edge as you turn
  var nx=-sy, ny=cy, nr2=C-11;
  g.fillStyle='#d9a441';
  g.beginPath(); g.arc(C+nx*nr2, C+ny*nr2, 7.5, 0, 7); g.fill();
  g.fillStyle='#12241c'; g.font='800 9px "Source Sans 3", sans-serif';
  g.fillText('N', C+nx*nr2, C+ny*nr2+3.2);
  // Waypoint screen-space extras: an upright "Waypoint" label when it
  // is in view, and a gold diamond pinned to the rim pointing toward
  // it when it lies beyond the close view — so the player can always
  // steer by the minimap alone.
  if(wpM){
    var ws=toScreen(wpM.x, wpM.z), wdx=ws[0]-C, wdy=ws[1]-C, wlen=Math.hypot(wdx, wdy);
    if(wlen < C-16){
      g.font='700 9px "Source Sans 3", sans-serif'; g.textAlign='center';
      var wl2=g.measureText('Waypoint').width;
      g.fillStyle='rgba(6,16,12,.6)'; g.fillRect(ws[0]-wl2/2-3.5, ws[1]+6, wl2+7, 11);
      g.fillStyle='#f2c96b'; g.fillText('Waypoint', ws[0], ws[1]+14.5);
    } else if(wlen>0.01){
      var ex=C+wdx/wlen*(C-13), ey=C+wdy/wlen*(C-13), er=6;
      g.fillStyle='#f2c96b'; g.strokeStyle='rgba(20,14,2,.85)'; g.lineWidth=1.2;
      g.beginPath(); g.moveTo(ex, ey-er); g.lineTo(ex+er*.72, ey); g.lineTo(ex, ey+er); g.lineTo(ex-er*.72, ey); g.closePath(); g.fill(); g.stroke();
    }
  }
  // Player marker — fixed at the centre, pointing up (the facing way)
  g.save(); g.translate(C,C); g.rotate(realYaw-yaw);
  g.fillStyle='#ffffff'; g.strokeStyle='#d9a441'; g.lineWidth=1.6;
  g.beginPath(); g.moveTo(0,-7); g.lineTo(-5,5); g.lineTo(0,2.2); g.lineTo(5,5); g.closePath(); g.fill(); g.stroke(); g.restore();
  g.strokeStyle='#d9a441'; g.lineWidth=1; g.beginPath(); g.arc(C,C,C-2,0,7); g.stroke();
}


// ---------- FULL-SCREEN MAP (tap the minimap) ----------
var fullMapTimer=null;
var fmZoom=1, fmPanX=0, fmPanY=0; // full-map zoom (buttons, wheel, pinch) + drag pan
var fmSanctSel=null; // sanctuary id selected on the full map (teleport popup), or null
function isFullMapOpen(){ var m=byId('fullMap'); return !!(m && m.classList.contains('open')); }
function drawFullMap(){
  var cv=byId('fullMapCanvas'); if(!cv) return;
  var g=cv.getContext('2d'), W=cv.width, C=W/2, scale=W/(2*(WORLD_R+30));
  function X(x){ return C + x*scale; } function Y(z){ return C + z*scale; }
  function css(hex){ return '#'+('000000'+hex.toString(16)).slice(-6); }
  g.clearRect(0,0,W,W);
  g.fillStyle='#17384a'; g.fillRect(0,0,W,W);
  g.save();
  g.translate(fmPanX, fmPanY); g.translate(C, C); g.scale(fmZoom, fmZoom); g.translate(-C, -C);
  // Continent disc + organic region biomes — interlocking shapes
  // that bend into each other, painted by the shared biome layer
  g.fillStyle='#223d2a'; g.beginPath(); g.arc(C,C,WORLD_R*scale,0,7); g.fill();
  g.save();
  g.beginPath(); g.arc(C,C,WORLD_R*scale,0,7); g.clip();
  g.drawImage(biomeLayer(W, 1, 1, 30), 0, 0);
  g.restore();
  // Roads — from Crosshaven's edge (the Grand Gate shore) to every region
  g.strokeStyle='#6e5c3e'; g.lineWidth=13; g.lineCap='round';
  REGIONS.forEach(function(r){ var rl=Math.hypot(r.x, r.z); g.beginPath(); g.moveTo(X(r.x/rl*120), Y(r.z/rl*120)); g.lineTo(X(r.x), Y(r.z)); g.stroke(); });
  g.strokeStyle='#b39b6d'; g.lineWidth=8;
  REGIONS.forEach(function(r){ var rl=Math.hypot(r.x, r.z); g.beginPath(); g.moveTo(X(r.x/rl*120), Y(r.z/rl*120)); g.lineTo(X(r.x), Y(r.z)); g.stroke(); });
  // Collision-aware labels: each label claims a rect (drawn on a soft
  // dark pill so text stays readable over biome colours), and a label
  // whose preferred spot is taken steps up/down until it finds clear
  // space. Region names are drawn first, so in the dense corners —
  // Embercrag, Frostmere, Skyridge — the small labels move, not them.
  var placedRects=[];
  /* Zoom tiers (Phil playtest): far = regions/towns/Crosshaven only;
     mid adds sanctuary names, landmarks and named places; close
     adds city sub-places, transition zones and minor POIs.
     Player, waypoint and quest markers always draw. */
  var fmTier=fmZoom<1.35?0:(fmZoom<2.2?1:2);
  /* Labels/markers are authored for a ~900px canvas; on a phone the
     canvas displays at ~330px, which shrank region names to ~11px and
     town names to ~7px. Scale text and markers up as the displayed
     canvas shrinks so they stay readable (desktop unchanged). */
  var fmLabelScale=Math.max(1, Math.min(1.45, 520/Math.max(200, cv.clientWidth||900)));
  function label(text, x, z, size, color, dy, align, hideCrowded){
    label.hideCrowded=!!hideCrowded;
    size=Math.round(size*fmLabelScale); dy=(dy||0)*fmLabelScale;
    g.font='700 '+size+'px "Source Sans 3", sans-serif';
    var w=g.measureText(text).width, cx=X(x), baseY=Y(z)+dy, h=size+7;
    // Two-dimensional search: a label whose preferred spot is taken can
    // step sideways as well as up/down, in widening rings around its
    // anchor. The old vertical-only stepping ran out of room in the
    // dense centre around Crosshaven, where Crosshaven itself, the
    // Great Sanctuary, four city places, the "You" marker, a transition
    // zone and the Greenhollow-road landmark all compete for the same
    // few centimetres — labels ended up stacked on top of each other.
    var sx=Math.max(30, w/4+12), sy=h+6, offs=[[0,0]];
    for(var ring=1; ring<=8; ring++){
      offs.push([0,-ring*sy],[0,ring*sy],[-ring*sx,0],[ring*sx,0],
        [-ring*sx,-ring*sy],[ring*sx,-ring*sy],[-ring*sx,ring*sy],[ring*sx,ring*sy],
        [-ring*sx,-ring*sy/2],[ring*sx,-ring*sy/2],[-ring*sx,ring*sy/2],[ring*sx,ring*sy/2]);
    }
    // First completely clear spot wins. If the whole neighbourhood is
    // full (the Greenhollow corner is the tightest), fall back to the
    // candidate with the fewest collisions — nearest the anchor among
    // equals — rather than wherever the search happened to end.
    var chosenX=cx, chosenY=baseY, bestHits=1e9, bestBox=null;
    for(var oi=0; oi<offs.length; oi++){
      var tx2=cx+offs[oi][0], ty2=baseY+offs[oi][1];
      if(tx2-w/2-5<2 || tx2+w/2+5>W-2) continue; // keep the pill on the map
      var box={l:tx2-w/2-5, t:ty2-h/2, r:tx2+w/2+5, b:ty2+h/2}, hits=0;
      for(var pi=0; pi<placedRects.length; pi++){ var p=placedRects[pi]; if(box.l<p.r && box.r>p.l && box.t<p.b && box.b>p.t) hits++; }
      if(hits===0){ chosenX=tx2; chosenY=ty2; placedRects.push(box); bestBox=null; break; }
      if(hits<bestHits){ bestHits=hits; bestBox={x:tx2, y:ty2, box:box}; }
    }
    if(bestBox){
      // Low-priority labels (transition zones, city sub-places) would
      // rather not draw at all than sit on top of another label.
      if(label.hideCrowded && bestHits>=1) return baseY;
      chosenX=bestBox.x; chosenY=bestBox.y; placedRects.push(bestBox.box);
    }
    g.fillStyle='rgba(6,16,12,.55)';
    g.fillRect(chosenX-w/2-5, chosenY-h/2, w+10, h);
    g.textAlign=align||'center';
    g.shadowColor='rgba(0,0,0,.85)'; g.shadowBlur=4;
    g.fillStyle=color; g.fillText(text, chosenX, chosenY+size*.36);
    g.shadowBlur=0;
    return chosenY;
  }
  function dot(x, z, color, r){ r*=0.75+0.35*fmLabelScale; g.fillStyle=color; g.beginPath(); g.arc(X(x), Y(z), r, 0, 7); g.fill(); }
  function diamond(x, z, color, r){
    r*=0.75+0.35*fmLabelScale;
    g.fillStyle=color; g.beginPath();
    g.moveTo(X(x), Y(z)-r); g.lineTo(X(x)+r, Y(z)); g.lineTo(X(x), Y(z)+r); g.lineTo(X(x)-r, Y(z)); g.closePath(); g.fill();
    g.strokeStyle='rgba(0,0,0,.5)'; g.lineWidth=1.5; g.stroke();
  }
  // Water — every water body in the world, spot for spot from
  // WATER_SPOTS (the same list the world itself uses): Azure Reach's
  // bays and archipelago channels, so the Reach reads as mostly water
  // with beaches; Frostmere's frozen lake; Greenhollow's pond;
  // Duskmire's bog pools; Embercrag's lava. Crosshaven's moat ring
  // and island are already painted into the biome layer beneath, and
  // Greenhollow's river is stroked along its real course.
  function waterDisc(x, z, r, color, alpha){ g.fillStyle=color; g.globalAlpha=alpha; g.beginPath(); g.arc(X(x), Y(z), r*scale, 0, 7); g.fill(); g.globalAlpha=1; }
  WATER_SPOTS.forEach(function(wp){ waterDisc(wp.x, wp.z, mapWaterRadius(wp), mapWaterColor(wp.x, wp.z, wp.r), .88); });
  g.strokeStyle='#3f8fc4'; g.globalAlpha=.88; g.lineWidth=Math.max(3, 9.6*scale); g.lineCap='round';
  g.beginPath();
  STREAM_PTS.forEach(function(p, i){ if(i===0) g.moveTo(X(p[0]), Y(p[1])); else g.lineTo(X(p[0]), Y(p[1])); });
  g.stroke(); g.globalAlpha=1;
  // Sea routes — dashed sailing lanes between the Azure Reach isles
  // and up to Crosshaven's south bridge, as the poster draws them.
  (function(){
    var azr2=regionById('azure'), pts={};
    azr2.subs.forEach(function(sb){ pts[sb[0]]=[azr2.x+sb[1], azr2.z+sb[2]]; });
    var bay=pts['Sapphire Bay']; if(!bay) return;
    g.strokeStyle='rgba(255,255,255,.75)'; g.lineWidth=2.5; g.setLineDash([7,6]); g.lineCap='round';
    [['Tidewatch',pts['Tidewatch']],['Coral Spire',pts['Coral Spire']],['The Blue Grotto',pts['The Blue Grotto']]].forEach(function(rt){
      if(!rt[1]) return; g.beginPath(); g.moveTo(X(bay[0]), Y(bay[1])); g.lineTo(X(rt[1][0]), Y(rt[1][1])); g.stroke();
    });
    if(pts['Tidewatch']){ g.beginPath(); g.moveTo(X(pts['Tidewatch'][0]), Y(pts['Tidewatch'][1])); g.lineTo(X(0), Y(238)); g.stroke(); }
    g.setLineDash([]);
  })();
  // Skyridge floats — a halo of pale sky isles around its heart
  var skr2=regionById('skyridge');
  g.fillStyle='rgba(234,246,255,.4)';
  [[0,0],[46,-20],[-42,-30],[24,34],[-30,26]].forEach(function(o){ g.beginPath(); g.arc(X(skr2.x+o[0]), Y(skr2.z+o[1]), 26*scale, 0, 7); g.fill(); });
  g.strokeStyle='#7a5c38'; g.lineWidth=5; // bridges across the moat
  REGIONS.forEach(function(r){ var la=Math.atan2(r.x, r.z); g.beginPath(); g.moveTo(X(Math.sin(la)*118), Y(Math.cos(la)*118)); g.lineTo(X(Math.sin(la)*238), Y(Math.cos(la)*238)); g.stroke(); });
  // Fog of war — unvisited, unrevealed regions lie under cloud.
  // Activating a region's resonance waypoint reveals it (Batch 4);
  // home and Crosshaven are always known. Sanctuary diamonds stay
  // tappable under the fog, but names/places stay hidden.
  if(typeof drawMapFog==='function'){ try{ drawMapFog(g, X, Y, scale); }catch(e){} }
  // Sanctuaries + region names — drawn first, so they get first pick of
  // label space and the smaller labels arrange themselves around them
  REGIONS.forEach(function(r){
    var attuned = player && player.band && player.band[r.id];
    var known = (typeof mapKnown!=='function') || mapKnown(r.id);
    placedRects.push({l:X(r.x)-11, t:Y(r.z)-11, r:X(r.x)+11, b:Y(r.z)+11}); // the diamond itself is an obstacle
    diamond(r.x, r.z, attuned ? '#f2c96b' : '#9aa39c', 10);
    if(!known){
      label('???', r.x, r.z, 34, '#e8eef2', 48);
      if(fmTier>=1) label('🔒 Unvisited region', r.x, r.z, 16, '#c8d4c8', 78);
      return;
    }
    var ny=label(r.name, r.x, r.z, 30, '#ffffff', 46);
    if(fmTier>=1) label(r.affinity+' Sanctuary'+(attuned?' · attuned':''), r.x, r.z, 17, attuned ? '#f2c96b' : '#c8d4c8', (ny-Y(r.z))/fmLabelScale+28);
  });
  // Crosshaven's castle — the wall ring with a gap at every gate,
  // gold gate markers, and the keep, as they stand in the world (the
  // moat ring itself is painted into the biome layer beneath).
  g.strokeStyle='#d8d2c6'; g.lineWidth=3; g.lineCap='butt';
  var fgAngs=REGIONS.map(function(r){ return Math.atan2(r.z, r.x); }).sort(function(a,b){ return a-b; });
  for(var fgi=0; fgi<fgAngs.length; fgi++){
    var fa1=fgAngs[fgi]+0.075, fa2=(fgi===fgAngs.length-1 ? fgAngs[0]+Math.PI*2 : fgAngs[fgi+1])-0.075;
    g.beginPath(); g.arc(C, C, 121*scale, fa1, fa2); g.stroke();
  }
  REGIONS.forEach(function(r){ var frl=Math.hypot(r.x, r.z); dot(r.x/frl*121, r.z/frl*121, '#f2c96b', 3.4); });
  g.fillStyle='#e6dfd2'; g.fillRect(X(27)-4, Y(-27)-4, 8, 8);
  // Crosshaven
  dot(0, 0, '#8ad9c2', 11);
  g.strokeStyle='#ffffff'; g.lineWidth=2; g.beginPath(); g.arc(C, C, 15, 0, 7); g.stroke();
  placedRects.push({l:C-17, t:C-17, r:C+17, b:C+17}); // the city marker is an obstacle too
  var cy2=label('Crosshaven', 0, 0, 30, '#bff0dd', 44);
  if(fmTier>=1) label('Great Sanctuary', 0, 0, 17, '#bff0dd', (cy2-Y(0))/fmLabelScale+26);
  // Player position — placed early, so the "You" label stays with its
  // marker and the place labels arrange themselves around it
  if(playerMesh){
    var px=playerMesh.position.x, pz=playerMesh.position.z;
    g.strokeStyle='#d9a441'; g.lineWidth=4; g.beginPath(); g.arc(X(px), Y(pz), 13, 0, 7); g.stroke();
    dot(px, pz, '#ffffff', 8);
    placedRects.push({l:X(px)-15, t:Y(pz)-15, r:X(px)+15, b:Y(pz)+15}); // and the "You" ring
    label('You', px, pz, 20, '#ffffff', -24);
  }
  // Waypoint — drawn before the landmark/sub labels so they arrange
  // around it. A big gold diamond with a white core and a breathing
  // ring; its label carries the live distance from the player.
  var wpF=getWaypoint();
  if(wpF){
    placedRects.push({l:X(wpF.x)-16, t:Y(wpF.z)-16, r:X(wpF.x)+16, b:Y(wpF.z)+16});
    var wpPulse=.5+.5*Math.sin(Date.now()/280);
    g.strokeStyle='rgba(242,201,107,'+(.45+.4*wpPulse)+')'; g.lineWidth=3;
    g.beginPath(); g.arc(X(wpF.x), Y(wpF.z), 17+wpPulse*5, 0, 7); g.stroke();
    diamond(wpF.x, wpF.z, '#f2c96b', 13);
    g.fillStyle='#fff3cf'; g.beginPath();
    g.moveTo(X(wpF.x), Y(wpF.z)-6); g.lineTo(X(wpF.x)+4.3, Y(wpF.z)); g.lineTo(X(wpF.x), Y(wpF.z)+6); g.lineTo(X(wpF.x)-4.3, Y(wpF.z)); g.closePath(); g.fill();
    var wpD=waypointDist();
    label('◆ Waypoint'+(wpD!==null ? ' · '+Math.round(wpD)+'m' : ''), wpF.x, wpF.z, 19, '#f2c96b', -26);
  }
  // Selected sanctuary (tap target for the teleport popup) — a
  // breathing gold ring so it is obvious which marker was tapped
  if(fmSanctSel){
    var selPos = fmSanctSel==='crosshaven' ? {x:0, z:0} : regionById(fmSanctSel);
    var selPulse=.5+.5*Math.sin(Date.now()/280);
    g.strokeStyle='rgba(242,201,107,'+(.55+.4*selPulse)+')'; g.lineWidth=3.5;
    g.beginPath(); g.arc(X(selPos.x), Y(selPos.z), 19+selPulse*5, 0, 7); g.stroke();
    g.strokeStyle='rgba(255,255,255,.85)'; g.lineWidth=1.6;
    g.beginPath(); g.arc(X(selPos.x), Y(selPos.z), 14, 0, 7); g.stroke();
  }
  // Landmarks (one per road) — diamonds are registered as obstacles so
  // no label ever lands on top of one
  landmarks.forEach(function(l){ if(typeof mapKnown==='function' && l.region && !mapKnown(l.region)) return; placedRects.push({l:X(l.x)-9, t:Y(l.z)-9, r:X(l.x)+9, b:Y(l.z)+9}); });
  landmarks.forEach(function(l){
    if(typeof mapKnown==='function' && l.region && !mapKnown(l.region)) return;
    diamond(l.x, l.z, '#ffe9a3', 7);
    if(fmTier>=1) label(l.name, l.x, l.z, 17, '#ffe9a3', 24);
  });
  // Sub-locations — last, so their labels fill the gaps that remain;
  // every sub dot is an obstacle too, so text never sits on a marker
  REGIONS.forEach(function(r){
    if(typeof mapKnown==='function' && !mapKnown(r.id)) return;
    r.subs.forEach(function(sb){
      placedRects.push({l:X(r.x+sb[1])-8, t:Y(r.z+sb[2])-8, r:X(r.x+sb[1])+8, b:Y(r.z+sb[2])+8});
    });
  });
  REGIONS.forEach(function(r){
    if(typeof mapKnown==='function' && !mapKnown(r.id)) return;
    r.subs.forEach(function(sb, sbi){
      var sx=r.x+sb[1], sz=r.z+sb[2];
      var isTown=sbi===(typeof r.townSub==='number'?r.townSub:1);
      if(!isTown&&fmTier<1) return; /* minor places wait for mid zoom */
      dot(sx, sz, '#ffffff', isTown?5:4);
      label(sb[0], sx, sz, isTown?20:18, '#eef3ec', -12);
    });
  });
  // Crosshaven's own places
  // Crosshaven's own places — the densest cluster on the map. Their
  // dots are registered as obstacles first (they weren't before), so
  // the four city labels and their neighbours arrange around the
  // markers instead of piling onto them and each other.
  CH_SUBS.forEach(function(cs){ placedRects.push({l:X(cs[1])-8, t:Y(cs[2])-8, r:X(cs[1])+8, b:Y(cs[2])+8}); });
  if(fmTier>=2) CH_SUBS.forEach(function(cs){ dot(cs[1], cs[2], '#bff0dd', 4); label(cs[0], cs[1], cs[2], 16, '#dff5e9', -14, 'center', true); });
  if(fmTier>=2&&(typeof mapKnown!=='function' || mapKnown('skyridge'))) label('Aerlith', 0, -450, 16, '#eaf6ff', -64);
  // Border transition zones where regions meet
  if(fmTier>=2) TRANSITIONS.forEach(function(tz){ var tr=regionAt(tz[1],tz[2]); if(typeof mapKnown==='function' && tr && !mapKnown(tr.id)) return; dot(tz[1], tz[2], '#d9e8cf', 3.5); label(tz[0], tz[1], tz[2], 15, '#cfe0bd', -12, 'center', true); });
  if(typeof drawBatch4FullMap==='function'){ try{ drawBatch4FullMap(g, X, Y, scale, label, dot, diamond); }catch(e){} }
  g.restore();
  // Scale bar (screen space, zoom-aware): 200 world metres.
  (function(){ var bw=200*scale*fmZoom, bx=W-bw-26, by=W-30;
    g.fillStyle='rgba(6,16,12,.62)'; g.fillRect(bx-8, by-20, bw+16, 34);
    g.strokeStyle='#f2c96b'; g.lineWidth=3; g.beginPath(); g.moveTo(bx,by); g.lineTo(bx+bw/2,by); g.stroke();
    g.strokeStyle='#ffffff'; g.beginPath(); g.moveTo(bx+bw/2,by); g.lineTo(bx+bw,by); g.stroke();
    g.fillStyle='#eef3ec'; g.font='700 13px "Source Sans 3", sans-serif'; g.textAlign='center';
    g.fillText('0', bx, by-7); g.fillText('100m', bx+bw/2, by-7); g.fillText('200m', bx+bw, by-7);
  })();
  if(typeof updateFmQuestPanel==='function'){ try{ updateFmQuestPanel(); }catch(e){} }
  // North marker + rim
  g.fillStyle='#f2c96b'; g.font='900 30px Cinzel, serif'; g.textAlign='center'; g.fillText('N', C, 38);
  g.beginPath(); g.moveTo(C, 46); g.lineTo(C-8, 62); g.lineTo(C+8, 62); g.closePath(); g.fill();
  g.strokeStyle='#d9a441'; g.lineWidth=3; g.beginPath(); g.arc(C, C, WORLD_R*scale+4, 0, 7); g.stroke();
}
function openFullMap(){
  if(!playerMesh) return;
  if(typeof closeBandMenu==='function') closeBandMenu();
  closeModals();
  fmSanctSel=null;
  var pop0=byId('fmSanctPop'); if(pop0) pop0.classList.remove('show');
  var m=byId('fullMap'); if(!m) return;
  m.classList.add('open'); document.body.classList.add('fullmap-open'); refreshWaypointUI(); if(typeof updateFmQuestPanel==='function') updateFmQuestPanel(true); drawFullMap();
  if(fullMapTimer) clearInterval(fullMapTimer);
  fullMapTimer=setInterval(drawFullMap, 450);
}
function closeFullMap(){
  fmSanctSel=null;
  var pop0=byId('fmSanctPop'); if(pop0) pop0.classList.remove('show');
  var m=byId('fullMap'); if(m) m.classList.remove('open'); document.body.classList.remove('fullmap-open');
  if(fullMapTimer){ clearInterval(fullMapTimer); fullMapTimer=null; }
}
(function initFullMap(){
  var mm=byId('minimap');
  if(mm){
    mm.addEventListener('click', function(){ openFullMap(); });
    mm.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); openFullMap(); } });
  }
  var fc=byId('fullMapClose'); if(fc) fc.addEventListener('click', function(e){ e.stopPropagation(); closeFullMap(); });
  var cv=byId('fullMapCanvas');
  if(cv){
    var fmDrag=null, fmMoved=0, fmPinch=0;
    function fmSetZoom(z){ fmZoom=Math.max(1, Math.min(3.2, z)); if(fmZoom===1){ fmPanX=0; fmPanY=0; } var rb=byId('fmZoomReset'); if(rb) rb.textContent=fmZoom.toFixed(1).replace(/\.0$/,'')+'×'; drawFullMap(); }
    var zi=byId('fmZoomIn'), zo=byId('fmZoomOut'), zr=byId('fmZoomReset');
    if(zi) zi.addEventListener('click', function(e){ e.stopPropagation(); fmSetZoom(fmZoom*1.35); });
    if(zo) zo.addEventListener('click', function(e){ e.stopPropagation(); fmSetZoom(fmZoom/1.35); });
    if(zr) zr.addEventListener('click', function(e){ e.stopPropagation(); fmSetZoom(1); });
    cv.addEventListener('wheel', function(e){ e.preventDefault(); fmSetZoom(fmZoom*(e.deltaY<0?1.12:0.89)); }, {passive:false});
    cv.addEventListener('pointerdown', function(e){ cv.setPointerCapture(e.pointerId); if(fmDrag && fmDrag.id!==e.pointerId){ fmPinch=Math.hypot(e.clientX-fmDrag.x, e.clientY-fmDrag.y); fmDrag={id:e.pointerId, x:e.clientX, y:e.clientY, pinch:true}; } else { fmDrag={id:e.pointerId, x:e.clientX, y:e.clientY}; fmMoved=0; } });
    cv.addEventListener('pointermove', function(e){
      if(!fmDrag || fmDrag.id!==e.pointerId) return;
      if(fmDrag.pinch){ var d0=Math.hypot(e.clientX-fmDrag.x, e.clientY-fmDrag.y); /* second finger tracked loosely */ return; }
      var dx=e.clientX-fmDrag.x, dy=e.clientY-fmDrag.y; fmMoved+=Math.abs(dx)+Math.abs(dy);
      if(fmMoved>6 && fmSanctSel){ fmSanctSel=null; var pp2=byId('fmSanctPop'); if(pp2) pp2.classList.remove('show'); } // a drag is a pan, not a selection
      if(fmZoom>1){ fmPanX+=dx*(900/Math.max(280,cv.clientWidth)); fmPanY+=dy*(900/Math.max(280,cv.clientWidth)); var lim=300*(fmZoom-1); fmPanX=Math.max(-lim,Math.min(lim,fmPanX)); fmPanY=Math.max(-lim,Math.min(lim,fmPanY)); drawFullMap(); }
      fmDrag.x=e.clientX; fmDrag.y=e.clientY;
    });
    // Tap-to-waypoint: a press that does not drag (fmMoved stays tiny)
    // is a tap, not a pan. Convert the tap back through the same
    // pan/zoom transform drawFullMap() draws with, into world coords.
    function fmEventToWorld(e){
      var rect=cv.getBoundingClientRect(); if(!rect.width) return null;
      var dispX=(e.clientX-rect.left)*(cv.width/rect.width), dispY=(e.clientY-rect.top)*(cv.height/rect.height);
      var C2=cv.width/2, sc2=cv.width/(2*(WORLD_R+30));
      var px2=C2+(dispX-fmPanX-C2)/fmZoom, py2=C2+(dispY-fmPanY-C2)/fmZoom;
      return {x:(px2-C2)/sc2, z:(py2-C2)/sc2, dispX:dispX, dispY:dispY};
    }
    // ---------- Sanctuary tap → teleport popup ----------
    // A tap near a sanctuary marker (within a generous finger
    // tolerance, in canvas units) opens the travel popup for that
    // sanctuary INSTEAD of setting a waypoint — the two behaviours
    // never fight: markers win inside their tolerance, open map
    // sets the waypoint everywhere else.
    function fmWorldToDisplay(x, z){
      var C2=cv.width/2, sc2=cv.width/(2*(WORLD_R+30));
      var wx=C2+x*sc2, wy=C2+z*sc2;
      return {x:fmPanX+C2+fmZoom*(wx-C2), y:fmPanY+C2+fmZoom*(wy-C2)};
    }
    function fmSanctuaryAt(dispX, dispY){
      var spots=[{id:'crosshaven', x:0, z:0}];
      REGIONS.forEach(function(r){ spots.push({id:r.id, x:r.x, z:r.z}); });
      var best=null, bestD=1e9;
      spots.forEach(function(s){
        var p=fmWorldToDisplay(s.x, s.z);
        var dd=Math.hypot(dispX-p.x, dispY-p.y);
        if(dd<bestD){ bestD=dd; best=s; }
      });
      return (best && bestD<=56) ? {id:best.id, x:best.x, z:best.z, dist:bestD} : null;
    }
    function fmSanctLinked(id){ return id==='crosshaven' || !!(player && player.band && player.band[id]); }
    function hideFmSanctPopup(){ fmSanctSel=null; var pop=byId('fmSanctPop'); if(pop) pop.classList.remove('show'); }
    function showFmSanctPopup(id){
      fmSanctSel=id;
      var pop=byId('fmSanctPop'); if(!pop) return;
      var title=byId('fmSanctTitle'), text=byId('fmSanctText'), tp=byId('fmSanctTeleport'), wpb=byId('fmSanctWaypoint');
      var linked=fmSanctLinked(id);
      if(id==='crosshaven'){
        if(title) title.textContent='Crosshaven — Great Sanctuary';
        if(text) text.textContent='The continent\u2019s hub sanctuary — always attuned. The Unity Band can carry you straight there.';
      } else {
        var r=regionById(id);
        if(title) title.textContent=r.name+' Sanctuary';
        if(text) text.textContent=linked
          ? r.name+' Sanctuary is attuned and linked — its '+r.affinity+' segment of your Band is lit. Travel there instantly?'
          : r.name+' Sanctuary is not linked yet. Sanctuary transport only works between attuned sanctuaries — visit it in person, stand before it and attune it (Interact) first, and the Band will remember it. You can still set a waypoint there to walk to it.';
      }
      if(tp) tp.style.display=linked?'':'none';
      if(wpb) wpb.style.display=linked?'none':'';
      pop.classList.add('show');
      drawFullMap();
    }
    var fmTpBtn=byId('fmSanctTeleport');
    if(fmTpBtn) fmTpBtn.addEventListener('click', function(e){
      e.stopPropagation();
      var id=fmSanctSel; if(!id) return;
      hideFmSanctPopup(); closeFullMap();
      teleportToSanctuary(id);
    });
    var fmWpBtn=byId('fmSanctWaypoint');
    if(fmWpBtn) fmWpBtn.addEventListener('click', function(e){
      e.stopPropagation();
      if(!fmSanctSel || fmSanctSel==='crosshaven') return;
      var r=regionById(fmSanctSel);
      hideFmSanctPopup();
      setWaypoint(r.x, r.z, false);
      drawFullMap();
    });
    var fmPopClose=byId('fmSanctClose');
    if(fmPopClose) fmPopClose.addEventListener('click', function(e){ e.stopPropagation(); hideFmSanctPopup(); drawFullMap(); });
    function fmTap(e){
      var w=fmEventToWorld(e); if(!w) return;
      if(Math.hypot(w.x, w.z)>WORLD_R) return; // the sea margin is not a place
      var hit=fmSanctuaryAt(w.dispX, w.dispY);
      if(hit){ showFmSanctPopup(hit.id); return; } // sanctuary tap: travel options, never a waypoint
      hideFmSanctPopup();
      var wp=getWaypoint();
      if(wp){
        var C2=cv.width/2, sc2=cv.width/(2*(WORLD_R+30));
        var wpx=C2+wp.x*sc2, wpy=C2+wp.z*sc2;
        var dispX2=fmPanX+C2+fmZoom*(wpx-C2), dispY2=fmPanY+C2+fmZoom*(wpy-C2);
        if(Math.hypot(w.dispX-dispX2, w.dispY-dispY2)<28){ clearWaypoint(false); return; } // tapped the waypoint itself
      }
      setWaypoint(w.x, w.z, false);
    }
    // Test hook: map sanctuary tap detection + popup state
    window.__testMapSanctuary=function(){
      if(!player) return {ok:false, reason:'no player'};
      var homeId=draft.homeRegion, r=regionById(homeId);
      var hp=fmWorldToDisplay(r.x, r.z);
      var hitHome=fmSanctuaryAt(hp.x, hp.y);
      var cp=fmWorldToDisplay(0, 0);
      var hitHub=fmSanctuaryAt(cp.x, cp.y);
      var mid=fmWorldToDisplay(-225, 300); // open ground between regions — no marker
      var hitOpen=fmSanctuaryAt(mid.x, mid.y);
      showFmSanctPopup(homeId);
      var pop=byId('fmSanctPop');
      var out={ok:!!(hitHome && hitHome.id===homeId && hitHub && hitHub.id==='crosshaven'),
               homeHit:hitHome ? hitHome.id : null, hubHit:hitHub ? hitHub.id : null, openHit:hitOpen ? hitOpen.id : null,
               popupShown:!!(pop && pop.classList.contains('show')), selected:fmSanctSel,
               homeLinked:fmSanctLinked(homeId),
               teleportBtnShown:!!(byId('fmSanctTeleport') && byId('fmSanctTeleport').style.display!=='none')};
      hideFmSanctPopup();
      return out;
    };
    function fmEnd(e){
      if(fmDrag && fmDrag.id===e.pointerId){
        var wasPinch=!!fmDrag.pinch; fmDrag=null;
        if(!wasPinch && fmMoved<6 && e.type==='pointerup') fmTap(e);
      }
    }
    cv.addEventListener('pointerup', fmEnd); cv.addEventListener('pointercancel', fmEnd);
    // Two-finger pinch via touch events (pointer pairs are fiddly in webviews)
    var pinchD=0;
    cv.addEventListener('touchstart', function(e){ if(e.touches.length===2){ pinchD=Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY); fmMoved=99; } }, {passive:true});
    cv.addEventListener('touchmove', function(e){ if(e.touches.length===2 && pinchD>0){ var nd=Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY); if(Math.abs(nd-pinchD)>8){ fmSetZoom(fmZoom*nd/pinchD); pinchD=nd; } e.preventDefault(); } }, {passive:false});
    // (Taps on the canvas set/move/clear the waypoint via fmTap above;
    // the map closes with the Close button or Esc, as the hint line says.)
  }
  addEventListener('keydown', function(e){
    if(!byId('gameScreen').classList.contains('active')) return;
    if(e.key==='Escape' && isFullMapOpen()){ closeFullMap(); }
    else if((e.key==='m' || e.key==='M') && !isFullMapOpen()){ openFullMap(); }
  });
})();

// ---------- LIVE 3D EDITOR PREVIEW ----------
// A second, tiny Three.js stage that renders the same rigged
// humanoid the game uses, rebuilt from the live draft — so what
// you see in the editor is exactly who walks the continent.
var pvRenderer=null, pvScene=null, pvCamera=null, pvModel=null, pvClock2=null, pvAnimId=null;
var pvMode='idle', pvPhase=0, pvRotY=.5, pvDrag=false, pvAction={name:null,t:0,dur:0}, pvRebuildT=null;
/* V2.6.30: the creation stage is full-screen now — the camera has two
   framings (main: full body; customise: closer on the face) and lerps
   between them; the scene background stays transparent so the DOM
   region backdrops show through the canvas. */
var pvZoomCur=0, pvZoomTgt=0, pvDisc=null;
var PV_CAM_A={pos:new THREE.Vector3(0, 1.66, 4.7), look:new THREE.Vector3(0, 1.00, 0)};
var PV_CAM_B={pos:new THREE.Vector3(0.85, 1.58, 3.9), look:new THREE.Vector3(0.85, 1.36, 0)}; /* x-offset keeps the explorer left of the PC panel column AND clear of the centred name bar; heights are in preview-group units (the model stands ~2.35 tall there) */
var PV_CAM_BP={pos:new THREE.Vector3(0, 1.5, 5.6), look:new THREE.Vector3(0, 1.42, 0)}; /* portrait customise framing */
window.setPvZoom=function(z){ pvZoomTgt = z ? 1 : 0; };
window.__pvSetGround=function(hex){ if(pvDisc) pvDisc.material.color.set(hex); };
function initPreview3D(){
  var cv=byId('pv3d'); if(!cv) return;
  if(pvRenderer){ updatePreviewModel(); startPvLoop(); return; }
  try{
    pvRenderer=new THREE.WebGLRenderer({canvas:cv, antialias:true, alpha:true});
    pvRenderer.setPixelRatio(Math.min(devicePixelRatio,2));
    pvRenderer.setSize(cv.clientWidth||340, cv.clientHeight||300, false);
    // V2.6.10: same bright portrait rig as the menu portraits —
    // ACES tone mapping at world exposure, world-sum lights, PMREM
    // bounce and the scenic backdrop (was the same dim stage that
    // made the menu portraits murky).
    if('toneMapping' in pvRenderer){ pvRenderer.toneMapping=THREE.ACESFilmicToneMapping; pvRenderer.toneMappingExposure=1.2; }
    pvScene=new THREE.Scene();
    pvCamera=new THREE.PerspectiveCamera(38, (cv.clientWidth||340)/Math.max(cv.clientHeight||300,1), .1, 50);
    pvCamera.position.copy(PV_CAM_A.pos); pvCamera.lookAt(PV_CAM_A.look);
    _portraitRig(pvRenderer, pvScene);
    pvScene.background=null; // V2.6.30: DOM region backdrop shows through
    var disc=new THREE.Mesh(new THREE.CircleGeometry(1.5, 36), new THREE.MeshLambertMaterial({color:0x7fae62}));
    disc.rotation.x=-Math.PI/2; pvScene.add(disc); pvDisc=disc;
    var ringP=new THREE.Mesh(new THREE.TorusGeometry(1.5,.03,8,40), new THREE.MeshLambertMaterial({color:0xd9a441, emissive:0x4a3200}));
    ringP.rotation.x=Math.PI/2; ringP.position.y=.01; pvScene.add(ringP);
    var lastX=0;
    cv.addEventListener('pointerdown', function(e){ pvDrag=true; lastX=e.clientX; try{ cv.setPointerCapture(e.pointerId); }catch(err){} });
    cv.addEventListener('pointermove', function(e){ if(pvDrag){ pvRotY += (e.clientX-lastX)*.012; lastX=e.clientX; } });
    ['pointerup','pointercancel','lostpointercapture'].forEach(function(ev){ cv.addEventListener(ev, function(){ pvDrag=false; }); });
    document.querySelectorAll('[data-pvanim]').forEach(function(b){
      b.addEventListener('click', function(){
        document.querySelectorAll('[data-pvanim]').forEach(function(x){ x.classList.toggle('sel', x===b); });
        var m=b.getAttribute('data-pvanim');
        if(m==='walk'){ pvMode='walk'; pvAction.name=null; }
        else { pvMode='idle'; if(m!=='idle') pvAction={name:m, t:0, dur:CHAR_ACTIONS[m]||.6}; }
      });
    });
    buildPvModel();
    startPvLoop();
  }catch(e){
    var w=byId('pv3dWrap');
    if(w) w.innerHTML='<p style="padding:24px;color:var(--muted);line-height:1.5">The 3D preview is unavailable on this device — your choices still shape the in-game character exactly the same way.</p>';
  }
}
function updatePreviewModel(){
  if(!pvScene || pvRebuildT) return;
  pvRebuildT=setTimeout(function(){ pvRebuildT=null; buildPvModel(); }, 40);
}
function buildPvModel(){
  if(!pvScene) return;
  if(pvModel) pvScene.remove(pvModel);
  /* V2.6.45: the creation/customise preview never shows the
     procedural stand-in (hideStandinUntilReady) — the stage stays
     empty, with the loading note below it, until the real Meshy
     explorer model swaps in; the stand-in still appears if the
     model genuinely fails to load. */
  var pvOpts=playerHumanoidOpts(); pvOpts.hideStandinUntilReady=true;
  pvModel=humanoid(new THREE.Color(draft.skin).getHex(), playerTunicHex(), new THREE.Color(draft.hairColor).getHex(), draft.hairStyle, draft.body, draft.accessory, pvOpts);
  pvModel.rotation.y=pvRotY;
  pvScene.add(pvModel);
  updatePvModelStatus();
}
/* V2.6.22: honest preview status — while the finished explorer
   model is still downloading, say so under the preview. Clears
   itself the moment the real model is the one standing there.
   V2.6.45: the stand-in is no longer rendered in the preview at
   all (buildPvModel passes hideStandinUntilReady), so the stage
   stands empty under this note until the real model arrives; the
   stand-in appears only if the download genuinely fails. */
var _pvStatusText=null;
function updatePvModelStatus(){
  var el=byId('pvModelStatus'); if(!el) return;
  var txt='';
  if(typeof pvModel!=='undefined' && pvModel && pvModel.userData && pvModel.userData.v4 && pvModel.userData.v4.blender){
    txt='';
  } else if(window.EoUHumanoidV4 && EoUHumanoidV4.playerTemplateState){
    var st=EoUHumanoidV4.playerTemplateState(draft.gender);
    if(st==='failed') txt='The finished explorer model could not be downloaded — check your connection. The game keeps retrying in the background.';
    else txt='Loading the finished explorer model… the preview swaps to the real model the moment it arrives.';
  }
  if(txt!==_pvStatusText){ _pvStatusText=txt; el.textContent=txt; el.style.display=txt?'block':'none'; }
}
function startPvLoop(){
  if(pvAnimId || !pvRenderer) return;
  if(!pvClock2) pvClock2=new THREE.Clock();
  pvClock2.getDelta();
  var _pvLook=new THREE.Vector3().copy(PV_CAM_A.look);
  var _pvCamBPos=new THREE.Vector3(), _pvCamBLook=new THREE.Vector3();
  var _pvLastW=0, _pvLastH=0;
  function tick(){
    pvAnimId=requestAnimationFrame(tick);
    if(!byId('createScreen').classList.contains('active')){ pvAnimId=null; return; }
    var dt=Math.min(pvClock2.getDelta(), .05), t=pvClock2.elapsedTime;
    // V2.6.30: keep the stage fitted to its CSS box, and ease the
    // camera between the main and customise framings.
    var cv2=pvRenderer.domElement;
    if(cv2 && cv2.clientWidth>0 && cv2.clientHeight>0 &&
       (Math.abs(cv2.clientWidth-_pvLastW)>2 || Math.abs(cv2.clientHeight-_pvLastH)>2)){
      _pvLastW=cv2.clientWidth; _pvLastH=cv2.clientHeight;
      pvRenderer.setSize(_pvLastW, _pvLastH, false);
      pvCamera.aspect=_pvLastW/_pvLastH; pvCamera.updateProjectionMatrix();
    }
    pvZoomCur += (pvZoomTgt - pvZoomCur) * Math.min(1, dt*5);
    if(Math.abs(pvZoomTgt - pvZoomCur) < 0.001) pvZoomCur = pvZoomTgt;
    /* Portrait stages use their own centred, further-back framing:
       the narrow aspect shrinks the horizontal view, and the head
       must clear the name bar at the top. Wide screens offset the
       explorer left of the panel column instead. */
    var _pvB = pvCamera.aspect > 1.05 ? PV_CAM_B : PV_CAM_BP;
    _pvCamBPos.copy(_pvB.pos);
    _pvCamBLook.copy(_pvB.look);
    pvCamera.position.lerpVectors(PV_CAM_A.pos, _pvCamBPos, pvZoomCur);
    _pvLook.lerpVectors(PV_CAM_A.look, _pvCamBLook, pvZoomCur);
    pvCamera.lookAt(_pvLook);
    if(pvModel){
      if(pvMode==='walk') pvPhase+=phaseForDistance(5.2*dt, 5.2);
      if(pvAction.name){
        pvAction.t+=dt;
        if(pvAction.t>=pvAction.dur){
          pvAction.name=null; pvAction.t=0; pvAction.dur=0;
          document.querySelectorAll('[data-pvanim]').forEach(function(x){ x.classList.toggle('sel', x.getAttribute('data-pvanim')==='idle'); });
        }
      }
      if(!pvDrag) pvRotY+=dt*.35;
      pvModel.rotation.y=pvRotY;
      animateHumanoid(pvModel, dt, {time:t, move: pvMode==='walk' ? .85 : 0, phase:pvPhase, speed: pvMode==='walk' ? 5.2 : 0, action: pvAction.name ? pvAction : null, seed:2.3});
    }
    pvRenderer.render(pvScene, pvCamera);
  }
  tick();
}

/* ============================================================
   PLAYER PROFILE — Pokémon Go style
   ------------------------------------------------------------
   • The HUD vitals carry labels + exact values, and the circular
     character picture beside them is a real render of your 3D
     explorer (captured from the same humanoid() model the game
     and the editor preview use), refreshed whenever your
     appearance or companion changes — never per frame.
   • The profile screen itself shows name / level / XP, outfit
     changing wired to the same draft the character editor edits
     (so a change here rebuilds your in-world character at once),
     a skills tree for Strike / Kinari Skill / Bond Surge with
     their real cooldowns, costs and damage — plus the next node
     on each branch, locked and honestly labelled as planned —
     and the active companion Kinari with its own portrait
     render, Bond level, health and stats.
   ============================================================ */
var _portraitRenderer=null, _charPortraitURL=null, _kinariPortraitURL=null, _charPortraitSig='', _kinariPortraitSig='';
function _portraitStage(){
  if(_portraitRenderer) return _portraitRenderer;
  try{
    _portraitRenderer=new THREE.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
    _portraitRenderer.setPixelRatio(1);
    _portraitRenderer.setSize(512,512,false);
    if('outputEncoding' in _portraitRenderer) _portraitRenderer.outputEncoding=THREE.sRGBEncoding;
    // V2.6.10: match the main renderer's tone mapping — the portrait
    // stage previously rendered linear while the world renders ACES
    // at 1.2 exposure, so portraits came out dark and murky.
    if('toneMapping' in _portraitRenderer){ _portraitRenderer.toneMapping=THREE.ACESFilmicToneMapping; _portraitRenderer.toneMappingExposure=1.2; }
  }catch(e){ _portraitRenderer=null; }
  return _portraitRenderer;
}
/* V2.6.10 portrait stage dressing — one shared rig so every portrait
   (profile character + companion, Kinari tiles, detail, sanctuary
   residents, HUD avatar) is lit like the world itself: the same
   PMREM sky bounce Sculpt.envLighting gives the main scene, a
   brighter sky/ground hemisphere (the old ground colour 0x2c4a34
   was near-black green), a front fill, the world's warm ambient —
   plus a soft sky-to-parchment scenic backdrop (Batch G palette)
   behind the model instead of transparency over a dark frame. The
   Blender V4 toon materials are deliberately darkened to 0.52x
   diffuse against the world's full light sum (hemi+ambient+dir+
   fill+env); this rig restores a comparable sum so colours stay
   true rather than washed out. */
var _portraitBackdropTex=null;
function _portraitBackdrop(){
  if(_portraitBackdropTex) return _portraitBackdropTex;
  try{
    var c=document.createElement('canvas'); c.width=64; c.height=512;
    var g=c.getContext('2d');
    var gr=g.createLinearGradient(0,0,0,512);
    gr.addColorStop(0,'#a9d2f0'); gr.addColorStop(.45,'#dceefb');
    gr.addColorStop(.72,'#f6ecd2'); gr.addColorStop(1,'#cfe0ae');
    g.fillStyle=gr; g.fillRect(0,0,64,512);
    var t=new THREE.CanvasTexture(c);
    if('colorSpace' in t) t.colorSpace=THREE.SRGBColorSpace;
    _portraitBackdropTex=t;
  }catch(e){ _portraitBackdropTex=null; }
  return _portraitBackdropTex;
}
function _portraitRig(r, sc){
  var bg=_portraitBackdrop(); if(bg) sc.background=bg;
  if(r && window.Sculpt && Sculpt.envLighting){ try{ Sculpt.envLighting(r, sc); }catch(e){} }
  sc.add(new THREE.HemisphereLight(0xf2f8ff, 0x8a9a6a, 1.35));
  var key=new THREE.DirectionalLight(0xfff2cf, 1.3); key.position.set(3,5,4); sc.add(key);
  var fill=new THREE.DirectionalLight(0xdcefff, .55); fill.position.set(-3.5,2,4.5); sc.add(fill);
  var rim=new THREE.DirectionalLight(0x8ad9c2, .5); rim.position.set(-4,3,-3); sc.add(rim);
  sc.add(new THREE.AmbientLight(0xffe9c4, .25));
}
function _disposeGroup(root){
  if(!root) return;
  root.traverse(function(o){ if(o.isMesh){
    if(o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    if(o.material && o.material.dispose && !(o.material.userData && o.material.userData.shared)) o.material.dispose();
  } });
}
function captureCharPortrait(){
  var r=_portraitStage(); if(!r || typeof humanoid!=='function') return null;
  /* V2.6.21: never bake the procedural stand-in into the saved
     character portrait. While the real (Meshy) player model is
     still loading, return null — refreshPortraits keeps the ✦
     placeholder and retries on its next tick, and the ready hook
     below forces a fresh capture the moment the model lands. If
     the model genuinely failed to load, fall through and portrait
     the stand-in rather than leaving the avatar blank forever. */
  if(window.EoUHumanoidV4 && EoUHumanoidV4.playerTemplateState){
    var pst=EoUHumanoidV4.playerTemplateState(draft.gender);
    if(pst==='loading' || pst==='idle') return null;
  }
  var sc=new THREE.Scene();
  _portraitRig(r, sc);
  var disc=new THREE.Mesh(new THREE.CircleGeometry(1.45, 36), new THREE.MeshLambertMaterial({color:0x7fae62}));
  disc.rotation.x=-Math.PI/2; disc.position.y=.02; sc.add(disc);
  var model=humanoid(new THREE.Color(draft.skin).getHex(), playerTunicHex(), new THREE.Color(draft.hairColor).getHex(), draft.hairStyle, draft.body, draft.accessory, playerHumanoidOpts());
  model.rotation.y=.42; sc.add(model);
  if(typeof animateHumanoid==='function') animateHumanoid(model, .016, {time:1.35, move:0, phase:0, speed:0, action:null, seed:2.3});
  var cam=new THREE.PerspectiveCamera(38, 1, .1, 50);
  cam.position.set(.5, 1.62, 4.35); cam.lookAt(0, .98, 0);
  r.render(sc, cam);
  var url=null; try{ url=r.domElement.toDataURL('image/png'); }catch(e){}
  _disposeGroup(model); _disposeGroup(disc);
  return url;
}
function captureKinariPortrait(def){
  var r=_portraitStage(); if(!r || typeof makeKinariMesh!=='function' || !def) return null;
  var sc=new THREE.Scene();
  _portraitRig(r, sc);
  var disc=new THREE.Mesh(new THREE.CircleGeometry(1.35, 36), new THREE.MeshLambertMaterial({color:0x7fae62}));
  disc.rotation.x=-Math.PI/2; disc.position.y=.01; sc.add(disc);
  var mesh=makeKinariMesh(def, true);
  mesh.scale.set(1.05,1.05,1.05); sc.add(mesh);
  var cam=new THREE.PerspectiveCamera(38, 1, .1, 50);
  cam.position.set(2.55, 1.5, 2.55); cam.lookAt(0, .55, 0);
  r.render(sc, cam);
  var url=null; try{ url=r.domElement.toDataURL('image/png'); }catch(e){}
  _disposeGroup(mesh); _disposeGroup(disc);
  return url;
}
// Per-species portrait cache. Every Kinari picture in the menus —
// Collection cards, Band menu Kinari tiles, sanctuary residents,
// the detail view and the profile's companion picture — is the
// same real offscreen render of that species' own 3D model, made
// once by captureKinariPortrait and then reused. A species' model
// never changes, so bonding, healing, transferring or making a
// Kinari active only re-renders the lists, never the pictures —
// and nothing renders per frame or per menu open beyond the first
// sight of each species. No live 3D viewport runs in any menu.
var _kinariPortraitCache={};
function kinariPortraitURLFor(speciesId){
  if(!speciesId || typeof KINARI==='undefined' || !KINARI[speciesId]) return null;
  if(!_kinariPortraitCache) _kinariPortraitCache={};
  if(_kinariPortraitCache[speciesId]) return _kinariPortraitCache[speciesId];
  var url=captureKinariPortrait(KINARI[speciesId]);
  if(url) _kinariPortraitCache[speciesId]=url;
  return url||null;
}
function charPortraitSig(){
  return [draft.skin, draft.tunic, draft.hairColor, draft.hairStyle, draft.face, draft.accessory, draft.body, draft.height, draft.build, (player&&player.equipment)?JSON.stringify(player.equipment):''].join('|');
}
function setPortraitImg(id, url, fallbackId){
  var img=byId(id); if(!img) return;
  if(url){ img.src=url; img.style.display='block'; var fb=byId(fallbackId); if(fb) fb.style.display='none'; }
}
function refreshPortraits(force){
  if(!player || typeof THREE==='undefined') return;
  var cs=charPortraitSig();
  if(force || cs!==_charPortraitSig){
    var url=captureCharPortrait();
    if(url){ _charPortraitURL=url; _charPortraitSig=cs; }
  }
  if(_charPortraitURL){
    setPortraitImg('hudAvatarImg', _charPortraitURL, 'hudAvatarFallback');
    setPortraitImg('profCharImg', _charPortraitURL, 'profCharFallback');
  }
  var act=(typeof getActiveInstance==='function') ? getActiveInstance() : null;
  var ks=act ? act.species : '';
  if(ks!==_kinariPortraitSig){
    // From the shared per-species cache — the companion's picture
    // is the very same render the menus show, never a second one.
    var kurl=ks ? kinariPortraitURLFor(ks) : null;
    if(kurl){ _kinariPortraitURL=kurl; _kinariPortraitSig=ks; }
  }
  if(_kinariPortraitURL) setPortraitImg('profKinariImg', _kinariPortraitURL, 'profKinariFallback');
}
// Portraits refresh on change, checked cheaply — no per-frame cost.
setInterval(function(){
  var gs=byId('gameScreen');
  if(player && gs && gs.classList.contains('active')) refreshPortraits(false);
}, 1400);
// V2.6.21: humanoids-v4 calls this when a player model finishes
// loading (or finally fails) — force the next portrait capture to
// use the real model instead of any stand-in portrait taken while
// it was still downloading.
// V2.6.22: ALSO rebuild any character that is still showing the
// procedural stand-in — the creation preview and the in-world
// player — so a model that arrives late (slow phone download, or a
// background retry after a failed first attempt) swaps in wherever
// the stand-in is standing, instead of the stand-in being kept for
// the whole session. The per-group swap in humanoids-v4 covers the
// group that was built while loading; this covers every other path
// (a swap that threw, a mesh built before the preload started).
window.__eouOnPlayerModelReady=function(gender){
  _charPortraitSig='__model_ready__';
  if(gender && typeof draft!=='undefined' && draft && gender!==draft.gender) return;
  try{
    if(typeof pvScene!=='undefined' && pvScene && typeof pvModel!=='undefined' && pvModel
       && pvModel.userData && pvModel.userData.v4 && !pvModel.userData.v4.blender
       && typeof buildPvModel==='function') buildPvModel();
    if(typeof updatePvModelStatus==='function') updatePvModelStatus();
    if(typeof playerMesh!=='undefined' && playerMesh && playerMesh.userData
       && playerMesh.userData.v4 && !playerMesh.userData.v4.blender
       && typeof refreshPlayerMeshInWorld==='function') refreshPlayerMeshInWorld();
  }catch(e){ if(window.console) console.warn('[player model ready] rebuild skipped: '+e.message); }
};

function refreshPlayerMeshInWorld(){
  if(typeof scene==='undefined' || !scene || !playerMesh || typeof humanoid!=='function') return;
  var px=playerMesh.position.x, py=playerMesh.position.y, pz=playerMesh.position.z, ry=playerMesh.rotation.y;
  scene.remove(playerMesh);
  playerMesh=humanoid(new THREE.Color(draft.skin).getHex(), playerTunicHex(), new THREE.Color(draft.hairColor).getHex(), draft.hairStyle, draft.body, draft.accessory, playerHumanoidOpts());
  playerMesh.position.set(px, py, pz); playerMesh.rotation.y=ry;
  scene.add(playerMesh);
  if(typeof enableShadows==='function') enableShadows(playerMesh);
}
function onProfileAppearanceChange(){
  _charPortraitSig='__changed__'; // force a fresh render — never reuse the cached portrait after an outfit change
  refreshPlayerMeshInWorld();
  refreshPortraits(true);
  if(typeof buildAllChoices==='function') buildAllChoices();
  if(typeof refreshPreview==='function') refreshPreview();
  renderProfile(true);
  if(typeof saveGame==='function') saveGame(true);
  if(typeof toast==='function') toast('Explorer updated — your new explorer is in the world now.', 2200);
}
function buildProfileAppearance(){
  var wrap=byId('profAppearance'); if(!wrap) return;
  wrap.innerHTML='';
  function group(label){
    var d=document.createElement('div'); d.className='prof-appear-group';
    var l=document.createElement('label'); l.className='field'; l.textContent=label; d.appendChild(l);
    wrap.appendChild(d); return d;
  }
  function swatches(parent, colors, key){
    var row=document.createElement('div'); row.className='swatches';
    colors.forEach(function(c){
      var b=document.createElement('button'); b.type='button'; b.className='sw'+(draft[key]===c?' sel':''); b.style.background=c; b.setAttribute('aria-label', c);
      b.addEventListener('click', function(){ if(draft[key]!==c){ draft[key]=c; onProfileAppearanceChange(); } });
      row.appendChild(b);
    });
    parent.appendChild(row);
  }
  function seg(parent, items, key){
    var row=document.createElement('div'); row.className='seg';
    items.forEach(function(it){
      var b=document.createElement('button'); b.type='button'; b.textContent=it.name; if(draft[key]===it.id) b.className='sel';
      b.addEventListener('click', function(){ if(draft[key]!==it.id){ draft[key]=it.id; onProfileAppearanceChange(); } });
      row.appendChild(b);
    });
    parent.appendChild(row);
  }
  (function(){ // Boy / Girl — the one appearance choice the finished models support
    var row=document.createElement('div'); row.className='seg';
    GENDERS.forEach(function(it){
      var b=document.createElement('button'); b.type='button'; b.textContent=it.name;
      b.setAttribute('data-gender', it.id);
      if(draft.gender===it.id) b.className='sel';
      b.addEventListener('click', function(){
        if(draft.gender!==it.id){ applyGender(it.id); onProfileAppearanceChange(); }
      });
      row.appendChild(b);
    });
    group('Explorer').appendChild(row);
  })();
  /* V2.6.21: the old colour/style controls (outfit, hair, skin,
     face, accessory) are gone from here — they only ever restyled
     the retired procedural stand-in. The boy and girl explorers
     are finished models whose face, hair and outfit are part of
     the model, so there is nothing honest left for those controls
     to change. */
  var note=document.createElement('p'); note.className='hint';
  note.textContent='The boy and girl explorers are finished models — face, hair and outfit are part of each model, so there are no colour or style swaps for them. The boy wears his orange tee and cargo shorts; the girl her teal jacket, as designed.';
  wrap.appendChild(note);
}
function buildProfileSkills(){
  var wrap=byId('profSkills'); if(!wrap || !player) return;
  var def=getCompanionDef(), act=getActiveInstance();
  var cd=(typeof cds!=='undefined') ? cds : {strike:0, skill:0, surge:0};
  function ready(cdVal){ return cdVal>0 ? 'Recharging — '+cdVal.toFixed(1)+'s left' : 'Ready now'; }
  var branches=[
    { icon:'⚔', name:'Strike', pill:'Unlocked · Core move', meta:'Cooldown 0.5s · No cost · '+ready(cd.strike),
      body:'Your own blow, always at hand. Damage: your Attack + 0–4 — currently '+player.atk+'–'+(player.atk+4)+' per hit. It grows as you level up (+2 Attack per level).',
      lockedName:'Power Strike', lockedBody:'A heavier Strike that hits every shade in front of you.' },
    { icon:'◈', name:def.skill+' — Kinari Skill', pill:'Unlocked · Companion move', meta:'Cooldown 5s · No cost · '+ready(cd.skill),
      body:def.name+' strikes through your bond. Damage: 1.8 × your Attack — currently ≈'+Math.round(player.atk*1.8)+' per hit.'+(act ? ' It draws on '+def.name+'\u2019s Bond Level '+ (act.bondLevel||1) +' — a tired companion (0 HP) cannot use it until healed.' : ''),
      lockedName:def.skill+' II', lockedBody:'A stronger '+def.skill+', empowered by a deeper Bond Level.' },
    { icon:'✦', name:def.surge+' — Bond Surge', pill:'Unlocked · Bond move', meta:'Cooldown 11s · Costs 25 Unity · '+ready(cd.surge),
      body:'Your bond, unleashed. Damage: 2.6 × your Attack — currently ≈'+Math.round(player.atk*2.6)+' — to every shade near you at once.',
      lockedName:'Unity Surge', lockedBody:'A wider surge that also restores some Unity to you and your companion.' }
  ];
  var html='<div class="skill-root"><b>✦ Unity Bond — Level '+player.level+' Explorer</b><span>'
    + player.xp+' / '+xpForLevel(player.level)+' XP to Level '+(player.level+1)
    + (act ? ' · Bond Level '+(act.bondLevel||1)+' with '+def.name : '')
    + ' · Unity Band '+bandCount()+'/8 segments lit</span></div><div class="skill-stem"></div><div class="skill-branches">';
  branches.forEach(function(br){
    html+='<div class="skill-branch"><div class="skill-node"><span class="skill-pill">✓ Unlocked</span><b>'+br.icon+' '+br.name+'</b><div class="skill-meta">'+br.meta+'</div><p>'+br.body+'</p></div>'
      + '<div class="skill-arrow">↓ grows into</div>'
      + '<div class="skill-node locked"><span class="skill-pill lock">🔒 Locked — planned</span><b>'+br.lockedName+'</b><p>'+br.lockedBody+'<br><span style="color:var(--muted)">Skill progression is not in this prototype yet — this node shows what is planned, nothing more.</span></p></div></div>';
  });
  html+='</div>'
    + '<div class="skill-node" style="margin-top:10px"><span class="skill-pill">✓ Unlocked</span><b>✚ Mend — Utility</b><div class="skill-meta">No cooldown · Costs '+(def.id==='ripplekin'?10:15)+' Unity</div><p>Restore 30 of your Health, any time you have the Unity. Press R, or find Mend in the Band menu\u2019s Bag.</p></div>';
  wrap.innerHTML=html;
}
function buildProfileCompanion(){
  var wrap=byId('profCompanion'); if(!wrap || !player) return;
  var inst=getActiveInstance();
  if(!inst){ wrap.innerHTML='<div class="coll-empty">No active companion yet. Bond a wild Kinari on the roads and it will travel with you.</div>'; return; }
  var def=KINARI[inst.species];
  var origin=inst.originRegion ? regionById(inst.originRegion) : regionById(draft.homeRegion);
  var pct=Math.max(0, Math.min(100, inst.hp/inst.maxHp*100));
  var gifts=[];
  if(def.atk) gifts.push('+'+def.atk+' Attack');
  if(def.def) gifts.push('+'+def.def+' Defence');
  if(def.spd) gifts.push('+'+def.spd+' Speed');
  if(def.hp) gifts.push('+'+def.hp+' Health');
  if(def.unity) gifts.push('+'+def.unity+' Unity');
  if(def.gather) gifts.push('Double Essence from gathering');
  wrap.innerHTML='<div class="prof-comp">'
    + '<div class="prof-comp-pic"><span class="prof-fallback" id="profKinariFallback" aria-hidden="true" style="position:absolute;inset:0;display:grid;place-items:center;font-size:40px">◈</span><img id="profKinariImg" alt="Your companion Kinari — a live render of the 3D model" style="display:none;position:relative"></div>'
    + '<div class="prof-comp-main"><b class="comp-name" style="color:'+def.css+'">'+def.name+'</b><span class="aff-chip" style="background:'+def.css+'">'+def.element+' affinity</span>'
    + '<div style="color:var(--muted);font-size:14px;margin-top:2px">'+def.species+' · From '+origin.name+(inst.starter?' · Your first bond':'')+'</div>'
    + '<div class="prof-comp-meta"><span>♥ Bond Level <b style="color:#fff">'+(inst.bondLevel||1)+'</b></span><span>Health <b style="color:#fff" id="profCompHpText">'+Math.ceil(inst.hp)+' / '+inst.maxHp+'</b></span><span>'+instanceHomeLabel(inst)+'</span></div>'
    + '<div class="coll-hpbar"><i id="profCompHpBar" class="'+(pct<35?'low':'')+'" style="width:'+pct+'%"></i></div>'
    + '<div class="prof-comp-meta"><span>Moves: <b style="color:#fff">'+def.skill+'</b> (5s) · <b style="color:#fff">'+def.surge+'</b> (11s, 25 Unity)</span></div>'
    + '<div class="prof-comp-meta"><span>Bond gift: '+(gifts.length? gifts.join(' · ') : def.bond)+'</span></div>'
    + '<p style="margin:4px 0 0;color:#d7e4d7;font-size:14px;line-height:1.55">'+def.desc+'</p>'
    + batch3BondHTML(inst)
    + '<div class="prof-comp-actions"><button class="btn" id="profCompCollection" type="button">🎒 Kinari Collection</button>'
    + '<button class="btn" id="profCompFeed" type="button" data-feed-companion="1" data-feed-inst="'+inst.id+'"'+(kinariTreatCount()>0?'':' disabled')+'>'+(kinariTreatCount()>0?'🍪 Feed ('+kinariTreatCount()+' treats)':'🍪 Feed — no treats')+'</button>'
    + '<button class="btn primary" id="profCompHeal" type="button" '+(inst.hp>=inst.maxHp?'disabled':'')+'>'+(inst.hp>=inst.maxHp?'♥ Fully Healed':'✚ Heal — 12 Coins')+'</button></div>'
    + '</div></div>';
  refreshPortraits(false);
  var colBtn=byId('profCompCollection');
  if(colBtn) colBtn.addEventListener('click', function(){ closeModals(); if(typeof openCollection==='function') openCollection(); });
  var healBtn=byId('profCompHeal');
  if(healBtn) healBtn.addEventListener('click', function(){ if(typeof healInstance==='function') healInstance(inst.id); renderProfile(true); });
}
function renderProfile(rebuild){
  if(!player) return;
  var def=getCompanionDef(), act=getActiveInstance();
  var set=function(id,v){ var el=byId(id); if(el) el.textContent=v; };
  set('profName', player.name);
  set('profSub', getBody().name+' Explorer of '+getRegion().name+' · '+currentAreaName()+(act ? ' · Travelling with '+def.name : ''));
  set('profLevelBadge', 'Lv '+player.level);
  set('profXpText', player.xp+' / '+xpForLevel(player.level)+' XP · Level '+player.level);
  var xb=byId('profXpBar'); if(xb) xb.style.width=Math.min(100, player.xp/xpForLevel(player.level)*100)+'%';
  set('profHpText', Math.ceil(player.hp)+' / '+player.maxHp);
  var hb=byId('profHpBar'); if(hb) hb.style.width=Math.max(0, player.hp/player.maxHp*100)+'%';
  set('profUnityText', Math.floor(player.unity)+' / '+player.maxUnity);
  var ub=byId('profUnityBar'); if(ub) ub.style.width=Math.max(0, player.unity/player.maxUnity*100)+'%';
  var sg=byId('profStatGrid');
  if(sg) sg.innerHTML='<div class="prof-stat"><b>'+player.atk+'</b><span>Attack</span></div>'
    + '<div class="prof-stat"><b>'+player.def+'</b><span>Defence</span></div>'
    + '<div class="prof-stat"><b>'+player.spd+'</b><span>Speed</span></div>'
    + '<div class="prof-stat"><b>◉ '+player.gold+'</b><span>Coins</span></div>'
    + '<div class="prof-stat"><b>'+bandCount()+'/8</b><span>Band lit</span></div>'
    + '<div class="prof-stat"><b>'+getCollection().length+'</b><span>Kinari bonded</span></div>'
    + '<div class="prof-stat"><b>'+(act ? (act.bondLevel||1) : '—')+'</b><span>Companion Bond Lv</span></div>'
    + '<div class="prof-stat"><b>'+(player.kills||0)+'</b><span>Shades defeated</span></div>';
  var cht=byId('profCompHpText');
  if(cht && act) cht.textContent=Math.ceil(act.hp)+' / '+act.maxHp;
  var chb=byId('profCompHpBar');
  if(chb && act){ var pct2=Math.max(0, Math.min(100, act.hp/act.maxHp*100)); chb.style.width=pct2+'%'; chb.className=(pct2<35?'low':''); }
  if(rebuild){ buildProfileAppearance(); buildProfileSkills(); buildProfileCompanion(); buildProfileMeta(); buildProfileRegions(); buildProfileAchievements(); }
  refreshPortraits(false);
}
function openProfile(){
  if(!player) return;
  if(typeof closeBandMenu==='function') closeBandMenu();
  renderProfile(true);
  openModal('profileModal');
}
// Test hook: profile + labelled vitals state for automated checks
window.__testProfile=function(){
  if(!player) return {ok:false, reason:'no player'};
  openProfile();
  var hpT=byId('hpText'), unT=byId('unityText');
  var profOpen=byId('profileModal') && byId('profileModal').classList.contains('open');
  return { ok:!!(profOpen && hpT && /\d+ \/ \d+/.test(hpT.textContent) && unT && /\d+ \/ \d+/.test(unT.textContent)),
    hpText:hpT?hpT.textContent:'', unityText:unT?unT.textContent:'',
    hpLabelVisible:!!(hpT && hpT.closest('.bar-label') && getComputedStyle(hpT.closest('.bar-label')).display!=='none'),
    avatar:!!_charPortraitURL, kinariPortrait:!!_kinariPortraitURL,
    skills:document.querySelectorAll('#profSkills .skill-branch').length,
    companion:!!byId('profCompanion') && byId('profCompanion').textContent.indexOf(getCompanionDef().name)>=0,
    appearanceControls:document.querySelectorAll('#profAppearance .sw, #profAppearance .seg button').length,
    sections:document.querySelectorAll('.prof-nav-btn').length,
    regionRows:document.querySelectorAll('#profRegions .region-row').length,
    achievementRows:document.querySelectorAll('#profAchievements .ach-row').length };
};
(function wireProfile(){
  // The profile's only entry point: the character picture / vitals
  // panel on the game HUD. The Unity Band menu carries no profile
  // bits at all.
  var hv=byId('hudVitals');
  if(hv){
    hv.addEventListener('click', function(){ openProfile(); });
    hv.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); openProfile(); } });
  }
  var av=byId('hudAvatarBtn');
  if(av) av.addEventListener('click', function(e){ e.stopPropagation(); openProfile(); });
})();
(function wireQuestToggle(){
  var b=byId('questToggleBtn'); if(!b) return;
  b.addEventListener('click', function(e){
    e.stopPropagation();
    if(!player) return; ensureBatch2(player);
    player.settings.questTracker = player.settings.questTracker===false ? true : false;
    saveSettings(); applySettings();
  });
})();

// ---------- INIT ----------
buildAllChoices();
refreshPreview();
refreshMenuSaveUI();
if(window.innerWidth<=900){ var ir0=byId('invRow'); if(ir0) ir0.classList.add('inv-hidden'); }


// ---- Play time + region-visit detection (throttled) ----
var progressTickT=0;
function updateProgressTick(dt){
  if(!player || !playerMesh) return;
  player.playSeconds=(player.playSeconds||0)+Math.min(dt,5);
  progressTickT-=dt; if(progressTickT>0) return; progressTickT=1.5;
  ensureProgress();
  var x=playerMesh.position.x, z=playerMesh.position.z;
  if(Math.hypot(x,z)<150){ markRegionVisited('crosshaven', true); return; }
  var r=regionAt(x,z);
  // Only count a visit when genuinely in the region's lands, not
  // merely nearest to it from a distant road.
  if(r && Math.hypot(x-r.x, z-r.z)<330) markRegionVisited(r.id, true);
}
// Test hooks: Batch 1 systems
window.__testSanctuaryTabs=function(){
  if(!player) return {ok:false, reason:'no player'};
  ensureProgress(); ensureSanctJobs();
  var homeId=draft.homeRegion, out={ok:true, tabs:{}};
  openSanctuaryDetail(homeId);
  ['overview','kinari','jobs','upgrades'].forEach(function(t){
    sanctDetailTab=t; renderSanctuaryDetail();
    var d=byId('bmSanctDetail');
    out.tabs[t]={tabBtns:d.querySelectorAll('[data-sanct-tab]').length,
      pills:d.textContent.indexOf('Residents '+residentsAt(homeId).length+' / '+sanctCapacity(homeId))>=0,
      resting:d.textContent.indexOf('Resting '+restingCount(homeId))>=0,
      jobCards:d.querySelectorAll('.job-card').length,
      statePills:d.querySelectorAll('.job-state-pill').length,
      text:d.textContent.slice(0,60)};
  });
  out.level=sanctState(homeId).level; out.capacity=sanctCapacity(homeId); out.slots=sanctSlots(homeId);
  out.ok=out.tabs.overview.tabBtns===4 && out.tabs.overview.pills && out.tabs.jobs.jobCards===4;
  sanctDetailTab='overview'; renderSanctuaryDetail();
  return out;
};
window.__testRegionalProgress=function(){
  if(!player) return {ok:false, reason:'no player'};
  ensureProgress();
  return {ok:true, visited:visitedCount(),
    regions:REGIONS.map(function(r){ return {id:r.id, visited:regionVisited(r.id), honour:honourPoints(r.id), level:honourLevel(r.id)}; }),
    crosshaven:regionVisited('crosshaven')};
};
window.__testAchievements=function(){
  if(!player) return {ok:false, reason:'no player'};
  ensureProgress();
  var unlocked=Object.keys(player.achievements.unlocked).length;
  return {ok:true, total:ACHIEVEMENTS.length, unlocked:unlocked,
    categories:['Exploration','Kinari','Story','Combat','Community','Special'].map(function(c){
      return c+':'+ACHIEVEMENTS.filter(function(a){ return a.cat===c; }).length; }),
    sample:ACHIEVEMENTS.slice(0,3).map(function(a){ return a.id+' '+achievementValue(a)+'/'+a.goal; })};
};


// ---- Player section: Appearance meta / Regions / Achievements ----
var profSection='appearance', profRegionSel=null, profAchFilter='All', profAchSel=null;
function setProfSection(name){
  profSection=name;
  document.querySelectorAll('.prof-nav-btn').forEach(function(b){ b.classList.toggle('sel', b.getAttribute('data-prof-section')===name); });
  document.querySelectorAll('.prof-section').forEach(function(pn){ pn.classList.toggle('active', pn.getAttribute('data-prof-panel')===name); });
}
(function wireProfNav(){
  document.querySelectorAll('.prof-nav-btn').forEach(function(b){
    b.addEventListener('click', function(){ setProfSection(b.getAttribute('data-prof-section')); });
  });
})();
function fmtPlayTime(secs){
  secs=Math.floor(secs||0);
  var h=Math.floor(secs/3600), m=Math.floor((secs%3600)/60), ss=secs%60;
  return h+':'+(m<10?'0':'')+m+':'+(ss<10?'0':'')+ss;
}
function buildProfileMeta(){
  var wrap=byId('profAppearanceMeta'); if(!wrap || !player) return;
  ensureProgress();
  var q=questInfo();
  var acc=ACCESSORIES.filter(function(a){ return a.id===draft.accessory; })[0];
  var gear=STARTER_GEAR.map(function(g){ return g[0]; });
  wrap.innerHTML='<div class="prof-meta-grid">'
    + '<div class="prof-meta"><span>Play Time</span><b>'+fmtPlayTime(player.playSeconds)+'</b></div>'
    + '<div class="prof-meta"><span>Location</span><b>'+currentAreaName()+'</b></div>'
    + '<div class="prof-meta wide"><span>Current Objective</span><b>'+q[0]+'</b><small>'+q[1]+'</small></div>'
    + '</div>'
    + '<div class="sanct-sec-title">Equipped</div><div class="equip-grid">'
    + ((typeof equipmentTilesHTML==='function') ? equipmentTilesHTML() : '')
    + '<div class="equip-tile"><span>🧢</span><b>Cap</b><small>Explorer cap</small></div>'
    + '<div class="equip-tile"><span>🎒</span><b>Explorer Pack</b><small>'+(gear[1]||'Ration Pack')+' · '+(gear[2]||'Field Guide')+'</small></div>'
    + '<div class="equip-tile"><span>✦</span><b>Unity Band</b><small>'+bandCount()+' / 8 segments lit</small></div>'
    + '<div class="equip-tile"><span>◆</span><b>'+(acc?acc.name:'No accessory')+'</b><small>Accessory</small></div>'
    + (player.flameCharm ? '<div class="equip-tile"><span>♨</span><b>Flame Charm</b><small>Gift of Elder Kaen</small></div>' : '')
    + '</div><p class="bm-panel-hint">Tap an equipped piece to change it in your Bag (Outfitter).</p>';
}
function buildProfileRegions(){
  var wrap=byId('profRegions'); if(!wrap || !player) return;
  ensureProgress();
  if(!profRegionSel || !regionVisited(profRegionSel)){
    var firstVisited=REGIONS.filter(function(r){ return regionVisited(r.id); })[0];
    profRegionSel=firstVisited ? firstVisited.id : draft.homeRegion;
  }
  var b4conn=(typeof regionsConnected==='function')?regionsConnected():bandCount();
  var html='<div class="sanct-sec-title">Regional Progress — '+b4conn+' / 8 regions connected</div><div class="region-list">';
  REGIONS.forEach(function(r){
    var visited=regionVisited(r.id), pts=honourPoints(r.id), lvl=honourLevel(r.id);
    var k=KINARI[r.kinari];
    html+='<button type="button" class="region-row'+(profRegionSel===r.id?' sel':'')+(visited?'':' locked')+'" data-region-row="'+r.id+'">'
      + '<span class="region-aff" style="background:'+k.css+'" aria-hidden="true">'+r.affinity.charAt(0)+'</span>'
      + '<span class="region-main"><b>'+r.name+'</b><small>'+(visited ? 'Honour Level '+lvl : 'Not yet unlocked')+'</small>'
      + '<span class="region-bar"><i style="width:'+Math.min(100,pts/10)+'%"></i></span></span>'
      + '<span class="region-pts">'+pts.toLocaleString()+' / 1,000</span><span class="region-chev" aria-hidden="true">›</span></button>';
  });
  html+='</div>';
  var sel=regionById(profRegionSel), selVisited=regionVisited(sel.id);
  html+='<div class="region-detail"><h4>'+sel.name+' — '+REGION_MOTTOS[sel.id]+'</h4>'
    + '<p>'+sel.desc+'</p>'
    + (selVisited
        ? '<p class="sr-status" style="color:#d7e4d7">Honour Level <b>'+honourLevel(sel.id)+'</b> · '+honourPoints(sel.id).toLocaleString()+' / 1,000 honour · Sanctuary '+(player.band && player.band[sel.id] ? 'attuned, Level '+sanctState(sel.id).level : 'not yet attuned')+'</p>'
        : '<p class="sr-status" style="color:var(--muted)">Not yet unlocked — travel to '+sel.name+' to open its regional progress. Its sanctuary, Kinari and people are waiting.</p>')
    + ((typeof restorationHTML==='function')?restorationHTML(sel.id):'')
    + ((typeof sigilsHTML==='function')?sigilsHTML():'')
    + '<div class="sanct-sec-title">Region Rewards</div><ul class="region-rewards">'
    + '<li>Access to '+sel.name+' Mounts</li><li>Unique Kinari Discoveries</li>'
    + '<li>Special Items &amp; Crafting Recipes</li><li>New Quests</li></ul>'
    + '<p class="hint">Rewards open as your Honour Level with '+sel.name+' grows — help its communities, bond its Kinari, attune and grow its sanctuary, and restore the natural balance.</p></div>';
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-region-row]').forEach(function(b){
    b.addEventListener('click', function(){ profRegionSel=b.getAttribute('data-region-row'); buildProfileRegions(); });
  });
}
function buildProfileAchievements(){
  var wrap=byId('profAchievements'); if(!wrap || !player) return;
  ensureProgress();
  var cats=['All','Exploration','Kinari','Story','Combat','Community','Special'];
  var unlockedCount=ACHIEVEMENTS.filter(function(a){ return player.achievements.unlocked[a.id]; }).length;
  var html='<div class="ach-summary"><b>'+unlockedCount+' / '+ACHIEVEMENTS.length+' Achievements Unlocked</b>'
    + '<div class="region-bar ach-bar"><i style="width:'+Math.round(unlockedCount/ACHIEVEMENTS.length*100)+'%"></i></div>'
    + '<span>'+Math.round(unlockedCount/ACHIEVEMENTS.length*100)+'%</span></div>';
  html+='<div class="ach-filters">'+cats.map(function(c){
    return '<button type="button" class="ach-filter'+(profAchFilter===c?' sel':'')+'" data-ach-filter="'+c+'">'+c+'</button>';
  }).join('')+'</div><div class="ach-list">';
  ACHIEVEMENTS.filter(function(a){ return profAchFilter==='All' || a.cat===profAchFilter; }).forEach(function(a){
    var date=player.achievements.unlocked[a.id];
    var val=Math.min(achievementValue(a), a.goal);
    var state=date ? '<span class="job-state-pill assigned">Unlocked '+date+'</span>'
      : (val>0 ? '<span class="ach-prog"><span class="region-bar"><i style="width:'+Math.round(val/a.goal*100)+'%"></i></span>'+val.toLocaleString()+' / '+a.goal.toLocaleString()+'</span>'
               : '<span class="job-state-pill available">🔒 Locked</span>');
    html+='<button type="button" class="ach-row'+(profAchSel===a.id?' sel':'')+(date?' done':'')+'" data-ach-row="'+a.id+'">'
      + '<span class="ach-icon" aria-hidden="true">'+a.icon+'</span>'
      + '<span class="ach-main"><b>'+a.name+'</b><small>'+a.desc+'</small></span>'+state+'</button>';
  });
  html+='</div>';
  var sel=ACHIEVEMENTS.filter(function(a){ return a.id===profAchSel; })[0];
  if(sel){
    var date2=player.achievements.unlocked[sel.id];
    html+='<div class="region-detail ach-detail"><h4>'+sel.icon+' '+sel.name+'</h4><p>'+sel.desc+'</p>'
      + '<p class="sr-status" style="color:#d7e4d7">Reward — <b>'+sel.reward+'</b></p>'
      + '<p class="sr-status" style="color:var(--muted)">'+(date2 ? 'Unlocked on '+date2+'.' : 'Progress: '+Math.min(achievementValue(sel),sel.goal).toLocaleString()+' / '+sel.goal.toLocaleString()+' · '+sel.cat)+'</p></div>';
  }
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-ach-filter]').forEach(function(b){
    b.addEventListener('click', function(){ profAchFilter=b.getAttribute('data-ach-filter'); buildProfileAchievements(); });
  });
  wrap.querySelectorAll('[data-ach-row]').forEach(function(b){
    b.addEventListener('click', function(){ profAchSel=b.getAttribute('data-ach-row'); buildProfileAchievements(); });
  });
}

/* ============================================================
   BATCH 2 (items 7-12 + equipment) — Kinari menu, Inventory,
   Quests, Journal, Settings, HUD additions, equipment.
   Phone-adapted from the parchment/navy/gold mockups in
   image-analysis/GAMEPLAY-INTERFACE-FINDINGS.md. Real-time
   combat throughout (mockup "Turn-Based"/PP ignored).
   No new point lights; saves stay backward compatible.
   ============================================================ */
function b2esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
var B2_SETTINGS_KEY='echoes-of-unity-settings-v1';
var GLOBAL_SETTING_KEYS=['quality','largeText','reduceMotion','vibration','vignette','effects','explorerModel','perfOverlay']; // device-wide; all other settings are per character
var B2_DEFAULT_SETTINGS={music:true,kinariSounds:true,attackSounds:true,interactSounds:true,masterVolume:.8,hints:true,autosaveIndicator:true,questGuidance:true,minimapRotation:true,vibration:true,damageNumbers:true,confirmLeaving:true,cameraFollow:true,cameraSensitivity:1,quality:'balanced',compass:true,questTracker:true,quickSlots:true,scanCard:true,difficulty:'normal',largeText:false,reduceMotion:false,joystickSide:'left',vignette:true,effects:'full',explorerModel:'ours',perfOverlay:false};
function b2Settings(){ if(player){ ensureBatch2(player); return player.settings; } try{ var s=JSON.parse(localStorage.getItem(B2_SETTINGS_KEY)); if(s) return Object.assign({},B2_DEFAULT_SETTINGS,s); }catch(e){} return Object.assign({},B2_DEFAULT_SETTINGS); }
function ensureBatch2(p){
  if(!p) return p;
  var _itemsFresh=!p.items || typeof p.items!=='object';
  if(_itemsFresh) p.items={};
  ['sweetbloom','trailTreat','healingSalve','unityTonic','emberShardItem'].forEach(function(id){ if(typeof p.items[id]!=='number') p.items[id]=0; });
  if(!Array.isArray(p.equipmentOwned)) p.equipmentOwned=[];
  if(!p.equipment || typeof p.equipment!=='object') p.equipment={};
  ['top','trousers','boots','gloves'].forEach(function(slot){
    var starter='starter-'+slot;
    if(p.equipmentOwned.indexOf(starter)<0) p.equipmentOwned.push(starter);
    if(!p.equipment[slot] || p.equipmentOwned.indexOf(p.equipment[slot])<0) p.equipment[slot]=starter;
  });
  if(!Array.isArray(p.favourites)) p.favourites=[];
  if(p.trackedQuest===undefined) p.trackedQuest=null;
  if(typeof p.journalNotes!=='string') p.journalNotes='';
  if(!p.metNpcs || typeof p.metNpcs!=='object') p.metNpcs={};
  if(!p.bondActivities || typeof p.bondActivities!=='object') p.bondActivities={};
  var stored=null; try{ stored=JSON.parse(localStorage.getItem(B2_SETTINGS_KEY)); }catch(e){}
  // V2.1.0 settings scope: quality and accessibility are GLOBAL (this
  // device, shared by every character); gameplay settings are PER
  // CHARACTER (saved in each slot). Global values win for their keys.
  p.settings=Object.assign({},B2_DEFAULT_SETTINGS,stored||{},p.settings||{});
  if(stored){ GLOBAL_SETTING_KEYS.forEach(function(k){ if(stored[k]!==undefined) p.settings[k]=stored[k]; }); }
  // Backfill: a returning explorer already carries trail treats.
  if(_itemsFresh){ p.items.trailTreat=3; p.items.sweetbloom=2; p.items.healingSalve=1; } // starter pack, once — saved counts (even zero) never re-grant
  return p;
}
function saveSettings(){ if(!player) return; try{ var g={}; GLOBAL_SETTING_KEYS.forEach(function(k){ g[k]=player.settings[k]; }); localStorage.setItem(B2_SETTINGS_KEY,JSON.stringify(g)); }catch(e){} if(typeof saveGame==='function') saveGame(false); }

/* ---------- Equipment catalogue ---------- */
var EQUIPMENT=[
 {id:'starter-top',slot:'top',name:'Explorer Tunic',icon:'👕',price:0,color:null,desc:'Your starting tunic, in the colour you chose.',effects:{}},
 {id:'starter-trousers',slot:'trousers',name:'Trail Trousers',icon:'👖',price:0,color:0x3f342a,desc:'Hard-wearing trail trousers.',effects:{}},
 {id:'starter-boots',slot:'boots',name:'Traveller Boots',icon:'🥾',price:0,color:0x8a5f36,desc:'Road-worn and ready.',effects:{}},
 {id:'starter-gloves',slot:'gloves',name:'Bare Hands',icon:'🧤',price:0,color:null,desc:'No gloves yet — the Outfitter can help.',effects:{}},
 {id:'verdant-top',slot:'top',name:'Verdant Ranger Top',icon:'🌿',price:60,color:0x2e6b4f,desc:'Greenhollow weave, light and tough.',effects:{def:1,maxHp:5}},
 {id:'ember-top',slot:'top',name:'Emberguard Coat',icon:'🔥',price:140,color:0x7a2e2e,desc:'Ash-proof Embercrag coat.',effects:{def:2,maxHp:10}},
 {id:'azure-top',slot:'top',name:'Tidewoven Jacket',icon:'🌊',price:110,color:0x2e5f8a,desc:'Salt-air jacket from Azure Reach.',effects:{maxUnity:10,def:1}},
 {id:'stone-trousers',slot:'trousers',name:'Stonefall Work Trousers',icon:'🪨',price:70,color:0x5c5348,desc:'Quarry-tough, knee-padded.',effects:{def:1,maxHp:5}},
 {id:'swift-trousers',slot:'trousers',name:'Gale Runner Leggings',icon:'💨',price:120,color:0x4a6b8a,desc:'Skyridge-light, made for long roads.',effects:{spd:2}},
 {id:'swift-boots',slot:'boots',name:'Swiftwind Boots',icon:'👢',price:90,color:0x6b4a8a,desc:'Light boots that eat up the road.',effects:{spd:2}},
 {id:'sturdy-boots',slot:'boots',name:'Summit Boots',icon:'🥾',price:130,color:0x4a3220,desc:'Frostmere summit boots, deeply treaded.',effects:{def:1,spd:1,maxHp:5}},
 {id:'gather-gloves',slot:'gloves',name:'Forager Gloves',icon:'🧤',price:55,color:0x7a5c2e,desc:'Gathering sometimes finds a little extra (+gather yield).',effects:{gather:3}},
 {id:'bond-gloves',slot:'gloves',name:'Bondkeeper Gloves',icon:'🤲',price:100,color:0x8a6a2a,desc:'Soft gloves Kinari trust; Unity runs deeper.',effects:{maxUnity:10,atk:1}}
];
function equipmentDef(id){ return EQUIPMENT.filter(function(e){ return e.id===id; })[0]||null; }
function equipmentEffectsText(def){ var parts=[]; var fx=def.effects||{}; if(fx.atk)parts.push('+'+fx.atk+' Attack'); if(fx.def)parts.push('+'+fx.def+' Defence'); if(fx.spd)parts.push('+'+fx.spd+' Speed'); if(fx.maxHp)parts.push('+'+fx.maxHp+' Health'); if(fx.maxUnity)parts.push('+'+fx.maxUnity+' Unity'); if(fx.gather)parts.push('Gather yield chance'); return parts.length?parts.join(' · '):'No stat change'; }
function applyEquipmentDelta(oldDef,newDef){
  if(!player) return;
  ['atk','def','spd','maxHp','maxUnity'].forEach(function(k){
    var d=((newDef&&newDef.effects[k])||0)-((oldDef&&oldDef.effects[k])||0);
    if(d){ player[k]+=d; }
  });
  player.hp=Math.max(1,Math.min(player.hp,player.maxHp));
  player.unity=Math.max(0,Math.min(player.unity,player.maxUnity));
}
function equipmentGatherBonus(){ if(!player) return 0; ensureBatch2(player); var g=equipmentDef(player.equipment.gloves); return (g&&g.effects.gather)||0; }
function equipItem(id){
  if(!player) return false; ensureBatch2(player);
  var def=equipmentDef(id); if(!def) return false;
  if(player.equipmentOwned.indexOf(id)<0){ toast('You do not own '+def.name+' yet — buy it from the Outfitter in your Bag.'); return false; }
  var old=equipmentDef(player.equipment[def.slot]);
  if(old && old.id===id) return true;
  player.equipment[def.slot]=id;
  applyEquipmentDelta(old,def);
  _charPortraitSig='__changed__';
  if(typeof refreshPlayerMeshInWorld==='function') refreshPlayerMeshInWorld();
  if(typeof refreshPortraits==='function') refreshPortraits(true);
  toast('Equipped '+def.name+' ('+equipmentEffectsText(def)+').',2600); tone(660,.15);
  saveGame(false); updateHUD(); renderBatch2Panels(true);
  if(typeof renderProfile==='function' && byId('profileModal') && byId('profileModal').classList.contains('open')) renderProfile(true);
  return true;
}
function buyEquipment(id){
  if(!player) return false; ensureBatch2(player);
  var def=equipmentDef(id); if(!def) return false;
  if(player.equipmentOwned.indexOf(id)>=0){ return equipItem(id); }
  if(player.gold<def.price){ toast(def.name+' costs '+def.price+' coins — you have '+player.gold+'. Quests, bonding and sanctuary jobs earn coins.'); return false; }
  player.gold-=def.price; player.equipmentOwned.push(id);
  toast('Bought '+def.name+' for '+def.price+' coins.',2800); tone(760,.2);
  equipItem(id); updateHUD();
  return true;
}
function playerHumanoidOpts(){
  var o={face:draft.face,height:draft.height,build:draft.build,gender:draft.gender||'boy',player:true};
  if(player){ ensureBatch2(player);
    var tr=equipmentDef(player.equipment.trousers), bo=equipmentDef(player.equipment.boots), gl=equipmentDef(player.equipment.gloves);
    if(tr&&tr.color!=null)o.trouserColor=tr.color;
    if(bo&&bo.color!=null)o.bootColor=bo.color;
    if(gl&&gl.color!=null)o.gloveColor=gl.color;
  }
  return o;
}
function playerTunicHex(){ var c=equippedTopColor(); return c!=null?c:new THREE.Color(draft.tunic).getHex(); }
function equippedTopColor(){ if(!player) return null; ensureBatch2(player); var t=equipmentDef(player.equipment.top); return (t&&t.color!=null)?t.color:null; }
function equipmentTilesHTML(){
  if(!player) return ''; ensureBatch2(player);
  return ['top','trousers','boots','gloves'].map(function(slot){
    var def=equipmentDef(player.equipment[slot]);
    return '<button type="button" class="equip-tile equip-btn" data-equip-slot="'+slot+'"><span>'+(def?def.icon:'◆')+'</span><b>'+b2esc(def?def.name:'None')+'</b><small>'+slot.charAt(0).toUpperCase()+slot.slice(1)+' · '+b2esc(def?equipmentEffectsText(def):'')+'</small></button>';
  }).join('');
}

/* ---------- Inventory data ---------- */
var ITEM_CATS=['All','Key Items','Consumables','Kinari Items','Materials','Crafting','Tools','Quest Items','Valuables','Equipment'];
function inventoryEntries(){
  if(!player) return []; ensureBatch2(player);
  var list=[
   {id:'coins',icon:'◉',name:'Coins',cat:'Valuables',count:player.gold,desc:'Coin of the realm, earned from quests, bonding and sanctuary work. Spend at the Outfitter and on healing.',key:true},
   {id:'essence',icon:'✦',name:'Essence',cat:'Crafting',count:player.essence,desc:'Affinity essence gathered from the land and shades. Fuels sanctuary upgrades and care-bonding.',key:false},
   {id:'wood',icon:'🪵',name:'Wood',cat:'Materials',count:player.wood,desc:'Timber from gold-ringed oaks.',key:false},
   {id:'stone',icon:'🪨',name:'Stone',cat:'Materials',count:player.stone,desc:'Stone from gold-ringed field rocks.',key:false},
   {id:'sweetbloom',icon:'🍓',name:'Sweetbloom Berry',cat:'Consumables',count:player.items.sweetbloom,desc:'Restores 50 Health. Loved by many Kinari; grows in warmer regions, particularly Embercrag.',use:'heal50'},
   {id:'healingSalve',icon:'🧴',name:'Healing Salve',cat:'Consumables',count:player.items.healingSalve,desc:'Restores 30 Health without spending Unity.',use:'heal30'},
   {id:'unityTonic',icon:'🧪',name:'Unity Tonic',cat:'Consumables',count:player.items.unityTonic,desc:'Restores 25 Unity.',use:'unity25'},
   {id:'trailTreat',icon:'🍪',name:'Trail Treats',cat:'Kinari Items',count:player.items.trailTreat,desc:'Feed your active companion: restores 20 Kinari Health and grows your bond.',use:'feed'},
   {id:'rationPack',icon:'🎒',name:'Ration Pack',cat:'Tools',count:1,desc:'Explorer starter gear: trail food and basics for the long roads.',key:true},
   {id:'fieldGuide',icon:'📖',name:'Field Guide',cat:'Tools',count:1,desc:'Notes on regions and Kinari — the heart of your Journal.',key:true},
   {id:'unityBand',icon:'✦',name:'Unity Band',cat:'Key Items',count:1,desc:'Eight segments, one per region. Attune sanctuaries to light them: '+bandCount()+'/8 lit.',key:true}
  ];
  if(player.quest>=3&&player.quest<=5||player.shards>0) list.push({id:'emberShards',icon:'◆',name:'Ember Shards',cat:'Quest Items',count:player.shards,desc:'Warm shards of the Ashen Plateau heart-fire, for Elder Kaen.',key:true});
  if(player.flameCharm) list.push({id:'flameCharm',icon:'♨',name:'Flame Charm',cat:'Key Items',count:1,desc:'Forged in the first fire Elder Kaen ever lit. Embercrag stands with you.',key:true});
  EQUIPMENT.forEach(function(def){
    if(player.equipmentOwned.indexOf(def.id)>=0) list.push({id:'equip:'+def.id,icon:def.icon,name:def.name,cat:'Equipment',count:1,desc:def.desc+' '+equipmentEffectsText(def)+'.',equipId:def.id,equipped:player.equipment[def.slot]===def.id,key:false});
  });
  if(typeof batch5InventoryEntries==='function') list=list.concat(batch5InventoryEntries());
  return list.filter(function(e){ return e.count>0||e.cat==='Equipment'; });
}
function useItem(id){
  if(!player) return false; ensureBatch2(player);
  var entry=inventoryEntries().filter(function(e){ return e.id===id; })[0];
  if(!entry||!entry.use){ toast('That cannot be used from the Bag.'); return false; }
  if(entry.count<=0){ toast('You have no '+entry.name+' left.'); return false; }
  if(entry.use==='heal50'||entry.use==='heal30'){
    if(player.hp>=player.maxHp){ toast('You are already at full health.'); return false; }
    player.hp=Math.min(player.maxHp,player.hp+(entry.use==='heal50'?50:30));
  } else if(entry.use==='unity25'){
    if(player.unity>=player.maxUnity){ toast('Your Unity is already full.'); return false; }
    player.unity=Math.min(player.maxUnity,player.unity+25);
  } else if(entry.use==='crop'){
    var act2=getActiveInstance(); if(!act2){ toast('No active companion to share it with.'); return false; }
    act2.hp=Math.min(act2.maxHp,act2.hp+15); player.hp=Math.min(player.maxHp,player.hp+10); gainBondXP(act2,6);
    toast('You share the '+entry.name+' with '+getCompanionDef().name+'. +10 Health, +15 Kinari Health, bond grows.',3000);
  } else if(entry.use==='feed'){
    var act=getActiveInstance(); if(!act){ toast('No active companion to feed.'); return false; }
    act.hp=Math.min(act.maxHp,act.hp+20); gainBondXP(act,8);
    toast(getCompanionDef().name+' munches happily. +20 Kinari Health, bond grows.',3000);
  }
  player.items[id]--; tone(620,.18);
  if(entry.use!=='feed') toast('Used '+entry.name+'.',2200);
  updateHUD(); renderBatch2Panels(true); renderQuickSlots();
  return true;
}
function discardItem(id){
  if(!player) return false; ensureBatch2(player);
  var entry=inventoryEntries().filter(function(e){ return e.id===id; })[0];
  if(!entry) return false;
  if(entry.key){ toast(entry.name+' is a key item and cannot be discarded.'); return false; }
  if(entry.equipId){ toast('Equipment is kept — equip a different piece instead.'); return false; }
  if(player.settings.confirmLeaving!==false && !confirm('Discard one '+entry.name+'?')) return false;
  if(id==='wood')player.wood=Math.max(0,player.wood-1);
  else if(id==='stone')player.stone=Math.max(0,player.stone-1);
  else if(id==='essence')player.essence=Math.max(0,player.essence-1);
  else if(player.items[id]>0)player.items[id]--;
  toast('Discarded one '+entry.name+'.',1800);
  updateHUD(); renderBatch2Panels(true); renderQuickSlots();
  return true;
}

/* ---------- Quests (data-driven for Batch 5) ---------- */
function questDefs(){
  if(!player) return [];
  var q=player.quest, home=regionById(draft.homeRegion);
  var main=[
   {id:'provisions',kind:'Main',title:'Homeland — Provisions',loc:home.name,status:q===0?'active':(q>0?'completed':'locked'),
    desc:'Shore up your homeland before walking the long roads.',objectives:[{t:'Gather Wood',n:Math.min(3,player.gathered.wood),of:3},{t:'Gather Stone',n:Math.min(2,player.gathered.stone),of:2}],
    rewards:'Honour in '+home.name,target:null,related:[draft.homeRegion]},
   {id:'shades',kind:'Main',title:'Homeland — Shades on the Trail',loc:home.name,status:q===1?'active':(q>1?'completed':'locked'),
    desc:'Hollow shades trouble the trail. Three moves, three cooldowns — real-time, always.',
    objectives:[{t:'Defeat Hollow shades',n:Math.min(2,player.kills),of:2}],rewards:'Honour in '+home.name,target:null,related:[draft.homeRegion]},
   {id:'crosshaven',kind:'Main',title:'The Road to Crosshaven',loc:'Crosshaven',status:q===2?'active':(q>2?'completed':'locked'),
    desc:'Follow the east road to Crosshaven, heart of the continent, and speak with the Keeper.',
    objectives:[{t:'Speak with the Crosshaven Keeper',n:q>2?1:0,of:1}],rewards:'30 Coins · 30 XP',target:{x:15,z:18,label:'Crosshaven Keeper'},related:[]},
   {id:'rekindle',kind:'Main',title:'Rekindle the Ember',loc:'Embercrag',status:(q>=3&&q<=5)?'active':(q>5?'completed':'locked'),
    desc:'Elder Kaen guards a sanctuary gone dark at the Ashen Plateau. Find 3 Ember Shards and restore the heart-fire.',
    objectives:[{t:'Speak to Elder Kaen at Ashen Plateau',n:q>=4?1:0,of:1},{t:'Find Ember Shards',n:Math.min(3,player.shards),of:3},{t:'Report back to Elder Kaen',n:q>5?1:0,of:1}],
    rewards:'120 Coins · 80 XP · Flame Charm · Ember segment lit',target:{x:regionById('embercrag').x+9,z:regionById('embercrag').z+30,label:'Elder Kaen'},related:['embercrag'],quote:'“The heart-fire died when Severance broke our sanctuary.” — Elder Kaen'},
   {id:'reconnecting',kind:'Main',title:'The Reconnecting',loc:'Continent 1',status:q>=6?(bandCount()>=8?'completed':'active'):'locked',
    desc:'Attune all eight sanctuaries and light every Unity Band segment. Connection does not mean becoming the same.',
    objectives:[{t:'Sanctuaries attuned',n:bandCount(),of:8}],rewards:'Unity restored, region by region',target:null,related:REGIONS.map(function(r){return r.id;})}
  ];
  var bonds=getCollection().length, scans=codexCount();
  var side=[
   {id:'side-bond',kind:'Side',title:'A New Friend',loc:'The roads',status:bonds>1?'completed':'active',
    desc:'Scan a wild Kinari, learn its behaviour, and bond by care, challenge or help — never by combat alone.',
    objectives:[{t:'Bond a wild Kinari',n:bonds>1?1:0,of:1}],rewards:'10 Coins per bond · Honour',target:null,related:[]},
   {id:'side-jobs',kind:'Side',title:'A Helping Hand',loc:'Sanctuaries',status:((player.stats&&player.stats.jobs)||0)>=3?'completed':'active',
    desc:'Put sanctuary residents to work — Garden, Forge, Gathering and Rest. Three jobs a day.',
    objectives:[{t:'Sanctuary jobs completed',n:Math.min(3,(player.stats&&player.stats.jobs)||0),of:3}],rewards:'Coins · Essence · produce',target:null,related:[]}
  ];
  var b5q=(typeof batch5QuestDefs==='function')?batch5QuestDefs():[];
  var b6q=(typeof batch6QuestDefs==='function')?batch6QuestDefs():[];
  return main.concat(b5q).concat(b6q).concat(side);
}
function trackedQuestDef(){ var defs=questDefs(); var t=player&&player.trackedQuest; var d=defs.filter(function(x){ return x.id===t&&x.status==='active'; })[0]; return d||defs.filter(function(x){ return x.kind==='Main'&&x.status==='active'; })[0]||defs.filter(function(x){ return x.status==='active'; })[0]||null; }
function trackedQuestCard(){
  if(!player) return null;
  var d=trackedQuestDef(); if(!d) return null;
  if(d.kind==='Main' && (!player.trackedQuest || player.trackedQuest===d.id)) return null; // questInfo() wording for main chain
  var obj=d.objectives.map(function(o){ return o.t+' '+o.n+'/'+o.of; }).join(' · ');
  return [d.title,d.desc+' '+obj];
}
function questTargetDist(d){
  if(!d||!d.target||!playerMesh) return null;
  return Math.round(Math.hypot(d.target.x-playerMesh.position.x,d.target.z-playerMesh.position.z));
}

/* ---------- Kinari species data (starter lines; Batch 3 extends) ---------- */
var STARTER_LINES={leafkit:['Leafkit','Bramblefox','Grovecrest'],cinderpup:['Cinderpup','Ashrunner','Hearthfang'],ripplekin:['Ripplekin','Streamskip','Tidestrider'],rumblecalf:['Rumblecalf','Stormbrow','Thundercrest'],cragkid:['Cragkid','Ridgehorn','Summitram'],flurrynx:['Flurrynx','Rimepounce','Borealynx'],breezebeak:['Breezebeak','Crestwing','Aeralon'],mirekip:['Mirekip','Bogstride','Mirehaven']};
function kinariTemperament(speciesId){
  var info=WILD_INFO[speciesId]; var approach=info?info.approach:'care';
  return approach==='challenge'?'Bold':(approach==='help'?'Calm':'Gentle');
}
function kinariSize(speciesId){ var k=KINARI[speciesId]; return k&&k.hp>=14?'Large':(k&&k.spd>=3?'Small':'Medium'); }
function bondPotential(speciesId){ var k=KINARI[speciesId]; var n=3+((k&&k.unity)?1:0)+((k&&k.gather)?1:0); return '●'.repeat(Math.min(5,n))+'○'.repeat(Math.max(0,5-n)); }
function kinariStats(inst){
  var k=KINARI[inst.species], bl=inst.bondLevel||1;
  return {hp:Math.ceil(inst.hp)+'/'+inst.maxHp,atk:player.atk+(k.atk||0)+bl,def:player.def+(k.def||0),spd:player.spd+(k.spd||0),unity:player.maxUnity+(k.unity||0)};
}

/* ---------- Panel renderers ---------- */
var b2UI={kinSort:'bond',kinFilter:'all',kinSel:null,kinTab:'summary',invCat:'All',invSort:'type',invSel:null,questTab:'All',questSel:null,journalSec:'Story',settingsCat:'Gameplay'};
var b2Sigs={};
function activeBandPanel(){ var el=document.querySelector('#bandMenuSheet .bm-panel.active'); return el?el.getAttribute('data-bmpanel'):null; }
function renderBatch2Panels(force){
  if(!player) return; ensureBatch2(player);
  var panel=activeBandPanel();
  var jobs={kinari:renderKinariMenu,bag:renderInventory,quest:renderQuests,journal:renderJournal,help:renderSettings,dex:renderDex,trials:renderTrialsPanel};
  if(jobs[panel]) jobs[panel](!!force);
}
function b2Sig(key,obj){ var s=JSON.stringify(obj); if(b2Sigs[key]===s) return false; b2Sigs[key]=s; return true; }

function renderKinariMenu(force){
  var wrap=byId('bmKinariMenu'); if(!wrap||!player) return;
  ensureCollection();
  var coll=getCollection().slice();
  var sig=[coll.map(function(i){return i.id+i.species+i.bondLevel+Math.ceil(i.hp)+Math.floor(i.exp||0)+(i.heldItem||'');}).join(','),player.activeKinariId,b2UI.kinSort,b2UI.kinFilter,b2UI.kinSel,b2UI.kinTab,player.gold,player.essence,JSON.stringify(player.bondActivities),player.items.trailTreat];
  if(!force&&!b2Sig('kin',sig)) return; b2Sigs.kin=JSON.stringify(sig);
  var capacity=24;
  var filtered=coll.filter(function(inst){
    if(b2UI.kinFilter==='all') return true;
    var k=KINARI[inst.species];
    return k.element===b2UI.kinFilter||inst.originRegion===b2UI.kinFilter||inst.homeRegion===b2UI.kinFilter;
  });
  filtered.sort(function(a,b){
    if(b2UI.kinSort==='name') return KINARI[a.species].name<KINARI[b.species].name?-1:1;
    if(b2UI.kinSort==='level') return (b.bondLevel||1)-(a.bondLevel||1);
    return ((b.bondLevel||1)*50+(b.bondXP||0))-((a.bondLevel||1)*50+(a.bondXP||0));
  });
  var affinities=['all'].concat(REGIONS.map(function(r){return r.affinity;}));
  var html='<div class="b2-head"><b>Your Kinari '+coll.length+' / '+capacity+'</b><span>Collection capacity</span></div>'
    +'<div class="b2-controls"><label>Sort <select id="kinSort"><option value="bond">Bond</option><option value="level">Level</option><option value="name">Name</option></select></label>'
    +'<label>Filter <select id="kinFilter">'+affinities.map(function(a){return '<option value="'+a+'">'+(a==='all'?'All affinities':a)+'</option>';}).join('')+'</select></label></div>'
    +'<div class="kin-grid">';
  filtered.forEach(function(inst){
    var k=KINARI[inst.species], purl=kinariPortraitURLFor(inst.species);
    var status=inst.id===player.activeKinariId?'✦ Active':(isKinariWorking(inst.id)?'🔨 Working':(kinariRecovering(inst)?'🌙 Recovering':'At sanctuary'));
    html+='<button type="button" class="kin-card'+(b2UI.kinSel===inst.id?' sel':'')+'" data-kin-sel="'+inst.id+'">'
      +(purl?'<img src="'+purl+'" alt="">':'<span class="kin-fallback" style="color:'+k.css+'">'+k.name.charAt(0)+'</span>')
      +'<b style="color:'+k.css+'">'+k.name+'</b><small>Bond Lv '+(inst.bondLevel||1)+' · '+k.element+'</small><small>'+status+' · HP '+Math.ceil(inst.hp)+'/'+inst.maxHp+'</small></button>';
  });
  if(coll.length<capacity) html+='<div class="kin-card empty"><span>＋</span><b>Empty Slot</b><small>Bond wild Kinari on the roads</small></div>';
  // Locked silhouettes: undiscovered starter-line evolutions (Batch 3 roster)
  var locked=[];
  Object.keys(EVOLUTION_LINES).forEach(function(base){
    var line=EVOLUTION_LINES[base];
    line.slice(1).forEach(function(id){
      var owned=coll.some(function(i){return i.species===id;});
      var known=owned||(player.codex&&(player.codex[id]||player.codex[base]));
      if(!owned) locked.push({name:known?KINARI[id].name:'???',known:!!known,base:base,id:id});
    });
  });
  locked.slice(0,8).forEach(function(l){
    html+='<div class="kin-card locked"><span class="kin-silhouette">?</span><b>'+l.name+'</b><small>'+(l.known?'Resonance Shift form of '+KINARI[l.base].name:'Undiscovered form')+'</small></div>';
  });
  html+='</div>';
  var sel=filtered.filter(function(i){return i.id===b2UI.kinSel;})[0]||filtered[0]||coll[0];
  if(sel) html+=kinariDetailHTML(sel);
  wrap.innerHTML=html;
  var ss=byId('kinSort'); if(ss){ ss.value=b2UI.kinSort; ss.addEventListener('change',function(){ b2UI.kinSort=ss.value; renderKinariMenu(true); }); }
  var sf=byId('kinFilter'); if(sf){ sf.value=b2UI.kinFilter; sf.addEventListener('change',function(){ b2UI.kinFilter=sf.value; renderKinariMenu(true); }); }
  wrap.querySelectorAll('[data-kin-sel]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.kinSel=b.getAttribute('data-kin-sel'); renderKinariMenu(true); }); });
  wireKinariDetail(wrap,sel);
}
function kinariDetailHTML(inst){
  var k=KINARI[inst.species], st=kinariStats(inst);
  var home=(inst.homeRegion==='crosshaven')?'Crosshaven Great':regionById(inst.homeRegion||draft.homeRegion).name;
  var origin=inst.originRegion?regionById(inst.originRegion).name:home;
  var hearts='♥'.repeat(Math.min(5,inst.bondLevel||1))+'♡'.repeat(Math.max(0,5-(inst.bondLevel||1)));
  var tabs=['summary','moves','bond'].map(function(t){ return '<button type="button" class="b2-tab'+(b2UI.kinTab===t?' sel':'')+'" data-kin-tab="'+t+'">'+t.charAt(0).toUpperCase()+t.slice(1)+'</button>'; }).join('');
  var body='';
  if(b2UI.kinTab==='moves'){
    body='<div class="b2-move"><b>⚔ Strike</b><span>Cooldown 0.5s · Damage ~'+player.atk+'–'+(player.atk+4)+'</span></div>'
      +'<div class="b2-move"><b>◈ '+k.skill+'</b><span>Cooldown 5s · Damage ~'+Math.round(player.atk*1.8)+' · Kinari Skill (Q)</span></div>'
      +'<div class="b2-move"><b>✦ '+k.surge+'</b><span>Cooldown 11s · Costs 25 Unity · Damage ~'+Math.round(player.atk*2.6)+' to nearby shades (F)</span></div>'
      +'<p class="bm-panel-hint">Real-time moves with independent cooldowns — no PP, no turns.</p>';
  } else if(b2UI.kinTab==='bond'){
    var acts=player.bondActivities[inst.id]||{};
    body='<p><b>Bond Level '+(inst.bondLevel||1)+'</b> '+hearts+'</p>'
      +'<div class="b2-bar"><i style="width:'+Math.min(100,(inst.bondXP||0)/50*100)+'%"></i></div><small>'+(inst.bondXP||0)+' / 50 bond XP to next level</small>'
      +'<p class="bm-panel-hint">Bond needs: food, attention and travelling together.</p>'
      +batch3BondHTML(inst)
      +'<div class="b2-actions"><button type="button" class="btn" data-bond-act="pet">🤲 Pet</button>'
      +'<button type="button" class="btn" data-bond-act="feed">🍪 Feed ('+player.items.trailTreat+' treats)</button>'
      +'<button type="button" class="btn" data-bond-act="play">🎾 Play</button>'
      +'<button type="button" class="btn" data-bond-act="rest">🌙 Rest</button></div>'
      +'<small>Today: pet '+(acts.pet||0)+' · feed '+(acts.feed||0)+' · play '+(acts.play||0)+' · rest '+(acts.rest||0)+'</small>';
  } else {
    body='<p>'+b2esc(k.desc)+'</p><div class="b2-stats">'
      +'<span>Affinity<b style="color:'+k.css+'">'+k.element+'</b></span><span>Home region<b>'+home+'</b></span>'
      +'<span>Met at<b>'+b2esc(inst.metAt||origin)+'</b></span><span>Bond<b>'+hearts+' Lv '+(inst.bondLevel||1)+'</b></span>'
      +'<span>Health<b>'+st.hp+'</b></span><span>Attack<b>'+st.atk+'</b></span><span>Defence<b>'+st.def+'</b></span><span>Speed<b>'+st.spd+'</b></span>'
      +'<span>Temperament<b>'+kinariTemperament(inst.species)+'</b></span><span>Size<b>'+kinariSize(inst.species)+'</b></span>'
      +'<span>Ability<b>'+b2esc(k.bond||k.skill)+'</b></span><span>Held item<b>'+b2esc(inst.heldItem||'None')+'</b></span></div>'
      +'<div class="b2-actions"><button type="button" class="btn" data-held="trailTreat">Hold Trail Treat</button><button type="button" class="btn" data-held="">Clear held item</button></div>';
  }
  var working=isKinariWorking(inst.id), recovering=kinariRecovering(inst), active=inst.id===player.activeKinariId;
  return '<div class="b2-detail"><h4 style="color:'+k.css+'">'+k.name+' <small>· '+k.species+'</small></h4>'
    +'<div class="b2-tabs">'+tabs+'</div>'+body
    +'<div class="b2-actions">'
    +(active?'<button type="button" class="btn primary" disabled>✦ Active companion</button>':'<button type="button" class="btn primary" data-kin-act="active">'+(working?'🔨 Working':recovering?'🌙 Recovering':'Make Active')+'</button>')
    +'<button type="button" class="btn" data-kin-act="heal">✚ Heal — '+HEAL_COST+' coins</button>'
    +'<button type="button" class="btn" data-kin-act="transfer">'+(inst.starter?'First Bond — Kept':'Transfer')+'</button>'
    +'</div></div>';
}
function wireKinariDetail(wrap,sel){
  if(!sel) return;
  wrap.querySelectorAll('[data-kin-tab]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.kinTab=b.getAttribute('data-kin-tab'); renderKinariMenu(true); }); });
  wrap.querySelectorAll('[data-kin-act]').forEach(function(b){ b.addEventListener('click',function(){
    var act=b.getAttribute('data-kin-act');
    if(act==='active') setActiveCompanion(sel.id);
    else if(act==='heal') healInstance(sel.id);
    else if(act==='transfer') askTransfer(sel.id);
    renderKinariMenu(true);
  }); });
  wrap.querySelectorAll('[data-held]').forEach(function(b){ b.addEventListener('click',function(){
    var v=b.getAttribute('data-held');
    sel.heldItem=v? 'Trail Treat' : null;
    toast(v?KINARI[sel.species].name+' now holds a Trail Treat.':'Held item cleared.',2000);
    saveGame(false); renderKinariMenu(true);
  }); });
  wrap.querySelectorAll('[data-bond-act]').forEach(function(b){ b.addEventListener('click',function(){
    var act=b.getAttribute('data-bond-act');
    if(act==='feed'){ feedCompanionInstance(sel); renderKinariMenu(true); return; } /* V2.6.7: shared with Profile > Companion */
    if(!player.bondActivities[sel.id]) player.bondActivities[sel.id]={};
    var rec=player.bondActivities[sel.id];
    if(act==='rest'){ sel.hp=Math.min(sel.maxHp,sel.hp+10); gainBondXP(sel,3); }
    else gainBondXP(sel,act==='play'?6:4);
    rec[act]=(rec[act]||0)+1; applyBondActivity(sel,act);
    triggerCharAction('bond'); tone(840,.18);
    toast(KINARI[sel.species].name+' — '+act+' done. Bond grows.',2200);
    updateHUD(); renderKinariMenu(true);
  }); });
  /* Evolve/Mount buttons: handled by the delegated listener below batch3BondHTML,
     which also covers the Profile > Companion copy of the same buttons. */
}

function renderInventory(force){
  var wrap=byId('bmInventory'); if(!wrap||!player) return;
  var entries=inventoryEntries();
  var sig=[entries.map(function(e){return e.id+e.count+(e.equipped?'E':'');}).join(','),b2UI.invCat,b2UI.invSort,b2UI.invSel,player.gold,player.favourites.join(',')];
  if(!force&&!b2Sig('inv',sig)) return; b2Sigs.inv=JSON.stringify(sig);
  var favs=player.favourites;
  var shown=entries.filter(function(e){ return b2UI.invCat==='All'||e.cat===b2UI.invCat; });
  shown.sort(function(a,b){
    var fa=favs.indexOf(a.id)>=0?0:1, fb=favs.indexOf(b.id)>=0?0:1;
    if(fa!==fb) return fa-fb;
    if(b2UI.invSort==='name') return a.name<b.name?-1:1;
    if(b2UI.invSort==='count') return b.count-a.count;
    return a.cat===b.cat?(a.name<b.name?-1:1):(a.cat<b.cat?-1:1);
  });
  var html='<div class="b2-head"><b>Bag</b><span>◉ '+player.gold+' coins · ★ favourites pinned first</span></div>'
    +'<div class="inv-cats">'+ITEM_CATS.map(function(c){ return '<button type="button" class="b2-chip'+(b2UI.invCat===c?' sel':'')+'" data-inv-cat="'+c+'">'+c+'</button>'; }).join('')+'</div>'
    +'<div class="b2-controls"><label>Sort <select id="invSort"><option value="type">Type</option><option value="name">Name</option><option value="count">Count</option></select></label></div>'
    +'<div class="inv-grid">';
  if(!shown.length) html+='<p class="bm-panel-hint">Nothing in this category yet.</p>';
  shown.forEach(function(e){
    html+='<button type="button" class="inv-card'+(b2UI.invSel===e.id?' sel':'')+'" data-inv-sel="'+e.id+'"><span class="inv-icon">'+e.icon+'</span><b>'+b2esc(e.name)+'</b><small>'+e.cat+' · ×'+e.count+(favs.indexOf(e.id)>=0?' · ★':'')+(e.equipped?' · Equipped':'')+'</small></button>';
  });
  html+='</div>';
  var sel=entries.filter(function(e){return e.id===b2UI.invSel;})[0]||shown[0];
  if(sel){
    var isFav=favs.indexOf(sel.id)>=0;
    html+='<div class="b2-detail"><h4>'+sel.icon+' '+b2esc(sel.name)+' <small>· '+sel.cat+' · Owned: '+sel.count+'</small></h4><p>'+b2esc(sel.desc)+'</p><div class="b2-actions">'
      +(sel.use?'<button type="button" class="btn primary" data-inv-use="'+sel.id+'">Use</button>':'')
      +(sel.equipId?'<button type="button" class="btn primary" data-inv-equip="'+sel.equipId+'">'+(sel.equipped?'Equipped':'Equip')+'</button>':'')
      +'<button type="button" class="btn" data-inv-fav="'+sel.id+'">'+(isFav?'★ Favourited':'☆ Add to Favourites')+'</button>'
      +(!sel.key&&!sel.equipId?'<button type="button" class="btn" data-inv-discard="'+sel.id+'">Discard one</button>':'')
      +'</div></div>';
  }
  // Outfitter — simple shop now, dressed up in Batch 6
  html+='<div class="b2-detail outfitter"><h4>🧵 Outfitter</h4><p class="bm-panel-hint">Boots, trousers, tops and gloves to earn your coins toward. Buying equips the piece at once; your explorer wears it in the world.</p>';
  EQUIPMENT.filter(function(d){ return d.price>0; }).forEach(function(d){
    var owned=player.equipmentOwned.indexOf(d.id)>=0, equipped=player.equipment[d.slot]===d.id;
    html+='<div class="outfit-row"><span>'+d.icon+' <b>'+d.name+'</b><small>'+d.slot+' · '+equipmentEffectsText(d)+'</small></span>'
      +'<button type="button" class="btn'+(equipped?'':' primary')+'" data-buy="'+d.id+'" '+(equipped?'disabled':'')+'>'+(equipped?'Equipped':owned?'Equip':'Buy · '+d.price+' ◉')+'</button></div>';
  });
  html+='</div>';
  wrap.innerHTML=html;
  var ss=byId('invSort'); if(ss){ ss.value=b2UI.invSort; ss.addEventListener('change',function(){ b2UI.invSort=ss.value; renderInventory(true); }); }
  wrap.querySelectorAll('[data-inv-cat]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.invCat=b.getAttribute('data-inv-cat'); renderInventory(true); }); });
  wrap.querySelectorAll('[data-inv-sel]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.invSel=b.getAttribute('data-inv-sel'); renderInventory(true); }); });
  wrap.querySelectorAll('[data-inv-use]').forEach(function(b){ b.addEventListener('click',function(){ useItem(b.getAttribute('data-inv-use')); }); });
  wrap.querySelectorAll('[data-inv-equip]').forEach(function(b){ b.addEventListener('click',function(){ equipItem(b.getAttribute('data-inv-equip')); }); });
  wrap.querySelectorAll('[data-buy]').forEach(function(b){ b.addEventListener('click',function(){ buyEquipment(b.getAttribute('data-buy')); }); });
  wrap.querySelectorAll('[data-inv-fav]').forEach(function(b){ b.addEventListener('click',function(){
    var id=b.getAttribute('data-inv-fav'), i=player.favourites.indexOf(id);
    if(i>=0)player.favourites.splice(i,1); else player.favourites.push(id);
    saveGame(false); renderInventory(true); renderQuickSlots();
  }); });
  wrap.querySelectorAll('[data-inv-discard]').forEach(function(b){ b.addEventListener('click',function(){ discardItem(b.getAttribute('data-inv-discard')); }); });
}

function renderQuests(force){
  var wrap=byId('bmQuests'); if(!wrap||!player) return;
  var defs=questDefs();
  var sig=[player.quest,player.shards,player.kills,player.gathered.wood,player.gathered.stone,bandCount(),getCollection().length,codexCount(),b2UI.questTab,b2UI.questSel,player.trackedQuest];
  if(!force&&!b2Sig('quest',sig)) return; b2Sigs.quest=JSON.stringify(sig);
  var tabs=['All','Main','Side','Completed'];
  var shown=defs.filter(function(d){
    if(b2UI.questTab==='All') return d.status!=='locked';
    if(b2UI.questTab==='Completed') return d.status==='completed';
    return d.kind===b2UI.questTab&&d.status!=='locked';
  });
  var tracked=trackedQuestDef();
  var html='<div class="b2-tabs">'+tabs.map(function(t){ return '<button type="button" class="b2-tab'+(b2UI.questTab===t?' sel':'')+'" data-quest-tab="'+t+'">'+t+'</button>'; }).join('')+'</div>';
  ['Main','Side'].forEach(function(kind){
    var group=shown.filter(function(d){return d.kind===kind;});
    if(!group.length) return;
    html+='<div class="sanct-sec-title">'+(kind==='Main'?'Main Story':'Side Quests')+'</div>';
    group.forEach(function(d){
      html+='<button type="button" class="quest-row'+(b2UI.questSel===d.id?' sel':'')+'" data-quest-sel="'+d.id+'"><span>'+(d.status==='completed'?'✓':(tracked&&tracked.id===d.id?'◆':'○'))+'</span><span><b>'+b2esc(d.title)+'</b><small>'+b2esc(d.loc)+' · '+d.status+(tracked&&tracked.id===d.id?' · Tracking':'')+'</small></span></button>';
    });
  });
  if(!shown.length) html+='<p class="bm-panel-hint">No quests here yet.</p>';
  var sel=defs.filter(function(d){return d.id===b2UI.questSel;})[0]||tracked||shown[0];
  if(sel){
    var dist=questTargetDist(sel);
    html+='<div class="b2-detail"><h4>'+b2esc(sel.title)+' <small>· '+sel.kind+' · '+b2esc(sel.loc)+'</small></h4>'
      +(tracked&&tracked.id===sel.id?'<span class="b2-pill">◆ Tracking</span>':'')
      +'<p>'+b2esc(sel.desc)+'</p>'
      +(sel.quote?'<p class="b2-quote">'+b2esc(sel.quote)+'</p>':'')
      +'<div class="sanct-sec-title">Objectives</div><ul class="quest-objectives">'
      +sel.objectives.map(function(o){ return '<li class="'+(o.n>=o.of?'done':'')+'">'+(o.n>=o.of?'✓':'○')+' '+b2esc(o.t)+' <b>'+o.n+'/'+o.of+'</b></li>'; }).join('')
      +'</ul><p><b>Rewards:</b> '+b2esc(sel.rewards)+'</p>'
      +(sel.related&&sel.related.length?'<p><b>Related Kinari:</b> '+sel.related.map(function(rid){ var r=regionById(rid); return r?KINARI[r.kinari].name+' ('+r.name+')':rid; }).join(' · ')+'</p>':'')
      +(dist!==null?'<p><b>Objective distance:</b> '+dist+'m — '+b2esc(sel.target.label)+'</p>':'')
      +'<div class="b2-actions">'
      +(sel.status==='active'?(tracked&&tracked.id===sel.id?'<button type="button" class="btn" data-quest-untrack>Untrack</button>':'<button type="button" class="btn primary" data-quest-track="'+sel.id+'">Track</button>'):'')
      +(sel.target?'<button type="button" class="btn" data-quest-map="'+sel.id+'">Show on Map</button>':'')
      +'</div></div>';
  }
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-quest-tab]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.questTab=b.getAttribute('data-quest-tab'); renderQuests(true); }); });
  wrap.querySelectorAll('[data-quest-sel]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.questSel=b.getAttribute('data-quest-sel'); renderQuests(true); }); });
  wrap.querySelectorAll('[data-quest-track]').forEach(function(b){ b.addEventListener('click',function(){ player.trackedQuest=b.getAttribute('data-quest-track'); saveGame(false); updateHUD(); renderQuests(true); toast('Tracking quest — it now drives your HUD quest card.',2200); }); });
  wrap.querySelectorAll('[data-quest-untrack]').forEach(function(b){ b.addEventListener('click',function(){ player.trackedQuest=null; saveGame(false); updateHUD(); renderQuests(true); }); });
  wrap.querySelectorAll('[data-quest-map]').forEach(function(b){ b.addEventListener('click',function(){
    var d=defs.filter(function(x){return x.id===b.getAttribute('data-quest-map');})[0];
    if(d&&d.target){ setWaypoint(d.target.x,d.target.z,false); closeBandMenu(); if(typeof openFullMap==='function') openFullMap(); }
  }); });
}

function journalEntries(sec){
  if(!player) return [];
  ensureProgress();
  if(sec==='Story'){
    var out=[{t:'A Fractured Land',d:'Eight regions around Crosshaven, each with its own culture and Kinari, their links broken by Severance. Your Unity Band — eight segments, one per region — is how they reconnect, without becoming the same.'}];
    if(player.quest>=1)out.push({t:'Homeland Secured',d:'Provisions gathered in '+regionById(draft.homeRegion).name+'; the trail made safe.'});
    if(player.quest>=3)out.push({t:'Arrived in Crosshaven',d:'The Keeper charged you with Rekindle the Ember.'});
    if(player.quest>=6)out.push({t:'The Ember Rekindled',d:'Elder Kaen\u2019s heart-fire burns again; the Ember segment of your Band is lit.'});
    out.push({t:'Regions Reconnected',d:bandCount()+' / 8 sanctuaries attuned.'});
    return out;
  }
  if(sec==='People'){
    var names=Object.keys(player.metNpcs||{});
    if(!names.length) return [{t:'No one yet',d:'Talk to people on the roads and in settlements; they will be recorded here.'}];
    return names.map(function(n){ return {t:n,d:'Met on your travels.'}; });
  }
  if(sec==='Locations'){
    var out2=[];
    if(regionVisited('crosshaven')||player.quest>=2)out2.push({t:'Crosshaven',d:'Castle city at the continent\u2019s heart, under the compass-star emblem.'});
    REGIONS.forEach(function(r){ if(regionVisited(r.id)) out2.push({t:r.name+' — '+r.affinity,d:r.desc+' Honour Level '+honourLevel(r.id)+'.'}); });
    if(!out2.length)out2.push({t:regionById(draft.homeRegion).name,d:'Your homeland.'});
    return out2;
  }
  if(sec==='Kinari'){
    var out3=[];
    Object.keys(KINARI).forEach(function(id){
      var st=player.codex&&player.codex[id]; if(!st)return;
      var k=KINARI[id], info=WILD_INFO[id];
      out3.push({t:k.name+' — '+k.element,d:(st==='bonded'?'Bonded. ':'Scanned. ')+k.desc+(info?' Behaviour: '+info.behaviour:'')});
    });
    if(!out3.length)out3.push({t:'No Kinari recorded',d:'Scan a wild Kinari with your Unity Band to begin.'});
    return out3;
  }
  if(sec==='Items'){
    return inventoryEntries().map(function(e){ return {t:e.icon+' '+e.name+' ×'+e.count,d:e.desc}; });
  }
  if(sec==='World Lore'){
    return [
     {t:'The Unity Band',d:'A wrist device of eight enclosed segments. A region\u2019s essence crystal lights its segment and opens sanctuary transport.'},
     {t:'Sanctuaries',d:'Homes for bonded Kinari — care, rest and regional work. Garden, Forge, Gathering and Rest jobs, three a day.'},
     {t:'Bonding',d:'Scan to learn behaviour, then bond by care and food, by friendly challenge, or by helping. Never by combat alone.'},
     {t:'Severance',d:'Those who would keep the regions apart. Their Hollow shades stalk the wilds between sanctuaries.'},
     {t:'Resonance Shift',d:'A new form when Experience, Bond and Essence align — not level alone. Starter lines are recorded in your Kinari menu.'}
    ];
  }
  return [
   {t:'Moving & Camera',d:'Joystick or WASD to move; drag to look; the camera eases behind you as you travel (Settings can turn that off).'},
   {t:'Combat',d:'Real-time, three moves: Strike (Space), Kinari Skill (Q), Bond Surge (F, 25 Unity). Mend (R) heals.'},
   {t:'Gathering',d:'Gold-ringed oaks and field stones, three hits each. Plain forest is habitat, not firewood.'},
   {t:'Sanctuary Transport',d:'Attune a sanctuary in person, then travel between linked sanctuaries from the Band menu or map.'},
   {t:'Quick Menu',d:'Press the gold Band button for the radial menu — Sanctuaries, Kinari, Codex, Trials, Bag, Quests, Journal, Map, Help and Profile. Favourite consumables appear as quick slots.'}
  ];
}
function renderJournal(force){
  var wrap=byId('bmJournal'); if(!wrap||!player) return;
  var secs=['Story','People','Locations','Kinari','Items','World Lore','Tutorials'];
  var subs={Story:'Main story and world events',People:'Characters you\u2019ve met',Locations:'Places you\u2019ve discovered',Kinari:'Notes on Kinari species',Items:'Items and crafting notes','World Lore':'History, legends and secrets',Tutorials:'Gameplay tips and guides'};
  var sig=[b2UI.journalSec,player.quest,bandCount(),codexCount(),Object.keys(player.metNpcs||{}).length,visitedCount(),JSON.stringify(player.batch5||{})];
  if(!force&&!b2Sig('journal',sig)) return; b2Sigs.journal=JSON.stringify(sig);
  var html='<div class="journal-secs">'+secs.map(function(s){ return '<button type="button" class="b2-chip'+(b2UI.journalSec===s?' sel':'')+'" data-journal-sec="'+s+'">'+s+'</button>'; }).join('')+'</div>'
    +'<p class="bm-panel-hint">'+subs[b2UI.journalSec]+'</p>';
  journalEntries(b2UI.journalSec).forEach(function(e){ html+='<div class="journal-entry"><b>'+b2esc(e.t)+'</b><p>'+b2esc(e.d)+'</p></div>'; });
  // Key events from achievements + quest beats
  var unlocked=(player.achievements&&player.achievements.unlocked)||{};
  var events=ACHIEVEMENTS.filter(function(a){return unlocked[a.id];}).map(function(a){ return {t:a.icon+' '+a.name,d:unlocked[a.id]}; });
  if(typeof sigilsHTML==='function') html+=sigilsHTML();
  html+='<div class="sanct-sec-title">Key Events</div>';
  if(events.length) html+='<ul class="quest-objectives">'+events.map(function(e){return '<li class="done">✓ '+b2esc(e.t)+' <small>'+b2esc(e.d)+'</small></li>';}).join('')+'</ul>';
  else html+='<p class="bm-panel-hint">Your first key event is waiting on the road.</p>';
  html+='<div class="sanct-sec-title">Personal Notes</div><textarea id="journalNotes" rows="4" placeholder="Write your own notes — saved with your journey.">'+b2esc(player.journalNotes)+'</textarea>';
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-journal-sec]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.journalSec=b.getAttribute('data-journal-sec'); renderJournal(true); }); });
  var ta=byId('journalNotes');
  if(ta) ta.addEventListener('input',function(){ player.journalNotes=ta.value; saveGame(false); });
}

var SETTING_DEFS=[
 {cat:'Gameplay',key:'difficulty',label:'Difficulty',desc:'Shade damage: Easy gentler, Hard fiercer.',type:'select',opts:[['easy','Easy'],['normal','Normal'],['hard','Hard']]},
 {cat:'Gameplay',key:'hints',label:'Hints & Tutorials',desc:'Interaction prompts in the world.',type:'toggle'},
 {cat:'Gameplay',key:'autosaveIndicator',label:'Autosave Indicator',desc:'Show the “Saved” pill when progress saves.',type:'toggle'},
 {cat:'Gameplay',key:'questGuidance',label:'Show Quest Guidance',desc:'Quest card, compass objective and distance.',type:'toggle'},
 {cat:'Gameplay',key:'questTracker',label:'Show Quest Tracker',desc:'Quest panel on the HUD. The ✦ Quest button on the HUD toggles it too.',type:'toggle'},
 {cat:'Gameplay',key:'confirmLeaving',label:'Confirm Before Discarding',desc:'Ask before discarding items.',type:'toggle'},
 {cat:'Graphics',key:'quality',label:'Quality Preset',desc:'Performance / Balanced / Quality — pixel ratio, shadows, reflections and texture sharpness. Phones target 30fps.',type:'select',opts:[['performance','Performance'],['balanced','Balanced'],['quality','Quality']]},
 {cat:'Graphics',key:'perfOverlay',label:'Performance Overlay',desc:'Dev overlay: frame rate, draw calls, triangles, textures and memory. Off by default.',type:'toggle'},
 {cat:'Graphics',key:'vignette',label:'Vignette',desc:'Gentle darkening at the screen edges over the world. HUD stays clear.',type:'toggle'},
 {cat:'Graphics',key:'effects',label:'Effects',desc:'Particle magic — portal swirls, bond sparkles, living flames and abomination crack-glow. Reduced halves the particle rates; Off hides them (flames return to their simple cones).',type:'select',opts:[['full','Full'],['reduced','Reduced'],['off','Off']]},
 {cat:'Graphics',key:'compass',label:'Compass Strip',desc:'Cardinal markers and objective distance at the top.',type:'toggle'},
 {cat:'Graphics',key:'quickSlots',label:'Item Quick Slots',desc:'Favourite consumables on the HUD, tap to use.',type:'toggle'},
 {cat:'Graphics',key:'scanCard',label:'Kinari Scan Card',desc:'Temperament, size and bond potential near wild Kinari.',type:'toggle'},
 {cat:'Audio',key:'music',label:'Music',desc:'Generative ambient music that follows region and time of day.',type:'toggle'},
 {cat:'Audio',key:'kinariSounds',label:'Kinari Noises',desc:'Companion chirps and calls, pitched by affinity.',type:'toggle'},
 {cat:'Audio',key:'attackSounds',label:'Attack Sounds',desc:'Strike, Skill, Surge and Mend sounds.',type:'toggle'},
 {cat:'Audio',key:'interactSounds',label:'Gather & Interaction Sounds',desc:'Gathering, bonding, attuning, quest and menu sounds.',type:'toggle'},
 {cat:'Audio',key:'masterVolume',label:'Master Volume',desc:'Overall sound volume.',type:'range',min:0,max:1,step:.1},
 {cat:'Audio',key:'vibration',label:'Vibration',desc:'Haptic buzz when a shade strikes (where supported).',type:'toggle'},
 {cat:'Controls',key:'joystickSide',label:'Joystick Side',desc:'Which side the movement stick sits on.',type:'select',opts:[['left','Left'],['right','Right']]},
 {cat:'Camera',key:'cameraFollow',label:'Camera Auto-Follow',desc:'Camera eases behind your direction of travel.',type:'toggle'},
 {cat:'Camera',key:'cameraSensitivity',label:'Camera Sensitivity',desc:'Drag-to-look speed.',type:'range',min:.4,max:2,step:.1},
 {cat:'Camera',key:'minimapRotation',label:'Mini-Map Rotation',desc:'Rotate mini-map with facing; off keeps north up.',type:'toggle'},
 {cat:'Accessibility',key:'damageNumbers',label:'Show Damage Numbers',desc:'Floating numbers when hits land.',type:'toggle'},
 {cat:'Accessibility',key:'largeText',label:'Large Text',desc:'Bigger menu and HUD text.',type:'toggle'},
 {cat:'Accessibility',key:'reduceMotion',label:'Reduce Motion',desc:'Calms radial-menu and compass animation.',type:'toggle'}
];
function applySettings(){
  if(!player) return; ensureBatch2(player);
  var s=player.settings;
  document.body.classList.toggle('large-text',!!s.largeText);
  document.body.classList.toggle('reduce-motion',!!s.reduceMotion);
  document.body.classList.toggle('joy-right',s.joystickSide==='right');
  var cs=byId('compassStrip'); if(cs)cs.style.display=s.compass?'':'none';
  var vg=byId('vignette'); if(vg)vg.style.display=s.vignette===false?'none':'';
  var qs=byId('quickSlots'); if(qs)qs.style.display=s.quickSlots?'':'none';
  var sc=byId('scanCard'); if(sc&&!s.scanCard)sc.classList.remove('show');
  var qm=byId('questMini'); if(qm)qm.style.display=s.questGuidance?'':'none';
  document.body.classList.toggle('quest-tracker-hidden', s.questTracker===false);
  var qtb=byId('questToggleBtn');
  if(qtb){ var qShow=s.questTracker!==false;
    qtb.textContent=qShow?'✦ Quest ▾':'✦ Quest ▸';
    qtb.setAttribute('aria-expanded', qShow?'true':'false');
    qtb.setAttribute('aria-label', qShow?'Hide quest tracker':'Show quest tracker');
    qtb.style.display=s.questGuidance?'':'none'; }
  if(typeof renderer!=='undefined'&&renderer){
    var narrow=innerWidth<700;
    var pr=s.quality==='performance'?1:(s.quality==='quality'?Math.min(devicePixelRatio||1,2):Math.min(devicePixelRatio||1,narrow?1.6:1.75)); // V2.6.26 P5: balanced desktop cap 1.75
    try{ renderer.setPixelRatio(pr); renderer.shadowMap.enabled=s.quality!=='performance';
      var envScale=s.quality==='performance'?.55:(s.quality==='quality'?1.15:1);
      var aniso=s.quality==='performance'?2:(s.quality==='quality'?8:4);
      if(window.__sun){ var sm=(EOU_PHONE_TAILOR||s.quality==='performance'||(s.quality==='balanced'&&innerWidth<700))?1024:2048; // V2.6.26 P2 + V3.1.2: phones never exceed a 1024 shadow map
        if(window.__sun.shadow.mapSize.x!==sm){ window.__sun.shadow.mapSize.set(sm,sm);
          if(window.__sun.shadow.map){ window.__sun.shadow.map.dispose(); window.__sun.shadow.map=null; } }
        window.__sun.shadow.radius=s.quality==='quality'?5:3; }
      if(scene)scene.traverse(function(o){ if(o.material){ var ms=Array.isArray(o.material)?o.material:[o.material];
        ms.forEach(function(m){ m.needsUpdate=true;
          if(m.isMeshStandardMaterial && m.userData.envBase!=null) m.envMapIntensity=m.userData.envBase*envScale;
          ['map','bumpMap','roughnessMap'].forEach(function(k){ if(m[k]) m[k].anisotropy=aniso; }); }); } });
    }catch(e){}
  }
  if(typeof applyVegDensity==='function') applyVegDensity();
  renderQuickSlots();
}
function renderSettings(force){
  var wrap=byId('bmSettings'); if(!wrap||!player) return; ensureBatch2(player);
  var cats=['Gameplay','Graphics','Audio','Controls','Camera','Accessibility'];
  var sig=[b2UI.settingsCat,JSON.stringify(player.settings)];
  if(!force&&!b2Sig('settings',sig)) return; b2Sigs.settings=JSON.stringify(sig);
  var html='<div class="sanct-sec-title">Settings</div><div class="journal-secs">'
    +cats.map(function(c){ return '<button type="button" class="b2-chip'+(b2UI.settingsCat===c?' sel':'')+'" data-settings-cat="'+c+'">'+c+'</button>'; }).join('')+'</div>';
  SETTING_DEFS.filter(function(d){return d.cat===b2UI.settingsCat;}).forEach(function(d){
    var v=player.settings[d.key];
    html+='<div class="setting-row"><span><b>'+d.label+'</b><small>'+d.desc+'</small></span>';
    if(d.type==='toggle') html+='<button type="button" class="b2-toggle'+(v?' on':'')+'" data-setting="'+d.key+'" aria-pressed="'+!!v+'">'+(v?'On':'Off')+'</button>';
    else if(d.type==='select') html+='<select data-setting-select="'+d.key+'">'+d.opts.map(function(o){return '<option value="'+o[0]+'"'+(v===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('')+'</select>';
    else if(d.type==='range') html+='<input type="range" min="'+d.min+'" max="'+d.max+'" step="'+d.step+'" value="'+v+'" data-setting-range="'+d.key+'"><b>'+Number(v).toFixed(1)+'×</b>';
    html+='</div>';
  });
  html+='<div class="b2-actions"><button type="button" class="btn" data-settings-reset>Reset to Default</button></div>'
    +'<p class="bm-panel-hint">Combat is real-time with three cooldown moves — there is no turn-based mode. Settings save with your journey and on this device.</p>';
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-settings-cat]').forEach(function(b){ b.addEventListener('click',function(){ b2UI.settingsCat=b.getAttribute('data-settings-cat'); renderSettings(true); }); });
  wrap.querySelectorAll('[data-setting]').forEach(function(b){ b.addEventListener('click',function(){
    var k=b.getAttribute('data-setting'); player.settings[k]=!player.settings[k];
    saveSettings(); applySettings(); renderSettings(true); updateHUD();
  }); });
  wrap.querySelectorAll('[data-setting-select]').forEach(function(sel){ sel.addEventListener('change',function(){
    var sk=sel.getAttribute('data-setting-select');
    player.settings[sk]=sel.value;
    saveSettings(); applySettings(); renderSettings(true);
  }); });
  wrap.querySelectorAll('[data-setting-range]').forEach(function(r){ r.addEventListener('input',function(){
    player.settings[r.getAttribute('data-setting-range')]=parseFloat(r.value); saveSettings();
  }); });
  var reset=wrap.querySelector('[data-settings-reset]');
  if(reset)reset.addEventListener('click',function(){ player.settings=Object.assign({},B2_DEFAULT_SETTINGS); saveSettings(); applySettings(); renderSettings(true); toast('Settings reset to default.',2000); });
}

/* ---------- HUD additions ---------- */
function showDamageNumber(n,hurt){
  if(!player||!player.settings||player.settings.damageNumbers===false) return;
  var layer=byId('damageLayer'); if(!layer) return;
  var d=document.createElement('div');
  d.className='damage-num'+(hurt?' hurt':'');
  d.textContent=(hurt?'-':'')+Math.round(n);
  d.style.left=(46+Math.random()*8)+'%'; d.style.top=(hurt?52:42)+'%';
  layer.appendChild(d);
  setTimeout(function(){ if(d.parentNode)d.parentNode.removeChild(d); },950);
}
function renderQuickSlots(){
  var wrap=byId('quickSlots'); if(!wrap||!player) return; ensureBatch2(player);
  if(player.settings.quickSlots===false){ wrap.innerHTML=''; return; }
  var entries=inventoryEntries().filter(function(e){ return e.use&&player.favourites.indexOf(e.id)>=0&&e.count>0; }).slice(0,3);
  wrap.innerHTML=entries.map(function(e){ return '<button type="button" class="quick-slot" data-quick-use="'+e.id+'" aria-label="Use '+b2esc(e.name)+'"><span>'+e.icon+'</span><b>'+e.count+'</b></button>'; }).join('');
  wrap.querySelectorAll('[data-quick-use]').forEach(function(b){ b.addEventListener('click',function(){ useItem(b.getAttribute('data-quick-use')); }); });
}
var radialOpen=false;
function toggleRadial(force){
  var menu=byId('radialMenu'); if(!menu) return;
  radialOpen=(force!==undefined)?!!force:!radialOpen;
  menu.classList.toggle('open',radialOpen);
  if(radialOpen&&!menu.children.length){
    var items=[['⛩','Sanctuaries','sanct'],['◈','Kinari','kinari'],['📕','Codex','dex'],['🏅','Trials','trials'],['▣','Bag','bag'],['✦','Quests','quest'],['✎','Journal','journal'],['◎','Map','map'],['?','Help','help'],['👤','Profile','profile']];
    items.forEach(function(it,i){
      var ang=(i/items.length)*Math.PI*2-Math.PI/2;
      var b=document.createElement('button'); b.type='button'; b.className='radial-btn';
      b.style.transform='translate(-50%,-50%) translate('+Math.round(Math.cos(ang)*118)+'px,'+Math.round(Math.sin(ang)*118)+'px)';
      b.setAttribute('data-radial',it[2]); b.innerHTML='<span>'+it[0]+'</span><small>'+it[1]+'</small>';
      b.addEventListener('click',function(){
        toggleRadial(false);
        if(it[2]==='profile'){ if(typeof openProfile==='function')openProfile(); return; }
        openBandMenu(); setBandPanel(it[2]); renderBatch2Panels(true);
      });
      menu.appendChild(b);
    });
    var centre=document.createElement('div'); centre.className='radial-centre'; centre.textContent='✦'; menu.appendChild(centre);
  }
}
var b2HudT=0, b2AppliedFor=null;
function updateBatch2HUD(dt){
  if(!player||!playerMesh) return;
  ensureBatch2(player);
  if(b2AppliedFor!==player){ b2AppliedFor=player; applySettings(); }
  b2HudT-=dt; if(b2HudT>0) return; b2HudT=.15;
  var s=player.settings;
  // Compass strip
  var strip=byId('compassStrip');
  if(strip&&s.compass){
    var ry=playerMesh.rotation.y;
    var bearing=Math.atan2(Math.sin(ry),-Math.cos(ry))*180/Math.PI;
    var inner=byId('compassInner');
    if(inner&&!inner.children.length){
      var dirs=['N','NE','E','SE','S','SW','W','NW'];
      for(var rep=-1;rep<=1;rep++) dirs.forEach(function(d,i){
        var el=document.createElement('span'); el.className='compass-dir'+(d.length===1?' cardinal':'');
        el.textContent=d; el.style.left=((rep*360+i*45)*2)+'px'; inner.appendChild(el);
      });
    }
    if(inner) inner.style.transform='translateX('+(-bearing*2)+'px)';
    var distEl=byId('compassDist');
    if(distEl){
      var wp=getWaypoint(), tracked=trackedQuestDef();
      var target=null,label='';
      if(wp){ target=wp; label='◆ Waypoint'; }
      else if(s.questGuidance&&tracked&&tracked.target){ target=tracked.target; label='✦ '+tracked.target.label; }
      if(target){
        var d=Math.round(Math.hypot(target.x-playerMesh.position.x,target.z-playerMesh.position.z));
        var tb=Math.atan2(target.x-playerMesh.position.x,-(target.z-playerMesh.position.z))*180/Math.PI;
        var rel=((tb-bearing+540)%360)-180;
        distEl.textContent=label+' · '+d+'m '+(Math.abs(rel)<25?'ahead':rel>0?'→ right':'← left');
        distEl.style.display='';
      } else distEl.style.display='none';
    }
  }
  // Scan card: nearest wild Kinari
  var card=byId('scanCard');
  if(card){
    if(!s.scanCard){ card.classList.remove('show'); }
    else{
      var best=null,bd=14;
      wildKinari.forEach(function(w){ if(w.goneHome||w.departing)return; var d=Math.hypot(w.mesh.position.x-playerMesh.position.x,w.mesh.position.z-playerMesh.position.z); if(d<bd){bd=d;best=w;} });
      if(best){
        var k=KINARI[best.species], st=wildState(best);
        card.innerHTML='<b style="color:'+k.css+'">◈ '+k.name+'</b> <span>'+k.element+'</span>'
          +'<small>Temperament '+kinariTemperament(best.species)+' · Size '+kinariSize(best.species)+' · Bond Potential '+bondPotential(best.species)+'</small>'
          +'<small>'+(st==='scanned'?'Scanned — Interact to bond':'Interact to scan')+' · '+Math.round(bd)+'m</small>';
        card.classList.add('show');
      } else card.classList.remove('show');
    }
  }
  if(s.quickSlots) renderQuickSlots();
}
(function initBatch2(){
  var btn=byId('bandMenuBtn');
  /* V1.0.1 (Phil): one menu only — a normal press of the Band button
     opens the radial menu (click handler in bindUI). No long-press. */
  document.addEventListener('click',function(e){
    var menu=byId('radialMenu');
    if(radialOpen&&menu&&!menu.contains(e.target)&&e.target!==btn) toggleRadial(false);
    var tile=e.target.closest?e.target.closest('[data-equip-slot]'):null;
    if(tile&&player){ closeModals(); openBandMenu(); setBandPanel('bag'); b2UI.invCat='Equipment'; renderInventory(true); }
  });
  addEventListener('keydown',function(e){
    if(e.target&&(e.target.tagName==='TEXTAREA'||e.target.tagName==='INPUT'||e.target.tagName==='SELECT'))return;
    if(!byId('gameScreen')||!byId('gameScreen').classList.contains('active'))return;
    var lk=e.key.toLowerCase();
    if(lk==='j'){ openBandMenu(); setBandPanel('journal'); renderJournal(true); }
    if(lk==='i'){ openBandMenu(); setBandPanel('bag'); renderInventory(true); }
    if(lk==='o'){ openBandMenu(); setBandPanel('quest'); renderQuests(true); }
  });
})();

/* ---------- Test hooks ---------- */
window.__testKinariMenu=function(){
  if(!player)return{ok:false,reason:'no player'};
  openBandMenu(); setBandPanel('kinari'); renderKinariMenu(true);
  var cards=document.querySelectorAll('#bmKinariMenu .kin-card');
  var locked=document.querySelectorAll('#bmKinariMenu .kin-card.locked');
  var detail=!!document.querySelector('#bmKinariMenu .b2-detail');
  var tabs=document.querySelectorAll('#bmKinariMenu [data-kin-tab]').length;
  return {ok:cards.length>0&&detail&&tabs===3,cards:cards.length,locked:locked.length,collection:getCollection().length,capacity:24,tabs:tabs};
};
window.__testInventory=function(){
  if(!player)return{ok:false,reason:'no player'};
  openBandMenu(); setBandPanel('bag'); renderInventory(true);
  var cats=document.querySelectorAll('#bmInventory [data-inv-cat]').length;
  var cards=document.querySelectorAll('#bmInventory .inv-card').length;
  var outfitter=document.querySelectorAll('#bmInventory [data-buy]').length;
  return {ok:cats===ITEM_CATS.length&&cards>0&&outfitter>0,categories:cats,cards:cards,outfitter:outfitter,entries:inventoryEntries().length};
};
window.__testEquipment=function(){
  if(!player)return{ok:false,reason:'no player'};
  ensureBatch2(player);
  var before={gold:player.gold,spd:player.spd,boots:player.equipment.boots,owned:player.equipmentOwned.slice()};
  player.gold+=200;
  var bought=buyEquipment('swift-boots');
  var equipped=player.equipment.boots==='swift-boots';
  var spdUp=player.spd===before.spd+2;
  var saved=null; try{saved=readSave();}catch(e){}
  var saveOk=!!(saved&&saved.player&&saved.player.equipment&&saved.player.equipment.boots==='swift-boots');
  equipItem(before.boots);
  if(before.owned.indexOf('swift-boots')<0)player.equipmentOwned=player.equipmentOwned.filter(function(id){return id!=='swift-boots';});
  player.gold=before.gold; saveGame(false); updateHUD();
  return {ok:bought&&equipped&&spdUp&&saveOk,bought:bought,equipped:equipped,spdUp:spdUp,saveOk:saveOk,restored:player.equipment.boots===before.boots&&player.gold===before.gold};
};
window.__testQuests=function(){
  if(!player)return{ok:false,reason:'no player'};
  openBandMenu(); setBandPanel('quest'); renderQuests(true);
  var rows=document.querySelectorAll('#bmQuests .quest-row').length;
  var defs=questDefs();
  var prev=player.trackedQuest;
  player.trackedQuest='side-bond'; var card=trackedQuestCard();
  player.trackedQuest=prev; renderQuests(true);
  return {ok:rows>0&&defs.length>=8&&!!card,rows:rows,defs:defs.length,trackedCard:card?card[0]:null,mainActive:(trackedQuestDef()||{}).id||null};
};
window.__testJournal=function(){
  if(!player)return{ok:false,reason:'no player'};
  openBandMenu(); setBandPanel('journal'); renderJournal(true);
  var secs=document.querySelectorAll('#bmJournal [data-journal-sec]').length;
  var entries=document.querySelectorAll('#bmJournal .journal-entry').length;
  var notes=!!byId('journalNotes');
  return {ok:secs===7&&entries>0&&notes,sections:secs,entries:entries,notes:notes,people:Object.keys(player.metNpcs||{}).length};
};
window.__testSettings=function(){
  if(!player)return{ok:false,reason:'no player'};
  openBandMenu(); setBandPanel('help'); renderSettings(true);
  var cats=document.querySelectorAll('#bmSettings [data-settings-cat]').length;
  var prev=player.settings.compass;
  player.settings.compass=!prev; saveSettings(); applySettings();
  var toggled=byId('compassStrip').style.display===(player.settings.compass?'':'none');
  player.settings.compass=prev; saveSettings(); applySettings(); renderSettings(true);
  var stored=null; try{stored=JSON.parse(localStorage.getItem(B2_SETTINGS_KEY));}catch(e){}
  return {ok:cats===6&&toggled&&!!stored,categories:cats,toggled:toggled,persisted:!!stored,quality:player.settings.quality};
};
window.__testBatch2HUD=function(){
  if(!player)return{ok:false,reason:'no player'};
  updateBatch2HUD(1);
  toggleRadial(true);
  var radial=document.querySelectorAll('#radialMenu .radial-btn').length;
  toggleRadial(false);
  return {ok:!!byId('compassStrip')&&radial===10,compass:!!byId('compassStrip'),scanCard:!!byId('scanCard'),quickSlots:!!byId('quickSlots'),radial:radial};
};

/* ============================================================
   BATCH 3 — ROSTER MESHES, TALENTS, MOUNTS, HOOKS
   ============================================================ */
function buildRosterKinari(k,noGlow){
  var grp=new THREE.Group(), bodyG=new THREE.Group(); grp.add(bodyG);
  var stage=k.stage||0, S=0.88+stage*0.24;
  var base=new THREE.Color(k.color);
  var bellyM=ART.std(base.clone().lerp(new THREE.Color(0xffffff),.48).getHex(),{rough:.9});
  var bodyM=ART.std(k.color,{rough:.82}), darkM=ART.std(base.clone().multiplyScalar(.55).getHex(),{rough:.85});
  var accentM=ART.std(new THREE.Color(k.dark||'#666666').getHex(),{rough:.7});
  var creamM=ART.std(0xf6ead2,{rough:.88}), brownM=ART.std(0x7a5230,{rough:.8});
  var glowM=ART.std(k.color,{rough:.35,emissive:k.color,emissiveIntensity:.55});
  var whiteM=ART.std(0xf6f1e7,{rough:.3}), irisM=ART.std(0x2a1a10,{rough:.22});
  var features=(k.traits||'').split(',').filter(Boolean);
  var arch=k.arch||'fox';
  var P={len:1.22,r:.33,y:.56,hx:.52,hy:.72,headR:.21,legR:.055,legLen:.42,muzzle:1,ear:'point',tail:'fluffy'};
  var A={
    fox:{len:1.3,r:.30,y:.58,hx:.55,hy:.76,headR:.19,legR:.06,ear:'point',tail:'big'},
    wolf:{len:1.35,r:.34,y:.60,hx:.56,hy:.78,headR:.22,legR:.065,ear:'point',tail:'big'},
    otter:{len:1.55,r:.27,y:.49,hx:.66,hy:.59,headR:.18,legR:.045,ear:'round',tail:'long',muzzle:.8},
    buffalo:{len:1.15,r:.40,y:.55,hx:.50,hy:.68,headR:.25,legR:.07,ear:'side',tail:'thin',muzzle:1.3},
    goat:{len:1.05,r:.36,y:.58,hx:.50,hy:.74,headR:.21,legR:.06,ear:'side',tail:'short'},
    lynx:{len:1.32,r:.31,y:.56,hx:.54,hy:.72,headR:.20,legR:.052,ear:'tuft',tail:'plume'},
    bird:{len:1.0,r:.30,y:.60,hx:.48,hy:.82,headR:.19,legR:.04,ear:'none',tail:'feathers',muzzle:.45},
    capybara:{len:1.05,r:.38,y:.52,hx:.50,hy:.64,headR:.24,legR:.055,ear:'round',tail:'short',muzzle:1.25},
    mole:{len:.95,r:.40,y:.46,hx:.44,hy:.56,headR:.23,legR:.07,ear:'round',tail:'short',muzzle:1.25},
    turtle:{len:1.3,r:.42,y:.48,hx:.62,hy:.60,headR:.17,legR:.055,ear:'none',tail:'short',muzzle:.8},
    deer:{len:1.2,r:.30,y:.66,hx:.54,hy:.92,headR:.19,legR:.045,legLen:.58,ear:'long',tail:'tuft',muzzle:.9},
    cat:{len:1.25,r:.28,y:.55,hx:.52,hy:.70,headR:.20,legR:.048,ear:'point',tail:'long'},
    armadillo:{len:1.15,r:.38,y:.50,hx:.52,hy:.58,headR:.19,legR:.06,ear:'round',tail:'long',muzzle:1.1},
    penguin:{len:.82,r:.34,y:.58,hx:.34,hy:.88,headR:.21,legR:.05,legLen:.28,ear:'none',tail:'short',muzzle:.5,upright:true},
    glider:{len:1.05,r:.27,y:.58,hx:.50,hy:.70,headR:.20,legR:.045,ear:'big',tail:'fluffy'},
    ferret:{len:1.5,r:.26,y:.50,hx:.62,hy:.62,headR:.19,legR:.045,ear:'round',tail:'big'},
    beetle:{len:1.05,r:.40,y:.48,hx:.48,hy:.56,headR:.20,legR:.055,ear:'none',tail:'short',muzzle:.7},
    frog:{len:.9,r:.36,y:.46,hx:.42,hy:.58,headR:.26,legR:.06,ear:'none',tail:'none',muzzle:.8},
    rhino:{len:1.25,r:.42,y:.58,hx:.56,hy:.68,headR:.25,legR:.075,ear:'side',tail:'thin',muzzle:1.2},
    chinchilla:{len:.9,r:.34,y:.52,hx:.44,hy:.64,headR:.23,legR:.05,ear:'big',tail:'fluffy'},
    crab:{len:.95,r:.36,y:.46,hx:.42,hy:.58,headR:.20,legR:.04,ear:'none',tail:'none',muzzle:.6},
    puffer:{len:.9,r:.42,y:.55,hx:.42,hy:.62,headR:.24,legR:.04,ear:'none',tail:'fin',muzzle:.7},
    firefly:{len:1.0,r:.32,y:.56,hx:.46,hy:.66,headR:.21,legR:.04,ear:'none',tail:'glow',muzzle:.7},
    bear:{len:1.2,r:.40,y:.58,hx:.54,hy:.74,headR:.24,legR:.075,ear:'round',tail:'short',muzzle:1.1},
    pebble:{len:.85,r:.40,y:.52,hx:.40,hy:.64,headR:.24,legR:.06,ear:'none',tail:'short',muzzle:.8},
    mammoth:{len:1.35,r:.46,y:.66,hx:.62,hy:.80,headR:.28,legR:.09,legLen:.52,ear:'side',tail:'thin',muzzle:1.2},
    hare:{len:1.0,r:.29,y:.58,hx:.48,hy:.72,headR:.20,legR:.05,ear:'long',tail:'puff',muzzle:.8},
    dragon:{len:1.25,r:.30,y:.58,hx:.56,hy:.76,headR:.21,legR:.055,ear:'point',tail:'long',muzzle:1.1},
    alpaca:{len:1.1,r:.36,y:.66,hx:.50,hy:1.0,headR:.20,legR:.05,legLen:.58,ear:'long',tail:'puff',muzzle:.9},
    owl:{len:.85,r:.36,y:.62,hx:.36,hy:.86,headR:.27,legR:.045,legLen:.3,ear:'tuft',tail:'feathers',muzzle:.45,upright:true},
    mushroom:{len:.85,r:.34,y:.55,hx:.38,hy:.72,headR:.24,legR:.055,legLen:.34,ear:'none',tail:'short',muzzle:.8,upright:true}
  };
  var src=A[arch]||A.fox; for(var key in src) P[key]=src[key];
  function B(r,m,sx,sy,sz,x,y,z,parent){ var ms=ART.sball(r,m,sx,sy,sz,x,y,z); (parent||bodyG).add(ms); return ms; }
  function cone(r,h,m,x,y,z,parent,seg){ var ms=new THREE.Mesh(new THREE.ConeGeometry(r,h,seg||9),m); ms.position.set(x,y,z); (parent||bodyG).add(ms); return ms; }
  function cap(r,len,m,x,y,z,parent){ var ms=new THREE.Mesh(ART.capsule(r,len),m); ms.position.set(x,y,z); (parent||bodyG).add(ms); return ms; }
  function has(t){ return features.indexOf(t)>=0; }
  /* body masses */
  var body=B(P.r,bodyM,P.len,1,.92,0,P.y,0);
  B(P.r*.82,bellyM,P.len*.82,.72,.78,.03,P.y-.10,0);
  B(P.r*.72,bodyM,.9,.95,.9,P.len*.34,P.y+.05,0); /* chest */
  B(P.r*.74,bodyM,.92,.98,.92,-P.len*.34,P.y+.04,0); /* haunches */
  if(has('spots')) for(var si=0;si<7;si++) B(.045,creamM,1,.45,1,-.35+si*.13,P.y+P.r*.82,(si%2?.16:-.16));
  if(has('stripes')||has('bandedShell')||has('layeredShell')||has('heavyShell')||has('shell')||has('domedShell')||has('spiralShell')||has('leafShell')||has('barkShell')||has('leafPlates')){
    var shellM=has('leafShell')||has('leafPlates')?ART.std(0x4d8a44,{rough:.85}):has('barkShell')?brownM:darkM;
    B(P.r*1.02,shellM,P.len*.96,.72,1.02,-.03,P.y+.13,0);
    for(var bi=0;bi<4;bi++){ var band=new THREE.Mesh(new THREE.TorusGeometry(P.r*.92,.028,8,24),accentM); band.position.set(-.36+bi*.24,P.y+.10,0); band.rotation.y=Math.PI/2; band.scale.set(1,1,.72); bodyG.add(band); }
    if(has('spiralShell')){ var sp=new THREE.Mesh(new THREE.TorusGeometry(.20,.045,8,28),creamM); sp.position.set(-.05,P.y+.38,0); sp.rotation.x=Math.PI/2; bodyG.add(sp); }
  }
  if(has('rockPlates')||has('rockArmour')||has('basaltPlates')||has('plates')||has('shoulderPlates')||has('backSlabs')){
    for(var pi=0;pi<5;pi++){ var pl=B(.16,ART.stoneMat(0x6e6257,.95),1.15,.42,1.25,-.42+pi*.21,P.y+P.r*.88,0); pl.rotation.z=(pi-2)*.08; }
    if(has('lavaSeams')||has('glowCracks')) for(var li=0;li<4;li++) B(.035,glowM,2.4,.35,.5,-.32+li*.21,P.y+P.r*.98,0);
  }
  if(has('mantle')||has('bigMantle')||has('featherMantle')){
    for(var mi=0;mi<9;mi++){ var lf=cone(.11,.42,mi%2?darkM:ART.std(0x4d7d5a,{rough:.9}),.28-mi*.09,P.y+.24,(mi%3-1)*.17); lf.rotation.z=1.15; lf.scale.z=.45; }
  }
  if(has('wool')||has('layeredWool')||has('fluffy')){
    for(var wi=0;wi<12;wi++) B(.16,bellyM,1,.85,1,-.45+(wi%6)*.18,P.y+.18+Math.floor(wi/6)*.16,(wi%2?.18:-.18));
  }
  if(has('glowAbdomen')||has('bigGlow')) B(.24,glowM,1.25,.9,.9,-.48,P.y+.02,0);
  if(has('spikes')) for(var qi=0;qi<14;qi++){ var q=cone(.035,.16,creamM,-.35+(qi%5)*.17,P.y+.28,((qi*37)%5-2)*.13); q.rotation.z=-.4+((qi*13)%5)*.15; }
  /* neck + head */
  var neck=cap(P.r*.48,.30,bodyM,P.hx-.12,P.hy-.14,0); neck.rotation.z=-.75;
  var head=new THREE.Group(); head.position.set(P.hx,P.hy,0); bodyG.add(head);
  B(P.headR,bodyM,1.05,.95,.92,0,0,0,head);
  B(P.headR*.72,bellyM,1,.78,.82,P.headR*.55,-P.headR*.28,0,head); /* muzzle/cheeks */
  if(P.muzzle>.6) B(P.headR*.42,bellyM,1.25,.72,.78,P.headR*1.05,-P.headR*.34,0,head);
  var nose=B(.045,ART.std(0x2a1c16,{rough:.3}),1.1,.8,1.15,P.headR*1.38,-P.headR*.22,0,head);
  if(has('beak')){ var bk=cone(.075,.24,ART.std(0xe8a33c,{rough:.55}),P.headR*1.35,-P.headR*.18,0,head); bk.rotation.z=-Math.PI/2; }
  if(has('trunk')){ var tr=cap(.07,.42,bodyM,P.headR*1.25,-P.headR*.75,0,head); tr.rotation.z=.25; }
  if(has('snout')||arch==='mole') B(.07,ART.std(0xe8a0a8,{rough:.6}),1.2,.75,1.2,P.headR*1.42,-P.headR*.3,0,head);
  [-1,1].forEach(function(side){
    var eg=new THREE.Group(); eg.position.set(P.headR*.72,P.headR*.28,side*P.headR*.58); head.add(eg);
    var ew=new THREE.Mesh(ART.ball(has('bigEyes')?.075:.052,14,11),whiteM); ew.scale.set(.62,1,1); eg.add(ew);
    var ir=new THREE.Mesh(ART.ball(has('bigEyes')?.042:.029,11,9),irisM); ir.position.x=.032; eg.add(ir);
    var gl=new THREE.Mesh(ART.ball(.013,7,6),new THREE.MeshBasicMaterial({color:0xffffff})); gl.position.set(.05,.026,side*.014); eg.add(gl);
    if(has('eyeStalks')){ var st=cap(.018,.18,bodyM,P.headR*.35,P.headR*.75,side*P.headR*.45,head); st.rotation.z=-.35; }
    /* ears */
    if(P.ear!=='none'){
      var earLen=P.ear==='long'||P.ear==='big'?.42:P.ear==='tuft'?.24:.28;
      var ear=cone(P.ear==='big'?.13:.085,earLen,bodyM,-P.headR*.35,P.headR*.95,side*P.headR*.62,head);
      ear.rotation.x=side*.28; ear.scale.z=.55;
      var inner=cone(.045,earLen*.62,ART.std(0xf2c9c0,{rough:.8}),-P.headR*.28,P.headR*.9,side*P.headR*.66,head); inner.rotation.x=side*.28; inner.scale.z=.4;
      if(P.ear==='tuft'){ var tf=cone(.03,.2,darkM,-P.headR*.35,P.headR*1.35,side*P.headR*.62,head); tf.rotation.x=side*.2; }
    }
    if(has('antlers')||has('bigAntlers')){
      var ant=new THREE.Group(); ant.position.set(-P.headR*.25,P.headR*.95,side*P.headR*.5); head.add(ant);
      var main=cap(.028,has('bigAntlers')?.62:.42,brownM,0,.28,side*.08,ant); main.rotation.x=side*.35; main.rotation.z=.18;
      for(var ti=0;ti<(has('bigAntlers')?4:3);ti++){ var tine=cap(.018,.24,brownM,-.05-ti*.02,.24+ti*.15,side*(.1+ti*.05),ant); tine.rotation.z=-.75; tine.rotation.x=side*.45; }
      if(has('canopy')) for(var ci=0;ci<5;ci++) B(.11,ART.std(ci%2?0x4d9e57:0x7fc97f,{rough:.9}),1.25,.45,1.1,-.08+ci*.05,.62+((ci*29)%3)*.07,side*(.12+ci*.04),ant);
    }
    if(has('horns')||has('horn')||has('bigHorn')||has('curledHorns')||has('hornNub')){
      if(arch==='rhino'){ var rh=cone(.07,has('bigHorn')?.52:.36,creamM,P.headR*.95,P.headR*.45,0,head); rh.rotation.z=-.45; }
      else if(has('curledHorns')){ var ch=new THREE.Mesh(new THREE.TorusGeometry(.17,.055,9,20,Math.PI*1.45),creamM); ch.position.set(-.02,P.headR*.55,side*P.headR*.95); ch.rotation.y=Math.PI/2; head.add(ch); }
      else { var hn=cone(.055,.34,creamM,-P.headR*.15,P.headR*1.05,side*P.headR*.72,head); hn.rotation.x=side*.55; hn.rotation.z=.25; }
    }
    if(has('tusks')||has('smallTusks')||has('bigTusks')){ var tk=cap(.035,has('bigTusks')?.55:.34,creamM,P.headR*1.05,-P.headR*.75,side*P.headR*.55,head); tk.rotation.z=1.15; }
  });
  if(has('sprout')||has('crest')||has('iceCrown')||has('mushroomCap')||has('wideCap')){
    if(has('mushroomCap')||has('wideCap')){ var mc=B(.34,ART.std(0x8a5fa8,{rough:.75}),1.25,.42,1.25,0,P.headR*1.05,0,head); for(var di=0;di<6;di++) B(.045,creamM,1,.4,1,-.2+(di%3)*.2,P.headR*1.28,(di<3?.14:-.14),head); }
    else for(var cri=0;cri<5;cri++){ var cr=cone(.055,.3,has('iceCrown')?ART.std(0xbfe6f5,{rough:.25,emissive:0x6fb8d8,emissiveIntensity:.25}):accentM,-.12+cri*.06,P.headR*1.15,(cri-2)*.055,head); cr.rotation.z=-.25+cri*.12; cr.scale.z=.5; }
  }
  if(has('antennae')) [-1,1].forEach(function(side){ var an=cap(.014,.3,darkM,P.headR*.35,P.headR*1.05,side*P.headR*.4,head); an.rotation.x=side*.5; B(.04,glowM,1,1,1,P.headR*.42,P.headR*1.45,side*P.headR*.62,head); });
  if(has('beard')) B(.11,creamM,.8,1.25,.8,P.headR*.55,-P.headR*.95,0,head);
  /* mane / ruff */
  if(has('leafMane')||has('bigMane')||has('flameMane')||has('cloudMane')||has('ruff')||has('featherMantle')){
    var maneM=has('flameMane')?ART.std(0xe0652f,{rough:.6,emissive:0xa83c12,emissiveIntensity:.35}):has('cloudMane')?ART.std(0x6a5fa8,{rough:.95}):has('leafMane')||has('bigMane')?ART.std(0x3f8a4d,{rough:.9}):darkM;
    var n=has('bigMane')?16:11;
    for(var mani=0;mani<n;mani++){ var ang=mani/n*Math.PI*2; var leaf=cone(.10,has('bigMane')?.46:.34,maneM,P.hx-.22+Math.cos(ang)*.10,P.hy-.08+Math.sin(ang)*.27,Math.cos(ang)*.27); leaf.rotation.z=1.25+Math.sin(ang)*.55; leaf.scale.z=.45; }
  }
  /* wings / membranes / fins */
  var wingL=null,wingR=null;
  if(has('wings')||has('bigWings')||has('leafWings')||has('smallWings')||has('membrane')||has('bigMembrane')||has('fins')||has('flippers')){
    [-1,1].forEach(function(side){
      var wg=new THREE.Group(); wg.position.set(.05,P.y+.22,side*P.r*.72); bodyG.add(wg);
      var wm=has('membrane')||has('bigMembrane')?ART.std(0xbfe0ee,{rough:.65,transparent:true,opacity:.88}):accentM;
      for(var fi=0;fi<4;fi++){ var fe=B(.20,wm,1.7-fi*.18,.16,.62,-fi*.13,-fi*.035,side*(.24+fi*.17),wg); fe.rotation.y=side*(.18+fi*.1); }
      if(side<0) wingL=wg; else wingR=wg;
    });
  }
  if(has('claws')||has('bigClaws')){
    [-1,1].forEach(function(side){ for(var ci2=0;ci2<3;ci2++){ var cl=cone(.035,has('bigClaws')?.34:.24,creamM,P.len*.48,.14,side*.22+(ci2-1)*.09); cl.rotation.z=-1.25; } });
  }
  /* legs */
  function leg(x,z,front){
    var hip=new THREE.Group(); hip.position.set(x,P.y-.12,z); bodyG.add(hip);
    var upper=new THREE.Mesh(ART.capsule(P.legR,P.legLen*.55),bodyM); upper.position.y=-P.legLen*.32; hip.add(upper);
    var knee=new THREE.Group(); knee.position.y=-P.legLen*.62; hip.add(knee);
    var lowerM=has('socks')?brownM:bodyM;
    var lower=new THREE.Mesh(ART.capsule(P.legR*.82,P.legLen*.48),lowerM); lower.position.y=-P.legLen*.28; knee.add(lower);
    var paw=B(P.legR*1.45,has('socks')?brownM:darkM,1.55,.62,1.25,.055,-P.legLen*.58,0,knee);
    if(has('flippers')) paw.scale.set(2.1,.45,1.7);
    return {hip:hip,knee:knee};
  }
  var legFL,legFR,legBL,legBR;
  if(arch==='crab'){
    legFL=leg(.28,.34,true); legFR=leg(.28,-.34,true); legBL=leg(-.30,.34); legBR=leg(-.30,-.34);
    [-1,1].forEach(function(side){ var claw=B(has('bigClaw')&&side>0?.24:.16,bodyM,1.25,.8,1,.62,.38,side*.42); var pin=cone(.09,.28,darkM,.82,.42,side*.48); pin.rotation.z=-1.2; });
  } else if(P.upright){
    legFL=leg(.10,.18,true); legFR=leg(.10,-.18,true); legBL=leg(-.16,.20); legBR=leg(-.16,-.20);
    legBL.hip.visible=false; legBR.hip.visible=false;
    [-1,1].forEach(function(side){ var arm=cap(.045,.34,bodyM,.12,P.y+.12,side*(P.r+.08)); arm.rotation.x=side*.75; });
  } else {
    legFL=leg(P.len*.36,P.r*.62,true); legFR=leg(P.len*.36,-P.r*.62,true);
    legBL=leg(-P.len*.38,P.r*.64); legBR=leg(-P.len*.38,-P.r*.64);
  }
  /* tail */
  var tailG=new THREE.Group(); tailG.position.set(-P.len*.52,P.y+.10,0); bodyG.add(tailG);
  if(P.tail==='leaf'||has('leafTail')||has('leafFan')){
    var nleaf=has('leafFan')?5:1;
    for(var tli=0;tli<nleaf;tli++){ var tl=cone(.16,has('leafFan')?.78:.66,ART.std(tli%2?0x4d9e57:0x7fc97f,{rough:.9}),-.22,.34,(tli-(nleaf-1)/2)*.13,tailG); tl.rotation.z=.55; tl.rotation.x=(tli-(nleaf-1)/2)*.28; tl.scale.z=.42; }
  } else if(P.tail==='flame'||has('flameTail')){
    for(var fli=0;fli<4;fli++){ var fl=cone(.13-fli*.018,.52,ART.std(fli%2?0xf29a3c:0xe0652f,{rough:.55,emissive:0xa83c12,emissiveIntensity:.5}),-.18-fli*.07,.24+fli*.05,(fli%2?.07:-.07),tailG); fl.rotation.z=.75; }
  } else if(P.tail==='feathers'||has('tailFeathers')){
    for(var fei=0;fei<5;fei++){ var fe2=B(.16,accentM,2.1,.18,.55,-.34,.12,(fei-2)*.11,tailG); fe2.rotation.y=(fei-2)*.18; }
  } else if(P.tail!=='none'){
    var tailLen=P.tail==='long'||has('hugeTail')?.78:P.tail==='big'?.58:P.tail==='short'?.3:.48;
    var tc=cap(P.tail==='big'||has('hugeTail')?.13:.075,tailLen,bodyM,-tailLen*.42,.16,0,tailG); tc.rotation.z=1.05;
    B(P.tail==='puff'?.16:.11,has('creamTip')?creamM:bellyM,1,1,1,-tailLen*.82,.34,0,tailG);
    if(has('goldTip')) B(.07,ART.std(0xf2c96b,{rough:.35,metal:.5,emissive:0x7a5516,emissiveIntensity:.3}),1,1,1,-tailLen*.86,.38,0,tailG);
    if(has('waveTail')){ var wt=B(.22,ART.std(0x7fc7e8,{rough:.45,transparent:true,opacity:.9}),1.7,.55,1.1,-.42,.34,0,tailG); wt.rotation.z=.5; }
  }
  if(has('glowSpots')||has('mintMarks')||has('lightningMark')||has('brands')){
    for(var gi=0;gi<6;gi++) B(.04,glowM,1,.5,1,-.38+gi*.15,P.y+.12,(gi%2?P.r*.92:-P.r*.92));
  }
  grp.scale.set(S,S,S);
  grp.userData.rig={bodyG:bodyG,head:head,tail:tailG,legFL:legFL,legFR:legFR,legBL:legBL,legBR:legBR,wingL:wingL,wingR:wingR};
  if(arch==='turtle'||arch==='armadillo'||arch==='beetle') grp.userData.rig.ampMul=.55;
  if(arch==='hare'||arch==='frog') grp.userData.rig.hop=true;
  if(arch==='glider'||arch==='dragon'||arch==='bird'||arch==='owl'||arch==='firefly') grp.userData.rig.hoverH=.14;
  grp.userData.artFeatures=features.concat([arch+' body plan','stage '+(stage+1)+' form']);
  grp.userData.speciesId=k.id;
  if(!noGlow){ var glow=new THREE.PointLight(k.color,.7,5); glow.position.y=.6; grp.add(glow); }
  var blob=makeBlobShadow(1.5*S); blob.position.y=.03; grp.add(blob);
  return grp;
}
var _origMakeKinariMesh=makeKinariMesh;
makeKinariMesh=function(k,noGlow){
  /* V5 sculpted factory for every canonical form (starters +
     roster); legacy migrated species keep the old builders. */
  if(window.EoUKinari&&EoUKinari.isCanonical(k)){
    try{ return EoUKinari.build(k,noGlow); }catch(e){ /* fall through */ }
  }
  if(k&&k.plan==='roster') return buildRosterKinari(k,noGlow);
  return _origMakeKinariMesh(k,noGlow);
};
window.__kinariAudit=function(){
  var ids=canonicalSpeciesIds(), out={}, totalTris=0, maxTris=0, failures=[];
  ids.forEach(function(id){
    try{
      var m=makeKinariMesh(KINARI[id],true);
      out[id]=m.userData.v5||{meshes:-1,tris:-1};
      if(!m.userData.v5) failures.push(id+':not-v5');
      totalTris+=out[id].tris; maxTris=Math.max(maxTris,out[id].tris);
    }catch(e){ failures.push(id+':'+e.message); }
  });
  return {ok:failures.length===0,species:ids.length,failures:failures,
    avgTris:Math.round(totalTris/Math.max(1,ids.length)),maxTris:maxTris,
    stats:window.EoUKinari?EoUKinari.stats():null,perSpecies:out};
};
/* Hovering roster forms bob gently; quad gait handles the rest. */
var _origUpdateKinariGait=updateKinariGait;
updateKinariGait=function(mesh,dt,t){
  _origUpdateKinariGait(mesh,dt,t);
  var rig=mesh&&mesh.userData.rig;
  if(rig&&rig.hoverH&&mesh.visible) mesh.position.y+=rig.hoverH*(0.65+0.35*Math.sin(t*2.4+(mesh.userData.gSeed||0)));
  if(rig&&rig.wingL&&rig.wingR){ var flap=Math.sin(t*7+(mesh.userData.gSeed||0))*.35; rig.wingL.rotation.x=flap; rig.wingR.rotation.x=-flap; }
  /* V5 action poses: skill lunge / surge rear / bond happy hop,
     driven by userData.actionT set from doSkill/doSurge/bond. */
  if(rig&&rig.v5&&mesh.userData.actionT>0){
    mesh.userData.actionT=Math.max(0,mesh.userData.actionT-dt);
    var ap=1-mesh.userData.actionT/(mesh.userData.actionDur||.6);
    var env=Math.sin(Math.min(1,ap)*Math.PI);
    if(mesh.userData.action==='skill'){
      rig.bodyG.position.x+=env*.34; rig.bodyG.rotation.z-=env*.16; rig.head.rotation.z-=env*.3;
    } else if(mesh.userData.action==='surge'){
      rig.bodyG.position.y+=env*.3; rig.bodyG.rotation.z+=env*.22; rig.head.rotation.z+=env*.35;
      if(rig.wingL&&rig.wingR){ rig.wingL.rotation.x-=env*.7; rig.wingR.rotation.x+=env*.7; }
    } else if(mesh.userData.action==='bond'){
      rig.bodyG.position.y+=Math.abs(Math.sin(ap*Math.PI*2))*.16*env;
      rig.tail.rotation.y+=Math.sin(t*16)*.5*env; rig.head.rotation.z+=env*.18;
    }
  }
};
function kinariAction(name,dur){
  if(typeof kinariMesh!=='undefined'&&kinariMesh){
    kinariMesh.userData.action=name;
    kinariMesh.userData.actionDur=dur||.6;
    kinariMesh.userData.actionT=dur||.6;
  }
}

/* ---------- World talents + veil barriers ---------- */
var TALENT_SPOTS=[], VEIL_BARRIERS=[], talentBuilt=false;
function affIcon(aff){ return '<svg class="aff-ico" aria-hidden="true"><use href="#eou-'+String(aff||'').toLowerCase()+'"/></svg>'; }
var TALENT_AFF={'Flame':'Ember','Water Jet':'Tide','Grow':'Verdant','Electric Bolt':'Storm','Smash':'Terra','Freeze':'Frost','Gust':'Gale','Veil Sense':'Umbral'};
var TALENT_DEFS={
 'Flame':{icon:'🔥',verb:'Burn bramble',done:'The bramble burns away, revealing essence beneath.'},
 'Water Jet':{icon:'💧',verb:'Water the dry bed',done:'Water soaks the dry bed — shoots spring up around a gift of essence.'},
 'Grow':{icon:'🌿',verb:'Grow the vine',done:'The vine surges upward, flowering with essence.'},
 'Electric Bolt':{icon:'⚡',verb:'Charge the conductor',done:'The conductor hums awake and sheds stored essence.'},
 'Smash':{icon:'🪨',verb:'Smash cracked rock',done:'The cracked rock splits, spilling essence and stone.'},
 'Freeze':{icon:'❄',verb:'Freeze the melt pool',done:'Ice blooms across the pool, trapping bright essence in its heart.'},
 'Gust':{icon:'🍃',verb:'Gust the leaf pile',done:'Leaves scatter to the wind, uncovering hidden essence.'},
 'Veil Sense':{icon:'◈',verb:'Sense the veil',done:'Veil Sense reveals a hidden cache of essence in the gloom.'}
};
function buildTalentSpots(){
  if(talentBuilt||!scene) return; talentBuilt=true;
  ensureBatch3(player);
  REGIONS.forEach(function(r,ri){
    var talent=AFFINITY_TALENT[r.affinity];
    for(var i=0;i<2;i++){
      var a=(ri*1.7+i*2.4), rad=26+i*22;
      var x=r.x+Math.cos(a)*rad, z=r.z+Math.sin(a)*rad;
      var dry=findDry(x,z,r.x,r.z); x=dry[0]; z=dry[1];
      var id=r.id+'-talent-'+i;
      var g=new THREE.Group(); g.position.set(x,standY(x,z),z);
      var col=KINARI[r.kinari].color;
      var mat=ART.std(col,{rough:.55,emissive:col,emissiveIntensity:.28});
      var stoneM=ART.stoneMat(0x9a8f7d,.95);
      if(talent==='Flame'){ for(var b=0;b<7;b++){ var br=capMesh(.035,.8,brownMat(),(b%3-1)*.3,.4,((b*29)%3-1)*.3,g); br.rotation.z=.7-b*.18; } }
      else if(talent==='Water Jet'||talent==='Freeze'){ var pool=new THREE.Mesh(new THREE.CircleGeometry(1.5,24),ART.std(talent==='Freeze'?0xbfe6f5:0x7a6248,{rough:.35})); pool.rotation.x=-Math.PI/2; pool.position.y=.06; g.add(pool); }
      else if(talent==='Grow'){ var vine=capMesh(.06,1.5,ART.std(0x4d8a44,{rough:.9}),0,.75,0,g); vine.rotation.z=.25; for(var lf=0;lf<6;lf++){ var leaf=new THREE.Mesh(new THREE.ConeGeometry(.16,.42,7),ART.std(0x7fc97f,{rough:.9})); leaf.position.set(Math.sin(lf)*.35,.45+lf*.2,Math.cos(lf)*.3); leaf.rotation.z=.9; g.add(leaf);} }
      else if(talent==='Electric Bolt'){ var pole=capMesh(.07,1.9,stoneM,0,.95,0,g); var orb=new THREE.Mesh(new THREE.OctahedronGeometry(.3),mat); orb.position.y=2.05; g.add(orb); }
      else if(talent==='Smash'){ var rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.85),stoneM); rock.position.y=.55; rock.scale.y=.8; g.add(rock); }
      else if(talent==='Gust'){ for(var lp=0;lp<9;lp++){ var pile=new THREE.Mesh(new THREE.ConeGeometry(.34,.22,7),ART.std(lp%2?0xc98a4d:0x9ab86a,{rough:.95})); pile.position.set((lp%3-1)*.45,.12,((lp*31)%3-1)*.45); g.add(pile);} }
      else { var wisp=new THREE.Mesh(new THREE.OctahedronGeometry(.34),mat); wisp.position.y=1.0; g.add(wisp); }
      var ring=new THREE.Mesh(new THREE.TorusGeometry(1.35,.045,8,36),ART.std(0xf2c96b,{rough:.35,metal:.6,emissive:0x7a5516,emissiveIntensity:.35}));
      ring.rotation.x=Math.PI/2; ring.position.y=.09; g.add(ring);
      var lab=labelSprite(TALENT_DEFS[talent].icon+' '+talent,'#ffe9a3',5.2); lab.position.y=2.45; g.add(lab);
      scene.add(g);
      var spot={id:id,region:r.id,talent:talent,x:x,z:z,mesh:g,label:lab,done:!!(player&&player.talentDone&&player.talentDone[id])};
      if(spot.done){ g.visible=false; }
      TALENT_SPOTS.push(spot);
    }
  });
  /* Duskmire veil barriers — Veilwalk (mount) or Veil Sense companion passes */
  var dusk=regionById('duskmire');
  [[-38,-18],[24,34],[-12,58]].forEach(function(off,i){
    var x=dusk.x+off[0], z=dusk.z+off[1], dry=findDry(x,z,dusk.x,dusk.z); x=dry[0]; z=dry[1];
    var g=new THREE.Group(); g.position.set(x,standY(x,z),z);
    var veil=new THREE.Mesh(new THREE.PlaneGeometry(7,4.6),new THREE.MeshBasicMaterial({color:0x8a6fc9,transparent:true,opacity:.34,side:THREE.DoubleSide,depthWrite:false}));
    veil.position.y=2.3; g.add(veil);
    [-3.5,3.5].forEach(function(px){ var post=new THREE.Mesh(new THREE.CylinderGeometry(.16,.22,4.8,10),ART.stoneMat(0x6e6257,.95)); post.position.set(px,2.4,0); g.add(post); });
    var lab=labelSprite('◈ Veil Barrier','#cdbcf5',6); lab.position.y=5.1; g.add(lab);
    scene.add(g);
    var id='veil-'+i, open=!!(player&&player.veilOpen&&player.veilOpen[id]);
    if(open) g.visible=false;
    VEIL_BARRIERS.push({id:id,x:x,z:z,mesh:g,open:open});
    if(!open) colliders.push({x:x,z:z,r:3.4,veilId:id});
  });
}
function brownMat(){ return ART.std(0x6e4d30,{rough:.9}); }
function capMesh(r,len,m,x,y,z,parent){ var ms=new THREE.Mesh(ART.capsule(r,len),m); ms.position.set(x,y,z); parent.add(ms); return ms; }
function nearestTalent(maxD){
  if(!playerMesh) return null; var best=null,bd=maxD;
  TALENT_SPOTS.forEach(function(s){ if(s.done) return; var d=Math.hypot(playerMesh.position.x-s.x,playerMesh.position.z-s.z); if(d<bd){bd=d;best=s;} });
  return best;
}
function companionTalent(){ var d=getCompanionDef(); return d.talent||AFFINITY_TALENT[d.element]; }
function useTalent(spot){
  if(!spot||spot.done) return false;
  var act=getActiveInstance();
  if(act&&act.hp<=0){ toast(getCompanionDef().name+' is exhausted — heal it before using '+spot.talent+'.'); return false; }
  if(companionTalent()!==spot.talent){ toast('This needs the '+spot.talent+' talent — your companion knows '+companionTalent()+'. Bond a '+spot.talent+' Kinari in '+regionById(spot.region).name+' and make it your companion.'); return false; }
  spot.done=true; spot.mesh.visible=false;
  if(!player.talentDone) player.talentDone={}; player.talentDone[spot.id]=true;
  player.essence+=4; if(spot.talent==='Smash') player.stone+=2;
  if(act){ act.exp=(act.exp||0)+25; gainBondXP(act,6); }
  spawnPortal(spot.x,spot.z,getCompanionDef().color,1.3);
  bumpStat('talents',1); gainHonour(spot.region,20,'world talent'); checkAchievements();
  toast(TALENT_DEFS[spot.talent].icon+' '+getCompanionDef().name+' uses '+spot.talent+'! '+TALENT_DEFS[spot.talent].done+' +4 Essence',4600);
  tone(920,.3); updateHUD(); saveGame(false);
  return true;
}
function nearestVeil(maxD){
  if(!playerMesh) return null; var best=null,bd=maxD;
  VEIL_BARRIERS.forEach(function(v){ if(v.open) return; var d=Math.hypot(playerMesh.position.x-v.x,playerMesh.position.z-v.z); if(d<bd){bd=d;best=v;} });
  return best;
}
function passVeil(v){
  if(!v||v.open) return false;
  var ability=mountAbility();
  if(ability!=='Veilwalk'&&companionTalent()!=='Veil Sense'){ toast('A veil barrier — only Veilwalk (Umbral mount) or a Veil Sense companion can pass.'); return false; }
  v.open=true; v.mesh.visible=false;
  if(!player.veilOpen) player.veilOpen={}; player.veilOpen[v.id]=true;
  colliders=colliders.filter(function(c){ return c.veilId!==v.id; });
  player.essence+=3; bumpStat('veils',1); checkAchievements();
  toast('◈ The veil parts for you. +3 Essence',3600); tone(760,.3); updateHUD(); saveGame(false);
  return true;
}

/* ---------- Mounts ---------- */
var mountState={mounted:false,alt:0,flightT:0,forageT:0};
function mountAbility(){ var d=getCompanionDef(); return d.mountAbility||AFFINITY_MOUNT[d.element]; }
function mountEligible(inst){
  if(!inst) return {ok:false,reason:'no companion'};
  var def=KINARI[inst.species];
  if(!def.mountable) return {ok:false,reason:def.name+' is too small to ride — evolved or larger forms can carry you'};
  var need=(def.stage>=2)?3:5;
  if((inst.bondLevel||1)<need) return {ok:false,reason:def.name+' will carry you at Bond Level '+need+' (now '+(inst.bondLevel||1)+')'};
  if(inst.hp<=0) return {ok:false,reason:def.name+' is exhausted'};
  /* V2.6.7 (Phil, 2026-12-14): no Energy/tiredness gate on mounting — a
     Kinari never gets too tired to be a mount. Energy still exists for
     jobs/surge, it just never blocks riding. */
  return {ok:true,ability:mountAbility(),def:def};
}
function toggleMount(force){
  if(typeof b6Inside!=='undefined'&&b6Inside){ toast('No riding indoors — your companion walks beside you here.'); return; }
  var act=getActiveInstance();
  if(mountState.mounted&&force!==true){ dismount('You slip down from '+getCompanionDef().name+'.'); return true; }
  var el=mountEligible(act);
  if(!el.ok){ toast('Cannot mount: '+el.reason+'.',4200); return false; }
  mountState.mounted=true; mountState.alt=0; mountState.flightT=0; mountState.seatY=null;
  if(player) player.mounted=true;
  toast('🐾 Riding '+el.def.name+' — '+el.ability+'. Interact near your companion or press Mount again to dismount.',4600);
  tone(700,.25); updateMountButton(); saveGame(false);
  return true;
}
function dismount(msg){
  mountState.mounted=false; mountState.alt=0; mountState.flightT=0; mountState.seatY=null;
  if(typeof kinariMesh!=='undefined'&&kinariMesh) kinariMesh.scale.setScalar(1);
  if(player) player.mounted=false;
  if(msg) toast(msg,2800);
  updateMountButton();
}
function updateMountButton(){
  var b=byId('mountBtn'); if(!b) return;
  var act=getActiveInstance(), el=mountEligible(act);
  var menuOpen=(typeof isBandMenuOpen==='function'&&isBandMenuOpen())||document.querySelector('.modal.open');
  b.style.display=(el.ok||mountState.mounted)&&!menuOpen&&!(typeof b6Inside!=='undefined'&&b6Inside)?'':'none'; /* no riding indoors */
  b.textContent=mountState.mounted?'🐾 Dismount':'🐾 Mount';
  b.setAttribute('aria-pressed',mountState.mounted?'true':'false');
}
function ensureMountButton(){
  if(byId('mountBtn')) return;
  var b=document.createElement('button'); b.id='mountBtn'; b.type='button'; b.className='mount-btn'; b.textContent='🐾 Mount';
  b.setAttribute('aria-label','Mount or dismount your companion');
  b.addEventListener('click',function(e){ e.stopPropagation(); toggleMount(); });
  document.body.appendChild(b);
  addEventListener('keydown',function(e){ if(e.key&&e.key.toLowerCase()==='m'&&e.shiftKey) toggleMount(); });
}
var mountTickT=0;
function updateBatch3(dt,t){
  if(!player||!playerMesh||!scene) return;
  ensureMountButton(); buildTalentSpots();
  mountTickT-=0; if(!mountState.mounted && Math.random()<dt*2) updateMountButton();
  var act=getActiveInstance();
  if(mountState.mounted){
    if(!act||act.hp<=0){ dismount('Your companion can carry you no further.'); }
    else {
      var ability=mountAbility();
      /* companion carries player: kinari at player, player raised */
      kinariMesh.position.x=playerMesh.position.x; kinariMesh.position.z=playerMesh.position.z;
      kinariMesh.rotation.y=playerMesh.rotation.y-Math.PI/2;
      var baseY=standY(playerMesh.position.x,playerMesh.position.z);
      if(ability==='Flight'){
        mountState.flightT+=dt;
        var targetAlt=mountState.flightT>24?0:5.2;
        mountState.alt+=(targetAlt-mountState.alt)*Math.min(1,dt*.8);
        if(mountState.flightT>26){ dismount('Your companion glides down to land safely.'); }
      } else if(ability==='Power Leap'){
        mountState.alt=Math.max(0,mountState.alt-dt*7);
      } else mountState.alt+=(0-mountState.alt)*Math.min(1,dt*5);
      kinariMesh.position.y=baseY+.02+mountState.alt;
      kinariMesh.scale.setScalar(1.45);
      if(mountState.seatY==null){ var bb=new THREE.Box3().setFromObject(kinariMesh);
        mountState.seatY=Math.max(.30,Math.min(1.05,(bb.max.y-bb.min.y)*.60-.60)); }
      playerMesh.position.y=baseY+mountState.seatY+mountState.alt;
      updateKinariGait(kinariMesh,dt,t);
      mountTickT-=dt;
      if(mountTickT<=0){
        mountTickT=1;
        act.energy=Math.max(0,(act.energy==null?80:act.energy)-1);
        if(ability==='Forager'&&Math.random()<.45){ player.essence+=1; toast('🌿 Forager: '+getCompanionDef().name+' picks essence-rich forage as you ride. +1 Essence',2400); updateHUD(); }
        if(ability==='Stormlight'&&window.__lantern&&(timeHours>=18||timeHours<6)) window.__lantern.intensity=Math.max(window.__lantern.intensity,3.6);
        updateMountButton();
      }
    }
  }
  /* veil barriers gently shimmer */
  VEIL_BARRIERS.forEach(function(v,i){ if(!v.open&&v.mesh.visible) v.mesh.rotation.y=Math.sin(t*.5+i)*.12; });
}
/* Mount speed + terrain rules are applied in the loop patches below
   via these helpers. */
function mountSpeedMul(){ return mountState.mounted?1.65:1; }
function mountCanTraverse(x,z){
  if(!mountState.mounted) return true;
  var ability=mountAbility();
  if(ability==='Flight'&&mountState.alt>1.2) return true;
  if(ability==='Water Rider'||ability==='Ice Walker'||ability==='Lava Walker') return true;
  return !isWet(x,z,.5);
}

/* ---------- Test hooks ---------- */
window.__testSpeciesMigration=function(){
  var fake={collection:[{id:'k900_magmole',species:'magmole',bondLevel:4,bondXP:20,hp:40,maxHp:71,homeRegion:'embercrag',originRegion:'embercrag'},
    {id:'k901_gloomweaver',species:'gloomweaver',bondLevel:2,bondXP:5,hp:30,maxHp:56,homeRegion:'duskmire',originRegion:'duskmire'}],
    sanctuaryResidents:['magmole','zephyray'],codex:{magmole:'bonded',aurorowl:'scanned'},talentDone:{},veilOpen:{}};
  var before=fake.collection.length;
  ensureBatch3(fake);
  return {ok:fake.collection.length===before&&fake.collection[0].species==='warmole'&&fake.collection[1].species==='velvkit'&&fake.collection[0].bondLevel===4&&fake.collection[0].hp===40&&fake.sanctuaryResidents[1]==='driftkit'&&fake.codex.warmole==='bonded'&&fake.codex.chillchick==='scanned',
    species:fake.collection.map(function(i){return i.species;}),residents:fake.sanctuaryResidents,codex:fake.codex,count:fake.collection.length};
};
window.__testEvolution=function(){
  if(!player) return {ok:false,reason:'no player'};
  ensureCollection(); ensureBatch3(player);
  var inst=getCollection().filter(function(i){return i.species==='leafkit';})[0];
  var created=false;
  if(!inst){ inst=makeKinariInstance('leafkit',{homeRegion:draft.homeRegion,originRegion:'greenhollow'}); player.collection.push(inst); created=true; }
  var prevEssence=player.essence;
  inst.exp=200; inst.bondLevel=Math.max(inst.bondLevel||1,3); player.essence=Math.max(player.essence,20);
  var st=evolutionState(inst);
  var res=performEvolution(inst.id,false);
  var after=inst.species;
  /* restore test individual to Leafkit so the hook is repeatable and
     does not permanently alter Phil's companion unless it already was */
  if(created){ player.collection=player.collection.filter(function(i){return i.id!==inst.id;}); }
  else { inst.species='leafkit'; inst.maxHp=kinariMaxHp('leafkit')+Math.max(0,((inst.bondLevel||1)-1)*6); inst.hp=Math.min(inst.hp,inst.maxHp); if(inst.id===player.activeKinariId) refreshCompanionMesh(); }
  player.essence=prevEssence;
  return {ok:!!res.ok&&after==='bramblefox'&&st.ready,from:res.from,to:after,ready:st.ready,req:st.req,created:created};
};
window.__testTalents=function(){
  if(!player||!playerMesh) return {ok:false,reason:'no player in world'};
  buildTalentSpots();
  var act=getActiveInstance(); if(!act) return {ok:false,reason:'no companion'};
  var talent=companionTalent();
  var spot=TALENT_SPOTS.filter(function(s){return s.talent===talent&&!s.done;})[0]||TALENT_SPOTS.filter(function(s){return s.talent===talent;})[0];
  if(!spot) return {ok:false,reason:'no spot for '+talent,spots:TALENT_SPOTS.length};
  var wasDone=spot.done, prevEssence=player.essence;
  spot.done=false; spot.mesh.visible=true;
  playerMesh.position.set(spot.x+1.6,standY(spot.x+1.6,spot.z),spot.z); moveTarget=null;
  var ctx=contextAction();
  var used=useTalent(spot);
  var gained=player.essence-prevEssence;
  /* restore so Phil can still do it for real */
  spot.done=wasDone; spot.mesh.visible=!wasDone; if(player.talentDone) delete player.talentDone[spot.id]; player.essence=prevEssence;
  return {ok:used&&gained>=4,talent:talent,spot:spot.id,ctxKind:ctx.kind,ctxLabel:ctx.label,gained:gained,totalSpots:TALENT_SPOTS.length,veils:VEIL_BARRIERS.length};
};
window.__testMount=function(){
  if(!player||!playerMesh) return {ok:false,reason:'no player in world'};
  ensureCollection(); ensureBatch3(player);
  var prevActive=player.activeKinariId;
  var inst=getCollection().filter(function(i){return KINARI[i.species]&&KINARI[i.species].mountable;})[0];
  var created=false;
  if(!inst){ inst=makeKinariInstance('grovecrest',{homeRegion:draft.homeRegion,originRegion:'greenhollow',bondLevel:5}); player.collection.push(inst); created=true; }
  var prevBond=inst.bondLevel, prevEnergy=inst.energy;
  inst.bondLevel=Math.max(inst.bondLevel||1,5); inst.energy=90; inst.hp=Math.max(inst.hp,10);
  player.activeKinariId=inst.id; refreshCompanionMesh();
  var el=mountEligible(inst);
  var mounted=toggleMount(true);
  var speedMul=mountSpeedMul();
  dismount();
  player.activeKinariId=prevActive; inst.bondLevel=prevBond; inst.energy=prevEnergy;
  if(created) player.collection=player.collection.filter(function(i){return i.id!==inst.id;});
  refreshCompanionMesh(); syncResidents();
  return {ok:!!(el.ok&&mounted&&speedMul>1),species:inst.species,ability:el.ability,eligible:el.ok,speedMul:speedMul,mountedAfter:mountState.mounted};
};
window.__testRoster=function(){
  var ids=canonicalSpeciesIds(), built=0, distinct={}, failures=[];
  ids.forEach(function(id){
    try{ var m=makeKinariMesh(KINARI[id],true); var n=0; m.traverse(function(o){if(o.isMesh)n++;});
      if(n>5) built++; else failures.push(id+':'+n);
      distinct[(KINARI[id].arch||KINARI[id].plan||'quad')+':'+(KINARI[id].traits||id)]=1;
    }catch(e){ failures.push(id+':'+e.message); }
  });
  var pools={}; REGIONS.forEach(function(r){ pools[r.id]=(REGION_KINARI_POOL[r.id]||[]).slice(); });
  return {ok:failures.length===0&&built===ids.length,species:ids.length,built:built,distinctDesigns:Object.keys(distinct).length,failures:failures,pools:pools,
    legacyInWorld:ids.filter(function(id){return SPECIES_MIGRATION[id];})};
};
/* V2.6.7: the one Feed action, shared by the Kinari menu Bond tab and the
   Profile > Companion Feed button (Phil, 2026-12-14). Consumes one Trail
   Treat from the bag: +20 Kinari Health, +8 bond XP, and the 'feed' bond
   activity (mood +6, energy +18 via applyBondActivity). Returns false with
   a toast when the bag holds no treats. */
function kinariTreatCount(){ return (player&&player.items)?(player.items.trailTreat||0):0; }
function feedCompanionInstance(inst){
  if(!inst||!player) return false;
  if(typeof ensureBatch2==='function') ensureBatch2(player);
  if(typeof ensureBatch3==='function') ensureBatch3(player);
  if(kinariTreatCount()<=0){ toast('No Trail Treats left — sanctuary Garden jobs and bonding restock your pack.'); return false; }
  player.items.trailTreat--;
  inst.hp=Math.min(inst.maxHp,inst.hp+20);
  if(typeof gainBondXP==='function') gainBondXP(inst,8);
  if(!player.bondActivities||typeof player.bondActivities!=='object') player.bondActivities={};
  if(!player.bondActivities[inst.id]) player.bondActivities[inst.id]={};
  player.bondActivities[inst.id].feed=(player.bondActivities[inst.id].feed||0)+1;
  if(typeof applyBondActivity==='function') applyBondActivity(inst,'feed');
  if(typeof triggerCharAction==='function') triggerCharAction('bond');
  tone(840,.18);
  toast(KINARI[inst.species].name+' munches happily. +20 Health, bond grows.',2200);
  updateHUD(); saveGame(false);
  return true;
}
function batch3BondHTML(inst){
  if(!inst||typeof companionStatus!=='function') return '';
  var st=companionStatus(inst), ev=evolutionState(inst), def=KINARI[inst.species];
  var perks=companionPerks(inst).map(function(p){
    return '<div class="b3-perk'+(p.unlocked?' on':'')+'"><b>'+(p.unlocked?'✦':'🔒')+' '+p.name+'</b><small>Bond Lv '+p.level+' · '+p.desc+'</small></div>';
  }).join('');
  var evo='';
  if(ev.final) evo='<div class="b3-evo"><b>✦ Final form</b><small>'+def.name+' has completed its Resonance Shift line.</small></div>';
  else {
    var r=ev.req,h=ev.have;
    evo='<div class="b3-evo"><b>✦ Resonance Shift → '+r.nextName+'</b>'
      +'<small>Experience '+Math.min(h.exp,r.exp)+' / '+r.exp+' · Bond Lv '+h.bond+' / '+r.bond+' · Essence '+h.essence+' / '+r.essence+'</small>'
      +'<button type="button" class="btn primary'+(ev.ready?'':' not-ready')+'" data-evolve="1" data-evolve-inst="'+inst.id+'" aria-disabled="'+(ev.ready?'false':'true')+'">'+(ev.ready?'Resonance Shift — Evolve!':'Resonance not yet aligned')+'</button></div>';
  }
  var mel=mountEligible(inst);
  return '<div class="b3-status"><span>Mood<b>'+st.moodLabel+' '+st.mood+'</b></span><span>Energy<b>'+st.energyLabel+' '+st.energy+'</b></span>'
    +'<span>Talent<b>'+(def.talent||AFFINITY_TALENT[def.element])+'</b></span><span>Mount<b>'+(def.mountAbility||AFFINITY_MOUNT[def.element])+'</b></span></div>'
    +'<div class="b3-perks">'+perks+'</div>'+evo
    +'<div class="b2-actions"><button type="button" class="btn'+(mel.ok?'':' not-ready')+'" data-mount-companion="1" data-mount-inst="'+inst.id+'" aria-disabled="'+(mel.ok?'false':'true')+'">🐾 '+(mel.ok?'Mount '+def.name:'Mount — '+mel.reason)+'</button></div>';
}

/* Resonance Shift + Mount buttons are rendered by batch3BondHTML in two
   places: the Kinari menu Bond tab and Profile > Companion. One delegated
   handler wires both — the old per-render binding in wireKinariDetail never
   reached the profile copy, so its Evolve button did nothing when tapped
   (Phil, 2026-12-11). Delegation also survives panel re-renders.
   V2.6.7: the Profile > Companion Feed button (data-feed-companion, rendered
   by buildProfileCompanion) rides the same delegated handler. */
if(!window.__b3BondDelegated){
  window.__b3BondDelegated=true;
  document.addEventListener('click',function(e){
    if(!e.target||!e.target.closest||!player) return;
    var eb=e.target.closest('[data-evolve]');
    var mb=eb?null:e.target.closest('[data-mount-companion]');
    var fb=(eb||mb)?null:e.target.closest('[data-feed-companion]');
    if(!eb&&!mb&&!fb) return;
    var id=(eb||mb||fb).getAttribute(eb?'data-evolve-inst':mb?'data-mount-inst':'data-feed-inst');
    var inst=(id&&typeof findInstance==='function')?findInstance(id):null;
    if(!inst&&typeof getActiveInstance==='function') inst=getActiveInstance();
    if(!inst) return;
    if(eb){
      var res;
      try{ res=performEvolution(inst.id,false); }
      catch(err){ res={ok:false,reason:'error'}; if(window.console) console.error('Resonance Shift failed',err); }
      if(!res.ok){
        var st=(typeof evolutionState==='function')?evolutionState(inst):null;
        if(st&&st.final) toast(KINARI[inst.species].name+' is already in its final form.',3600);
        else if(st&&st.req) toast('Resonance has not aligned yet — Experience '+Math.min(st.have.exp,st.req.exp)+'/'+st.req.exp+' · Bond Lv '+st.have.bond+'/'+st.req.bond+' · Essence '+st.have.essence+'/'+st.req.essence+'.',4600);
        else toast('Resonance Shift could not start — try again from Band → Kinari → Bond.',4200);
      }
    } else if(fb){
      feedCompanionInstance(inst);
    } else {
      var mel=(typeof mountEligible==='function')?mountEligible(inst):{ok:false,reason:'not yet'};
      if(!mel.ok){ toast('Mount — '+mel.reason,3600); return; }
      if(inst.id!==player.activeKinariId) setActiveCompanion(inst.id);
      toggleMount();
    }
    if(typeof renderKinariMenu==='function') renderKinariMenu(true);
    if(typeof renderBandMenu==='function'&&typeof isBandMenuOpen==='function'&&isBandMenuOpen()) renderBandMenu();
    if(typeof renderProfile==='function'&&byId('profileModal')&&byId('profileModal').classList.contains('open')) renderProfile(true);
  });
}

/* ================= BATCH 4 (items 18-23) =================
   Fog-of-war map, resonance waypoint structures, flight network,
   restoration sites, settlement growth/signposts, airship + sea travel.
   Save state lives in player.batch4 (see ensureBatch4); old saves gain
   it on Continue. No new point lights anywhere in this section. */

var B4_ACCENT={greenhollow:0x4caf50,duskmire:0x8e6cc8,azure:0x2196c9,stonefall:0xb07a3c,stormvale:0xf2c230,embercrag:0xe4572e,skyridge:0x7fd4e8,frostmere:0xa8d8f0,crosshaven:0xd9a441};
var B4_WAYPOINT_OFFSET={greenhollow:[42,-38],duskmire:[52,28],azure:[-58,-52],stonefall:[-64,-34],stormvale:[58,54],embercrag:[-52,-58],skyridge:[46,52],frostmere:[-58,44]};
var B4_FLIGHT_OFFSET={greenhollow:[30,44],duskmire:[66,-30],azure:[66,6],stonefall:[-84,44],stormvale:[44,52],embercrag:[-64,84],skyridge:[16,26],frostmere:[-44,58]};
var RESTORATION_DEFS=[
 {id:'embercrag-water',region:'embercrag',name:'Bring Water Back',off:[-38,-30],need:'Tide',talent:'Water Jet',
  steps:['Clear the blocked channel','Ask a Tide Kinari to call the water','Restore the terrace garden'],
  done:'Water runs down the Ashen terraces again, and green shoots line the channel.'},
 {id:'greenhollow-grove',region:'greenhollow',name:'Wake the Sleeping Grove',off:[-70,52],need:'Tide',talent:'Water Jet',
  steps:['Clear the fallen branches','Ask a Tide Kinari to water the roots','Plant the heartberry beds'],
  done:'The old grove drinks deep and new leaves unfurl over the beds.'},
 {id:'azure-tidepools',region:'azure',name:'Mend the Tide Pools',off:[-30,44],need:'Verdant',talent:'Grow',
  steps:['Clear the storm wrack','Ask a Verdant Kinari to root the banks','Restore the coral nursery'],
  done:'Clear pools mirror the sky, and young coral glows at the edges.'},
 {id:'stonefall-quarry',region:'stonefall',name:'Green the Old Quarry',off:[58,34],need:'Verdant',talent:'Grow',
  steps:['Shift the loose rubble','Ask a Verdant Kinari to seed the ledges','Restore the quarry garden'],
  done:'Grass and wildflowers soften the quarry ledges.'},
 {id:'stormvale-moor',region:'stormvale',name:'Calm the Scorched Moor',off:[30,-16],need:'Frost',talent:'Freeze',
  steps:['Bank the smouldering peat','Ask a Frost Kinari to cool the ground','Restore the heather beds'],
  done:'Cool mist settles on the moor and heather blooms purple.'},
 {id:'frostmere-spring',region:'frostmere',name:'Free the Frozen Spring',off:[20,58],need:'Ember',talent:'Flame',
  steps:['Chip the ice dam','Ask an Ember Kinari to warm the spring','Restore the aurora garden'],
  done:'The spring bubbles free, steaming gently in the cold air.'},
 {id:'skyridge-garden',region:'skyridge',name:'Raise the Sky Garden',off:[-42,30],need:'Storm',talent:'Electric Bolt',
  steps:['Rebuild the fallen terraces','Ask a Storm Kinari to charge the rain bells','Restore the cloudplum beds'],
  done:'Rain bells chime and cloudplum blossom drifts on the wind.'},
 {id:'duskmire-lanterns',region:'duskmire',name:'Relight the Mire Lanterns',off:[34,52],need:'Ember',talent:'Flame',
  steps:['Dredge the silted boardwalk','Ask an Ember Kinari to kindle the lanterns','Restore the mooncap beds'],
  done:'Warm lantern light pools on the boardwalk and mooncaps glow.'}
];
var SEA_PORTS=[
 {id:'crosshaven-harbour',name:'Crosshaven Harbour',region:null,x:0,z:148,icon:'⛵'},
 {id:'sapphire-bay',name:'Sapphire Bay',region:'azure',x:82,z:534,icon:'⛵'},
 {id:'tidewatch',name:'Tidewatch',region:'azure',x:30,z:452,icon:'⛵'},
 {id:'coral-spire',name:'Coral Spire',region:'azure',x:116,z:612,icon:'⛵'},
 {id:'blue-grotto',name:'The Blue Grotto',region:'azure',x:-38,z:642,icon:'⛵'}
];
var AIRSHIP_PORTS=[
 {id:'crosshaven-airship',name:'Crosshaven Airship Port',region:null,x:-70,z:-74,icon:'🎈'},
 {id:'aerlith-airship',name:'Aerlith Sky Docks',region:'skyridge',x:24,z:-424,icon:'🎈'},
 {id:'sapphire-airship',name:'Sapphire Bay Airship Mast',region:'azure',x:96,z:520,icon:'🎈'},
 {id:'stonebridge-airship',name:'Stonebridge Airship Mast',region:'stonefall',x:486,z:66,icon:'🎈'},
 {id:'cinderhold-airship',name:'Cinderhold Airship Mast',region:'embercrag',x:526,z:694,icon:'🎈'},
 {id:'pinewhite-airship',name:'Pinewhite Airship Mast',region:'frostmere',x:580,z:-572,icon:'🎈'}
];

function ensureBatch4(p){
  if(!p) return;
  if(!p.batch4||typeof p.batch4!=='object') p.batch4={};
  var b=p.batch4;
  ['waypoints','mapRevealed','flightKeepers','flightRoutes','restoration','travelUnlocked','bannerSeen'].forEach(function(k){
    if(!b[k]||typeof b[k]!=='object') b[k]={};
  });
  var home=p.homeRegion||(typeof draft!=='undefined'&&draft?draft.homeRegion:null);
  if(home) b.mapRevealed[home]=true;
  if(p.visitedRegions) Object.keys(p.visitedRegions).forEach(function(id){ if(p.visitedRegions[id]) b.mapRevealed[id]=true; });
  if(p.band) Object.keys(p.band).forEach(function(id){ if(p.band[id]) b.mapRevealed[id]=true; });
}
function b4(){ ensureBatch4(player); return player.batch4; }
function mapKnown(id){
  if(!player) return false;
  if(id==='crosshaven') return true;
  ensureBatch4(player);
  return !!(player.visitedRegions&&player.visitedRegions[id])||!!player.batch4.mapRevealed[id]||player.homeRegion===id||(typeof draft!=='undefined'&&draft&&draft.homeRegion===id);
}
function regionsConnected(){ return bandCount(); }
function restorationStep(siteId){ var v=b4().restoration[siteId]; return (typeof v==='number')?v:0; }
function restorationDoneCount(){ var n=0; RESTORATION_DEFS.forEach(function(d){ if(restorationStep(d.id)>=3) n++; }); return n; }
function regionHarmony(id){
  var h=0;
  if(player&&player.band&&player.band[id]) h+=40;
  var site=null; RESTORATION_DEFS.forEach(function(d){ if(d.region===id) site=d; });
  if(site) h+=restorationStep(site.id)*15;
  var s=(player&&player.sanctuaries&&player.sanctuaries[id])||null;
  if(s&&s.harmony) h+=Math.min(15,s.harmony/4);
  return Math.min(100,Math.round(h));
}
function restorationHTML(regionId){
  var site=null; RESTORATION_DEFS.forEach(function(d){ if(d.region===regionId) site=d; });
  if(!site) return '';
  var step=restorationStep(site.id), harm=regionHarmony(regionId);
  var steps=site.steps.map(function(s,i){
    var st=i<step?'✓':(i===step?'▸':'🔒');
    return '<li>'+st+' '+s+'</li>';
  }).join('');
  return '<div class="sanct-sec-title">Restoration — '+site.name+' ('+Math.min(step,3)+' / 3)</div>'
    +'<div>Regional harmony <b>'+harm+'%</b></div><div class="harmony-bar"><i style="width:'+harm+'%"></i></div>'
    +'<ul class="region-rewards">'+steps+'</ul>'
    +(step>=3?'<p style="color:var(--muted)">'+site.done+'</p>':'<p style="color:var(--muted)">Visit the site in '+regionById(regionId).name+' and press Interact. Step 2 needs a '+site.need+' companion ('+site.talent+').</p>');
}
var regionBannerTimer=null;
function showRegionBanner(id){
  var el=byId('regionBanner'); if(!el||!player) return;
  ensureBatch4(player);
  if(player.batch4.bannerSeen[id]) return;
  player.batch4.bannerSeen[id]=true;
  var name, motto;
  if(id==='crosshaven'){ name='Crosshaven'; motto='A meeting place for a brighter tomorrow.'; }
  else { var r=regionById(id); name=r.name; motto=r.motto||r.affinity; }
  el.innerHTML='<div class="rb-name">'+name+'</div><div class="rb-motto">'+motto+'</div>';
  el.classList.add('show');
  clearTimeout(regionBannerTimer);
  regionBannerTimer=setTimeout(function(){ el.classList.remove('show'); },3400);
}
var fmPanelSig='';
function updateFmQuestPanel(force){
  var el=byId('fmQuestPanel'); if(!el||typeof questDefs!=='function') return;
  var defs=questDefs(), active=defs.filter(function(q){ return q.status==='active'; });
  var main=active.filter(function(q){ return q.kind==='Main'; })[0]||null;
  function objText(q){ return q.objectives.map(function(o){ return o.t+' '+o.n+'/'+o.of; }).join(' · '); }
  var sig=active.map(function(q){ return q.id+objText(q); }).join('|')+bandCount()+restorationDoneCount();
  if(!force&&sig===fmPanelSig) return;
  fmPanelSig=sig;
  var html='<h3>Active Quests</h3>';
  if(!active.length) html+='<div class="fm-q">No active quests — talk to people in Crosshaven and the regions.</div>';
  active.slice(0,4).forEach(function(q){
    html+='<div class="fm-q">'+(q.kind==='Main'?'✦':'•')+' <b>'+q.title+'</b><br><small>'+objText(q)+'</small></div>';
  });
  html+='<div class="fm-goal">Next Main Goal<br><b>'+(main?main.title+' — '+objText(main):'Reconnect the eight regions ('+bandCount()+' / 8).')+'</b>'
    +'<br><small>'+regionsConnected()+' / 8 regions connected · '+restorationDoneCount()+' / 8 restorations complete</small></div>';
  el.innerHTML=html;
}
function drawMapFog(g,X,Y,scale){
  REGIONS.forEach(function(r){
    if(mapKnown(r.id)) return;
    var cx=X(r.x), cy=Y(r.z), rad=330*scale;
    var grad=g.createRadialGradient(cx,cy,rad*.15,cx,cy,rad);
    grad.addColorStop(0,'rgba(196,208,216,.92)');
    grad.addColorStop(.72,'rgba(170,186,198,.86)');
    grad.addColorStop(1,'rgba(170,186,198,0)');
    g.fillStyle=grad; g.beginPath(); g.arc(cx,cy,rad,0,7); g.fill();
    g.fillStyle='rgba(240,246,250,.30)';
    for(var i=0;i<9;i++){
      var a=i*2.399, d=rad*(.25+.6*((i*37)%10)/10);
      g.beginPath(); g.ellipse(cx+Math.cos(a)*d,cy+Math.sin(a)*d,rad*.30,rad*.17,a,0,7); g.fill();
    }
  });
}
function b4MarkerPts(){
  var pts=[];
  (window.__b4Waypoints||[]).forEach(function(w){ pts.push({x:w.x,z:w.z,region:w.region,kind:'waypoint',on:!!b4().waypoints[w.id],label:w.name}); });
  (window.__b4Flights||[]).forEach(function(f){ pts.push({x:f.x,z:f.z,region:f.region,kind:'flight',label:f.name}); });
  RESTORATION_DEFS.forEach(function(d){ var p=(window.__b4RestorationPts||{})[d.id]; if(p) pts.push({x:p[0],z:p[1],region:d.region,kind:'restoration',on:restorationStep(d.id)>=3,label:d.name}); });
  SEA_PORTS.forEach(function(p){ pts.push({x:p.x,z:p.z,region:p.region||'azure',kind:'sea',label:p.name}); });
  AIRSHIP_PORTS.forEach(function(p){ pts.push({x:p.x,z:p.z,region:p.region,kind:'airship',label:p.name}); });
  return pts;
}
function drawBatch4FullMap(g,X,Y,scale,label,dot,diamond){
  var fmTierB=(typeof fmZoom!=='undefined'&&fmZoom<1.35)?0:1;
  b4MarkerPts().forEach(function(p){
    if(p.region&&!mapKnown(p.region)) return;
    if(p.kind==='waypoint'){ diamond(p.x,p.z,p.on?'#f2c96b':'#8fa39a',7); }
    else if(p.kind==='flight'){ dot(p.x,p.z,'#bfe8ff',5); if(fmTierB>=1) label('🕊',p.x,p.z,16,'#bfe8ff',-10); }
    else if(p.kind==='restoration'){ dot(p.x,p.z,p.on?'#7fc97f':'#c9a86a',5); if(fmTierB>=1) label(p.on?'🌱':'🌱?',p.x,p.z,15,'#d8f0d0',-10); }
    else if(p.kind==='sea'){ dot(p.x,p.z,'#7fd4e8',4.5); }
    else if(p.kind==='airship'){ dot(p.x,p.z,'#ffd9a3',4.5); }
  });
  // Tracked quest marker
  try{
    var tq=(typeof trackedQuestDef==='function')?trackedQuestDef():null;
    if(tq&&tq.target){ label('✦',tq.target.x,tq.target.z,26,'#f2c96b',-16); }
  }catch(e){}
  // Resonance travel list hint (DOM panel carries quests; list opens from map button)
  if(typeof ensureFmTravelBtn==='function') ensureFmTravelBtn();
}
function drawBatch4Minimap(g,near,dot){
  b4MarkerPts().forEach(function(p){
    if(!near(p.x,p.z,150)) return;
    if(p.kind==='waypoint') dot(p.x,p.z,p.on?'#f2c96b':'#9fb4aa',3.4);
    else if(p.kind==='flight') dot(p.x,p.z,'#bfe8ff',3);
    else if(p.kind==='restoration') dot(p.x,p.z,p.on?'#7fc97f':'#c9a86a',3);
    else dot(p.x,p.z,'#ffd9a3',2.6);
  });
}

/* ---- Batch 4 travel: one card-list UI for waypoints/flight/airship/sea ---- */
var b4Travel=null; // scenic journey in progress {t,dur,from,to,label,onArrive}
function journeySeconds(x1,z1,x2,z2){ return Math.round(Math.max(25,Math.min(110,Math.hypot(x2-x1,z2-z1)/9))); }
function fmtJourney(sec){ return Math.floor(sec/60)+'m '+('0'+(sec%60)).slice(-2)+'s'; }
function openTravelUI(title,sub,cards){
  byId('travelTitle').textContent=title;
  byId('travelSub').textContent=sub;
  var list=byId('travelList'); list.innerHTML='';
  var exWrap=document.createElement('label'); exWrap.className='travel-express';
  exWrap.innerHTML='<input type="checkbox" id="travelExpress"> Express — double fare, instant arrival';
  list.appendChild(exWrap);
  cards.forEach(function(c){
    var btn=document.createElement('button'); btn.type='button';
    btn.className='travel-dest'+(c.locked?' locked':'');
    btn.innerHTML='<span class="td-icon">'+c.icon+'</span><span class="td-main"><b>'+c.name+'</b><small>'+c.sub+'</small></span>'
      +'<span class="td-fare">'+(c.here?'📍 Here':(c.locked?'🔒 Locked':(c.fare>0?c.fare+' silver coins':'Free')))+'<small>'+(c.journey||'')+'</small></span>';
    if(!c.locked) btn.addEventListener('click',function(){
      var ex=byId('travelExpress')&&byId('travelExpress').checked;
      closeModals(); c.go(!!ex);
    });
    list.appendChild(btn);
  });
  openModal('travelModal');
}
function startScenicTravel(dest,label,fare,express,onArrive){
  if(!player||!playerMesh) return false;
  if(fare>0){
    var cost=express?fare*2:fare;
    if(player.gold<cost){ toast('You need '+cost+' silver coins for that journey — you have '+player.gold+'. Quests, jobs and selling surplus earn more.',4200); return false; }
    player.gold-=cost;
  }
  var to=clearSpot(dest[0],dest[1],0.4);
  if(express||fare===0){
    playerMesh.position.set(to[0],standY(to[0],to[1]),to[1]); moveTarget=null;
    if(kinariMesh) kinariMesh.position.set(to[0]-1.4,standY(to[0]-1.4,to[1]+1),to[1]+1);
    toast(label+' — you arrive'+(express?' by express':'')+'.',3200);
    if(onArrive) onArrive();
    updateHUD(); saveGame(false); return true;
  }
  b4Travel={t:0,dur:7,from:[playerMesh.position.x,playerMesh.position.z],to:to,label:label,onArrive:onArrive};
  toast(label+' — sit back and enjoy the journey…',3600);
  updateHUD();
  return true;
}
function updateB4Travel(dt){
  if(!b4Travel||!playerMesh) return;
  b4Travel.t+=dt;
  var f=Math.min(1,b4Travel.t/b4Travel.dur), e=f*f*(3-2*f);
  var x=b4Travel.from[0]+(b4Travel.to[0]-b4Travel.from[0])*e;
  var z=b4Travel.from[1]+(b4Travel.to[1]-b4Travel.from[1])*e;
  var lift=Math.sin(f*Math.PI)*26;
  playerMesh.position.set(x,Math.max(groundY(x,z),0)+lift,z);
  playerMesh.rotation.y=Math.atan2(b4Travel.to[0]-b4Travel.from[0],b4Travel.to[1]-b4Travel.from[1]);
  if(kinariMesh) kinariMesh.position.set(x-1.4,playerMesh.position.y,z+1);
  if(f>=1){
    var done=b4Travel; b4Travel=null;
    playerMesh.position.set(done.to[0],standY(done.to[0],done.to[1]),done.to[1]); moveTarget=null;
    if(kinariMesh) kinariMesh.position.set(done.to[0]-1.4,standY(done.to[0]-1.4,done.to[1]+1),done.to[1]+1);
    toast(done.label+' — you arrive safely.',3400);
    if(done.onArrive) done.onArrive();
    updateHUD(); saveGame(false);
  }
}

/* ---- 19. Resonance waypoint structures ---- */
function waypointDefs(){
  var defs=[{id:'wp-crosshaven',region:null,name:'Crosshaven Resonance Waypoint',x:58,z:-38}];
  REGIONS.forEach(function(r){
    var o=B4_WAYPOINT_OFFSET[r.id];
    defs.push({id:'wp-'+r.id,region:r.id,name:r.name+' Resonance Waypoint',x:r.x+o[0],z:r.z+o[1]});
  });
  return defs;
}
function activateWaypoint(w){
  var b=b4();
  if(b.waypoints[w.id]){ openWaypointTravel(w); return; }
  b.waypoints[w.id]=true;
  if(w.region){ b.mapRevealed[w.region]=true; gainHonour(w.region,25,'waypoint'); }
  bumpStat('waypointStructures',1); checkAchievements();
  syncBatch4Visuals(true);
  toast('✦ '+w.name+' activated! '+(w.region?regionById(w.region).name+' is revealed on your map. ':'')+'Travel between activated waypoints is free — press Interact here again.',5200);
  tone(880,.35); updateHUD(); saveGame(false);
  openWaypointTravel(w);
}
function openWaypointTravel(fromW){
  var defs=waypointDefs(), b=b4();
  var cards=defs.map(function(w){
    var on=!!b.waypoints[w.id];
    var here=fromW&&w.id===fromW.id;
    return {icon:'◇',name:w.name,here:here,locked:!on||here,
      sub:here?'You are here':(on?'Activated — free resonance travel':'Not activated yet — find this structure in '+(w.region?regionById(w.region).name:'Crosshaven')+' and press Interact'),
      fare:0,journey:on&&!here?fmtJourney(journeySeconds(playerMesh.position.x,playerMesh.position.z,w.x,w.z)):'',
      go:function(){ startScenicTravel([w.x+3,w.z+3],w.name,0,true,function(){ bumpStat('waypointTrips',1); }); }};
  });
  openTravelUI('Resonance Waypoints','Free travel between activated structures. Activating one reveals its region on your map.',cards);
}
function ensureFmTravelBtn(){
  var bar=document.querySelector('.fm-waypoint-bar'); if(!bar||byId('fmTravelBtn')) return;
  var btn=document.createElement('button'); btn.className='btn'; btn.id='fmTravelBtn'; btn.type='button';
  btn.textContent='◇ Resonance travel';
  btn.addEventListener('click',function(){ openWaypointTravel(null); });
  bar.appendChild(btn);
}

/* ---- 20. Flight network ---- */
function flightDefs(){
  var defs=[{id:'flight-crosshaven',region:null,name:'Crosshaven Airship Port Roost',x:-70,z:-66,keeper:'Flight Keeper of Crosshaven'}];
  REGIONS.forEach(function(r){
    var o=B4_FLIGHT_OFFSET[r.id];
    defs.push({id:'flight-'+r.id,region:r.id,name:(r.id==='skyridge'?'Aerlith Sky Docks':r.name+' Flight Roost'),x:r.x+o[0],z:r.z+o[1],keeper:'Flight Keeper of '+r.name});
  });
  return defs;
}
function flightUnlocked(f){
  var b=b4();
  return !f.region||!!b.flightKeepers[f.id]||!!(player.visitedRegions&&player.visitedRegions[f.region])||!!b.flightRoutes[f.id];
}
function talkFlightKeeper(npc){
  var b=b4(), defs=flightDefs(), mine=null;
  defs.forEach(function(f){ if(f.id===npc.flightId) mine=f; });
  if(mine&&!b.flightKeepers[mine.id]){
    b.flightKeepers[mine.id]=true; b.flightRoutes[mine.id]=true;
    if(mine.region) gainHonour(mine.region,10,'flight keeper');
    toast(npc.name+': “Route opened, Explorer. Twelve silver coins a flight, wherever the roosts reach — express is double and instant.”',5200);
    saveGame(false);
  }
  openFlightUI(mine);
}
function openFlightUI(fromF){
  var defs=flightDefs();
  var cards=defs.map(function(f){
    var un=flightUnlocked(f), here=fromF&&f.id===fromF.id;
    return {icon:'🕊',name:f.name,here:here,locked:!un||here,
      sub:here?'You are here':(un?'Available — keeper met':'🔒 Meet the flight keeper in '+(f.region?regionById(f.region).name:'Crosshaven')+' first'),
      fare:12,journey:un&&!here?fmtJourney(journeySeconds(playerMesh.position.x,playerMesh.position.z,f.x,f.z)):'',
      go:function(express){
        var arrive=function(){
          bumpStat('flights',1); b4().flightRoutes[f.id]=true; if(f.region) gainHonour(f.region,5,'flight'); checkAchievements();
        };
        /* V2.6.38: a standard flight is the real balloon journey
           (flight-dock-v4.js) whenever it can run; express keeps
           the instant teleport, and any balloon unavailability
           falls back to the old scenic glide. */
        if(!express && fromF && window.__balloonFlight){
          if(window.__balloonFlight(fromF, f, arrive)){ saveGame(false); return; }
        }
        if(startScenicTravel([f.x+3,f.z+3],'Flight to '+f.name,12,express,arrive)) saveGame(false);
      }};
  });
  openTravelUI('Flight Network','Fare 12 silver coins. Express is double and instant; a standard flight is the balloon journey itself — you ride in the basket with the keeper at the burner.',cards);
}

/* ---- 23. Airship + sea travel ---- */
function portUnlocked(p){ return !p.region||!!(player.visitedRegions&&player.visitedRegions[p.region])||!!b4().travelUnlocked[p.id]; }
function openPortUI(kind,fromP){
  var ports=kind==='airship'?AIRSHIP_PORTS:SEA_PORTS;
  var fare=kind==='airship'?18:8;
  var cards=ports.map(function(p){
    var un=portUnlocked(p), here=fromP&&p.id===fromP.id;
    return {icon:p.icon,name:p.name,here:here,locked:!un||here,
      sub:here?'You are here':(un?'Available':'🔒 Visit '+(p.region?regionById(p.region).name:'Crosshaven')+' first to open this route'),
      fare:fare,journey:un&&!here?fmtJourney(journeySeconds(playerMesh.position.x,playerMesh.position.z,p.x,p.z)):'',
      go:function(express){
        if(startScenicTravel([p.x,p.z],(kind==='airship'?'Airship to ':'Boat to ')+p.name,fare,express,function(){
          bumpStat(kind==='airship'?'airshipTrips':'seaTrips',1); b4().travelUnlocked[p.id]=true;
          if(p.region) gainHonour(p.region,5,kind); checkAchievements();
        })) saveGame(false);
      }};
  });
  openTravelUI(kind==='airship'?'Airship Routes':'Sea Routes',
    (kind==='airship'?'Airships link Crosshaven, Aerlith and the regional masts.':'Boats sail the dashed sea routes between Crosshaven Harbour and the Azure Reach islands.')
    +' Fare '+fare+' silver coins; express double, instant.',cards);
}

/* ---- 21. Restoration ---- */
function companionAffinity(){ var d=getCompanionDef(); return d?d.element:null; }
function doRestoration(site){
  var step=restorationStep(site.id);
  if(step>=3){ toast(site.name+' — restored. '+site.done,4600); return; }
  if(step===1&&companionAffinity()!==site.need){
    toast(site.name+' — step 2 of 3: “'+site.steps[1]+'”. Your companion is '+(companionAffinity()||'none')+'; bring a '+site.need+' Kinari ('+site.talent+') as your companion. Steps unlock in order: 1 ✓ Clear · 2 🔒 '+site.need+' help · 3 🔒 Restore.',6200);
    return;
  }
  b4().restoration[site.id]=step+1;
  var r=regionById(site.region);
  if(step+1>=3){
    player.essence=(player.essence||0)+10; player.gold+=60;
    gainHonour(site.region,80,'restoration'); bumpStat('restorations',1); checkAchievements();
    syncBatch4Visuals(true);
    toast('🌱 '+site.name+' complete! '+site.done+' +10 Essence, +60 silver coins, '+r.name+' harmony '+regionHarmony(site.region)+'%. '+restorationDoneCount()+' / 8 restorations · '+regionsConnected()+' / 8 regions connected.',7000);
    tone(1046,.4);
  } else {
    gainHonour(site.region,20,'restoration step');
    toast('🌱 '+site.name+' — step '+(step+1)+' of 3 done: “'+site.steps[step]+'”. Next: “'+site.steps[step+1]+'”'+(step===0?' (needs a '+site.need+' companion)':'')+'.',5600);
    tone(784,.3);
  }
  syncBatch4Visuals(true); updateHUD(); saveGame(false);
}

/* ---- Batch 4 world building (instanced where repeated; no new lights) ---- */
var b4Built=false, b4CrystalMats={}, b4GrowthGroups=[], b4TownGroups={}, b4RestoreGroups={}, b4GrowthSig='';
function b4Mat(color,opts){ opts=opts||{}; return ART.std(color,{rough:opts.rough!=null?opts.rough:.85,metal:opts.metal||0,map:opts.map||null,emissive:opts.emissive||0,emissiveIntensity:opts.ei||0,flat:!!opts.flat}); }
var B4_STONE=b4Mat(0x9a938a,{rough:.95,map:ART.stoneTex}), B4_STONE_D=b4Mat(0x6f6a62,{rough:.95,map:ART.rockTex}),
    B4_WOOD=b4Mat(0x7a5230,{rough:.9,map:ART.woodTex}), B4_WOOD_D=b4Mat(0x54381f,{rough:.9,map:ART.woodTex}),
    B4_GOLD=b4Mat(0xd9a441,{rough:.4,metal:.55});
function b4Box(parent,mat,w,h,d,x,y,z,ry){ var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); if(ry)m.rotation.y=ry; m.castShadow=true; parent.add(m); return m; }
function b4Cyl(parent,mat,r1,r2,h,seg,x,y,z){ var m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,seg),mat); m.position.set(x,y,z); m.castShadow=true; parent.add(m); return m; }
function b4Dry(x,z){ var d=findDry(x,z,x,z); return d; }

function buildBatch4World(){
  if(b4Built||typeof scene==='undefined'||!scene) return;
  b4Built=true;
  window.__b4Interact=[]; window.__b4Waypoints=[]; window.__b4Flights=[]; window.__b4RestorationPts={};

  // Resonance waypoint structures: stone ring, leaning pillars, affinity crystal
  waypointDefs().forEach(function(w){
    var d=b4Dry(w.x,w.z); w.x=d[0]; w.z=d[1];
    var g=new THREE.Group(); var gy=groundY(w.x,w.z); g.position.set(w.x,gy,w.z);
    var accent=B4_ACCENT[w.region||'crosshaven'];
    b4Cyl(g,B4_STONE_D,3.4,3.8,.5,18,0,.25,0);
    b4Cyl(g,B4_STONE,2.7,3.0,.35,18,0,.62,0);
    for(var i=0;i<5;i++){
      var a=i/5*Math.PI*2;
      var pil=b4Box(g,B4_STONE,.62,3.4+((i*37)%3)*.5,.62,Math.cos(a)*2.55,2.0,Math.sin(a)*2.55,a);
      pil.rotation.z=Math.cos(a)*.07; pil.rotation.x=-Math.sin(a)*.07;
      b4Box(g,b4Mat(accent,{rough:.6}),.7,.34,.7,Math.cos(a)*2.55,3.85+((i*37)%3)*.5,Math.sin(a)*2.55,a);
    }
    b4Cyl(g,B4_STONE_D,.55,.85,1.5,8,0,1.5,0);
    var cm=b4Mat(0x8fa39a,{rough:.25,emissive:accent,ei:.12,flat:true});
    var cry=new THREE.Mesh(new THREE.OctahedronGeometry(.95),cm);
    cry.position.y=3.1; cry.scale.y=1.55; cry.castShadow=true; g.add(cry);
    cry.userData.noMerge=true; /* recoloured/animated on activation */
    b4CrystalMats[w.id]={mat:cm,mesh:cry,accent:accent};
    var ring=new THREE.Mesh(new THREE.TorusGeometry(1.5,.07,8,28),B4_GOLD);
    ring.position.y=3.1; ring.rotation.x=Math.PI/2.4; g.add(ring);
    var lb=labelSprite('◇ '+w.name.replace(' Resonance Waypoint',' Waypoint'),'#ffe9a3',7); lb.position.y=5.6; g.add(lb);
    archTag(g); scene.add(g);
    colliders.push({x:w.x,z:w.z,r:3.4});
    window.__b4Waypoints.push(w);
    /* V2.5.14: Blender waypoint exterior swaps into this group;
       ids, positions, travel, labels unchanged. */
    (window.__waypointSpots = window.__waypointSpots || []).push(
      {group:g, id:w.id, region:w.region, x:w.x, z:w.z});
    window.__b4Interact.push({x:w.x,z:w.z,kind:'waypoint',ref:w,icon:'◇',
      label:function(){ return b4().waypoints[w.id]?'Resonance travel':'Activate waypoint'; },
      sub:function(){ return w.name+(b4().waypoints[w.id]?' — activated':' — free, reveals '+(w.region?regionById(w.region).name:'Crosshaven')+' on your map'); }});
  });

  // Flight roosts + keeper NPCs
  flightDefs().forEach(function(f){
    var d=b4Dry(f.x,f.z); f.x=d[0]; f.z=d[1];
    var g=new THREE.Group(); g.position.set(f.x,groundY(f.x,f.z),f.z);
    var accent=B4_ACCENT[f.region||'crosshaven'];
    /* V2.6.38: the old roost structure (procedural platform/mast/
       flag, and the V2.5.17 Blender roost exterior that ports-v4
       swapped into this group) is REMOVED — the Meshy flight dock
       (flight-dock-v4.js) is now the flight point's structure.
       Only the floating name label stays; keeper, interact and
       the flight network itself are unchanged. The old centre
       collider went with the mast it belonged to. */
    var lb=labelSprite('🕊 '+f.name,'#bfe8ff',7); lb.position.y=6.0; g.add(lb);
    archTag(g); scene.add(g);
    /* ports-v4 counts this spot resolved-as-removed and never
       swaps a roost exterior in. */
    (window.__portSpots = window.__portSpots || []).push(
      {group:g, kind:'roost', region:f.region||'crosshaven', id:f.id});
    window.__b4Flights.push(f);
    // keeper stands beside the roost (talk opens the flight cards)
    var kd=b4Dry(f.x+2.6,f.z+1.6);
    var m=humanoid(0xc9976f,accent,0x201612,'short','standard','none',{name:'Flight Keeper',role:'flight keeper'});
    m.position.set(kd[0],groundY(kd[0],kd[1]),kd[1]); m.rotation.y=Math.atan2(f.x-kd[0],f.z-kd[1]);
    var kl=labelSprite(f.keeper,'#bfe8ff',6.5); kl.position.y=2.7; m.add(kl);
    scene.add(m);
    npcs.push({mesh:m,name:f.keeper,role:'flightkeeper',flightId:f.id,region:f.region,x:kd[0],z:kd[1]});
    colliders.push({x:kd[0],z:kd[1],r:.8,flightId:f.id,kind:'flightkeeper'});
    window.__b4Interact.push({x:f.x,z:f.z,kind:'flight',ref:f,icon:'🕊',
      label:function(){ return 'Flight network'; },
      sub:function(){ return f.name+' — 12 silver coins, express double'; }});
  });

  // Airship masts + sea dock posts (boarding points)
  AIRSHIP_PORTS.forEach(function(p){
    var d=b4Dry(p.x,p.z); p.x=d[0]; p.z=d[1];
    var g=new THREE.Group(); g.position.set(p.x,groundY(p.x,p.z),p.z);
    b4Cyl(g,B4_WOOD_D,.22,.34,7.5,8,0,3.75,0);
    b4Box(g,B4_WOOD,2.6,.16,.16,0,6.9,0);
    b4Box(g,b4Mat(0xb8432c,{rough:.8}),1.7,1.0,.06,.95,6.25,0);
    b4Cyl(g,B4_STONE,1.6,1.9,.45,12,0,.22,0);
    var lb=labelSprite('🎈 '+p.name,'#ffd9a3',7); lb.position.y=8.6; g.add(lb);
    archTag(g); scene.add(g); colliders.push({x:p.x,z:p.z,r:1.2});
    /* V2.5.17: Blender airship port swaps into this group;
       label, interact and collider unchanged. */
    (window.__portSpots = window.__portSpots || []).push(
      {group:g, kind:'airship', region:p.region||'crosshaven', id:p.id});
    window.__b4Interact.push({x:p.x,z:p.z,kind:'airship',ref:p,icon:'🎈',
      label:function(){ return 'Board airship'; }, sub:function(){ return p.name+' — routes from 18 silver coins'; }});
  });
  SEA_PORTS.forEach(function(p){
    var ox=p.x, oz=p.z;
    var d=b4Dry(p.x,p.z); p.x=d[0]; p.z=d[1];
    /* V2.5.17: heading toward the water (for the Blender pier):
       back toward the original offshore point, else the lowest
       ground within 8 units. */
    var hx=ox-p.x, hz=oz-p.z;
    if(Math.hypot(hx,hz)<0.5){
      hx=0; hz=1; var bestG=1e9;
      for(var si=0;si<16;si++){ var sa=si/16*Math.PI*2;
        var sg=groundY(p.x+Math.sin(sa)*8,p.z+Math.cos(sa)*8);
        if(sg<bestG){ bestG=sg; hx=Math.sin(sa); hz=Math.cos(sa); } }
    }
    var hl=Math.hypot(hx,hz)||1; hx/=hl; hz/=hl;
    var g=new THREE.Group(); g.position.set(p.x,groundY(p.x,p.z),p.z);
    b4Box(g,B4_WOOD,3.6,.28,1.8,0,.55,0);
    [-1.5,1.5].forEach(function(off){ b4Cyl(g,B4_WOOD_D,.14,.14,1.6,7,off,.1,.7); b4Cyl(g,B4_WOOD_D,.14,.14,1.6,7,off,.1,-.7); });
    b4Cyl(g,B4_WOOD,.13,.18,3.6,8,1.7,2.2,0);
    b4Box(g,b4Mat(0x2196c9,{rough:.8}),1.3,.8,.06,2.35,3.55,0);
    var lb=labelSprite('⛵ '+p.name,'#bff0dd',7); lb.position.y=5.0; g.add(lb);
    archTag(g); scene.add(g); colliders.push({x:p.x,z:p.z,r:1.3});
    /* V2.5.17: Blender sea port swaps into this group (pier aimed
       along hx/hz); label, interact and collider unchanged. */
    (window.__portSpots = window.__portSpots || []).push(
      {group:g, kind:'sea', region:p.region||'crosshaven', id:p.id, hx:hx, hz:hz});
    window.__b4Interact.push({x:p.x,z:p.z,kind:'sea',ref:p,icon:'⛵',
      label:function(){ return 'Board boat'; }, sub:function(){ return p.name+' — sea routes from 8 silver coins'; }});
  });

  // Restoration sites: marker stone + dressing that appears as steps complete
  RESTORATION_DEFS.forEach(function(site){
    var r=regionById(site.region);
    var d=b4Dry(r.x+site.off[0],r.z+site.off[1]);
    site.x=d[0]; site.z=d[1];
    window.__b4RestorationPts[site.id]=[site.x,site.z];
    var g=new THREE.Group(); g.position.set(site.x,groundY(site.x,site.z),site.z);
    var accent=B4_ACCENT[site.region];
    b4Cyl(g,B4_STONE_D,2.6,3.1,.45,16,0,.22,0);
    var stone=b4Box(g,B4_STONE,1.0,2.2,.55,0,1.45,0,.4);
    b4Box(g,b4Mat(accent,{rough:.5,emissive:accent,ei:.25}),.55,.55,.12,0,1.9,.3,.4);
    var lb=labelSprite('🌱 '+site.name,'#d8f0d0',7); lb.position.y=3.9; g.add(lb);
    g.userData.woType='restoration-stone'; (window.__woSpots=window.__woSpots||[]).push(g);
    scene.add(g); colliders.push({x:site.x,z:site.z,r:1.6});
    // restored dressing (hidden until complete; partial at step 2)
    var dg=new THREE.Group(); dg.position.copy(g.position);
    var flowerGeo=new THREE.SphereGeometry(.17,7,6);
    var flowers=new THREE.InstancedMesh(flowerGeo,b4Mat(0xffffff,{rough:.7}),54);
    var dummy=new THREE.Object3D(), col=new THREE.Color();
    var palette=[0xff8fb3,0xffd166,0xffffff,accent,0xc39bd3];
    for(var i=0;i<54;i++){
      var a=i*2.399, dist=1.6+((i*53)%40)/10;
      var fx=Math.cos(a)*dist, fz=Math.sin(a)*dist;
      dummy.position.set(fx,.42+((i*29)%10)/28,fz); dummy.scale.setScalar(.8+((i*17)%10)/14);
      dummy.updateMatrix(); flowers.setMatrixAt(i,dummy.matrix);
      flowers.setColorAt(i,col.setHex(palette[i%palette.length]));
    }
    dg.add(flowers);
    var tuftGeo=new THREE.ConeGeometry(.34,1.0,6);
    var tufts=new THREE.InstancedMesh(tuftGeo,b4Mat(0x4e9a4e,{rough:.9,flat:true}),36);
    for(var j=0;j<36;j++){
      var a2=j*2.7, d2=1.4+((j*41)%44)/10;
      dummy.position.set(Math.cos(a2)*d2,.5,Math.sin(a2)*d2);
      dummy.scale.setScalar(.8+((j*13)%10)/12); dummy.rotation.set(0,a2,0); dummy.updateMatrix();
      tufts.setMatrixAt(j,dummy.matrix);
    }
    dg.add(tufts);
    var pool=new THREE.Mesh(new THREE.CircleGeometry(2.1,20),
      new THREE.MeshStandardMaterial({color:0x3fa7c9,roughness:.15,metalness:.1,transparent:true,opacity:.85}));
    pool.rotation.x=-Math.PI/2; pool.position.set(3.4,.14,2.2); dg.add(pool);
    for(var k=0;k<5;k++){
      var cr=new THREE.Mesh(new THREE.OctahedronGeometry(.3),b4Mat(accent,{rough:.3,emissive:accent,ei:.7,flat:true}));
      var a3=k/5*Math.PI*2; cr.position.set(Math.cos(a3)*2.9,.65,Math.sin(a3)*2.9); cr.scale.y=1.6; dg.add(cr);
    }
    dg.visible=false; scene.add(dg);
    b4RestoreGroups[site.id]=dg;
    window.__b4Interact.push({x:site.x,z:site.z,kind:'restoration',ref:site,icon:'🌱',
      label:function(){ var s=restorationStep(site.id); return s>=3?site.name+' — restored':'Restore: '+site.name; },
      sub:function(){ var s=restorationStep(site.id); return s>=3?'Harmony '+regionHarmony(site.region)+'%':'Step '+(s+1)+' of 3 — '+site.steps[s]; }});
  });

  buildGrowthAndSignposts();
  syncBatch4Visuals(true);
}

function buildGrowthAndSignposts(){
  // Crosshaven growth tiers: one group per reconnected region (0..8).
  // Instanced planters/banners keep draw calls flat; groups toggle visible.
  var bannerCols=[0x4caf50,0x8e6cc8,0x2196c9,0xb07a3c,0xf2c230,0xe4572e,0x7fd4e8,0xa8d8f0];
  for(var tier=0;tier<8;tier++){
    var g=new THREE.Group();
    var a0=tier/8*Math.PI*2+.35;
    // two banner poles flanking a plaza approach
    [-0.16,0.16].forEach(function(da){
      var a=a0+da, px=Math.cos(a)*46, pz=Math.sin(a)*46;
      for(var sh=0;sh<10&&inTownBuilding(px,pz,1);sh++){ a+=.12; px=Math.cos(a)*46; pz=Math.sin(a)*46; }
      var d=b4Dry(px,pz);
      colliders.push({x:d[0],z:d[1],r:.35,kind:'pole'}); addSolid(d[0],d[1],.6,'pole');
      var pole=new THREE.Group(); pole.position.set(d[0],groundY(d[0],d[1]),d[1]); pole.userData.woType='banner-pole'; pole.userData.noMergeGroup=true; (window.__woSpots=window.__woSpots||[]).push(pole);
      b4Cyl(pole,B4_WOOD_D,.11,.15,5.6,7,0,2.8,0);
      b4Box(pole,b4Mat(bannerCols[tier],{rough:.85}),1.15,2.3,.06,.62,4.15,0);
      b4Box(pole,B4_GOLD,.2,.2,.2,0,5.75,0);
      g.add(pole);
    });
    // a market stall appears from tier 2, a harbour boat from tier 4
    if(tier>=2){
      var sa=a0+.9, sx=Math.cos(sa)*58, sz=Math.sin(sa)*58;
      for(var sh2=0;sh2<16&&(inTownPlan(sx,sz,0)||!solidClear(sx,sz,2.2));sh2++){ sa+=.14; sx=Math.cos(sa)*58; sz=Math.sin(sa)*58; }
      var sd=b4Dry(sx,sz); addSolid(sd[0],sd[1],2.2,'stall');
      var stall=new THREE.Group(); stall.position.set(sd[0],groundY(sd[0],sd[1]),sd[1]); stall.rotation.y=-sa;
      b4Box(stall,B4_WOOD,3.2,.95,1.5,0,.55,0);
      var awn=b4Box(stall,b4Mat(bannerCols[tier],{rough:.85}),3.7,.13,2.1,0,2.25,0); awn.rotation.z=.07;
      [-1.55,1.55].forEach(function(off){ b4Cyl(stall,B4_WOOD_D,.07,.07,2.3,6,off,1.15,.8); });
      g.add(stall); colliders.push({x:sd[0],z:sd[1],r:1.9,kind:'stall'});
    }
    if(tier>=4){
      var ba=.5+tier*.55, bx2=Math.cos(ba)*168, bz2=Math.sin(ba)*168;
      var boat=new THREE.Group(); boat.position.set(bx2,.15,bz2); boat.rotation.y=ba+1.2; boat.userData.woType='sailboat'; (window.__woSpots=window.__woSpots||[]).push(boat);
      b4Box(boat,B4_WOOD_D,1.8,.75,4.6,0,.2,0);
      b4Cyl(boat,B4_WOOD_D,.06,.06,3.6,6,0,2.1,0);
      b4Box(boat,b4Mat(0xf2ead6,{rough:.9}),.06,2.3,1.8,0,2.0,.35);
      g.add(boat);
    }
    // instanced planters ring segment for this tier
    var planterGeo=new THREE.CylinderGeometry(.55,.42,.7,9);
    var planters=new THREE.InstancedMesh(planterGeo,b4Mat(0xa85f3c,{rough:.9}),6); planters.name='wo-planters';
    var dummy=new THREE.Object3D();
    for(var pi=0;pi<6;pi++){
      var pa=a0-.3+pi*.12, pr=36+((pi*31)%14);
      for(var sh3=0;sh3<10&&inTownBuilding(Math.cos(pa)*pr,Math.sin(pa)*pr,.8);sh3++) pa+=.1;
      var pd=b4Dry(Math.cos(pa)*pr,Math.sin(pa)*pr);
      dummy.position.set(pd[0],groundY(pd[0],pd[1])+.35,pd[1]);
      dummy.scale.setScalar(1); dummy.rotation.set(0,0,0); dummy.updateMatrix();
      planters.setMatrixAt(pi,dummy.matrix);
    }
    g.add(planters);
    g.visible=false; archTag(g); scene.add(g); b4GrowthGroups.push(g);
  }
  // Region town dressing: bunting + planters once attuned / honoured
  REGIONS.forEach(function(r){
    var g=new THREE.Group(); var accent=B4_ACCENT[r.id];
    var plan=townPlan(r.id);
    [[0,13.5],[0,-13.5],[13.5,0],[-13.5,0]].forEach(function(off,i){
      var tp=townPoint(plan,off[0],off[1]), d=b4Dry(tp[0],tp[1]);
      colliders.push({x:d[0],z:d[1],r:.35,kind:'pole'}); addSolid(d[0],d[1],.6,'pole');
      var pole=new THREE.Group(); pole.position.set(d[0],groundY(d[0],d[1]),d[1]);
      b4Cyl(pole,B4_WOOD_D,.1,.14,4.6,7,0,2.3,0);
      b4Box(pole,b4Mat(accent,{rough:.85}),1.9,.55,.06,.95,4.15,0);
      b4Cyl(pole,b4Mat(0xa85f3c,{rough:.9}),.55,.42,.7,9,.8,.35,.5);
      g.add(pole);
    });
    g.visible=false; archTag(g); scene.add(g); b4TownGroups[r.id]=g;
  });
  // Signposts: Crosshaven gates + road midpoints, with distances
  REGIONS.forEach(function(r){
    var ang=Math.atan2(r.z,r.x), dist=Math.round(Math.hypot(r.x,r.z));
    [[Math.cos(ang)*152,Math.sin(ang)*152,'→ '+r.name+' · '+dist+'m'],
     [r.x*.55,r.z*.55,'→ '+r.name+' · '+Math.round(dist*.45)+'m  ·  ← Crosshaven · '+Math.round(dist*.55)+'m']].forEach(function(sp){
      var d=b4Dry(sp[0],sp[1]);
      var g=new THREE.Group(); g.position.set(d[0],groundY(d[0],d[1]),d[1]); g.rotation.y=-ang+Math.PI/2;
      g.userData.woType='signpost'; (window.__woSpots=window.__woSpots||[]).push(g);
      b4Cyl(g,B4_WOOD_D,.12,.16,3.1,7,0,1.55,0);
      var board=b4Box(g,B4_WOOD,2.5,.62,.1,0,2.65,0); board.rotation.z=.03;
      b4Box(g,B4_GOLD,.24,.24,.14,0,3.25,0);
      /* V3: second finger board + hanging lantern */
      var board2=b4Box(g,B4_WOOD,2.1,.55,.1,-.2,1.95,0); board2.rotation.z=-.04;
      b4Box(g,b4Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9}),.26,.36,.26,1.05,2.95,.18);
      var lb=labelSprite(sp[2],'#ffe9a3',6.5); lb.position.y=3.9; g.add(lb);
      archTag(g); scene.add(g); colliders.push({x:d[0],z:d[1],r:.7,kind:'signpost'}); addSolid(d[0],d[1],.8,'signpost');
    });
  });
}

function syncBatch4Visuals(force){
  if(!player) return;
  ensureBatch4(player);
  var b=player.batch4;
  Object.keys(b4CrystalMats).forEach(function(id){
    var c=b4CrystalMats[id], on=!!b.waypoints[id];
    c.mat.emissiveIntensity=on?1.15:.12;
    c.mat.color.setHex(on?c.accent:0x8fa39a);
  });
  var sig=bandCount()+'|'+REGIONS.map(function(r){ return (player.band&&player.band[r.id]?1:0)+honourLevel(r.id); }).join(',')+'|'+RESTORATION_DEFS.map(function(d){ return restorationStep(d.id); }).join(',');
  if(!force&&sig===b4GrowthSig) return;
  b4GrowthSig=sig;
  b4GrowthGroups.forEach(function(g,i){ g.visible=bandCount()>i; });
  REGIONS.forEach(function(r){
    var g=b4TownGroups[r.id]; if(g) g.visible=!!(player.band&&player.band[r.id])||honourLevel(r.id)>=2;
  });
  RESTORATION_DEFS.forEach(function(d){
    var g=b4RestoreGroups[d.id]; if(!g) return;
    var step=restorationStep(d.id);
    g.visible=step>=2;
    g.scale.setScalar(step>=3?1:.55);
  });
}

function nearestBatch4(range){
  if(!playerMesh||!window.__b4Interact) return null;
  var px=playerMesh.position.x, pz=playerMesh.position.z, best=null, bd=range;
  window.__b4Interact.forEach(function(it){
    var d=Math.hypot(it.x-px,it.z-pz);
    if(d<bd){ bd=d; best=it; }
  });
  if(!best) return null;
  return {kind:'b4',target:best,icon:best.icon,label:best.label(),sub:best.sub()};
}
function doBatch4Interact(it){
  if(!it) return;
  if(it.kind==='waypoint') activateWaypoint(it.ref);
  else if(it.kind==='flight'){
    var b=b4();
    if(!b.flightKeepers[it.ref.id]){ b.flightKeepers[it.ref.id]=true; b.flightRoutes[it.ref.id]=true; saveGame(false); }
    openFlightUI(it.ref);
  }
  else if(it.kind==='airship'){ b4().travelUnlocked[it.ref.id]=true; openPortUI('airship',it.ref); }
  else if(it.kind==='sea'){ b4().travelUnlocked[it.ref.id]=true; openPortUI('sea',it.ref); }
  else if(it.kind==='restoration') doRestoration(it.ref);
}
var b4TickT=0;
function updateBatch4(dt,t){
  updateB4Travel(dt);
  /* V2.6.38: the balloon flight controller (flight-dock-v4.js)
     ticks here — after movement, colliders and the Kinari follow
     have run, so its per-frame writes are what render. */
  if(window.__flightTick){ try{ window.__flightTick(dt); }catch(e){} }
  b4TickT-=dt;
  if(b4TickT<=0){ b4TickT=1.2; syncBatch4Visuals(false); }
  // gentle crystal bob (transform only — no lights, no allocations)
  var wps=window.__b4Waypoints||[];
  for(var i=0;i<wps.length;i++){
    var c=b4CrystalMats[wps[i].id];
    if(c&&c.mesh){ c.mesh.position.y=3.1+Math.sin(t*1.4+i)*.14; c.mesh.rotation.y=t*.7+i; }
  }
}

/* ---- Batch 4 test hooks ---- */
window.__testFogMap=function(){
  var known={}, unknown=[];
  REGIONS.forEach(function(r){ known[r.id]=mapKnown(r.id); if(!known[r.id]) unknown.push(r.id); });
  openFullMap();
  var panel=byId('fmQuestPanel');
  return {ok:!!panel&&panel.textContent.indexOf('Active Quests')>=0&&panel.textContent.indexOf('Next Main Goal')>=0,
    known:known,unknown:unknown,homeKnown:mapKnown(player.homeRegion),crosshavenKnown:mapKnown('crosshaven'),
    panelText:panel?panel.textContent.slice(0,220):'',connected:regionsConnected()};
};
window.__testWaypoints=function(opts){
  opts=opts||{};
  var defs=window.__b4Waypoints||waypointDefs();
  var wet=defs.filter(function(w){ return isWet(w.x,w.z,1); }).map(function(w){ return w.id; });
  var res={ok:defs.length===9&&wet.length===0,count:defs.length,wet:wet,
    activated:Object.keys(b4().waypoints).filter(function(k){ return b4().waypoints[k]; })};
  if(opts.activate){
    var w=defs.filter(function(d){ return d.region===opts.activate; })[0]||defs[0];
    var before=mapKnown(w.region||'crosshaven');
    activateWaypoint(w); closeModals();
    res.activatedNow=!!b4().waypoints[w.id]; res.revealedBefore=before;
    res.revealedAfter=w.region?mapKnown(w.region):true;
    res.ok=res.ok&&res.activatedNow&&res.revealedAfter;
  }
  return res;
};
window.__testFlight=function(opts){
  opts=opts||{};
  var defs=window.__b4Flights||flightDefs();
  var wet=defs.filter(function(f){ return isWet(f.x,f.z,1); }).map(function(f){ return f.id; });
  var res={ok:defs.length===9&&wet.length===0,count:defs.length,wet:wet,
    keepers:defs.filter(function(f){ return flightUnlocked(f); }).map(function(f){ return f.id; })};
  if(opts.open){ openFlightUI(defs[0]); var list=byId('travelList');
    res.cards=list?list.querySelectorAll('.travel-dest').length:0;
    res.lockedCards=list?list.querySelectorAll('.travel-dest.locked').length:0;
    res.hasFare12=list?list.textContent.indexOf('12 silver coins')>=0:false;
    res.ok=res.ok&&res.cards===9&&res.hasFare12;
    if(!opts.keepOpen) closeModals();
  }
  if(opts.flyTo){
    var dest=defs.filter(function(f){ return f.region===opts.flyTo; })[0];
    player.gold=Math.max(player.gold,100);
    b4().flightKeepers[dest.id]=true;
    var px=playerMesh.position.x, pz=playerMesh.position.z;
    startScenicTravel([dest.x+3,dest.z+3],'Flight to '+dest.name,12,true,function(){ bumpStat('flights',1); });
    res.flewFrom=[Math.round(px),Math.round(pz)];
    res.flewTo=[Math.round(playerMesh.position.x),Math.round(playerMesh.position.z)];
    res.arrivalWet=isWet(playerMesh.position.x,playerMesh.position.z,0);
    res.ok=res.ok&&!res.arrivalWet;
  }
  return res;
};
window.__testRestoration=function(opts){
  opts=opts||{};
  var res={ok:RESTORATION_DEFS.length===8,sites:RESTORATION_DEFS.map(function(d){
    return {id:d.id,region:d.region,step:restorationStep(d.id),harmony:regionHarmony(d.region),
      wet:window.__b4RestorationPts&&window.__b4RestorationPts[d.id]?isWet(window.__b4RestorationPts[d.id][0],window.__b4RestorationPts[d.id][1],1):null};
  }),done:restorationDoneCount(),connected:regionsConnected()};
  res.ok=res.ok&&res.sites.every(function(s){ return s.wet===false; });
  if(opts.complete){
    var site=RESTORATION_DEFS.filter(function(d){ return d.region===opts.complete; })[0]||RESTORATION_DEFS[0];
    // step 1 (no companion requirement), then verify step 2 gating, then
    // temporarily bond a companion of the needed affinity if required
    if(restorationStep(site.id)===0) doRestoration(site);
    var gated=false;
    if(companionAffinity()!==site.need){
      var beforeStep=restorationStep(site.id);
      doRestoration(site);
      gated=restorationStep(site.id)===beforeStep;
      var donor=Object.keys(KINARI).filter(function(id){ return KINARI[id].element===site.need&&KINARI[id].stage===1; })[0];
      var inst=makeKinariInstance(donor); player.collection.push(inst); player.activeKinariId=inst.id;
      refreshCompanionMesh();
    }
    var guard=0;
    while(restorationStep(site.id)<3&&guard++<4) doRestoration(site);
    res.completed=site.id; res.stepAfter=restorationStep(site.id);
    res.gatedWithoutCompanion=gated; res.harmonyAfter=regionHarmony(site.region);
    res.dressingVisible=!!(b4RestoreGroups[site.id]&&b4RestoreGroups[site.id].visible);
    res.ok=res.ok&&res.stepAfter===3&&res.dressingVisible;
  }
  return res;
};
window.__testGrowth=function(){
  var visible=b4GrowthGroups.filter(function(g){ return g.visible; }).length;
  var towns=REGIONS.filter(function(r){ return b4TownGroups[r.id]&&b4TownGroups[r.id].visible; }).map(function(r){ return r.id; });
  var portsWet=AIRSHIP_PORTS.concat(SEA_PORTS).filter(function(p){ return isWet(p.x,p.z,0); }).map(function(p){ return p.id; });
  return {ok:b4GrowthGroups.length===8&&visible===Math.min(8,bandCount())&&portsWet.length===0,
    tiers:b4GrowthGroups.length,visibleTiers:visible,connected:bandCount(),townDressing:towns,
    airshipPorts:AIRSHIP_PORTS.length,seaPorts:SEA_PORTS.length,portsWet:portsWet,
    interactables:(window.__b4Interact||[]).length};
};

/* =====================================================================
   BATCH 5 — Unity Trials, quest spine + named quests, Severance +
   abomination bosses, NPC roles + forage crops, Kinari Codex.
   Items 24-27 + 32 of Phil's approved programme. Builds on Batches
   1-4; state lives in player.batch5 (saved, old saves backfilled).
   Gating choices: a region's trial needs registration (Crosshaven
   desk) + that region's sanctuary attuned. Winning the trial earns
   the sigil and draws out the region's abomination at the same arena
   (trial finale, fought when ready). Project Unity needs all eight
   sigils AND all eight abominations, in Crosshaven. No new point
   lights; bosses/trial shades reuse the shade rig + AI.
   ===================================================================== */
var TRIAL_DEFS={
 greenhollow:{name:'Trial of Patience',motto:'Rooted places. Brighter tomorrows.',keeper:'Keeper Rowan',arena:[-40,62]},
 azure:{name:'Trial of Adaptation',motto:'Oceans connect people.',keeper:'Keeper Maren',arena:[-64,-38]},
 stonefall:{name:'Trial of Strength',motto:'Stronger grounds. Brighter futures.',keeper:'Keeper Bramwell',arena:[58,58]},
 stormvale:{name:'Trial of Momentum',motto:'Power moves us forward.',keeper:'Keeper Sable',arena:[-58,58]},
 embercrag:{name:'Trial of Resolve',motto:'Fiery paths. Stronger souls.',keeper:'Keeper Asha',arena:[52,-52]},
 skyridge:{name:'Trial of Agility',motto:'Higher together.',keeper:'Keeper Wrenna',arena:[-52,-34]},
 frostmere:{name:'Trial of Control',motto:'Still places. Stronger people.',keeper:'Keeper Ilya',arena:[54,40]},
 duskmire:{name:'Trial of Perception',motto:'Deeper roots. Brighter tomorrows.',keeper:'Keeper Odette',arena:[58,-52]}
};
var CROP_DEFS={
 greenhollow:{id:'heartberry',name:'Heartberry',icon:'🍓',color:0xe2547a,price:9},
 azure:{id:'tidepear',name:'Tidepear',icon:'🍐',color:0x4aa3c7,price:9},
 stonefall:{id:'pebblenut',name:'Pebblenut',icon:'🌰',color:0xb08d57,price:8},
 skyridge:{id:'cloudplum',name:'Cloudplum',icon:'🫐',color:0x9fd8e8,price:11},
 frostmere:{id:'frostbell',name:'Frostbell',icon:'🔔',color:0xdceef5,price:11},
 stormvale:{id:'sparkpod',name:'Sparkpod',icon:'⚡',color:0xf2d13c,price:10},
 embercrag:{id:'emberpod',name:'Emberpod',icon:'🌶',color:0xe0654f,price:10},
 duskmire:{id:'mooncap',name:'Mooncap',icon:'🍄',color:0xa68ae0,price:11}
};
var ROLE_NPCS=[
 {region:'greenhollow',name:'Fern the Sanctuary Gardener',role:'Sanctuary Gardener',off:[16,-16],tunic:0x2e6b4f,
  line:'The sanctuary garden feeds half of Fernbridge now. Heartberries grow wild on the Meadow Trail side — gather them kindly, they regrow. I buy forage, and I keep Sweetbloom Berries for travellers.',hint:'Bond a Verdant Kinari here, then try the Garden job at the sanctuary — Good matches earn half as much again.'},
 {region:'azure',name:'Tomas the Harbour Keeper',role:'Harbour Keeper',off:[14,10],tunic:0x2e5f8a,
  line:'Sapphire Bay harbour, at your service. Tidepears ripen along the shore paths, and Azure Bloom Shells wash up after calm tides — the Rangers pay well for those, mind.',hint:'Boats sail the dashed sea routes from here. Meet a flight keeper to open the sky routes too.'},
 {region:'stonefall',name:'Greta the Stonemason',role:'Stonemason',off:[12,-18],tunic:0x7a6a4d,
  line:'Stonefall stone built half of Crosshaven. Pebblenuts grow in the terrace cracks — hard little things, good eating. I buy forage and sell salves to quarry folk.',hint:'A Terra companion can Smash cracked rock at talent spots. The Great Quarry is east of here.'},
 {region:'stormvale',name:'Vessa the Storm Warden',role:'Storm Warden',off:[-16,14],tunic:0x5d6b8a,
  line:'I keep Voltstead\'s conductor tower drinking the lightning so the town doesn\'t have to. Sparkpods grow where the moor crackles — gather them between storms.',hint:'Storm Kinari glow with Stormlight at night when ridden. The Trial of Momentum arena is south-west of Voltstead.'},
 {region:'embercrag',name:'Hollis the Forge Tender',role:'Forge Tender',off:[-14,16],tunic:0x7a2e2e,
  line:'Cinderhold\'s forges never cool on my watch. Emberpods grow in the warm ash — mind your fingers. I buy forage; the forge sells salves and treats.',hint:'Elder Kaen keeps the Ashen Plateau. An Ember companion can walk lava when ridden.'},
 {region:'frostmere',name:'Sanna the Trail Guide',role:'Trail Guide',off:[16,14],tunic:0x9fc3d4,
  line:'I guide walkers over the Ice Bridge and up Aurora Ridge. Frostbells ring faintly in the cold — that\'s how you find them under snow.',hint:'Frost Kinari can walk ice when ridden. Dress warm, and rest at sanctuaries — the Rest job heals Kinari.'},
 {region:'duskmire',name:'Moth the Marsh Herbalist',role:'Marsh Herbalist',off:[16,-12],tunic:0x5a4a72,
  line:'Mooncaps glow in the Mirewoods, dearie. Pick them gentle and they\'ll glow again in a few minutes. I buy forage and sell tonics to the brave.',hint:'Veil barriers hide in Duskmire. An Umbral companion\'s Veil Sense — or Veilwalk while riding — gets you through.'}
];
var SEVERANCE_NPCS=[
 {id:'researcher',name:'Essence Researcher',x:66,z:72,tunic:0x2a2536,
  line:'Fascinating. Your Band\'s segments light in sequence, yet the essence readings spike before each attunement — as if something is listening. I study essence for the Trials, Explorer. Purely academic. Purely.'},
 {id:'engineer',name:'Construct Engineer',region:'stonefall',off:[44,44],tunic:0x2a2536,
  line:'Quarry stone, essence cores, resonance frames — hypothetically, a Kinari shape could be built rather than bonded. Hypothetically. You didn\'t hear it from me, and I was never here.'},
 {id:'observer',name:'Trial Observer',x:-34,z:8,tunic:0x2a2536,
  line:'I observe the Trials for the Chairman. Every bond you show us is recorded — your Kinari\'s strengths, habits, limits. For fairness, of course. Only for fairness.'},
 {id:'handler',name:'Containment Handler',region:'duskmire',off:[-58,42],tunic:0x2a2536,
  line:'Easy now. The Mire holds things that were made, not born, and my job is keeping them held. If you win the Trial of Perception… well. You\'ll see what gets loose.'}
];
var b5Built=false, b5Runtime={trial:null,boss:null,prevX:null,prevZ:null,tick:0,arenaInside:null,arenaMode:null};
var b5ArenaPts={}, b5ForageNodes=[], b5ShellNodes=[], b5QuestMarkers=[];

function ensureBatch5(p){
  if(!p) return;
  if(!p.batch5||typeof p.batch5!=='object') p.batch5={};
  var b=p.batch5;
  if(typeof b.registered!=='boolean') b.registered=false;
  ['sigils','trialWins','trialBest','abominations','quests','forage','shellsTaken','severanceMet'].forEach(function(k){
    if(!b[k]||typeof b[k]!=='object') b[k]={};
  });
  if(typeof b.projectUnity!=='boolean') b.projectUnity=false;
  if(typeof b.chairmanRevealed!=='boolean') b.chairmanRevealed=false;
  if(!b.dex||typeof b.dex!=='object') b.dex={};
  if(!b.dex.everBonded||typeof b.dex.everBonded!=='object') b.dex.everBonded={};
  if(!b.dex.transferred||typeof b.dex.transferred!=='object') b.dex.transferred={};
  // Dex backfill: owned-now counts are a floor for ever-bonded, and a
  // bonded Codex entry means at least one was bonded at some point.
  var owned={};
  if(Array.isArray(p.collection)) p.collection.forEach(function(inst){ if(inst&&inst.species) owned[inst.species]=(owned[inst.species]||0)+1; });
  Object.keys(owned).forEach(function(sp){ b.dex.everBonded[sp]=Math.max(b.dex.everBonded[sp]||0,owned[sp]); });
  if(p.codex) Object.keys(p.codex).forEach(function(sp){ if(p.codex[sp]==='bonded') b.dex.everBonded[sp]=Math.max(b.dex.everBonded[sp]||0,1); });
  if(!p.items||typeof p.items!=='object') p.items={};
  Object.keys(CROP_DEFS).forEach(function(r){ var id=CROP_DEFS[r].id; if(typeof p.items[id]!=='number') p.items[id]=0; });
  if(typeof p.items.azureBloomShell!=='number') p.items.azureBloomShell=0;
}
function b5(){ ensureBatch5(player); return player.batch5; }
function sigilCount(){ return Object.keys(b5().sigils).length; }
function abominationCount(){ return Object.keys(b5().abominations).length; }
function dexNoteBonded(species){ if(!player||!species) return; ensureBatch5(player); player.batch5.dex.everBonded[species]=(player.batch5.dex.everBonded[species]||0)+1; }
function dexNoteTransferred(species){ if(!player||!species) return; ensureBatch5(player); player.batch5.dex.transferred[species]=(player.batch5.dex.transferred[species]||0)+1; }

/* ---------- generic modal with buttons (registration, quests, shops) ---------- */
function openB5Modal(title, bodyHTML, buttons){
  byId('b5Title').textContent=title;
  byId('b5Body').innerHTML=bodyHTML;
  var wrap=byId('b5Btns'); wrap.innerHTML='';
  (buttons||[]).forEach(function(btn){
    var el=document.createElement('button'); el.type='button';
    el.className='btn'+(btn.primary?' primary':''); el.textContent=btn.label;
    if(btn.disabled) el.disabled=true;
    el.addEventListener('click',function(){ if(btn.fn) btn.fn(); });
    wrap.appendChild(el);
  });
  openModal('b5Modal');
}
function grantReward(r,label){
  if(!r) return '';
  var parts=[];
  if(r.coins){ player.gold+=r.coins; parts.push(r.coins+' Coins'); }
  if(r.essence){ player.essence+=r.essence; parts.push(r.essence+' Essence'); }
  if(r.xp){ gainXP(r.xp); parts.push(r.xp+' XP'); }
  if(r.item){ ensureBatch5(player); player.items[r.item.id]=(player.items[r.item.id]||0)+r.item.n; parts.push(r.item.n+'× '+r.item.name); }
  if(r.equipment){
    ensureBatch2(player);
    if(player.equipmentOwned.indexOf(r.equipment.id)<0){ player.equipmentOwned.push(r.equipment.id); parts.push(r.equipment.name+' (Bag → Equipment)'); }
    else { player.gold+=60; parts.push('60 Coins (you already own the '+r.equipment.name+')'); }
  }
  if(r.honour) gainHonour(r.honour.region,r.honour.pts,label||'quest');
  return parts.join(' · ');
}

/* ---------- world building ---------- */
function b5Mat(color,opts){ return b4Mat(color,opts); }
function crackedDiamond(parent,x,y,z,scale){
  var g=new THREE.Group(); g.position.set(x,y,z);
  var mat=b5Mat(0x8a6fc9,{rough:.3,emissive:0x5a439e,ei:.55,flat:true});
  var top=new THREE.Mesh(new THREE.OctahedronGeometry(.5*scale),mat); top.scale.y=1.5; top.position.y=.28*scale; g.add(top);
  var bot=new THREE.Mesh(new THREE.OctahedronGeometry(.42*scale),mat); bot.scale.y=1.4; bot.position.y=-.42*scale; bot.position.x=.14*scale; bot.rotation.z=.35; g.add(bot);
  parent.add(g); return g;
}
function severanceBanner(parent,x,z,ry){
  var g=new THREE.Group(); g.userData.woType='severance-banner'; (window.__woSpots=window.__woSpots||[]).push(g); var d=findDry(x,z,x,z); g.position.set(d[0],groundY(d[0],d[1]),d[1]); g.rotation.y=ry||0;
  b4Cyl(g,b5Mat(0x3a3348,{rough:.9}),.09,.12,4.6,7,0,2.3,0);
  b4Box(g,b5Mat(0x241b3a,{rough:.95}),1.7,2.3,.07,0,3.1,0);
  crackedDiamond(g,0,3.25,.12,1);
  parent.add(g); return g;
}
function b5NPC(def,x,z){
  var d=findDry(x,z,x,z); x=d[0]; z=d[1];
  var hpList=window.__housePts||[];
  for(var i=0;i<hpList.length;i++){ var dx=x-hpList[i][0],dz=z-hpList[i][1];
    if(dx*dx+dz*dz<64){ x+=(dx>=0?9.5:-9.5); z+=(dz>=0?5:-5); var d2=findDry(x,z,x,z); x=d2[0]; z=d2[1]; } }
  var m=humanoid(def.skin||0xc9976f,def.tunic||0x2e4a6b,def.hair||0x201612,def.hairStyle||'short','standard','none',{name:def.name||'',role:(def.role||def.b5kind||def.kind||'')+' '+(def.name||''),hero:(def.b5kind==='chairman'?'chairman':undefined)});
  m.position.set(x,standY(x,z),z); m.rotation.y=def.ry!=null?def.ry:Math.atan2(-x,-z);
  var lb=labelSprite(def.name,def.labelColor||'#ffe9a3',6.5); lb.position.y=2.7; m.add(lb);
  scene.add(m); if(typeof enableShadows==='function') enableShadows(m);
  var npc={mesh:m,name:def.name,role:def.role||'b5',region:def.region||null,x:x,z:z,b5:true,b5kind:def.b5kind,b5ref:def};
  npcs.push(npc); colliders.push({x:x,z:z,r:.8});
  if(def.questId){
    var mk=new THREE.Mesh(new THREE.OctahedronGeometry(.34),b5Mat(0xf2c96b,{rough:.3,emissive:0xd9a441,ei:.7,flat:true}));
    mk.scale.y=1.5; mk.position.set(x,standY(x,z)+3.6,z); scene.add(mk);
    b5QuestMarkers.push({mesh:mk,questId:def.questId,x:x,z:z});
  }
  return npc;
}

/* ---- V2.5.5 arena gate / interior battle flow (Phil 2026-12-13) ----
   Gate interact takes you inside the arena floor; menu offers
   Practice (trial, repeatable, smaller rewards after the sigil)
   or Challenge the abomination (locked until the sigil is won;
   Project Unity locked until 8 sigils + 8 abominations, with a
   no-progression practice bout once unlocked). Battle happens
   inside with the portcullis closed; victory shows a reward
   popup before you are taken out to the gate; defeat takes you
   out healed with no reward. */
var ARENA_SCALE=1.9, ARENA_WALL_R=12.54;
function arenaSpot(id){ return (window.__arenaSpots||[]).filter(function(s){ return s.id===id; })[0]||null; }
function arenaLocal(spot,lx,lz){
  var rx=spot.dirZ, rz=-spot.dirX;
  return [spot.x+rx*lx+spot.dirX*lz, spot.z+rz*lx+spot.dirZ*lz];
}
function setArenaClosed(spot,closed){
  if(!spot) return;
  spot.closed=!!closed;
  if(spot.portCollider) spot.portCollider.r=closed?2.6:0.01;
}
function registerArenaSpot(id,region,x,z,dirX,dirZ,label,accent){
  var dl=Math.hypot(dirX,dirZ)||1; dirX/=dl; dirZ/=dl;
  var g=new THREE.Group(); g.position.set(x,groundY(x,z),z);
  /* procedural fallback (retained if the GLB fails): floor, wall
     ring with gate gap, pillars — same footprint as the model */
  b4Cyl(g,B4_STONE_D,12.4,13.0,.5,36,0,.25,0);
  b4Cyl(g,b5Mat(0xcbb27a,{rough:.95}),11.6,11.9,.35,36,0,.55,0);
  for(var i=0;i<28;i++){
    var a=i/28*Math.PI*2, wx=Math.sin(a)*ARENA_WALL_R, wz=Math.cos(a)*ARENA_WALL_R;
    if(wx*dirX+wz*dirZ>ARENA_WALL_R*.93) continue; /* gate gap */
    var h=4.6+1.6*(1-(wx*dirX+wz*dirZ)/ARENA_WALL_R)/2;
    b4Box(g,B4_STONE,2.9,h,1.6,wx,h/2,wz,a);
    if(i%4===0) b4Box(g,b5Mat(accent,{rough:.55,emissive:accent,ei:.3}),1.1,.8,1.1,wx,h+.5,wz,a);
  }
  var lb=labelSprite(label,'#ffe9a3',10); lb.position.y=13.8; g.add(lb);
  g.traverse(function(o){ if(o.isMesh) o.userData.noMerge=true; });
  scene.add(g);
  var spot={id:id,region:region,x:x,z:z,dirX:dirX,dirZ:dirZ,ry:Math.atan2(dirX,dirZ),
    group:g,accent:accent,scale:ARENA_SCALE,closed:false,swapped:false};
  /* wall colliders: ring with gate gap, gate towers, braziers */
  for(var ci=0;ci<36;ci++){
    var ca=ci/36*Math.PI*2, cx=x+Math.sin(ca)*ARENA_WALL_R, cz=z+Math.cos(ca)*ARENA_WALL_R;
    if(Math.sin(ca)*dirX+Math.cos(ca)*dirZ>.93) continue;
    colliders.push({x:cx,z:cz,r:1.75,kind:'arenaWall'});
  }
  [[-3.52,12.83,1.55],[3.52,12.83,1.55],[-8.36,15.77,1.15],[8.36,15.77,1.15]].forEach(function(off){
    var wp=arenaLocal(spot,off[0],off[1]);
    colliders.push({x:wp[0],z:wp[1],r:off[2],kind:'arenaProp'});
  });
  var gp=arenaLocal(spot,0,12.35);
  spot.portCollider={x:gp[0],z:gp[1],r:2.6,kind:'portcullis'};
  colliders.push(spot.portCollider);
  spot.portCollider.r=0.01; /* open; hash cells already cover max r */
  (window.__arenaSpots=window.__arenaSpots||[]).push(spot);
  var gateOut=arenaLocal(spot,0,17.4), gateIn=arenaLocal(spot,0,10.6);
  window.__b5Interact.push({x:gateOut[0],z:gateOut[1],kind:'arenaGate',arenaId:id,region:region,icon:'🏟',
    label:function(){ return 'Enter the arena'; },
    sub:function(){ return arenaGateSub(spot); }});
  window.__b5Interact.push({x:gateIn[0],z:gateIn[1],kind:'arenaExit',arenaId:id,region:region,icon:'🚪',
    label:function(){ return (b5Runtime.trial||b5Runtime.boss)?'Arena gate — forfeit & leave':'Leave the arena'; },
    sub:function(){ return (b5Runtime.trial||b5Runtime.boss)?'The portcullis lifts; the encounter resets, no penalty':'Back out to the gate'; }});
  return spot;
}
function arenaGateSub(spot){
  var b=b5();
  if(spot.id==='projectunity'){
    if(b.projectUnity) return 'Project Unity defeated — practice / rematch inside';
    return 'Sigils '+sigilCount()+' / 8 · Abominations '+abominationCount()+' / 8';
  }
  var r=regionById(spot.region);
  if(!b.registered) return 'Register at the Crosshaven Trials desk first';
  if(!player.band[spot.region]) return 'Attune the '+r.name+' sanctuary to open this trial';
  if(b.sigils[spot.region]&&!b.abominations[spot.region]) return 'Sigil won — the '+r.affinity+' abomination waits inside';
  if(b.sigils[spot.region]) return 'Practice trial / abomination rematch inside';
  return TRIAL_DEFS[spot.region].motto;
}
function arenaTeleport(spot,dist,faceCentre){
  var pos=arenaLocal(spot,0,dist);
  playerMesh.position.set(pos[0],standY(pos[0],pos[1]),pos[1]);
  playerMesh.rotation.y=Math.atan2(faceCentre?-spot.dirX:spot.dirX,faceCentre?-spot.dirZ:spot.dirZ);
  moveTarget=null;
  if(typeof kinariMesh!=='undefined'&&kinariMesh){
    var cp=arenaLocal(spot,1.9,dist-0.6);
    kinariMesh.position.set(cp[0],standY(cp[0],cp[1]),cp[1]);
  }
  b5Runtime.prevX=playerMesh.position.x; b5Runtime.prevZ=playerMesh.position.z;
}
function enterArena(id){
  var spot=arenaSpot(id); if(!spot) return {ok:false};
  if((b5Runtime.trial||b5Runtime.boss)&&b5Runtime.arenaInside!==id){
    toast('Finish your current trial or boss fight first.'); return {ok:false};
  }
  b5Runtime.arenaInside=id;
  if(!b5Runtime.arenaCamSave) b5Runtime.arenaCamSave={dist:camDist,pitch:camPitch,yaw:camYaw};
  camDist=10.5; camPitch=.55; camYaw=Math.atan2(spot.dirX,spot.dirZ);
  arenaTeleport(spot,9.6,true);
  tone(520,.25);
  openArenaGateMenu(spot);
  return {ok:true,id:id};
}
function leaveArena(id){
  var spot=arenaSpot(id||b5Runtime.arenaInside); if(!spot) return {ok:false};
  if(b5Runtime.trial||b5Runtime.boss) cancelBatch5Encounter('You forfeit and leave the arena — no penalty. Return when you are ready.');
  setArenaClosed(spot,false);
  b5Runtime.arenaInside=null; b5Runtime.arenaMode=null;
  closeModals();
  if(b5Runtime.arenaCamSave){ camDist=b5Runtime.arenaCamSave.dist; camPitch=b5Runtime.arenaCamSave.pitch; camYaw=b5Runtime.arenaCamSave.yaw; b5Runtime.arenaCamSave=null; }
  arenaTeleport(spot,17.4,false);
  tone(440,.2);
  return {ok:true,id:spot.id};
}
function arenaRewardPopup(title,bodyHTML,spot){
  setArenaClosed(spot,false);
  b5Runtime.arenaMode=null;
  openB5Modal(title,bodyHTML,[
    {label:'Leave the arena',primary:true,fn:function(){ leaveArena(spot.id); }},
    {label:'Stay inside',fn:function(){ closeModals(); openArenaGateMenu(spot); }}
  ]);
}
function arenaDefeat(){
  if(!b5Runtime.arenaInside||!(b5Runtime.trial||b5Runtime.boss)) return false;
  var spot=arenaSpot(b5Runtime.arenaInside);
  cancelBatch5Encounter(null);
  setArenaClosed(spot,false);
  b5Runtime.arenaInside=null; b5Runtime.arenaMode=null;
  closeModals(); hideBossBar();
  if(b5Runtime.arenaCamSave){ camDist=b5Runtime.arenaCamSave.dist; camPitch=b5Runtime.arenaCamSave.pitch; camYaw=b5Runtime.arenaCamSave.yaw; b5Runtime.arenaCamSave=null; }
  arenaTeleport(spot,17.4,false);
  toast('Overwhelmed — the arena ward carries you out to the gate. Health restored, no reward. Heal, regroup, retry.',5200);
  saveGame(false);
  return true;
}
function openArenaGateMenu(spot){
  var b=b5();
  if(spot.id==='projectunity'){
    var ready=sigilCount()>=8&&abominationCount()>=8;
    openB5Modal('◆ Project Unity Arena',
      '<p>You stand on the arena floor beneath the cracked diamond. '+(b.projectUnity?'Project Unity was unmade here. The diamond is quiet now — a warning kept in stone.'
        :ready?'Eight sigils. Eight abominations broken. The Chairman waits, and for once he is not smiling. “You bonded your way here,” he says. “Let me show you the shortcut I built instead.”'
        :'The gate is sealed by Severance wards. <b>Locked:</b> Project Unity needs all <b>8 sigils</b> and all <b>8 abominations</b> defeated first — currently Sigils <b>'+sigilCount()+' / 8</b> · Abominations <b>'+abominationCount()+' / 8</b>.')+'</p>'
      +(ready?'<p><b>Practice</b> is a repeatable bout with a small reward and no story progress. <b>Challenge</b> is the real fight.</p>':''),
      [
       {label:'Practice: Project Unity (small reward, no progress)',disabled:!ready,fn:function(){ closeModals(); startProjectUnity({practice:true}); }},
       {label:b.projectUnity?'Rematch: Project Unity':'Challenge: Project Unity',primary:ready,disabled:!ready,fn:function(){ closeModals(); startProjectUnity(); }},
       {label:'Leave the arena',fn:function(){ leaveArena(spot.id); }}
      ]);
    return;
  }
  var regionId=spot.region, r=regionById(regionId), td=TRIAL_DEFS[regionId];
  var canTrial=b.registered&&player.band[regionId];
  var body='<p><b>'+td.name+'</b> — '+r.name+'. <i>'+td.motto+'</i> You are inside the arena; the portcullis closes once a bout begins.</p>'
    +'<p>'+(!b.registered?'<b>Locked:</b> register at the Crosshaven Trials desk first.'
      :!player.band[regionId]?'<b>Locked:</b> this trial opens once the '+r.name+' sanctuary is attuned — visit it and press Interact.'
      :'<b>Practice</b> — light the three beacons inside the arena with your companion, then face the trial shades. '+(b.sigils[regionId]?'You hold this sigil — practice is repeatable and pays smaller rewards.':'Win to earn the '+r.name+' sigil, coins, essence and honour.'))+'</p>'
    +(b.sigils[regionId]?'<p>◆ <b>Challenge</b> — the <b>'+r.affinity+' Abomination</b> '+(b.abominations[regionId]?'was defeated here. A rematch pays a smaller reward.':'waits inside, drawn out by your victory. Face it when ready — losing costs nothing but pride.')+'</p>'
      :'<p>◆ <b>Challenge locked:</b> win the '+td.name+' first — victory draws out the '+r.affinity+' Abomination.</p>');
  openB5Modal('🏟 '+td.name,body,[
    {label:(b.sigils[regionId]?'Practice: ':'Begin ')+td.name+(b.sigils[regionId]?' (repeatable, smaller rewards)':' (earn the sigil)'),
     primary:canTrial,disabled:!canTrial,fn:function(){ closeModals(); startTrial(regionId); }},
    {label:(b.abominations[regionId]?'Rematch: ':'Challenge: ')+r.affinity+' Abomination',
     disabled:!b.sigils[regionId],fn:function(){ closeModals(); startAbomination(regionId); }},
    {label:'Leave the arena',fn:function(){ leaveArena(spot.id); }}
  ]);
}

function buildBatch5World(){
  if(b5Built||typeof scene==='undefined'||!scene) return;
  b5Built=true;
  window.__b5Interact=[];

  /* Trials registration desk, Crosshaven (near the Herald) */
  var desk=new THREE.Group(); desk.position.set(-24,groundY(-24,-20),-20);
  b4Box(desk,b5Mat(0x6b4a2a,{rough:.85}),4.6,1.1,1.6,0,.55,0);
  b4Box(desk,b5Mat(0x8a6a3d,{rough:.8}),5.0,.18,2.0,0,1.18,0);
  [-2.1,2.1].forEach(function(off){ b4Cyl(desk,b5Mat(0x5c422a,{rough:.9}),.12,.15,3.6,7,off,1.8,-.6); });
  b4Box(desk,b5Mat(0x6b4a8a,{rough:.9}),5.2,.14,2.2,0,3.65,-.3);
  var dlb=labelSprite('🏅 Unity Trials Registration','#ffe9a3',8); dlb.position.y=4.6; desk.add(dlb);
  scene.add(desk); colliders.push({x:-24,z:-20,r:2.4});
  severanceBanner(scene,-29.5,-16,.5);
  window.__b5Interact.push({x:-24,z:-13.5,kind:'desk',icon:'🏅',
    label:function(){ return b5().registered?'Trials desk':'Register for the Unity Trials'; },
    sub:function(){ return 'Sigils '+sigilCount()+' / 8 · Abominations '+abominationCount()+' / 8'; }});
  b5NPC({name:'The Chairman',b5kind:'chairman',tunic:0x3a2d5e,skin:0xe0ac7e,hair:0xb8b0a4,ry:.6},-27.5,-23.5);
  b5NPC({name:'Trials Coordinator',b5kind:'coordinator',tunic:0x8a6a2a,ry:-.4},-20.5,-23.5);

  /* Crosshaven quest + Severance folk */
  b5NPC({name:'Sanctuary Warden',b5kind:'quest',questId:'q-network',tunic:0x2e6b4f,ry:2.6},8,26);
  b5NPC({name:'Keeper Lira',b5kind:'quest',questId:'q-drier',tunic:0x2e5f8a,hairStyle:'long',ry:3.1},-8,30);
  b5NPC({name:'Ranger Bram',b5kind:'quest',questId:'q-scout',tunic:0x4a5a34,ry:-2.8},24,32);
  SEVERANCE_NPCS.forEach(function(def){
    var x,z;
    if(def.region){ var r=regionById(def.region); x=r.x+def.off[0]; z=r.z+def.off[1]; }
    else { x=def.x; z=def.z; }
    b5NPC({name:def.name,b5kind:'severance',region:def.region||null,tunic:def.tunic,labelColor:'#cbbcf2',line:def.line,sevId:def.id},x,z);
    severanceBanner(scene,x+2.4,z+1.2,.4);
  });

  /* Regional: trial arena + keeper, role NPC, forage, quest givers */
  REGIONS.forEach(function(r,ri){
    var td=TRIAL_DEFS[r.id], accent=B4_ACCENT[r.id];
    var ad=findDry(r.x+td.arena[0],r.z+td.arena[1],r.x,r.z);
    var ax=ad[0], az=ad[1]; b5ArenaPts[r.id]={x:ax,z:az};
    /* V2.5.5: Blender arena, gate facing the region heart */
    var spot=registerArenaSpot(r.id,r.id,ax,az,r.x-ax,r.z-az,'🏟 '+td.name+' — '+r.name,accent);
    b5ArenaPts[r.id].gateX=ax+spot.dirX*17.4; b5ArenaPts[r.id].gateZ=az+spot.dirZ*17.4;
    b5ArenaPts[r.id].dirX=spot.dirX; b5ArenaPts[r.id].dirZ=spot.dirZ;
    var sbp=arenaLocal(spot,-7.5,16.5);
    severanceBanner(scene,sbp[0],sbp[1],spot.ry);
    /* trial beacons (non-combat phase) */
    for(var bi=0;bi<3;bi++){
      (function(bi){
        var ba=Math.atan2(spot.dirX,spot.dirZ)+(bi+1)*Math.PI/2, bx=ax+Math.sin(ba)*8.6, bz=az+Math.cos(ba)*8.6;
        var bg=new THREE.Group(); bg.position.set(bx,groundY(bx,bz),bz); bg.userData.woType='trial-beacon'; (window.__woSpots=window.__woSpots||[]).push(bg);
        b4Cyl(bg,B4_STONE_D,.55,.75,2.0,8,0,1.0,0);
        var cry=new THREE.Mesh(new THREE.OctahedronGeometry(.42),b5Mat(0x8fa39a,{rough:.25,emissive:accent,ei:.15,flat:true}));
        cry.position.y=2.6; cry.scale.set(1.4,2.1,1.4); bg.add(cry);
        scene.add(bg);
        window.__b5Interact.push({x:bx,z:bz,kind:'beacon',region:r.id,beacon:bi,icon:'✦',
          label:function(){ return 'Light trial beacon'; },
          sub:function(){ var t=b5Runtime.trial; return t&&t.region===r.id?('Beacons lit '+Object.keys(t.beacons).length+' / 3 — companion at your side'):'A trial beacon of '+r.name; }});
      })(bi);
    }
    var kp=arenaLocal(spot,6.5,16.8);
    b5NPC({name:td.keeper,b5kind:'trialkeeper',region:r.id,tunic:accent,ry:Math.atan2(ax-kp[0],az-kp[1])},kp[0],kp[1]);

    /* forage crops: 3 nodes per region, dry land, respawn timers */
    var crop=CROP_DEFS[r.id];
    for(var fi=0;fi<3;fi++){
      (function(fi){
        var fa=(ri*1.7+fi*2.1), fr=52+fi*16;
        var fx=r.x+Math.cos(fa)*fr, fz=r.z+Math.sin(fa)*fr;
        var fd=findDry(fx,fz,r.x,r.z); fx=fd[0]; fz=fd[1];
        var fg=new THREE.Group(); fg.position.set(fx,groundY(fx,fz),fz); fg.userData.woType='forage-bush'; (window.__woSpots=window.__woSpots||[]).push(fg);
        b4Cyl(fg,b5Mat(0x3f6b34,{rough:.95}),.5,.8,.5,9,0,.25,0);
        for(var s=0;s<5;s++){
          var sa=s/5*Math.PI*2;
          var orb=new THREE.Mesh(new THREE.SphereGeometry(.24,9,8),b5Mat(crop.color,{rough:.45,emissive:crop.color,ei:.25}));
          orb.position.set(Math.cos(sa)*.45,.75+((s*37)%3)*.16,Math.sin(sa)*.45); fg.add(orb);
          b4Cyl(fg,b5Mat(0x3f6b34,{rough:.95}),.04,.06,.7,5,Math.cos(sa)*.3,.45,Math.sin(sa)*.3);
        }
        var flb=labelSprite(crop.icon+' '+crop.name,'#d8f0d0',5.5); flb.position.y=2.1; fg.add(flb);
        scene.add(fg);
        var node={id:r.id+'-forage-'+fi,region:r.id,crop:crop,x:fx,z:fz,mesh:fg};
        b5ForageNodes.push(node);
        window.__b5Interact.push({x:fx,z:fz,kind:'forage',ref:node,icon:crop.icon,
          label:function(){ return forageReady(node)?('Gather '+crop.name):(crop.name+' regrowing'); },
          sub:function(){ return forageReady(node)?(r.name+' forage — share with your companion or sell it'):('Ready again in '+forageWaitText(node)); }});
      })(fi);
    }
  });

  ROLE_NPCS.forEach(function(def){
    var r=regionById(def.region);
    b5NPC({name:def.name,b5kind:'role',region:def.region,tunic:def.tunic,line:def.line,hint:def.hint,roleName:def.role},r.x+def.off[0],r.z+def.off[1]);
  });
  /* Quest givers in regions + the lost scout */
  var gh=regionById('greenhollow'), az2=regionById('azure'), st=regionById('stormvale'), sf=regionById('stonefall');
  b5NPC({name:'Warden Tila\'s Gardener, Poppy',b5kind:'quest',questId:'q-greener',region:'greenhollow',tunic:0x4f9e57,hairStyle:'long'},gh.x-14,gh.z+44);
  b5NPC({name:'Harbour Cook, Bibi',b5kind:'quest',questId:'q-tide',region:'azure',tunic:0x2196c9,hairStyle:'knot'},az2.x+34,az2.z-24);
  b5NPC({name:'Stormglass Maker, Ivo',b5kind:'quest',questId:'q-spark',region:'stormvale',tunic:0xb89a1e},st.x-12,st.z+34);
  b5NPC({name:'Scout Fen',b5kind:'scout',region:'stonefall',tunic:0x4a5a34},sf.x+72,sf.z-24);

  /* Azure Bloom Shell shore pickups (dry land only) */
  [[-20,-72],[25,-58],[62,-32],[-48,-28],[88,8],[-62,32]].forEach(function(off,i){
    var d=findDry(az2.x+off[0],az2.z+off[1],az2.x,az2.z);
    var g=new THREE.Group(); g.position.set(d[0],groundY(d[0],d[1]),d[1]); g.userData.woType='bloom-shell'; (window.__woSpots=window.__woSpots||[]).push(g);
    var shell=new THREE.Mesh(new THREE.SphereGeometry(.42,10,8,0,Math.PI*2,0,Math.PI/2),b5Mat(0xffc7dd,{rough:.35,emissive:0xe2547a,ei:.3}));
    shell.scale.set(1,.55,1); shell.position.y=.18; g.add(shell);
    var lb=labelSprite('🐚 Azure Bloom Shell','#ffd7e8',5.5); lb.position.y=1.7; g.add(lb);
    scene.add(g);
    var node={id:'shell-'+i,x:d[0],z:d[1],mesh:g};
    b5ShellNodes.push(node);
    window.__b5Interact.push({x:d[0],z:d[1],kind:'shell',ref:node,icon:'🐚',
      label:function(){ return 'Collect Azure Bloom Shell'; },
      sub:function(){ return 'For Bibi\'s Tide to Table — you carry '+(player.items.azureBloomShell||0)+' / 3'; }});
  });

  /* Project Unity arena, Crosshaven Upper Terrace, gate facing south */
  registerArenaSpot('projectunity',null,0,-58,0,1,'◆ Project Unity Arena',0x8a6fc9);
  var puDiamond=new THREE.Group(); puDiamond.position.set(0,groundY(0,-58)+10.5,-58);
  crackedDiamond(puDiamond,0,0,0,2.2); scene.add(puDiamond);
  syncBatch5Visuals();
}
function forageReady(node){ var t=b5().forage[node.id]; return !t||Date.now()>=t; }
function forageWaitText(node){ var ms=Math.max(0,(b5().forage[node.id]||0)-Date.now()); var s=Math.ceil(ms/1000); return s>=60?Math.ceil(s/60)+' min':s+'s'; }
function syncBatch5Visuals(){
  if(!player) return; ensureBatch5(player);
  b5ForageNodes.forEach(function(n){ n.mesh.visible=forageReady(n); });
  b5ShellNodes.forEach(function(n){ n.mesh.visible=!player.batch5.shellsTaken[n.id]; });
  b5QuestMarkers.forEach(function(m){
    var st=questState(m.questId);
    m.mesh.visible=(st==='available'||st==='ready');
    m.mesh.rotation.y+=.02;
  });
}
function nearestBatch5(range){
  if(!playerMesh||!window.__b5Interact) return null;
  var px=playerMesh.position.x,pz=playerMesh.position.z,best=null,bd=range;
  window.__b5Interact.forEach(function(it){
    if(it.kind==='beacon'){
      var t=b5Runtime.trial;
      if(!t||t.region!==it.region||t.phase!=='beacons'||t.beacons[it.beacon]) return;
    }
    if(it.kind==='arenaGate'&&b5Runtime.arenaInside===it.arenaId) return;
    if(it.kind==='arenaExit'&&b5Runtime.arenaInside!==it.arenaId) return;
    if(it.kind==='forage'&&!forageReady(it.ref)) return;
    if(it.kind==='shell'&&b5().shellsTaken[it.ref.id]) return;
    var d=Math.hypot(it.x-px,it.z-pz);
    if(d<bd){ bd=d; best=it; }
  });
  if(!best) return null;
  return {kind:'b5',target:best,icon:best.icon,label:best.label(),sub:best.sub()};
}
function doBatch5Interact(it){
  if(!it) return;
  if(it.kind==='desk') openTrialsDesk();
  else if(it.kind==='arenaGate') enterArena(it.arenaId);
  else if(it.kind==='arenaExit') leaveArena(it.arenaId);
  else if(it.kind==='beacon') lightBeacon(it);
  else if(it.kind==='projectunity') enterArena('projectunity');
  else if(it.kind==='forage'){
    var node=it.ref; if(!forageReady(node)){ toast(node.crop.name+' is regrowing — ready in '+forageWaitText(node)+'.'); return; }
    ensureBatch5(player);
    player.items[node.crop.id]=(player.items[node.crop.id]||0)+1;
    player.batch5.forage[node.id]=Date.now()+180000;
    bumpStat('forage',1); gainHonour(node.region,2,'forage gathered'); checkAchievements();
    tone(700,.18); syncBatch5Visuals(); updateHUD(); saveGame(false);
    toast(node.crop.icon+' Gathered '+node.crop.name+' ('+player.items[node.crop.id]+' in your Bag). Share it with your companion, or sell it to regional folk.',3400);
  }
  else if(it.kind==='shell'){
    ensureBatch5(player);
    player.batch5.shellsTaken[it.ref.id]=true;
    player.items.azureBloomShell=(player.items.azureBloomShell||0)+1;
    tone(820,.2); syncBatch5Visuals(); updateHUD(); saveGame(false);
    toast('🐚 Azure Bloom Shell collected ('+player.items.azureBloomShell+' / 3 for Tide to Table).',3400);
  }
}
function batch5InventoryEntries(){
  if(!player) return []; ensureBatch5(player);
  var list=[];
  Object.keys(CROP_DEFS).forEach(function(r){
    var c=CROP_DEFS[r];
    list.push({id:c.id,icon:c.icon,name:c.name,cat:'Kinari Items',count:player.items[c.id]||0,
      desc:regionById(r).name+' forage crop. Share with your companion (+10 Health, +15 Kinari Health, bond grows) or sell to regional folk for '+c.price+' coins.',use:'crop'});
  });
  list.push({id:'azureBloomShell',icon:'🐚',name:'Azure Bloom Shell',cat:'Quest Items',count:player.items.azureBloomShell||0,
    desc:'A blushing shell from the Azure shore. Bibi the Harbour Cook wants 3 for Tide to Table.',key:true});
  return list;
}

/* ---------- Trials ---------- */
function trialRecordText(){
  var b=b5();
  return REGIONS.map(function(r){
    var td=TRIAL_DEFS[r.id];
    var best=b.trialBest[r.id]?(' · best '+Math.round(b.trialBest[r.id])+'s'):'';
    return '<p>'+(b.sigils[r.id]?'✦':'○')+' <b>'+td.name+'</b> ('+r.name+') — wins '+(b.trialWins[r.id]||0)+best
      +(b.abominations[r.id]?' · abomination defeated ◆':'')+'</p>';
  }).join('');
}
function sigilsHTML(){
  if(!player) return ''; ensureBatch5(player);
  var b=player.batch5;
  var html='<div class="sanct-sec-title">Unity Trial Sigils — '+sigilCount()+' / 8 · Abominations '+abominationCount()+' / 8</div>';
  REGIONS.forEach(function(r){
    var td=TRIAL_DEFS[r.id], won=!!b.sigils[r.id];
    html+='<div class="trial-row"><span class="sigil-disc'+(won?'':' locked')+'" style="background:'+KINARI[r.kinari].css+'">'+(won?'✦':'?')+'</span>'
      +'<span class="trial-main"><b>'+td.name+'</b> — '+r.name+'<small>'+td.motto+' · '+(won?'Sigil won':'No sigil yet')
      +(b.abominations[r.id]?' · ◆ abomination defeated':'')+'</small></span></div>';
  });
  if(b.projectUnity) html+='<p style="color:var(--gold2)">◆ Project Unity defeated. Unity cannot be forced.</p>';
  return html;
}
function openTrialsDesk(){
  ensureBatch5(player);
  var b=b5();
  openB5Modal('🏅 Unity Trials Registration',
    '<p>The Trials desk stands under a violet canopy. The Chairman smiles like a man who has already read the results. The Coordinator keeps the rolls: eight trials, eight sigils, one champion.</p>'
    +'<p>'+(b.registered?'You are <b>registered</b>. Sigils <b>'+sigilCount()+' / 8</b> · Abominations <b>'+abominationCount()+' / 8</b>.':'You are <b>not registered</b> yet. Registration is free — the Chairman insists. He insists on a lot of things.')+'</p>',
    [
     {label:b.registered?'✓ Registered':'Register for the Unity Trials',primary:!b.registered,disabled:b.registered,fn:function(){
        b5().registered=true; bumpStat('trialRegistrations',1); checkAchievements(); saveGame(false); tone(760,.25);
        toast('🏅 Registered for the Unity Trials. Attune a sanctuary, then visit its Trial Keeper.',4600);
        openTrialsDesk();
      }},
     {label:'View Sigils',fn:function(){ openB5Modal('✦ Your Sigils',sigilsHTML(),[{label:'Back to the desk',fn:openTrialsDesk},{label:'Close',fn:closeModals}]); }},
     {label:'Battle Records',fn:function(){ openB5Modal('🏅 Battle Records',trialRecordText()+'<p>Shades dispersed: <b>'+(player.kills||0)+'</b> · Level <b>'+player.level+'</b></p>',[{label:'Back to the desk',fn:openTrialsDesk},{label:'Close',fn:closeModals}]); }},
     {label:'Trial Information',fn:function(){
        openB5Modal('🏅 Trial Information',
         '<p>Each region holds one trial, opened once its sanctuary is attuned. A trial has two phases: light <b>three trial beacons</b> with your companion beside you (the non-combat test of bond), then face the trial shades in real-time combat.</p>'
         +'<p>Winning earns the region\'s <b>sigil</b>, coins, essence and honour. Trials stay open as practice. Winning also draws out something Severance made — the region\'s <b>abomination</b> — which waits at the arena until you choose to face it.</p>'
         +REGIONS.map(function(r){ return '<p>🏅 <b>'+TRIAL_DEFS[r.id].name+'</b> — '+r.name+' · Keeper: '+TRIAL_DEFS[r.id].keeper+'<br><small>'+TRIAL_DEFS[r.id].motto+'</small></p>'; }).join(''),
         [{label:'Back to the desk',fn:openTrialsDesk},{label:'Close',fn:closeModals}]);
      }},
     {label:'Talk to the Chairman',fn:function(){ talkChairman(); }},
     {label:'Close',fn:closeModals}
    ]);
}
function talkChairman(){
  var b=b5();
  var line;
  if(b.projectUnity) line='You have unmade my life\'s work, Explorer, and the continent sings for it. Perhaps… perhaps that is what unity was supposed to sound like. I shall need time. A great deal of time.';
  else if(sigilCount()>=8&&abominationCount()>=8) line='Eight sigils. Eight of my… of Severance\'s constructs, broken. You have been very thorough, Explorer. Come to the Unity Monument on the Upper Terrace. It is time you saw what all this was for.';
  else if(b.registered) line='Ah, our registered Explorer. Sigils: '+sigilCount()+' of eight. The Trials Observer speaks highly of your Kinari — their strengths, their habits. We record everything, you know. For fairness.';
  else line='Welcome, Explorer. I chair the Unity Trials — a celebration of bond, region by region. Register at my desk, attune the sanctuaries, and show the continent what your Kinari can do. I shall be watching with great interest.';
  openB5Modal('The Chairman','<p>'+line+'</p>',[{label:'Back to the desk',fn:openTrialsDesk},{label:'Close',fn:closeModals}]);
}
function openArenaMenu(regionId){ return enterArena(regionId); }
function startTrial(regionId){
  var b=b5(), r=regionById(regionId);
  if(!b.registered){ toast('Register at the Crosshaven Trials desk first.'); return {ok:false}; }
  if(!player.band[regionId]){ toast('Attune the '+r.name+' sanctuary to open this trial.'); return {ok:false}; }
  if(b5Runtime.trial||b5Runtime.boss){ toast('Finish your current trial or boss fight first.'); return {ok:false}; }
  b5Runtime.trial={region:regionId,phase:'beacons',beacons:{},shadesLeft:0,started:Date.now()};
  b5Runtime.arenaInside=regionId; b5Runtime.arenaMode='practice';
  var tSpot=arenaSpot(regionId);
  if(tSpot&&Math.hypot(playerMesh.position.x-tSpot.x,playerMesh.position.z-tSpot.z)>11) arenaTeleport(tSpot,9.6,true);
  setArenaClosed(tSpot,true);
  b5Runtime.prevX=playerMesh.position.x; b5Runtime.prevZ=playerMesh.position.z;
  tone(660,.3);
  toast('🏟 The portcullis falls. Light the 3 trial beacons inside the arena, companion at your side.',5200);
  showDialogue(TRIAL_DEFS[regionId].keeper,'Phase one is bond, not battle: walk the ring and light all three beacons with your Kinari beside you. Then the shades come — three moves, three cooldowns, real-time. The Trial Observer is… taking notes.');
  return {ok:true,region:regionId};
}
function lightBeacon(it){
  var t=b5Runtime.trial;
  if(!t||t.region!==it.region||t.phase!=='beacons') return;
  t.beacons[it.beacon]=true;
  var n=Object.keys(t.beacons).length;
  tone(880,.2); spawnPortal(it.x,it.z,B4_ACCENT[it.region],1.1);
  if(n<3){ toast('✦ Beacon lit ('+n+' / 3).',2600); return; }
  t.phase='combat'; t.shadesLeft=3;
  var pt=b5ArenaPts[it.region];
  for(var i=0;i<3;i++) spawnBatch5Shade(pt.x+Math.cos(i*2.1)*7,pt.z+Math.sin(i*2.1)*7,
    {kind:'trial',region:it.region,name:'Trial Shade',hp:42+player.level*5,scale:1.15,dmgMul:1.05,speedMul:1.1});
  toast('⚔ Phase two — trial shades! Defeat all 3.',4200); tone(440,.3);
}
function completeTrial(regionId){
  var b=b5(), r=regionById(regionId), first=!b.sigils[regionId];
  var secs=(Date.now()-b5Runtime.trial.started)/1000;
  b5Runtime.trial=null;
  b.trialWins[regionId]=(b.trialWins[regionId]||0)+1;
  if(!b.trialBest[regionId]||secs<b.trialBest[regionId]) b.trialBest[regionId]=secs;
  bumpStat('trialWins',1);
  var reward=first?{coins:150,essence:20,xp:60,honour:{region:regionId,pts:100}}
                  :{coins:40,essence:6,xp:25,honour:{region:regionId,pts:20}};
  if(first) b.sigils[regionId]=true;
  var got=grantReward(reward,TRIAL_DEFS[regionId].name);
  checkAchievements(); saveGame(false); updateHUD(); tone(920,.4);
  var pt=b5ArenaPts[regionId]; spawnPortal(pt.x,pt.z,B4_ACCENT[regionId],2.4);
  var spot=arenaSpot(regionId);
  if(first){
    arenaRewardPopup('✦ Sigil won — '+TRIAL_DEFS[regionId].name,
      '<p>'+TRIAL_DEFS[regionId].keeper+': “The '+r.name+' sigil is yours — '+sigilCount()+' of eight. And… do you feel that? Something Severance made has woken under the arena stones, drawn by your victory. The '+r.affinity+' Abomination waits inside this arena now. Face it when you are ready; it will not wander.”</p>'
      +'<p><b>Reward:</b> '+got+' · '+r.name+' Sigil ◆</p>',spot);
  } else {
    arenaRewardPopup('🏅 Practice complete — '+TRIAL_DEFS[regionId].name,
      '<p>Practice trial complete in '+Math.round(secs)+'s.</p><p><b>Reward:</b> '+got+'</p>',spot);
  }
}
function spawnBatch5Shade(x,z,opts){
  var d=findDry(x,z,x,z);
  var sh=makeShade(opts.region?regionById(opts.region):null);
  sh.position.set(d[0],standY(d[0],d[1])+.2,d[1]);
  sh.scale.setScalar(opts.scale||1);
  sh.userData.hp=opts.hp; sh.userData.maxHp=opts.hp; sh.userData.dead=false; sh.userData.atkT=0;
  sh.userData.b5kind=opts.kind; sh.userData.b5region=opts.region||null; sh.userData.b5name=opts.name;
  sh.userData.dmgMul=opts.dmgMul||1; sh.userData.speedMul=opts.speedMul||1;
  sh.userData.scaleMul=opts.scale||1; sh.userData.aggro=opts.aggro||26;
  sh.userData.anchor={x:d[0],z:d[1]}; sh.userData.phase=1;
  if(opts.tint) sh.traverse(function(o){ if(o.material&&o.material.emissive){ o.material=o.material.clone(); o.material.emissive=new THREE.Color(opts.tint); o.material.emissiveIntensity=.35; } });
  if(opts.kind!=='trial'){
    var lb=labelSprite('◆ '+opts.name,'#e6dcff',8); lb.position.y=3.1; sh.add(lb);
    crackedDiamond(sh,0,2.5,0,1.1);
  }
  scene.add(sh); shades.push(sh);
  /* V2.6.3 Batch E: abominations and Project Unity wear pulsing
     cracked-glow seams (emissive crack map + seam sparks). */
  if((opts.kind==='abomination'||opts.kind==='projectunity') && window.EoUEffects){
    var fxCol = opts.kind==='projectunity' ? 0x9a6aff
      : (opts.region && typeof regionById==='function' && typeof KINARI!=='undefined' && KINARI[regionById(opts.region).kinari]
         ? KINARI[regionById(opts.region).kinari].color : 0xff5a26);
    EoUEffects.crackify(sh, fxCol);
  }
  return sh;
}
function removeBatch5Shade(sh){
  var i=shades.indexOf(sh); if(i>=0) shades.splice(i,1);
  if(sh.parent) sh.parent.remove(sh);
}
/* V2.1.0 balance fix (Phil's playtest: ~100 purple shades at once).
   ONLY the boss itself (abomination / Project Unity) phase-summons.
   Boss adds crossing 66%/33% HP used to advance phase and summon more
   adds recursively — an exponential swarm. Adds never summon, and at
   most BOSS_ADD_CAP adds are alive at once. */
var BOSS_ADD_CAP = 3;
function bossAddsAlive(){
  return shades.filter(function(x){ return x.userData.b5kind==='bossadd' && !x.userData.dead; });
}
function clearBossAdds(){
  var adds = bossAddsAlive();
  adds.forEach(function(x){ x.userData.dead = true; x.visible = false; removeBatch5Shade(x); });
  return adds.length;
}
function onBatch5ShadeHit(sh){
  if(b5Runtime.boss&&b5Runtime.boss.shade===sh) updateBossBar();
  var kind = sh.userData.b5kind;
  if(kind!=='abomination' && kind!=='projectunity') return; // trial shades and boss adds NEVER phase-summon
  var frac=sh.userData.hp/sh.userData.maxHp;
  var want=frac<=.33?3:(frac<=.66?2:1);
  if(want>sh.userData.phase){
    sh.userData.phase=want;
    sh.userData.speedMul*=1.18; sh.userData.dmgMul*=1.15;
    var pt=sh.userData.anchor, n=want===3?2:1, summoned=0;
    for(var i=0;i<n;i++){
      if(bossAddsAlive().length>=BOSS_ADD_CAP) break; // hard cap on concurrent adds
      var addX=pt.x+Math.cos(i*2.4+want)*4, addZ=pt.z+Math.sin(i*2.4+want)*4;
      var aSpot=b5Runtime.arenaInside?arenaSpot(b5Runtime.arenaInside):null;
      if(aSpot){ var adx=addX-aSpot.x, adz=addZ-aSpot.z, ad=Math.hypot(adx,adz);
        if(ad>9){ addX=aSpot.x+adx/ad*9; addZ=aSpot.z+adz/ad*9; } }
      spawnBatch5Shade(addX,addZ,
        {kind:'bossadd',region:sh.userData.b5region,name:'Severance Shade',hp:26+player.level*3,scale:1.05,dmgMul:1,speedMul:1.1,tint:0x5a439e});
      summoned++;
    }
    toast('◆ '+sh.userData.b5name+' cracks and surges — phase '+want+'!'+(summoned?' It calls shades to its side.':''),4200);
    tone(300,.35); updateBossBar();
  }
}
function onBatch5ShadeDefeated(sh){
  var kind=sh.userData.b5kind, region=sh.userData.b5region;
  setTimeout(function(){ removeBatch5Shade(sh); },60);
  if(kind==='trial'){
    player.essence+=2; gainXP(25); gainBondXP(getActiveInstance(),10);
    var t=b5Runtime.trial;
    if(t&&t.region===region){ t.shadesLeft--; if(t.shadesLeft<=0) completeTrial(region); else toast('Trial shade dispersed — '+t.shadesLeft+' left.',2600); }
    return;
  }
  if(kind==='bossadd'){ player.essence+=2; gainXP(20); toast('Severance shade dispersed. +2 Essence',2400); return; }
  if(kind==='abomination'){
    var clearedA=clearBossAdds();
    if(clearedA) setTimeout(function(){ toast('The Severance shades it called come apart with it — '+clearedA+' dispersed.',3600); },6500);
    var b=b5(), first=!b.abominations[region];
    if(first) b.abominations[region]=true;
    bumpStat('abominations',1);
    var got=grantReward(first?{coins:220,essence:30,xp:90,honour:{region:region,pts:120}}:{coins:60,essence:10,xp:35,honour:{region:region,pts:25}},'abomination defeated');
    b5Runtime.boss=null; hideBossBar(); checkAchievements(); saveGame(false); updateHUD(); tone(980,.45);
    arenaRewardPopup('◆ '+sh.userData.b5name+' — defeated',
      '<p>The construct comes apart along its cracked-diamond seams, and for a moment the Kinari shape inside it looks almost relieved. Essence drifts up like released breath. '
      +(first?('Abominations defeated: '+abominationCount()+' of 8. '+(abominationCount()>=8&&sigilCount()>=8?'The Chairman is waiting at the Project Unity Arena in Crosshaven.':'Severance will feel that.')):'A clean rematch.')
      +'</p><p><b>Reward:</b> '+got+'</p>',arenaSpot(region));
    return;
  }
  if(kind==='projectunity'){
    var clearedP=clearBossAdds();
    if(clearedP) setTimeout(function(){ toast('The Severance shades it called come apart with it — '+clearedP+' dispersed.',3600); },8500);
    var b2=b5(), practicePU=!!sh.userData.practice, first2=!b2.projectUnity&&!practicePU;
    if(!practicePU){ b2.projectUnity=true; b2.chairmanRevealed=true; bumpStat('abominations',1); }
    var got2=grantReward(practicePU?{coins:25,essence:5,xp:25}:(first2?{coins:600,essence:60,xp:200}:{coins:120,essence:20,xp:60}),'Project Unity');
    b5Runtime.boss=null; hideBossBar(); checkAchievements(); saveGame(false); updateHUD(); tone(1040,.6);
    if(practicePU){
      arenaRewardPopup('◆ Practice complete — Project Unity',
        '<p>The practice construct folds in on its cracked diamond. No story progress — the real challenge still waits.</p><p><b>Reward:</b> '+got2+'</p>',
        arenaSpot('projectunity'));
      return;
    }
    arenaRewardPopup('✦ Project Unity — unmade',
      '<p>All essences. No soul. As the construct folds in on its cracked diamond, the Chairman stands very still in the sudden quiet. “Unity cannot be forced,” he says at last, to no one. “You… you bonded your way here. Region by region. Kinari by Kinari.” Crosshaven\'s bells begin, one by one, to ring.</p>'
      +'<p><b>Reward:</b> '+got2+'</p>',arenaSpot('projectunity'));
  }
}
function startAbomination(regionId){
  var b=b5(), r=regionById(regionId);
  if(!b.sigils[regionId]){ toast('Win the '+TRIAL_DEFS[regionId].name+' first — the abomination is drawn out by victory.'); return {ok:false}; }
  if(b5Runtime.trial||b5Runtime.boss){ toast('Finish your current trial or boss fight first.'); return {ok:false}; }
  var pt=b5ArenaPts[regionId], aSpot=arenaSpot(regionId);
  var name=r.affinity+' Abomination';
  b5Runtime.arenaInside=regionId; b5Runtime.arenaMode='challenge';
  if(aSpot&&Math.hypot(playerMesh.position.x-aSpot.x,playerMesh.position.z-aSpot.z)>11) arenaTeleport(aSpot,9.6,true);
  setArenaClosed(aSpot,true);
  var sh=spawnBatch5Shade(pt.x-(aSpot?aSpot.dirX*6:0),pt.z-(aSpot?aSpot.dirZ*6:4),{kind:'abomination',region:regionId,name:name,
    hp:170+player.level*14,scale:2.4,dmgMul:1.7,speedMul:1.12,aggro:44,tint:B4_ACCENT[regionId]});
  b5Runtime.boss={shade:sh,name:name,region:regionId,x:pt.x,z:pt.z};
  b5Runtime.prevX=playerMesh.position.x; b5Runtime.prevZ=playerMesh.position.z;
  showBossBar(name); tone(220,.5);
  showDialogue('◆ '+name,'A Kinari shape, built rather than born — '+r.affinity+' essence forced into seams that crack like a broken diamond. It turns toward your companion with something that is not hunger. It is instruction.');
  return {ok:true,region:regionId,hp:sh.userData.maxHp};
}
function openProjectUnity(){ return enterArena('projectunity'); }
function startProjectUnity(opts){
  opts=opts||{};
  var b=b5();
  if(sigilCount()<8||abominationCount()<8){ toast('Project Unity needs all 8 sigils and all 8 abominations defeated first.'); return {ok:false}; }
  if(b5Runtime.trial||b5Runtime.boss){ toast('Finish your current trial or boss fight first.'); return {ok:false}; }
  if(!opts.practice){ b.chairmanRevealed=true; saveGame(false); }
  b5Runtime.arenaInside='projectunity'; b5Runtime.arenaMode=opts.practice?'practice':'challenge';
  var puSpot=arenaSpot('projectunity');
  if(puSpot&&Math.hypot(playerMesh.position.x-puSpot.x,playerMesh.position.z-puSpot.z)>11) arenaTeleport(puSpot,9.6,true);
  setArenaClosed(puSpot,true);
  var sh=spawnBatch5Shade(0,-64,{kind:'projectunity',region:null,name:'Project Unity',
    hp:380+player.level*20,scale:3.1,dmgMul:2.2,speedMul:1.18,aggro:52,tint:0x8a6fc9});
  sh.userData.practice=!!opts.practice;
  b5Runtime.boss={shade:sh,name:'Project Unity',region:null,x:0,z:-58,practice:!!opts.practice};
  b5Runtime.prevX=playerMesh.position.x; b5Runtime.prevZ=playerMesh.position.z;
  showBossBar(opts.practice?'◆ Project Unity (Practice)':'◆ Project Unity'); tone(180,.6);
  showDialogue('The Chairman','“All essences. No soul. I called it Project Unity — every affinity, combined by force, obedient forever.” The cracked diamond splits open. “Show me your way is stronger, Explorer.”');
  return {ok:true,hp:sh.userData.maxHp};
}
function showBossBar(name){ var el=byId('bossBar'); if(el){ el.classList.add('show'); byId('bossName').textContent=name; updateBossBar(); } }
function hideBossBar(){ var el=byId('bossBar'); if(el) el.classList.remove('show'); }
function updateBossBar(){
  var boss=b5Runtime.boss; if(!boss) return;
  var sh=boss.shade, frac=Math.max(0,sh.userData.hp/sh.userData.maxHp);
  var fill=byId('bossFill'); if(fill) fill.style.width=(frac*100)+'%';
  var ph=byId('bossPhase'); if(ph) ph.textContent='Phase '+sh.userData.phase+' / 3 · '+Math.max(0,Math.ceil(sh.userData.hp))+' / '+sh.userData.maxHp+' HP';
}
function cancelBatch5Encounter(why){
  shades.slice().forEach(function(sh){ if(sh.userData.b5kind) removeBatch5Shade(sh); });
  if(b5Runtime.trial||b5Runtime.boss) toast(why||'The trial is abandoned — no penalty. Return when you are ready.',4200);
  b5Runtime.trial=null; b5Runtime.boss=null; b5Runtime.arenaMode=null; hideBossBar();
  if(b5Runtime.arenaInside) setArenaClosed(arenaSpot(b5Runtime.arenaInside),false);
}
function updateBatch5(dt,t){
  if(!player||!playerMesh) return;
  b5Runtime.tick-=dt;
  if(b5Runtime.tick<=0){ b5Runtime.tick=1.4; syncBatch5Visuals(); checkNetworkMilestones(); }
  if(b5Runtime.boss) updateBossBar();
  /* Abandon encounters on teleport/death-respawn (big position jump)
     or wandering far from the arena. Retry is always free. */
  var px=playerMesh.position.x,pz=playerMesh.position.z;
  if(b5Runtime.prevX!=null&&(b5Runtime.trial||b5Runtime.boss)){
    if(Math.hypot(px-b5Runtime.prevX,pz-b5Runtime.prevZ)>60) cancelBatch5Encounter('The ward pulls you clear — the encounter resets. Heal, regroup, retry.');
  }
  b5Runtime.prevX=px; b5Runtime.prevZ=pz;
  if(b5Runtime.arenaInside&&!b5Runtime.trial&&!b5Runtime.boss){
    var inSpot=arenaSpot(b5Runtime.arenaInside);
    if(inSpot&&Math.hypot(px-inSpot.x,pz-inSpot.z)>30){ setArenaClosed(inSpot,false); b5Runtime.arenaInside=null; }
  }
  var anchor=b5Runtime.boss?b5Runtime.boss:(b5Runtime.trial?b5ArenaPts[b5Runtime.trial.region]:null);
  if(anchor&&Math.hypot(px-anchor.x,pz-anchor.z)>170) cancelBatch5Encounter();
}

/* ---------- Quests (Batch 5 named quests) ---------- */
function questState(id){ var q=b5().quests[id]; return q?q.state:'available'; }
function questRec(id){ var b=b5(); if(!b.quests[id]) b.quests[id]={state:'available'}; return b.quests[id]; }
var B5_QUESTS=[
 {id:'q-network',kind:'Main',title:'Rebuild the Sanctuary Network',loc:'Crosshaven',giver:'Sanctuary Warden',
  desc:'The Sanctuary Warden asks you to reconnect all eight regional sanctuaries. Each attunement pays a milestone reward; the network complete pays in full.',
  rewards:'40 Coins per sanctuary attuned · 300 Coins · 40 Essence · 120 XP on completion',
  offer:'Eight sanctuaries, eight dark crystals, one continent holding its breath. Attune them all, Explorer — each one you light, the network pays you 40 coins, and when all eight burn, there is a Warden\'s reward waiting. Will you rebuild the Sanctuary Network?',
  progress:function(){ return {n:bandCount(),of:8,label:'Sanctuaries attuned'}; },
  target:function(){ return {x:8,z:26,label:'Sanctuary Warden'}; }},
 {id:'q-greener',kind:'Side',title:'A Greener Tomorrow',loc:'Greenhollow',giver:'Poppy',
  desc:'Poppy wants 3 Heartberries for the sanctuary garden\'s new beds.',
  rewards:'80 Coins · Verdant Ranger Top (or 60 Coins) · 40 XP · Greenhollow honour',
  offer:'The sanctuary garden is getting new beds, and Heartberries make the best starter stock. Gather 3 from the labelled plants around Greenhollow — they regrow in minutes — and I\'ll pay in coin and a ranger top I\'ve been saving.',
  progress:function(){ return {n:Math.min(3,player.items.heartberry||0),of:3,label:'Heartberries gathered'}; },
  target:function(){ var r=regionById('greenhollow'); return {x:r.x-14,z:r.z+44,label:'Poppy'}; }},
 {id:'q-tide',kind:'Side',title:'Tide to Table',loc:'Azure Reach',giver:'Bibi',
  desc:'Bibi the Harbour Cook wants 3 Azure Bloom Shells from the Azure shore.',
  rewards:'110 Coins · 2× Unity Tonic · 50 XP · Azure Reach honour',
  offer:'Azure Bloom Shells, three of them, blushing pink from the shore paths. They make the harbour\'s signature dish — and the Rangers\' favourite. Collect 3 and dinner, and payment, are on me.',
  progress:function(){ return {n:Math.min(3,player.items.azureBloomShell||0),of:3,label:'Azure Bloom Shells'}; },
  target:function(){ var r=regionById('azure'); return {x:r.x+34,z:r.z-24,label:'Bibi'}; }},
 {id:'q-spark',kind:'Side',title:'A Spark of Curiosity',loc:'Stormvale',giver:'Ivo',
  desc:'Ivo the Stormglass Maker wants your Band\'s scan records: scan or bond 4 Kinari species.',
  rewards:'90 Coins · 12 Essence · 50 XP · Stormvale honour',
  offer:'Stormglass remembers lightning; your Unity Band remembers Kinari. Scan or bond 4 species — any roads, any regions — and let me study the patterns. Curiosity pays, Explorer.',
  progress:function(){ return {n:Math.min(4,codexCount()),of:4,label:'Species scanned or bonded'}; },
  target:function(){ var r=regionById('stormvale'); return {x:r.x-12,z:r.z+34,label:'Ivo'}; }},
 {id:'q-scout',kind:'Side',title:'The Lost Scout',loc:'Stonefall',giver:'Ranger Bram',
  desc:'Scout Fen went missing in Stonefall, east toward the Great Quarry. Find Fen, then report back to Ranger Bram in Crosshaven.',
  rewards:'130 Coins · Swiftwind Boots (or 60 Coins) · 60 XP',
  offer:'Scout Fen missed two check-ins from Stonefall — last seen heading east past Stonebridge toward the Great Quarry. Find Fen, make sure that scout is breathing, then report back to me here in Crosshaven.',
  progress:function(){ var q=questRec('q-scout'); return {n:q.found?1:0,of:1,label:'Find Scout Fen in Stonefall'}; },
  target:function(){ var q=questRec('q-scout'); var r=regionById('stonefall');
    return q.found?{x:24,z:32,label:'Ranger Bram'}:{x:r.x+72,z:r.z-24,label:'Scout Fen (Stonefall)'}; }},
 {id:'q-drier',kind:'Side',title:'A Drier Tomorrow',loc:'Crosshaven',giver:'Keeper Lira',
  desc:'Keeper Lira of the Crosshaven Rangers: the canal gardens are drying out. Choose how to help — divert water with a Tide Kinari, or ration and rebuild with timber.',
  rewards:'Your choice: essence + honour, or coins + supplies',
  offer:'Crosshaven Rangers, Explorer — I\'m Keeper Lira. The canal gardens are drying out and the city must choose: divert water back with a Tide Kinari\'s help, or ration what we have and rebuild the beds with timber. Both work. They just pay differently — and say different things about us.',
  progress:function(){ var q=questRec('q-drier');
    if(q.choice==='divert') return {n:(getCompanionDef().element==='Tide'||q.done)?1:0,of:1,label:'Bring a Tide companion to Keeper Lira'};
    if(q.choice==='ration') return {n:Math.min(5,player.wood||0),of:5,label:'Wood for the garden beds'};
    return {n:0,of:1,label:'Choose how to help'}; },
  target:function(){ return {x:-8,z:30,label:'Keeper Lira'}; }}
];
function b5QuestDef(id){ return B5_QUESTS.filter(function(q){ return q.id===id; })[0]; }
function questReady(id){
  var def=b5QuestDef(id); if(!def) return false;
  if(questState(id)!=='active') return false;
  if(id==='q-network') return bandCount()>=8;
  var p=def.progress(); return p.n>=p.of;
}
function batch5QuestDefs(){
  if(!player) return []; ensureBatch5(player);
  return B5_QUESTS.map(function(def){
    var st=questState(def.id), p=def.progress();
    return {id:def.id,kind:def.kind,title:def.title,loc:def.loc,
      status:st==='done'?'completed':(st==='active'?'active':'locked'),
      desc:def.desc+(st==='available'?' Speak to '+def.giver+' to begin.':''),
      objectives:[{t:p.label,n:p.n,of:p.of}],
      rewards:def.rewards,target:def.target(),related:[]};
  });
}
function acceptQuest(id){
  var rec=questRec(id); rec.state='active'; rec.acceptedAt=Date.now();
  if(id==='q-network'){ rec.milestones=bandCount(); }
  player.trackedQuest=id;
  tone(720,.25); saveGame(false); syncBatch5Visuals(); updateHUD();
  toast('✦ Quest accepted — '+b5QuestDef(id).title+' (tracked in Band → Quests)',4200);
}
function completeQuest(id){
  var rec=questRec(id); if(rec.state==='done') return '';
  rec.state='done'; rec.doneAt=Date.now();
  var got='';
  if(id==='q-network'){
    var owed=Math.max(0,8-(rec.milestones||0))*40;
    got=grantReward({coins:300+owed,essence:40,xp:120},'Sanctuary Network');
  } else if(id==='q-greener'){
    player.items.heartberry=Math.max(0,(player.items.heartberry||0)-3);
    got=grantReward({coins:80,xp:40,equipment:{id:'verdant-top',name:'Verdant Ranger Top'},honour:{region:'greenhollow',pts:60}},'A Greener Tomorrow');
  } else if(id==='q-tide'){
    player.items.azureBloomShell=Math.max(0,(player.items.azureBloomShell||0)-3);
    got=grantReward({coins:110,xp:50,item:{id:'unityTonic',n:2,name:'Unity Tonic'},honour:{region:'azure',pts:60}},'Tide to Table');
  } else if(id==='q-spark'){
    got=grantReward({coins:90,essence:12,xp:50,honour:{region:'stormvale',pts:60}},'A Spark of Curiosity');
  } else if(id==='q-scout'){
    got=grantReward({coins:130,xp:60,equipment:{id:'swift-boots',name:'Swiftwind Boots'}},'The Lost Scout');
  } else if(id==='q-drier'){
    if(rec.choice==='divert') got=grantReward({coins:60,essence:25,xp:60,honour:{region:'azure',pts:80}},'A Drier Tomorrow');
    else { player.wood=Math.max(0,(player.wood||0)-5);
      got=grantReward({coins:160,xp:60,item:{id:'healingSalve',n:2,name:'Healing Salve'},honour:{region:'greenhollow',pts:40}},'A Drier Tomorrow'); }
  }
  bumpStat('namedQuests',1); checkAchievements(); saveGame(false); syncBatch5Visuals(); updateHUD(); tone(880,.35);
  toast('✦ Quest complete — '+b5QuestDef(id).title+'! '+got,6400);
  return got;
}
/* Sanctuary Network milestone payments, checked on attune/HUD tick. */
function checkNetworkMilestones(){
  if(!player||questState('q-network')!=='active') return;
  var rec=questRec('q-network'), now=bandCount();
  if(rec.milestones==null) rec.milestones=now;
  if(now>rec.milestones){
    var pay=(now-rec.milestones)*40; rec.milestones=now;
    player.gold+=pay; toast('⛩ Sanctuary Network: '+now+' / 8 attuned — milestone payment '+pay+' Coins.',4600);
    saveGame(false);
  }
}

/* ---------- NPC dialogue / services ---------- */
function talkBatch5(npc){
  ensureBatch5(player);
  var kind=npc.b5kind;
  if(kind==='chairman'){ openTrialsDesk(); return; }
  if(kind==='coordinator'){ openTrialsDesk(); return; }
  if(kind==='severance'){
    b5().severanceMet[npc.b5ref.sevId]=true; saveGame(false);
    openB5Modal('◆ '+npc.name,'<p>'+npc.b5ref.line+'</p><p><small>The cracked-diamond banner beside them does not flutter. There is no wind. It does not flutter anyway.</small></p>',
      [{label:'Walk away',fn:closeModals}]);
    return;
  }
  if(kind==='trialkeeper'){
    var r=regionById(npc.region), td=TRIAL_DEFS[npc.region], b=b5();
    openB5Modal(td.keeper+' — '+td.name,
      '<p>“'+td.motto+'” I keep the '+td.name+' for '+r.name+'. '
      +(!b.registered?'Register at the Crosshaven Trials desk, attune our sanctuary, and the arena is yours.'
        :!player.band[npc.region]?'Attune the '+r.name+' sanctuary first — the trial answers only to a lit crystal.'
        :b.sigils[npc.region]?'You hold our sigil. Practice here whenever you like'+(b.abominations[npc.region]?'.':' — and mind the thing your victory woke under the stones.')
        :'Light the three beacons with your companion, then face the trial shades. Win, and the sigil is yours.')+'</p>',
      [{label:'Enter the arena',primary:true,fn:function(){ openArenaMenu(npc.region); }},{label:'Close',fn:closeModals}]);
    return;
  }
  if(kind==='scout'){
    var rec=questRec('q-scout');
    if(questState('q-scout')==='active'&&!rec.found){
      rec.found=true; saveGame(false); syncBatch5Visuals();
      openB5Modal('Scout Fen','<p>“Explorer? Oh, thank the roads. Twisted my ankle watching Severance banners go up near the quarry — someone is marking Stonefall, and it isn\'t the Rangers. Tell Bram I\'m alive, and that the cracked diamonds are spreading.”</p>',
        [{label:'Report back to Ranger Bram',primary:true,fn:closeModals}]);
    } else {
      showDialogue('Scout Fen','Ankle\'s mending. Stonefall\'s quiet again — mostly. Mind the banners, Explorer.');
    }
    return;
  }
  if(kind==='role'){
    var def=npc.b5ref, crop=CROP_DEFS[npc.region];
    var held=player.items[crop.id]||0;
    openB5Modal(npc.name,
      '<p>'+def.line+'</p><p><b>Hint:</b> '+def.hint+'</p>'
      +'<p>You carry <b>'+held+' '+crop.name+'</b> (sells for '+crop.price+' coins each) and <b>'+player.gold+' coins</b>.</p>',
      [
       {label:'Sell all '+crop.name+' ('+(held*crop.price)+' coins)',disabled:held<=0,fn:function(){
          var n=player.items[crop.id]||0; player.items[crop.id]=0; player.gold+=n*crop.price;
          tone(760,.2); saveGame(false); updateHUD(); toast('Sold '+n+' '+crop.name+' for '+(n*crop.price)+' Coins.',3200); talkBatch5(npc);
        }},
       {label:'Buy Sweetbloom Berry — 18 coins',disabled:player.gold<18,fn:function(){
          player.gold-=18; player.items.sweetbloom=(player.items.sweetbloom||0)+1; tone(700,.15); saveGame(false); updateHUD(); talkBatch5(npc);
        }},
       {label:'Buy Trail Treats — 10 coins',disabled:player.gold<10,fn:function(){
          player.gold-=10; player.items.trailTreat=(player.items.trailTreat||0)+1; tone(700,.15); saveGame(false); updateHUD(); talkBatch5(npc);
        }},
       {label:'Buy Healing Salve — 22 coins',disabled:player.gold<22,fn:function(){
          player.gold-=22; player.items.healingSalve=(player.items.healingSalve||0)+1; tone(700,.15); saveGame(false); updateHUD(); talkBatch5(npc);
        }},
       {label:'Farewell',fn:closeModals}
      ]);
    return;
  }
  if(kind==='quest'){
    var qid=npc.b5ref.questId, qdef=b5QuestDef(qid), st=questState(qid);
    if(st==='available'){
      var btns=[{label:'Accept — '+qdef.title,primary:true,fn:function(){ closeModals(); acceptQuest(qid); }}];
      if(qid==='q-drier'){
        btns=[
         {label:'Divert the water (bring a Tide companion)',primary:true,fn:function(){ questRec(qid).choice='divert'; closeModals(); acceptQuest(qid); }},
         {label:'Ration & rebuild (bring 5 Wood)',fn:function(){ questRec(qid).choice='ration'; closeModals(); acceptQuest(qid); }},
         {label:'Not yet',fn:closeModals}];
      } else btns.push({label:'Not yet',fn:closeModals});
      openB5Modal(npc.name+' — '+qdef.title,'<p>'+qdef.offer+'</p><p><b>Rewards:</b> '+qdef.rewards+'</p>',btns);
    } else if(st==='active'){
      checkNetworkMilestones();
      if(questReady(qid)){
        openB5Modal(npc.name+' — '+qdef.title,'<p>You\'ve done it, Explorer. Crosshaven — the continent — thanks you.</p><p><b>Rewards:</b> '+qdef.rewards+'</p>',
          [{label:'Complete quest',primary:true,fn:function(){ closeModals(); completeQuest(qid); }},{label:'Not yet',fn:closeModals}]);
      } else {
        var p=qdef.progress();
        openB5Modal(npc.name+' — '+qdef.title,'<p>'+p.label+': <b>'+p.n+' / '+p.of+'</b>. '+(qid==='q-network'?'Each attunement pays 40 coins as it lights.':'')+'</p><p><b>Rewards:</b> '+qdef.rewards+'</p>',
          [{label:'Track this quest',fn:function(){ player.trackedQuest=qid; saveGame(false); closeModals(); updateHUD(); toast('Tracking '+qdef.title+'.',2600); }},{label:'Close',fn:closeModals}]);
      }
    } else {
      showDialogue(npc.name,'The continent is greener for your work, Explorer. Walk well.');
    }
    return;
  }
  showDialogue(npc.name,'Fine roads, these.');
}

/* ---------- Kinari Codex (internal dex keys kept for save compat) ---------- */
var dexUI={region:null,sel:null};
function speciesRegionMap(){
  var map={};
  REGIONS.forEach(function(r){ map[r.kinari]=r.id; });
  if(typeof B3_LINES!=='undefined') B3_LINES.forEach(function(line){
    if(line.base) map[line.base]=line.region;
    line.forms.forEach(function(f){ map[f[0]]=line.region; });
  });
  return map;
}
function dexCounts(){
  ensureBatch5(player);
  var owned={};
  getCollection().forEach(function(inst){ owned[inst.species]=(owned[inst.species]||0)+1; });
  return owned;
}
function dexStateOf(sp,owned){
  var ever=b5().dex.everBonded[sp]||0;
  if((owned[sp]||0)>0||ever>0||(player.codex&&player.codex[sp]==='bonded')) return 'bonded';
  if(player.codex&&player.codex[sp]==='scanned') return 'scanned';
  return 'unseen';
}
function renderDex(force){
  var wrap=byId('bmDex'); if(!wrap||!player) return;
  ensureBatch5(player); ensureCollection();
  if(!dexUI.region) dexUI.region=draft.homeRegion;
  var map=speciesRegionMap(), owned=dexCounts();
  var all=canonicalSpeciesIds();
  var bondedTotal=all.filter(function(sp){ return dexStateOf(sp,owned)==='bonded'; }).length;
  var scannedTotal=all.filter(function(sp){ return dexStateOf(sp,owned)!=='unseen'; }).length;
  var regionSpecies=all.filter(function(sp){ return map[sp]===dexUI.region; });
  var regionBonded=regionSpecies.filter(function(sp){ return dexStateOf(sp,owned)==='bonded'; }).length;
  var html='<div class="dex-head"><span><b>'+bondedTotal+' / '+all.length+' bonded</b> · '+scannedTotal+' seen · '
    +Math.round(bondedTotal/all.length*100)+'% complete</span>'
    +'<button type="button" class="btn primary" data-dex-mykinari>🎒 My Kinari (Collection)</button></div>'
    +'<div class="journal-secs">'+REGIONS.map(function(r){
        var rs=all.filter(function(sp){ return map[sp]===r.id; });
        var rb=rs.filter(function(sp){ return dexStateOf(sp,owned)==='bonded'; }).length;
        return '<button type="button" class="b2-chip'+(dexUI.region===r.id?' sel':'')+'" data-dex-region="'+r.id+'">'+affIcon(r.affinity)+r.name+' '+rb+'/'+rs.length+'</button>';
      }).join('')+'</div>'
    +'<p class="bm-panel-hint">'+regionById(dexUI.region).name+' — '+regionBonded+' / '+regionSpecies.length+' bonded ('
    +Math.round(regionBonded/Math.max(1,regionSpecies.length)*100)+'%). ??? = unseen · greyed = scanned · colour = bonded. Counts show held now / ever bonded / transferred.</p>'
    +'<div class="dex-grid">';
  regionSpecies.forEach(function(sp){
    var k=KINARI[sp], st=dexStateOf(sp,owned);
    var ever=b5().dex.everBonded[sp]||0, trans=b5().dex.transferred[sp]||0;
    var img='';
    if(st!=='unseen'){
      var url=(typeof kinariPortraitURLFor==='function')?kinariPortraitURLFor(sp):null;
      img=url?'<img src="'+url+'" alt="">':'<div class="dex-silhouette">'+k.name.charAt(0)+'</div>';
    } else img='<div class="dex-silhouette">???</div>';
    html+='<button type="button" class="dex-card '+st+(dexUI.sel===sp?' sel':'')+'" data-dex-species="'+sp+'">'+img
      +'<b>'+(st==='unseen'?'???':b2esc(k.name))+'</b>'
      +'<small>'+(st==='unseen'?'Unseen':st==='scanned'?'Scanned':'Bonded')+'<br>Held '+(owned[sp]||0)+' · Ever '+ever+' · Sent '+trans+'</small></button>';
  });
  html+='</div>';
  if(dexUI.sel&&KINARI[dexUI.sel]){
    var sp2=dexUI.sel,k2=KINARI[sp2],st2=dexStateOf(sp2,owned),info=WILD_INFO[sp2];
    var line=(typeof SPECIES_LINE!=='undefined'&&SPECIES_LINE[sp2])?SPECIES_LINE[sp2]:[sp2];
    var url2=st2!=='unseen'&&typeof kinariPortraitURLFor==='function'?kinariPortraitURLFor(sp2):null;
    html+='<div class="dex-detail">'+(url2?'<img src="'+url2+'" alt="">':'')
      +'<b>'+(st2==='unseen'?'???':b2esc(k2.name))+'</b> — '+b2esc(k2.species)+'<br>'
      +'Affinity: '+affIcon(k2.element)+' <b>'+k2.element+'</b> · Home region: <b>'+regionById(map[sp2]||dexUI.region).name+'</b><br>'
      +'Resonance Shift line: '+line.map(function(id){ return id===sp2?'<b>'+KINARI[id].name+'</b>':KINARI[id].name; }).join(' → ')+'<br>'
      +(st2==='unseen'?'<i>Scan this Kinari in the wild to reveal its behaviour and bond approach.</i>'
        :'<b>Behaviour:</b> '+b2esc(info?info.behaviour:k2.desc)+'<br><b>Bond approach:</b> '+(info?info.approach:'care')+' — '+b2esc(info?info.clue:'')+'<br>')
      +'Held now: <b>'+(owned[sp2]||0)+'</b> · Ever bonded: <b>'+(b5().dex.everBonded[sp2]||0)+'</b> · Transferred: <b>'+(b5().dex.transferred[sp2]||0)+'</b>'
      +'<div style="clear:both"></div></div>';
  }
  wrap.innerHTML=html;
  wrap.querySelectorAll('[data-dex-region]').forEach(function(btn){
    btn.addEventListener('click',function(){ dexUI.region=btn.getAttribute('data-dex-region'); dexUI.sel=null; renderDex(true); });
  });
  wrap.querySelectorAll('[data-dex-species]').forEach(function(btn){
    btn.addEventListener('click',function(){ dexUI.sel=btn.getAttribute('data-dex-species'); renderDex(true); });
  });
  var my=wrap.querySelector('[data-dex-mykinari]');
  if(my) my.addEventListener('click',function(){ openCollection(); });
}
function renderTrialsPanel(force){
  var wrap=byId('bmTrials'); if(!wrap||!player) return;
  ensureBatch5(player);
  var b=b5();
  wrap.innerHTML='<p class="bm-panel-hint">'+(b.registered?'Registered at the Crosshaven Trials desk.':'Not registered yet — visit the Trials desk in Crosshaven, beside the Herald.')
    +' A trial opens once its sanctuary is attuned: light 3 beacons with your companion, then face the trial shades. Winning earns the sigil and draws out the regional abomination.</p>'
    +sigilsHTML()
    +'<div class="sanct-sec-title">Battle Records</div>'+trialRecordText()
    +'<p class="bm-panel-hint">Project Unity waits at the Unity Monument in Crosshaven once all eight sigils are won and all eight abominations broken. In the design docs the combined abomination comes first; here the regional abominations are trial finales and Project Unity is the finale.</p>';
}

/* ---------- Batch 5 test hooks ---------- */
window.__testTrials=function(opts){
  opts=opts||{};
  var arenas=REGIONS.map(function(r){ var pt=b5ArenaPts[r.id]; return {region:r.id,x:pt?Math.round(pt.x):null,z:pt?Math.round(pt.z):null,wet:pt?isWet(pt.x,pt.z,1):null}; });
  var res={ok:arenas.every(function(a){ return a.wet===false; }),registered:b5().registered,sigils:sigilCount(),arenas:arenas,
    keepers:npcs.filter(function(n){ return n.b5kind==='trialkeeper'; }).length};
  if(opts.register){ b5().registered=true; res.registered=true; }
  if(opts.openDesk){ openTrialsDesk(); res.deskOpen=byId('b5Modal').classList.contains('open');
    res.deskButtons=byId('b5Btns').querySelectorAll('button').length; if(!opts.keepOpen) closeModals(); }
  if(opts.win){
    var region=opts.win===true?draft.homeRegion:opts.win;
    b5().registered=true; player.band[region]=true;
    var pt=b5ArenaPts[region];
    playerMesh.position.set(pt.x,standY(pt.x,pt.z),pt.z); moveTarget=null;
    var started=startTrial(region);
    res.started=started.ok;
    if(started.ok){
      for(var i=0;i<3;i++) lightBeacon({region:region,beacon:i,x:pt.x,z:pt.z});
      res.phaseAfterBeacons=b5Runtime.trial?b5Runtime.trial.phase:null;
      shades.slice().forEach(function(sh){ if(sh.userData.b5kind==='trial') damageShade(sh,9999,'test'); });
      res.sigilsAfter=sigilCount(); res.sigilWon=!!b5().sigils[region];
      res.rewardPopup=byId('b5Modal').classList.contains('open');
      closeModals(); b5Runtime.arenaInside=null;
      res.ok=res.ok&&res.sigilWon&&!b5Runtime.trial;
    }
  }
  return res;
};
window.__testQuests5=function(opts){
  opts=opts||{};
  var defs=batch5QuestDefs();
  var res={ok:defs.length===6,quests:defs.map(function(d){ return {id:d.id,title:d.title,status:d.status,objective:d.objectives[0]}; }),
    givers:npcs.filter(function(n){ return n.b5kind==='quest'; }).length,
    forageNodes:b5ForageNodes.length,shellNodes:b5ShellNodes.length,
    forageWet:b5ForageNodes.filter(function(n){ return isWet(n.x,n.z,1); }).length,
    shellsWet:b5ShellNodes.filter(function(n){ return isWet(n.x,n.z,1); }).length};
  res.ok=res.ok&&res.forageNodes===24&&res.shellNodes===6&&res.forageWet===0&&res.shellsWet===0;
  if(opts.complete){
    var id=opts.complete;
    if(questState(id)==='available') acceptQuest(id);
    if(id==='q-greener') player.items.heartberry=Math.max(player.items.heartberry||0,3);
    if(id==='q-tide') player.items.azureBloomShell=Math.max(player.items.azureBloomShell||0,3);
    if(id==='q-scout') questRec(id).found=true;
    if(id==='q-drier'&&!questRec(id).choice) questRec(id).choice='ration';
    if(id==='q-drier'&&questRec(id).choice==='ration') player.wood=Math.max(player.wood||0,5);
    var goldBefore=player.gold;
    res.ready=questReady(id);
    if(res.ready) completeQuest(id);
    res.stateAfter=questState(id); res.goldDelta=player.gold-goldBefore;
    res.ok=res.ok&&res.stateAfter==='done';
  }
  return res;
};
window.__testAbomination=function(opts){
  opts=opts||{};
  var region=opts.region||draft.homeRegion;
  b5().registered=true; player.band[region]=true; b5().sigils[region]=true;
  var pt=b5ArenaPts[region];
  playerMesh.position.set(pt.x,standY(pt.x,pt.z),pt.z+8); moveTarget=null;
  var started=opts.projectUnity?{ok:true,hp:null}:startAbomination(region);
  var res={ok:started.ok,region:region,bossHp:started.hp,bossBarShown:byId('bossBar').classList.contains('show')};
  if(started.ok&&opts.defeat){
    var sh=b5Runtime.boss.shade;
    damageShade(sh,Math.ceil(sh.userData.maxHp*.4),'test'); /* phase 2 */
    res.phaseAfterHit=sh.userData.phase;
    damageShade(sh,99999,'test');
    res.defeated=!!b5().abominations[region];
    res.bossBarHidden=!byId('bossBar').classList.contains('show');
    res.rewardPopup=byId('b5Modal').classList.contains('open');
    closeModals(); b5Runtime.arenaInside=null;
    shades.slice().forEach(function(s){ if(s.userData.b5kind) removeBatch5Shade(s); });
    res.ok=res.ok&&res.defeated&&res.bossBarHidden;
  }
  if(opts.projectUnity){
    REGIONS.forEach(function(r){ b5().sigils[r.id]=true; b5().abominations[r.id]=true; });
    playerMesh.position.set(0,standY(0,-44),-44); moveTarget=null;
    var pu=startProjectUnity();
    res.projectStarted=pu.ok; res.projectHp=pu.hp;
    if(pu.ok&&opts.defeatProject){
      damageShade(b5Runtime.boss.shade,999999,'test');
      res.projectDefeated=!!b5().projectUnity;
      res.rewardPopup=byId('b5Modal').classList.contains('open');
      closeModals(); b5Runtime.arenaInside=null;
      shades.slice().forEach(function(s){ if(s.userData.b5kind) removeBatch5Shade(s); });
      res.ok=res.ok&&res.projectDefeated;
    }
  }
  return res;
};
window.__testDex=function(opts){
  opts=opts||{};
  var map=speciesRegionMap(), owned=dexCounts(), all=canonicalSpeciesIds();
  var perRegion={};
  REGIONS.forEach(function(r){ perRegion[r.id]=all.filter(function(sp){ return map[sp]===r.id; }).length; });
  var res={ok:all.length===78&&Object.keys(perRegion).every(function(k){ return perRegion[k]>0; }),
    total:all.length,perRegion:perRegion,
    bonded:all.filter(function(sp){ return dexStateOf(sp,owned)==='bonded'; }).length,
    everBondedSpecies:Object.keys(b5().dex.everBonded).filter(function(k){ return b5().dex.everBonded[k]>0; }).length};
  if(opts.open){
    if(typeof openBandMenu==='function') openBandMenu();
    setBandPanel('dex'); renderDex(true);
    var wrap=byId('bmDex');
    res.cards=wrap.querySelectorAll('.dex-card').length;
    res.hasMyKinari=!!wrap.querySelector('[data-dex-mykinari]');
    res.text=wrap.textContent.slice(0,200);
    res.ok=res.ok&&res.cards>0&&res.hasMyKinari;
    if(!opts.keepOpen&&typeof closeBandMenu==='function') closeBandMenu();
  }
  return res;
};

/* =====================================================================
   BATCH 6 — SETTLEMENT KITS, INTERIORS, PLAYER HOME / MED CENTRE /
   NOTICE BOARDS, SHOPS / STALLS / TAVERN DRINKS, BRAND PASS
   (Phil's approved 31-item programme, items 28-31, plus his fold-ins:
   enterable interiors with quest NPCs inside; taverns sell drinks for
   coins that boost health.) Builds on Batches 1-5; state lives in
   player.batch6 (saved, old saves backfilled). No new point lights —
   interiors are warm emissive rooms far outside the continent, entered
   by door Interact; the companion follows inside. Saves always store
   the outdoor door spot, never the interior, so a reload can never
   strand the player indoors.
   Pricing (against 12-coin flights, 80-160 coin named quests, role-NPC
   basics at 10-22): drinks 12-18, med heal 15 (free under 25% health),
   Kinari Centre heal 12, stall food 8-18, crafting 14-30, resource
   buy 3-6 / sell 1-2, gear at Outfitter prices.
   ===================================================================== */
var DRINK_DEFS=[
 {id:'berryCordial',icon:'🍓',name:'Berry Cordial',price:12,desc:'Sweetbloom and heartberry, warmed. Restores 40 Health now.',heal:40},
 {id:'emberAle',icon:'🍺',name:'Ember Ale',price:18,desc:'Cinderhold-brewed courage. +20 max Health and heal 20, for 5 minutes.',maxHpBonus:20,heal:20,mins:5},
 {id:'stormStout',icon:'⚡',name:'Storm Stout',price:16,desc:'Voltstead stout with a crackle. Move 20% faster for 3 minutes.',speedMul:1.2,mins:3},
 {id:'mooncapTea',icon:'🍵',name:'Mooncap Tea',price:14,desc:'Duskmire mooncap, steeped gentle. Restores 25 Unity now.',unity:25}
];
var B6_TAVERNS={crosshaven:'The Compass Star Tavern',greenhollow:'The Fernbridge Inn',azure:'The Sapphire Bay Inn',stonefall:'The Stonebridge Inn',stormvale:'The Voltstead Inn',embercrag:'The Cinderhold Inn',skyridge:'The Aerlith Inn',frostmere:'The Pinewhite Inn',duskmire:'The Reedhollow Inn'};
var B6_SIGNATURE={crosshaven:['Guild Hall','✦'],greenhollow:['Tree Observatory','🌳'],azure:['Lighthouse','🗼'],stonefall:['Quarry Office','⛏'],stormvale:['Storm Beacon','⚡'],embercrag:['Smelter','🔥'],skyridge:['Windmill','🌬'],frostmere:['Aurora Lodge','🌌'],duskmire:['Swamp Dock','🛶']};
var B6_INNKEEPERS={crosshaven:'Innkeeper Marla',greenhollow:'Innkeeper Fern',azure:'Innkeeper Bibi’s Sister, Ana',stonefall:'Innkeeper Greta’s Brother, Tam',stormvale:'Innkeeper Sable',embercrag:'Innkeeper Hollis’s Wife, Petra',skyridge:'Innkeeper Wren',frostmere:'Innkeeper Sanna’s Aunt, Liv',duskmire:'Innkeeper Moth’s Cousin, Rue'};
var b6Built=false, b6Inside=null, b6Return=null, b6CamSave=null;
var b6Buildings=[], b6Interiors={}, b6StallPts=[], b6BoardPts=[], b6DoorPts=[];
var B6_ROOM_W=17, B6_ROOM_D=13;

function ensureBatch6(p){
  if(!p) return;
  if(!p.batch6||typeof p.batch6!=='object') p.batch6={};
  var b=p.batch6;
  if(!b.storage||typeof b.storage!=='object') b.storage={};
  if(!b.buffs||typeof b.buffs!=='object') b.buffs={};
  if(!b.notice||typeof b.notice!=='object') b.notice={};
  if(!b.notice.jobs||typeof b.notice.jobs!=='object') b.notice.jobs={};
  if(!b.visitedInteriors||typeof b.visitedInteriors!=='object') b.visitedInteriors={};
  if(typeof b.homeRests!=='number') b.homeRests=0;
  if(p===player) b6PruneBuffs();
}
function b6(){ ensureBatch6(player); return player.batch6; }
function b6PruneBuffs(){
  if(!player||!player.batch6||!player.batch6.buffs) return;
  var now=Date.now(), changed=false;
  Object.keys(player.batch6.buffs).forEach(function(id){
    var bf=player.batch6.buffs[id];
    if(!bf||!bf.expiresAt||now>=bf.expiresAt){
      if(bf&&bf.maxHpBonus){ player.maxHp=Math.max(10,player.maxHp-bf.maxHpBonus); player.hp=Math.min(player.hp,player.maxHp); }
      delete player.batch6.buffs[id]; changed=true;
      if(bf&&bf.name) toast('🍺 '+bf.name+' wears off.',2600);
    }
  });
  if(changed){ renderBuffPill(); if(typeof updateHUD==='function') updateHUD(); }
}
function b6Buff(id){ if(!player) return null; ensureBatch6(player); var bf=player.batch6.buffs[id]; return (bf&&bf.expiresAt>Date.now())?bf:null; }
function b6SpeedMul(){ var bf=b6Buff('stormStout'); return bf?1.2:1; }
function b6FloorY(){ return b6Inside?0:null; }
function b6SavePos(){ return b6Inside&&b6Return?{x:b6Return.x,z:b6Return.z}:null; }
function renderBuffPill(){
  var el=typeof byId==='function'?byId('buffPill'):null; if(!el||!player) return;
  ensureBatch6(player);
  var parts=[];
  Object.keys(player.batch6.buffs).forEach(function(id){
    var bf=player.batch6.buffs[id]; if(!bf||bf.expiresAt<=Date.now()) return;
    var s=Math.ceil((bf.expiresAt-Date.now())/1000);
    parts.push(bf.icon+' '+bf.name+' '+Math.floor(s/60)+':'+('0'+(s%60)).slice(-2));
  });
  el.textContent=parts.join('  ·  ');
  el.style.display=parts.length?'':'none';
}
function buyDrink(id,settlementId){
  var def=DRINK_DEFS.filter(function(d){ return d.id===id; })[0];
  if(!def||!player) return false;
  ensureBatch6(player);
  if(player.gold<def.price){ toast(def.name+' costs '+def.price+' coins — you have '+player.gold+'. Notice boards and quests pay well.'); return false; }
  var existing=b6Buff(id);
  player.gold-=def.price;
  if(def.heal) player.hp=Math.min(player.maxHp+(existing?0:(def.maxHpBonus||0)),player.hp+def.heal);
  if(def.unity) player.unity=Math.min(player.maxUnity,player.unity+def.unity);
  if(def.mins){
    if(def.maxHpBonus&&!existing) player.maxHp+=def.maxHpBonus;
    player.batch6.buffs[id]={name:def.name,icon:def.icon,expiresAt:Date.now()+def.mins*60000,
      maxHpBonus:def.maxHpBonus?(existing?existing.maxHpBonus:def.maxHpBonus):0};
    player.hp=Math.min(player.maxHp,player.hp);
  }
  bumpStat('drinks',1); checkAchievements(); tone(700,.2);
  toast(def.icon+' '+def.name+' — '+def.desc+' ('+def.price+' coins)',4200);
  renderBuffPill(); saveGame(false); updateHUD();
  if(settlementId) openTavernMenu(settlementId);
  return true;
}

/* ---------- notice-board jobs (repeatable, refresh each in-game day) ---------- */
function noticeJobPool(settlementId){
  var region=settlementId==='crosshaven'?draft.homeRegion:settlementId;
  var r=regionById(region), crop=CROP_DEFS[region];
  return [
   {id:settlementId+'-shades',kind:'shades',icon:'⚔',title:'Shades on the '+r.name+' roads',need:3,pay:55,
    desc:'Drive off 3 Hollow shades anywhere on the roads. The board pays on your word and the Band’s record.'},
   {id:settlementId+'-crop',kind:'crop',icon:crop.icon,title:'Gather '+crop.name+' for the town',need:3,pay:45,crop:crop,
    desc:'Gather 3 '+crop.name+' from the labelled '+r.name+' plants and bring them to the board. They go to the town stores.'},
   {id:settlementId+'-scan',kind:'scan',icon:'◎',title:'Scan Kinari for the Field Guide',need:2,pay:50,
    desc:'Scan 2 Kinari species you have not recorded before. The Rangers keep the town copy of the Field Guide.'},
   {id:settlementId+'-timber',kind:'timber',icon:'🪵',title:'Timber for repairs',need:5,pay:40,
    desc:'Chop 5 wood from gold-ringed trees and stack it by the board. Fences, docks and roofs all need it.'}
  ];
}
function noticeBaseline(kind,cropId){
  if(kind==='shades') return player.kills||0;
  if(kind==='scan') return codexCount();
  if(kind==='timber') return (player.gathered&&player.gathered.wood)||0;
  if(kind==='crop') return player.items[cropId]||0;
  return 0;
}
function noticeProgress(job){
  var rec=b6().notice.jobs[job.id];
  if(!rec||rec.state!=='active') return {n:0,of:job.need};
  var now=noticeBaseline(job.kind,job.crop?job.crop.id:null);
  return {n:Math.max(0,Math.min(job.need,now-(rec.baseline||0))),of:job.need};
}
function noticeJobState(settlementId,job){
  var rec=b6().notice.jobs[job.id];
  if(!rec) return 'available';
  if(rec.day!==(player.gameDay||1)) return 'available'; /* refreshed overnight */
  return rec.state;
}
function acceptNoticeJob(settlementId,jobId){
  var job=noticeJobPool(settlementId).filter(function(j){ return j.id===jobId; })[0];
  if(!job) return false;
  b6().notice.jobs[jobId]={state:'active',day:player.gameDay||1,baseline:noticeBaseline(job.kind,job.crop?job.crop.id:null),settlement:settlementId};
  player.trackedQuest='notice:'+jobId;
  tone(720,.2); saveGame(false); updateHUD();
  toast('📌 Notice job accepted — '+job.title+' (tracked in Band → Quests)',4200);
  openNoticeBoard(settlementId);
  return true;
}
function claimNoticeJob(settlementId,jobId){
  var job=noticeJobPool(settlementId).filter(function(j){ return j.id===jobId; })[0];
  if(!job) return false;
  var p=noticeProgress(job);
  if(p.n<p.of){ toast(job.title+': '+p.n+' / '+p.of+' — not done yet.'); return false; }
  if(job.kind==='crop') player.items[job.crop.id]=Math.max(0,(player.items[job.crop.id]||0)-job.need);
  if(job.kind==='timber') player.wood=Math.max(0,(player.wood||0)-job.need);
  b6().notice.jobs[jobId]={state:'done',day:player.gameDay||1,baseline:0,settlement:settlementId};
  player.gold+=job.pay;
  if(settlementId!=='crosshaven') gainHonour(settlementId,25,'notice-board job');
  bumpStat('noticeJobs',1); checkAchievements(); tone(880,.3);
  toast('📌 Job done — '+job.title+'! +'+job.pay+' Coins. Fresh notices go up tomorrow.',5200);
  saveGame(false); updateHUD(); openNoticeBoard(settlementId);
  return true;
}
function batch6QuestDefs(){
  if(!player) return []; ensureBatch6(player);
  var out=[];
  Object.keys(player.batch6.notice.jobs).forEach(function(jobId){
    var rec=player.batch6.notice.jobs[jobId];
    if(!rec||rec.day!==(player.gameDay||1)||rec.state!=='active') return;
    var job=noticeJobPool(rec.settlement).filter(function(j){ return j.id===jobId; })[0];
    if(!job) return;
    var p=noticeProgress(job);
    var board=b6BoardPts.filter(function(b){ return b.settlement===rec.settlement; })[0];
    out.push({id:'notice:'+jobId,kind:'Side',title:'📌 '+job.title,
      loc:rec.settlement==='crosshaven'?'Crosshaven':regionById(rec.settlement).name,
      status:'active',desc:job.desc+' Return to the notice board to claim '+job.pay+' coins.',
      objectives:[{t:job.title,n:p.n,of:p.of}],rewards:job.pay+' Coins',
      target:board?{x:board.x,z:board.z,label:'Notice Board'}:null,related:[]});
  });
  return out;
}


/* ============================================================
   V3 ARCHITECTURE & PROPS (overhaul stage, V2.1.0)
   Approach: merged in-code geometry for buildings (async GLB
   swap-in would pop in and risk doors/labels/footprints, and
   per-region palettes are already parametric), plus a Sculta-
   authored props cluster (barrel/crate/sack) shipped as a
   base64 GLB through EoUAssets with an in-code fallback.
   Every static architecture group is tagged with archTag();
   after the world is built, mergeArchStatic() merges each
   group's meshes by material + shadow flags, so richer
   dressing costs almost no extra draw calls. Animated or
   state-swapped meshes opt out via userData.baseY (bobbing
   crystals) or userData.noMerge (sigil discs, waypoint
   crystals); labels (sprites), lights, instanced meshes and
   transparent/water surfaces are never merged.
   ============================================================ */
var ARCH_GROUPS=[];
var ARCH_STATS={groups:0,meshesBefore:0,meshesAfter:0,mergedBuckets:0,propsSource:'pending',propsPlaced:0};
function archTag(g){ if(g&&!g.userData.archStatic){ g.userData.archStatic=true; ARCH_GROUPS.push(g); } return g; }
function archMergeGeometry(items){
  var pos=[],nor=[],uv=[],col=[],hasCol=false;
  items.forEach(function(it){ if(it.geo.attributes.color) hasCol=true; });
  items.forEach(function(it){
    var geo=it.geo.index?it.geo.toNonIndexed():it.geo.clone();
    geo.applyMatrix4(it.matrix);
    var p=geo.attributes.position,n=geo.attributes.normal,u=geo.attributes.uv,c=geo.attributes.color;
    for(var i=0;i<p.count;i++){
      pos.push(p.getX(i),p.getY(i),p.getZ(i));
      if(n) nor.push(n.getX(i),n.getY(i),n.getZ(i)); else nor.push(0,1,0);
      if(u) uv.push(u.getX(i),u.getY(i)); else uv.push(0,0);
      if(hasCol){ if(c) col.push(c.getX(i),c.getY(i),c.getZ(i)); else col.push(1,1,1); }
    }
    geo.dispose();
  });
  var out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(hasCol) out.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  out.computeBoundingSphere();
  return out;
}
function mergeArchStatic(){
  if(typeof scene==='undefined'||!scene) return ARCH_STATS;
  scene.updateMatrixWorld(true);
  ARCH_GROUPS.forEach(function(g){
    if(g.userData.archMerged) return;
    g.userData.archMerged=true;
    ARCH_STATS.groups++;
    var inv=new THREE.Matrix4().copy(g.matrixWorld).invert();
    var buckets={},order=[],before=0;
    var meshes=[];
    (function walk(o,skip){
      var s=skip||(o!==g&&o.userData&&o.userData.noMergeGroup);
      if(o!==g&&o.isMesh&&!s) meshes.push(o);
      (o.children||[]).forEach(function(c){ walk(c,s); });
    })(g,false);
    meshes.forEach(function(o){
      if(o.isInstancedMesh||o.isSkinnedMesh) return;
      if(!o.geometry||!o.geometry.attributes||!o.geometry.attributes.position) return;
      if(Array.isArray(o.material)||!o.material) return;
      if(o.material.transparent) return;
      if(o.name==='ground') return;
      if(o.userData&&(o.userData.noMerge||o.userData.baseY!==undefined)) return;
      before++;
      var key=o.material.uuid+'|'+(o.castShadow?1:0)+'|'+(o.receiveShadow?1:0);
      if(!buckets[key]){ buckets[key]={mat:o.material,cast:!!o.castShadow,recv:!!o.receiveShadow,items:[]}; order.push(key); }
      buckets[key].items.push({mesh:o,geo:o.geometry,matrix:new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld)});
    });
    var after=0;
    order.forEach(function(key){
      var b=buckets[key];
      if(b.items.length<2){ after+=b.items.length; return; }
      var merged=new THREE.Mesh(archMergeGeometry(b.items),b.mat);
      merged.castShadow=b.cast; merged.receiveShadow=b.recv; merged.name='arch-merged';
      b.items.forEach(function(it){ if(it.mesh.parent) it.mesh.parent.remove(it.mesh); });
      g.add(merged);
      ARCH_STATS.mergedBuckets++;
      after+=1;
    });
    ARCH_STATS.meshesBefore+=before;
    ARCH_STATS.meshesAfter+=after;
  });
  return ARCH_STATS;
}
window.__archAudit=function(){
  var merged=0;
  if(typeof scene!=='undefined'&&scene) scene.traverse(function(o){ if(o.isMesh&&o.name==='arch-merged') merged++; });
  return {groups:ARCH_STATS.groups,meshesBefore:ARCH_STATS.meshesBefore,meshesAfter:ARCH_STATS.meshesAfter,
    mergedMeshes:merged,propsSource:ARCH_STATS.propsSource,propsPlaced:ARCH_STATS.propsPlaced,
    buildings:(typeof b6Buildings!=='undefined'?b6Buildings.length:null),
    stalls:(typeof b6StallPts!=='undefined'?b6StallPts.length:null),
    interiors:(typeof b6Interiors!=='undefined'?Object.keys(b6Interiors).length:null)};
};
/* Sculta props cluster: fallback first (merged with its building),
   GLB swaps in per placement when it arrives. Placements are
   recorded by archPropsAt() during building construction. */
var ARCH_PROP_SPOTS=[];
function archPropsFallback(){
  var g=new THREE.Group();
  var wood=ART.woodMat(0x9a6b3f,.85), woodD=ART.woodMat(0x6b4a2a,.9), iron=ART.std(0x3a3a40,{rough:.45,metal:.7});
  var barrel=new THREE.Mesh(new THREE.CylinderGeometry(.34,.34,1.0,12),wood); barrel.position.y=.5; barrel.castShadow=true; g.add(barrel);
  [.18,.5,.82].forEach(function(y){ var hoop=new THREE.Mesh(new THREE.TorusGeometry(.35,.025,6,16),iron); hoop.rotation.x=Math.PI/2; hoop.position.y=y; g.add(hoop); });
  var crate=new THREE.Mesh(new THREE.BoxGeometry(.85,.85,.85),ART.std(0xa87f52,{rough:.9,map:ART.plankTex})); crate.position.set(.95,.43,.15); crate.castShadow=true; g.add(crate);
  var brace=new THREE.Mesh(new THREE.BoxGeometry(1.05,.14,.06),woodD); brace.position.set(.95,.43,-.3); brace.rotation.z=.66; g.add(brace);
  var sack=new THREE.Mesh(new THREE.SphereGeometry(.34,10,8),ART.std(0xb89f73,{rough:1,map:ART.fabricTex})); sack.scale.y=.82; sack.position.set(.35,.28,.72); sack.castShadow=true; g.add(sack);
  return g;
}
function archPropsAt(parent,x,z,ry){
  var holder=new THREE.Group(); holder.position.set(x,0,z); holder.rotation.y=ry||0; holder.userData.noMergeGroup=true;
  holder.add(archPropsFallback());
  parent.add(holder);
  ARCH_PROP_SPOTS.push(holder);
  ARCH_STATS.propsPlaced++;
  return holder;
}
function archLoadProps(){
  if(ARCH_STATS.propsSource!=='pending') return;
  if(typeof EoUAssets==='undefined'||typeof scene==='undefined'||!scene) return;
  ARCH_STATS.propsSource='loading';
  EoUAssets.load('props',archPropsFallback).then(function(res){
    ARCH_STATS.propsSource=res.source;
    if(res.source!=='glb'){
      ARCH_PROP_SPOTS.forEach(function(h){ h.userData.noMergeGroup=false; archTag(h); });
      mergeArchStatic();
      return;
    }
    /* One InstancedMesh per GLB material across every placement:
       ~6 draw calls for all props clusters in the world. */
    scene.updateMatrixWorld(true);
    res.group.updateMatrixWorld(true);
    var inv=new THREE.Matrix4().copy(res.group.matrixWorld).invert();
    var buckets={},order=[];
    res.group.traverse(function(o){
      if(!o.isMesh||Array.isArray(o.material)) return;
      var key=o.material.uuid;
      if(!buckets[key]){ buckets[key]={mat:o.material,items:[]}; order.push(key); }
      buckets[key].items.push({geo:o.geometry,matrix:new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld)});
    });
    order.forEach(function(key){
      var b=buckets[key];
      var im=new THREE.InstancedMesh(archMergeGeometry(b.items),b.mat,ARCH_PROP_SPOTS.length);
      im.castShadow=true; im.receiveShadow=true; im.name='arch-props-instanced';
      ARCH_PROP_SPOTS.forEach(function(holder,i){ im.setMatrixAt(i,holder.matrixWorld); });
      im.count=ARCH_PROP_SPOTS.length;
      scene.add(im);
    });
    ARCH_PROP_SPOTS.forEach(function(holder){ if(holder.parent) holder.parent.remove(holder); });
    ARCH_PROP_SPOTS.length=0;
  }).catch(function(){ ARCH_STATS.propsSource='fallback'; });
}

/* ---------- settlement kits: buildings, stalls, boards, wells ---------- */
var B6_MATS={};
function b6Mat(color,opts){
  opts=opts||{};
  var key=color+'|'+(opts.rough!=null?opts.rough:.88)+'|'+(opts.emissive||0)+'|'+(opts.ei||0)+'|'+(opts.flat?1:0)+'|'+(opts.map?opts.map.uuid:'-');
  if(!B6_MATS[key]) B6_MATS[key]=ART.std(color,{rough:opts.rough!=null?opts.rough:.88,metal:opts.metal||0,map:opts.map||null,emissive:opts.emissive||0,emissiveIntensity:opts.ei||0,flat:!!opts.flat});
  return B6_MATS[key];
}
function b6Box(parent,mat,w,h,d,x,y,z,ry){ var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); if(ry)m.rotation.y=ry; m.castShadow=true; m.receiveShadow=true; parent.add(m); return m; }
function b6Cyl(parent,mat,r1,r2,h,seg,x,y,z){ var m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,seg),mat); m.position.set(x,y,z); m.castShadow=true; parent.add(m); return m; }
function b6Roof(parent,mat,w,d,y,h){
  var slab=new THREE.BoxGeometry(Math.hypot(w/2,h)+.5,.16,d+.7);
  var ang=Math.atan2(h,w/2);
  var l=new THREE.Mesh(slab,mat); l.position.set(-w/4,y+h/2,0); l.rotation.z=ang; l.castShadow=true; parent.add(l);
  var r=new THREE.Mesh(slab,mat); r.position.set(w/4,y+h/2,0); r.rotation.z=-ang; r.castShadow=true; parent.add(r);
  b6Box(parent,b6Mat(0x5c422a,{rough:.9}),.34,.22,d+.8,0,y+h+.05,0);
}
function makeKitBuilding(kind,label,accent,settlementId){
  var g=new THREE.Group();
  var wall=b6Mat(settlementId==='frostmere'?0xdcebf2:settlementId==='embercrag'?0x6b5a4d:0xd8c4a2,{rough:.94,map:ART.plasterTex});
  var timber=b6Mat(0x6b4a2a,{rough:.9,map:ART.woodTex}), stone=b6Mat(0x9a938a,{rough:.95,map:ART.stoneTex});
  var roof=b6Mat(settlementId==='frostmere'?0xbcd9ea:accent,{rough:.85,map:ART.roofTex});
  var glow=b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.65});
  var tall=(kind==='townhall'||kind==='guild')?5.2:4.1, W=7.2, D=6.0;
  if(kind==='watchtower'){
    b6Cyl(g,stone,2.3,2.9,10.5,10,0,5.25,0);
    b6Cyl(g,timber,3.1,3.1,.5,10,0,10.7,0);
    for(var i=0;i<8;i++){ var a=i/8*Math.PI*2; b6Box(g,stone,.7,1.0,.7,Math.cos(a)*2.85,11.4,Math.sin(a)*2.85,a); }
    var cone=new THREE.Mesh(new THREE.ConeGeometry(3.4,2.6,10),roof); cone.position.y=13.2; cone.castShadow=true; g.add(cone);
    b6Box(g,glow,.7,1.0,.15,0,8.6,2.55);
    b6Box(g,timber,1.1,2.2,.16,0,1.1,2.95);
  } else if(kind==='signature'&&settlementId==='skyridge'){ /* Windmill */
    b6Cyl(g,wall,2.2,3.0,8.6,10,0,4.3,0);
    var wc=new THREE.Mesh(new THREE.ConeGeometry(3.0,2.2,10),roof); wc.position.y=9.7; wc.castShadow=true; g.add(wc);
    for(var b=0;b<4;b++){ var blade=b6Box(g,b6Mat(0xf2ead6,{rough:.9}),.55,4.6,.08,0,0,0); blade.position.set(Math.cos(b*Math.PI/2+.4)*2.1,7.6+Math.sin(b*Math.PI/2+.4)*2.1,2.75); blade.rotation.z=b*Math.PI/2+.4-Math.PI/2; }
    b6Box(g,timber,1.1,2.2,.16,0,1.1,2.95);
  } else if(kind==='signature'&&settlementId==='azure'){ /* Lighthouse */
    b6Cyl(g,b6Mat(0xf2ead6,{rough:.85}),1.7,2.4,9.5,12,0,4.75,0);
    b6Cyl(g,b6Mat(0xb8432c,{rough:.85}),1.95,2.15,1.8,12,0,3.4,0);
    b6Cyl(g,b6Mat(0xb8432c,{rough:.85}),1.72,1.85,1.8,12,0,6.8,0);
    b6Cyl(g,glow,1.15,1.15,1.3,10,0,10.1,0);
    var lc=new THREE.Mesh(new THREE.ConeGeometry(1.7,1.5,10),roof); lc.position.y=11.5; lc.castShadow=true; g.add(lc);
    b6Box(g,timber,1.0,2.1,.16,0,1.05,2.35);
  } else if(kind==='signature'&&settlementId==='greenhollow'){ /* Tree Observatory */
    b6Cyl(g,b6Mat(0x5c422a,{rough:.95}),.9,1.5,7.5,9,0,3.75,0);
    var crown=new THREE.Mesh(new THREE.IcosahedronGeometry(3.4,1),b6Mat(0x3f7a44,{rough:.95,flat:true})); crown.position.y=9.6; crown.castShadow=true; g.add(crown);
    b6Cyl(g,timber,2.6,2.6,.35,10,0,6.4,0);
    b6Box(g,glow,.8,.8,.8,0,7.3,0);
    b6Box(g,timber,1.0,2.0,.16,0,1.0,1.45);
  } else {
    b6Box(g,stone,W+.5,.7,D+.5,0,.35,0);
    b6Box(g,wall,W,tall,D,0,.7+tall/2,0);
    [[-W/2,-D/2],[W/2,-D/2],[-W/2,D/2],[W/2,D/2]].forEach(function(c){ b6Box(g,timber,.34,tall,.34,c[0],.7+tall/2,c[1]); });
    b6Box(g,timber,W+.25,.3,D+.25,0,.7+tall,0);
    b6Roof(g,roof,W+.6,D,.85+tall,kind==='signature'&&settlementId==='frostmere'?2.6:2.0);
    b6Box(g,timber,1.15,2.3,.16,0,1.85,D/2+.06);
    b6Box(g,stone,1.7,.22,.8,0,.62,D/2+.45);
    b6Box(g,glow,.85,1.0,.12,-2.1,2.9,D/2+.05);
    b6Box(g,glow,.85,1.0,.12,2.1,2.9,D/2+.05);
    b6Box(g,b6Mat(accent,{rough:.85}),2.6,.85,.1,0,.7+tall-.55,D/2+.14); /* sign board */
    if(kind==='tavern'||kind==='home'||kind==='workshop'||(kind==='signature'&&settlementId==='embercrag')){
      b6Box(g,stone,.7,2.2,.7,2.3,.7+tall+1.5,-1.2);
      if(kind==='workshop'||settlementId==='embercrag') b6Box(g,b6Mat(0xff8a3c,{emissive:0xa83c00,ei:.8,rough:.5}),.5,.3,.5,2.3,.7+tall+2.65,-1.2);
    }
    if(kind==='tavern'){ b6Cyl(g,timber,.55,.6,1.1,9,-3.1,.55,D/2+.7); b6Cyl(g,timber,.55,.6,1.1,9,3.1,.55,D/2+.7); }
    if(kind==='kinari'){ var cry=new THREE.Mesh(new THREE.OctahedronGeometry(.55),b6Mat(accent,{rough:.25,emissive:accent,ei:.55,flat:true})); cry.scale.y=1.5; cry.position.set(0,.7+tall+2.5,0); g.add(cry); }
    if(kind==='med'){ b6Box(g,b6Mat(0xf2ead6,{rough:.7}),1.5,1.5,.12,0,.7+tall+1.15,D/2-.4); b6Box(g,b6Mat(0xb8432c,{rough:.7}),.42,1.15,.14,0,.7+tall+1.15,D/2-.32); b6Box(g,b6Mat(0xb8432c,{rough:.7}),1.15,.42,.14,0,.7+tall+1.15,D/2-.32); }
    if(kind==='guild'||kind==='townhall'){
      var disc=b6Cyl(g,b6Mat(0xd9a441,{rough:.35,metal:.6,emissive:0x7a5516,ei:.35}),.95,.95,.16,20,0,.7+tall+1.7,D/2-.5);
      disc.rotation.x=Math.PI/2;
      var star=new THREE.Mesh(new THREE.OctahedronGeometry(.62),b6Mat(0xf2c96b,{rough:.3,emissive:0xd9a441,ei:.6,flat:true}));
      star.scale.set(1,1.5,.3); star.position.set(0,.7+tall+1.7,D/2-.35); g.add(star);
    }
    if(kind==='signature'&&settlementId==='stormvale'){ var orb=new THREE.Mesh(new THREE.SphereGeometry(.7,12,10),b6Mat(0xf2d13c,{rough:.3,emissive:0xa8860e,ei:.8})); orb.position.set(0,.7+tall+2.7,0); g.add(orb); b6Cyl(g,timber,.12,.16,1.8,7,0,.7+tall+1.6,0); }
    if(kind==='signature'&&settlementId==='stonefall'){ b6Box(g,timber,1.3,1.3,1.3,-3.2,.65,D/2+.8); b6Box(g,stone,1.1,1.1,1.1,3.2,.55,D/2+.8); }
    if(kind==='signature'&&settlementId==='duskmire'){ [[-3.4,3.6],[3.4,3.6],[-3.4,-3.4],[3.4,-3.4]].forEach(function(c){ b6Cyl(g,timber,.16,.2,1.6,7,c[0],.4,c[1]); }); b6Box(g,timber,2.0,.5,4.4,4.6,.35,1.5,.4); }
    if(kind==='home'){ b6Box(g,b6Mat(0x3f7a44,{rough:.95}),3.4,.35,1.2,-2.6,.18,D/2+1.1); b6Box(g,b6Mat(0xe2547a,{rough:.7,emissive:0x7a1c3a,ei:.3}),3.2,.3,1.0,-2.6,.5,D/2+1.1); }
  }
  /* V3 dressing: every settlement building gets framed/shuttered
     windows, a porch with hanging lantern, region banners, eave
     trim and a Sculta props cluster — all merged by material, so
     the detail is nearly free in draw calls. Footprint, door
     position and label are unchanged. */
  (function archDress(){
    var accentM=b6Mat(accent,{rough:.92,map:ART.fabricTex});
    var creamM=b6Mat(0xf2ead6,{rough:.92,map:ART.fabricTex});
    var lanternM=b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9});
    if(kind==='watchtower'||(kind==='signature'&&(settlementId==='skyridge'||settlementId==='azure'||settlementId==='greenhollow'))){
      /* tower-like signatures: banner + lantern by the door + props */
      b6Box(g,accentM,.85,1.9,.08,1.55,3.4,2.62);
      b6Box(g,lanternM,.3,.42,.3,-1.35,2.6,2.75);
      archPropsAt(g,3.6,2.4,.5);
      return;
    }
    var tall2=(kind==='townhall'||kind==='guild')?5.2:4.1, W2=7.2, D2=6.0;
    /* window frames, shutters, sills (front pair + one each side) */
    [[-2.1,D2/2+.1,0],[2.1,D2/2+.1,0]].forEach(function(wp){
      b6Box(g,timber,1.05,1.25,.1,wp[0],2.9,wp[1]-.03);
      b6Box(g,accentM,.34,1.15,.07,wp[0]-.72,2.9,wp[1]+.02);
      b6Box(g,accentM,.34,1.15,.07,wp[0]+.72,2.9,wp[1]+.02);
      b6Box(g,timber,1.25,.13,.24,wp[0],2.24,wp[1]+.04);
      b6Box(g,timber,.08,1.05,.06,wp[0],2.9,wp[1]+.06);
    });
    [-1,1].forEach(function(sd){
      b6Box(g,timber,.1,1.15,1.0,sd*(W2/2+.03),2.9,.4);
      b6Box(g,glow,.12,.95,.8,sd*(W2/2+.06),2.9,.4);
      b6Box(g,timber,.24,.13,1.2,sd*(W2/2+.08),2.26,.4);
    });
    /* timber cross-braces + eave trim */
    [-2.9,2.9].forEach(function(bx){ var br=b6Box(g,timber,.18,2.6,.09,bx,2.4,D2/2+.05); br.rotation.z=bx<0?.5:-.5; });
    b6Box(g,timber,W2+.9,.2,.24,0,.85+tall2-.05,D2/2+.42);
    b6Box(g,timber,W2+.9,.2,.24,0,.85+tall2-.05,-D2/2-.42);
    /* dormer on the front roof slope */
    b6Box(g,wall,1.15,1.05,.9,0,.7+tall2+1.05,D2/2-.55);
    b6Box(g,glow,.7,.75,.1,0,.7+tall2+1.1,D2/2-.08);
    var droof=b6Box(g,roof,1.45,.13,1.25,0,.7+tall2+1.68,D2/2-.5); droof.rotation.x=.42;
    /* porch: posts, striped awning, hanging lantern, step lanterns */
    [-1.35,1.35].forEach(function(px){ b6Cyl(g,timber,.09,.11,2.9,7,px,1.45,D2/2+1.15); });
    for(var sl=0;sl<5;sl++){
      var slat=b6Box(g,sl%2?creamM:accentM,.62,.08,1.7,-1.24+sl*.62,3.15,D2/2+.62);
      slat.rotation.x=.38;
    }
    b6Cyl(g,timber,.035,.035,.55,5,1.05,2.85,D2/2+1.05);
    b6Box(g,lanternM,.3,.42,.3,1.05,2.42,D2/2+1.05);
    b6Box(g,lanternM,.26,.36,.26,-1.7,.85,D2/2+.75);
    /* region banners flanking the sign */
    [-2.55,2.55].forEach(function(bx){
      b6Box(g,accentM,.72,1.7,.07,bx,.7+tall2-1.35,D2/2+.12);
      b6Box(g,creamM,.72,.3,.08,bx,.7+tall2-2.05,D2/2+.12);
    });
    /* door arch + handle */
    b6Box(g,timber,1.5,.26,.2,0,3.12,D2/2+.1);
    var knob=new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),b6Mat(0xd9a441,{rough:.3,metal:.8}));
    knob.position.set(.38,1.85,D2/2+.18); g.add(knob);
    /* chimney for every roofed building that lacked one */
    if(!(kind==='tavern'||kind==='home'||kind==='workshop'||(kind==='signature'&&settlementId==='embercrag'))){
      b6Box(g,stone,.66,1.9,.66,-2.3,.7+tall2+1.35,-1.2);
      b6Box(g,timber,.84,.16,.84,-2.3,.7+tall2+2.36,-1.2);
    }
    /* Sculta props cluster beside the porch + a second by the wall */
    archPropsAt(g,4.35,2.5,-.4);
    if(kind==='tavern'||kind==='workshop'||kind==='kinari') archPropsAt(g,-4.5,1.6,2.4);
  })();
  var lb=labelSprite(label,'#ffe9a3',7.5); lb.position.y=(kind==='watchtower'?15.2:kind==='signature'?14.2:9.6); g.add(lb);
  archTag(g);
  return g;
}
function makeStall(kind,label,accent){
  var g=new THREE.Group(); var timber=b6Mat(0x6b4a2a,{rough:.9});
  b6Box(g,timber,3.6,1.05,1.7,0,.55,0);
  [[-1.65,-.75],[1.65,-.75],[-1.65,.75],[1.65,.75]].forEach(function(c){ b6Cyl(g,timber,.09,.11,2.7,7,c[0],1.35,c[1]); });
  var canopy=b6Box(g,b6Mat(accent,{rough:.92}),4.1,.12,2.4,0,2.85,0); canopy.rotation.x=.16;
  var goods={food:0xe2547a,gear:0x8a6a2a,crafting:0x8ad9c2,resource:0xb08d57}[kind]||0xd9a441;
  for(var i=0;i<4;i++){ var orb=new THREE.Mesh(new THREE.SphereGeometry(.3,9,8),b6Mat(goods,{rough:.55,emissive:goods,ei:.18})); orb.position.set(-1.25+i*.85,1.32,.25); g.add(orb); }
  /* V3 stall dressing: striped canopy slats, crates/jars/sacks of
     goods, hanging lantern, bunting, props cluster at the side */
  (function archStall(){
    var cream=b6Mat(0xf2ead6,{rough:.92,map:ART.fabricTex});
    for(var sl=0;sl<6;sl++){
      var slat=b6Box(g,sl%2?cream:b6Mat(accent,{rough:.92,map:ART.fabricTex}),.72,.07,2.55,-1.8+sl*.72,2.94,0);
      slat.rotation.x=.16;
    }
    b6Box(g,timber,3.9,.16,.14,0,2.62,.95);
    for(var bn=0;bn<5;bn++){
      var flag=b6Box(g,bn%2?cream:b6Mat(goods,{rough:.9}),.34,.42,.05,-1.45+bn*.72,2.32,.98);
      flag.rotation.z=(bn%2?.12:-.12);
    }
    [[-1.45,-.35],[1.45,-.35]].forEach(function(cp){ b6Box(g,b6Mat(0xa87f52,{rough:.9,map:ART.plankTex}),.72,.55,.72,cp[0],1.35,cp[1]); });
    [-.55,.55].forEach(function(jx){ b6Cyl(g,b6Mat(goods,{rough:.45,emissive:goods,ei:.12}),.2,.26,.55,9,jx,1.38,-.42); });
    var sack=new THREE.Mesh(new THREE.SphereGeometry(.34,10,8),b6Mat(0xb89f73,{rough:1,map:ART.fabricTex}));
    sack.scale.y=.82; sack.position.set(2.05,.28,.55); sack.castShadow=true; g.add(sack);
    b6Cyl(g,timber,.03,.03,.5,5,-1.65,2.35,.75);
    b6Box(g,b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9}),.26,.36,.26,-1.65,1.95,.75);
    archPropsAt(g,-2.75,.9,1.1);
  })();
  var lb=labelSprite(label,'#ffe9a3',6); lb.position.y=4.1; g.add(lb);
  archTag(g);
  return g;
}

/* ---------- V2.4.1 market stallholders (Phil 2026-12-12) ----------
   One keeper per market stall, behind the counter facing the
   square, whether or not the player interacts. Blender V4 NPC
   families (apron/innkeeper/gardener/explorer by stall kind)
   with seeded palette/hair/face variation per town+stall.
   Presence: all keepers 06:00-22:00; overnight only the food
   keeper stays, lantern-lit (the stall lantern already hangs
   there) - the rest go home. Shop access is unchanged. */
var STALL_KEEPER_LINES={
  food:'Fresh provisions, Explorer — berries, cordials and trail food. Have a look.',
  gear:'Gloves, boots and sturdy kit. Try the counter, everything is priced fair.',
  crafting:'Tools and making-supplies, gathered from all eight regions. Browse away.',
  resource:'Timber, stone and honest materials. Tell me what the road needs.'
};
function stallKeeperSeed(str){ var h=2166136261; for(var i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return (h>>>0)/4294967295; }
function makeStallKeeper(stall){
  var seed=stallKeeperSeed(stall.settlement+'-'+stall.kind);
  var skins=[0xf2c9a0,0xe0ac7e,0xc9976f,0xa06a42,0x7a4b2a,0x54331d];
  var hairs=[0x201612,0x4a2f1d,0x8a5a2b,0xc98a3d,0xb8b0a4,0x7a2e2e];
  var tunics=[0x2e6b4f,0x33565e,0x8a6a2a,0x7a2e2e,0x2e4a6b,0x6b4a8a,0x3a5a34,0x9a5a2e];
  var outfits={food:'innkeeper',gear:'apron',crafting:'apron',resource:'gardener'};
  var titles={food:'Food Stall Keeper',gear:'Gear Stall Keeper',crafting:'Crafting Stall Keeper',resource:'Resource Stall Keeper'};
  var name=titles[stall.kind]||'Stall Keeper';
  var pick=function(arr,off){ return arr[Math.floor(seed*997+off)%arr.length]; };
  var hx=stall.x-Math.sin(stall.ry)*1.18, hz=stall.z-Math.cos(stall.ry)*1.18;
  var m=humanoid(pick(skins,1),pick(tunics,7),pick(hairs,13),
    seed>.66?'long':(seed>.33?'knot':'short'),'standard','none',
    {name:name+' '+stall.settlement,role:'stallkeeper '+stall.kind,outfit:outfits[stall.kind]||'explorer'});
  m.position.set(hx,standY(hx,hz),hz); m.rotation.y=stall.ry;
  var lb=labelSprite(name,'#ffe9a3',5.5); lb.position.y=3.3; lb.visible=false; m.add(lb);
  scene.add(m); if(typeof enableShadows==='function') enableShadows(m);
  var col={x:hx,z:hz,r:.55,kind:'stallkeeper'}; colliders.push(col);
  var npc={mesh:m,name:name,role:'stallkeeper',region:stall.settlement==='crosshaven'?null:stall.settlement,
    x:hx,z:hz,stallholder:true,stall:stall,baseRy:stall.ry,phase:seed*11,label:lb,collider:col,away:false};
  stall.keeper=npc; npcs.push(npc);
  return npc;
}
window.__stallKeepers=function(){
  return npcs.filter(function(n){ return n.stallholder; }).map(function(n){
    return {name:n.name,kind:n.stall.kind,settlement:n.stall.settlement,
      x:Math.round(n.x),z:Math.round(n.z),away:!!n.away,visible:n.mesh.visible,
      blender:!!(n.mesh.userData.v4&&n.mesh.userData.v4.blender),
      family:n.mesh.userData.v4?n.mesh.userData.v4.family:null}; });
};
function settlementCentre(id){
  if(id==='crosshaven') return [0,0];
  var r=regionById(id), ts=r.subs[(typeof r.townSub==='number'?r.townSub:1)];
  return [r.x+ts[1],r.z+ts[2]];
}
function b6PlacementOk(x,z,settlementId){
  if(isWet(x,z,2.2)) return false;
  if(Math.hypot(x,z)>1000) return false;
  if(distToRoad(x,z)<8) return false;
  if(distToCanal(x,z)<6.5) return false;
  var hp=window.__housePts||[];
  for(var i=0;i<hp.length;i++) if(Math.hypot(x-hp[i][0],z-hp[i][1])<11.5) return false;
  for(var j=0;j<b6Buildings.length;j++) if(Math.hypot(x-b6Buildings[j].x,z-b6Buildings[j].z)<13.5) return false;
  for(var s=0;s<b6StallPts.length;s++) if(Math.hypot(x-b6StallPts[s].x,z-b6StallPts[s].z)<8) return false;
  var centre=settlementCentre(settlementId);
  if(Math.hypot(x-centre[0],z-centre[1])<15) return false;
  if(settlementId==='crosshaven'){
    if(Math.hypot(x,z)<20) return false;
    if(Math.hypot(x-27,z+27)<17) return false;
    if(Math.hypot(x,z+58)<11) return false;
    if(Math.hypot(x+24,z+20)<10) return false;
    if(Math.hypot(x-72,z-78)<11||Math.hypot(x+81,z+87)<11) return false;
  } else {
    var r=regionById(settlementId);
    if(Math.hypot(x-r.x,z-r.z)<18) return false;
  }
  var its=(window.__b4Interact||[]).concat(window.__b5Interact||[]);
  for(var k=0;k<its.length;k++) if(Math.hypot(x-its[k].x,z-its[k].z)<7.5) return false;
  for(var n=0;n<npcs.length;n++){ if(npcs[n].b6Inside) continue; if(Math.hypot(x-npcs[n].x,z-npcs[n].z)<6) return false; }
  return true;
}
function b6FindSpot(settlementId,slotIdx,radius){
  var centre=settlementCentre(settlementId);
  var base=slotIdx*2.399+(settlementId.length*.7);
  var radii=[radius,radius+9,radius-7,radius+18,radius+27,radius+38];
  for(var ri=0;ri<radii.length;ri++){
    for(var ai=0;ai<28;ai++){
      var a=base+ai*(Math.PI*2/28)+(ri*.13);
      var x=centre[0]+Math.cos(a)*radii[ri], z=centre[1]+Math.sin(a)*radii[ri];
      if(b6PlacementOk(x,z,settlementId)) return [x,z,a];
    }
  }
  var d=findDry(centre[0]+radius,centre[1],centre[0],centre[1]);
  return [d[0],d[1],0];
}

/* ---------- interiors: warm emissive rooms, companion follows ---------- */
var b6InteriorSeq=0;
function b6NPC(def,x,z,floorY){
  var m=humanoid(def.skin||0xc9976f,def.tunic||0x2e4a6b,def.hair||0x201612,def.hairStyle||'short','standard','none',{name:def.name||'',role:(def.role||def.b5kind||def.kind||'')+' '+(def.name||'')});
  m.position.set(x,floorY||0,z); m.rotation.y=def.ry!=null?def.ry:Math.PI;
  var lb=labelSprite(def.name,def.labelColor||'#ffe9a3',6); lb.position.y=2.7; m.add(lb);
  scene.add(m); if(typeof enableShadows==='function') enableShadows(m);
  var npc={mesh:m,name:def.name,role:'b6',region:def.region||null,x:x,z:z,b6:true,b6kind:def.b6kind,b6ref:def,b6Inside:def.interiorId||null};
  npcs.push(npc); colliders.push({x:x,z:z,r:.8});
  return npc;
}
function makeInterior(building){
  var idx=b6InteriorSeq++;
  var ox=2600+(idx%6)*90, oz=2600+Math.floor(idx/6)*90;
  var accent=B4_ACCENT[building.settlement]||0xd9a441;
  var g=new THREE.Group(); g.position.set(ox,0,oz);
  var floorM=b6Mat(0x9a7a52,{rough:.88,map:ART.plankTex}), wallM=b6Mat(0xe8dcc2,{rough:.95,map:ART.plasterTex,emissive:0x5c4a2a,ei:.28});
  var timber=b6Mat(0x6b4a2a,{rough:.9,map:ART.woodTex}), warm=b6Mat(0xffc98a,{rough:.5,emissive:0xa86f14,ei:.9});
  b6Box(g,floorM,B6_ROOM_W,.3,B6_ROOM_D,0,-.15,0);
  var rugMesh=b6Box(g,b6Mat(accent,{rough:.98,map:ART.fabricTex}),7.5,.06,5.2,0,.04,.6); /* rug */
  b6Box(g,wallM,B6_ROOM_W,4.4,.4,0,2.2,-B6_ROOM_D/2);
  b6Box(g,wallM,.4,4.4,B6_ROOM_D,-B6_ROOM_W/2,2.2,0);
  b6Box(g,wallM,.4,4.4,B6_ROOM_D,B6_ROOM_W/2,2.2,0);
  /* south wall is a low cutaway (dollhouse style) with a door gap,
     so the camera always sees the room; other walls full height */
  b6Box(g,wallM,(B6_ROOM_W-2.2)/2,1.25,.4,-(2.2+(B6_ROOM_W-2.2)/2)/2,.62,B6_ROOM_D/2);
  b6Box(g,wallM,(B6_ROOM_W-2.2)/2,1.25,.4,(2.2+(B6_ROOM_W-2.2)/2)/2,.62,B6_ROOM_D/2);
  b6Box(g,timber,.28,2.9,.34,-1.25,1.45,B6_ROOM_D/2);
  b6Box(g,timber,.28,2.9,.34,1.25,1.45,B6_ROOM_D/2);
  b6Box(g,timber,2.9,.3,.36,0,2.95,B6_ROOM_D/2);
  b6Box(g,timber,1.5,2.7,.14,-1.7,1.35,B6_ROOM_D/2-.3,.9); /* open door leaf */
  b6Box(g,timber,B6_ROOM_W,.32,.4,0,4.55,-B6_ROOM_D/2+.4); /* one beam, north edge only */
  /* glowing window panes on the north wall */
  [-5,0,5].forEach(function(wx){ b6Box(g,warm,1.5,1.7,.12,wx,2.7,-B6_ROOM_D/2+.25); b6Box(g,timber,1.7,.14,.16,wx,3.6,-B6_ROOM_D/2+.25); });
  /* hanging lanterns (emissive only — no new point lights) */
  [-4.5,4.5].forEach(function(lx){ b6Cyl(g,timber,.05,.05,1.0,6,lx,4.0,0); var lamp=new THREE.Mesh(new THREE.OctahedronGeometry(.34),warm); lamp.position.set(lx,3.35,0); g.add(lamp); });
  function table(x,z,w){ var pg=new THREE.Group(); pg.userData.woType='interior-table'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,timber,w||2.2,.16,1.3,x,.95,z); b6Box(pg,b6Mat(0x8a6a3d,{rough:.8}),(w||2.2)+.18,.07,1.44,x,1.06,z); [[-1,-.5],[1,-.5],[-1,.5],[1,.5]].forEach(function(c){ b6Box(pg,timber,.14,.95,.14,x+c[0]*((w||2.2)/2-.15),.48,z+c[1]); }); colliders.push({x:ox+x,z:oz+z,r:1.25}); }
  function stool(x,z){ var pg=new THREE.Group(); pg.userData.woType='interior-stool'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Cyl(pg,timber,.42,.48,.55,9,x,.28,z); b6Cyl(pg,b6Mat(accent,{rough:.95}),.4,.4,.09,9,x,.6,z); }
  function bed(x,z,blanket){ var pg=new THREE.Group(); pg.userData.woType='interior-bed'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,timber,2.0,.5,3.4,x,.35,z); b6Box(pg,timber,2.15,1.5,.16,x,1.0,z-1.72); b6Box(pg,timber,2.15,.8,.14,x,.62,z+1.72);
    [[-1,-1],[1,-1]].forEach(function(c){ var s=new THREE.Mesh(new THREE.SphereGeometry(.13,7,5),b6Mat(0xd9a441,{rough:.4,metal:.5})); s.position.set(x+c[0]*1.02,1.82,z-1.72); pg.add(s); });
    b6Box(pg,b6Mat(0xf2ead6,{rough:.95}),1.85,.32,3.25,x,.72,z); b6Box(pg,b6Mat(blanket||accent,{rough:.95}),1.9,.2,2.1,x,.82,z+.5); b6Box(pg,b6Mat(blanket||accent,{rough:.95}),1.94,.14,.5,x,.86,z+1.32); b6Box(pg,b6Mat(0xffffff,{rough:.95}),1.2,.22,.8,x,.9,z-1.25); colliders.push({x:ox+x,z:oz+z,r:1.6}); }
  function counter(x,z,w){ var pg=new THREE.Group(); pg.userData.woType='interior-counter'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,timber,w,1.15,1.1,x,.58,z); b6Box(pg,b6Mat(0x8a6a3d,{rough:.8}),w+.3,.14,1.35,x,1.22,z);
    var np=Math.max(2,Math.round(w/2.2)); for(var pi=0;pi<np;pi++){ var px=x-w/2+(pi+.5)*(w/np); b6Box(pg,b6Mat(0x7a5a33,{rough:.85}),w/np-.5,.78,.06,px,.58,z+.57); b6Box(pg,b6Mat(0x5c4023,{rough:.85}),w/np-.7,.6,.03,px,.58,z+.6); }
    colliders.push({x:ox+x,z:oz+z,r:1.5}); }
  function shelf(x,z,ry){ var sg=new THREE.Group(); sg.userData.woType='interior-shelf'; sg.userData.noMergeGroup=true; (window.__woInterior=window.__woInterior||[]).push(sg); sg.position.set(x,0,z); sg.rotation.y=ry||0; for(var s2=0;s2<3;s2++){ b6Box(sg,timber,3.2,.12,.6,0,.7+s2*.85,0); for(var j2=0;j2<4;j2++) b6Box(sg,b6Mat([0xb8432c,0x2e6b4f,0x2e5f8a,0xd9a441][(s2+j2)%4],{rough:.8}),.42,.62,.42,-1.2+j2*.8,1.05+s2*.85,0); } b6Box(sg,timber,.14,2.6,.55,-1.62,1.3,0); b6Box(sg,timber,.14,2.6,.55,1.62,1.3,0); g.add(sg); colliders.push({x:ox+x,z:oz+z,r:1.2}); }
  function fireplace(x,z){ var pg=new THREE.Group(); pg.userData.woType='interior-fireplace'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,b6Mat(0x7a6a5c,{rough:.95,map:ART.stoneTex}),2.6,3.0,1.0,x,1.5,z); b6Box(pg,b6Mat(0x2a1c12,{rough:1}),1.5,1.3,.3,x,.85,z+.45); b6Box(pg,b6Mat(0x8a7a68,{rough:.95,map:ART.stoneTex}),2.9,.22,1.2,x,3.05,z); b6Box(pg,timber,2.2,.14,.3,x,2.15,z+.5); var fire=new THREE.Mesh(new THREE.ConeGeometry(.55,1.15,8),b6Mat(0xff8a3c,{rough:.4,emissive:0xd9541e,ei:1.1,flat:true})); fire.position.set(x,.75,z+.55); fire.userData.woKeep=true; pg.add(fire); /* V2.6.3 Batch E: effects.js hides this cone and runs sprite flames here (cone stays as the Effects=Off / load-failure fallback). */ (window.__fxFlames=window.__fxFlames||[]).push({mesh:fire,x:ox+x,y:.5,z:oz+z+.55,scale:1.1,done:false}); b6Cyl(pg,b6Mat(0x4a3220,{rough:1}),.14,.14,1.3,6,x-.3,.18,z+.55).rotation.z=Math.PI/2; colliders.push({x:ox+x,z:oz+z,r:1.5}); }
  function barrel(x,z){ b6Cyl(g,timber,.55,.62,1.15,10,x,.58,z); [.25,.9].forEach(function(by){ var t=new THREE.Mesh(new THREE.TorusGeometry(.6,.045,6,14),b6Mat(0x4a3a28,{rough:.6,metal:.4})); t.rotation.x=Math.PI/2; t.position.set(x,by,z); g.add(t); }); colliders.push({x:ox+x,z:oz+z,r:.75}); }
  /* ---- Batch F production kit pieces (shared per type) ---- */
  var brass=b6Mat(0xd9a441,{rough:.35,metal:.6});
  function chair(x,z,ry){ var cg=new THREE.Group(); cg.userData.woType='interior-chair'; cg.userData.noMergeGroup=true; (window.__woInterior=window.__woInterior||[]).push(cg); cg.position.set(x,0,z); cg.rotation.y=ry||0;
    b6Box(cg,timber,.95,.13,.9,0,.62,0); b6Box(cg,b6Mat(accent,{rough:.95}),.85,.12,.8,0,.72,0);
    [[-.4],[ .4]].forEach(function(px){ b6Box(cg,timber,.11,1.5,.11,px[0],1.05,-.4); });
    b6Box(cg,timber,.9,.16,.1,0,1.72,-.4); b6Box(cg,timber,.9,.12,.08,0,1.3,-.4);
    [[-.4,-.35],[.4,-.35],[-.4,.35],[.4,.35]].forEach(function(c){ b6Box(cg,timber,.11,.62,.11,c[0],.31,c[1]); });
    g.add(cg); }
  function dressTable(x,z,seed){ b6Cyl(g,b6Mat(0xf2ead6,{rough:.7}),.27,.27,.05,10,x+.45,1.16,z-.2); b6Cyl(g,b6Mat(0xe8dcc2,{rough:.7}),.2,.2,.05,10,x-.5,1.16,z+.28);
    b6Cyl(g,b6Mat(0xf6e8c8,{rough:.6}),.07,.09,.22,7,x-((seed||0)%3)*.3,1.24,z-.35); var fl=new THREE.Mesh(new THREE.OctahedronGeometry(.07),warm); fl.scale.y=1.6; fl.position.set(x-((seed||0)%3)*.3,1.42,z-.35); g.add(fl); }
  function barTaps(z){ [-1.8,0,1.8].forEach(function(mx){ b6Cyl(g,brass,.06,.08,.5,8,mx,1.55,z); b6Box(g,brass,.09,.09,.42,mx,1.78,z+.14); b6Box(g,b6Mat(0x7a3b2e,{rough:.6}),.12,.2,.12,mx,1.92,z); }); }
  function bottleShelf(x,z,w){ b6Box(g,timber,w,.1,.42,x,2.0,z); b6Box(g,timber,w,.1,.42,x,2.62,z);
    for(var bi=0;bi<Math.floor(w/.55);bi++){ var bx=x-w/2+.35+bi*.55, bh=.5+((bi*37)%3)*.14;
      b6Cyl(g,b6Mat([0x2e6b4f,0x7a3b2e,0x2e5f8a,0x8a6a1e][bi%4],{rough:.3}),.11,.13,bh,7,bx,2.05+bh/2,z); b6Cyl(g,b6Mat(0xe8dcc2,{rough:.5}),.05,.05,.14,6,bx,2.1+bh,z); }
    for(var bj=0;bj<Math.floor(w/.7);bj++){ b6Cyl(g,b6Mat([0x2e5f8a,0xb8432c,0x2e6b4f][bj%3],{rough:.3}),.12,.14,.44,7,x-w/2+.45+bj*.7,2.9,z); } }
  function footRail(x,z,w){ var r=b6Cyl(g,brass,.05,.05,w,8,x,.32,z+.78); r.rotation.z=Math.PI/2; }
  function nest(x,z){ var pg=new THREE.Group(); pg.userData.woType='kinari-nest'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Cyl(pg,b6Mat(0x9a7a4a,{rough:.95,map:ART.fabricTex}),1.15,1.3,.45,12,x,.23,z);
    var rim=new THREE.Mesh(new THREE.TorusGeometry(1.12,.09,6,16),b6Mat(0x7a5c33,{rough:.9})); rim.rotation.x=Math.PI/2; rim.position.set(x,.46,z); pg.add(rim);
    b6Cyl(pg,b6Mat(accent,{rough:.98}),.95,.95,.16,12,x,.48,z);
    [[-.3,-.15],[.28,.18]].forEach(function(e){ var egg=new THREE.Mesh(new THREE.SphereGeometry(.17,7,5),b6Mat(0xf2ead6,{rough:.6})); egg.scale.y=1.25; egg.position.set(x+e[0],.6,z+e[1]); pg.add(egg); }); }
  function perch(x,z){ var pg=new THREE.Group(); pg.userData.woType='kinari-perch'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Cyl(pg,timber,.07,.09,1.7,7,x,.85,z); b6Cyl(pg,timber,.05,.05,1.15,7,x,1.72,z).rotation.z=Math.PI/2; b6Cyl(pg,timber,.3,.36,.12,8,x,.06,z); }
  function hayBale(x,z,ry){ var pg=new THREE.Group(); pg.userData.woType='hay-bale'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); var hb=b6Box(pg,b6Mat(0xd9b95c,{rough:.98,map:ART.fabricTex}),1.15,.55,.7,x,.28,z,ry||0); b6Box(pg,b6Mat(0x8a6a3d,{rough:.9}),.08,.57,.72,x-.3,.28,z,ry||0); b6Box(pg,b6Mat(0x8a6a3d,{rough:.9}),.08,.57,.72,x+.3,.28,z,ry||0); return hb; }
  function herbRack(x,z,w){ var pg=new THREE.Group(); pg.userData.woType='herb-rack'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,timber,w,.09,.09,x,2.72,z);
    for(var hi=0;hi<Math.floor(w/.6);hi++){ var hx=x-w/2+.35+hi*.6; b6Cyl(pg,timber,.02,.02,.3,5,hx,2.55,z);
      var bun=new THREE.Mesh(new THREE.ConeGeometry(.16,.5,7),b6Mat(hi%2?0x5c8a3c:0x7fae56,{rough:.95})); bun.rotation.x=Math.PI; bun.position.set(hx,2.15,z); pg.add(bun); } }
  function screen(x,z,ry){ var sg2=new THREE.Group(); sg2.userData.woType='med-screen'; sg2.userData.noMergeGroup=true; (window.__woInterior=window.__woInterior||[]).push(sg2); sg2.position.set(x,0,z); sg2.rotation.y=ry||0;
    [-1.05,0,1.05].forEach(function(px,pi){ b6Box(sg2,b6Mat(0xf2ead6,{rough:.92,map:ART.fabricTex}),1.0,2.1,.07,px,1.15,pi===1?0:.12); b6Box(sg2,timber,1.06,.12,.1,px,2.24,pi===1?0:.12); b6Box(sg2,timber,1.06,.12,.1,px,.08,pi===1?0:.12); });
    g.add(sg2); colliders.push({x:ox+x,z:oz+z,r:1.1}); }
  function desk(x,z,w){ var pg=new THREE.Group(); pg.userData.woType='interior-desk'; pg.userData.noMergeGroup=true; g.add(pg); (window.__woInterior=window.__woInterior||[]).push(pg); b6Box(pg,timber,w,1.05,.95,x,.53,z); b6Box(pg,b6Mat(0x8a6a3d,{rough:.8}),w+.24,.12,1.1,x,1.12,z);
    b6Box(pg,b6Mat(0xf6efdc,{rough:.9}),.85,.03,.6,x-.5,1.2,z,0.12); b6Box(pg,b6Mat(0xf6efdc,{rough:.9}),.7,.03,.5,x+.55,1.2,z+0.05,-0.08);
    var sc=b6Cyl(pg,b6Mat(0xe8dcc2,{rough:.8}),.09,.09,.8,7,x+1.1,1.22,z); sc.rotation.z=Math.PI/2;
    b6Cyl(pg,b6Mat(0x2a2a3a,{rough:.5}),.11,.13,.16,7,x+.1,1.26,z-.25);
    b6Box(pg,b6Mat(0x7a3b2e,{rough:.85}),.34,.4,.12,x-.1,1.38,z+.28); colliders.push({x:ox+x,z:oz+z,r:1.3}); }
  function noticeBoard(x,z,ry){ var ng=new THREE.Group(); ng.position.set(x,0,z); ng.rotation.y=ry||0;
    b6Box(ng,timber,2.5,1.7,.1,0,1.8,0);
    [[-.6,.25],[.15,-.2],[.65,.3],[-.2,.45]].forEach(function(p,pi){ b6Box(ng,b6Mat(pi%2?0xf6efdc:0xe8d8ae,{rough:.9}),.5,.62,.03,p[0],1.75+p[1]*.6,.07); });
    g.add(ng); }
  function rugMotif(kind){ var cv=document.createElement('canvas'); cv.width=cv.height=128; var c=cv.getContext('2d');
    c.fillStyle='#7a6248'; c.fillRect(0,0,128,128); c.strokeStyle='#e8dcc2'; c.lineWidth=5; c.strokeRect(8,8,112,112);
    c.strokeStyle='rgba(232,220,194,.55)'; c.lineWidth=2; c.strokeRect(18,18,92,92);
    var ac='#'+new THREE.Color(accent).getHexString(); c.fillStyle=ac; c.strokeStyle=ac;
    if(kind==='med'){ c.fillRect(56,34,16,60); c.fillRect(34,56,60,16); }
    else if(kind==='kinari'){ c.beginPath(); c.arc(64,74,15,0,7); c.fill(); [[38,44],[56,34],[76,36],[92,48]].forEach(function(t){ c.beginPath(); c.arc(t[0],t[1],8,0,7); c.fill(); }); }
    else if(kind==='home'||kind==='guild'){ c.beginPath(); for(var sp=0;sp<8;sp++){ var a=sp*Math.PI/4, r1=sp%2?10:26; c.lineTo(64+Math.cos(a)*r1,64+Math.sin(a)*r1); } c.closePath(); c.fill(); }
    else { c.beginPath(); c.moveTo(64,30); c.lineTo(98,64); c.lineTo(64,98); c.lineTo(30,64); c.closePath(); c.lineWidth=6; c.stroke(); c.beginPath(); c.arc(64,64,9,0,7); c.fill(); }
    var tx=new THREE.CanvasTexture(cv); tx.colorSpace=THREE.SRGBColorSpace; return tx; }
  var type=building.kind;
  if(type==='tavern'){
    counter(0,-4.6,7); footRail(0,-4.6,6.4); barTaps(-4.85); bottleShelf(0,-5.92,6.6);
    shelf(-6.2,-5.6,0); barrel(5.8,-5.2); barrel(6.9,-4.2); barrel(5.2,-4.0);
    stool(-2.4,-3.55); stool(-.8,-3.55); stool(.8,-3.55); stool(2.4,-3.55);
    table(-4.4,-.6); chair(-5.7,-.6,Math.PI/2); chair(-3.1,-.6,-Math.PI/2); table(4.4,-.6); chair(3.1,-.6,Math.PI/2); chair(5.7,-.6,-Math.PI/2);
    table(-4.6,3.4); chair(-5.8,3.4,Math.PI/2); table(4.6,3.4); chair(5.8,3.4,-Math.PI/2);
    dressTable(-4.4,-.6,0); dressTable(4.4,-.6,1); dressTable(-4.6,3.4,2); dressTable(4.6,3.4,3);
    fireplace(-7.2,1.6);
    [-1.8,0,1.8].forEach(function(mx){ b6Cyl(g,b6Mat(0xd9a441,{rough:.4,metal:.5}),.16,.13,.3,8,mx,1.45,-4.6); });
  } else if(type==='guild'||type==='townhall'){
    table(0,-1.6,6.5); chair(-2.4,-.2,0); chair(0,-.2,0); chair(2.4,-.2,0); chair(-1.2,-3.1,Math.PI); chair(1.2,-3.1,Math.PI);
    desk(4.6,-4.9,3.2);
    shelf(-6.4,-5.4,0); shelf(6.4,-5.4,0);
    noticeBoard(-8.18,1.2,Math.PI/2);
    var disc=b6Cyl(g,b6Mat(0xd9a441,{rough:.35,metal:.6,emissive:0x7a5516,ei:.4}),1.25,1.25,.16,24,0,3.1,-B6_ROOM_D/2+.45); disc.rotation.x=Math.PI/2;
    var star=new THREE.Mesh(new THREE.OctahedronGeometry(.8),b6Mat(0xf2c96b,{rough:.3,emissive:0xd9a441,ei:.65,flat:true})); star.scale.set(1,1.5,.3); star.position.set(0,3.1,-B6_ROOM_D/2+.62); g.add(star);
    b6Box(g,b6Mat(accent,{rough:.92}),1.6,3.0,.1,-6.8,2.2,-2); b6Box(g,b6Mat(accent,{rough:.92}),1.6,3.0,.1,6.8,2.2,-2);
    fireplace(7.2,2.6);
  } else if(type==='kinari'){
    counter(0,-4.6,6); herbRack(0,-5.95,5.2);
    var cry=new THREE.Mesh(new THREE.OctahedronGeometry(.7),b6Mat(accent,{rough:.25,emissive:accent,ei:.7,flat:true})); cry.scale.y=1.5; cry.position.set(0,2.6,-5.4); g.add(cry);
    [[-4.6,-.8],[4.6,-.8],[-4.6,2.8],[4.6,2.8]].forEach(function(c){ nest(c[0],c[1]); });
    perch(-6.6,.6); perch(6.6,.6);
    hayBale(-6.3,4.6,.3); hayBale(6.3,4.6,-.2); hayBale(6.3,3.85,-.2);
    shelf(-6.4,-5.4,0); shelf(6.4,-5.4,0); table(0,1.2,3.2); dressTable(0,1.2,1);
  } else if(type==='med'){
    bed(-5.4,-3.4,0x7fc9c9); bed(-5.4,1.6,0x7fc9c9); bed(5.4,-3.4,0x7fc9c9);
    screen(-2.6,-.9,0.5); screen(2.6,-3.4,-0.4);
    counter(3.8,3.8,4.2); shelf(6.4,-5.4,0); shelf(-6.4,-5.4,0);
    b6Box(g,b6Mat(0xf2ead6,{rough:.8}),2.2,2.4,.12,0,1.5,-1.8);
    b6Box(g,b6Mat(0xb8432c,{rough:.7}),.5,1.4,.14,0,1.9,-1.7); b6Box(g,b6Mat(0xb8432c,{rough:.7}),1.4,.5,.14,0,1.9,-1.7);
    table(-1.8,3.6,2.6); stool(-3.1,3.6); stool(-.5,3.6);
    herbRack(-3.4,-5.95,3.6);
  } else if(type==='home'){
    bed(-5.6,-3.6,accent); fireplace(7.2,-1.4); table(1.8,1.4,3.0); chair(.2,1.4,Math.PI/2); chair(3.4,1.4,-Math.PI/2); dressTable(1.8,1.4,2);
    shelf(-6.4,2.6,Math.PI/2);
    var chestG=new THREE.Group(); chestG.position.set(5.6,0,-5.2); chestG.userData.woType='interior-chest'; chestG.userData.noMergeGroup=true; (window.__woInterior=window.__woInterior||[]).push(chestG); g.add(chestG); var chest=b6Box(chestG,timber,2.2,1.05,1.2,0,.55,0);
    var lid=new THREE.Mesh(new THREE.CylinderGeometry(.62,.62,2.2,10,1,false,0,Math.PI),timber); lid.rotation.z=Math.PI/2; lid.rotation.y=Math.PI/2; lid.position.set(5.6,1.07,-5.2); g.add(lid);
    [-0.6,0.6].forEach(function(off){ b6Box(g,b6Mat(0x4a3a28,{rough:.6,metal:.4}),.14,1.1,1.26,5.6+off,.6,-5.2); });
    b6Box(g,b6Mat(0xd9a441,{rough:.4,metal:.6}),.4,.4,.16,5.6,.75,-4.55);
    colliders.push({x:ox+5.6,z:oz-5.2,r:1.2});
    b6Cyl(g,b6Mat(accent,{rough:.95}),1.2,1.35,.45,12,-2.2,.23,3.6); /* companion cushion */
    /* sigil display: eight discs, lit per sigil held (synced on entry) */
    building.sigilDiscs=[];
    REGIONS.forEach(function(r,i){
      var d=b6Cyl(g,b6Mat(0x8a8578,{rough:.5}),.42,.42,.12,16,-5.6+i*1.6,3.35,-B6_ROOM_D/2+.35);
      d.rotation.x=Math.PI/2; d.userData.noMerge=true; /* material swaps when a sigil is won */
      building.sigilDiscs.push({mesh:d,region:r.id});
    });
  } else {
    counter(0,-4.6,6); table(-4.4,0); table(4.4,0); chair(-5.7,0,Math.PI/2); chair(5.7,0,-Math.PI/2); shelf(6.4,-5.4,0); fireplace(-7.2,1.6); barrel(6.6,-4.4);
  }
  /* Batch F motif rug (painted canvas, per type) */
  g.traverse(function(m){});
  if(typeof rugMesh!=='undefined'&&rugMesh){ rugMesh.material=b6Mat(0xffffff,{rough:.98,map:rugMotif(type)}); }
  /* V3 interior dressing: ceiling beams, skirting, accent wall
     banners, rug border, counter jars/books, table mugs — merged
     with the room, colliders and layout unchanged */
  (function archInterior(){
    [-5.9,5.9].forEach(function(bz){ b6Box(g,timber,B6_ROOM_W-.4,.26,.3,0,4.5,bz); }); /* edge beams only — a centre beam bands across the dollhouse camera */
    b6Box(g,timber,B6_ROOM_W,.34,.14,0,.17,-B6_ROOM_D/2+.27);
    b6Box(g,timber,.14,.34,B6_ROOM_D,-B6_ROOM_W/2+.27,.17,0);
    b6Box(g,timber,.14,.34,B6_ROOM_D,B6_ROOM_W/2-.27,.17,0);
    [-6.9,6.9].forEach(function(bx){
      b6Box(g,b6Mat(accent,{rough:.92,map:ART.fabricTex}),1.25,2.5,.08,bx,2.45,-B6_ROOM_D/2+.3);
      b6Box(g,b6Mat(0xf2ead6,{rough:.92,map:ART.fabricTex}),1.25,.42,.09,bx,1.42,-B6_ROOM_D/2+.3);
    });
    b6Box(g,b6Mat(0xf2ead6,{rough:.98,map:ART.fabricTex}),7.9,.045,.35,0,.03,.6-2.75);
    b6Box(g,b6Mat(0xf2ead6,{rough:.98,map:ART.fabricTex}),7.9,.045,.35,0,.03,.6+2.75);
    /* jars + books along the back counter line */
    (type==='med'||type==='home'?[]:[-2.6,-1.9,2.0,2.7]).forEach(function(jx,ji){
      b6Cyl(g,b6Mat([0xb8432c,0x2e6b4f,0xd9a441,0x2e5f8a][ji%4],{rough:.5}),.17,.22,.48,8,jx,1.53,-4.85);
    });
    (type==='med'||type==='home'?[]:[-.7,-.35,0]).forEach(function(bkx,bi){
      b6Box(g,b6Mat([0x7a3b2e,0x2e4a6b,0x3f6b3a][bi%3],{rough:.85}),.3,.44,.36,bkx,1.51,-4.85);
    });
    /* mugs on the main tables */
    (type==='tavern'?[[-4.4,-.6],[4.4,-.6],[-4.6,3.4],[4.6,3.4]]:type==='kinari'?[[0,1.2]]:[]).forEach(function(tp){
      b6Cyl(g,b6Mat(0xd9a441,{rough:.4,metal:.4}),.13,.11,.24,8,tp[0]+.5,1.16,tp[1]+.25);
      b6Cyl(g,b6Mat(0xf2ead6,{rough:.7}),.24,.24,.05,10,tp[0]-.45,1.06,tp[1]-.2);
    });
    /* wall lanterns flanking the door (emissive only) */
    [-2.1,2.1].forEach(function(lx){
      b6Box(g,warm,.28,.4,.28,lx,2.5,B6_ROOM_D/2-.45);
      b6Box(g,timber,.4,.1,.4,lx,2.76,B6_ROOM_D/2-.45);
    });
  })();
  var lb=labelSprite(building.label,'#ffe9a3',7); lb.position.y=5.4; g.add(lb);
  archTag(g); scene.add(g);
  var interior={id:building.settlement+'-'+building.kind,building:building,ox:ox,oz:oz,
    label:building.label,type:type,settlement:building.settlement,
    spawnX:ox,spawnZ:oz+B6_ROOM_D/2-2.0,exitX:ox,exitZ:oz+B6_ROOM_D/2-1.1};
  b6Interiors[interior.id]=interior;
  building.interior=interior;
  window.__b6Interact.push({x:interior.exitX,z:interior.exitZ,kind:'exit',ref:interior,icon:'🚪',
    label:function(){ return 'Leave '+interior.label; },
    sub:function(){ return 'Back outside to '+(interior.settlement==='crosshaven'?'Crosshaven':regionById(interior.settlement).name); }});
  /* home furniture interactables */
  if(type==='home'){
    window.__b6Interact.push({x:ox-5.6,z:oz-2.2,kind:'homebed',ref:interior,icon:'🛏',
      label:function(){ return 'Rest in your bed'; },sub:function(){ return 'Heal fully · wake at 07:00'; }});
    window.__b6Interact.push({x:ox+5.6,z:oz-4.0,kind:'homechest',ref:interior,icon:'🧰',
      label:function(){ return 'Storage chest'; },sub:function(){ return 'Stash or take items'; }});
    window.__b6Interact.push({x:ox+1.8,z:oz+1.4,kind:'homedisplay',ref:interior,icon:'✦',
      label:function(){ return 'Sigils & achievements'; },sub:function(){ return 'Your journey so far'; }});
  }
  return interior;
}
function syncHomeSigils(){
  var home=b6Interiors['crosshaven-home']; if(!home||!home.building.sigilDiscs) return;
  home.building.sigilDiscs.forEach(function(d){
    var lit=player&&player.batch5&&player.batch5.sigils&&player.batch5.sigils[d.region];
    d.mesh.material=b6Mat(lit?B4_ACCENT[d.region]:0x8a8578,{rough:.4,emissive:lit?B4_ACCENT[d.region]:0x000000,ei:lit?.75:0});
  });
}
function enterInterior(interior){
  if(!interior||!playerMesh) return false;
  if(typeof mountState!=='undefined'&&mountState.mounted&&typeof dismount==='function') dismount('You slip down at the door.');
  b6Return={x:playerMesh.position.x,z:playerMesh.position.z,yaw:playerMesh.rotation.y};
  b6CamSave={dist:camDist,pitch:camPitch,yaw:camYaw};
  b6Inside=interior;
  moveTarget=null;
  playerMesh.position.set(interior.spawnX,0,interior.spawnZ);
  playerMesh.rotation.y=Math.PI;
  if(kinariMesh) kinariMesh.position.set(interior.spawnX-1.6,.02,interior.spawnZ+.6);
  camDist=10.5; camPitch=.58; camYaw=0; /* indoor camera over the low cutaway south wall */
  b6().visitedInteriors[interior.id]=true;
  if(interior.type==='home') syncHomeSigils();
  tone(520,.18);
  toast('🚪 '+interior.label+' — your companion comes in with you. Interact at the door to leave.',3800);
  saveGame(false); updateHUD();
  return true;
}
function exitInterior(){
  if(!b6Inside||!playerMesh) return false;
  var ret=b6Return||{x:0,z:30,yaw:0};
  b6Inside=null; b6Return=null;
  moveTarget=null;
  var cs2=clearSpot(ret.x,ret.z,0.4); ret={x:cs2[0],z:cs2[1],yaw:ret.yaw};
  playerMesh.position.set(ret.x,standY(ret.x,ret.z),ret.z);
  playerMesh.rotation.y=ret.yaw||0;
  if(kinariMesh) kinariMesh.position.set(ret.x-1.4,standY(ret.x-1.4,ret.z+1)+.02,ret.z+1);
  if(b6CamSave){ camDist=b6CamSave.dist; camPitch=b6CamSave.pitch; camYaw=b6CamSave.yaw; b6CamSave=null; }
  tone(460,.15); saveGame(false); updateHUD();
  return true;
}
function b6ClampInside(){
  if(!b6Inside||!playerMesh) return;
  var p=playerMesh.position;
  p.x=Math.max(b6Inside.ox-B6_ROOM_W/2+.8,Math.min(b6Inside.ox+B6_ROOM_W/2-.8,p.x));
  p.z=Math.max(b6Inside.oz-B6_ROOM_D/2+.8,Math.min(b6Inside.oz+B6_ROOM_D/2-.55,p.z));
}


/* ---------- V2.4.0 town flooring, fountain, signposts, paths ---------- */
function paveRect(g,plan,u1,v1,u2,v2,color,yOff){
  var nu=Math.max(1,Math.round(Math.abs(u2-u1)/4)), nv=Math.max(1,Math.round(Math.abs(v2-v1)/4));
  var verts=[],uvs=[],idx=[];
  for(var i=0;i<=nu;i++)for(var j=0;j<=nv;j++){
    var u=u1+(u2-u1)*i/nu, v=v1+(v2-v1)*j/nv, wp=townPoint(plan,u,v);
    verts.push(wp[0],groundY(wp[0],wp[1])+(yOff||0.07),wp[1]);
    uvs.push(u/4,v/4);
  }
  for(var a=0;a<nu;a++)for(var b=0;b<nv;b++){
    var q=a*(nv+1)+b; idx.push(q,q+nv+1,q+1,q+1,q+nv+1,q+nv+2);
  }
  var geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  var pm=window.EoUTerrain?EoUTerrain.material('pavement',color,
      4/EoUTerrain.config.scale.pavement,4/EoUTerrain.config.scale.pavement,{boost:[1.24,1.21,1.16]})
    :b6Mat(color,{rough:.96,map:ART.stoneTex});
  var m=new THREE.Mesh(geo,pm);
  m.receiveShadow=true; m.name='ground'; g.add(m); return m;
}
function pavePath(g,pts,width,color){
  // ground-following ribbon; wet stretches are skipped, never paved over water
  var verts=[],uvs=[],idx=[],vi=0,dist=0,prev=null;
  function addPt(x,z,dx,dz){
    var dl=Math.hypot(dx,dz)||1, nx=-dz/dl*width/2, nz=dx/dl*width/2;
    verts.push(x+nx,groundY(x+nx,z+nz)+0.06,z+nz,x-nx,groundY(x-nx,z-nz)+0.06,z-nz);
    uvs.push(dist/4,0,dist/4,1); vi++;
  }
  for(var i=0;i<pts.length-1;i++){
    var a=pts[i],b=pts[i+1],seg=Math.hypot(b[0]-a[0],b[1]-a[1]);
    var steps=Math.max(1,Math.round(seg/4));
    for(var st=(i===0?0:1);st<=steps;st++){
      var f=st/steps,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;
      var wet=isWet(x,z,0);
      if(prev&&!wet&&!prev.wet){
        var q=(vi-1)*2; idx.push(q,q+1,q+2,q+1,q+3,q+2);
      }
      addPt(x,z,b[0]-a[0],b[1]-a[1]);
      dist+=seg/steps; prev={wet:wet};
    }
  }
  if(!idx.length) return null;
  var geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  var pm=window.EoUTerrain?EoUTerrain.material('path',color,
      4/EoUTerrain.config.scale.path,width/EoUTerrain.config.scale.path,
      {featherV:true,boost:[1.34,1.3,1.22]})
    :b6Mat(color,{rough:.96,map:ART.stoneTex});
  var m=new THREE.Mesh(geo,pm);
  m.receiveShadow=true; m.name='ground'; g.add(m); return m;
}
function pathWetFrac(a,b){
  var n=Math.max(2,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/5)),wet=0;
  for(var i=0;i<=n;i++){ var f=i/n; if(isWet(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,0)) wet++; }
  return wet/(n+1);
}
function buildTownFlooring(sid,plan,townName,accent){
  var g=new THREE.Group(); scene.add(g);
  // market square: border, warm paving, accent medallion
  paveRect(g,plan,-13.9,-13.9,13.9,13.9,0x8a7a5f,0.05);
  paveRect(g,plan,-13,-13,13,13,0xcdbb96,0.075);
  var med=new THREE.Mesh(new THREE.CircleGeometry(5.4,28),b6Mat(accent,{rough:.9,map:ART.stoneTex}));
  med.rotation.x=-Math.PI/2; med.position.set(plan.cx,groundY(plan.cx,plan.cz)+0.09,plan.cz);
  med.receiveShadow=true; med.name='ground'; g.add(med);
  // main street from square toward arrival/plaza
  paveRect(g,plan,13,-5.6,plan.streetLen,5.6,0x9a8a6d,0.05);
  paveRect(g,plan,13,-5,plan.streetLen,5,0xbfae8c,0.075);
  // cross street: inn side amber, Kinari side green (district tints)
  paveRect(g,plan,-7.6,0,-0.4,14.2,0xc9a06b,0.07);
  paveRect(g,plan,-7.6,-14.2,-0.4,0,0x9db380,0.07);
  // townhall forecourt + door aprons tinted by function
  paveRect(g,plan,-16.2,-5.5,-13,5.5,0xb9ac8e,0.07);
  var apronCol={tavern:0xd9a85c,kinari:0x7fae6b,med:0xa8d4d4,workshop:0xa8845c,
    signature:accent,watchtower:0x9a938a,home:0xd9b8a0,townhall:0xb9ac8e};
  Object.keys(plan.slots).forEach(function(k){
    if(k==='home'&&sid!=='crosshaven') return;
    var d=TOWN_KIT_SLOTS[k],u=d[0],v=d[1],face=d[2],col=apronCol[k]||0xbfae8c;
    if(face==='-V') paveRect(g,plan,u-4,v-6.4,u+4,v-2.9,col,0.08);
    else if(face==='V') paveRect(g,plan,u-4,v+2.9,u+4,v+6.4,col,0.08);
    else if(face==='U') paveRect(g,plan,u+2.9,v-4,u+6.4,v+4,col,0.08);
  });
  // cottage door aprons (pale) so rows read as homes
  plan.cottages.concat(plan.regionHouses).forEach(function(c){
    var d=[c.u,c.v,c.face];
    if(d[2]==='-V') paveRect(g,plan,d[0]-2.6,d[1]-4.6,d[0]+2.6,d[1]-1.9,0xd8c8a8,0.07);
    else if(d[2]==='V') paveRect(g,plan,d[0]-2.6,d[1]+1.9,d[0]+2.6,d[1]+4.6,0xd8c8a8,0.07);
    else if(d[2]==='U') paveRect(g,plan,d[0]+1.9,d[1]-2.6,d[0]+4.6,d[1]+2.6,0xd8c8a8,0.07);
  });
  // paths: sanctuary + flight roost, routed via street end / road junction
  var se=plan.streetEnd, paths={};
  function edgePt(target,back){
    var dx=se[0]-target[0],dz=se[1]-target[1],l=Math.hypot(dx,dz)||1;
    return [target[0]+dx/l*back,target[1]+dz/l*back];
  }
  var sanctEdge=edgePt(plan.sanctuary,8.5);
  if(sid==='crosshaven'){
    pavePath(g,[se,[0,15]],5,0xcfd8c8); paths.sanctuary='street+plaza';
  } else if(Math.hypot(se[0]-sanctEdge[0],se[1]-sanctEdge[1])<78&&pathWetFrac(se,sanctEdge)<0.25){
    pavePath(g,[se,sanctEdge],4.6,0xcfd8c8); paths.sanctuary='direct';
  } else if(plan.roadJunction){
    pavePath(g,[se,plan.roadJunction],4.6,0xcfd8c8); paths.sanctuary='via-road';
  }
  var flightEdge=edgePt(plan.flight,5.5);
  if(sid!=='crosshaven'&&Math.hypot(se[0]-flightEdge[0],se[1]-flightEdge[1])<82&&pathWetFrac(se,flightEdge)<0.2){
    pavePath(g,[se,flightEdge],4.2,0xd8c8e0); paths.flight='direct';
  } else paths.flight='signposted';
  plan.paths=paths;
  archTag(g);
  return g;
}
function buildTownFountain(sid,plan,townName,accent){
  var g=new THREE.Group();
  g.position.set(plan.cx,groundY(plan.cx,plan.cz),plan.cz);
  var stone=b6Mat(0x9a938a,{rough:.95,map:ART.stoneTex});
  b6Cyl(g,stone,2.5,2.75,.85,14,0,.42,0);
  b6Cyl(g,b6Mat(0x4aa3c7,{rough:.25,emissive:0x1c4a5c,ei:.45}),2.25,2.25,.16,14,0,.82,0);
  b6Cyl(g,stone,.34,.5,1.9,10,0,1.35,0);
  b6Cyl(g,stone,1.05,1.25,.4,12,0,2.35,0);
  b6Cyl(g,b6Mat(0x4aa3c7,{rough:.25,emissive:0x1c4a5c,ei:.45}),.9,.9,.12,12,0,2.56,0);
  var orb=new THREE.Mesh(new THREE.OctahedronGeometry(.42),b6Mat(accent,{rough:.3,emissive:accent,ei:.55,flat:true}));
  orb.scale.y=1.5; orb.position.y=3.25; g.add(orb);
  var lb=labelSprite('⛲ '+townName+' Market Square','#ffe9a3',7.5); lb.position.y=5.6; g.add(lb);
  archTag(g); scene.add(g);
  colliders.push({x:plan.cx,z:plan.cz,r:2.55,kind:'fountain'});
  return g;
}
function buildTownSignpost(plan,spot,lines){
  var g=new THREE.Group();
  g.position.set(spot.x,groundY(spot.x,spot.z),spot.z);
  g.rotation.y=Math.atan2(plan.ux,plan.uz);
  b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.11,.15,3.2,7,0,1.6,0);
  lines.forEach(function(txt,i){
    var board=b6Box(g,b6Mat(0x8a6a45,{rough:.9,map:ART.plankTex}),2.7,.52,.09,0,2.85-i*.62,0);
    board.rotation.z=i%2?-.03:.03;
    var lb=labelSprite(txt,'#ffe9a3',5.2); lb.position.set(0,2.85-i*.62,.35); g.add(lb);
  });
  b6Box(g,b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9}),.24,.34,.24,1.25,3.15,.2);
  archTag(g); scene.add(g);
  colliders.push({x:spot.x,z:spot.z,r:.38,kind:'signpost'});
  return g;
}

/* ---------- build the settlement kits ---------- */
function buildBatch6World(){
  if(b6Built||typeof scene==='undefined'||!scene) return;
  b6Built=true;
  window.__b6Interact=[];
  var settlements=['crosshaven'].concat(REGIONS.map(function(r){ return r.id; }));
  settlements.forEach(function(sid,si){
    var accent=B4_ACCENT[sid], centre=settlementCentre(sid);
    var plan=townPlan(sid);
    var townName=sid==='crosshaven'?'Crosshaven':regionById(sid).subs[regionById(sid).townSub||1][0];
    var slots=[
      {kind:'townhall',label:(sid==='crosshaven'?'Crosshaven Town Hall':townName+' Town Hall'),enter:false,icon:'🏛'},
      {kind:'tavern',label:B6_TAVERNS[sid],enter:true,icon:'🍺'},
      {kind:'kinari',label:(sid==='crosshaven'?'Crosshaven Kinari Centre':townName+' Kinari Centre'),enter:true,icon:'◈'},
      {kind:'med',label:(sid==='crosshaven'?'Crosshaven Med Centre':townName+' Med Centre'),enter:true,icon:'✚'},
      {kind:'workshop',label:(sid==='crosshaven'?'Crosshaven Workshop':townName+' Workshop'),enter:false,icon:'🔨'},
      {kind:'watchtower',label:(sid==='crosshaven'?'Crosshaven Watchtower':townName+' Watchtower'),enter:false,icon:'🗼'},
      {kind:'signature',label:B6_SIGNATURE[sid][1]+' '+(sid==='crosshaven'?'Guild Hall':townName+' '+B6_SIGNATURE[sid][0]),enter:sid==='crosshaven',icon:B6_SIGNATURE[sid][1]}
    ];
    if(sid==='crosshaven') slots.push({kind:'home',label:'Your Home',enter:true,icon:'🏡'});
    buildTownFlooring(sid,plan,townName,accent);
    buildTownFountain(sid,plan,townName,accent);
    buildTownSignpost(plan,plan.signs[0],['Market Square · Town Hall',B6_TAVERNS[sid],'Kinari Centre']);
    buildTownSignpost(plan,plan.signs[1],[townName+' Sanctuary','Flight Roost','Med Centre · Shops']);
    slots.forEach(function(slot,idx){
      var spot=plan.slots[slot.kind];
      var x=spot.x, z=spot.z;
      var ry=spot.ry;
      var g=makeKitBuilding(slot.kind==='signature'&&sid==='crosshaven'?'guild':slot.kind,slot.label,accent,sid);
      g.position.set(x,standY(x,z)-.1,z); g.rotation.y=ry; scene.add(g);
      if(typeof enableShadows==='function') enableShadows(g);
      var building={kind:slot.kind==='signature'&&sid==='crosshaven'?'guild':slot.kind,slotKind:slot.kind,
        label:slot.label,settlement:sid,x:x,z:z,ry:ry,enter:slot.enter,icon:slot.icon,mesh:g,u:spot.u,v:spot.v};
      building.doorX=spot.doorX; building.doorZ=spot.doorZ;
      b6Buildings.push(building);
      /* V2.5.0: Your Home gets the Blender cottage exterior;
         interior, door, label and colliders unchanged. */
      if(slot.kind==='home'){
        (window.__houseSpots = window.__houseSpots || []).push(
          {group:g, region:'crosshaven', mi:1, scale:1.02, kind:'home'});
      }
      /* V2.5.13: Blender Your Home exterior (home-v4.js) re-swaps
         this group after house-v4; interior (bed/storage/sigil
         wall), door, label and colliders unchanged. The garden
         prop set is placement-checked at runtime in home-v4.js. */
      if(slot.kind==='home'){
        (window.__homeSpots = window.__homeSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.2: Blender tavern exterior swaps into this group;
         interior, innkeeper, drink shop, door and label unchanged. */
      if(slot.kind==='tavern'){
        (window.__tavernSpots = window.__tavernSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.6: Blender town hall exterior swaps into this group;
         id, door, label and square notice board unchanged. */
      if(slot.kind==='townhall'){
        (window.__townhallSpots = window.__townhallSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.8: Blender Kinari Centre exterior swaps into this
         group; interior, keeper, door and label unchanged. */
      if(slot.kind==='kinari'){
        (window.__kinariCentreSpots = window.__kinariCentreSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.9: Blender Med Centre exterior swaps into this
         group; interior, healer, door and label unchanged. */
      if(slot.kind==='med'){
        (window.__medCentreSpots = window.__medCentreSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.10: Blender Workshop exterior swaps into this
         group; shop, door and label unchanged (no interior). */
      if(slot.kind==='workshop'){
        (window.__workshopSpots = window.__workshopSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.11: Blender Watchtower exterior swaps into this
         group; label and layout unchanged (non-enterable). */
      if(slot.kind==='watchtower'){
        (window.__watchtowerSpots = window.__watchtowerSpots || []).push(
          {group:g, settlement:sid});
      }
      /* V2.5.12: Blender Guild Hall exterior swaps into this
         group (Crosshaven signature slot only); id, interior
         (Warden/Bram/Guild Clerk), door and label unchanged. */
      if(building.kind==='guild'){
        (window.__guildhallSpots = window.__guildhallSpots || []).push(
          {group:g, settlement:sid, x:x, z:z, ry:ry,
           doorX:building.doorX, doorZ:building.doorZ});
      }
      /* V2.5.15: Blender signature exterior swaps into this
         group (regional slots only — Crosshaven's slot is the
         Guild Hall above); id, door, label and colliders
         unchanged. */
      if(slot.kind==='signature'&&sid!=='crosshaven'){
        (window.__signatureSpots = window.__signatureSpots || []).push(
          {group:g, settlement:sid});
      }
      var towerLike=slot.kind==='watchtower'||(slot.kind==='signature'&&
        (sid==='skyridge'||sid==='azure'||sid==='greenhollow'));
      if(slot.kind==='watchtower'){
        /* V2.5.11 Blender Watchtower (0.9 scale): plinth r3.02,
           so the centre collider grows slightly; porch posts,
           lantern posts on the front path, barrels/crates and
           bushes at the sides, and the back landing/stair are
           solid. Local [px,pz,r], front is +z; door point at
           4.6 stays clear between the porch posts and lanterns. */
        colliders.push({x:x,z:z,r:3.1,kind:'building'});
        [[-0.97,3.62,.18],[0.97,3.62,.18],[-2.97,5.31,.30],[2.97,5.31,.30],
         [3.47,1.04,.50],[3.47,0.18,.50],[3.38,-0.95,.55],
         [-2.97,2.12,.50],[3.02,2.30,.50],[-3.11,-1.67,.45],[2.66,-2.84,.45],
         [0,-3.10,.85],[1.60,-3.20,.55],[3.20,-3.25,.55],[4.85,-3.50,.45]].forEach(function(off){
          colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                          z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'watchtowerprop'});
        });
      }
      else if(towerLike) colliders.push({x:x,z:z,r:(sid==='skyridge'?3.69:sid==='azure'?3.54:sid==='greenhollow'?3.39:3.05),kind:'building'});
      else{
        if(slot.kind==='townhall'){
          /* V2.5.6 Blender town hall (0.68 scale) is grander than the
             kit box: wider OBB plus solid flags, lamp posts, benches,
             its own notice board and outer bushes. Local [px,pz,r],
             front is +z; door point at 4.6 stays clear between flags. */
          colliders.push({x:x,z:z,r:5.43,obb:true,hw:4.49,hd:3.55,ry:ry,kind:'building'});
          [[-1.39,4.65,0.31],[1.39,4.65,0.31],[-2.2,4.69,0.31],[2.2,4.69,0.31],
           [-3.37,3.34,0.78],[3.37,3.34,0.78],[2.03,3.23,0.57],
           [-4.51,3.23,0.57],[4.51,3.23,0.57]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'townhallprop'});
          });
        } else {
        if(slot.kind==='kinari'){
          /* V2.5.8 Blender Kinari Centre (0.68 scale): porch/steps
             reach 3.24 in front, so a deeper OBB; banner poles,
             lantern posts, bench, barrels, crates and front bushes
             are solid. Local [px,pz,r], front is +z; door point
             at 4.6 stays clear between the lantern posts. The
             proof's fenced run is excluded (cottage-row clash). */
          colliders.push({x:x,z:z,r:5.29,obb:true,hw:3.97,hd:3.55,ry:ry,kind:'building'});
          [[-1.05,3.22,0.19],[1.05,3.22,0.19],[-4.21,3.75,0.32],[4.21,3.75,0.32],
           [-2.45,4.61,0.32],[2.45,4.61,0.32],[-3.27,3.27,0.74],
           [-4.25,1.59,0.42],[-4.25,0.9,0.42],[-4.21,-0.07,0.48],
           [-4.43,2.81,0.58],[-2.27,2.77,0.48],[2.27,2.77,0.48]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'kinariprop'});
          });
        } else if(slot.kind==='med'){
          /* V2.5.9 Blender Med Centre (0.68 scale): same footprint
             family as the Kinari Centre — deeper OBB; banner poles,
             lantern posts, both benches, barrels, crates and front
             bushes are solid. Local [px,pz,r], front is +z; door
             point at 4.6 stays clear between the lantern posts.
             Herb garden colliders are added by med-centre-v4.js
             only in towns where the garden fits. */
          colliders.push({x:x,z:z,r:5.29,obb:true,hw:3.97,hd:3.55,ry:ry,kind:'building'});
          [[-1.05,3.22,0.19],[1.05,3.22,0.19],[-4.21,3.75,0.32],[4.21,3.75,0.32],
           [-2.45,4.61,0.32],[2.45,4.61,0.32],[-3.27,3.27,0.74],[3.27,3.27,0.74],
           [-4.25,1.59,0.42],[-4.25,0.9,0.42],[-4.21,-0.07,0.48],
           [-4.43,2.81,0.58],[-2.27,2.77,0.48],[2.27,2.77,0.48]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'medprop'});
          });
        } else if(slot.kind==='workshop'){
          /* V2.5.10 Blender Workshop (0.68 scale): same footprint
             family — deeper OBB; porch posts, banner poles,
             lantern posts, both benches, the forge chimney,
             barrels, crates and the outer front bush are solid.
             Local [px,pz,r], front is +z; door point at 4.6
             stays clear between the lantern posts. Work yard
             colliders are added by workshop-v4.js only in towns
             where the yard fits. */
          colliders.push({x:x,z:z,r:5.29,obb:true,hw:3.97,hd:3.55,ry:ry,kind:'building'});
          [[-1.05,3.21,0.19],[1.05,3.21,0.19],[-4.21,3.75,0.32],[4.21,3.75,0.32],
           [-2.45,4.61,0.32],[2.45,4.61,0.32],[-3.27,3.27,0.74],[3.27,3.27,0.74],
           [4.14,0,1.01],[4.29,1.65,0.42],[4.29,0.97,0.42],[4.25,-1.44,0.58],
           [-4.43,2.81,0.58]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'workshopprop'});
          });
        } else if(slot.kind==='signature'&&sid==='crosshaven'){
          /* V2.5.12 Blender Guild Hall (0.68 scale): body is
             wider than the kit hall (13.0 authored -> 8.84), so
             a wider, shallower OBB; its two notice boards,
             banner poles and door pillars are solid. Local
             [px,pz,r], front is +z; door point at 4.6 stays
             clear (boards reach 4.49 at x +-2.65). Placement
             checked: signature slot row neighbours (Med Centre
             and Your Home slots) are 9.5 away centre-to-centre;
             body halfwidth 4.42 + their 3.6 leaves ~1.5 clear. */
          colliders.push({x:x,z:z,r:5.35,obb:true,hw:4.58,hd:2.7,ry:ry,kind:'building'});
          [[-2.73,4.06,0.57],[2.73,4.06,0.57],[-5.53,3.96,0.31],[5.53,3.96,0.31],
           [-0.97,2.76,0.21],[0.97,2.76,0.21]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'guildprop'});
          });
        } else {
        /* V2.6.11 scale rollout: this branch covers the tavern
             (x1.1389), Your Home (x1.25) and the non-tower signature
             buildings (per-region factors), so its OBB grows by the
             same factor as each loader's scale bump. Stormvale uses
             1.3 not 1.3625: at the full factor its OBB front face
             plus the player radius would swallow the door point at
             4.6 (the beacon's solid body is narrower than its span). */
        var obbF = slot.kind==='tavern' ? 1.1389 :
                   slot.kind==='home' ? 1.25 :
                   slot.kind==='signature' ? ({embercrag:1.2564,stonefall:1.1778,
                     stormvale:1.3,duskmire:1.1875,frostmere:1.2}[sid]||1) : 1;
        colliders.push({x:x,z:z,r:Math.round(4.7*obbF*100)/100,obb:true,hw:Math.round(3.75*obbF*100)/100,hd:Math.round(3.15*obbF*100)/100,ry:ry,kind:'building'});
        if(slot.kind==='tavern'){
          /* V2.5.2 Blender tavern (0.72 scale): porch posts, turret,
             sign post, outdoor tables, barrels and crates are solid.
             Local [px,pz,r] in building space, front is +z.
             V2.6.11: offsets scaled x1.1389 with the 0.82 loader
             scale, except the front table's radius, trimmed to 0.58
             (the V2.5.2 precedent) so the door point stays clear. */
          [[-0.82,3.33,0.21],[1.07,3.33,0.21],[3.97,1.69,1.08],[2.92,3.82,0.34],
           [-2.59,3.97,0.89],[-0.95,4.23,0.58],[2.46,3.15,0.46],[3.15,3.23,0.46],
           [-3.74,3.64,0.63]].forEach(function(off){
            colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                            z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:off[2],kind:'tavernprop'});
          });
        } else {
          [-1.35,1.35].forEach(function(px){
            colliders.push({x:x+Math.cos(ry)*px*obbF+Math.sin(ry)*4.15*obbF,
                            z:z-Math.sin(ry)*px*obbF+Math.cos(ry)*4.15*obbF,r:.18,kind:'porch'});
          });
        }
        }
        }
      }
      (window.__housePts=window.__housePts||[]).push([x,z]);
      if(slot.enter) makeInterior(building);
      (function(building){
        window.__b6Interact.push({x:building.doorX,z:building.doorZ,kind:'building',ref:building,icon:building.icon,
          label:function(){ return (building.enter?'Enter ':'')+building.label; },
          sub:function(){ return building.enter?'Step inside — companion welcome':b6BuildingSub(building); }});
      })(building);
    });
    /* marketplace: four stalls at the square corners, facing the fountain */
    var stallKinds=[['food','🍓 Food Stall',0xe2547a],['gear','🧤 Gear Stall',0x8a6a2a],['crafting','✦ Crafting Stall',0x2e8a7a],['resource','🪵 Resource Stall',0xb07a3c]];
    stallKinds.forEach(function(sk,i){
      var spt=plan.stalls[i], x=spt.x, z=spt.z;
      var ry=spt.ry;
      var g=makeStall(sk[0],sk[1],sk[2]);
      g.position.set(x,standY(x,z),z); g.rotation.y=ry; scene.add(g);
      var stall={kind:sk[0],label:sk[1],settlement:sid,x:x,z:z,ry:ry};
      b6StallPts.push(stall);
      makeStallKeeper(stall);
      colliders.push({x:x,z:z,r:2.4,obb:true,hw:2.1,hd:1.25,ry:ry,kind:'stall'});
      /* V2.5.1: Blender stall exterior swaps into this group;
         kind/shop/keeper/label/collider above unchanged. Side
         barrel/crate props get small colliders so they are solid. */
      (window.__stallSpots = window.__stallSpots || []).push(
        {group:g, kind:sk[0], settlement:sid});
      [[-2.21,.64],[-2.21,-.04],[2.21,.71],[2.21,-.08]].forEach(function(off){
        colliders.push({x:x+Math.cos(ry)*off[0]+Math.sin(ry)*off[1],
                        z:z-Math.sin(ry)*off[0]+Math.cos(ry)*off[1],r:.42,kind:'stallprop'});
      });
      (function(stall){
        window.__b6Interact.push({x:stall.x+Math.sin(ry)*2.6,z:stall.z+Math.cos(ry)*2.6,kind:'stall',ref:stall,icon:sk[1].split(' ')[0],
          label:function(){ return stall.label; },sub:function(){ return (stall.keeper&&!stall.keeper.away?stall.keeper.name+' · ':'')+'Buy and sell — coins in hand: '+player.gold; }});
      })(stall);
    });
    /* notice board + well at their square corners */
    var bSpot=[plan.board.x,plan.board.z];
    (function(){
      var g=new THREE.Group(); g.position.set(bSpot[0],standY(bSpot[0],bSpot[1]),bSpot[1]);
      g.rotation.y=plan.board.ry;
      b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.12,.15,2.6,7,-1.1,1.3,0);
      b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.12,.15,2.6,7,1.1,1.3,0);
      b6Box(g,b6Mat(0x8a6a45,{rough:.9,map:ART.plankTex}),2.9,1.9,.14,0,1.95,0);
      b6Box(g,b6Mat(0xf2ead6,{rough:.95,map:ART.parchmentTex}),.75,.95,.06,-.85,2.05,.1);
      b6Box(g,b6Mat(0xe8dcc2,{rough:.95,map:ART.parchmentTex}),.75,.95,.06,.1,1.9,.1);
      b6Box(g,b6Mat(0xf2ead6,{rough:.95,map:ART.parchmentTex}),.65,.8,.06,.95,2.1,.1);
      var roofB=b6Box(g,b6Mat(accent,{rough:.9}),3.3,.12,1.0,0,3.05,.1); roofB.rotation.x=.3;
      /* V3: frame, pins, hanging lantern, props at the foot */
      b6Box(g,b6Mat(0x6b4a2a,{rough:.9}),3.1,.16,.18,0,2.98,.06);
      b6Box(g,b6Mat(0x6b4a2a,{rough:.9}),3.1,.16,.18,0,.95,.06);
      [[-.85,2.45],[.1,2.3],[.95,2.45]].forEach(function(pp){ b6Cyl(g,b6Mat(0xb8432c,{rough:.5}),.05,.05,.1,6,pp[0],pp[1],.16); });
      b6Box(g,b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9}),.26,.36,.26,1.55,2.55,.3);
      archPropsAt(g,-2.3,.7,.8);
      var lb=labelSprite('📌 Notice Board','#ffe9a3',6.5); lb.position.y=4.3; g.add(lb);
      g.userData.woType='notice-board'; (window.__woSpots=window.__woSpots||[]).push(g); archTag(g); scene.add(g); colliders.push({x:bSpot[0],z:bSpot[1],r:1.1,kind:'board'});
      var board={settlement:sid,x:bSpot[0],z:bSpot[1]};
      b6BoardPts.push(board);
      window.__b6Interact.push({x:bSpot[0],z:bSpot[1],kind:'notice',ref:board,icon:'📌',
        label:function(){ return 'Notice Board'; },
        sub:function(){ return 'Repeatable jobs for coins — fresh notices each day'; }});
    })();
    var wSpot=[plan.well.x,plan.well.z];
    (function(){
      var g=new THREE.Group(); g.position.set(wSpot[0],standY(wSpot[0],wSpot[1]),wSpot[1]);
      b6Cyl(g,b6Mat(0x9a938a,{rough:.95}),1.25,1.45,1.05,12,0,.52,0);
      b6Cyl(g,b6Mat(0x3d7a8a,{rough:.3,emissive:0x1c4a5c,ei:.4}),1.05,1.05,.14,12,0,.98,0);
      b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.1,.12,2.5,7,-1.25,1.25,0);
      b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.1,.12,2.5,7,1.25,1.25,0);
      var wr=b6Box(g,b6Mat(accent,{rough:.9}),3.1,.12,1.7,0,2.62,0); wr.rotation.z=.1;
      /* V3 well dressing: crank, rope, bucket, stone rim, lantern */
      var crank=b6Cyl(g,b6Mat(0x6b4a2a,{rough:.9}),.07,.07,2.7,7,0,2.25,0); crank.rotation.z=Math.PI/2;
      b6Cyl(g,b6Mat(0xd8c4a2,{rough:1}),.03,.03,1.15,5,0,1.7,0);
      b6Cyl(g,b6Mat(0x8a6a45,{rough:.9,map:ART.plankTex}),.3,.24,.42,9,0,1.02,0);
      b6Cyl(g,b6Mat(0x8a8578,{rough:.95,map:ART.stoneTex}),1.42,1.5,.22,14,0,1.08,0);
      b6Box(g,b6Mat(0xffd98a,{rough:.4,emissive:0xa86f14,ei:.9}),.26,.36,.26,1.3,2.05,.35);
      var lb=labelSprite('💧 Well','#bfe8ff',5.5); lb.position.y=3.9; g.add(lb);
      g.userData.woType='well'; (window.__woSpots=window.__woSpots||[]).push(g); archTag(g); scene.add(g); colliders.push({x:wSpot[0],z:wSpot[1],r:1.6,kind:'well'});
      window.__b6Interact.push({x:wSpot[0],z:wSpot[1],kind:'well',ref:{settlement:sid},icon:'💧',
        label:function(){ return 'Drink from the well'; },sub:function(){ return 'Cool, clean water — restores a little Health'; }});
    })();
    /* interior staff */
    var tavern=b6Interiors[sid+'-tavern'], kinariC=b6Interiors[sid+'-kinari'], med=b6Interiors[sid+'-med'];
    if(tavern) b6NPC({name:B6_INNKEEPERS[sid],b6kind:'innkeeper',settlement:sid,interiorId:tavern.id,tunic:accent,ry:0},tavern.ox,tavern.oz-3.2);
    if(kinariC) b6NPC({name:(sid==='crosshaven'?'Kinari Keeper Wren':townName+' Kinari Keeper'),b6kind:'kinarikeeper',settlement:sid,interiorId:kinariC.id,tunic:0x2e6b4f,ry:0},kinariC.ox,kinariC.oz-3.2);
    if(med) b6NPC({name:(sid==='crosshaven'?'Healer Sella’s Sister, Mira':townName+' Healer'),b6kind:'healer',settlement:sid,interiorId:med.id,tunic:0x7fc9c9,hairStyle:'long',ry:0},med.ox+3.8,med.oz+2.2);
  });
  var guild=b6Interiors['crosshaven-guild'];
  if(guild) b6NPC({name:'Guild Clerk',b6kind:'guildclerk',settlement:'crosshaven',interiorId:guild.id,tunic:0x8a6a2a,ry:0},guild.ox+4.6,guild.oz-3.4);
  relocateQuestNpcsIndoors();
}
function b6BuildingSub(b){
  if(b.kind==='townhall') return 'Town notices, honour and local word';
  if(b.kind==='workshop') return 'Buy and sell materials and crafting goods';
  if(b.kind==='watchtower') return 'Look out over the region';
  if(b.slotKind==='signature') return B6_SIGNATURE[b.settlement][0]+' of '+(b.settlement==='crosshaven'?'Crosshaven':regionById(b.settlement).name);
  return '';
}
function relocateNpcIndoors(name,interiorId,dx,dz,questId){
  var npc=npcs.filter(function(n){ return n.name===name; })[0];
  var interior=b6Interiors[interiorId];
  if(!npc||!interior) return false;
  /* drop the old outdoor collider (nearest small circle) */
  var bestI=-1,bestD=4;
  colliders.forEach(function(c,i){ var d=Math.hypot(c.x-npc.x,c.z-npc.z); if(d<bestD&&c.r<1.2){ bestD=d; bestI=i; } });
  if(bestI>=0) colliders.splice(bestI,1);
  npc.x=interior.ox+dx; npc.z=interior.oz+dz; npc.b6Inside=interiorId;
  npc.mesh.position.set(npc.x,0,npc.z); npc.mesh.rotation.y=0;
  colliders.push({x:npc.x,z:npc.z,r:.8});
  if(questId){
    b5QuestMarkers.forEach(function(m){
      if(m.questId===questId){ m.x=npc.x; m.z=npc.z; m.mesh.position.set(npc.x,3.6,npc.z); }
    });
    var def=b5QuestDef(questId);
    if(def){
      var door=interior.building;
      def.target=function(){ return {x:door.doorX,z:door.doorZ,label:name.split(',')[0]+' (inside '+interior.label+')'}; };
      def.desc=def.desc.replace(/\s*\(Find them inside[^)]*\)/,'')+' (Find them inside '+interior.label+'.)';
    }
  }
  return true;
}
function relocateQuestNpcsIndoors(){
  /* Phil: quest NPCs positioned inside interiors. The Chairman and
     Trials Coordinator stay at the outdoor registration desk (stated
     choice — the desk is their post); Scout Fen stays lost outdoors. */
  relocateNpcIndoors('Sanctuary Warden','crosshaven-guild',-3.4,-3.4,'q-network');
  relocateNpcIndoors('Ranger Bram','crosshaven-guild',3.4,.6,'q-scout');
  relocateNpcIndoors('Keeper Lira','crosshaven-tavern',-5.6,2.2,'q-drier');
  relocateNpcIndoors('Warden Tila\'s Gardener, Poppy','greenhollow-tavern',5.6,2.2,'q-greener');
  relocateNpcIndoors('Harbour Cook, Bibi','azure-tavern',5.6,2.2,'q-tide');
  relocateNpcIndoors('Stormglass Maker, Ivo','stormvale-tavern',5.6,2.2,'q-spark');
  /* q-scout target: Fen outdoors until found, then Bram inside the Guild */
  var scout=b5QuestDef('q-scout'), guild=b6Interiors['crosshaven-guild'];
  if(scout&&guild){
    scout.target=function(){
      var q=questRec('q-scout'); var r=regionById('stonefall');
      return q.found?{x:guild.building.doorX,z:guild.building.doorZ,label:'Ranger Bram (inside the Guild Hall)'}
                    :{x:r.x+72,z:r.z-24,label:'Scout Fen (Stonefall)'};
    };
  }
}

/* ---------- menus: tavern, shops, med, kinari centre, home, boards ---------- */
function b6CoinsLine(){ return '<p>You carry <b>'+player.gold+' coins</b>.</p>'; }
function openTavernMenu(settlementId){
  var name=B6_TAVERNS[settlementId];
  var buffs=DRINK_DEFS.filter(function(d){ return b6Buff(d.id); }).map(function(d){
    return d.icon+' '+d.name+' ('+Math.ceil((b6Buff(d.id).expiresAt-Date.now())/60000)+' min left)';
  }).join(' · ');
  var btns=DRINK_DEFS.map(function(d){
    return {label:d.icon+' '+d.name+' — '+d.price+' coins',disabled:player.gold<d.price,
      fn:function(){ buyDrink(d.id,settlementId); }};
  });
  btns.push({label:'Rest by the fire (heal 15, free)',fn:function(){
    player.hp=Math.min(player.maxHp,player.hp+15); tone(620,.2); updateHUD(); saveGame(false);
    toast('🔥 Warmth, stew-smell and road stories. +15 Health.',3400); openTavernMenu(settlementId);
  }});
  btns.push({label:'Farewell',fn:closeModals});
  openB5Modal('🍺 '+name,
    '<p>'+B6_INNKEEPERS[settlementId]+' polishes a mug. “Drinks that do you good, Explorer — that’s the house rule. Berry Cordial mends, Ember Ale puts heart in you, Storm Stout puts wind in your heels, Mooncap Tea deepens the bond.”</p>'
    +DRINK_DEFS.map(function(d){ return '<p><b>'+d.icon+' '+d.name+'</b> — '+d.price+' coins. '+d.desc+'</p>'; }).join('')
    +(buffs?'<p><b>Working on you now:</b> '+buffs+'</p>':'')+b6CoinsLine(),btns);
}
var SHOP_ITEMS={
 sweetbloom:{name:'Sweetbloom Berry',icon:'🍓',price:18},healingSalve:{name:'Healing Salve',icon:'🧴',price:22},
 trailTreat:{name:'Trail Treats',icon:'🍪',price:10},unityTonic:{name:'Unity Tonic',icon:'🧪',price:24}
};
function shopBuyItem(id,price,back){
  if(player.gold<price){ toast('That costs '+price+' coins — you have '+player.gold+'.'); return false; }
  player.gold-=price; player.items[id]=(player.items[id]||0)+1;
  tone(700,.15); saveGame(false); updateHUD(); if(back) back();
  return true;
}
function openShop(kind,settlementId){
  var town=settlementId==='crosshaven'?'Crosshaven':regionById(settlementId).name;
  var crop=settlementId==='crosshaven'?CROP_DEFS[draft.homeRegion]:CROP_DEFS[settlementId];
  var back=function(){ openShop(kind,settlementId); };
  var btns=[], body='';
  if(kind==='food'){
    body='<p>Trail food and Kinari treats, baked and bottled in '+town+'.</p>';
    Object.keys(SHOP_ITEMS).forEach(function(id){
      var it=SHOP_ITEMS[id];
      btns.push({label:it.icon+' Buy '+it.name+' — '+it.price+' coins (hold '+(player.items[id]||0)+')',disabled:player.gold<it.price,
        fn:function(){ shopBuyItem(id,it.price,back); }});
    });
    btns.push({label:crop.icon+' Buy '+crop.name+' — '+(crop.price+6)+' coins (hold '+(player.items[crop.id]||0)+')',disabled:player.gold<crop.price+6,
      fn:function(){ shopBuyItem(crop.id,crop.price+6,back); }});
  } else if(kind==='gear'){
    body='<p>Outfitter gear — tops, trousers, boots and gloves. Buying equips the piece at once; change any time in Bag → Equipment.</p>';
    EQUIPMENT.filter(function(e){ return e.price>0; }).forEach(function(e){
      var owned=player.equipmentOwned.indexOf(e.id)>=0;
      btns.push({label:e.icon+' '+(owned?'Equip ':'Buy ')+e.name+' — '+(owned?'owned':e.price+' coins')+' ('+equipmentEffectsText(e)+')',
        disabled:!owned&&player.gold<e.price,fn:function(){ buyEquipment(e.id); back(); }});
    });
  } else if(kind==='crafting'){
    body='<p>Essence, tonics and salves for sanctuary work and the road.</p>';
    btns.push({label:'✦ Buy 5 Essence — 30 coins (hold '+player.essence+')',disabled:player.gold<30,fn:function(){
      player.gold-=30; player.essence+=5; tone(700,.15); saveGame(false); updateHUD(); back(); }});
    ['unityTonic','healingSalve'].forEach(function(id){
      var it=SHOP_ITEMS[id];
      btns.push({label:it.icon+' Buy '+it.name+' — '+it.price+' coins (hold '+(player.items[id]||0)+')',disabled:player.gold<it.price,
        fn:function(){ shopBuyItem(id,it.price,back); }});
    });
    var shells=player.items.azureBloomShell||0;
    btns.push({label:'🐚 Sell Azure Bloom Shells — 15 coins each (hold '+shells+')',disabled:shells<=0,fn:function(){
      player.gold+=shells*15; player.items.azureBloomShell=0; tone(760,.2); saveGame(false); updateHUD();
      toast('Sold '+shells+' Azure Bloom Shells for '+(shells*15)+' Coins.',3200); back(); }});
  } else { /* resource */
    body='<p>Timber, stone and regional forage — bought and sold fair.</p>';
    btns.push({label:'🪵 Buy Wood — 4 coins (hold '+player.wood+')',disabled:player.gold<4,fn:function(){
      player.gold-=4; player.wood++; tone(700,.12); saveGame(false); updateHUD(); back(); }});
    btns.push({label:'🪨 Buy Stone — 5 coins (hold '+player.stone+')',disabled:player.gold<5,fn:function(){
      player.gold-=5; player.stone++; tone(700,.12); saveGame(false); updateHUD(); back(); }});
    btns.push({label:'🪵 Sell all Wood — 2 coins each (hold '+player.wood+')',disabled:player.wood<=0,fn:function(){
      var n=player.wood; player.wood=0; player.gold+=n*2; tone(760,.18); saveGame(false); updateHUD();
      toast('Sold '+n+' Wood for '+(n*2)+' Coins.',3000); back(); }});
    btns.push({label:'🪨 Sell all Stone — 2 coins each (hold '+player.stone+')',disabled:player.stone<=0,fn:function(){
      var n=player.stone; player.stone=0; player.gold+=n*2; tone(760,.18); saveGame(false); updateHUD();
      toast('Sold '+n+' Stone for '+(n*2)+' Coins.',3000); back(); }});
    Object.keys(CROP_DEFS).forEach(function(rid){
      var c=CROP_DEFS[rid], held=player.items[c.id]||0;
      if(held>0) btns.push({label:c.icon+' Sell all '+c.name+' — '+c.price+' coins each (hold '+held+')',fn:function(){
        player.items[c.id]=0; player.gold+=held*c.price; tone(760,.18); saveGame(false); updateHUD();
        toast('Sold '+held+' '+c.name+' for '+(held*c.price)+' Coins.',3000); back(); }});
    });
  }
  btns.push({label:'Farewell',fn:closeModals});
  var titles={food:'🍓 Food Stall',gear:'🧤 Gear Stall',crafting:'✦ Crafting Stall',resource:'🪵 Resource Stall'};
  openB5Modal(titles[kind]+' — '+town,body+b6CoinsLine(),btns);
}
function medHealPrice(){ return player.hp<player.maxHp*.25?0:15; }
function openMedMenu(settlementId){
  var price=medHealPrice(), act=getActiveInstance();
  var btns=[
   {label:'✚ Heal me and '+getCompanionDef().name+(price?' — '+price+' coins':' — free (you are badly hurt)'),
    disabled:player.gold<price,fn:function(){
      player.gold-=price; player.hp=player.maxHp; player.unity=player.maxUnity;
      if(act){ act.hp=act.maxHp; act.recoveringUntil=0; }
      bumpStat('medHeals',1); tone(760,.25); saveGame(false); updateHUD();
      toast('✚ Patched, rested and fed. You and '+getCompanionDef().name+' are whole again.',4200);
      openMedMenu(settlementId);
    }},
   {label:'Buy Healing Salve — 22 coins',disabled:player.gold<22,fn:function(){ shopBuyItem('healingSalve',22,function(){ openMedMenu(settlementId); }); }},
   {label:'Farewell',fn:closeModals}];
  openB5Modal('✚ Med Centre',
    '<p>Clean beds, herb shelves and a healer who has seen worse. “Shades, falls, lava — sit down, Explorer. Healing is 15 coins, and free when you are badly hurt; nobody is turned away.”</p>'
    +'<p>Your Health: <b>'+Math.ceil(player.hp)+' / '+player.maxHp+'</b> · '+getCompanionDef().name+': <b>'+(act?Math.ceil(act.hp)+' / '+act.maxHp:'—')+'</b></p>'+b6CoinsLine(),btns);
}
function openKinariCentreMenu(settlementId){
  var act=getActiveInstance();
  var btns=[
   {label:'◈ Heal '+getCompanionDef().name+' — 12 coins',disabled:player.gold<12||!act||act.hp>=act.maxHp,fn:function(){
      player.gold-=12; act.hp=act.maxHp; act.recoveringUntil=0; tone(760,.25); saveGame(false); updateHUD();
      toast('◈ '+getCompanionDef().name+' is healed and bright-eyed.',3600); openKinariCentreMenu(settlementId);
    }},
   {label:'🎒 Open Kinari Collection',fn:function(){ closeModals(); openCollection(); }},
   {label:'📕 Open Kinari Codex',fn:function(){ closeModals(); if(typeof openBandMenu==='function'){ openBandMenu(); setBandPanel('dex'); renderDex(true); } }},
   {label:'Farewell',fn:closeModals}];
  openB5Modal('◈ Kinari Centre',
    '<p>Cushions, crystal-light and keepers who know every Kinari by name. Heal your companion here, review your Collection, or check the Codex. Sanctuary residents can be moved between attuned sanctuaries from Band → Sanctuaries → Kinari tab, so more of them can work at once.</p>'
    +'<p>'+getCompanionDef().name+': <b>'+(act?Math.ceil(act.hp)+' / '+act.maxHp:'—')+' Health</b> · Collection: <b>'+getCollection().length+' Kinari</b></p>'+b6CoinsLine(),btns);
}
function openNoticeBoard(settlementId){
  var town=settlementId==='crosshaven'?'Crosshaven':regionById(settlementId).name;
  var jobs=noticeJobPool(settlementId);
  var btns=[];
  var body='<p>Fresh notices for today (day '+(player.gameDay||1)+'). Jobs refresh each in-game day; claim payment here at the board.</p>';
  jobs.forEach(function(job){
    var st=noticeJobState(settlementId,job), p=noticeProgress(job);
    body+='<p><b>'+job.icon+' '+job.title+'</b> — '+job.pay+' coins. '+job.desc
      +(st==='active'?' <b>Progress '+p.n+' / '+p.of+'.</b>':st==='done'?' <b>Done today — fresh notice tomorrow.</b>':'')+'</p>';
    if(st==='available') btns.push({label:'📌 Accept — '+job.title+' ('+job.pay+' coins)',primary:true,
      fn:function(){ acceptNoticeJob(settlementId,job.id); }});
    else if(st==='active') btns.push({label:'📌 Claim — '+job.title+' ('+p.n+' / '+p.of+', '+job.pay+' coins)',primary:p.n>=p.of,disabled:p.n<p.of,
      fn:function(){ claimNoticeJob(settlementId,job.id); }});
  });
  btns.push({label:'Close',fn:closeModals});
  openB5Modal('📌 '+town+' Notice Board',body+b6CoinsLine(),btns);
}
function homeRest(){
  player.hp=player.maxHp; player.unity=player.maxUnity;
  var act=getActiveInstance(); if(act){ act.hp=act.maxHp; act.recoveringUntil=0; }
  if(timeHours>=7){ player.gameDay=(player.gameDay||1)+1; player.jobsToday=0; player.jobsDay=player.gameDay; }
  timeHours=7; lastDayHour=7;
  b6().homeRests++; bumpStat('homeRests',1); checkAchievements();
  tone(620,.3); saveGame(false); updateHUD();
  toast('🛏 You sleep in your own bed and wake at 07:00 on day '+player.gameDay+', fully healed. Fresh notice-board jobs are up.',5200);
  return true;
}
function openHomeStorage(){
  ensureBatch6(player);
  var store=b6().storage;
  var entries=[];
  [['wood','🪵 Wood',function(){ return player.wood; },function(n){ player.wood+=n; }],
   ['stone','🪨 Stone',function(){ return player.stone; },function(n){ player.stone+=n; }],
   ['essence','✦ Essence',function(){ return player.essence; },function(n){ player.essence+=n; }]].forEach(function(e){ entries.push(e); });
  Object.keys(SHOP_ITEMS).concat(Object.keys(CROP_DEFS).map(function(r){ return CROP_DEFS[r].id; })).forEach(function(id){
    var name=SHOP_ITEMS[id]?SHOP_ITEMS[id].icon+' '+SHOP_ITEMS[id].name:null;
    if(!name){ Object.keys(CROP_DEFS).forEach(function(r){ if(CROP_DEFS[r].id===id) name=CROP_DEFS[r].icon+' '+CROP_DEFS[r].name; }); }
    entries.push([id,name,function(){ return player.items[id]||0; },function(n){ player.items[id]=(player.items[id]||0)+n; }]);
  });
  var btns=[], body='<p>Your storage chest. Stash supplies here and take them out any time you are home.</p>';
  entries.forEach(function(e){
    var held=e[2](), stored=store[e[0]]||0;
    if(held<=0&&stored<=0) return;
    body+='<p><b>'+e[1]+'</b> — carrying '+held+' · stored '+stored+'</p>';
    if(held>0) btns.push({label:'Stash 1 '+e[1],fn:function(){ e[3](-1); store[e[0]]=(store[e[0]]||0)+1; saveGame(false); updateHUD(); openHomeStorage(); }});
    if(stored>0) btns.push({label:'Take 1 '+e[1],fn:function(){ store[e[0]]--; e[3](1); saveGame(false); updateHUD(); openHomeStorage(); }});
  });
  if(!btns.length) body+='<p>Empty for now — gather wood, stone, essence or forage and stash it here.</p>';
  btns.push({label:'Close chest',fn:closeModals});
  openB5Modal('🧰 Storage Chest',body,btns);
}
function openHomeDisplay(){
  var ach=player.achievements&&player.achievements.unlocked?Object.keys(player.achievements.unlocked).length:0;
  openB5Modal('✦ Your Home — Sigils & Achievements',
    '<p>Eight discs on the wall, one per region. Lit: <b>'+sigilCount()+' / 8 sigils</b>. Abominations defeated: <b>'+abominationCount()+' / 8</b>.'
    +(b5().projectUnity?' Project Unity is defeated — unity cannot be forced.':'')+'</p>'
    +'<p>Achievements unlocked: <b>'+ach+' / '+ACHIEVEMENTS.length+'</b> · Sanctuaries attuned: <b>'+bandCount()+' / 8</b> · Kinari in your Collection: <b>'+getCollection().length+'</b> · Nights slept at home: <b>'+b6().homeRests+'</b></p>'
    +'<p>Rest in the bed to heal and wake at 07:00; the chest keeps supplies safe.</p>',
    [{label:'🛏 Rest in your bed',primary:true,fn:function(){ closeModals(); homeRest(); }},
     {label:'🧰 Storage chest',fn:openHomeStorage},{label:'Close',fn:closeModals}]);
}
function openBuildingInfo(b){
  var town=b.settlement==='crosshaven'?'Crosshaven':regionById(b.settlement).name;
  if(b.kind==='workshop'){ openShop('resource',b.settlement); return; }
  var body='', btns=[{label:'Close',fn:closeModals}];
  if(b.kind==='townhall'){
    body='<p>'+town+' Town Hall. The clerks keep the honour rolls: your standing here is <b>'
      +(b.settlement==='crosshaven'?'honoured guest of the hub':('Honour '+(player.honour[b.settlement]||0)+' points'))+'</b>.</p>'
      +'<p>Work for coin is pinned on the <b>notice board</b> in town — shades, forage, scans and timber, refreshed daily. Sanctuary residents can be moved between attuned sanctuaries (Band → Sanctuaries → Kinari) so more can work at once.</p>';
  } else if(b.kind==='watchtower'){
    body='<p>From the '+town+' watchtower the roads run out like spokes. '
      +(b.settlement==='crosshaven'?'Eight gates, eight bridges, one compass-star city.':regionById(b.settlement).desc)+'</p>'
      +'<p>Sanctuaries attuned: <b>'+bandCount()+' / 8</b> · Sigils: <b>'+sigilCount()+' / 8</b></p>';
  } else if(b.slotKind==='signature'){
    body='<p>The '+B6_SIGNATURE[b.settlement][0]+' — '+town+'’s signature building, kept by local folk and lit at dusk.</p>'
      +(b.settlement==='crosshaven'?'<p>The Guild Hall is enterable: the Sanctuary Warden and Ranger Bram keep their post inside.</p>':'');
  } else body='<p>'+b.label+'.</p>';
  openB5Modal(b.icon+' '+b.label,body,btns);
}
function talkBatch6(npc){
  var kind=npc.b6kind, sid=npc.b6ref.settlement;
  if(kind==='innkeeper'){ openTavernMenu(sid); return; }
  if(kind==='healer'){ openMedMenu(sid); return; }
  if(kind==='kinarikeeper'){ openKinariCentreMenu(sid); return; }
  if(kind==='guildclerk'){
    openB5Modal('Guild Clerk',
      '<p>“Guild Hall, Explorer. The Sanctuary Warden and Ranger Bram are inside — mind the long table. Keeper Lira holds court at the Compass Star Tavern, and the Chairman still keeps the Trials rolls at his outdoor desk, banners and all.”</p>'
      +'<p>“Coin work? Notice boards in every town. Residents idle at one sanctuary while another has free work slots? Move them — Band → Sanctuaries → Kinari tab, <b>Move to…</b>”</p>',
      [{label:'Thank you',fn:closeModals}]);
    return;
  }
  showDialogue(npc.name,'Fine roads, these.');
}
function nearestBatch6(range){
  if(!playerMesh||!window.__b6Interact) return null;
  var px=playerMesh.position.x,pz=playerMesh.position.z,best=null,bd=range;
  window.__b6Interact.forEach(function(it){
    if(b6Inside&&Math.hypot(it.x-b6Inside.ox,it.z-b6Inside.oz)>40) return;
    if(!b6Inside&&it.x>2000) return;
    var d=Math.hypot(it.x-px,it.z-pz);
    if(d<bd){ bd=d; best=it; }
  });
  if(!best) return null;
  return {kind:'b6',target:best,icon:best.icon,label:best.label(),sub:best.sub()};
}
function doBatch6Interact(it){
  if(!it) return;
  if(it.kind==='building'){
    if(it.ref.enter&&it.ref.interior) enterInterior(it.ref.interior);
    else openBuildingInfo(it.ref);
    return;
  }
  if(it.kind==='exit'){ exitInterior(); return; }
  if(it.kind==='stall'){
    if(it.ref.keeper&&!it.ref.keeper.away) toast(it.ref.keeper.name+': “'+(STALL_KEEPER_LINES[it.ref.kind]||'Welcome, Explorer.')+'”',3600);
    openShop(it.ref.kind,it.ref.settlement); return; }
  if(it.kind==='notice'){ openNoticeBoard(it.ref.settlement); return; }
  if(it.kind==='well'){
    player.hp=Math.min(player.maxHp,player.hp+5); tone(560,.15); updateHUD();
    toast('💧 Cool well water. +5 Health.',2400); return;
  }
  if(it.kind==='homebed'){ homeRest(); return; }
  if(it.kind==='homechest'){ openHomeStorage(); return; }
  if(it.kind==='homedisplay'){ openHomeDisplay(); return; }
}

/* ---------- move sanctuary residents between attuned sanctuaries ----------
   Phil (2026-12-11): spread residents so more can work at once.
   Rules, stated in the UI: destination must be Crosshaven or an
   attuned sanctuary with free capacity. A working Kinari's job is
   cancelled by the move (work slot freed, no reward, the day's
   started-job count is not refunded — same as Change). Recovery
   carries over. This is a relocation, NOT a transfer: the Codex
   transferred count is not incremented. */
var sanctMoveInstId=null;
function moveDestinations(fromId){
  var ids=['crosshaven'];
  REGIONS.forEach(function(r){ if(player.band&&player.band[r.id]) ids.push(r.id); });
  return ids.filter(function(id){ return id!==fromId; });
}
function moveSanctuaryResident(instId,destId,quiet){
  if(!player) return {ok:false,reason:'no player'};
  ensureSanctJobs(); ensureProgress();
  var inst=findInstance(instId);
  if(!inst) return {ok:false,reason:'no such Kinari'};
  if(inst.id===player.activeKinariId){ if(!quiet) toast(KINARI[inst.species].name+' travels with you — only sanctuary residents can be moved.'); return {ok:false,reason:'active companion'}; }
  var fromId=inst.homeRegion||draft.homeRegion;
  if(destId===fromId) return {ok:false,reason:'already there'};
  if(moveDestinations(fromId).indexOf(destId)<0){
    if(!quiet) toast(sanctLabel(destId)+' is not attuned yet — attune it in person before moving residents there.');
    return {ok:false,reason:'destination not attuned'};
  }
  if(residentsAt(destId).length>=sanctCapacity(destId)){
    if(!quiet) toast(sanctLabel(destId)+' is full ('+residentsAt(destId).length+' / '+sanctCapacity(destId)+' residents) — upgrade it or choose another sanctuary.');
    return {ok:false,reason:'destination full'};
  }
  var job=jobForInstance(inst.id), cancelledJob=null;
  if(job){
    cancelledJob=sanctJobDef(job.jobId).name;
    player.sanctuaryJobs=player.sanctuaryJobs.filter(function(j){ return j.id!==job.id; });
  }
  inst.homeRegion=destId;
  if(typeof syncResidentsListFromCollection==='function') syncResidentsListFromCollection();
  if(typeof syncResidents==='function') syncResidents();
  bumpStat('sanctuaryMoves',1);
  saveGame(false); updateHUD();
  if(!quiet){
    tone(720,.2);
    toast('⛩ '+KINARI[inst.species].name+' moves from '+sanctLabel(fromId)+' to '+sanctLabel(destId)
      +' ('+residentsAt(destId).length+' / '+sanctCapacity(destId)+' residents, '
      +(sanctSlots(destId)-jobsAtSanctuary(destId).length)+' free work slots).'
      +(cancelledJob?' Its '+cancelledJob+' job was cancelled and the slot freed.':'')
      +(kinariRecovering(inst)?' Recovery carries over.':''),5600);
  }
  return {ok:true,from:fromId,to:destId,cancelledJob:cancelledJob,
    destResidents:residentsAt(destId).length,destCapacity:sanctCapacity(destId),
    destFreeSlots:sanctSlots(destId)-jobsAtSanctuary(destId).length,
    fromFreeSlots:sanctSlots(fromId)-jobsAtSanctuary(fromId).length};
}
function moveAllIdleResidents(fromId,destId){
  var idle=residentsAt(fromId).filter(function(inst){ return !jobForInstance(inst.id); });
  var moved=0, refused=0;
  idle.forEach(function(inst){
    var res=moveSanctuaryResident(inst.id,destId,true);
    if(res.ok) moved++; else refused++;
  });
  if(moved) toast('⛩ Moved '+moved+' idle resident'+(moved===1?'':'s')+' to '+sanctLabel(destId)
    +' ('+residentsAt(destId).length+' / '+sanctCapacity(destId)+').'
    +(refused?' '+refused+' stayed — destination full.':''),5200);
  else toast('No idle residents could move to '+sanctLabel(destId)+' — '+(idle.length?'it is full.':'none are idle here.'),4200);
  saveGame(false); updateHUD();
  return {moved:moved,refused:refused};
}
function sanctMoveHTML(inst,fromId){
  var dests=moveDestinations(fromId);
  var job=jobForInstance(inst.id);
  var html='<div class="job-picker"><p class="sr-status" style="color:#d7e4d7">Move '+KINARI[inst.species].name+' to another attuned sanctuary so more residents can work at once.'
    +(job?' <b>Its current job will be cancelled</b> and the slot freed (no reward; today’s started-job count stays used).':'')
    +(kinariRecovering(inst)?' Recovery carries over.':'')
    +' Relocation is not a transfer — the Codex transferred count does not change.</p>';
  if(!dests.length) html+='<p class="sr-status" style="color:var(--muted)">No other attuned sanctuary yet — attune another region (Crosshaven is always open) and residents can spread out.</p>';
  dests.forEach(function(destId){
    var res=residentsAt(destId).length, cap=sanctCapacity(destId);
    var free=sanctSlots(destId)-jobsAtSanctuary(destId).length;
    html+='<button type="button" class="btn" data-sanct-move="'+destId+'" data-sanct-move-inst="'+inst.id+'"'+(res>=cap?' disabled':'')+'>'
      +'<b>⛩ '+sanctLabel(destId)+'</b><span>Residents '+res+' / '+cap+' · '+free+' free work slot'+(free===1?'':'s')+(res>=cap?' · FULL':'')+'</span></button>';
  });
  html+='</div>';
  return html;
}

/* ---------- Batch 6 test hooks ---------- */
/* ---------- V2.4.0 audits ---------- */
window.__townAudit=function(){
  var towns={};
  allTownPlans().forEach(function(plan){
    var sid=plan.sid;
    var bs=b6Buildings.filter(function(b){return b.settlement===sid;});
    var stalls=b6StallPts.filter(function(x){return x.settlement===sid;});
    var minRoad=1e9,minRoadLine=1e9,wet=0,overlaps=0,pairs=[];
    bs.forEach(function(b){
      minRoad=Math.min(minRoad,distToRoad(b.x,b.z));
      minRoadLine=Math.min(minRoadLine,distToRoadLine(b.x,b.z));
      if(isWet(b.x,b.z,1.5)) wet++;
    });
    for(var i=0;i<bs.length;i++)for(var j=i+1;j<bs.length;j++){
      var d=Math.hypot(bs[i].x-bs[j].x,bs[i].z-bs[j].z);
      if(d<8.6){ overlaps++; pairs.push(bs[i].slotKind+'/'+bs[j].slotKind+'@'+d.toFixed(1)); }
    }
    stalls.forEach(function(st){
      minRoad=Math.min(minRoad,distToRoad(st.x,st.z));
      if(isWet(st.x,st.z,1)) wet++;
      bs.forEach(function(b){ if(Math.hypot(st.x-b.x,st.z-b.z)<6.4) overlaps++; });
    });
    var board=b6BoardPts.filter(function(x){return x.settlement===sid;})[0];
    towns[sid]={square:[Math.round(plan.cx),Math.round(plan.cz)],
      axisDeg:Math.round(plan.angle*180/Math.PI),mirror:plan.mirror,
      planViol:plan.viol,planScore:Math.round(plan.score),paths:plan.paths||null,
      buildings:bs.map(function(b){return {kind:b.slotKind,x:Math.round(b.x),z:Math.round(b.z),
        road:+distToRoad(b.x,b.z).toFixed(1),wet:isWet(b.x,b.z,1.5),
        doorClear:colliderClear(b.doorX,b.doorZ,0.38)};}),
      stalls:stalls.length,board:!!board,
      minRoad:+minRoad.toFixed(1),minRoadLine:+minRoadLine.toFixed(1),
      wet:wet,overlaps:overlaps,pairs:pairs};
  });
  return towns;
};
window.__collisionAudit=function(){
  var byKind={},byType={circle:0,seg:0,obb:0};
  colliders.forEach(function(c){
    byKind[c.kind||'other']=(byKind[c.kind||'other']||0)+1;
    byType[c.seg?'seg':c.obb?'obb':'circle']++;
  });
  var doorsBad=b6Buildings.filter(function(b){return !colliderClear(b.doorX,b.doorZ,0.38);})
    .map(function(b){return b.settlement+'-'+b.slotKind;});
  return {total:colliders.length,byKind:byKind,byType:byType,doorsBlocked:doorsBad,
    spawnClear:colliderClear(SPAWN.x,SPAWN.z,0.4),
    sanctuaryLandings:['crosshaven'].concat(REGIONS.map(function(r){return r.id;})).map(function(id){
      var x=id==='crosshaven'?0:regionById(id).x, z=id==='crosshaven'?16:regionById(id).z+14;
      var cs=clearSpot(x,z,0.4);
      return {id:id,clear:colliderClear(cs[0],cs[1],0.4)&&!isWet(cs[0],cs[1],0.5),moved:Math.round(Math.hypot(cs[0]-x,cs[1]-z))};
    })};
};
window.__riverAudit=function(){
  var samples=[];
  for(var i=0;i<STREAM_PTS.length-1;i++){
    var a=STREAM_PTS[i],b=STREAM_PTS[i+1];
    [0,0.25,0.5,0.75].forEach(function(f){
      var x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;
      var dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),nx=-dz/l,nz=dx/l;
      // width at waterline y=0.06: scan offsets
      var half=0;
      for(var o=0;o<=9;o+=0.4){ if(groundY(x+nx*o,z+nz*o)<0.06) half=o; }
      samples.push({x:Math.round(x),z:Math.round(z),bed:+groundY(x,z).toFixed(2),
        depth:+(0.06-groundY(x,z)).toFixed(2),width:+(half*2).toFixed(1),
        bank7:+groundY(x+nx*7,z+nz*7).toFixed(2)});
    });
  }
  var end=STREAM_PTS[STREAM_PTS.length-1];
  samples.push({x:end[0],z:end[1],bed:+groundY(end[0],end[1]).toFixed(2),depth:+(0.06-groundY(end[0],end[1])).toFixed(2)});
  var inChannel={trees:0,rocks:0,gather:0,fences:0};
  function chan(x,z){ var d=1e9; for(var i=0;i<STREAM_PTS.length-1;i++)
    d=Math.min(d,distToSeg(x,z,STREAM_PTS[i][0],STREAM_PTS[i][1],STREAM_PTS[i+1][0],STREAM_PTS[i+1][1]));
    return d<5.2; }
  (window.__treePts||[]).forEach(function(p){if(chan(p[0],p[1]))inChannel.trees++;});
  (window.__rockPts||[]).forEach(function(p){if(chan(p[0],p[1]))inChannel.rocks++;});
  gatherNodes.forEach(function(n){if(chan(n.x,n.z))inChannel.gather++;});
  (window.__fencePts||[]).forEach(function(p){if(chan(p[0],p[1]))inChannel.fences++;});
  return {waterY:0.06,fordBed:+groundY(-236,16).toFixed(2),samples:samples,inChannel:inChannel};
};

window.__scatterAudit=function(){
  // Phil: no trees/rocks/bushes/scatter on roads, paths, market
  // squares, paving, bridges, building plots or sanctuary floors.
  function zoneCounts(pts){
    var c={n:pts.length,townPlan:0,road:0,bridge:0,sanctuary:0,channel:0,wet:0};
    pts.forEach(function(p){
      var x=p[0],z=p[1];
      if(inTownPlan(x,z,0)) c.townPlan++;
      if(distToRoad(x,z)<3.6) c.road++;
      var rr=Math.hypot(x,z);
      if(rr>126&&rr<228&&distToRoad(x,z)<4.4) c.bridge++;
      if(Math.hypot(x,z)<7) c.sanctuary++;
      REGIONS.forEach(function(r){ if(Math.hypot(x-r.x,z-r.z)<6.2) c.sanctuary++; });
      var d=1e9; for(var i=0;i<STREAM_PTS.length-1;i++)
        d=Math.min(d,distToSeg(x,z,STREAM_PTS[i][0],STREAM_PTS[i][1],STREAM_PTS[i+1][0],STREAM_PTS[i+1][1]));
      if(d<5.2) c.channel++;
      if(isWet(x,z,1)) c.wet++;
    });
    return c;
  }
  return {
    trees:zoneCounts(window.__treePts||[]),
    rocks:zoneCounts(window.__rockPts||[]),
    bushes:zoneCounts(window.__bushPts||[]),
    grass:zoneCounts(window.__grassPts||[]),
    flowers:zoneCounts(window.__flowerPts||[]),
    ferns:zoneCounts(window.__fernPts||[]),
    detail:zoneCounts(window.__detailPts||[]),
    props:zoneCounts(window.__propPts||[]),
    gather:zoneCounts(gatherNodes.map(function(n){return [n.x,n.z];})),
    fences:zoneCounts(window.__fencePts||[])
  };
};
window.__testInteriors=function(opts){
  opts=opts||{};
  var kinds={};
  b6Buildings.forEach(function(b){ kinds[b.kind]=(kinds[b.kind]||0)+1; });
  var res={ok:true,buildings:b6Buildings.length,kinds:kinds,
    interiors:Object.keys(b6Interiors).length,
    stalls:b6StallPts.length,boards:b6BoardPts.length,
    wetBuildings:b6Buildings.filter(function(b){ return isWet(b.x,b.z,1); }).length,
    npcsInside:npcs.filter(function(n){ return n.b6Inside; }).map(function(n){ return n.name; })};
  if(opts.enter){
    var interior=b6Interiors[opts.enter];
    if(!interior){ res.ok=false; res.reason='no interior '+opts.enter; return res; }
    playerMesh.position.set(interior.building.doorX,standY(interior.building.doorX,interior.building.doorZ),interior.building.doorZ);
    moveTarget=null;
    var ctx=contextAction();
    res.ctxKind=ctx.kind; res.ctxLabel=ctx.label;
    doContextInteract();
    res.inside=!!b6Inside&&b6Inside.id===opts.enter;
    res.playerInRoom=Math.abs(playerMesh.position.x-interior.ox)<B6_ROOM_W/2&&Math.abs(playerMesh.position.z-interior.oz)<B6_ROOM_D/2;
    res.companionInRoom=Math.abs(kinariMesh.position.x-interior.ox)<B6_ROOM_W/2+2;
    res.areaName=currentAreaName();
    res.savePos=b6SavePos();
    if(!opts.keepInside){
      playerMesh.position.set(interior.exitX,0,interior.exitZ);
      var ctx2=contextAction(); res.exitCtx=ctx2.kind+'/'+ctx2.label;
      doContextInteract();
      res.exited=!b6Inside;
      res.backAtDoor=Math.hypot(playerMesh.position.x-interior.building.doorX,playerMesh.position.z-interior.building.doorZ)<1.5;
    }
    res.ok=res.ok&&res.inside&&res.playerInRoom&&(opts.keepInside||(res.exited&&res.backAtDoor));
  }
  res.ok=res.ok&&res.buildings>=60&&res.interiors>=25&&res.stalls===36&&res.boards===9&&res.wetBuildings===0;
  return res;
};
window.__testHome=function(opts){
  opts=opts||{};
  var home=b6Interiors['crosshaven-home'];
  if(!home) return {ok:false,reason:'no home'};
  enterInterior(home);
  player.hp=Math.max(1,player.maxHp-40);
  var dayBefore=player.gameDay||1;
  openHomeStorage();
  var storageShown=byId('b5Modal').classList.contains('open');
  closeModals();
  player.wood+=2;
  b6().storage.wood=(b6().storage.wood||0)+1; player.wood-=1;
  homeRest();
  var res={ok:player.hp===player.maxHp&&timeHours===7,storageShown:storageShown,
    hp:player.hp,maxHp:player.maxHp,timeHours:timeHours,day:player.gameDay,dayBefore:dayBefore,
    storedWood:b6().storage.wood,homeRests:b6().homeRests,inside:!!b6Inside};
  if(opts.keepOpen){ openHomeDisplay(); }
  if(!opts.keepInside) exitInterior();
  res.exited=!b6Inside;
  return res;
};
window.__testNoticeBoard=function(opts){
  opts=opts||{};
  var sid=opts.settlement||'crosshaven';
  var job=noticeJobPool(sid).filter(function(j){ return j.kind===(opts.kind||'shades'); })[0];
  player.gold=Math.max(player.gold,50);
  var goldBefore=player.gold;
  acceptNoticeJob(sid,job.id); closeModals();
  if(job.kind==='shades') player.kills+=job.need;
  else if(job.kind==='crop') player.items[job.crop.id]=(player.items[job.crop.id]||0)+job.need;
  else if(job.kind==='timber'){ player.gathered.wood+=job.need; player.wood+=job.need; }
  else if(job.kind==='scan'){ for(var i=0;i<job.need;i++) player.codex['__testscan'+Date.now()+'_'+i]='scanned'; }
  var p=noticeProgress(job);
  var questEntry=batch6QuestDefs().filter(function(q){ return q.id==='notice:'+job.id; })[0];
  var claimed=claimNoticeJob(sid,job.id); closeModals();
  return {ok:claimed&&player.gold===goldBefore+job.pay&&!!questEntry,
    job:job.title,progress:p,goldDelta:player.gold-goldBefore,pay:job.pay,
    state:noticeJobState(sid,job),questListed:!!questEntry};
};
window.__testTavern=function(opts){
  opts=opts||{};
  var sid=opts.settlement||'crosshaven';
  player.gold=Math.max(player.gold,100);
  var goldBefore=player.gold, maxHpBefore=player.maxHp-((b6Buff('emberAle')||{}).maxHpBonus||0);
  player.hp=Math.max(1,player.maxHp-30);
  var bought=buyDrink('emberAle',sid); closeModals();
  var buff=b6Buff('emberAle');
  var pill=byId('buffPill');
  var res={ok:bought&&!!buff&&player.maxHp===maxHpBefore+20,
    goldDelta:player.gold-goldBefore,maxHpBefore:maxHpBefore,maxHpAfter:player.maxHp,
    hp:player.hp,buffMinsLeft:buff?Math.round((buff.expiresAt-Date.now())/60000):0,
    pillShown:pill?pill.style.display!=='none':false,pillText:pill?pill.textContent:''};
  if(opts.expire){
    player.batch6.buffs.emberAle.expiresAt=Date.now()-1000;
    b6PruneBuffs();
    res.expired=!b6Buff('emberAle')&&player.maxHp===maxHpBefore;
    res.maxHpAfterExpiry=player.maxHp;
    res.ok=res.ok&&res.expired;
  }
  if(opts.open){ openTavernMenu(sid); res.menuOpen=byId('b5Modal').classList.contains('open');
    res.buttons=byId('b5Btns').querySelectorAll('button').length; if(!opts.keepOpen) closeModals(); }
  return res;
};
window.__testShops=function(opts){
  opts=opts||{};
  player.gold=Math.max(player.gold,300);
  var goldBefore=player.gold, salveBefore=player.items.healingSalve||0;
  openShop('food','crosshaven');
  var foodOpen=byId('b5Modal').classList.contains('open');
  shopBuyItem('healingSalve',22,null);
  openShop('resource','crosshaven');
  player.wood+=3; var woodBefore=player.wood;
  /* sell-all-wood path, same arithmetic as the button */
  player.wood=0; player.gold+=woodBefore*2;
  openShop('gear','crosshaven');
  var gearButtons=byId('b5Btns').querySelectorAll('button').length;
  if(!opts.keepOpen) closeModals();
  return {ok:foodOpen&&(player.items.healingSalve||0)===salveBefore+1&&gearButtons>5,
    goldDelta:player.gold-goldBefore,salve:player.items.healingSalve,gearButtons:gearButtons,
    stalls:b6StallPts.length,stallKinds:['food','gear','crafting','resource'].map(function(k){
      return b6StallPts.filter(function(s){ return s.kind===k; }).length; })};
};
window.__testSanctuaryMove=function(opts){
  opts=opts||{};
  ensureCollection(); ensureProgress(); ensureSanctJobs();
  var home=draft.homeRegion;
  var dest=opts.dest||(home==='azure'?'greenhollow':'azure');
  player.band[home]=true; player.band[dest]=true;
  /* ensure a resident at home (not the active companion) */
  var resident=getCollection().filter(function(i){ return i.id!==player.activeKinariId&&(i.homeRegion||home)===home; })[0];
  if(!resident){
    resident=makeKinariInstance(regionById(home).kinari,{homeRegion:home,originRegion:home});
    player.collection.push(resident);
  }
  if(typeof syncResidentsListFromCollection==='function') syncResidentsListFromCollection();
  /* put it to work so the move must free the slot */
  player.jobsToday=0;
  var assigned=assignSanctJob(home,resident.id,'garden');
  var jobsBefore=jobsAtSanctuary(home).length;
  var dexTransferredBefore=(player.batch5&&player.batch5.dex&&player.batch5.dex.transferred[resident.species])||0;
  var moved=moveSanctuaryResident(resident.id,dest,true);
  var jobsAfter=jobsAtSanctuary(home).length;
  var dexTransferredAfter=(player.batch5&&player.batch5.dex&&player.batch5.dex.transferred[resident.species])||0;
  /* capacity refusal: fill Crosshaven to capacity with temporary residents */
  var fillers=[];
  while(residentsAt('crosshaven').length<sanctCapacity('crosshaven')){
    var f=makeKinariInstance(regionById(home).kinari,{homeRegion:'crosshaven',originRegion:home});
    player.collection.push(f); fillers.push(f.id);
  }
  var refused=moveSanctuaryResident(resident.id,'crosshaven',true);
  player.collection=player.collection.filter(function(i){ return fillers.indexOf(i.id)<0; });
  if(typeof syncResidentsListFromCollection==='function') syncResidentsListFromCollection();
  if(typeof syncResidents==='function') syncResidents();
  /* UI: Kinari tab shows Move to… for residents */
  sanctDetailId=dest; sanctDetailTab='kinari'; sanctMoveInstId=resident.id;
  renderSanctuaryDetail();
  var detail=byId('bmSanctDetail');
  var moveButtons=detail?detail.querySelectorAll('[data-sanct-move]').length:0;
  var bulkButtons=detail?detail.querySelectorAll('[data-sanct-move-all]').length:0;
  sanctMoveInstId=null; sanctDetailId=null;
  saveGame(false);
  var saved=JSON.parse(localStorage.getItem('echoes-of-unity-save-v2'));
  var savedInst=(saved.player.collection||[]).filter(function(i){ return i.id===resident.id; })[0];
  return {ok:assigned&&moved.ok&&jobsAfter===jobsBefore-1&&!refused.ok&&refused.reason==='destination full'
      &&dexTransferredAfter===dexTransferredBefore&&moveButtons>0&&savedInst&&savedInst.homeRegion===dest,
    assigned:assigned,jobsBefore:jobsBefore,jobsAfter:jobsAfter,moved:moved,refused:refused,
    dexTransferredBefore:dexTransferredBefore,dexTransferredAfter:dexTransferredAfter,
    moveButtons:moveButtons,bulkButtons:bulkButtons,savedHome:savedInst?savedInst.homeRegion:null,
    residentNowAt:resident.homeRegion};
};
