/* ============================================================
   Echoes of Unity — Meshy flight docks + balloon flights
   (V2.6.38) (loaded after ports-v4.js)

   Phil approved the dock design + Meshy model 2026-12-16
   ("I like it, get it in the game") and asked for the lamp to
   actually light at dark. His playtest of live V2.6.35
   (2026-12-17) set this build's three parts:

   A. The old flight-point props are gone (world.js no longer
      builds the procedural roost or the Crosshaven skyship,
      and ports-v4 never swaps a roost exterior in) — this
      dock is the flight point's only structure.
   B. SCALE, Phil's numbers: the dock is THREE TIMES the
      V2.6.35 placement (S 1.85 -> 5.55: deck top ~3.68 m,
      deck ~7.7 m wide, footprint ~7.7 x 10.6 m) and the
      balloon THREE TIMES (BALLOON_S 3.5 -> 10.5: ~20 m tall,
      envelope ~12.3 m across, basket internal ~5.8 x 5.6 m —
      keeper + player + Kinari stand in it with room to spare
      and heads well clear of the burner frame ~4.2 m above
      the basket floor). Placement now searches a few
      nudge/rotation candidates per site and keeps the first
      that is dry, gentle and clear of colliders; whatever it
      had to adjust is recorded on the dock record and shown
      by __dockAudit (never a silent shrink).
      V3.2.15 addendum: the balloon's gondola basket read far
      too big in Phil's V3.2.14 playtest (outer ~6.6 x 6.3 m,
      rim ~3.2 m above its floor — occupants stood in a wicker
      room). installBalloon now shrinks the basket band of the
      merged GLB geometry per install (see shrinkBasket), the
      animated burner cones sit on the modelled flame instead
      of below it (see setBurnVisual), and the Kinari slot and
      basket collider follow the new size. The envelope, dock
      and all flight procedure are unchanged.
      Orientation also changed: the stairs now face TOWARD
      the roost/approach point (V2.6.35 faced them away,
      which only worked at the small footprint).
   C. THE FLIGHT PROCEDURE (Phil's spec, 2026-12-16):
      talk to a keeper to register a place; with >= 2 places
      registered, any keeper flies you to another for
      12 coins. On payment the DESTINATION dock's balloon is
      removed; movement locks (camera + menus stay free);
      player, active Kinari and the keeper hop into the
      basket; the balloon makes a real visible journey at
      the duration the flight card advertises
      (journeySeconds); the keeper works the burner — arm up
      on the control, flame bursts with glow inside the
      envelope mouth and light spill, bursting to climb and
      in short correcting bursts to hold altitude, off to
      descend with a flare before touchdown. On landing all
      three hop out before control returns; a balloon spawns
      back at the ORIGIN dock; and the keeper rotation
      mirrors it — the keeper who flew you takes the
      destination post, the destination's keeper takes the
      origin post. Every dock always has exactly one balloon
      and exactly one keeper. Express flights keep the old
      instant teleport; if the balloon system is ever
      unavailable, standard flights fall back to the old
      scenic glide (world.js openFlightUI).

   Lantern: an emissive glow + halo at every dock, driven by
   the same sun-elevation clock as the world's street lamps,
   plus ONE real PointLight assigned to the dock nearest the
   player (the game's pooled-lamp philosophy). During a
   flight that same light is borrowed by the burner.

   Walkability: world.js deckY() consults window.__dockDeckY —
   the stair strip is a position ramp (the bridge pattern)
   fitted to the model's real staircase (V2.6.48), the deck
   top is height-gated outside the stair corridor, and
   fence-style segments ring the base at ground level
   (V2.6.48), so the stone base cannot be entered through
   its sides.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;

var S = 5.55;                        // dock placement scale (V2.6.35: 1.85, x3 per Phil)
var DECK_LIFT = (0.583 + 0.080) * S; // model base -> deck top = 3.68 m
var DECK_HW = 0.698 * S;             // deck half width  (x)  = 3.87 m
var DECK_BACK = -0.952 * S;          // deck back edge   (z)  = -5.28 m
/* V2.6.48: STAIR_TOP replaces the old DECK_FRONT (0.530*S = 2.94 m).
   The V2.6.35 constants assumed the staircase topped out 2.94 m in
   front of the dock centre; the V2.6.48 solidity audit measured the
   placed model and found the treads climb the whole front of the
   podium — 8 treads, ~0.44 m rise each — reaching the deck plateau
   at lz = 1.00-1.25 m across the full width. The old short, steep
   ramp (slope 1.57 over 2.34 m) left the player floating up to
   1.77 m above the visible treads and put the deck seam halfway
   up the staircase. */
var STAIR_TOP = 0.198 * S;           // stair top / plateau front edge (z) = 1.10 m (measured)
var STAIR_END = 0.952 * S;           // stair foot       (z)  =  5.28 m
var STAIR_HW = 0.46 * S;             // stair half width       =  2.55 m
var RAMP_FOOT_LIFT = 0.15;           // ramp meets the ground 0.15 m above baseY (fitted to the first tread)
var BALLOON_S = 10.5;                // balloon scale (V2.6.35: 3.5, x3 per Phil)
var BASKET_DROP = 0.952 * BALLOON_S; // model centre -> basket floor = 10.0 m
var BASKET_LOCAL = [0, -1.44];       // basket centre on the deck (V2.6.35 local x3)
var KEEPER_LOCAL = [-3.10, 0.60];    // keeper post on the deck — V3.2.15: moved from
                                     // [2.85, -4.05] (behind the basket, at the deck's back
                                     // edge) to the TOP OF THE STAIRS (Phil, 2026-12-26):
                                     // on the plateau just left of the stair lane
                                     // (lane |lx| <= 2.55, plateau lz < 1.10, deck
                                     // |lx| <= 3.87), clear of the lantern post at
                                     // (+3.22, +0.67) and of the basket (3.7 m away).
                                     // The guide is the first person met on climbing
                                     // the stairs; installDock, the keeper collider,
                                     // swapKeepers and the hop-out all read this one
                                     // post via d.keeperWorld, so every dock moves.
