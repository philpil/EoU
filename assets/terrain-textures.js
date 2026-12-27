/* ============================================================
   Echoes of Unity — procedural terrain textures (V2.5.7)
   Phil's brief: four independent seamless materials (ground,
   path, road, pavement), deterministic seeded generation,
   aligned albedo + normal + roughness, world-space scale,
   1K/2K/4K quality tiers, shared materials, no new deps.

   How it works
   - Each material is generated once from a fixed seed into
     three canvases (albedo, height, roughness) sharing the
     same feature pass, so every map aligns exactly.
   - Broad variation uses periodic (tileable) value noise;
     every drawn feature is wrap-drawn at 9 offsets, so
     anything crossing an edge continues on the opposite edge.
   - The normal map is derived from the height canvas with a
     wrapped Sobel gradient. Green channel follows the
     OpenGL/Three.js tangent-space convention (flipY textures).
   - Runtime tier: Performance/Balanced = 1K albedo (phone
     default), Quality = 2K. localStorage 'eou-terrain-tier'
     = 1024|2048|4096 overrides (4K is the source-asset
     target; generating it on a phone is not sensible).
     Normal/roughness are generated at half albedo size —
     relief reads fine smaller and GPU memory stays sane.
   - Regenerate/export: open the game, then in the console
       EoUTerrain.exportPNGs()          // downloads 12 PNGs
       EoUTerrain.generate(4096)        // 4K source canvases
     Same seed => same texture, every time.

   World-space scale (units per tile) lives in CONFIG.scale.

   V2.6.37 GROUND PROOF (candidate only — Phil to review):
   the ground material's shader hook grows from a tint blend into
   a small procedural splat system, still with no painted splat
   map and no new downloads:
   - Two extra generator-family variants, 'dirt' (bare earth) and
     'rock' (strata stone), generated at 512 from their own seeds
     and blended over the ground in the fragment shader by slope
     (world normal), height (world Y) and a noise field — soft
     smoothstep transitions throughout.
   - Repetition hiding on the base ground albedo: Inigo Quilez's
     no-tile two-sample blend, indexed by a world-space noise
     texture (textureGrad keeps the mip level honest).
   - Dual-scale normals: the ground normal is also sampled at
     1/6 scale and UDN-blended over the splat-blended detail
     normal, for mid-range relief on slopes.
   - Macro variation: one 512 world-space noise texture (fields
     evaluated at 256, upscaled) sampled at ~260-unit scale,
     drifting albedo tint/hue and roughness so the 14-unit tile
     stops repeating visibly at landscape distance.
   Path / road / pavement materials are untouched, as are the
   day/night cycle, fog and every save key.
   ============================================================ */
