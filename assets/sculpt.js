/* ============================================================
   Echoes of Unity V1.0.0 — foundations
   assets/sculpt.js  (loaded before world.js)

   1. Sculpt — in-code sculpting library: SDF / metaball fused
      surfaces meshed with naive surface nets, smooth gradient
      normals, vertex-colour painting, tapered tubes, leaf
      shards, bevelled boxes, prism roofs, geometry merging.
      Deterministic; geometries cached by key; resolution is a
      parameter so every builder is LOD-friendly.
   2. EoUGLB — minimal GLB loader (the vendored Three r160 has
      AnimationMixer/SkinnedMesh but no GLTFLoader): meshes,
      PBR materials, vertex colours, embedded textures, skins
      + skeletons, animation clips.
   3. EoUAssets — asset manifest with procedural fallback: if a
      GLB is missing or fails to parse the fallback builder is
      used, so the game can never break on a missing model.
   4. Environment lighting — PMREM from a procedural gradient
      sky (no external HDR), tuned to keep Phil's night lift.
   5. Foundations showcase — Leafkit (Blender GLB + sculpt
      fallback), cottage and tree at the new standard, placed
      in a small garden plot in Crosshaven for sign-off.
   ============================================================ */
(function(){
'use strict';

/* ---------------- small helpers ---------------- */
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function sstep(a,b,x){ var t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); }
function lerp(a,b,t){ return a+(b-a)*t; }
function hash3(x,y,z){ var s=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453; return s-Math.floor(s); }
function noise3(x,y,z){
  var xi=Math.floor(x), yi=Math.floor(y), zi=Math.floor(z);
  var xf=x-xi, yf=y-yi, zf=z-zi;
  var u=xf*xf*(3-2*xf), v=yf*yf*(3-2*yf), w=zf*zf*(3-2*zf);
  function h(i,j,k){ return hash3(xi+i, yi+j, zi+k); }
  return lerp(
    lerp(lerp(h(0,0,0),h(1,0,0),u), lerp(h(0,1,0),h(1,1,0),u), v),
    lerp(lerp(h(0,0,1),h(1,0,1),u), lerp(h(0,1,1),h(1,1,1),u), v), w);
}
function col(hex){ return new THREE.Color(hex); }
function mixCol(a,b,t,out){ out.copy(a).lerp(b,t); return out; }

var _cache = {};
function cached(key, make){ if(key && _cache[key]) return _cache[key]; var g=make(); if(key) _cache[key]=g; return g; }

/* ---------------- SDF primitives ----------------
   Each returns f(x,y,z) < 0 inside the surface. Compose with
   smin (smooth union — the metaball fusion), smax (intersection)
   and subtract. */
function sdSphere(cx,cy,cz,r){ return function(x,y,z){ var dx=x-cx,dy=y-cy,dz=z-cz; return Math.sqrt(dx*dx+dy*dy+dz*dz)-r; }; }
function sdEllipsoid(cx,cy,cz,rx,ry,rz){
  return function(x,y,z){
    var dx=(x-cx)/rx, dy=(y-cy)/ry, dz=(z-cz)/rz;
    var k0=Math.sqrt(dx*dx+dy*dy+dz*dz);
    var ex=(x-cx)/(rx*rx), ey=(y-cy)/(ry*ry), ez=(z-cz)/(rz*rz);
    var k1=Math.sqrt(ex*ex+ey*ey+ez*ez);
    return k1>0 ? k0*(k0-1)/k1 : -Math.min(rx,ry,rz);
  };
}
function sdCapsule(ax,ay,az,bx,by,bz,r1,r2){
  var bax=bx-ax, bay=by-ay, baz=bz-az, len2=bax*bax+bay*bay+baz*baz;
  return function(x,y,z){
    var pax=x-ax, pay=y-ay, paz=z-az;
    var h=len2>0 ? clamp((pax*bax+pay*bay+paz*baz)/len2,0,1) : 0;
    var dx=pax-bax*h, dy=pay-bay*h, dz=paz-baz*h;
    return Math.sqrt(dx*dx+dy*dy+dz*dz) - (r1+(r2-r1)*h);
  };
}
function sdRoundBox(cx,cy,cz,hx,hy,hz,r){
  return function(x,y,z){
    var qx=Math.abs(x-cx)-hx+r, qy=Math.abs(y-cy)-hy+r, qz=Math.abs(z-cz)-hz+r;
    var ax=Math.max(qx,0), ay=Math.max(qy,0), az=Math.max(qz,0);
    return Math.sqrt(ax*ax+ay*ay+az*az) + Math.min(Math.max(qx,Math.max(qy,qz)),0) - r;
  };
}
function smin(a,b,k){
  return function(x,y,z){
    var da=a(x,y,z), db=b(x,y,z);
    var h=clamp(0.5+0.5*(db-da)/k,0,1);
    return lerp(db,da,h) - k*h*(1-h);
  };
}
function smax(a,b,k){
  return function(x,y,z){
    var da=a(x,y,z), db=b(x,y,z);
    var h=clamp(0.5-0.5*(db-da)/k,0,1);
    return lerp(db,da,h) + k*h*(1-h);
  };
}
function subtract(a,b,k){ return smax(a, function(x,y,z){ return -b(x,y,z); }, k||0.02); }
function union(list,k){ var f=list[0]; for(var i=1;i<list.length;i++) f=smin(f,list[i],k); return f; }

/* ---------------- surface-nets meshing ----------------
   Naive surface nets: one vertex per sign-changing cell (placed
   at the centroid of its edge crossings), quads between cells
   that share a sign-changing edge. Normals come from the SDF
   gradient, so the fused surface shades smoothly. Vertex
   colours come from paint(x,y,z,nx,ny,nz,outColor). */
function meshSDF(f, bounds, res, paint, cacheKey){
  return cached(cacheKey, function(){
    // V6 hole fix: pad bounds by >1 cell so the surface never touches
    // the grid boundary (boundary quads were dropped -> visible holes),
    // and sample finer so thin features (fingers, ears, tails) survive.
    res=Math.round(res*1.45)+2;
    var _pad=Math.max(bounds[1][0]-bounds[0][0],bounds[1][1]-bounds[0][1],bounds[1][2]-bounds[0][2])/res*1.6;
    var min=[bounds[0][0]-_pad,bounds[0][1]-_pad,bounds[0][2]-_pad];
    var max=[bounds[1][0]+_pad,bounds[1][1]+_pad,bounds[1][2]+_pad];
    var sx=max[0]-min[0], sy=max[1]-min[1], sz=max[2]-min[2];
    var cell=Math.max(sx,sy,sz)/res;
    var nx=Math.max(2,Math.ceil(sx/cell)), ny=Math.max(2,Math.ceil(sy/cell)), nz=Math.max(2,Math.ceil(sz/cell));
    var gx=nx+1, gy=ny+1, gz=nz+1;
    var field=new Float32Array(gx*gy*gz);
    function idx(i,j,k){ return i+gx*(j+gy*k); }
    for(var k=0;k<gz;k++) for(var j=0;j<gy;j++) for(var i=0;i<gx;i++)
      field[idx(i,j,k)]=f(min[0]+i*cell, min[1]+j*cell, min[2]+k*cell);
    var CORNERS=[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
    var EDGES=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    var cellVert=new Int32Array(nx*ny*nz).fill(-1);
    var pos=[], nor=[], colArr=[];
    var tmpC=new THREE.Color();
    var e=cell*0.6;
    for(k=0;k<nz;k++) for(j=0;j<ny;j++) for(i=0;i<nx;i++){
      var vals=[], inside=0;
      for(var c=0;c<8;c++){ var v=field[idx(i+CORNERS[c][0], j+CORNERS[c][1], k+CORNERS[c][2])]; vals.push(v); if(v<0) inside++; }
      if(inside===0||inside===8) continue;
      var px=0,py=0,pz=0,nc=0;
      for(var ei=0;ei<12;ei++){
        var a=EDGES[ei][0], b=EDGES[ei][1], va=vals[a], vb=vals[b];
        if((va<0)===(vb<0)) continue;
        var t=va/(va-vb);
        px+=min[0]+(i+lerp(CORNERS[a][0],CORNERS[b][0],t))*cell;
        py+=min[1]+(j+lerp(CORNERS[a][1],CORNERS[b][1],t))*cell;
        pz+=min[2]+(k+lerp(CORNERS[a][2],CORNERS[b][2],t))*cell;
        nc++;
      }
      px/=nc; py/=nc; pz/=nc;
      var gx2=f(px+e,py,pz)-f(px-e,py,pz), gy2=f(px,py+e,pz)-f(px,py-e,pz), gz2=f(px,py,pz+e)-f(px,py,pz-e);
      var gl=Math.sqrt(gx2*gx2+gy2*gy2+gz2*gz2)||1;
      cellVert[i+nx*(j+ny*k)]=pos.length/3;
      pos.push(px,py,pz); nor.push(gx2/gl,gy2/gl,gz2/gl);
      if(paint){ paint(px,py,pz,gx2/gl,gy2/gl,gz2/gl,tmpC); } else tmpC.setRGB(1,1,1);
      colArr.push(tmpC.r,tmpC.g,tmpC.b);
    }
    var index=[];
    function quad(a,b,c,d,flip){
      if(a<0||b<0||c<0||d<0) return;
      if(flip){ index.push(a,c,b, a,d,c); } else { index.push(a,b,c, a,c,d); }
    }
    function cv(i,j,k){ if(i<0||j<0||k<0||i>=nx||j>=ny||k>=nz) return -1; return cellVert[i+nx*(j+ny*k)]; }
    // For each grid edge crossing the surface, join the 4 cells around it.
    for(k=0;k<gz;k++) for(j=0;j<gy;j++) for(i=0;i<gx;i++){
      var v0=field[idx(i,j,k)];
      if(i<nx){ var v1=field[idx(i+1,j,k)]; if((v0<0)!==(v1<0))
        quad(cv(i,j-1,k-1),cv(i,j,k-1),cv(i,j,k),cv(i,j-1,k), v0>=0); }
      if(j<ny){ var v2=field[idx(i,j+1,k)]; if((v0<0)!==(v2<0))
        quad(cv(i-1,j,k-1),cv(i-1,j,k),cv(i,j,k),cv(i,j,k-1), v0<0); }
      if(k<nz){ var v3=field[idx(i,j,k+1)]; if((v0<0)!==(v3<0))
        quad(cv(i-1,j-1,k),cv(i,j-1,k),cv(i,j,k),cv(i-1,j,k), v0>=0); }
    }
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    return geo;
  });
}

/* ---------------- tapered tube (limbs, trunks, branches) ---------------- */
function taperedTube(points, radii, radialSegs, paint, cacheKey){
  return cached(cacheKey, function(){
    var curve=new THREE.CatmullRomCurve3(points.map(function(p){ return new THREE.Vector3(p[0],p[1],p[2]); }));
    var segs=Math.max(6,(points.length-1)*6), radial=radialSegs||10;
    var frames=curve.computeFrenetFrames(segs,false);
    var pos=[],nor=[],colArr=[],index=[],tmpC=new THREE.Color();
    for(var s=0;s<=segs;s++){
      var t=s/segs, p=curve.getPointAt(t);
      var fi=t*(radii.length-1), ri=Math.min(radii.length-2,Math.floor(fi));
      var r=lerp(radii[ri],radii[ri+1],fi-ri);
      var N=frames.normals[s], B=frames.binormals[s];
      for(var a=0;a<=radial;a++){
        var th=a/radial*Math.PI*2, sin=Math.sin(th), cos=Math.cos(th);
        var nx2=cos*N.x+sin*B.x, ny2=cos*N.y+sin*B.y, nz2=cos*N.z+sin*B.z;
        var px=p.x+nx2*r, py=p.y+ny2*r, pz=p.z+nz2*r;
        pos.push(px,py,pz); nor.push(nx2,ny2,nz2);
        if(paint) paint(px,py,pz,nx2,ny2,nz2,tmpC,t); else tmpC.setRGB(1,1,1);
        colArr.push(tmpC.r,tmpC.g,tmpC.b);
      }
    }
    for(s=0;s<segs;s++) for(a=0;a<radial;a++){
      var r0=s*(radial+1)+a, r1=r0+radial+1;
      index.push(r0,r1,r0+1, r1,r1+1,r0+1);
    }
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
    geo.setIndex(index); geo.computeBoundingSphere();
    return geo;
  });
}

/* ---------------- leaf shard (ears, tail leaves, foliage) ----------------
   A pointed leaf: width profile swells then tapers to the tip,
   folded along the midrib, curling back. Origin at the base,
   grows along +Y, face toward +Z. Vertex colours base→tip. */
function leafShard(len, wid, curl, fold, colBase, colTip, cacheKey, rows, cols){
  return cached(cacheKey, function(){
    rows=rows||12; cols=cols||6; var pos=[],colArr=[],index=[];
    var cb=col(colBase), ct=col(colTip), tmpC=new THREE.Color();
    for(var r=0;r<=rows;r++){
      var t=r/rows;
      var w=wid*Math.sin(Math.PI*Math.pow(t,0.72))*0.5*(1-t*0.12);
      var y=t*len, zc=-curl*len*t*t;
      for(var c=0;c<=cols;c++){
        var u=c/cols*2-1;
        var x=u*w;
        var z=zc - Math.abs(u)*fold*wid + (1-Math.abs(u))*0.012;
        pos.push(x,y,z);
        mixCol(cb,ct,t,tmpC);
        var vein=1-Math.abs(u);
        tmpC.multiplyScalar(0.92+0.16*vein);
        colArr.push(tmpC.r,tmpC.g,tmpC.b);
      }
    }
    for(r=0;r<rows;r++) for(c=0;c<cols;c++){
      var a=r*(cols+1)+c, b=a+cols+1;
      index.push(a,b,a+1, b,b+1,a+1);
    }
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
    geo.setIndex(index); geo.computeVertexNormals(); geo.computeBoundingSphere();
    return geo;
  });
}

/* ---------------- bevelled box + prism roof ---------------- */
/* Bevelled box, analytic: a segmented box displaced onto the
   rounded-box surface with analytic normals. ~100-400 tris
   instead of the thousands an SDF mesh of a big slab costs —
   the SDF route (meshSDF + sdRoundBox) stays available for
   hero pieces. Thin slabs (garden plots, rails) work too. */
function bevelBox(w,h,d,r,paint,cacheKey){
  return cached(cacheKey, function(){
    r=Math.min(r, Math.min(w,h,d)/2-0.001);
    var sx=clamp(Math.round(w/1.1),2,8), sy=clamp(Math.round(h/1.1),2,8), sz=clamp(Math.round(d/1.1),2,8);
    var geo=new THREE.BoxGeometry(w,h,d,sx,sy,sz);
    var pa=geo.attributes.position, nor=[], colArr=[], tmpC=new THREE.Color();
    var hx=w/2-r, hy=h/2-r, hz=d/2-r;
    for(var i=0;i<pa.count;i++){
      var x=pa.getX(i), y=pa.getY(i), z=pa.getZ(i);
      var qx=clamp(x,-hx,hx), qy=clamp(y,-hy,hy), qz=clamp(z,-hz,hz);
      var dx=x-qx, dy=y-qy, dz=z-qz, dl=Math.sqrt(dx*dx+dy*dy+dz*dz);
      var nx2,ny2,nz2;
      if(dl>1e-6){ nx2=dx/dl; ny2=dy/dl; nz2=dz/dl;
        pa.setXYZ(i, qx+nx2*r, qy+ny2*r, qz+nz2*r);
      } else { // face centre: normal is the dominant axis
        var ax=Math.abs(x)/(w/2), ay=Math.abs(y)/(h/2), az=Math.abs(z)/(d/2);
        nx2=ny2=nz2=0;
        if(ax>=ay&&ax>=az) nx2=Math.sign(x); else if(ay>=az) ny2=Math.sign(y); else nz2=Math.sign(z);
      }
      nor.push(nx2,ny2,nz2);
      if(paint) paint(pa.getX(i),pa.getY(i),pa.getZ(i),nx2,ny2,nz2,tmpC); else tmpC.setRGB(1,1,1);
      colArr.push(tmpC.r,tmpC.g,tmpC.b);
    }
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
    geo.computeBoundingSphere();
    return geo;
  });
}
/* Gabled prism: ridge along Z, base w×d at y=0, apex height h.
   Slopes subdivided so paint can band shingle rows. Non-indexed
   for crisp faces. paint(x,y,z,nx,ny,nz,out,face) face: 0 slope,
   1 gable, 2 underside. */
function prismRoof(w,h,d,paint,cacheKey){
  return cached(cacheKey, function(){
    var pos=[],nor=[],colArr=[],tmpC=new THREE.Color();
    function tri(a,b,c,face){
      var ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      var nx2=uy*vz-uz*vy, ny2=uz*vx-ux*vz, nz2=ux*vy-uy*vx;
      var l=Math.sqrt(nx2*nx2+ny2*ny2+nz2*nz2)||1; nx2/=l;ny2/=l;nz2/=l;
      [a,b,c].forEach(function(p){
        pos.push(p[0],p[1],p[2]); nor.push(nx2,ny2,nz2);
        if(paint) paint(p[0],p[1],p[2],nx2,ny2,nz2,tmpC,face); else tmpC.setRGB(1,1,1);
        colArr.push(tmpC.r,tmpC.g,tmpC.b);
      });
    }
    var hw=w/2, hd=d/2, rows=7;
    [-1,1].forEach(function(side){
      for(var r=0;r<rows;r++){
        var t0=r/rows, t1=(r+1)/rows;
        var x0=side*hw*(1-t0), y0=h*t0, x1=side*hw*(1-t1), y1=h*t1;
        var A=[x0,y0,-hd],B=[x0,y0,hd],C=[x1,y1,hd],D=[x1,y1,-hd];
        if(side>0){ tri(A,B,C,0); tri(A,C,D,0); } else { tri(B,A,D,0); tri(B,D,C,0); }
      }
    });
    [-1,1].forEach(function(end){
      var z=end*hd, A=[-hw,0,z],B=[hw,0,z],C=[0,h,z];
      if(end>0) tri(A,B,C,1); else tri(B,A,C,1);
    });
    tri([-hw,0,-hd],[hw,0,-hd],[hw,0,hd],2); tri([-hw,0,-hd],[hw,0,hd],[-hw,0,hd],2);
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
    geo.computeBoundingSphere();
    return geo;
  });
}

/* ---------------- geometry merging (draw-call discipline) ----------------
   parts: [{geo, x,y,z, rx,ry,rz, s|sx,sy,sz, tint}] — bakes
   transforms into one geometry. Source geometries need position;
   normal/color are synthesised when missing. */
function mergeGeoms(parts){
  var pos=[],nor=[],colArr=[];
  var m=new THREE.Matrix4(), nm=new THREE.Matrix3(), v=new THREE.Vector3(), nv=new THREE.Vector3();
  parts.forEach(function(p){
    var g=p.geo.index ? p.geo.toNonIndexed() : p.geo;
    var s=p.s||1;
    m.compose(
      new THREE.Vector3(p.x||0,p.y||0,p.z||0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx||0,p.ry||0,p.rz||0)),
      new THREE.Vector3(p.sx||s,p.sy||s,p.sz||s));
    nm.getNormalMatrix(m);
    var pa=g.attributes.position, na=g.attributes.normal, ca=g.attributes.color;
    var tint=p.tint?col(p.tint):null;
    for(var i=0;i<pa.count;i++){
      v.fromBufferAttribute(pa,i).applyMatrix4(m); pos.push(v.x,v.y,v.z);
      if(na){ nv.fromBufferAttribute(na,i).applyMatrix3(nm).normalize(); nor.push(nv.x,nv.y,nv.z); }
      else nor.push(0,1,0);
      if(ca){ var r=ca.getX(i),gg=ca.getY(i),b=ca.getZ(i);
        if(tint){ r*=tint.r; gg*=tint.g; b*=tint.b; } colArr.push(r,gg,b); }
      else if(tint) colArr.push(tint.r,tint.g,tint.b);
      else colArr.push(1,1,1);
    }
  });
  var geo=new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr,3));
  geo.computeBoundingSphere();
  return geo;
}