var BURNER_LOCAL_Y = -0.55 * BALLOON_S; // burner height in balloon-group space
/* V3.2.15: base of the burner's MODELLED flame in balloon-group
   space, measured from the shipped GLB (the flame is a thin
   teardrop on the axis, local y -0.41..-0.245, max radius
   ~0.041 local = 0.43 m, sitting on the burner nozzle above the
   burner block). The animated FX cones are seated on this line
   (see setBurnVisual) — they used to be centred near
   BURNER_LOCAL_Y and hung below the modelled flame. */
var FLAME_BASE_Y = -0.41 * BALLOON_S;
var FARE = 12;

var MODELS = {
  dock:    { parts:['assets/models/flight-dock-v2635.glb.b64.part1',
                    'assets/models/flight-dock-v2635.glb.b64.part2'],
             label:'Meshy Flight Dock (V2.6.35)' },
  balloon: { parts:['assets/models/flight-balloon-v2635.glb.b64.part1',
                    'assets/models/flight-balloon-v2635.glb.b64.part2'],
             label:'Meshy Balloon v2, graded texture (V2.6.35)' }
};
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['flight-dock'] = { parts:MODELS.dock.parts, label:MODELS.dock.label };
  EoUAssets.manifest['flight-balloon'] = { parts:MODELS.balloon.parts, label:MODELS.balloon.label };
}

var templates = {}, loadFailed = {};
function startLoad(key, manifestName){
  var done = function(res){
    if(res && res.source==='glb' && res.group){ templates[key]=res.group; }
    else loadFailed[key]=true;
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load(manifestName, function(){ return new THREE.Group(); })
      .then(done).catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB(MODELS[key].parts)
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}

/* ---------- geometry helpers (dock local frame, metres) ---------- */
function l2w(d, lx, lz){
  var c=Math.cos(d.ry), s=Math.sin(d.ry);
  return [d.cx + lx*c + lz*s, d.cz - lx*s + lz*c];
}
function w2l(d, x, z){
  var c=Math.cos(d.ry), s=Math.sin(d.ry), dx=x-d.cx, dz=z-d.cz;
  return [dx*c - dz*s, dx*s + dz*c];
}
function slotWorld(bx, bz, yaw, lx, lz){
  var c=Math.cos(yaw), s=Math.sin(yaw);
  return [bx + lx*c + lz*s, bz - lx*s + lz*c];
}
function clamp01(v){ return Math.max(0, Math.min(1, v)); }
function smooth01(v){ v=clamp01(v); return v*v*(3-2*v); }
function lerp(a, b, t){ return a + (b-a)*t; }
function angLerp(a, b, t){
  var d=(b-a)%(Math.PI*2);
  if(d>Math.PI) d-=Math.PI*2; if(d<-Math.PI) d+=Math.PI*2;
  return a + d*t;
}

/* ---------- dock records + deck height ---------- */
var docks = [];   // installed dock records
function dockByFlightId(id){
  for(var i=0;i<docks.length;i++) if(docks[i].flightId===id) return docks[i];
  return null;
}
window.__dockDeckY = function(x, z){
  var best = -Infinity;
  for(var i=0;i<docks.length;i++){
    var d=docks[i], l=w2l(d, x, z), lx=l[0], lz=l[1];
    if(Math.abs(lx)<=STAIR_HW && lz>=STAIR_TOP && lz<=STAIR_END){
      // stair ramp, fitted to the model's real staircase (V2.6.48):
      // deck top at STAIR_TOP, where the treads reach the plateau,
      // down to just above the base ground at the foot. The drop is
      // eased (steepest over the main flight, flattening onto the
      // ground at the foot) so the line threads the measured tread
      // centres — a straight slope floats up to ~0.34 m over the
      // upper treads; the eased profile stays within ~0.15 m of
      // the tread tops over the upper flight and ~0.36 m at the
      // second tread's lower edge, where any smooth profile has
      // to cut across the riser.
      // No height gate — the ramp is the ground truth for the
      // corridor at every step size.
      var t=(lz-STAIR_TOP)/(STAIR_END-STAIR_TOP);
      var drop=1-Math.pow(1-t, 1.35);
      var y=d.deckTopY - (d.deckTopY - (d.baseY + RAMP_FOOT_LIFT))*drop;
      if(y>best) best=y;
    }
    if(Math.abs(lx)<=DECK_HW && lz>=DECK_BACK && lz<STAIR_TOP){
      if(Math.abs(lx)<=STAIR_HW){
        // the deck lane behind the stair top: continuous with the
        // ramp, so NO height gate. The pre-V2.6.48 gate (player y
        // within 0.65 m of deckTopY) dropped anyone whose per-frame
        // step up the ramp outran it — sprinting at the 0.05 s dt
        // clamp steps 0.55 m (0.86 m of rise on the old ramp),
        // a ground mount 0.91 m — through the deck at the seam,
        // back to the ground inside the podium (Phil's playtest
        // report, 2026-12-18).
        if(d.deckTopY>best) best=d.deckTopY;
      } else {
        // deck top away from the corridor, height-gated so the
        // stone base cannot be entered through its sides.
        var py=(typeof playerMesh!=='undefined' && playerMesh) ? playerMesh.position.y : null;
        if(py===null || Math.abs(py-d.deckTopY)<=0.65){
          if(d.deckTopY>best) best=d.deckTopY;
        }
      }
    }
  }
  return best;
};

/* ---------- lantern glow ---------- */
var haloTex = null;
function makeHaloTex(){
  var cv=document.createElement('canvas'); cv.width=cv.height=128;
  var ctx=cv.getContext('2d');
  var gr=ctx.createRadialGradient(64,64,2,64,64,64);
  gr.addColorStop(0,'rgba(255,205,120,0.85)');
  gr.addColorStop(0.35,'rgba(255,170,80,0.35)');
  gr.addColorStop(1,'rgba(255,150,60,0)');
  ctx.fillStyle=gr; ctx.fillRect(0,0,128,128);
  var t=new THREE.CanvasTexture(cv); return t;
}
var lampLight = null;   // the one assigned real PointLight
function ensureLampLight(){
  if(lampLight || typeof scene==='undefined') return;
  lampLight = new THREE.PointLight(0xffc37a, 0, 17, 1.7);
  lampLight.userData.dockLamp = true;
  scene.add(lampLight);
}
function smoothstep(a,b,x){ var t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); }
function lampGlowNow(){
  if(typeof timeHours==='undefined') return 0;
  var t=timeHours;
  var sunAng=((t-6.5)/12.5)*Math.PI;
  var elev=Math.sin(sunAng);
  var nightF=smoothstep(0.10,-0.34,elev);
  var duskF=Math.max(0,1-Math.abs(elev)/0.42);
  return Math.max(nightF, duskF*0.55);   // same lampGlow as updateDayNight
}
function tickLamp(){
  ensureLampLight();
  var glow=lampGlowNow();
  var px=null, pz=null;
  if(typeof playerMesh!=='undefined' && playerMesh){ px=playerMesh.position.x; pz=playerMesh.position.z; }
  var nearest=null, nd=1e18;
  for(var i=0;i<docks.length;i++){
    var d=docks[i];
    if(d.glowMat) d.glowMat.opacity = glow*0.95;
    if(d.haloMat) d.haloMat.opacity = glow*0.5;
    if(px!==null){
      var dd=(d.lampWorld[0]-px)*(d.lampWorld[0]-px)+(d.lampWorld[2]-pz)*(d.lampWorld[2]-pz);
      if(dd<nd){ nd=dd; nearest=d; }
    }
    if(d.balloon && d.balloonState==='moored'){
      d.balloon.rotation.z = Math.sin(Date.now()*0.00045 + i*1.7)*0.012;
      d.balloon.rotation.x = Math.cos(Date.now()*0.00038 + i*2.3)*0.009;
    }
  }
  if(lampLight && !flight){
    // in flight the burner borrows this light (flightTick drives it)
    if(nearest && glow>0.02 && nd<1600){
      lampLight.position.set(nearest.lampWorld[0], nearest.lampWorld[1], nearest.lampWorld[2]);
      lampLight.intensity = glow*1.9;
      lampLight.userData.dockId = nearest.flightId;
    } else {
      lampLight.intensity = 0;
      lampLight.userData.dockId = null;
    }
    lampLight.userData.glow = glow;
  }
}