(function(){
'use strict';
var CONFIG={
  scale:{ground:14,path:7,road:9,pavement:10,dirt:9,rock:11},   // world units per texture tile
  seeds:{ground:20261213,path:20261214,road:20261215,pavement:20261216,dirt:20261217,rock:20261218},
  normalStrength:{ground:.7,path:.9,road:1.6,pavement:1.1,dirt:.8,rock:1.3},
  roughnessBase:{ground:.96,path:.97,road:.92,pavement:.9,dirt:.94,rock:.9}
};
function tierSize(){
  try{
    var o=parseInt(localStorage.getItem('eou-terrain-tier')||'',10);
    if(o===1024||o===2048||o===4096) return o;
    var s=JSON.parse(localStorage.getItem('echoes-of-unity-settings-v1')||'{}');
    if(s.quality==='quality') return 2048;
  }catch(e){}
  return 1024; // phone-sensible default
}
function rng(seed){var a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
/* Periodic value noise: lattice wraps, so fbm tiles seamlessly. */
function makeNoise(seed){
  var grids={};
  function grid(n){
    if(grids[n])return grids[n];
    var r=rng(seed+n*7919),g=new Float32Array(n*n);
    for(var i=0;i<n*n;i++)g[i]=r();
    grids[n]=g;return g;
  }
  function sample(n,u,v){
    var g=grid(n),x=u*n,y=v*n,x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;
    fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    var x1=(x0+1)%n,y1=(y0+1)%n;x0=((x0%n)+n)%n;y0=((y0%n)+n)%n;
    var a=g[y0*n+x0],b=g[y0*n+x1],c=g[y1*n+x0],d=g[y1*n+x1];
    return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;
  }
  return function(u,v,oct){
    var s=0,amp=.55,n=4,tot=0;
    for(var o=0;o<(oct||4);o++){s+=sample(n,u,v)*amp;tot+=amp;amp*=.5;n*=2;}
    return s/tot;
  };
}
function lerp(a,b,t){return a+(b-a)*t;}
function mixc(c1,c2,t){return[lerp(c1[0],c2[0],t),lerp(c1[1],c2[1],t),lerp(c1[2],c2[2],t)];}
function css(c,a){return 'rgba('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+','+(a==null?1:a)+')';}

/* Base fill at 256px (broad variation only), upscaled smooth —
   features drawn afterwards carry the fine detail. */
function baseFill(ctx,S,fn){
  var B=256,tmp=document.createElement('canvas');tmp.width=tmp.height=B;
  var tg=tmp.getContext('2d'),img=tg.createImageData(B,B),d=img.data;
  for(var y=0;y<B;y++)for(var x=0;x<B;x++){
    var c=fn(x/B,y/B),i=(y*B+x)*4;
    d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
  }
  tg.putImageData(img,0,0);
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(tmp,0,0,S,S);
}
/* Wrap-draw helper: fn(g,dx,dy) at 9 offsets. */
function wrapped(S,x,y,margin,fn){
  // only offsets that can actually reach the tile (speed: most
  // features draw once, edge features draw their continuations)
  for(var oy=-1;oy<=1;oy++)for(var ox=-1;ox<=1;ox++){
    if(ox<0&&x>margin)continue; if(ox>0&&x<S-margin)continue;
    if(oy<0&&y>margin)continue; if(oy>0&&y<S-margin)continue;
    fn(ox*S,oy*S);
  }
}

var BUILDERS={
ground:function(A,H,R,S,r,noise){
  var dark=[58,96,44],mid=[92,138,62],light=[140,178,92],dry=[150,158,92];
  baseFill(A,S,function(u,v){
    var n=noise(u,v,4),n2=noise(u+.37,v+.61,3);
    var c=mixc(dark,mid,Math.min(1,n*1.5));
    c=mixc(c,light,Math.max(0,n2-.55)*1.1);
    c=mixc(c,dry,Math.max(0,noise(u+.8,v+.2,2)-.68)*1.4);
    return c;
  });
  baseFill(H,S,function(u,v){var v2=110+noise(u,v,4)*50;return[v2,v2,v2];});
  baseFill(R,S,function(u,v){var v2=238+noise(u,v,3)*14;return[v2,v2,v2];});
  var k=S/1024,i,x,y;
  // bare-earth patches (sparse, soft)
  for(i=0;i<26*k*k+8;i++){x=r()*S;y=r()*S;var rad=(14+r()*38)*k,prot=r()*3;
    wrapped(S,x,y,150*k,function(dx,dy){
      var g=A.createRadialGradient(x+dx,y+dy,1,x+dx,y+dy,rad);
      g.addColorStop(0,'rgba(128,104,70,.20)');g.addColorStop(1,'rgba(128,104,70,0)');
      A.fillStyle=g;A.beginPath();A.ellipse(x+dx,y+dy,rad,rad*.7,prot,0,7);A.fill();
    });}
  // clustered tufts + blades
  var tufts=Math.round(420*k*k);
  for(i=0;i<tufts;i++){
    x=r()*S;y=r()*S;var blades=5+(r()*7|0),tone=r(),bp=[];
    for(var bb=0;bb<blades;bb++)bp.push([(r()-.5)*16*k,(r()-.5)*10*k,(7+r()*13)*k,(r()-.5)*7*k,r()]);
    wrapped(S,x,y,150*k,function(dx,dy){
      for(var b=0;b<blades;b++){
        var bx=x+dx+bp[b][0],by=y+dy+bp[b][1],l=bp[b][2],lean=bp[b][3];
        A.strokeStyle=css(mixc([52,92,40],[158,196,104],tone*.7+bp[b][4]*.3),.75);
        A.lineWidth=Math.max(1,1.6*k);A.beginPath();A.moveTo(bx,by);
        A.quadraticCurveTo(bx+lean*.4,by-l*.6,bx+lean,by-l);A.stroke();
        H.strokeStyle='rgba(210,210,210,.5)';H.lineWidth=Math.max(1,1.4*k);
        H.beginPath();H.moveTo(bx,by);H.lineTo(bx+lean,by-l);H.stroke();
      }
    });
  }
  // loose blades everywhere (fine detail)
  var loose=Math.round(5200*k*k);
  A.lineWidth=Math.max(1,1.2*k);
  for(i=0;i<loose;i++){x=r()*S;y=r()*S;var l2=(4+r()*8)*k,ln=(r()-.5)*4*k;
    A.strokeStyle=css(mixc([64,106,48],[168,204,116],r()),.55);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.moveTo(x+dx,y+dy);A.lineTo(x+dx+ln,y+dy-l2);A.stroke();});
  }
  // clover + sparse tiny flowers + pebbles + leaf litter
  for(i=0;i<Math.round(240*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css([74,128,66],.8);
    wrapped(S,x,y,150*k,function(dx,dy){for(var c2=0;c2<3;c2++){A.beginPath();
      A.arc(x+dx+Math.cos(c2*2.1)*3*k,y+dy+Math.sin(c2*2.1)*3*k,2.6*k,0,7);A.fill();}});}
  var flowerCols=[[246,240,220],[244,205,92],[232,168,196],[196,178,240]];
  for(i=0;i<Math.round(70*k*k)+6;i++){x=r()*S;y=r()*S;var fc=flowerCols[(r()*4)|0];
    wrapped(S,x,y,150*k,function(dx,dy){
      A.fillStyle=css(fc,.95);
      for(var p=0;p<5;p++){A.beginPath();A.arc(x+dx+Math.cos(p*1.257)*3.2*k,y+dy+Math.sin(p*1.257)*3.2*k,2.4*k,0,7);A.fill();}
      A.fillStyle='rgba(240,190,70,1)';A.beginPath();A.arc(x+dx,y+dy,1.8*k,0,7);A.fill();
    });}
  for(i=0;i<Math.round(130*k*k);i++){x=r()*S;y=r()*S;var pr=(2+r()*4)*k,prot=r()*3,pcol=r();
    wrapped(S,x,y,150*k,function(dx,dy){
      A.fillStyle=css(mixc([150,144,130],[196,188,168],pcol),.9);
      A.beginPath();A.ellipse(x+dx,y+dy,pr,pr*.72,prot,0,7);A.fill();
      H.fillStyle='rgba(225,225,225,.8)';H.beginPath();H.ellipse(x+dx,y+dy,pr,pr*.72,0,0,7);H.fill();
    });}
  for(i=0;i<Math.round(160*k*k);i++){x=r()*S;y=r()*S;var lrot=r()*3;
    A.fillStyle=css(mixc([140,108,62],[178,142,84],r()),.5);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.ellipse(x+dx,y+dy,4*k,2*k,lrot,0,7);A.fill();});}
},
path:function(A,H,R,S,r,noise){
  var dark=[122,94,62],mid=[156,124,84],light=[188,156,110];
  baseFill(A,S,function(u,v){
    var n=noise(u,v,4),c=mixc(dark,mid,Math.min(1,n*1.45));
    return mixc(c,light,Math.max(0,noise(u+.5,v+.3,3)-.6)*1.2);
  });
  baseFill(H,S,function(u,v){var v2=105+noise(u,v,4)*55;return[v2,v2,v2];});
  baseFill(R,S,function(u,v){var v2=242+noise(u,v,3)*10;return[v2,v2,v2];});
  var k=S/1024,i,x,y;
  // compacted worn patches
  for(i=0;i<40*k*k+10;i++){x=r()*S;y=r()*S;var rad=(20+r()*55)*k,prot=r()*3,ptone=r()<.5;
    wrapped(S,x,y,150*k,function(dx,dy){
      var g=A.createRadialGradient(x+dx,y+dy,1,x+dx,y+dy,rad);
      var tone=ptone?'96,72,44':'206,176,128';
      g.addColorStop(0,'rgba('+tone+',.16)');g.addColorStop(1,'rgba('+tone+',0)');
      A.fillStyle=g;A.beginPath();A.ellipse(x+dx,y+dy,rad,rad*.75,prot,0,7);A.fill();
    });}
  // embedded stones, small + medium
  for(i=0;i<Math.round(340*k*k);i++){x=r()*S;y=r()*S;var sr=(3+r()*r()*13)*k,rot=r()*3;
    var sc=mixc([138,128,112],[202,190,166],r());
    wrapped(S,x,y,150*k,function(dx,dy){
      A.fillStyle='rgba(80,60,38,.45)';
      A.beginPath();A.ellipse(x+dx,y+dy+sr*.28,sr,sr*.74,rot,0,7);A.fill();
      A.fillStyle=css(sc,.96);
      A.beginPath();A.ellipse(x+dx,y+dy,sr,sr*.74,rot,0,7);A.fill();
      A.fillStyle='rgba(255,246,224,.18)';
      A.beginPath();A.ellipse(x+dx-sr*.25,y+dy-sr*.28,sr*.55,sr*.36,rot,0,7);A.fill();
      var hg=H.createRadialGradient(x+dx,y+dy,1,x+dx,y+dy,sr);
      hg.addColorStop(0,'rgba(235,235,235,.95)');hg.addColorStop(1,'rgba(120,120,120,0)');
      H.fillStyle=hg;H.beginPath();H.ellipse(x+dx,y+dy,sr,sr*.74,rot,0,7);H.fill();
      R.fillStyle='rgba(205,205,205,.6)';R.beginPath();R.ellipse(x+dx,y+dy,sr,sr*.74,rot,0,7);R.fill();
    });}
  // grit + cracks + straw/root flecks
  for(i=0;i<Math.round(2600*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css(mixc([104,80,52],[214,186,140],r()),.5);
    wrapped(S,x,y,150*k,function(dx,dy){A.fillRect(x+dx,y+dy,Math.max(1,2*k),Math.max(1,1.6*k));});}
  A.lineWidth=Math.max(1,1.3*k);
  for(i=0;i<Math.round(46*k*k);i++){x=r()*S;y=r()*S;var a=r()*6.28,l=(18+r()*44)*k,cmid=(r()-.5)*8*k;
    A.strokeStyle='rgba(84,62,38,.4)';H.strokeStyle='rgba(60,60,60,.55)';H.lineWidth=Math.max(1,1.6*k);
    wrapped(S,x,y,150*k,function(dx,dy){
      A.beginPath();A.moveTo(x+dx,y+dy);
      A.lineTo(x+dx+Math.cos(a)*l*.5,y+dy+Math.sin(a)*l*.5+cmid);
      A.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);A.stroke();
      H.beginPath();H.moveTo(x+dx,y+dy);H.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);H.stroke();
    });}
  // sparse grass flecks (edges of a real path; tile stays repeatable)
  for(i=0;i<Math.round(500*k*k);i++){x=r()*S;y=r()*S;var gl=(4+r()*7)*k,glean=(r()-.5)*4*k;
    A.strokeStyle=css(mixc([76,116,56],[150,186,102],r()),.65);A.lineWidth=Math.max(1,1.3*k);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.moveTo(x+dx,y+dy);A.lineTo(x+dx+glean,y+dy-gl);A.stroke();});}
},
road:function(A,H,R,S,r,noise){
  // recessed earth mortar
  baseFill(A,S,function(u,v){
    var n=noise(u,v,4);return mixc([116,100,74],[150,132,98],n);
  });
  baseFill(H,S,function(u,v){var v2=52+noise(u,v,4)*26;return[v2,v2,v2];});
  baseFill(R,S,function(u,v){var v2=240+noise(u,v,3)*12;return[v2,v2,v2];});
  var k=S/1024,rows=8,rh=S/rows;
  for(var row=0;row<rows;row++){
    var cols=7,cw=S/cols,off=(row%2)?cw*.5:0;
    for(var col=-1;col<cols+1;col++){
      var cx=col*cw+off+cw/2+(r()-.5)*cw*.2,cy=row*rh+rh/2+(r()-.5)*rh*.2;
      var w=cw*(.92+r()*.14),h=rh*(.9+r()*.16),rot=(r()-.5)*.3;
      var radii=[];for(var rp=0;rp<10;rp++)radii.push(.86+r()*.16);
      var tone=mixc([128,122,110],[196,182,156],r());
      if(r()<.3)tone=mixc(tone,[168,148,118],.5);
      wrapped(S,cx,cy,cw,function(dx,dy){
        // stone body: irregular rounded shape
        A.fillStyle=css(tone,1);
        A.beginPath();
        for(var p=0;p<=10;p++){var ang=p/10*6.283,rr=radii[p%10];
          var px=cx+dx+Math.cos(ang+rot)*w/2*rr,py=cy+dy+Math.sin(ang+rot)*h/2*rr;
          if(p===0)A.moveTo(px,py);else A.lineTo(px,py);}
        A.closePath();A.fill();
        var g=A.createRadialGradient(cx+dx-w*.16,cy+dy-h*.2,2,cx+dx,cy+dy,w*.62);
        g.addColorStop(0,'rgba(255,248,228,.20)');g.addColorStop(.7,'rgba(255,248,228,0)');
        g.addColorStop(1,'rgba(70,62,48,.20)');
        A.fillStyle=g;A.beginPath();A.ellipse(cx+dx,cy+dy,w/2,h/2,rot,0,7);A.fill();
        var hg=H.createRadialGradient(cx+dx,cy+dy,2,cx+dx,cy+dy,w*.55);
        hg.addColorStop(0,'rgba(242,242,242,1)');hg.addColorStop(.75,'rgba(190,190,190,.9)');
        hg.addColorStop(1,'rgba(70,70,70,0)');
        H.fillStyle=hg;H.beginPath();H.ellipse(cx+dx,cy+dy,w/2,h/2,rot,0,7);H.fill();
        R.fillStyle='rgba(198,198,198,.55)';
        R.beginPath();R.ellipse(cx+dx,cy+dy,w*.36,h*.36,rot,0,7);R.fill(); // worn centre, subtly smoother
      });
    }
  }
  var i,x,y;
  // moss in some joints + grit
  for(i=0;i<Math.round(420*k*k);i++){x=r()*S;y=r()*S;var mw=(2+r()*5)*k,mh=(1.5+r()*3)*k,mrot=r()*3;
    A.fillStyle=css(mixc([84,116,62],[128,160,88],r()),.5);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.ellipse(x+dx,y+dy,mw,mh,mrot,0,7);A.fill();});}
  for(i=0;i<Math.round(1800*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css(mixc([96,86,70],[220,208,182],r()),.4);
    wrapped(S,x,y,150*k,function(dx,dy){A.fillRect(x+dx,y+dy,Math.max(1,2*k),Math.max(1,1.6*k));});}
},
pavement:function(A,H,R,S,r,noise){
  // joints
  baseFill(A,S,function(u,v){var n=noise(u,v,4);return mixc([112,100,80],[140,126,100],n);});
  baseFill(H,S,function(){return[46,46,46];});
  baseFill(R,S,function(u,v){var v2=236+noise(u,v,3)*12;return[v2,v2,v2];});
  var k=S/1024,rows=5,rh=S/rows,cols=4,cw=S/cols,joint=Math.max(2,S*.006);
  for(var row=0;row<rows;row++){
    var off=(row%2)?cw*.5:0;
    for(var col=-1;col<cols+1;col++){
      var x=col*cw+off,y=row*rh;
      var tone=mixc([196,178,148],[230,216,186],r());
      if(r()<.25)tone=mixc(tone,[206,188,158],.6);
      var mots=[];for(var mm=0;mm<7;mm++)mots.push([r(),r(),(14+r()*40)*k,(10+r()*26)*k,r()*3,r()<.5,.05+r()*.07]);
      wrapped(S,x+cw/2,y+rh/2,cw,function(dx,dy){
        A.fillStyle=css(tone,1);
        A.fillRect(x+dx+joint,y+dy+joint,cw-joint*2,rh-joint*2);
        // subtle per-slab mottling + edge wear
        for(var m=0;m<7;m++){
          A.fillStyle='rgba('+(mots[m][5]?'255,250,236':'150,134,106')+','+mots[m][6]+')';
          A.beginPath();A.ellipse(x+dx+mots[m][0]*cw,y+dy+mots[m][1]*rh,mots[m][2],mots[m][3],mots[m][4],0,7);A.fill();
        }
        A.strokeStyle='rgba(255,252,240,.35)';A.lineWidth=Math.max(1,2*k);
        A.strokeRect(x+dx+joint+1,y+dy+joint+1,cw-joint*2-2,rh-joint*2-2);
        H.fillStyle='rgb(205,205,205)';
        H.fillRect(x+dx+joint,y+dy+joint,cw-joint*2,rh-joint*2);
        var hg=H.createLinearGradient(x+dx,y+dy,x+dx,y+dy+rh);
        hg.addColorStop(0,'rgba(255,255,255,.25)');hg.addColorStop(1,'rgba(0,0,0,.18)');
        H.fillStyle=hg;H.fillRect(x+dx+joint,y+dy+joint,cw-joint*2,rh-joint*2);
        R.fillStyle='rgba(205,205,205,.5)';
        R.fillRect(x+dx+cw*.2,y+dy+rh*.2,cw*.6,rh*.6);
      });
    }
  }
  var i,x,y;
  // fine cracks + restrained moss in joints + grit
  A.lineWidth=Math.max(1,1.2*k);
  for(i=0;i<Math.round(30*k*k);i++){x=r()*S;y=r()*S;var a=r()*6.28,l=(16+r()*40)*k,cmid=(r()-.5)*6*k;
    A.strokeStyle='rgba(110,96,74,.45)';H.strokeStyle='rgba(70,70,70,.6)';H.lineWidth=Math.max(1,1.4*k);
    wrapped(S,x,y,150*k,function(dx,dy){
      A.beginPath();A.moveTo(x+dx,y+dy);
      A.lineTo(x+dx+Math.cos(a)*l*.5,y+dy+Math.sin(a)*l*.5+cmid);
      A.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);A.stroke();
      H.beginPath();H.moveTo(x+dx,y+dy);H.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);H.stroke();
    });}
  for(i=0;i<Math.round(200*k*k);i++){
    // snap moss to joint lines
    var onRow=r()<.5;
    x=onRow?r()*S:((r()*cols|0)*cw+((r()<.5)?0:cw*.5));
    y=onRow?(r()*rows|0)*rh:r()*S;
    var mw=(2+r()*5)*k,mh=(1.5+r()*3)*k,mrot=r()*3;
    A.fillStyle=css(mixc([92,124,70],[136,168,96],r()),.45);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.ellipse(x+dx,y+dy,mw,mh,mrot,0,7);A.fill();});}
  for(i=0;i<Math.round(1400*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css(mixc([160,146,120],[246,238,218],r()),.35);
    wrapped(S,x,y,150*k,function(dx,dy){A.fillRect(x+dx,y+dy,Math.max(1,1.8*k),Math.max(1,1.4*k));});}
},
/* V2.6.37 ground proof variants — same generator family, own seeds.
   'dirt': bare worn earth for splat patches and the waterline mud
   band. 'rock': strata stone for slopes and high ground. Both are
   sampled by the ground shader only; they are not world materials. */