/* ---------------- materials + paint helpers ---------------- */
function sculptMat(opts){
  opts=opts||{};
  var m=new THREE.MeshStandardMaterial({
    vertexColors:true,
    roughness:opts.roughness!==undefined?opts.roughness:0.68,
    metalness:opts.metalness||0,
    flatShading:!!opts.flat,
    side:opts.double?THREE.DoubleSide:THREE.FrontSide,
    envMapIntensity:opts.env!==undefined?opts.env:0.5,
    emissive:opts.emissive||0x000000,
    emissiveIntensity:opts.emissiveIntensity||1
  });
  m.userData.envBase=m.envMapIntensity; return m;
}
function solidMat(hex,opts){
  opts=opts||{};
  var m=new THREE.MeshStandardMaterial({
    color:hex, roughness:opts.roughness!==undefined?opts.roughness:0.6,
    metalness:opts.metalness||0, envMapIntensity:opts.env!==undefined?opts.env:0.5,
    emissive:opts.emissive||0x000000, emissiveIntensity:opts.emissiveIntensity||1,
    side:opts.double?THREE.DoubleSide:THREE.FrontSide
  });
  m.userData.envBase=m.envMapIntensity; return m;
}
/* paint factory: base colour with deterministic mottling */
function mottlePaint(baseHex, darkHex, scale, strength){
  var base=col(baseHex), dark=col(darkHex);
  return function(x,y,z,nx,ny,nz,out){
    var n=noise3(x*scale,y*scale,z*scale)*0.65+noise3(x*scale*3.1,y*scale*3.1,z*scale*3.1)*0.35;
    mixCol(base,dark,sstep(0.35,0.85,n)*strength,out);
  };
}