/* ---------- placement: find a dry, gentle, clear spot ----------
   Candidates vary the nudge along the keeper's away-axis and
   the rotation around the base orientation (stairs facing the
   roost). Each is scored: wet footprint corners cost most,
   then collider conflicts, then ground slope, then deviation
   from the preferred nudge/rotation. The chosen record keeps
   its score breakdown — adjustments are reported, not hidden. */
function footprintCheck(cx, cz, ry, selfFlightId){
  var probe={cx:cx, cz:cz, ry:ry};
  var corners=[[DECK_HW, DECK_BACK],[-DECK_HW, DECK_BACK],[DECK_HW, STAIR_END],[-DECK_HW, STAIR_END],[0,0]];
  var wet=0, gmin=1e18, gmax=-1e18;
  corners.forEach(function(o){
    var w=l2w(probe, o[0], o[1]);
    var gy=(typeof groundY==='function') ? groundY(w[0], w[1]) : 0;
    if(gy<gmin) gmin=gy; if(gy>gmax) gmax=gy;
    if(typeof isWet==='function' && isWet(w[0], w[1], 0.4)) wet++;
  });
  var conflicts=0;
  if(typeof colliders!=='undefined'){
    for(var i=0;i<colliders.length;i++){
      var c=colliders[i];
      if(c.kind==='flightkeeper' && c.flightId===selfFlightId) continue;
      if(c.kind==='dockprop' || c.kind==='dockballoon' || c.kind==='dockbase') continue;
      var l=w2l(probe, c.x, c.z);
      if(Math.abs(l[0])<=DECK_HW+0.4 && l[1]>=DECK_BACK-0.4 && l[1]<=STAIR_END+0.4) conflicts++;
    }
  }
  return { wet:wet, slope:gmax-gmin, conflicts:conflicts, gmin:gmin };
}
function choosePlacement(f, npc){
  var avx=npc.x-f.x, avz=npc.z-f.z;
  var al=Math.hypot(avx, avz)||1; avx/=al; avz/=al;
  var baseRy=Math.atan2(-avx, -avz);   // local +z (stairs) faces the roost
  var nudges=[2.75, 4.25, 1.25, 5.75, 0.25];
  var rots=[0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9];
  var best=null;
  for(var ni=0; ni<nudges.length; ni++){
    for(var ri=0; ri<rots.length; ri++){
      if(ni>0 && ri>0 && best && best.score<=2) break;
      var raw=[npc.x+avx*nudges[ni], npc.z+avz*nudges[ni]];
      var c=(typeof b4Dry==='function') ? b4Dry(raw[0], raw[1]) : raw;
      var ry=baseRy+rots[ri];
      var chk=footprintCheck(c[0], c[1], ry, npc.flightId);
      var score=chk.wet*100 + chk.conflicts*10 + chk.slope*4
              + Math.abs(nudges[ni]-2.75)*0.8 + Math.abs(rots[ri])*2;
      if(!best || score<best.score){
        best={ cx:c[0], cz:c[1], ry:ry, nudge:nudges[ni], rot:rots[ri],
               wet:chk.wet, slope:chk.slope, conflicts:chk.conflicts,
               gmin:chk.gmin, score:score };
      }
      if(best.score<=0.01) return best;
    }
    if(best && best.score<=2) break;
  }
  return best;
}