dirt:function(A,H,R,S,r,noise){
  var dark=[104,78,50],mid=[138,106,70],light=[170,136,94],dry=[188,162,112];
  baseFill(A,S,function(u,v){
    var n=noise(u,v,4),n2=noise(u+.43,v+.17,3);
    var c=mixc(dark,mid,Math.min(1,n*1.5));
    c=mixc(c,light,Math.max(0,n2-.52)*1.15);
    c=mixc(c,dry,Math.max(0,noise(u+.15,v+.83,2)-.66)*1.3);
    return c;
  });
  baseFill(H,S,function(u,v){var v2=104+noise(u,v,4)*44;return[v2,v2,v2];});
  baseFill(R,S,function(u,v){var v2=228+noise(u,v,3)*18;return[v2,v2,v2];});
  var k=S/1024,i,x,y;
  // clods: soft lumps with a lit top and their own height bump
  for(i=0;i<Math.round(300*k*k);i++){x=r()*S;y=r()*S;var cr=(5+r()*r()*16)*k,crot=r()*3,ct=r();
    wrapped(S,x,y,150*k,function(dx,dy){
      A.fillStyle=css(mixc([96,70,44],[176,142,98],ct),.5);
      A.beginPath();A.ellipse(x+dx,y+dy,cr,cr*.78,crot,0,7);A.fill();
      A.fillStyle='rgba(255,240,210,.10)';
      A.beginPath();A.ellipse(x+dx-cr*.2,y+dy-cr*.24,cr*.55,cr*.4,crot,0,7);A.fill();
      var hg=H.createRadialGradient(x+dx,y+dy,1,x+dx,y+dy,cr);
      hg.addColorStop(0,'rgba(228,228,228,.75)');hg.addColorStop(1,'rgba(110,110,110,0)');
      H.fillStyle=hg;H.beginPath();H.ellipse(x+dx,y+dy,cr,cr*.78,crot,0,7);H.fill();
    });}
  // small embedded stones (sparser than the path's)
  for(i=0;i<Math.round(150*k*k);i++){x=r()*S;y=r()*S;var sr=(2.5+r()*r()*9)*k,srot=r()*3;
    var sc=mixc([134,124,108],[198,186,162],r());
    wrapped(S,x,y,150*k,function(dx,dy){
      A.fillStyle='rgba(74,56,34,.4)';
      A.beginPath();A.ellipse(x+dx,y+dy+sr*.26,sr,sr*.72,srot,0,7);A.fill();
      A.fillStyle=css(sc,.95);
      A.beginPath();A.ellipse(x+dx,y+dy,sr,sr*.72,srot,0,7);A.fill();
      var hg2=H.createRadialGradient(x+dx,y+dy,1,x+dx,y+dy,sr);
      hg2.addColorStop(0,'rgba(232,232,232,.9)');hg2.addColorStop(1,'rgba(120,120,120,0)');
      H.fillStyle=hg2;H.beginPath();H.ellipse(x+dx,y+dy,sr,sr*.72,srot,0,7);H.fill();
    });}
  // cracks
  A.lineWidth=Math.max(1,1.3*k);
  for(i=0;i<Math.round(26*k*k);i++){x=r()*S;y=r()*S;var a=r()*6.28,l=(16+r()*40)*k,cmid=(r()-.5)*8*k;
    A.strokeStyle='rgba(78,56,32,.38)';H.strokeStyle='rgba(58,58,58,.5)';H.lineWidth=Math.max(1,1.6*k);
    wrapped(S,x,y,150*k,function(dx,dy){
      A.beginPath();A.moveTo(x+dx,y+dy);
      A.lineTo(x+dx+Math.cos(a)*l*.5,y+dy+Math.sin(a)*l*.5+cmid);
      A.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);A.stroke();
      H.beginPath();H.moveTo(x+dx,y+dy);H.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);H.stroke();
    });}
  // grit speckle + sparse straw flecks
  for(i=0;i<Math.round(3200*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css(mixc([88,64,38],[216,188,142],r()),.5);
    wrapped(S,x,y,150*k,function(dx,dy){A.fillRect(x+dx,y+dy,Math.max(1,2*k),Math.max(1,1.6*k));});}
  A.lineWidth=Math.max(1,1.2*k);
  for(i=0;i<Math.round(260*k*k);i++){x=r()*S;y=r()*S;var fl=(4+r()*8)*k,fa=(r()-.5)*1.2;
    A.strokeStyle=css(mixc([168,138,84],[206,178,120],r()),.6);
    wrapped(S,x,y,150*k,function(dx,dy){A.beginPath();A.moveTo(x+dx,y+dy);A.lineTo(x+dx+Math.cos(fa)*fl,y+dy+Math.sin(fa)*fl);A.stroke();});}
},
rock:function(A,H,R,S,r,noise){
  var dark=[92,90,84],mid=[126,122,112],light=[166,160,146],warm=[148,136,114];
  function strata(u,v){return .5+.5*Math.sin((v+noise(u,v,3)*.07)*25.13);}
  baseFill(A,S,function(u,v){
    var n=noise(u,v,4);
    var c=mixc(dark,mid,Math.min(1,n*1.5));
    c=mixc(c,light,Math.max(0,noise(u+.31,v+.67,3)-.55)*1.1);
    c=mixc(c,warm,Math.max(0,noise(u+.77,v+.21,2)-.7)*1.1);
    var s=1+(strata(u,v)-.5)*.26; // banded strata shading, ±13%
    return [c[0]*s,c[1]*s,c[2]*s];
  });
  baseFill(H,S,function(u,v){var v2=96+noise(u,v,4)*52+(strata(u,v)-.5)*26;return[v2,v2,v2];});
  baseFill(R,S,function(u,v){var v2=226+noise(u,v,3)*20;return[v2,v2,v2];});
  var k=S/1024,i,x,y;
  // slabs: irregular rounded stones, top-lit, strong height
  for(i=0;i<Math.round(90*k*k);i++){x=r()*S;y=r()*S;
    var sw=(20+r()*r()*46)*k,sh=sw*(.55+r()*.4),srot=(r()-.5)*.9;
    var radii=[];for(var rp=0;rp<10;rp++)radii.push(.84+r()*.18);
    var tone=mixc([110,106,96],[188,180,160],r());
    if(r()<.3)tone=mixc(tone,[150,134,108],.45);
    wrapped(S,x,y,200*k,function(dx,dy){
      A.fillStyle=css(tone,1);
      A.beginPath();
      for(var p=0;p<=10;p++){var ang=p/10*6.283,rr=radii[p%10];
        var px=x+dx+Math.cos(ang+srot)*sw/2*rr,py=y+dy+Math.sin(ang+srot)*sh/2*rr;
        if(p===0)A.moveTo(px,py);else A.lineTo(px,py);}
      A.closePath();A.fill();
      A.strokeStyle='rgba(42,40,36,.38)';A.lineWidth=Math.max(1,1.6*k);A.stroke();
      var g=A.createRadialGradient(x+dx-sw*.16,y+dy-sh*.2,2,x+dx,y+dy,sw*.62);
      g.addColorStop(0,'rgba(255,248,228,.20)');g.addColorStop(.7,'rgba(255,248,228,0)');
      g.addColorStop(1,'rgba(60,56,48,.22)');
      A.fillStyle=g;A.beginPath();A.ellipse(x+dx,y+dy,sw/2,sh/2,srot,0,7);A.fill();
      var hg=H.createRadialGradient(x+dx,y+dy,2,x+dx,y+dy,sw*.55);
      hg.addColorStop(0,'rgba(240,240,240,.95)');hg.addColorStop(.75,'rgba(185,185,185,.85)');
      hg.addColorStop(1,'rgba(70,70,70,0)');
      H.fillStyle=hg;H.beginPath();H.ellipse(x+dx,y+dy,sw/2,sh/2,srot,0,7);H.fill();
      R.fillStyle='rgba(206,206,206,.4)';
      R.beginPath();R.ellipse(x+dx,y+dy,sw*.34,sh*.34,srot,0,7);R.fill();
    });}
  // cracks in albedo + height
  A.lineWidth=Math.max(1,1.4*k);
  for(i=0;i<Math.round(40*k*k);i++){x=r()*S;y=r()*S;var ca=r()*6.28,cl=(20+r()*52)*k,cmid=(r()-.5)*9*k;
    A.strokeStyle='rgba(52,50,44,.45)';H.strokeStyle='rgba(48,48,48,.6)';H.lineWidth=Math.max(1,1.8*k);
    wrapped(S,x,y,200*k,function(dx,dy){
      A.beginPath();A.moveTo(x+dx,y+dy);
      A.lineTo(x+dx+Math.cos(ca)*cl*.5,y+dy+Math.sin(ca)*cl*.5+cmid);
      A.lineTo(x+dx+Math.cos(ca)*cl,y+dy+Math.sin(ca)*cl);A.stroke();
      H.beginPath();H.moveTo(x+dx,y+dy);H.lineTo(x+dx+Math.cos(ca)*cl,y+dy+Math.sin(ca)*cl);H.stroke();
    });}
  // speckle grit
  for(i=0;i<Math.round(2600*k*k);i++){x=r()*S;y=r()*S;
    A.fillStyle=css(mixc([70,68,60],[226,220,200],r()),.45);
    wrapped(S,x,y,200*k,function(dx,dy){A.fillRect(x+dx,y+dy,Math.max(1,2*k),Math.max(1,1.6*k));});}
}
};