window.Sculpt={
  clamp:clamp, sstep:sstep, lerp:lerp, noise3:noise3, hash3:hash3,
  sdSphere:sdSphere, sdEllipsoid:sdEllipsoid, sdCapsule:sdCapsule, sdRoundBox:sdRoundBox,
  smin:smin, smax:smax, subtract:subtract, union:union,
  meshSDF:meshSDF, taperedTube:taperedTube, leafShard:leafShard,
  bevelBox:bevelBox, prismRoof:prismRoof, mergeGeoms:mergeGeoms,
  sculptMat:sculptMat, solidMat:solidMat, mottlePaint:mottlePaint,
  col:col, mixCol:mixCol, cache:_cache
};

/* ============================================================
   Minimal GLB loader
   Supports: binary GLB (JSON+BIN), bufferViews/accessors
   (incl. normalised + interleaved), POSITION/NORMAL/TEXCOORD_0/
   COLOR_0/JOINTS_0/WEIGHTS_0, indexed + non-indexed primitives,
   pbrMetallicRoughness (base colour factor/texture, roughness,
   metalness), emissive, alpha modes, node TRS/matrix hierarchy,
   skins (joints + inverse bind matrices → THREE.Skeleton),
   animation channels (translation/rotation/scale, LINEAR/STEP)
   → THREE.AnimationClip for AnimationMixer.
   Not supported (not needed by our pipeline): morph targets,
   sparse accessors, Draco/meshopt compression, KHR extensions.
   ============================================================ */
var COMP={5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]};
var NCOMP={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};

function parseGLB(arrayBuffer){
  var dv=new DataView(arrayBuffer);
  if(dv.getUint32(0,true)!==0x46546C67) throw new Error('not a GLB (bad magic)');
  var version=dv.getUint32(4,true);
  if(version!==2) throw new Error('GLB version '+version+' unsupported');
  var len=dv.getUint32(8,true), off=12, json=null, bin=null;
  while(off<len){
    var clen=dv.getUint32(off,true), ctype=dv.getUint32(off+4,true);
    var chunk=arrayBuffer.slice(off+8, off+8+clen);
    if(ctype===0x4E4F534A) json=JSON.parse(new TextDecoder().decode(chunk));
    else if(ctype===0x004E4942) bin=chunk;
    off+=8+clen;
  }
  if(!json) throw new Error('GLB has no JSON chunk');
  return {json:json, bin:bin};
}

/* V2.6.26 P3: embedded-image texture dedup. Identical image bytes
   across GLBs share one THREE.Texture (one GPU upload, one decode).
   This loader applies no per-material texture transforms (no
   offset/repeat anywhere), so byte-identical images are always
   interchangeable. Key: byte length + FNV-1a hash + mime. */
var __texCache = {}, __texHits = 0;
function __dedupTexture(bytes, mime){
  var h = 2166136261 >>> 0;
  for(var i = 0; i < bytes.length; i++){ h ^= bytes[i]; h = Math.imul(h, 16777619); }
  var key = bytes.length + ':' + (h >>> 0).toString(36) + ':' + (mime || '');
  var hit = __texCache[key];
  if(hit){ __texHits++; return hit; }
  var url = URL.createObjectURL(new Blob([bytes], { type: mime || 'image/png' }));
  var tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  var image = new Image();
  image.onload = function(){ tex.image = image; tex.needsUpdate = true; };
  image.src = url;
  __texCache[key] = tex;
  return tex;
}
window.__texDedupAudit = function(){ var n = 0; for(var k in __texCache) n++; return { uniqueTextures: n, sharedHits: __texHits }; };