/* ---------- install ---------- */
function installDock(npc){
  var f=null;
  (window.__b4Flights||[]).forEach(function(ff){ if(ff.id===npc.flightId) f=ff; });
  if(!f) return false;
  var pl=choosePlacement(f, npc);
  var baseY=pl.gmin-0.12;
  var deckTopY=baseY+DECK_LIFT;
  var d={ flightId:npc.flightId, region:npc.region||null, cx:pl.cx, cz:pl.cz, ry:pl.ry,
          baseY:baseY, deckTopY:deckTopY, keeperFrom:[npc.x, npc.z], keeperNpc:npc,
          balloon:null, balloonState:null, basketWorld:null,
          placement:{ nudge:pl.nudge, rot:+pl.rot.toFixed(2), wetCorners:pl.wet,
                      slope:+pl.slope.toFixed(2), colliderConflicts:pl.conflicts,
                      adjusted:(pl.nudge!==2.75 || pl.rot!==0) } };

  var holder=new THREE.Group();
  holder.position.set(pl.cx, baseY+0.583*S, pl.cz);
  holder.rotation.y=pl.ry;
  holder.name='flight-dock-'+npc.flightId;
  var clone=templates.dock.clone(true);
  clone.scale.setScalar(S);
  clone.traverse(function(o){
    if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; o.userData.noMerge=true;
      if(o.material) o.material=o.material.clone(); }
  });
  holder.add(clone);
  // lantern glow (native lantern-head coords in the dock model)
  if(!haloTex) haloTex=makeHaloTex();
  var glowMat=new THREE.MeshBasicMaterial({ color:0xffc873, transparent:true, opacity:0, depthWrite:false });
  var glowBall=new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), glowMat);
  glowBall.position.set(0.58, 0.505, 0.12);
  clone.add(glowBall);
  var haloMat=new THREE.SpriteMaterial({ map:haloTex, transparent:true, opacity:0,
    depthWrite:false, blending:THREE.AdditiveBlending });
  var halo=new THREE.Sprite(haloMat); halo.scale.setScalar(0.85); halo.position.copy(glowBall.position);
  clone.add(halo);
  d.glowMat=glowMat; d.haloMat=haloMat;
  scene.add(holder);
  d.holder=holder;
  var lampL=l2w(d, 0.58*S, 0.12*S);
  d.lampWorld=[lampL[0], baseY+(0.583+0.505)*S, lampL[1]];

  // fittings colliders (lantern post, mooring bollard)
  var lw=l2w(d, 0.58*S, 0.12*S);  colliders.push({x:lw[0], z:lw[1], r:0.4, kind:'dockprop'});
  var bw=l2w(d, -0.41*S, -0.79*S); colliders.push({x:bw[0], z:bw[1], r:0.4, kind:'dockprop'});

  /* Base solidity (V2.6.48): the podium base previously had NO
     colliders at all — a walker at ground level could stroll
     straight through the stone from the side, the back or the
     front cheeks and end up inside the podium, under the deck.
     Fence-style segments (the game's fence convention) now ring
     the base. The block ring sits 0.55 m OUTSIDE the measured
     outline (block |lx| <= DECK_HW, lz DECK_BACK..STAIR_TOP): the
     collider push range is r + player radius = 0.50 m, so the ring
     can never nudge anyone standing on the deck or crossing its
     edge — the deck stays shove-free — while a ground walker
     stops about a metre from the stone, a slightly wider berth
     than the game's fences give (0.7 m). The stair-cheek segments
     hug the measured cheek faces (|lx| ~2.62) but start at the
     second tread down (lz 1.9): at the top they would shove the
     balloon hop-out landing spot (2.6, 1.2) sideways on every
     arrival, and the ungated ramp already pops a top-cheek
     wedge-climber back onto the stairs. The stair foot itself
     stays open — it is the way up. */
  var OFF=0.55, HWo=DECK_HW+OFF, BACKo=DECK_BACK-OFF, FRONTo=STAIR_TOP+OFF,
      FOOTo=STAIR_END+OFF, CHEEK=2.62, CHEEK_TOP=1.9;
  var ring=[
    [-HWo, BACKo,     HWo, BACKo],            // back
    [ HWo, BACKo,     HWo, FRONTo],           // block right side
    [-HWo, BACKo,    -HWo, FRONTo],           // block left side
    [ CHEEK+OFF, FRONTo,  HWo, FRONTo],       // block front, right of the stairs
    [-HWo, FRONTo,   -CHEEK-OFF, FRONTo],     // block front, left of the stairs
    [ CHEEK, CHEEK_TOP,  CHEEK, FOOTo],      // right stair cheek
    [-CHEEK, CHEEK_TOP, -CHEEK, FOOTo]       // left stair cheek
  ];
  ring.forEach(function(sg){
    var a=l2w(d, sg[0], sg[1]), b=l2w(d, sg[2], sg[3]);
    colliders.push({x:a[0], z:a[1], x2:b[0], z2:b[1], r:0.12, seg:true, kind:'dockbase'});
  });

  // keeper up on the deck, beside the basket
  var kp=l2w(d, KEEPER_LOCAL[0], KEEPER_LOCAL[1]);
  npc.x=kp[0]; npc.z=kp[1];
  npc.mesh.position.set(kp[0], deckTopY, kp[1]);
  npc.mesh.rotation.y=Math.atan2(f.x-kp[0], f.z-kp[1]);
  d.keeperWorld=[kp[0], deckTopY, kp[1]];
  for(var ci=0; ci<colliders.length; ci++){
    if(colliders[ci].flightId===npc.flightId && colliders[ci].kind==='flightkeeper'){
      colliders[ci].x=kp[0]; colliders[ci].z=kp[1]; colliders[ci].r=0.45;
    }
  }
  docks.push(d);
  return true;
}

function removeBalloonCollider(x, z){
  if(typeof colliders==='undefined') return;
  for(var i=colliders.length-1; i>=0; i--){
    if(colliders[i].kind==='dockballoon' &&
       Math.abs(colliders[i].x-x)<0.6 && Math.abs(colliders[i].z-z)<0.6){
      colliders.splice(i,1);
    }
  }
}
function removeBalloon(d){
  if(!d.balloon) return;
  scene.remove(d.balloon);
  if(d.basketWorld) removeBalloonCollider(d.basketWorld[0], d.basketWorld[2]);
  d.balloon=null; d.balloonState=null;
}

/* V3.2.15: the basket shrink. The balloon GLB is a SINGLE merged
   mesh (1 node / 1 mesh / 1 material), so the basket cannot be
   scaled as a part. The finest-grained fix available: edit the
   cloned geometry's vertices by height band. Everything at or
   below the gondola rim (local y <= -0.68) is pulled toward the
   axis (x/z x 0.50) and toward the basket floor (y compressed
   x 0.35 about the floor line -0.952); a smoothstep blend band
   (-0.68..-0.58) eases the factor back to 1 so the burner frame
   and envelope are untouched and no vertex tears. Measured
   result (GLB units x 10.5): gondola outer 6.57 x 6.28 m ->
   3.29 x 3.14 m, floor 5.25 x 5.23 m -> 2.63 x 2.62 m, rim
   height above the floor 3.17 m -> 1.11 m (hip height on the
   player — the 2026-12-16 balloon-v2 proof standard). The floor
   line itself does not move, so BASKET_DROP, the occupant slots,
   boarding hops and __flightCamY are unchanged. Phil's playtest
   of V3.2.14 (2026-12-26): "We made the basket bigger and now
   it's gone too big." The template geometry is never touched —
   each installed balloon edits its own clone.
   V3.2.16: Phil's playtest of V3.2.15 (2026-12-26): "the basket
   is too small, should be like 10-15% bigger." Same band edit,
   factors scaled x1.12: KX 0.50 -> 0.56, KY 0.35 -> 0.39.
   Result: outer 3.68 x 3.52 m, floor 2.94 x 2.93 m, rim
   1.24 m above the floor (waist height). Occupant slots and
   the basket collider are scaled by the same 1.12 (below). */
