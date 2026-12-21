/* ============================================================
   V6 — animation, consistency, performance (final overhaul stage)
   Defensive layer loaded last: plaza dressing, banner cloth,
   turn-lean + idle variety, distance culling, portrait auto-fit
   for tall Kinari, UI transitions, perf audit hook.
   No gameplay/save changes; no new lights.
   ============================================================ */
(function(){
'use strict';
var banners=[], plazaBuilt=false, lastYaw=null, lean=0, culled={npc:0,wild:0,label:0}, cullT=0;
function Q(){ try{ return (player&&player.settings&&player.settings.quality)||'balanced'; }catch(e){ return 'balanced'; } }
function cullRadius(){ var q=Q(); return q==='performance'?95:(q==='quality'?190:140); }

/* ---------- UI transitions ---------- */
try{
  var st=document.createElement('style');
  st.textContent='.modal,.sheet,.panel{transition:opacity .18s ease,transform .18s ease}'
    +'button{transition:transform .08s ease,filter .12s ease}button:active{transform:scale(.97)}'
    +'.radial-item{transition:transform .16s ease,opacity .16s ease}'
    +'@media (prefers-reduced-motion: reduce){.modal,.sheet,.panel,button,.radial-item{transition:none}}';
  document.head.appendChild(st);
}catch(e){}

/* ---------- Portrait auto-fit (tall antlers no longer crop) ---------- */
if(typeof captureKinariPortrait==='function' && typeof THREE!=='undefined'){
  var _origPortrait=captureKinariPortrait;
  window.captureKinariPortrait=function(def){
    try{
      var r=(typeof _portraitStage==='function')?_portraitStage():null;
      if(!r||typeof makeKinariMesh!=='function'||!def) return _origPortrait(def);
      var sc=new THREE.Scene();
      // V2.6.10: shared bright portrait rig from world.js (world-sum
      // lights, PMREM bounce, scenic backdrop) — this override had
      // its own copy of the old dim stage, which is why the Kinari
      // portraits rendered dark even after captureKinariPortrait.
      if(typeof _portraitRig==='function') _portraitRig(r, sc);
      else { sc.add(new THREE.HemisphereLight(0xeaffea,0x2c4a34,1.25)); }
      var mesh=makeKinariMesh(def,true); mesh.scale.set(1.05,1.05,1.05); sc.add(mesh);
      var box=new THREE.Box3().setFromObject(mesh);
      var size=new THREE.Vector3(); box.getSize(size);
      var centre=new THREE.Vector3(); box.getCenter(centre);
      var disc=new THREE.Mesh(new THREE.CircleGeometry(Math.max(1.35,size.x*.75),36),
        new THREE.MeshLambertMaterial({color:0x7fae62}));
      disc.rotation.x=-Math.PI/2; disc.position.y=Math.min(.01,box.min.y+.01); sc.add(disc);
      // Fit whole bounding sphere in 38° FOV with margin
      var radius=Math.max(size.x,size.y,size.z)*.62+.25;
      var dist=radius/Math.tan(19*Math.PI/180)*1.12;
      dist=Math.max(3.4,Math.min(9,dist));
      var cam=new THREE.PerspectiveCamera(38,1,.1,50);
      var dir=new THREE.Vector3(.72,.42,.72).normalize();
      cam.position.copy(centre).add(dir.multiplyScalar(dist));
      cam.lookAt(centre.x,centre.y,centre.z);
      r.render(sc,cam);
      var url=null; try{ url=r.domElement.toDataURL('image/png'); }catch(e){}
      if(typeof _disposeGroup==='function'){ _disposeGroup(mesh); _disposeGroup(disc); }
      window.__v6LastPortrait={id:def.id||def.name,size:[+size.x.toFixed(2),+size.y.toFixed(2),+size.z.toFixed(2)],dist:+dist.toFixed(2)};
      return url||_origPortrait(def);
    }catch(e){ return _origPortrait(def); }
  };
  // Bust stale portrait cache so tall species re-render fitted
  try{ if(typeof _kinariPortraitCache!=='undefined') for(var k in _kinariPortraitCache) delete _kinariPortraitCache[k]; }catch(e){}
}

/* ---------- Crosshaven plaza dressing + showcase integration ---------- */
function mat(c,r){ return (typeof ART!=='undefined'&&ART.std)?ART.std(c,{rough:r==null?.85:r}):new THREE.MeshStandardMaterial({color:c,roughness:.85}); }
function buildPlaza(){
  if(plazaBuilt||typeof scene==='undefined'||!scene||typeof THREE==='undefined') return;
  plazaBuilt=true;
  var g=new THREE.Group(); g.name='V6PlazaDressing';
  var gy=(typeof groundY==='function')?groundY(0,0):0;
  // Paving medallion rings (flat, no collision change)
  [14,22,34].forEach(function(rad,i){
    var ring=new THREE.Mesh(new THREE.RingGeometry(rad-.55,rad+.55,56),
      mat(i%2?0xb99a68:0x8a9a8f,.95));
    ring.rotation.x=-Math.PI/2; ring.position.y=gy+.055+i*.004; ring.receiveShadow=true; g.add(ring);
  });
  var cols=[0x2e7d6b,0xc96a2e,0x3a6ea5,0x7a4a9e,0xb03a4a,0xd9a441,0x4a7a3a,0x5a8a9e];
  // Planter + bench + banner-pole clusters between the road spokes
  for(var i=0;i<8;i++){
    var a=i*Math.PI/4+Math.PI/8, rad=(i%2?30:20);
    var x=Math.cos(a)*rad, z=Math.sin(a)*rad;
    var y=(typeof groundY==='function')?groundY(x,z):gy;
    var cl=new THREE.Group(); cl.position.set(x,y,z); cl.rotation.y=-a;
    var planter=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.7,.8,10),mat(0x9a8a76,.95));
    planter.position.y=.4; planter.castShadow=planter.receiveShadow=true; cl.add(planter);
    var soil=new THREE.Mesh(new THREE.CylinderGeometry(1.35,1.35,.18,10),mat(0x4a3826,1));
    soil.position.y=.82; cl.add(soil);
    for(var f=0;f<7;f++){
      var fa=f/7*Math.PI*2;
      var bush=new THREE.Mesh(new THREE.IcosahedronGeometry(.34,1),mat(0x3f7a44,.95));
      bush.position.set(Math.cos(fa)*.8,1.12,Math.sin(fa)*.8); bush.castShadow=true; cl.add(bush);
      var bloom=new THREE.Mesh(new THREE.IcosahedronGeometry(.15,0),mat(cols[(i+f)%8],.7));
      bloom.position.set(Math.cos(fa)*.95,1.38,Math.sin(fa)*.95); cl.add(bloom);
    }
    var bg=new THREE.Group(); bg.userData.woType='bench'; (window.__woSpots=window.__woSpots||[]).push(bg); cl.add(bg);
    var bench=new THREE.Mesh(new THREE.BoxGeometry(2.4,.16,.7),mat(0x7a5a3a,.9));
    bench.position.set(0,.55,2.4); bench.castShadow=bench.receiveShadow=true; bg.add(bench);
    [-.95,.95].forEach(function(bx){
      var leg=new THREE.Mesh(new THREE.BoxGeometry(.18,.55,.6),mat(0x5a4630,.95));
      leg.position.set(bx,.27,2.4); bg.add(leg);
    });
    var pole=new THREE.Mesh(new THREE.CylinderGeometry(.07,.09,4.6,8),mat(0x6a5138,.9));
    pole.position.set(2.2,2.3,0); pole.castShadow=true; cl.add(pole);
    var finial=new THREE.Mesh(new THREE.IcosahedronGeometry(.17,1),mat(0xd9a441,.45));
    finial.position.set(2.2,4.72,0); cl.add(finial);
    var clothGeo=new THREE.PlaneGeometry(1.15,1.9,6,8);
    var cloth=new THREE.Mesh(clothGeo,new THREE.MeshStandardMaterial({color:cols[i],roughness:.85,side:THREE.DoubleSide}));
    cloth.position.set(2.82,3.55,0); cloth.castShadow=true; cl.add(cloth);
    banners.push({mesh:cloth,base:clothGeo.attributes.position.array.slice(),phase:i*1.37});
    g.add(cl);
  }
  scene.add(g);
  window.__v6Plaza={clusters:8,banners:banners.length};
}