function buildGLBScene(parsed, baseUrl){
  var gltf=parsed.json, bin=parsed.bin;
  var buffers=(gltf.buffers||[]).map(function(b,i){
    if(i===0 && !b.uri) return bin;
    throw new Error('external GLB buffers not supported ('+(b.uri||i)+')');
  });
  function accessorArray(ai){
    var acc=gltf.accessors[ai], bv=gltf.bufferViews[acc.bufferView];
    var buf=buffers[bv.buffer||0];
    var comp=COMP[acc.componentType], n=NCOMP[acc.type];
    var byteOff=(bv.byteOffset||0)+(acc.byteOffset||0);
    var stride=bv.byteStride||comp[1]*n;
    var out=new Float32Array(acc.count*n);
    var dv=new DataView(buf);
    var getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
    var get=getters[acc.componentType];
    var normDiv={5120:127,5121:255,5122:32767,5123:65535}[acc.componentType];
    for(var i=0;i<acc.count;i++) for(var c=0;c<n;c++){
      var val=dv[get](byteOff+i*stride+c*comp[1], true);
      if(acc.normalized && normDiv) val=Math.max(val/normDiv,-1);
      out[i*n+c]=val;
    }
    return {array:out, itemSize:n, count:acc.count};
  }
  function indexArray(ai){
    var acc=gltf.accessors[ai], bv=gltf.bufferViews[acc.bufferView];
    var buf=buffers[bv.buffer||0];
    var comp=COMP[acc.componentType];
    var byteOff=(bv.byteOffset||0)+(acc.byteOffset||0);
    return new comp[0](buf.slice(byteOff, byteOff+acc.count*comp[1]));
  }
  // textures (embedded images only)
  var textures=(gltf.textures||[]).map(function(t){
    var img=(gltf.images||[])[t.source];
    if(!img || img.bufferView===undefined) return null;
    var bv=gltf.bufferViews[img.bufferView];
    var bytes=new Uint8Array(buffers[bv.buffer||0], bv.byteOffset||0, bv.byteLength);
    return __dedupTexture(bytes, img.mimeType);
  });
  var materials=(gltf.materials||[]).map(function(m){
    var pbr=m.pbrMetallicRoughness||{};
    var bc=pbr.baseColorFactor||[1,1,1,1];
    var mat=new THREE.MeshStandardMaterial({
      color:new THREE.Color(bc[0],bc[1],bc[2]),
      roughness:pbr.roughnessFactor!==undefined?pbr.roughnessFactor:1,
      metalness:pbr.metallicFactor!==undefined?pbr.metallicFactor:1,
      envMapIntensity:0.55
    });
    if(bc[3]<1){ mat.transparent=true; mat.opacity=bc[3]; }
    if(m.alphaMode==='BLEND'){ mat.transparent=true; }
    if(m.alphaMode==='MASK'){ mat.alphaTest=m.alphaCutoff!==undefined?m.alphaCutoff:0.5; }
    if(pbr.baseColorTexture && textures[pbr.baseColorTexture.index]) mat.map=textures[pbr.baseColorTexture.index];
    if(m.emissiveFactor) mat.emissive=new THREE.Color(m.emissiveFactor[0],m.emissiveFactor[1],m.emissiveFactor[2]);
    if(m.doubleSided) mat.side=THREE.DoubleSide;
    mat.name=m.name||''; mat.userData.envBase=mat.envMapIntensity;
    return mat;
  });
  // nodes — joints become THREE.Bone so Skeleton can drive them
  var jointSet={};
  (gltf.skins||[]).forEach(function(s){ (s.joints||[]).forEach(function(j){ jointSet[j]=true; }); });
  var usedNames={};
  var nodes=(gltf.nodes||[]).map(function(n,i){
    var o=jointSet[i] ? new THREE.Bone() : new THREE.Object3D();
    var name=n.name||('node'+i);
    if(usedNames[name]) name=name+'_'+i;
    usedNames[name]=true; o.name=name;
    if(n.matrix){ var m4=new THREE.Matrix4().fromArray(n.matrix); m4.decompose(o.position,o.quaternion,o.scale); }
    else {
      if(n.translation) o.position.fromArray(n.translation);
      if(n.rotation) o.quaternion.fromArray(n.rotation);
      if(n.scale) o.scale.fromArray(n.scale);
    }
    o.userData.gltfNode=i;
    return o;
  });
  (gltf.nodes||[]).forEach(function(n,i){
    (n.children||[]).forEach(function(c){ nodes[i].add(nodes[c]); });
  });
  // meshes
  (gltf.nodes||[]).forEach(function(n,i){
    if(n.mesh===undefined) return;
    var meshDef=gltf.meshes[n.mesh];
    meshDef.primitives.forEach(function(prim){
      var geo=new THREE.BufferGeometry();
      var posA=accessorArray(prim.attributes.POSITION);
      geo.setAttribute('position', new THREE.BufferAttribute(posA.array,3));
      if(prim.attributes.NORMAL!==undefined)
        geo.setAttribute('normal', new THREE.BufferAttribute(accessorArray(prim.attributes.NORMAL).array,3));
      else geo.computeVertexNormals();
      if(prim.attributes.TEXCOORD_0!==undefined)
        geo.setAttribute('uv', new THREE.BufferAttribute(accessorArray(prim.attributes.TEXCOORD_0).array,2));
      var mat=prim.material!==undefined ? materials[prim.material].clone()
        : new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.7,envMapIntensity:0.55});
      if(prim.attributes.COLOR_0!==undefined){
        var colA=accessorArray(prim.attributes.COLOR_0);
        if(colA.itemSize===4){ // strip alpha for Three vertex colours
          var rgb=new Float32Array(colA.count*3);
          for(var ci=0;ci<colA.count;ci++){ rgb[ci*3]=colA.array[ci*4]; rgb[ci*3+1]=colA.array[ci*4+1]; rgb[ci*3+2]=colA.array[ci*4+2]; }
          geo.setAttribute('color', new THREE.BufferAttribute(rgb,3));
        } else geo.setAttribute('color', new THREE.BufferAttribute(colA.array,3));
        mat.vertexColors=true;
      }
      var skinned = n.skin!==undefined && prim.attributes.JOINTS_0!==undefined;
      if(skinned){
        var jA=accessorArray(prim.attributes.JOINTS_0), wA=accessorArray(prim.attributes.WEIGHTS_0);
        geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(jA.array),4));
        geo.setAttribute('skinWeight', new THREE.BufferAttribute(wA.array,4));
      }
      if(prim.indices!==undefined) geo.setIndex(new THREE.BufferAttribute(indexArray(prim.indices),1));
      geo.computeBoundingSphere();
      var mesh=skinned ? new THREE.SkinnedMesh(geo,mat) : new THREE.Mesh(geo,mat);
      mesh.name=(meshDef.name||'mesh')+(meshDef.primitives.length>1?'_prim':'');
      mesh.castShadow=true; mesh.receiveShadow=true;
      if(skinned){ // V2.6.26 P1: padded bind-pose sphere — r160 culls SkinnedMesh by its own boundingSphere; padding covers pose extremes the bind sphere misses
        var __bs2 = geo.boundingSphere;
        mesh.boundingSphere = new THREE.Sphere(__bs2.center.clone(), __bs2.radius*1.45 + 0.35);
      }
      mesh.userData.skinIndex=n.skin;
      nodes[i].add(mesh);
    });
  });
  var root=new THREE.Group(); root.name='GLBRoot';
  var sceneDef=(gltf.scenes||[])[gltf.scene||0]||{nodes:[]};
  sceneDef.nodes.forEach(function(ni){ root.add(nodes[ni]); });
  root.updateMatrixWorld(true);
  // bind skins now that world matrices exist
  var skeletons=(gltf.skins||[]).map(function(s){
    var bones=s.joints.map(function(j){ return nodes[j]; });
    var inverses=null;
    if(s.inverseBindMatrices!==undefined){
      var ibm=accessorArray(s.inverseBindMatrices);
      inverses=bones.map(function(_,bi){ return new THREE.Matrix4().fromArray(ibm.array, bi*16); });
    }
    return new THREE.Skeleton(bones, inverses);
  });
  root.traverse(function(o){
    if(o.isSkinnedMesh && o.userData.skinIndex!==undefined){
      o.bind(skeletons[o.userData.skinIndex], o.matrixWorld);
    }
  });
  // animations → clips with node-name tracks (mixer root = GLB root)
  var clips=(gltf.animations||[]).map(function(anim){
    var tracks=[];
    (anim.channels||[]).forEach(function(ch){
      var sampler=anim.samplers[ch.sampler];
      var times=accessorArray(sampler.input).array;
      var values=accessorArray(sampler.output).array;
      var nodeName=nodes[ch.target.node].name;
      var interp=sampler.interpolation==='STEP' ? THREE.InterpolateDiscrete : THREE.InterpolateLinear;
      if(ch.target.path==='translation')
        tracks.push(new THREE.VectorKeyframeTrack(nodeName+'.position', times, values, interp));
      else if(ch.target.path==='rotation')
        tracks.push(new THREE.QuaternionKeyframeTrack(nodeName+'.quaternion', times, values, interp));
      else if(ch.target.path==='scale')
        tracks.push(new THREE.VectorKeyframeTrack(nodeName+'.scale', times, values, interp));
    });
    return new THREE.AnimationClip(anim.name||'clip', -1, tracks);
  });
  return {scene:root, clips:clips, nodes:nodes, skeletons:skeletons};
}