function shrinkBasket(root){
  var FLOOR=-0.952, CUT0=-0.68, CUT1=-0.58, KX=0.56, KY=0.39;
  root.traverse(function(o){
    if(!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    var g=o.geometry.clone();
    var arr=g.attributes.position.array;
    for(var i=0;i<arr.length;i+=3){
      var x=arr[i], y=arr[i+1], z=arr[i+2], kx=1, yy=y;
      if(y<=CUT0){ kx=KX; yy=FLOOR+(y-FLOOR)*KY; }
      else if(y<CUT1){
        var t=(y-CUT0)/(CUT1-CUT0); t=t*t*(3-2*t);
        kx=KX+(1-KX)*t; yy=(FLOOR+(y-FLOOR)*KY)*(1-t)+y*t;
      }
      arr[i]=x*kx; arr[i+1]=yy; arr[i+2]=z*kx;
    }
    g.attributes.position.needsUpdate=true;
    g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    o.geometry=g;
  });
}

function installBalloon(d){
  if(d.balloon || !templates.balloon) return;
  var bg=new THREE.Group();
  var bc=l2w(d, BASKET_LOCAL[0], BASKET_LOCAL[1]);
  bg.position.set(bc[0], d.deckTopY+BASKET_DROP, bc[1]);
  bg.rotation.y=d.ry;
  var bclone=templates.balloon.clone(true);
  bclone.scale.setScalar(BALLOON_S);
  bclone.traverse(function(o){
    if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; o.userData.noMerge=true; }
  });
  shrinkBasket(bclone);
  bg.add(bclone);
  // burner FX (children of the unscaled balloon group): a flame
  // cone at the burner and a warm glow sprite just inside the
  // envelope mouth. Driven per-frame by the flight controller;
  // invisible while moored.
  var flameMat=new THREE.MeshBasicMaterial({ color:0xff9a2e, transparent:true, opacity:0, depthWrite:false });
  var flame=new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 10, 1, true), flameMat);
  flame.position.set(0, FLAME_BASE_Y+0.28, 0); flame.visible=false;
  bg.add(flame);
  var flameMat2=new THREE.MeshBasicMaterial({ color:0xffe3ae, transparent:true, opacity:0, depthWrite:false });
  var flame2=new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.05, 8, 1, true), flameMat2);
  flame2.position.set(0, FLAME_BASE_Y+0.21, 0); flame2.visible=false;
  bg.add(flame2);
  if(!haloTex) haloTex=makeHaloTex();
  var burnGlowMat=new THREE.SpriteMaterial({ map:haloTex, transparent:true, opacity:0,
    depthWrite:false, blending:THREE.AdditiveBlending });
  var burnGlow=new THREE.Sprite(burnGlowMat);
  burnGlow.scale.setScalar(7.5); burnGlow.position.set(0, BURNER_LOCAL_Y+1.6, 0);
  bg.add(burnGlow);
  bg.name='flight-balloon-'+d.flightId;
  // FX refs ride on the balloon group itself: a balloon changes
  // docks when it flies, its burner fittings travel with it.
  bg.userData.fx={ flame:flame, flameMat:flameMat, flame2:flame2, flameMat2:flameMat2, burnGlowMat:burnGlowMat };
  scene.add(bg);
  d.balloon=bg; d.balloonState='moored'; d.basketWorld=[bc[0], d.deckTopY, bc[1]];
  colliders.push({x:bc[0], z:bc[1], r:2.07, kind:'dockballoon'}); // V3.2.16: r scaled x1.12 with the basket (outer ~3.7 m; V3.2.15: 1.85 for the 3.3 m basket)
}

var installedFor={};
function sweep(){
  if(!templates.dock || typeof npcs==='undefined') return;
  npcs.forEach(function(n){
    if(n.role==='flightkeeper' && !installedFor[n.flightId]){
      if(installDock(n)) installedFor[n.flightId]=true;
    }
  });
  for(var i=0;i<docks.length;i++) installBalloon(docks[i]);
}

/* ============================================================
   The flight itself (Part C — Phil's procedure, 2026-12-16)
   ============================================================ */
var flight = null;
window.__flightLock = false;
/* V3.2.16: true only while a flight is in its airborne 'fly'
   phase (set every __flightTick, cleared on finish). world.js
   gates its ground systems on this — interaction prompts, the
   scan card, shade AI and the player's own ground-target
   actions — because those key off XZ proximity to the player's
   grounded logical position and would otherwise treat the
   passenger as standing on the ground below the balloon
   (Phil, 2026-12-26: "when I am in the air it's as if I'm on
   the ground"). Boarding ('board') and hop-out ('land') are
   NOT airborne: the party is on the destination/origin deck
   and ground behaviour there is unchanged. */
window.__flightAirborne = false;
/* V3.2.5: the basket's current height, published every flight tick
   for the follow camera in world.js. world.js's own per-frame
   ground snap overwrites playerMesh.position.y BEFORE its camera
   block reads it (the flight tick runs later in the frame), so the
   camera could never see the airborne height — it followed the
   ground point under the balloon for the whole flight (Phil,
   2026-12-22). The camera now eases toward this value while
   __flightLock is set and settles back on landing. */
window.__flightCamY = null;
/* V3.2.6: destination + progress for the texture pre-warmer
   (sculpt.js __upWarmTick): {x, z, p} while a flight is active,
   null otherwise. Published every flyTick, cleared on finish. */
window.__flightDest = null;