/* ---------- Per-frame polish (own rAF, cheap) ---------- */
var lastT=performance.now();
function tick(now){
  requestAnimationFrame(tick);
  var dt=Math.min(.05,(now-lastT)/1000); lastT=now;
  var t=now/1000;
  try{
    if(typeof worldBuilt!=='undefined'&&worldBuilt) buildPlaza();
    // Banner cloth wave
    for(var i=0;i<banners.length;i++){
      var b=banners[i], pos=b.mesh.geometry.attributes.position;
      for(var v=0;v<pos.count;v++){
        var bx=b.base[v*3], by=b.base[v*3+1];
        var sway=Math.sin(t*2.2+b.phase+bx*2.4+by*1.3)*.09*(bx+.6);
        pos.setZ(v,sway);
      }
      pos.needsUpdate=true;
    }
    // Player turn lean + idle sway (visual only, on top of gait)
    if(typeof playerMesh!=='undefined'&&playerMesh){
      var yaw=playerMesh.rotation.y;
      if(lastYaw!==null){
        var dy=yaw-lastYaw; while(dy>Math.PI)dy-=Math.PI*2; while(dy<-Math.PI)dy+=Math.PI*2;
        var target=Math.max(-.14,Math.min(.14,-dy/Math.max(dt,.001)*.045));
        lean+=(target-lean)*Math.min(1,dt*7);
      }
      lastYaw=yaw;
      playerMesh.rotation.z=lean;
    }
    // Distance culling, checked 4x/sec: far NPCs/wild/labels hidden
    cullT-=dt;
    if(cullT<=0&&typeof playerMesh!=='undefined'&&playerMesh){
      cullT=.25;
      var R=cullRadius(), px=playerMesh.position.x, pz=playerMesh.position.z;
      culled={npc:0,wild:0,label:0};
      if(typeof npcs!=='undefined') npcs.forEach(function(n){
        if(!n.mesh) return;
        var d=Math.hypot(n.mesh.position.x-px,n.mesh.position.z-pz);
        var vis=d<R&&!n.away; if(n.mesh.visible!==vis)n.mesh.visible=vis; if(!vis)culled.npc++;
      });
      if(typeof wildKinari!=='undefined') wildKinari.forEach(function(w){
        if(!w.mesh||w.goneHome) return;
        var d=Math.hypot(w.mesh.position.x-px,w.mesh.position.z-pz);
        var vis=d<R; if(w.mesh.visible!==vis)w.mesh.visible=vis; if(!vis)culled.wild++;
      });
      if(typeof LABEL_SPRITES!=='undefined') LABEL_SPRITES.forEach(function(sp){
        var d=Math.hypot(sp.position.x-px,sp.position.z-pz);
        var vis=d<R*1.15; if(sp.visible!==vis)sp.visible=vis; if(!vis)culled.label++;
      });
    }
  }catch(e){}
}
requestAnimationFrame(tick);

/* ---------- Perf audit hook ---------- */
window.__v6Audit=function(){
  var out={plaza:!!window.__v6Plaza,banners:banners.length,culled:culled,cullRadius:cullRadius(),quality:Q()};
  try{
    if(typeof renderer!=='undefined'&&renderer.info){
      out.drawCalls=renderer.info.render.calls;
      out.tris=renderer.info.render.triangles;
      out.geometries=renderer.info.memory.geometries;
      out.textures=renderer.info.memory.textures;
      out.programs=(renderer.info.programs||[]).length;
    }
    var lights=0; if(typeof scene!=='undefined'&&scene)scene.traverse(function(o){ if(o.isLight)lights++; });
    out.lights=lights;
    out.playerPos=(typeof playerMesh!=='undefined'&&playerMesh)?[Math.round(playerMesh.position.x),Math.round(playerMesh.position.z)]:null;
  }catch(e){ out.err=String(e).slice(0,160); }
  return out;
};
})();