function b64ToBuffer(t){
  var bin=atob(t.replace(/\s+/g,'')), buf=new ArrayBuffer(bin.length), u8=new Uint8Array(buf);
  for(var i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  return buf;
}
function fetchAsset(url){
  return fetch(url).then(function(r){
    if(!r.ok) throw new Error('HTTP '+r.status+' for '+url);
    if(/\.b64($|\?)/.test(url)) return r.text().then(b64ToBuffer);
    return r.arrayBuffer();
  });
}
/* V2.6.23: chunked delivery. A manifest entry may list `parts`
   (an ordered array of .b64 chunk URLs) instead of a single `url`:
   the chunks are fetched, their base64 text is concatenated in
   order, and the result is decoded exactly as a single .b64 file —
   the GLB bytes are identical. This exists because the GitHub push
   route rejects request bodies over ~5 MB, so the large Meshy
   player models (6.7 / 10.2 MB of base64) ship as <=4 MB parts.
   Any asset may use `parts`; only the two player models do. */
function fetchAssetParts(urls){
  return Promise.all(urls.map(function(u){
    return fetch(u).then(function(r){
      if(!r.ok) throw new Error('HTTP '+r.status+' for '+u);
      return r.text();
    });
  })).then(function(texts){ return b64ToBuffer(texts.join('')); });
}
function loadGLB(url){
  var p = Array.isArray(url) ? fetchAssetParts(url) : fetchAsset(url);
  return p.then(function(buf){
    return buildGLBScene(parseGLB(buf), Array.isArray(url) ? url[0] : url);
  });
}
window.EoUGLB={ parseGLB:parseGLB, buildGLBScene:buildGLBScene, loadGLB:loadGLB };

/* ============================================================
   Asset manifest + procedural fallback.
   EoUAssets.load(name, fallbackBuilder) resolves to
   {group, source:'glb'|'fallback', clips, mixer}. The fallback
   is built immediately by callers for display; when the GLB
   arrives it can be swapped in. A missing/broken GLB NEVER
   throws into the game — it resolves with the fallback.
   ============================================================ */
var EoUAssets={
  manifest:{
    leafkit:{ url:'assets/models/leafkit.glb.b64', label:'Leafkit (foundations test)' },
    props:{ url:'assets/models/props.glb.b64', label:'Sculta props cluster (barrel/crate/sack)' }
  },
  mixers:[],
  state:{},
  load:function(name, fallbackBuilder, urlOverride){
    var entry=this.manifest[name]||{};
    var url=urlOverride||entry.parts||entry.url;
    var self=this;
    function useFallback(reason){
      var g=fallbackBuilder?fallbackBuilder():new THREE.Group();
      self.state[name]={source:'fallback', reason:reason||null, url:url};
      return {group:g, source:'fallback', clips:[], mixer:null, reason:reason||null};
    }
    if(!url) return Promise.resolve(useFallback('no url in manifest'));
    return loadGLB(url).then(function(res){
      var mixer=null;
      if(res.clips.length){
        mixer=new THREE.AnimationMixer(res.scene);
        var idle=res.clips.filter(function(c){ return /idle/i.test(c.name); })[0]||res.clips[0];
        mixer.clipAction(idle).play();
        self.mixers.push(mixer);
      }
      self.state[name]={source:'glb', url:url, clips:res.clips.map(function(c){return c.name;})};
      return {group:res.scene, source:'glb', clips:res.clips, mixer:mixer, nodes:res.nodes};
    }).catch(function(err){
      if(window.console) console.warn('[EoUAssets] '+name+' GLB failed ('+err.message+') — procedural fallback used.');
      return useFallback(err.message);
    });
  },
  tick:function(dt){ for(var i=0;i<this.mixers.length;i++) this.mixers[i].update(dt); }
};
window.EoUAssets=EoUAssets;

/* ============================================================
   Environment lighting: PMREM from a procedural gradient sky.
   Deliberately dim (the game's hemisphere/ambient/sun rig and
   Phil's 18:00–06:00 night lift stay in charge); the env map
   adds soft sky/ground bounce + specular life to standard
   materials. Exposure is left at the existing 1.2 so nothing
   gets darker, day or night. No new lights of any kind.
   ============================================================ */
function envLighting(renderer, scene){
  try{
    var envScene=new THREE.Scene();
    var skyGeo=new THREE.SphereGeometry(50,32,16);
    var skyMat=new THREE.ShaderMaterial({
      side:THREE.BackSide, depthWrite:false,
      vertexShader:'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:[
        'varying vec3 vP;',
        'void main(){',
        ' float h=normalize(vP).y;',
        ' vec3 zen=vec3(0.30,0.46,0.72);',      // soft painterly blue
        ' vec3 hor=vec3(0.98,0.88,0.68);',      // warm parchment horizon
        ' vec3 gnd=vec3(0.24,0.34,0.20);',      // meadow bounce
        ' vec3 c=h>0.0 ? mix(hor,zen,pow(h,0.55)) : mix(hor,gnd,pow(-h,0.6));',
        ' gl_FragColor=vec4(c*0.62,1.0); }'     // dim: bounce, not a second sun
      ].join('\n')
    });
    envScene.add(new THREE.Mesh(skyGeo,skyMat));
    var sunBall=new THREE.Mesh(new THREE.SphereGeometry(4,16,12),
      new THREE.MeshBasicMaterial({color:new THREE.Color(3.2,2.6,1.7)}));
    sunBall.position.set(28,34,18); envScene.add(sunBall);
    var pmrem=new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    var envRT=pmrem.fromScene(envScene,0.04);
    scene.environment=envRT.texture;
    window.__v1Env={applied:true, note:'PMREM procedural sky, dim bounce; exposure unchanged 1.2'};
    pmrem.dispose();
    return true;
  }catch(e){
    window.__v1Env={applied:false, error:String(e&&e.message||e)};
    if(window.console) console.warn('[foundations] env lighting skipped: '+(e&&e.message));
    return false;
  }
}
window.Sculpt.envLighting=envLighting;

/* ============================================================
   Foundations test assets — Leafkit (sculpt fallback), cottage,
   tree. Canon: Leafkit = tiny cream/green fox-kit, two huge
   upright leaf ears, small leaf-cluster tail (roster FINDINGS).
   Traditional castles-and-taverns cottage; bright painterly.
   ============================================================ */
var S=window.Sculpt;
function mesh(geo,mat,x,y,z){ var m=new THREE.Mesh(geo,mat); m.position.set(x||0,y||0,z||0);
  m.castShadow=true; m.receiveShadow=true; return m; }
function trisOf(root){ var t=0; root.traverse(function(o){ if(o.isMesh&&o.geometry){
  var g=o.geometry; t+=(g.index?g.index.count:g.attributes.position.count)/3; } }); return Math.round(t); }

function buildLeafkitSculpt(){
  var g=new THREE.Group(); g.name='LeafkitSculpt';
  var body=S.union([
    S.sdEllipsoid(0,0.42,-0.05, 0.30,0.27,0.42),
    S.sdSphere(0,0.46,0.22,0.27),
    S.sdSphere(0,0.78,0.38,0.30),
    S.sdEllipsoid(0,0.68,0.62, 0.16,0.13,0.17),
    S.sdSphere(-0.20,0.70,0.50,0.145), S.sdSphere(0.20,0.70,0.50,0.145),
    S.sdSphere(0,1.00,0.34,0.165),
    S.sdCapsule(-0.16,0.36,0.28,-0.16,0.07,0.30,0.095,0.078),
    S.sdCapsule( 0.16,0.36,0.28, 0.16,0.07,0.30,0.095,0.078),
    S.sdEllipsoid(-0.24,0.37,-0.30, 0.155,0.21,0.23),
    S.sdEllipsoid( 0.24,0.37,-0.30, 0.155,0.21,0.23),
    S.sdCapsule(-0.24,0.30,-0.22,-0.24,0.07,-0.15,0.095,0.078),
    S.sdCapsule( 0.24,0.30,-0.22, 0.24,0.07,-0.15,0.095,0.078),
    S.sdEllipsoid(-0.16,0.07,0.37, 0.095,0.062,0.125),
    S.sdEllipsoid( 0.16,0.07,0.37, 0.095,0.062,0.125),
    S.sdEllipsoid(-0.24,0.07,-0.08, 0.095,0.062,0.13),
    S.sdEllipsoid( 0.24,0.07,-0.08, 0.095,0.062,0.13),
    S.sdCapsule(0,0.48,-0.40,0,0.68,-0.62,0.115,0.08)
  ],0.085);
  var cream=S.col(0xf6ead0), creamD=S.col(0xe8d3a8), green=S.col(0x58a83e),
      greenD=S.col(0x35702a), greenL=S.col(0x8fce5e), tmp=new THREE.Color();
  function paint(x,y,z,nx,ny,nz,out){
    // green back/cap, cream belly, muzzle, cheeks, socks
    var back=S.sstep(0.30,0.62,y+ (z<0.1?0.16:0)) * (1-S.sstep(0.55,0.85,z)*S.sstep(0.85,0.55,y));
    var muzzle=S.sstep(0.55,0.72,z)*(1-S.sstep(0.78,0.92,y));
    var belly=(1-S.sstep(0.18,0.42,y))*S.sstep(-0.1,-0.65,ny);
    var sock=1-S.sstep(0.10,0.24,y);
    var creamAmt=Math.max(muzzle,belly,sock*0.9);
    S.mixCol(cream,green,back*(1-creamAmt),out);
    var n=S.noise3(x*7+9,y*7,z*7);
    if(back>0.4&&creamAmt<0.4) out.lerp(n>0.62?greenD:greenL, Math.abs(n-0.5)*0.55); // dappled back
    out.lerp(creamD, S.noise3(x*11,y*11,z*11)*0.18);
    if(y>0.95) out.lerp(greenL,0.35); // leafy crown tuft
  }
  var bodyGeo=S.meshSDF(body,[[-0.62,-0.06,-0.85],[0.62,1.22,0.88]],36,paint,'leafkit-body');
  var bodyMesh=mesh(bodyGeo,S.sculptMat({roughness:0.62}));
  bodyMesh.name='body'; g.add(bodyMesh);
  // huge upright leaf ears + pink-cream inners
  [-1,1].forEach(function(side){
    var ear=new THREE.Group(); ear.name=side<0?'earL':'earR';
    ear.position.set(side*0.16,1.00,0.34); ear.rotation.set(-0.14,0,side*-0.30);
    var outer=mesh(S.leafShard(0.66,0.34,0.22,0.35,0x3f8f34,0x9ede62,'leafkit-ear'),
      S.sculptMat({roughness:0.55,double:true}));
    var inner=mesh(S.leafShard(0.5,0.2,0.2,0.3,0xf2c9a8,0xf7ddba,'leafkit-ear-in'),
      S.sculptMat({roughness:0.6,double:true}),0,0.05,0.035);
    ear.add(outer); ear.add(inner); g.add(ear);
  });
  // leaf-cluster tail
  var tail=new THREE.Group(); tail.name='tail'; tail.position.set(0,0.68,-0.62);
  for(var i=0;i<5;i++){
    var a=(i-2)*0.42;
    var lf=mesh(S.leafShard(0.46,0.22,0.35,0.35,0x3f8f34,0xa8e06a,'leafkit-tail-leaf'),
      S.sculptMat({roughness:0.55,double:true}));
    lf.rotation.set(-0.85-Math.abs(i-2)*0.12,a,a*0.7);
    tail.add(lf);
  }
  g.add(tail);
  // cheek fluff shards
  [-1,1].forEach(function(side){
    var cf=mesh(S.leafShard(0.3,0.16,0.3,0.4,0xe8d3a8,0xf6ead0,'leafkit-cheek'),
      S.sculptMat({roughness:0.7,double:true}),side*0.30,0.78,0.44);
    cf.rotation.set(0.5,side*0.7,side*2.2); g.add(cf);
  });
  // eyes, glints, nose
  var eyeMat=S.solidMat(0x1d2b16,{roughness:0.15,env:0.9});
  [-1,1].forEach(function(side){
    var eye=mesh(new THREE.SphereGeometry(0.056,18,14),eyeMat,side*0.135,0.83,0.635);
    eye.scale.set(1,1.18,0.72); g.add(eye);
    var glint=mesh(new THREE.SphereGeometry(0.016,10,8),
      S.solidMat(0xffffff,{roughness:0.1,emissive:0xffffff,emissiveIntensity:0.7}),side*0.12,0.875,0.675);
    glint.castShadow=false; g.add(glint);
  });
  var nose=mesh(new THREE.SphereGeometry(0.045,14,10),S.solidMat(0x8a4a42,{roughness:0.35,env:0.7}),0,0.725,0.775);
  nose.scale.set(1.25,0.8,0.7); g.add(nose);
  g.userData.parts={earL:g.getObjectByName('earL'),earR:g.getObjectByName('earR'),tail:tail,body:bodyMesh};
  return g;
}