var SLOT_PLAYER = [0.84, 0.62], SLOT_KEEPER = [-0.95, 0.67], SLOT_KINARI = [-0.11, -0.95]; // V3.2.16: all slots scaled x1.12 with the enlarged basket (V3.2.15: [0.75,0.55] / [-0.85,0.60] / [-0.10,-0.85]; interior half-depth now ~1.30 m)

function flightDefById(id){
  var out=null;
  (window.__b4Flights||[]).forEach(function(f){ if(f.id===id) out=f; });
  return out;
}
function fxOf(bg){ return bg ? bg.userData.fx : null; }
function setBurnVisual(bg, b, t){
  var fx=fxOf(bg); if(!fx) return;
  var flick=0.92 + 0.08*Math.sin(t*39)*Math.sin(t*17.3);
  var v=Math.max(0, b)*flick;
  fx.flame.visible = v>0.03; fx.flame2.visible = v>0.03;
  fx.flameMat.opacity = 0.88*v; fx.flameMat2.opacity = 0.9*v;
  /* V3.2.15: the cones are now seated ON the burner nozzle —
     bases pinned at the modelled flame's base (FLAME_BASE_Y),
     growing upward only, sized to coincide with the modelled
     flame at full burn (1.76 m tall / 0.44 m base radius vs the
     model's 1.73 m / 0.43 m). They used to be centred near
     BURNER_LOCAL_Y and scaled about their centres, so at full
     burn the cone spanned -6.44..-3.71 in group space and its
     visible bulk hung below the burner ring while the model's
     own flame burned above it — two separate fires (Phil,
     2026-12-26). The modelled flame is merged into the
     balloon's single mesh and cannot be removed separately;
     with the cone coincident, the pair reads as one flame
     whose body animates with the burn. */
  var sy=0.35+0.75*v;
  fx.flame.scale.set(0.55+0.25*v, sy, 0.55+0.25*v);
  fx.flame.position.y = FLAME_BASE_Y + 0.8*sy;
  var sy2=0.40+0.85*v;
  fx.flame2.scale.set(0.7+0.3*v, sy2, 0.7+0.3*v);
  fx.flame2.position.y = FLAME_BASE_Y + 0.525*sy2;
  fx.burnGlowMat.opacity = 0.5*v;
}
function makeHop(mesh, to, delay){
  var dist=Math.hypot(to[0]-mesh.position.x, to[2]-mesh.position.z);
  return { mesh:mesh, from:[mesh.position.x, mesh.position.y, mesh.position.z],
           to:to, delay:delay, dur:0.45+Math.min(0.55, dist*0.06), done:false };
}
function runHops(list, t){
  var allDone=true;
  for(var i=0;i<list.length;i++){
    var h=list[i];
    if(h.done) continue;
    var u=clamp01((t-h.delay)/h.dur);
    if(u<=0){ allDone=false; continue; }
    var dist=Math.hypot(h.to[0]-h.from[0], h.to[2]-h.from[2]);
    var arc=Math.sin(u*Math.PI)*(1.05+Math.min(1.2, dist*0.12));
    h.mesh.position.set(lerp(h.from[0], h.to[0], u),
                        lerp(h.from[1], h.to[1], u)+arc,
                        lerp(h.from[2], h.to[2], u));
    if(u>=1){ h.done=true; h.mesh.position.set(h.to[0], h.to[1], h.to[2]); }
    else allDone=false;
  }
  return allDone;
}
function relabelKeeper(npc){
  if(!npc.mesh || typeof labelSprite!=='function') return;
  for(var i=npc.mesh.children.length-1; i>=0; i--){
    if(npc.mesh.children[i].isSprite) npc.mesh.remove(npc.mesh.children[i]);
  }
  var lb=labelSprite('✦ '+npc.name, '#ffe9a8', 3.4);
  lb.position.y=2.7; npc.mesh.add(lb);
}
function swapKeepers(F){
  var A=F.from, B=F.to, trav=F.keeperNpc, dest=F.destKeeperNpc;
  if(!dest || dest===trav) return;
  // the destination's keeper takes the origin post
  dest.mesh.position.set(A.keeperWorld[0], A.keeperWorld[1], A.keeperWorld[2]);
  var fA=flightDefById(A.flightId);
  if(fA) dest.mesh.rotation.y=Math.atan2(fA.x-A.keeperWorld[0], fA.z-A.keeperWorld[2]);
  dest.x=A.keeperWorld[0]; dest.z=A.keeperWorld[2];
  // identities exchange: the keeper who flew you is now the
  // destination's keeper, and vice versa. Posts (and their
  // colliders, keyed by flightId) do not move.
  var tf=trav.flightId; trav.flightId=dest.flightId; dest.flightId=tf;
  var tr=trav.region; trav.region=dest.region; dest.region=tr;
  var tn=trav.name; trav.name=dest.name; dest.name=tn;
  relabelKeeper(trav); relabelKeeper(dest);
  A.keeperNpc=dest; B.keeperNpc=trav;
}
function profileAt(F, p){
  if(p<0.18) return lerp(F.y1, F.cruiseY, smooth01(p/0.18));
  if(p>0.82) return lerp(F.cruiseY, F.y2, smooth01((p-0.82)/0.18));
  return F.cruiseY;
}
function poseKeeperBurner(npc){
  var rig=npc.mesh && npc.mesh.userData && npc.mesh.userData.rig;
  if(!rig) return;
  // right arm up on the burner control, left arm braced
  rig.shoulderR.rotation.x=-2.25; rig.shoulderR.rotation.z=-0.12;
  rig.elbowR.rotation.x=-0.45;
  rig.shoulderL.rotation.x=-0.45;
}
function writeOccupants(F, yaw){
  var bx=F.bg.position.x, bz=F.bg.position.z, fy=F.bg.position.y-BASKET_DROP;
  var pw=slotWorld(bx, bz, yaw, SLOT_PLAYER[0], SLOT_PLAYER[1]);
  playerMesh.position.set(pw[0], fy, pw[1]);
  playerMesh.rotation.y=yaw;
  var kw=slotWorld(bx, bz, yaw, SLOT_KEEPER[0], SLOT_KEEPER[1]);
  F.keeperNpc.mesh.position.set(kw[0], fy, kw[1]);
  F.keeperNpc.mesh.rotation.y=yaw;
  poseKeeperBurner(F.keeperNpc);
  if(typeof kinariMesh!=='undefined' && kinariMesh){
    var cw=slotWorld(bx, bz, yaw, SLOT_KINARI[0], SLOT_KINARI[1]);
    kinariMesh.position.set(cw[0], fy+0.02, cw[1]);
    kinariMesh.rotation.y=yaw-Math.PI/2;
  }
}
function flyTick(dt){
  var F=flight;
  F.flyT+=dt;
  var p=clamp01(F.flyT/F.dur);
  var s=p*p*p*(p*(p*6-15)+10);   // smootherstep: gentle accel + decel
  var bx=lerp(F.x1, F.x2, s), bz=lerp(F.z1, F.z2, s);
  /* V3.2.6: destination pre-warm focus (see __flightDest above);
     p is the positional (smootherstep) progress, so the boost
     window is the actual descent half of the route. */
  window.__flightDest={ x:F.x2, z:F.z2, p:s };
  var prof=profileAt(F, p);
  var prevY=F.basketY;
  F.basketY += (prof-F.basketY)*Math.min(1, dt*1.6);
  // burner: burst to climb, short correcting bursts to hold
  // altitude, off to descend, flare just before touchdown
  var slope=(profileAt(F, Math.min(1, p+0.02))-prof)/Math.max(1, 0.02*F.dur);
  if(slope>0.35) F.burnOn=true;
  else if(slope<-0.35) F.burnOn=(p>0.9 && (F.basketY-F.y2)<4.5);
  else {
    if(F.basketY<F.cruiseY-1.3) F.burnOn=true;
    else if(F.basketY>F.cruiseY-0.25) F.burnOn=false;
  }
  var target=F.burnOn?1:0;
  F.burn += (target-F.burn)*Math.min(1, dt*(target>F.burn?3.2:2.2));
  // heading: dock yaw -> travel heading -> destination dock yaw
  var yaw;
  if(p<0.15) yaw=angLerp(F.yawFrom, F.heading, smooth01(p/0.15));
  else if(p>0.85) yaw=angLerp(F.heading, F.yawTo, smooth01((p-0.85)/0.15));
  else yaw=F.heading;
  F.yaw=yaw;
  F.bg.position.set(bx, F.basketY+BASKET_DROP, bz);
  F.bg.rotation.set(0, yaw, 0);
  setBurnVisual(F.bg, F.burn, F.t);
  ensureLampLight();
  if(lampLight){
    lampLight.position.set(bx, F.basketY+BASKET_DROP+BURNER_LOCAL_Y+0.8, bz);
    lampLight.intensity=0.4+F.burn*2.6;
    lampLight.distance=40;
    lampLight.userData.dockId='flight';
  }
  writeOccupants(F, yaw);
  if(p>=1) touchdown();
}
function touchdown(){
  var F=flight, B=F.to;
  F.bg.position.set(F.x2, F.y2+BASKET_DROP, F.z2);
  F.bg.rotation.set(0, B.ry, 0);
  setBurnVisual(F.bg, 0, 0);
  B.balloon=F.bg; B.balloonState='moored'; B.basketWorld=[F.x2, F.y2, F.z2];
  colliders.push({x:F.x2, z:F.z2, r:2.07, kind:'dockballoon'}); // V3.2.16: r as in installBalloon
  // a balloon spawns back at the origin dock
  installBalloon(F.from);
  // keeper rotation mirrors the balloon rule
  swapKeepers(F);
  // hop out: keeper to his new post, player + Kinari onto the deck
  F.hopsOut=[];
  F.hopsOut.push(makeHop(F.keeperNpc.mesh, [B.keeperWorld[0], B.keeperWorld[1], B.keeperWorld[2]], 0));
  var pw=l2w(B, 2.6, 1.2);
  F.hopsOut.push(makeHop(playerMesh, [pw[0], B.deckTopY, pw[1]], 0.3));
  if(typeof kinariMesh!=='undefined' && kinariMesh){
    var kw=l2w(B, -2.4, 1.0);
    F.hopsOut.push(makeHop(kinariMesh, [kw[0], B.deckTopY, kw[1]], 0.6));
  }
  F.phase='land'; F.phaseT=0;
}
function finishFlight(){
  var F=flight;
  F.keeperNpc.x=F.to.keeperWorld[0]; F.keeperNpc.z=F.to.keeperWorld[2];
  window.__flightLock=false;
  window.__flightAirborne=false;
  window.__flightCamY=null;
  window.__flightDest=null;
  if(lampLight){ lampLight.distance=17; lampLight.intensity=0; lampLight.userData.dockId=null; }
  var cb=F.onArrive;
  flight=null;
  if(typeof toast==='function') toast('🕊 Arrived at '+F.toName+'.', '#bfe8ff');
  if(cb) cb();
}

