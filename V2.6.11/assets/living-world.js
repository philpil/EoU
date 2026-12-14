/* ============================================================
   Echoes of Unity — living world textures & water detail (V2.6.1, Batch D)
   Phil approved the Batch D proof 2026-12-14 (batch-d-proof/REPORT.md):
   leaf-card foliage, shader foam + sparkle water, layered waterfalls.

   How it works
   - Every texture is generated once at startup from fixed seeds
     (deterministic, tileable, wrap-drawn like the V2.5.7 terrain
     set), so the batch adds +0 bytes of page weight — only this
     script. Shared singletons; water normal maps are cloned per
     surface (clones share the one canvas image).
   - Water detail is an onBeforeCompile injection on the game's
     existing MeshStandardMaterial waters: a shared normal map for
     moving surface detail, a foam band computed from world-space
     distance to the shoreline (no ring meshes to place, hugs any
     shore shape), and thresholded noise glints for distance
     sparkle. No new lights, no new water meshes.
   - Falls use the painted streak texture on three curved sheets
     (see world.js waterfall()).
   ============================================================ */
(function(){
'use strict';
function rng(seed){ var a=seed>>>0||1; return function(){ a|=0; a=a+0x6D2B79F5|0; var t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
/* Periodic value noise — lattice wraps, so fbm tiles seamlessly. */
function makeNoise(seed){
  var grids={};
  function grid(n){
    if(grids[n]) return grids[n];
    var r=rng(seed+n*7919), g=new Float32Array(n*n);
    for(var i=0;i<n*n;i++) g[i]=r();
    grids[n]=g; return g;
  }
  function sample(n,u,v){
    var g=grid(n), x=u*n, y=v*n, x0=Math.floor(x), y0=Math.floor(y), fx=x-x0, fy=y-y0;
    fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
    var x1=(x0+1)%n, y1=(y0+1)%n; x0=((x0%n)+n)%n; y0=((y0%n)+n)%n;
    var a=g[y0*n+x0], b=g[y0*n+x1], c=g[y1*n+x0], d=g[y1*n+x1];
    return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;
  }
  return function(u,v,oct){
    var s=0, amp=.55, n=4, tot=0;
    for(var o=0;o<(oct||4);o++){ s+=sample(n,u,v)*amp; tot+=amp; amp*=.5; n*=2; }
    return s/tot;
  };
}
function mkCanvas(w,h){ var c=document.createElement('canvas'); c.width=w; c.height=h||w; return c; }
function toTex(c, srgb){
  var t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8;
  if(srgb && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
function drawWrapped(ctx, S, fn){
  for(var dx=-1;dx<=1;dx++) for(var dy=-1;dy<=1;dy++){ ctx.save(); ctx.translate(dx*S,dy*S); fn(); ctx.restore(); }
}
/* One painted leaf: pointed ellipse + highlight + vein. Light
   palette — in game it is multiplied by region vertex/instance
   colours, the same contract as ART.leafTex. */
function paintLeaf(ctx, x, y, len, ang, fill, hi){
  ctx.save(); ctx.translate(x,y); ctx.rotate(ang);
  ctx.fillStyle=fill;
  ctx.beginPath(); ctx.moveTo(0,-len*.5);
  ctx.quadraticCurveTo(len*.34,-len*.12, 0,len*.5);
  ctx.quadraticCurveTo(-len*.34,-len*.12, 0,-len*.5);
  ctx.fill();
  if(hi){ ctx.fillStyle=hi; ctx.beginPath(); ctx.moveTo(0,-len*.34);
    ctx.quadraticCurveTo(len*.16,-len*.08, 0,len*.2);
    ctx.quadraticCurveTo(-len*.16,-len*.08, 0,-len*.34); ctx.fill(); }
  ctx.strokeStyle='rgba(38,74,36,.5)'; ctx.lineWidth=Math.max(1,len*.045);
  ctx.beginPath(); ctx.moveTo(0,-len*.46); ctx.lineTo(0,len*.46); ctx.stroke();
  ctx.restore();
}
var LEAF_FILLS=['#5d9c4e','#6cae5a','#4c8a42','#7db968','#67a355'];
var LEAF_HI='rgba(214,238,190,.35)';

var _leafCard=null;
function leafCardTex(){
  if(_leafCard) return _leafCard;
  var S=256, c=mkCanvas(S), ctx=c.getContext('2d'), r=rng(101);
  ctx.clearRect(0,0,S,S);
  for(var i=0;i<115;i++){
    var x=14+r()*(S-28), y=14+r()*(S-28), len=30+r()*30;
    paintLeaf(ctx, x, y, len, r()*6.28, LEAF_FILLS[(r()*LEAF_FILLS.length)|0], r()<.6?LEAF_HI:null);
  }
  _leafCard=toTex(c,true); return _leafCard;
}
var _canopy=null;
function canopyTex(){
  if(_canopy) return _canopy;
  var S=256, c=mkCanvas(S), ctx=c.getContext('2d'), r=rng(202);
  // Light base so vertex-colour multiply keeps the shipped palette.
  ctx.fillStyle='#b9d2a2'; ctx.fillRect(0,0,S,S);
  for(var i=0;i<320;i++){
    (function(){
      var x=r()*S, y=r()*S, len=20+r()*22, ang=r()*6.28;
      var fill=['#a8c68e','#c4dcb0','#9abc82','#d2e4c0','#b7d29e'][(r()*5)|0];
      drawWrapped(ctx,S,function(){ paintLeaf(ctx,x,y,len,ang,fill,null); });
    })();
  }
  for(var j=0;j<130;j++){ // shaded bellies — soft dark dabs under the leaf masses
    (function(){
      var x=r()*S, y=r()*S, rad=5+r()*11;
      drawWrapped(ctx,S,function(){
        var gr=ctx.createRadialGradient(x,y,1,x,y,rad);
        gr.addColorStop(0,'rgba(84,110,66,.20)'); gr.addColorStop(1,'rgba(84,110,66,0)');
        ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x,y,rad,0,7); ctx.fill();
      });
    })();
  }
  _canopy=toTex(c,true); return _canopy;
}
var _flowerCard=null;
function flowerCardTex(){
  if(_flowerCard) return _flowerCard;
  var S=128, c=mkCanvas(S), ctx=c.getContext('2d'), r=rng(303);
  ctx.clearRect(0,0,S,S);
  var cols=['#f6a8c8','#f7cf6d','#ffffff','#f6a8c8'];
  [[38,42],[84,64],[52,90],[92,30]].forEach(function(p,ci){
    var col=cols[ci%cols.length];
    for(var k=0;k<6;k++){
      var a=k/6*Math.PI*2, px=p[0]+Math.cos(a)*10, py=p[1]+Math.sin(a)*10;
      ctx.fillStyle=col; ctx.beginPath(); ctx.ellipse(px,py,8,6,a,0,7); ctx.fill();
    }
    ctx.fillStyle='#f7d65e'; ctx.beginPath(); ctx.arc(p[0],p[1],5,0,7); ctx.fill();
    // a leaf or two under each cluster so the card sits in foliage
    paintLeaf(ctx, p[0]-13, p[1]+11, 20, 2.4+r()*.6, '#5d9c4e', null);
    paintLeaf(ctx, p[0]+14, p[1]+9, 17, -2.2-r()*.6, '#6cae5a', null);
  });
  _flowerCard=toTex(c,true); return _flowerCard;
}
var _waterNormal=null;
function waterNormalTex(){
  if(_waterNormal) return _waterNormal;
  var S=256, noise=makeNoise(777), img=null;
  var c=mkCanvas(S), ctx=c.getContext('2d');
  img=ctx.createImageData(S,S);
  var d=img.data;
  function hAt(x,y){ // tileable heightfield: periodic noise + two sine swells
    var u=((x%S)+S)%S/S, v=((y%S)+S)%S/S;
    return noise(u,v,4)*1.15 + .28*Math.sin((3*u+1*v)*6.283) + .18*Math.sin((-2*u+4*v)*6.283);
  }
  var strength=1.9;
  for(var y=0;y<S;y++) for(var x=0;x<S;x++){
    var dx=(hAt(x+1,y)-hAt(x-1,y))*strength, dy=(hAt(x,y+1)-hAt(x,y-1))*strength;
    var inv=1/Math.sqrt(dx*dx+dy*dy+1), o=(y*S+x)*4;
    d[o]=((-dx*inv*.5+.5)*255)|0; d[o+1]=((dy*inv*.5+.5)*255)|0; d[o+2]=(inv*255)|0; d[o+3]=255;
  }
  ctx.putImageData(img,0,0);
  _waterNormal=toTex(c,false); return _waterNormal;
}
var _noise=null;
function noiseTex(){
  if(_noise) return _noise;
  var S=256, c=mkCanvas(S), ctx=c.getContext('2d'), img=ctx.createImageData(S,S), d=img.data;
  var n1=makeNoise(4242), n2=makeNoise(919);
  for(var y=0;y<S;y++) for(var x=0;x<S;x++){
    var u=x/S, v=y/S, o=(y*S+x)*4;
    var a=n1(u,v,4)*.72+n2(u,v,3)*.28;
    // sparse bright speckle rides in the same alpha for the glints
    var sp=n2(u*3%1, v*3%1, 2);
    if(sp>.86) a=Math.min(1, a+(sp-.86)*5.5);
    d[o]=d[o+1]=d[o+2]=255; d[o+3]=(a*255)|0;
  }
  ctx.putImageData(img,0,0);
  _noise=toTex(c,false); return _noise;
}
var _fall=null;
function fallStreakTex(){
  if(_fall) return _fall;
  var W=128, H=256, c=mkCanvas(W,H), ctx=c.getContext('2d'), r=rng(404);
  ctx.fillStyle='rgba(150,205,245,.5)'; ctx.fillRect(0,0,W,H);
  var i, x, y, ln;
  for(i=0;i<46;i++){
    x=r()*(W-3); ln=40+r()*110; y=r()*H;
    ctx.fillStyle='rgba(255,255,255,'+(.55+r()*.4)+')';
    for(var dy=-1;dy<=1;dy++) ctx.fillRect(x, y+dy*H, 2+(r()*2|0), ln);
  }
  for(i=0;i<20;i++){
    x=r()*(W-4); ln=30+r()*60; y=r()*H;
    ctx.fillStyle='rgba(110,180,235,.45)';
    for(var dy2=-1;dy2<=1;dy2++) ctx.fillRect(x, y+dy2*H, 3, ln);
  }
  _fall=toTex(c,true); return _fall;
}
var _mist=null;
function mistTex(){
  if(_mist) return _mist;
  var S=128, c=mkCanvas(S), ctx=c.getContext('2d');
  var gr=ctx.createRadialGradient(S/2,S/2,2,S/2,S/2,S/2);
  gr.addColorStop(0,'rgba(255,255,255,.85)'); gr.addColorStop(.55,'rgba(255,255,255,.38)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gr; ctx.fillRect(0,0,S,S);
  _mist=toTex(c,true); return _mist;
}

var LW={
  time:{value:0},
  enhanced:0,
  leafCardTex:leafCardTex, canopyTex:canopyTex, flowerCardTex:flowerCardTex,
  waterNormalTex:waterNormalTex, noiseTex:noiseTex,
  fallStreakTex:fallStreakTex, mistTex:mistTex,
  /* Clone of the shared water normal map with its own repeat —
     clones share the canvas image, so this costs no extra upload
     of pixel data beyond the texture object itself. */
  normalTex:function(rx, ry){
    var t=waterNormalTex().clone(); t.needsUpdate=true;
    t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx||1, ry||1);
    return t;
  },
  /* Card density follows the same quality presets as the game's
     ground vegetation (vegDensityScale): performance .45,
     balanced .75, quality 1. world.js additionally registers the
     card meshes in VEG_DENSITY_IMS, so a settings change rescales
     them live exactly like grass. */
  density:function(){
    try{
      if(typeof player!=='undefined' && player && player.settings && player.settings.quality)
        return player.settings.quality==='performance'?.45:(player.settings.quality==='quality'?1:.75);
      var s=JSON.parse(localStorage.getItem('echoes-of-unity-settings-v1')||'{}');
      if(s.quality==='performance') return .45;
      if(s.quality==='quality') return 1;
    }catch(e){}
    return .75;
  },
  /* Add normal detail + shoreline foam + sparkle to an existing
     water material. shore: {mode:0 none | 1 ring band(s) | 2 disc
     edge, x, z, r, w, r2, w2, foam 0..1, glint 0..1}. Returns the
     normal-map clone so the caller can drift it with the waves. */
  enhanceWater:function(mat, rx, ry, shore){
    var sc=shore||{};
    var mode=sc.mode||0;
    var nt=LW.normalTex(rx, ry);
    mat.normalMap=nt; mat.normalScale=new THREE.Vector2(.5,.5);
    mat.userData.lwShore=sc;
    mat.onBeforeCompile=function(sh){
      sh.uniforms.uLWTime=LW.time;
      sh.uniforms.uLWNoise={value:noiseTex()};
      sh.uniforms.uLWShoreA={value:new THREE.Vector4(sc.x||0, sc.z||0, sc.r||0, sc.w||6)};
      sh.uniforms.uLWShoreB={value:new THREE.Vector2(sc.r2||0, sc.w2||0)};
      sh.uniforms.uLWFoam={value:sc.foam==null?.8:sc.foam};
      sh.uniforms.uLWGlint={value:sc.glint==null?.7:sc.glint};
      sh.vertexShader=sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLWp;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvLWp=(modelMatrix*vec4(transformed,1.0)).xyz;');
      var foamGLSL='';
      if(mode===1){
        foamGLSL=
          'float lwD1=abs(length(vLWp.xz-uLWShoreA.xy)-uLWShoreA.z);\n'+
          'float lwBand=1.0-smoothstep(uLWShoreA.w*0.25, uLWShoreA.w, lwD1);\n'+
          'if(uLWShoreB.x>0.0){ float lwD2=abs(length(vLWp.xz-uLWShoreA.xy)-uLWShoreB.x);\n'+
          '  lwBand=max(lwBand, 1.0-smoothstep(uLWShoreB.y*0.25, uLWShoreB.y, lwD2)); }\n';
      } else if(mode===2){
        foamGLSL=
          'float lwDe=uLWShoreA.z-length(vLWp.xz-uLWShoreA.xy);\n'+
          'float lwBand=1.0-smoothstep(0.0, uLWShoreA.w, lwDe);\n';
      }
      sh.fragmentShader=sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLWp;\nuniform float uLWTime;\nuniform sampler2D uLWNoise;\nuniform vec4 uLWShoreA;\nuniform vec2 uLWShoreB;\nuniform float uLWFoam;\nuniform float uLWGlint;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n'+
          foamGLSL+
          (mode>0 ?
          'float lwFn=texture2D(uLWNoise, vLWp.xz*0.055+vec2(uLWTime*0.013, uLWTime*0.004)).a;\n'+
          'float lwFn2=texture2D(uLWNoise, vLWp.xz*0.13-vec2(uLWTime*0.017, 0.0)).a;\n'+
          'float lwLap=0.5+0.5*sin(uLWTime*0.8+(vLWp.x+vLWp.z)*0.22);\n'+
          'float lwFoamN=lwFn*0.62+lwFn2*0.38;\n'+
          'float lwFoam=lwBand*smoothstep(0.30, 0.72, lwFoamN*0.75+lwBand*0.35+lwLap*0.12);\n'+
          'totalEmissiveRadiance+=vec3(0.97,0.99,1.0)*lwFoam*uLWFoam*0.75;\n' : '')+
          'float lwSp=texture2D(uLWNoise, vLWp.xz*0.55+vec2(uLWTime*0.045, uLWTime*0.03)).a;\n'+
          'float lwGlint=pow(max(lwSp-0.62, 0.0)*2.6, 5.0);\n'+
          'totalEmissiveRadiance+=vec3(1.0,0.99,0.94)*lwGlint*uLWGlint*1.2;');
    };
    mat.customProgramCacheKey=function(){ return 'lw-water-'+mode; };
    LW.enhanced++;
    return nt;
  },
  stats:function(){ return {enhanced:LW.enhanced}; }
};
window.LivingWorld=LW;
})();