function buildCottage(){
  var g=new THREE.Group(); g.name='FoundationsCottage';
  var stone=S.mottlePaint(0x9a938a,0x6f6a60,2.6,0.8);
  var plaster=S.mottlePaint(0xf3e3c2,0xdcc49c,1.8,0.55);
  var timber=S.mottlePaint(0x6b4a2e,0x4a3018,3.2,0.7);
  g.add(mesh(S.bevelBox(7.4,0.75,6.4,0.12,stone,'cot-found'),S.sculptMat({roughness:0.85}),0,0.37,0));
  g.add(mesh(S.bevelBox(6.8,3.0,5.8,0.14,plaster,'cot-walls'),S.sculptMat({roughness:0.8}),0,2.2,0));
  // timber framing, merged into one draw call
  var beamGeo=S.bevelBox(0.24,1,0.24,0.05,timber,'cot-beam');
  var beams=[];
  function beam(x,y,z,sx,sy,sz,rz,ry){ beams.push({geo:beamGeo,x:x,y:y,z:z,sx:sx,sy:sy,sz:sz,rz:rz||0,ry:ry||0}); }
  [[-3.32,-2.82],[3.32,-2.82],[-3.32,2.82],[3.32,2.82]].forEach(function(p){ beam(p[0],2.2,p[1],1,3.05,1); });
  [0.85,2.2,3.58].forEach(function(y){
    beam(0,y,2.92,28,0.22,0.7); beam(0,y,-2.92,28,0.22,0.7);
    beam(-3.42,y,0,0.7,0.22,24); beam(3.42,y,0,0.7,0.22,24);
  });
  [-1.7,1.7].forEach(function(x){ beam(x,2.2,2.92,0.85,3.0,0.7); beam(x,2.2,-2.92,0.85,3.0,0.7); });
  beam(-2.5,1.5,2.92,0.7,1.9,0.6,0.62); beam(2.5,1.5,2.92,0.7,1.9,0.6,-0.62);
  beam(-2.5,2.95,2.92,0.7,1.5,0.6,-0.62); beam(2.5,2.95,2.92,0.7,1.5,0.6,0.62);
  g.add(mesh(S.mergeGeoms(beams),S.sculptMat({roughness:0.8})));
  // roof: banded terracotta shingles, plaster gables
  var roofPaint=function(x,y,z,nx,ny,nz,out,face){
    if(face===1){ plaster(x,y,z,nx,ny,nz,out); return; }
    if(face===2){ out.setHex(0x5c422a); return; }
    var row=Math.floor(y/0.42), n=S.noise3(x*3.4,row*2.7,z*3.4);
    out.setHex(row%2?0xa84a2c:0xbc5836).lerp(S.col(0x8a3f26),n*0.55);
    if(Math.abs(x)<0.35) out.lerp(S.col(0xd98a52),0.5);
  };
  g.add(mesh(S.prismRoof(8.1,2.75,7.0,roofPaint,'cot-roof'),S.sculptMat({roughness:0.78}),0,3.62,0));
  // bargeboards + king post define the plaster gable
  var bargeGeo=S.bevelBox(4.95,0.24,0.16,0.05,timber,'cot-barge');
  var bargeL=mesh(bargeGeo,S.sculptMat({roughness:0.8}),-2.02,4.99,3.52); bargeL.rotation.z=0.596; g.add(bargeL);
  var bargeR=mesh(bargeGeo,S.sculptMat({roughness:0.8}),2.02,4.99,3.52); bargeR.rotation.z=-0.596; g.add(bargeR);
  g.add(mesh(S.bevelBox(0.24,2.55,0.16,0.05,timber,'cot-kingpost'),S.sculptMat({roughness:0.8}),0,4.9,3.52));
  var ridge=mesh(new THREE.CylinderGeometry(0.15,0.15,6.85,10),S.solidMat(0x8a3f26,{roughness:0.8}),0,6.4,0);
  ridge.rotation.x=Math.PI/2; g.add(ridge);
  // chimney + cap + pot
  g.add(mesh(S.bevelBox(0.85,2.4,0.85,0.08,stone,'cot-chim'),S.sculptMat({roughness:0.85}),2.1,5.15,-1.3));
  g.add(mesh(S.bevelBox(1.1,0.22,1.1,0.06,stone,'cot-chimcap'),S.sculptMat({roughness:0.85}),2.1,6.42,-1.3));
  g.add(mesh(new THREE.CylinderGeometry(0.24,0.3,0.55,12),S.solidMat(0xb85c38,{roughness:0.8}),2.1,6.78,-1.3));
  // arched door (extruded shape, plank-striped vertex colours)
  function archGeo(w,h,depth){
    var s=new THREE.Shape();
    s.moveTo(-w/2,0); s.lineTo(-w/2,h-w/2); s.absarc(0,h-w/2,w/2,Math.PI,0,true); s.lineTo(w/2,0); s.closePath();
    var geo=new THREE.ExtrudeGeometry(s,{depth:depth,bevelEnabled:true,bevelThickness:0.03,bevelSize:0.03,bevelSegments:2,curveSegments:9});
    var pa=geo.attributes.position, cols=[];
    for(var i=0;i<pa.count;i++){
      var plank=Math.floor((pa.getX(i)+w/2)/0.22)%2;
      var c=S.col(plank?0x7a5230:0x8a5f36).multiplyScalar(0.92+S.noise3(pa.getX(i)*6,pa.getY(i)*6,0)*0.16);
      cols.push(c.r,c.g,c.b);
    }
    geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
    return geo;
  }
  var doorFrame=mesh(archGeo(1.42,2.5,0.1),S.solidMat(0x4a3018,{roughness:0.85}),0,0.72,2.86);
  g.add(doorFrame);
  g.add(mesh(archGeo(1.14,2.32,0.12),S.sculptMat({roughness:0.75}),0,0.74,2.92));
  var knob=mesh(new THREE.SphereGeometry(0.07,12,10),S.solidMat(0xc9a24a,{roughness:0.3,metalness:0.75,env:0.9}),0.4,1.75,3.1);
  g.add(knob);
  g.add(mesh(S.bevelBox(1.7,0.22,0.9,0.07,stone,'cot-step'),S.sculptMat({roughness:0.9}),0,0.62,3.35));
  // windows with warm panes (registered for the night-glow clock)
  var paneMat=new THREE.MeshStandardMaterial({color:0x2e4a5e,roughness:0.18,metalness:0.1,
    emissive:0xffb36b,emissiveIntensity:0.06,envMapIntensity:0.9}); paneMat.userData.envBase=0.9;
  if(window.__winMats) window.__winMats.push(paneMat);
  var flowerParts=[];
  function windowUnit(x,y,z,ry){
    var w=new THREE.Group(); w.position.set(x,y,z); w.rotation.y=ry;
    w.add(mesh(S.bevelBox(1.06,1.3,0.14,0.05,timber,'cot-winframe'),S.sculptMat({roughness:0.8})));
    var pane=mesh(new THREE.BoxGeometry(0.86,1.1,0.06),paneMat,0,0,0.05); pane.castShadow=false; w.add(pane);
    var mull=S.bevelBox(0.07,1.1,0.05,0.02,timber,'cot-mull');
    w.add(mesh(S.mergeGeoms([
      {geo:mull,x:0,y:0,z:0.1},{geo:mull,x:0,y:0,z:0.1,rz:Math.PI/2,sy:0.78}
    ]),S.sculptMat({roughness:0.8})));
    w.add(mesh(S.bevelBox(1.24,0.14,0.34,0.05,timber,'cot-sill'),S.sculptMat({roughness:0.8}),0,-0.72,0.12));
    w.add(mesh(S.bevelBox(1.1,0.26,0.3,0.05,timber,'cot-flowerbox'),S.sculptMat({roughness:0.85}),0,-0.92,0.16));
    for(var i=0;i<7;i++){
      var fx=-0.45+i*0.15, fz=0.16+(S.hash3(i,x,z)-0.5)*0.12;
      flowerParts.push({geo:S.leafShard(0.3,0.16,0.4,0.4,0x35702a,0x8fce5e,'cot-leaf',5,3),
        x:x+Math.cos(ry)*fx+Math.sin(ry)*fz, y:y-0.82, z:z-Math.sin(ry)*fx+Math.cos(ry)*fz,
        rx:-0.5, ry:ry+(S.hash3(i,z,x)-0.5), rz:(S.hash3(i,x*2,z)-0.5)*0.8});
      if(i%2===0) flowerParts.push({geo:new THREE.IcosahedronGeometry(0.075,0),
        x:x+Math.cos(ry)*fx+Math.sin(ry)*(fz+0.05), y:y-0.62, z:z-Math.sin(ry)*fx+Math.cos(ry)*(fz+0.05),
        tint:[0xe86a8a,0xf2d13c,0xf6ead0][i%3]});
    }
    g.add(w);
  }
  windowUnit(-2.15,2.35,2.94,0); windowUnit(2.15,2.35,2.94,0);
  windowUnit(3.46,2.35,0.6,Math.PI/2); windowUnit(-3.46,2.35,-0.6,-Math.PI/2);
  windowUnit(0,4.55,3.51,0); // gable window
  g.add(mesh(S.mergeGeoms(flowerParts),S.sculptMat({roughness:0.65,double:true})));
  // porch: posts, little roof, hanging lantern (emissive only — no new light)
  var postGeo=S.taperedTube([[0,0,0],[0,1.5,0],[0,2.9,0]],[0.11,0.1,0.09],6,timber,'cot-post');
  [-1.05,1.05].forEach(function(x){ g.add(mesh(postGeo,S.sculptMat({roughness:0.8}),x,0.72,3.95)); });
  var porchRoof=mesh(S.prismRoof(3.0,0.85,1.7,roofPaint,'cot-porchroof'),S.sculptMat({roughness:0.78}),0,3.62,3.55);
  porchRoof.rotation.y=Math.PI/2; g.add(porchRoof);
  var lanternMat=S.solidMat(0xffc98a,{roughness:0.4,emissive:0xffa64d,emissiveIntensity:0.25});
  var lantern=mesh(new THREE.OctahedronGeometry(0.17),lanternMat,0,3.25,3.95);
  lantern.castShadow=false; g.add(lantern);
  g.add(mesh(new THREE.CylinderGeometry(0.02,0.02,0.4,6),S.solidMat(0x3a2c1c,{roughness:0.8}),0,3.55,3.95));
  g.userData.lanternMat=lanternMat;
  return g;
}