window.__balloonFlight=function(fromF, destF, onArrive){
  if(flight) return true;   // a flight is already running; ignore
  if(typeof player==='undefined' || typeof playerMesh==='undefined' || !playerMesh) return false;
  if(typeof mountState!=='undefined' && mountState.mounted) return false;
  if(typeof b4Travel!=='undefined' && b4Travel) return false;
  var from=dockByFlightId(fromF.id), to=dockByFlightId(destF.id);
  if(!from || !to || from===to) return false;
  if(!from.balloon || from.balloonState!=='moored') return false;
  if(!from.keeperNpc || !to.keeperNpc) return false;
  if(Math.hypot(playerMesh.position.x-from.cx, playerMesh.position.z-from.cz)>48) return false;
  if(player.gold<FARE){
    if(typeof toast==='function') toast('You need '+FARE+' coins for the flight.', '#ff9d7a');
    return true;   // handled (refused), not a fallback case
  }
  player.gold-=FARE;
  if(typeof updateHUD==='function') updateHUD();
  // on payment, the destination dock's balloon is removed
  removeBalloon(to);
  // the origin balloon becomes the flight balloon
  var bg=from.balloon;
  removeBalloonCollider(from.basketWorld[0], from.basketWorld[2]);
  from.balloon=null; from.balloonState=null;
  bg.rotation.set(0, from.ry, 0);
  window.__flightLock=true;
  try{ moveTarget=null; }catch(e){}
  // cruise altitude clears the highest ground along the route
  var maxG=0, dist=Math.hypot(to.basketWorld[0]-from.basketWorld[0], to.basketWorld[2]-from.basketWorld[2]);
  var steps=Math.max(2, Math.floor(dist/12));
  for(var i=0;i<=steps;i++){
    var gx=lerp(from.basketWorld[0], to.basketWorld[0], i/steps);
    var gz=lerp(from.basketWorld[2], to.basketWorld[2], i/steps);
    if(typeof groundY==='function') maxG=Math.max(maxG, groundY(gx, gz));
  }
  var F={ phase:'board', t:0, phaseT:0, flyT:0,
    from:from, to:to, toName:destF.name, bg:bg,
    keeperNpc:from.keeperNpc, destKeeperNpc:to.keeperNpc,
    onArrive:onArrive,
    x1:from.basketWorld[0], z1:from.basketWorld[2], y1:from.deckTopY,
    x2:to.basketWorld[0], z2:to.basketWorld[2], y2:to.deckTopY,
    basketY:from.deckTopY, burn:0, burnOn:false,
    yawFrom:from.ry, yawTo:to.ry, yaw:from.ry,
    heading:Math.atan2(to.basketWorld[0]-from.basketWorld[0], to.basketWorld[2]-from.basketWorld[2]),
    cruiseY:Math.max(maxG+24, from.deckTopY+16, to.deckTopY+16),
    dur:(typeof journeySeconds==='function')
      ? journeySeconds(from.basketWorld[0], from.basketWorld[2], to.basketWorld[0], to.basketWorld[2]) : 30,
    hopsIn:[], hopsOut:[] };
  // hop in: player first, then the Kinari, the keeper last
  var pw=slotWorld(F.x1, F.z1, from.ry, SLOT_PLAYER[0], SLOT_PLAYER[1]);
  F.hopsIn.push(makeHop(playerMesh, [pw[0], F.y1, pw[1]], 0));
  if(typeof kinariMesh!=='undefined' && kinariMesh){
    var cw=slotWorld(F.x1, F.z1, from.ry, SLOT_KINARI[0], SLOT_KINARI[1]);
    F.hopsIn.push(makeHop(kinariMesh, [cw[0], F.y1+0.02, cw[1]], 0.35));
  }
  var kw=slotWorld(F.x1, F.z1, from.ry, SLOT_KEEPER[0], SLOT_KEEPER[1]);
  F.hopsIn.push(makeHop(F.keeperNpc.mesh, [kw[0], F.y1, kw[1]], 0.7));
  flight=F;
  return true;
};