function normalFromHeight(heightCanvas,S,strength){
  var src=heightCanvas.getContext('2d').getImageData(0,0,S,S).data;
  var out=document.createElement('canvas');out.width=out.height=S;
  var og=out.getContext('2d'),img=og.createImageData(S,S),d=img.data;
  function h(x,y){return src[(((y+S)%S)*S+((x+S)%S))*4]/255;}
  for(var y=0;y<S;y++)for(var x=0;x<S;x++){
    var dx=(h(x+1,y)-h(x-1,y))*strength;
    var dy=(h(x,y+1)-h(x,y-1))*strength;
    // image y is down, texture v is up (flipY): green = +dy_image
    var inv=1/Math.sqrt(dx*dx+dy*dy+1),i=(y*S+x)*4;
    d[i]=(-dx*inv*.5+.5)*255;d[i+1]=(dy*inv*.5+.5)*255;d[i+2]=(inv*.5+.5)*255;d[i+3]=255;
  }
  og.putImageData(img,0,0);return out;
}
function downscale(canvas,S){
  if(canvas.width===S)return canvas;
  var c=document.createElement('canvas');c.width=c.height=S;
  var g=c.getContext('2d');g.imageSmoothingEnabled=true;g.drawImage(canvas,0,0,S,S);return c;
}
function generate(name,size){
  size=size||tierSize();
  var S=size,seed=CONFIG.seeds[name],r=rng(seed),noise=makeNoise(seed);
  function mk(){var c=document.createElement('canvas');c.width=c.height=S;return c;}
  var aC=mk(),hC=mk(),rC=mk();
  BUILDERS[name](aC.getContext('2d'),hC.getContext('2d'),rC.getContext('2d'),S,r,noise);
  var aux=Math.max(256,S/2);
  var nC=normalFromHeight(downscale(hC,aux),aux,CONFIG.normalStrength[name]*2.2);
  return {albedo:aC,height:hC,normal:nC,roughness:downscale(rC,aux),size:S,seed:seed};
}