function buildTree(){
  var g=new THREE.Group(); g.name='FoundationsTree';
  var bark=function(x,y,z,nx,ny,nz,out){
    var streak=S.noise3(Math.atan2(z,x)*2.4,y*1.1,3.7);
    out.setHex(0x6e4c2e).lerp(S.col(0x45301c),S.sstep(0.35,0.8,streak)*0.85);
    out.lerp(S.col(0x8a6a42),S.noise3(x*5,y*5,z*5)*0.3);
    if(y<0.7) out.lerp(S.col(0x4a6b34), (0.7-y)*0.55); // mossy base
  };
  var barkMat=S.sculptMat({roughness:0.9});
  g.add(mesh(S.taperedTube([[0,-0.2,0],[0.16,1.6,0.06],[-0.1,3.2,-0.06],[0.22,4.5,0.12]],
    [0.58,0.44,0.31,0.2],9,bark,'tree-trunk'),barkMat));
  for(var i=0;i<5;i++){
    var a=i/5*Math.PI*2+0.5;
    g.add(mesh(S.taperedTube(
      [[Math.cos(a)*0.18,0.55,Math.sin(a)*0.18],[Math.cos(a)*0.75,0.16,Math.sin(a)*0.75],[Math.cos(a)*1.35,-0.08,Math.sin(a)*1.35]],
      [0.2,0.13,0.05],6,bark,'tree-root'+i),barkMat));
  }
  var blobs=[[0,5.9,0,2.15],[-1.7,5.2,0.5,1.5],[1.75,5.35,-0.4,1.55],[0.5,5.1,1.6,1.4],
             [-0.6,5.25,-1.6,1.45],[0.15,7.05,-0.2,1.5],[1.2,6.5,0.9,1.25],[-1.25,6.45,-0.8,1.2]];
  blobs.slice(1).forEach(function(b,bi){
    g.add(mesh(S.taperedTube(
      [[0.1,4.1,0],[(b[0])*0.55,4.75,(b[2])*0.55],[b[0]*0.88,b[1]-0.55,b[2]*0.88]],
      [0.17,0.11,0.05],6,bark,'tree-branch'+bi),barkMat));
  });
  var canopy=S.union(blobs.map(function(b){ return S.sdEllipsoid(b[0],b[1],b[2],b[3],b[3]*0.82,b[3]); }),0.55);
  var gDeep=S.col(0x2c5e26), gMid=S.col(0x4c9440), gLight=S.col(0x93d45e);
  function canopyPaint(x,y,z,nx,ny,nz,out){
    var h=S.sstep(4.2,7.6,y), n=S.noise3(x*2.2+5,y*2.2,z*2.2)*0.6+S.noise3(x*6,y*6,z*6)*0.4;
    S.mixCol(gDeep,gMid,S.sstep(0.25,0.75,n),out);
    out.lerp(gLight, h*0.45*S.sstep(0.4,0.85,n) + Math.max(0,ny)*0.18);
    if(ny<-0.25) out.multiplyScalar(0.72); // shaded underside
  }
  var canopyMesh=mesh(S.meshSDF(canopy,[[-3.9,3.4,-3.9],[3.9,8.9,3.9]],21,canopyPaint,'tree-canopy'),
    S.sculptMat({roughness:0.72}));
  canopyMesh.name='canopy'; g.add(canopyMesh);
  // leaf-shard fringe + fruit, merged
  var fringe=[];
  for(i=0;i<20;i++){
    var th=S.hash3(i,1.7,4.2)*Math.PI*2, ph=0.35+S.hash3(i,8.1,2.3)*1.9;
    var b=blobs[i%blobs.length];
    var px=b[0]+Math.sin(ph)*Math.cos(th)*b[3]*0.98,
        py=b[1]+Math.cos(ph)*b[3]*0.8,
        pz=b[2]+Math.sin(ph)*Math.sin(th)*b[3]*0.98;
    fringe.push({geo:S.leafShard(0.55,0.3,0.45,0.4,0x35702a,0xa8e06a,'tree-leaf',6,3),
      x:px,y:py,z:pz,rx:ph+2.6,ry:th,rz:(S.hash3(i,3,3)-0.5)*0.9});
    if(i%3===0) fringe.push({geo:new THREE.IcosahedronGeometry(0.1,0),
      x:px*1.01,y:py-0.18,z:pz*1.01,tint:0xd94848});
  }
  g.add(mesh(S.mergeGeoms(fringe),S.sculptMat({roughness:0.65,double:true})));
  g.userData.canopy=canopyMesh;
  return g;
}
window.EoUFoundations={buildLeafkitSculpt:buildLeafkitSculpt,buildCottage:buildCottage,buildTree:buildTree,trisOf:trisOf};

/* ============================================================
   Showcase placement — a small garden plot on Crosshaven's
   south-east plaza (54,54), clear of houses/roads (verified:
   no colliders within 16u, dry, plaza-flat). Front faces the
   plaza centre. Purely additive: colliders only, no gameplay,
   quest, save or UI changes.
   ============================================================ */
