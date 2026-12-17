/* ============================================================
   Echoes of Unity — Meshy flight docks (V2.6.35)
   (loaded after ports-v4.js)

   Phil approved the dock design + Meshy model 2026-12-16
   ("I like it, get it in the game") and asked for the lamp to
   actually light at dark. Every flight point (the 9 Flight
   Keeper roosts of the Batch 4 flight network) gains:

   - the Meshy timber-and-stone dock, placed at the keeper's
     standing point and nudged away from the roost, scaled x1.85
     (the trial placement: deck ~1.22 m high, ~2 m clear landing
     circle, ~1.6 m stair width), stairs facing away from the
     roost so the roost's own collider never shadows the steps;
   - the keeper standing ON the deck beside the basket;
   - the Meshy balloon (v2, texture graded sat x1.30 / contrast
     +0.08 baked in) moored at the dock, basket resting on the
     deck — the standing visual state. Flight mechanics are a
     separate later build; nothing here flies.
   - a working lantern: an emissive glow + halo at every dock,
     driven by the same sun-elevation clock as the world's
     street lamps, plus ONE real PointLight that is assigned to
     the dock nearest the player (the game's own pooled-lamp
     philosophy: street lamps share six pooled lights however
     many there are). Nine always-on PointLights would raise
     NUM_POINT_LIGHTS for every shader in the scene and tax the
     30 fps phone target even when "off"; one assigned light
     costs one extra light total, and any dock the player
     actually stands at gets its real light.

   Walkability: world.js deckY() consults window.__dockDeckY —
   the stair strip is a position ramp (the bridge pattern) and
   the deck top is height-gated: it only applies while the
   walker's current height is already near deck level, so the
   stone base cannot be entered through its sides; you arrive
   by the stairs, and stepping off an edge just steps down.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;

var S = 1.85;                       // dock placement scale (trial)
var DECK_LIFT = (0.583 + 0.080) * S; // model base -> deck top = 1.2266 m
var DECK_HW = 0.698 * S;            // deck half width  (x)  = 1.291 m
var DECK_BACK = -0.952 * S;         // deck back edge   (z)  = -1.761 m
var DECK_FRONT = 0.530 * S;         // deck front edge  (z)  =  0.981 m
var STAIR_END = 0.952 * S;          // stair foot       (z)  =  1.761 m
var STAIR_HW = 0.46 * S;            // stair half width       =  0.851 m
var BALLOON_S = 3.5;                // flight scale (scale proof)
var BASKET_DROP = 0.952 * BALLOON_S; // model centre -> basket floor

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

var docks = [];   // installed dock records
window.__dockDeckY = function(x, z){
  var best = -Infinity;
  for(var i=0;i<docks.length;i++){
    var d=docks[i], l=w2l(d, x, z), lx=l[0], lz=l[1];
    if(lz>=DECK_FRONT && lz<=STAIR_END && Math.abs(lx)<=STAIR_HW){
      // stair ramp: deck top at the front edge -> base ground at the foot
      var t=(lz-DECK_FRONT)/(STAIR_END-DECK_FRONT);
      var y=d.deckTopY + (d.baseY - d.deckTopY)*t;
      if(y>best) best=y;
    } else if(Math.abs(lx)<=DECK_HW && lz>=DECK_BACK && lz<DECK_FRONT){
      // deck top, height-gated so the base cannot be entered sideways
      var py=(typeof playerMesh!=='undefined' && playerMesh) ? playerMesh.position.y : null;
      if(py===null || Math.abs(py-d.deckTopY)<=0.65){
        if(d.deckTopY>best) best=d.deckTopY;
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
    if(d.balloon){
      d.balloon.rotation.z = Math.sin(Date.now()*0.00045 + i*1.7)*0.012;
      d.balloon.rotation.x = Math.cos(Date.now()*0.00038 + i*2.3)*0.009;
    }
  }
  if(lampLight){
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

/* ---------- install ---------- */
function installDock(npc){
  var f=null;
  (window.__b4Flights||[]).forEach(function(ff){ if(ff.id===npc.flightId) f=ff; });
  if(!f) return false;
  // dock centre: keeper's standing point, nudged away from the roost
  var away=Math.hypot(npc.x-f.x, npc.z-f.z)||1;
  var ax=(npc.x-f.x)/away, az=(npc.z-f.z)/away;
  var c=(typeof b4Dry==='function') ? b4Dry(npc.x+ax*0.9, npc.z+az*0.9) : [npc.x+ax*0.9, npc.z+az*0.9];
  var ry=Math.atan2(ax, az);   // local +z (stairs) points away from the roost
  // base ground: lowest terrain under the footprint, sunk 0.12
  var baseY=groundY(c[0], c[1]);
  [[-1.3,-1.7],[1.3,-1.7],[-1.3,1.7],[1.3,1.7],[0,0]].forEach(function(o){
    var w=l2w({cx:c[0], cz:c[1], ry:ry}, o[0], o[1]);
    baseY=Math.min(baseY, groundY(w[0], w[1]));
  });
  baseY-=0.12;
  var deckTopY=baseY+DECK_LIFT;
  var d={ flightId:npc.flightId, region:npc.region||null, cx:c[0], cz:c[1], ry:ry,
          baseY:baseY, deckTopY:deckTopY, keeperFrom:[npc.x, npc.z] };

  var holder=new THREE.Group();
  holder.position.set(c[0], baseY+0.583*S, c[1]);
  holder.rotation.y=ry;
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

  // balloon moored, basket resting on the deck — installed by
  // installBalloon from the sweep, so a late balloon template
  // still lands on an already-built dock.
  // fittings colliders (lantern post, mooring bollard)
  var lw=l2w(d, 0.58*S, 0.12*S);  colliders.push({x:lw[0], z:lw[1], r:0.26, kind:'dockprop'});
  var bw=l2w(d, -0.41*S, -0.79*S); colliders.push({x:bw[0], z:bw[1], r:0.26, kind:'dockprop'});

  // keeper up on the deck, beside the basket
  var kp=l2w(d, 0.95, -1.35);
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

function installBalloon(d){
  if(d.balloon || !templates.balloon) return;
  var bg=new THREE.Group();
  var bc=l2w(d, 0, -0.48);
  bg.position.set(bc[0], d.deckTopY+BASKET_DROP, bc[1]);
  bg.rotation.y=d.ry;
  var bclone=templates.balloon.clone(true);
  bclone.scale.setScalar(BALLOON_S);
  bclone.traverse(function(o){
    if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; o.userData.noMerge=true; }
  });
  bg.add(bclone);
  bg.name='flight-balloon-'+d.flightId;
  scene.add(bg);
  d.balloon=bg; d.basketWorld=[bc[0], d.deckTopY, bc[1]];
  colliders.push({x:bc[0], z:bc[1], r:0.92, kind:'dockballoon'});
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
window.__dockAudit=function(){
  return {
    installed:docks.length,
    source:{ dock: loadFailed.dock?'fallback':'glb', balloon: loadFailed.balloon?'fallback':'glb' },
    lamp:{ glow: lampGlowNow(), lightIntensity: lampLight?lampLight.intensity:0,
           lightDock: lampLight?lampLight.userData.dockId:null },
    docks: docks.map(function(d){
      return { id:d.flightId, region:d.region, cx:+d.cx.toFixed(1), cz:+d.cz.toFixed(1),
        ry:+d.ry.toFixed(2), baseY:+d.baseY.toFixed(2), deckTopY:+d.deckTopY.toFixed(2),
        keeper:d.keeperWorld, basket:d.basketWorld||null,
        lamp:[+d.lampWorld[0].toFixed(1), +d.lampWorld[1].toFixed(2), +d.lampWorld[2].toFixed(1)],
        stairFoot:(function(){ var w=l2w(d,0,STAIR_END); return [+w[0].toFixed(1), +w[1].toFixed(1)]; })(),
        stairTop:(function(){ var w=l2w(d,0,DECK_FRONT); return [+w[0].toFixed(1), +w[1].toFixed(1)]; })() };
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