/* ---- Three.js integration (shared, cached) ---- */
var cache={},matCache={},genMs={};
function textures(name){
  if(cache[name])return cache[name];
  var t0=performance.now(),gen=generate(name);
  genMs[name]=Math.round(performance.now()-t0);
  function tex(canvas,srgb){
    var t=new THREE.CanvasTexture(canvas);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=8;t.generateMipmaps=true;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
    if(srgb&&'colorSpace'in t&&THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;
    t.userData.terrain=name;return t;
  }
  cache[name]={gen:gen,map:tex(gen.albedo,true),normalMap:tex(gen.normal,false),roughnessMap:tex(gen.roughness,false)};
  return cache[name];
}
/* V2.6.37 ground proof: splat variants at a fixed 512 (they are
   detail layers, not primary materials — half the phone tier is
   plenty) and the shared world-space noise texture. The noise
   texture packs three independent periodic fBm fields (R/G/B);
   its fields are evaluated at 256 and upscaled, like baseFill. */
var varCache={};
function variantTextures(name){
  if(varCache[name])return varCache[name];
  var t0=performance.now(),gen=generate(name,512);
  genMs[name]=Math.round(performance.now()-t0);
  function tex(canvas,srgb){
    var t=new THREE.CanvasTexture(canvas);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=8;t.generateMipmaps=true;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
    if(srgb&&'colorSpace'in t&&THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;
    t.userData.terrain=name;return t;
  }
  varCache[name]={gen:gen,map:tex(gen.albedo,true),normalMap:tex(gen.normal,false),roughnessMap:tex(gen.roughness,false)};
  return varCache[name];
}
var macroTex=null;
function macroTexture(){
  if(macroTex)return macroTex;
  var B=256,S=512;
  var nA=makeNoise(20261219),nB=makeNoise(20261227),nC=makeNoise(20261303);
  var tmp=document.createElement('canvas');tmp.width=tmp.height=B;
  var tg=tmp.getContext('2d'),img=tg.createImageData(B,B),d=img.data;
  for(var y=0;y<B;y++)for(var x=0;x<B;x++){
    var i=(y*B+x)*4;
    d[i]=nA(x/B,y/B,4)*255;
    d[i+1]=nB(x/B,y/B,4)*255;
    d[i+2]=nC(x/B,y/B,3)*255;
    d[i+3]=255;
  }
  tg.putImageData(img,0,0);
  var c=document.createElement('canvas');c.width=c.height=S;
  var g=c.getContext('2d');g.imageSmoothingEnabled=true;g.drawImage(tmp,0,0,S,S);
  var t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.userData.terrain='macro';
  macroTex=t;return t;
}
/* V3.2.17 (shipped; proofed 2026-12-27 as the polish proof):
   near-camera detail layer for the ground. A 512px tileable
   grain (two fBm fields +
   fine speckle), sampled in the ground shader at ~2.9-unit
   world scale and faded OUT with camera distance (full under
   20 m, gone by 45 m) so it can neither shimmer at range nor
   cost anything visible far away — it only exists to give the
   ground tooth at boot level, where the 14-unit base tile
   reads flat. Neutral luminance data (no sRGB): the shader
   turns it into a ±22% multiplier, gentler on non-grass
   (snow/sand/rock) via the biome grass factor. ~1.4 MB GPU
   with mips.
   Strengthened pass (Phil's verdict on v1: "make the ground
   detail stronger first"): v1 was ±11% at a 2-unit scale and
   read too subtle in pair D. This version doubles the amplitude to ±22%, enlarges the
   grain (0.5 -> 0.34 world scale) and drops the finest noise
   octave + most of the per-pixel speckle, so the stronger
   swing reads as soft ground blotches, not TV static. */
var detailTex=null;
function detailTexture(){
  if(detailTex)return detailTex;
  var S=512;
  var nA=makeNoise(20261231),nB=makeNoise(20261337),r=rng(20261241);
  var c=document.createElement('canvas');c.width=c.height=S;
  var g=c.getContext('2d'),img=g.createImageData(S,S),d=img.data;
  for(var y=0;y<S;y++)for(var x=0;x<S;x++){
    var u=x/S,v=y/S;
    // V2: both fields at 4 octaves (no lattice-64 octave) and
    // speckle cut to ±0.03 — at the stronger v2 amplitude the
    // finest octave would read as static, not ground texture.
    var f=nA(u,v,4)*0.60+nB(u,v,4)*0.40+(r()-0.5)*0.06;
    f=Math.max(0,Math.min(1,f));
    var b=Math.round(f*255),i=(y*S+x)*4;
    d[i]=b;d[i+1]=b;d[i+2]=b;d[i+3]=255;
  }
  g.putImageData(img,0,0);
  var t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.userData.terrain='detail';
  detailTex=t;return t;
}
/* V3.2.10: clone cache. material() caches MATERIALS by tint, so
   every tinted town floor used to clone the same terrain set
   again — 23 paveRect tints produced 23 identical triples of the
   pavement set (1024px albedo + 512px normal + 512px roughness
   ≈ 184 MB of duplicate GPU uploads, measured in the fix-v3210
   census). A clone's pixels and parameters depend only on
   (source texture, repeat), never on the material's tint, so
   identical clones are now shared: one GPU upload per signature.
   Callers never mutate a cloneTex result (the feather clone in
   material() is a separate, uncached path), so sharing is
   behaviour-identical. */
var cloneCache={};
function cloneTex(t,rx,ry){
  var ck=t.uuid+'|'+rx+'|'+ry;
  if(cloneCache[ck])return cloneCache[ck];
  var c=t.clone();c.needsUpdate=true;
  c.wrapS=c.wrapT=THREE.RepeatWrapping;c.repeat.set(rx,ry);c.anisotropy=t.anisotropy;
  if(t.colorSpace)c.colorSpace=t.colorSpace;
  c.userData.terrain=t.userData.terrain;
  cloneCache[ck]=c;return c;
}
var featherTex=null;
function feather(){ // alpha feather across u (road/path edges melt into grass)
  if(featherTex)return featherTex;
  var c=document.createElement('canvas');c.width=256;c.height=4;
  var g=c.getContext('2d'),gr=g.createLinearGradient(0,0,256,0);
  gr.addColorStop(0,'#000');gr.addColorStop(.14,'#fff');gr.addColorStop(.86,'#fff');gr.addColorStop(1,'#000');
  g.fillStyle=gr;g.fillRect(0,0,256,4);
  featherTex=new THREE.CanvasTexture(c);
  featherTex.wrapS=featherTex.wrapT=THREE.ClampToEdgeWrapping;
  return featherTex;
}
/* material(name, tintHex, repeatX, repeatY, opts{vertexColors,featherU,featherV,roughness,boost}) */
function material(name,tint,rx,ry,opts){
  opts=opts||{};
  var key=[name,tint,rx.toFixed(3),ry.toFixed(3),opts.vertexColors?1:0,opts.groundBlend?1:0,opts.featherU?1:0,opts.featherV?1:0,opts.boost||''].join('|');
  if(matCache[key])return matCache[key];
  var tx=textures(name);
  var m=new THREE.MeshStandardMaterial({
    color:tint==null?0xffffff:tint,
    roughness:opts.roughness||1,metalness:0,
    map:cloneTex(tx.map,rx,ry),
    normalMap:cloneTex(tx.normalMap,rx,ry),
    roughnessMap:cloneTex(tx.roughnessMap,rx,ry)
  });
  m.normalScale=new THREE.Vector2(.55,.55);
  if(opts.boost)m.color.setRGB(opts.boost[0],opts.boost[1],opts.boost[2]);
  if(opts.vertexColors)m.vertexColors=true;
  if(opts.groundBlend){
    // Biome vertex colours rule (unchanged): grassy vertices take
    // the full ground albedo (boosted to its average), snow/sand/
    // rock vertices take only its luminance detail, so Frostmere
    // stays white and beaches stay sand. V2.6.37 ground proof:
    // the texture that rule now reads is a procedural splat blend
    // (ground / dirt / rock by slope, height and noise) with
    // no-tile repetition hiding on the base layer, dual-scale
    // UDN-blended normals, and a ~260-unit macro tint/roughness
    // drift — see the header note. Added fragment cost over the
    // old hook: +8 texture fetches (no-tile second sample, dirt
    // and rock albedo+normal, two noise-texture samples, one
    // large-scale normal sample); variant roughness is a constant
    // per layer so it costs no fetches.
    var b=opts.boost||[1,1,1];
    m.onBeforeCompile=function(sh){
      var dv=variantTextures('dirt'),rv=variantTextures('rock');
      sh.uniforms.uEouNoise={value:macroTexture()};
      sh.uniforms.uEouDetail={value:detailTexture()};
      sh.uniforms.uEouDirtMap={value:dv.map};
      sh.uniforms.uEouDirtNrm={value:dv.normalMap};
      sh.uniforms.uEouRockMap={value:rv.map};
      sh.uniforms.uEouRockNrm={value:rv.normalMap};
      sh.vertexShader=('varying vec3 vEouWPos;\nvarying vec3 vEouWNrm;\n')+sh.vertexShader
        .replace('#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nvEouWNrm=normalize(mat3(modelMatrix)*objectNormal);')
        .replace('#include <begin_vertex>',
          '#include <begin_vertex>\nvEouWPos=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader=(
        'varying vec3 vEouWPos;\n'+
        'varying vec3 vEouWNrm;\n'+
        'uniform sampler2D uEouNoise;\n'+
        'uniform sampler2D uEouDetail;\n'+
        'uniform sampler2D uEouDirtMap;\n'+
        'uniform sampler2D uEouDirtNrm;\n'+
        'uniform sampler2D uEouRockMap;\n'+
        'uniform sampler2D uEouRockNrm;\n'+
        'vec3 eouNrmTS;\n'+
        'float eouRghF;\n'+
        'float eouSum3(vec3 v){return v.x+v.y+v.z;}\n'+
        // Inigo Quilez no-tile: two hash-offset samples of the same
        // tile, blended by a low-frequency noise index; textureGrad
        // keeps the mip selection identical to the un-offset sample.
        'vec4 eouNoTile(sampler2D samp,vec2 uv){\n'+
        '  float k=texture2D(uEouNoise,vEouWPos.xz*0.006).r;\n'+
        '  float l=k*8.0; float f=fract(l); float ia=floor(l); float ib=ia+1.0;\n'+
        '  vec2 offa=sin(vec2(3.0,7.0)*ia)*0.4;\n'+
        '  vec2 offb=sin(vec2(3.0,7.0)*ib)*0.4;\n'+
        '  vec2 dx=dFdx(uv); vec2 dy=dFdy(uv);\n'+
        '  vec3 ca=textureGrad(samp,uv+offa,dx,dy).rgb;\n'+
        '  vec3 cb=textureGrad(samp,uv+offb,dx,dy).rgb;\n'+
        '  return vec4(mix(ca,cb,smoothstep(0.2,0.8,f-0.1*eouSum3(ca-cb))),1.0);\n'+
        '}\n'+
        // UDN blend (Stephen Hill): detail normal n1 over broad n2.
        'vec3 eouUDN(vec3 n1,vec3 n2){return normalize(vec3(n1.xy+n2.xy,n1.z*n2.z));}\n'
      )+sh.fragmentShader
        .replace('#include <map_fragment>',
          'vec2 eouDirtUv=vMapUv*1.5556;\n'+           // dirt tile = 9 units (ground tile is 14)
          'vec2 eouRockUv=vMapUv*1.2727;\n'+           // rock tile = 11 units
          'vec4 eouMacro=texture2D(uEouNoise,vEouWPos.xz*0.003846);\n'+  // ~260-unit macro field
          'vec4 eouMacro2=texture2D(uEouNoise,vEouWPos.xz*0.0011);\n'+  // V3.2.17: ~900-unit very-broad field
          'vec4 eouPatch=texture2D(uEouNoise,vEouWPos.xz*0.02941+0.371);\n'+ // ~34-unit patch field
          'float eouSlope=1.0-normalize(vEouWNrm).y;\n'+
          'float eouRockW=smoothstep(0.13,0.30,eouSlope);\n'+
          'eouRockW=max(eouRockW,smoothstep(5.5,9.5,vEouWPos.y)*smoothstep(0.05,0.16,eouSlope)*0.85);\n'+
          'float eouGrass=smoothstep(0.02,0.16,vColor.g-max(vColor.r,vColor.b));\n'+
          'float eouDirtW=smoothstep(0.57,0.70,eouPatch.g)*(1.0-eouRockW)*mix(0.30,1.0,eouGrass);\n'+
          'float eouMud=smoothstep(1.15,0.30,vEouWPos.y)*smoothstep(0.47,0.60,eouPatch.b)*(1.0-eouRockW)*mix(0.40,1.0,eouGrass);\n'+
          'eouDirtW=max(eouDirtW,eouMud*0.75);\n'+
          'vec3 eouAlb=mix(eouNoTile(map,vMapUv).rgb,texture2D(uEouDirtMap,eouDirtUv).rgb,eouDirtW);\n'+
          'eouAlb=mix(eouAlb,texture2D(uEouRockMap,eouRockUv).rgb,eouRockW);\n'+
          'float eouLum=dot(eouAlb,vec3(0.299,0.587,0.114));\n'+
          'vec3 eouDetail=mix(vec3(0.72+eouLum*0.55),eouAlb*vec3('+b[0]+','+b[1]+','+b[2]+'),eouGrass);\n'+
          'eouDetail*=0.88+eouMacro.r*0.24;\n'+   // V3.2.17: macro swing ±7% -> ±12%
          'eouDetail*=0.95+eouMacro2.b*0.10;\n'+  // V3.2.17: very-broad patchiness ±5%
          'eouDetail*=mix(vec3(1.0),vec3(1.06,1.0,0.86),(eouMacro.g-0.5)*0.5);\n'+
          'diffuseColor.rgb*=eouDetail;\n'+
          // V3.2.17: near-camera detail grain. vViewPosition
          // length is the view distance; the layer is full under
          // 20 m and gone by 45 m, so at range (and from the
          // balloon) only the strengthened macro fields speak.
          // Amplitude is halved where the biome grass factor is
          // low, so snow and sand get a whisper, not a crunch.
          // V2: ±11% @ 2-unit scale -> ±22% @ ~2.9-unit scale
          // (0.89+det*0.22 -> 0.78+det*0.44; uv 0.5 -> 0.34).
          'float eouDetW=(1.0-smoothstep(20.0,45.0,length(vViewPosition)))*mix(0.5,1.0,eouGrass);\n'+
          'if(eouDetW>0.003){ float eouDet=texture2D(uEouDetail,vEouWPos.xz*0.34).r; diffuseColor.rgb*=mix(1.0,0.78+eouDet*0.44,eouDetW); }\n'+
          'vec3 eouN=mix(texture2D(normalMap,vNormalMapUv).xyz*2.0-1.0,texture2D(uEouDirtNrm,eouDirtUv).xyz*2.0-1.0,eouDirtW);\n'+
          'eouN=mix(eouN,texture2D(uEouRockNrm,eouRockUv).xyz*2.0-1.0,eouRockW);\n'+
          'vec3 eouNL=texture2D(normalMap,vNormalMapUv*0.1667).xyz*2.0-1.0;\n'+
          'eouNL.xy*=0.7;\n'+
          'eouN=eouUDN(normalize(eouN),eouNL);\n'+
          'eouN.xy*=normalScale;\n'+
          'eouNrmTS=eouN;\n'+
          'float eouR=mix(texture2D(roughnessMap,vRoughnessMapUv).g,0.94,eouDirtW);\n'+
          'eouR=mix(eouR,0.90,eouRockW);\n'+
          'eouRghF=clamp(eouR+(eouMacro.b-0.5)*0.08,0.05,1.0);')
        .replace('#include <roughnessmap_fragment>',
          'float roughnessFactor = roughness * eouRghF;')
        .replace('#include <normal_fragment_maps>',
          'normal = normalize( tbn * eouNrmTS );');
    };
    m.customProgramCacheKey=function(){return 'eou-ground-v3217';};
  }
  if(opts.featherU||opts.featherV){
    var f=feather().clone();f.needsUpdate=true;
    if(opts.featherV){f.center.set(.5,.5);f.rotation=Math.PI/2;}
    m.alphaMap=f;m.transparent=true;
    m.polygonOffset=true;m.polygonOffsetFactor=-2;m.polygonOffsetUnits=-2;
  }
  m.envMapIntensity=.3;m.userData.envBase=.3;
  matCache[key]=m;return m;
}
function audit(){
  var out={tier:tierSize(),scale:CONFIG.scale,genMs:genMs,materials:{},estGpuMB:0};
  Object.keys(cache).forEach(function(n){
    var g=cache[n].gen;
    var mb=(g.size*g.size*4*1.333 + 2*(g.normal.width*g.normal.height*4*1.333))/1048576;
    out.materials[n]={size:g.size,seed:g.seed,normalSize:g.normal.width,estMB:+mb.toFixed(1)};
    out.estGpuMB+=mb;
  });
  Object.keys(varCache).forEach(function(n){
    var g=varCache[n].gen;
    var mb=(g.size*g.size*4*1.333 + 2*(g.normal.width*g.normal.height*4*1.333))/1048576;
    out.materials[n+'(variant)']={size:g.size,seed:g.seed,normalSize:g.normal.width,estMB:+mb.toFixed(1)};
    out.estGpuMB+=mb;
  });
  if(macroTex){ out.materials['macro-noise']={size:512,estMB:1.4}; out.estGpuMB+=1.4; }
  if(detailTex){ out.materials['detail']={size:512,estMB:1.4}; out.estGpuMB+=1.4; }
  out.estGpuMB=+out.estGpuMB.toFixed(1);
  out.sharedMaterials=Object.keys(matCache).length;
  return out;
}
function exportPNGs(size){
  ['ground','path','road','pavement'].forEach(function(n){
    var g=size?generate(n,size):textures(n).gen;
    [['albedo',g.albedo],['normal',g.normal],['roughness',g.roughness]].forEach(function(p){
      var a=document.createElement('a');
      a.download=n+'_'+p[0]+'.png';a.href=p[1].toDataURL('image/png');a.click();
    });
  });
}
function testArea(scene,x,z,y){
  var g=new THREE.Group(),names=['ground','path','road','pavement'];
  names.forEach(function(n,i){
    var tile=CONFIG.scale[n],size=tile*3;
    var m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),material(n,0xffffff,3,3,{}));
    m.rotation.x=-Math.PI/2;
    m.position.set(x+(i%2)*46,(y||0)+0.12,z+Math.floor(i/2)*46);
    m.receiveShadow=true;m.name='terrain-test-'+n;g.add(m);
  });
  scene.add(g);return g;
}
window.EoUTerrain={config:CONFIG,testArea:testArea,tierSize:tierSize,generate:generate,textures:textures,
  material:material,audit:audit,exportPNGs:exportPNGs,feather:feather,
  variantTextures:variantTextures,macroTexture:macroTexture};
window.__terrainAudit=audit;
window.__groundProof={variantTextures:variantTextures,macroTexture:macroTexture};
})();