var showcase=null, leafkitHolder=null, leafkitFallback=null, leafkitSource='fallback-pending';
function buildFoundationsShowcase(){
  if(showcase || typeof scene==='undefined' || !scene) return showcase;
  try{
    var cx=54, cz=54;
    var gy=(typeof standY==='function')?standY(cx,cz):0;
    var g=new THREE.Group(); g.name='FoundationsShowcase';
    g.position.set(cx,gy,cz); g.rotation.y=Math.atan2(-cx,-cz);
    var stone=S.mottlePaint(0xa39a8c,0x746c5e,2.8,0.8);
    var grass=S.mottlePaint(0x69b455,0x47853a,2.2,0.7);
    // garden plot + path
    var plot=mesh(S.bevelBox(15.5,0.32,11.5,0.14,grass,'show-plot'),S.sculptMat({roughness:0.95}),0,0.1,-0.6);
    plot.castShadow=false; g.add(plot);
    var pathParts=[];
    for(var i=0;i<6;i++) pathParts.push({geo:S.bevelBox(1.5,0.16,1.05,0.06,stone,'show-pathstone'),
      x:0.4+(S.hash3(i,2,5)-0.5)*0.35, y:0.3, z:4.6-i*1.25, ry:(S.hash3(i,7,1)-0.5)*0.35});
    var path=mesh(S.mergeGeoms(pathParts),S.sculptMat({roughness:0.9})); path.castShadow=false; g.add(path);
    // cottage + tree
    var cottage=buildCottage(); cottage.position.set(-4.3,0.22,-2.9); cottage.rotation.y=0.1; g.add(cottage);
    var tree=buildTree(); tree.position.set(5.1,0.22,-2.4); g.add(tree);
    // Leafkit plinth
    var plinth=new THREE.Group(); plinth.position.set(1.5,0.22,2.9);
    plinth.add(mesh(new THREE.CylinderGeometry(1.05,1.25,0.55,18),S.sculptMat({roughness:0.88}),0,0.27,0));
    // (cylinder has no vertex colours — paint via tint material instead)
    plinth.children[0].material=S.solidMat(0x9a938a,{roughness:0.88});
    var moss=mesh(new THREE.CylinderGeometry(1.0,1.05,0.14,18),S.solidMat(0x5da34a,{roughness:0.95}),0,0.58,0);
    plinth.add(moss);
    leafkitHolder=new THREE.Group(); leafkitHolder.name='LeafkitHolder';
    leafkitHolder.position.set(0,0.65,0); leafkitHolder.scale.setScalar(1.3);
    leafkitFallback=buildLeafkitSculpt();
    leafkitHolder.add(leafkitFallback);
    plinth.add(leafkitHolder);
    g.add(plinth);
    // signpost
    var sign=new THREE.Group(); sign.position.set(-2.2,0.22,3.6); sign.rotation.y=0.25;
    var timber=S.mottlePaint(0x6b4a2e,0x4a3018,3,0.7);
    sign.add(mesh(S.taperedTube([[0,0,0],[0,1.1,0],[0,2.0,0]],[0.11,0.09,0.08],8,timber,'show-signpost'),
      S.sculptMat({roughness:0.85})));
    sign.add(mesh(S.bevelBox(2.3,0.62,0.12,0.05,timber,'show-signboard'),S.sculptMat({roughness:0.85}),0,1.78,0));
    if(typeof labelSprite==='function'){
      var lab=labelSprite('Foundations Showcase','#ffe9a3',5.2); lab.position.set(0,2.55,0); sign.add(lab);
      var lab2=labelSprite('Leafkit · Cottage · Tree','#cfe8c8',4.4);
      lab2.position.set(0,1.78,0.35); sign.add(lab2);
    }
    g.add(sign);
    // low fence along the front, gap at the path
    var fenceParts=[], railGeo=S.bevelBox(1,0.11,0.07,0.03,timber,'show-rail'),
        picketGeo=S.bevelBox(0.13,0.95,0.06,0.03,timber,'show-picket');
    for(i=0;i<26;i++){
      var fx=-7.4+i*0.6;
      if(Math.abs(fx-0.4)<1.0) continue;
      fenceParts.push({geo:picketGeo,x:fx,y:0.68,z:5.0,rz:(S.hash3(i,4,9)-0.5)*0.05});
    }
    [-4.2,4.6].forEach(function(fx){
      fenceParts.push({geo:railGeo,x:fx,y:0.92,z:4.94,sx:6.2});
      fenceParts.push({geo:railGeo,x:fx,y:0.5,z:4.94,sx:6.2});
    });
    g.add(mesh(S.mergeGeoms(fenceParts),S.sculptMat({roughness:0.85})));
    // flower beds
    var bedParts=[];
    for(i=0;i<40;i++){
      var bx=-6.8+S.hash3(i,11,3)*13.6, bz=3.4+S.hash3(i,5,13)*1.3;
      if(Math.abs(bx-0.4)<1.1) continue;
      bedParts.push({geo:S.leafShard(0.34,0.18,0.4,0.4,0x35702a,0x8fce5e,'show-bedleaf',5,3),
        x:bx,y:0.26,z:bz,rx:-0.4,ry:S.hash3(i,1,1)*6.28});
      if(i%2===0) bedParts.push({geo:new THREE.IcosahedronGeometry(0.085,0),x:bx,y:0.52,z:bz,
        tint:[0xe86a8a,0xf2d13c,0xf6ead0,0xb48ae0][i%4]});
    }
    g.add(mesh(S.mergeGeoms(bedParts),S.sculptMat({roughness:0.65,double:true})));
    scene.add(g);
    showcase=g;
    // colliders in world space
    if(typeof colliders!=='undefined'){
      var yaw=g.rotation.y, cos=Math.cos(yaw), sin=Math.sin(yaw);
      function world(lx,lz){ return [cx+lx*cos+lz*sin, cz-lx*sin+lz*cos]; }
      [[-4.3,-2.9,4.6],[5.1,-2.4,1.15],[1.5,2.9,1.45],[-2.2,3.6,0.45]].forEach(function(c){
        var w=world(c[0],c[1]); colliders.push({x:w[0],z:w[1],r:c[2],foundations:true});
      });
    }
    // swap in the Blender GLB when it arrives; fallback stays on any failure
    EoUAssets.load('leafkit', buildLeafkitSculpt).then(function(res){
      leafkitSource=res.source;
      if(res.source==='glb' && leafkitHolder){
        leafkitHolder.clear(); leafkitHolder.add(res.group);
        res.group.traverse(function(o){ if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; } });
      }
      window.__v1Leafkit={source:res.source, reason:res.reason||null,
        clips:res.clips.map(function(c){return c.name;}),
        tris:leafkitHolder?trisOf(leafkitHolder):0};
    });
    window.__v1Showcase={x:cx,z:cz,gy:gy,
      cottageTris:trisOf(cottage), treeTris:trisOf(tree), leafkitSculptTris:trisOf(leafkitFallback)};
    return g;
  }catch(e){
    if(window.console) console.warn('[foundations] showcase skipped: '+(e&&e.message));
    window.__v1Showcase={error:String(e&&e.message||e)};
    return null;
  }
}
window.buildFoundationsShowcase=buildFoundationsShowcase;

/* per-frame: animation mixers + gentle idle life for the fallback */
window.__v1Tick=function(dt,t){
  EoUAssets.tick(dt);
  if(leafkitFallback && leafkitFallback.parent){
    var p=leafkitFallback.userData.parts;
    leafkitFallback.position.y=Math.sin(t*2.1)*0.018;              // breathing bob
    leafkitFallback.rotation.y=Math.sin(t*0.45)*0.14;              // looking around
    if(p.earL) p.earL.rotation.z=0.30+Math.sin(t*2.1+0.6)*0.045;
    if(p.earR) p.earR.rotation.z=-0.30-Math.sin(t*2.1)*0.045;
    if(p.tail) p.tail.rotation.y=Math.sin(t*3.4)*0.3;             // tail wag
  }
  if(showcase){
    var tree=showcase.getObjectByName('FoundationsTree');
    if(tree&&tree.userData.canopy) tree.userData.canopy.rotation.z=Math.sin(t*0.7)*0.006;
    var cottage=showcase.getObjectByName('FoundationsCottage');
    if(cottage&&cottage.userData.lanternMat){
      var glow=(typeof window.__lampGlow==='number')?window.__lampGlow:0;
      cottage.userData.lanternMat.emissiveIntensity=0.22+glow*1.5+Math.sin(t*9.3)*0.05*glow;
    }
  }
};

/* test hooks */
window.__testFoundations=function(opts){
  opts=opts||{};
  var out={showcase:window.__v1Showcase||null, env:window.__v1Env||null,
    leafkit:window.__v1Leafkit||{source:leafkitSource},
    assetState:EoUAssets.state, mixers:EoUAssets.mixers.length,
    mixerTime:EoUAssets.mixers.length?+EoUAssets.mixers[0].time.toFixed(3):null};
  if(showcase){
    out.showcaseTris=trisOf(showcase);
    var lk=showcase.getObjectByName('LeafkitHolder');
    out.leafkitTris=lk?trisOf(lk):0;
    var bone=null;
    if(lk) lk.traverse(function(o){ if(!bone&&o.isBone&&/head/i.test(o.name)) bone=o; });
    if(bone){ var v=new THREE.Vector3(); bone.getWorldPosition(v);
      out.headBone={name:bone.name,x:+v.x.toFixed(3),y:+v.y.toFixed(3),z:+v.z.toFixed(3)}; }
  }
  if(opts.fallbackTest){
    return EoUAssets.load('leafkit-fallback-test', buildLeafkitSculpt, 'assets/models/__missing__.glb')
      .then(function(res){
        out.fallbackTest={source:res.source, reason:res.reason, tris:trisOf(res.group),
          stillShowing:leafkitSource};
        return out;
      });
  }
  out.ok=!!showcase && !!(window.__v1Env&&window.__v1Env.applied);
  return out;
};
window.__v1Perf=function(){
  var meshes=0,tris=0,lights={};
  if(typeof scene!=='undefined'&&scene) scene.traverse(function(o){
    if(o.isMesh){ meshes++; var g=o.geometry;
      if(g) tris+=(g.index?g.index.count:g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1); }
    if(o.isLight) lights[o.type]=(lights[o.type]||0)+1;
  });
  return {
    drawCalls:(typeof renderer!=='undefined'&&renderer)?renderer.info.render.calls:null,
    renderedTris:(typeof renderer!=='undefined'&&renderer)?renderer.info.render.triangles:null,
    geometries:(typeof renderer!=='undefined'&&renderer)?renderer.info.memory.geometries:null,
    textures:(typeof renderer!=='undefined'&&renderer)?renderer.info.memory.textures:null,
    programs:(typeof renderer!=='undefined'&&renderer&&renderer.info.programs)?renderer.info.programs.length:null,
    sceneMeshes:meshes, sceneTrisApprox:Math.round(tris), lights:lights
  };
};
})();