window.__flightTick=function(dt){
  if(!flight) return;
  /* V3.2.5: publish the basket height for the follow camera
     (board/fly/land alike — basketY is the deck height at both
     ends, so the camera eases up on ascent and back down on
     descent, settling exactly where it started). */
  window.__flightCamY=flight.basketY;
  flight.t+=dt; flight.phaseT+=dt;
  if(flight.phase==='board'){
    if(runHops(flight.hopsIn, flight.phaseT) && flight.phaseT>1.2){
      flight.phase='fly'; flight.phaseT=0;
      if(typeof toast==='function') toast('🕊 The balloon lifts away…', '#bfe8ff');
    }
  } else if(flight.phase==='fly'){
    flyTick(dt);
  } else if(flight.phase==='land'){
    if(runHops(flight.hopsOut, flight.phaseT) && flight.phaseT>1.4) finishFlight();
  }
  /* V3.2.16: publish the airborne gate (see __flightAirborne
     declaration). Runs after the phase transitions above, so
     the flag tracks the phase the flight is actually in. */
  if(flight) window.__flightAirborne=(flight.phase==='fly');
};

/* ---------- audits ---------- */
window.__dockAudit=function(){
  return {
    version:'2.6.48', scale:{ dockS:S, balloonS:BALLOON_S },
    installed:docks.length,
    source:{ dock: loadFailed.dock?'fallback':'glb', balloon: loadFailed.balloon?'fallback':'glb' },
    lamp:{ glow: lampGlowNow(), lightIntensity: lampLight?lampLight.intensity:0,
           lightDock: lampLight?lampLight.userData.dockId:null },
    docks: docks.map(function(d){
      return { id:d.flightId, region:d.region, cx:+d.cx.toFixed(1), cz:+d.cz.toFixed(1),
        ry:+d.ry.toFixed(2), baseY:+d.baseY.toFixed(2), deckTopY:+d.deckTopY.toFixed(2),
        keeper:d.keeperWorld, keeperName:d.keeperNpc?d.keeperNpc.name:null,
        balloonState:d.balloonState, basket:d.basketWorld||null,
        lamp:[+d.lampWorld[0].toFixed(1), +d.lampWorld[1].toFixed(2), +d.lampWorld[2].toFixed(1)],
        placement:d.placement,
        stairFoot:(function(){ var w=l2w(d,0,STAIR_END); return [+w[0].toFixed(1), +w[1].toFixed(1)]; })(),
        stairTop:(function(){ var w=l2w(d,0,STAIR_TOP); return [+w[0].toFixed(1), +w[1].toFixed(1)]; })() };
    })
  };
};
window.__flightAudit=function(){
  return {
    active:!!flight, phase:flight?flight.phase:null, lock:!!window.__flightLock, airborne:!!window.__flightAirborne,
    gold:(typeof player!=='undefined')?player.gold:null,
    docks:docks.map(function(d){
      return { id:d.flightId, balloon:!!d.balloon, balloonState:d.balloonState,
        keeperName:d.keeperNpc?d.keeperNpc.name:null,
        keeperFlightId:d.keeperNpc?d.keeperNpc.flightId:null,
        keeperRig:!!(d.keeperNpc && d.keeperNpc.mesh && d.keeperNpc.mesh.userData && d.keeperNpc.mesh.userData.rig) };
    })
  };
};

startLoad('dock', 'flight-dock');
startLoad('balloon', 'flight-balloon');
var timer=setInterval(function(){
  sweep();
  var balloons=0;
  for(var i=0;i<docks.length;i++) if(docks[i].balloon) balloons++;
  if(docks.length>=9 && balloons>=9) clearInterval(timer);
}, 800);
setInterval(tickLamp, 250);
})();
