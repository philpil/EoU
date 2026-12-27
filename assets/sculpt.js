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
        quad(cv(i-1,j,k-1),cv(i-1,j,k),cv(i,j,k),cv(i,j,k-1), v0>=0); }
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
   sparse accessors, Draco/meshopt compression, KHR extensions
   other than KHR_texture_basisu (V3.2.0 — see __ktx2Texture).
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
/* V3.1.2 phone tailoring: on phone-class devices (same predicate as
   the world.js tailor gate), embedded GLB textures larger than 1024 px
   are downscaled to fit 1024 on decode - the texture budget for this
   phone class. This one hook covers every GLB texture in the game
   (Kinari, NPCs, buildings, world objects), since all of them funnel
   through __dedupTexture below. Desktop/iPad decode at full size. */
var EOU_PHONE_TEXCAP = false;
try { EOU_PHONE_TEXCAP = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
/* V3.1.3 phone tailoring round 2: on phone-class devices (same
   predicate) GLB loads stream through the timed build queue in
   loadGLB below, and GLB meshes are born with castShadow=false —
   the world.js tailor sweep is the single owner of caster flags
   on phones and lights the near field. Desktop/iPad: flag off,
   every path below is the original one. */
var EOU_PHONE_Q = false;
try { EOU_PHONE_Q = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
var __texCache = {}, __texHits = 0;
/* ============================================================
   V3.2.4 — phone texture governor (Phil's direction, 2026-12-22:
   "stagger the texture loading with a ceiling"). Two recorder
   catches on live V3.2.3 died at tex 168 and tex 179 resident
   textures, ~1–1.5 min after entering a dense area, with the
   queue empty, no context loss, casters exonerated (495 vs 6).
   The streamed GLB texture set is a one-way ratchet: loads are
   distance-gated but residency is not — template unload requires
   no instance within 800 m, which at a town spawn (and between
   the closely-spaced regions) is never true, and the dedup cache
   below was never evicted, so even disposed templates kept their
   CPU-side texture data for the session.
   This governor, PHONES ONLY (EOU_PHONE_Q; desktop untouched):
   (1) ACCOUNTING — every texture created by a GLB build is
       attributed to that build's URL (builds are bracketed in
       __govBuild) with its real decoded byte size, noted by the
       KTX2 fill / raster onload hooks. Player + companion builds
       are attributed as 'exempt' (counted in the total, never
       gated or evicted — Phil's rule).
   (2) CEILING — character-template textures (kinari/humanoid
       GLBs, the evictable class) are capped at GOV_CEIL_TPL,
       scenery/building GLB textures at GOV_CEIL_SCENERY, and all
       GLB textures together at GOV_CEIL_TOTAL. A queued build
       that would cross its ceiling WAITS (its procedural
       fallback stays on screen — fallback-first preserved) while
       the governor asks the character loaders to evict their
       farthest resident templates (real disposal via their own
       unload paths + cache release here). Fail-open: a build
       gated longer than GOV_GATE_DEADLINE_MS runs anyway — the
       queue may delay a swap, never prevent one.
       V3.2.9 AMENDMENT: the fail-open above was a BUNCH release
       in practice — a synchronised backlog crossed the 25 s
       deadline together and ran together (catch 5: tpl 47.3 MB
       against the 24 MB ceiling; catch 9: tpl 30/24). The
       fail-open is now a BOUNDED LIVENESS RELEASE in __pqTick:
       past the deadline, at most ONE gated job per stagger
       window (GOV_WINDOW_MS) is released, however deep the
       backlog; and a job blocked by its OWN class ceiling is
       never released at all — it gets a forced eviction
       attempt and otherwise waits for eviction headroom, so
       the operative 24 MB template ceiling holds in practice,
       not just in fair weather (the bypass survives only for
       total/scenery-brake blocks past 60 s, where the job
       fits its own ceiling). The stagger's >10 s age
       exemption is also gone
       (see __govCanBuild): age no longer exempts a job from
       pacing; the bounded release is the only way past the
       gate, so the budget binds at every backlog depth.
   (3) STAGGER — once resident GLB texture bytes pass
       GOV_SOFT_FLOOR, new texture bytes are paced to
       GOV_WINDOW_BYTES per GOV_WINDOW_MS: entering a dense area
       spreads the transcode/upload pile-in over time instead of
       landing it in ~20 s.
   Byte basis (offline inventory of all 354 GLBs, phone rules):
   a Kinari texture is 1.33 MB (2048² KTX2 capped to 1024), an NPC
   template's bound texture 1.33 MB (plus ~2.7 MB unbound KTX2
   data retained CPU-side), a building's raster textures average
   ~3.3 MB/file at the 1024 cap. The death-zone totals are
   estimated in fix-v324/REPORT.md. CALIBRATION (harness-measured,
   see REPORT.md): the scenery/building GLB textures loaded by
   world build are a fixed BASELINE of ~175 MB by this accounting
   — they are inside the phone's opening tex count, not part of
   the death-window climb — so scenery and total get high
   runaway-brake ceilings only. The operative ceiling is on the
   character-template class: the one class that streams, grows
   one-way during the death window and can be evicted. */
var GOV = {
  on: EOU_PHONE_Q, /* phones only; every hook below no-ops when false */
  CEIL_TPL: 24 * 1048576, CEIL_SCENERY: 224 * 1048576, CEIL_TOTAL: 256 * 1048576,
  SOFT_FLOOR: 16 * 1048576, WINDOW_MS: 2000, WINDOW_BYTES: 6 * 1048576,
  GATE_DEADLINE_MS: 25000,
  /* V3.2.9: a CEILING-blocked job is only liveness-released past
     this longer deadline (and only after a forced eviction
     attempt has failed to make room) — see __pqTick. */
  HARD_DEADLINE_MS: 60000,
  owners: {}, keyOwners: {}, texBytes: {}, keyCls: {},
  totalBytes: 0, tplBytes: 0, sceneryBytes: 0,
  recent: [], evictors: [], cur: null,
  /* V3.2.9: bounded-release bookkeeping — the timestamp of the
     last liveness release and why the most recent gate check
     blocked ('ceiling' | 'stagger' | null), for the audit. */
  lastReleaseAt: 0, blockReason: null,
  stats: { gatedTicks: 0, gateWaits: 0, gatedJobs: 0, evictions: 0, evictedBytes: 0, releasedBytes: 0, releasedTex: 0, releases: 0, fastLane: 0, fastEstBytes: 0 }
};
var __govTexKey = new WeakMap();
function __govClsOf(url, exempt){
  if(exempt) return 'exempt';
  return (url && (url.indexOf('kinari-') >= 0 || url.indexOf('humanoid-') >= 0)) ? 'tpl' : 'scenery';
}
/* V3.2.14 — Phil's streaming tiers (2026-12-24), derived centrally
   here from the model URL so EVERY caller of loadGLB is covered
   without touching call sites: tier 1 = Kinari/NPC templates and
   flight craft/docks/ports; tier 2 = world-object tree templates;
   tier 3 = buildings; tier 4 = rocks/grass/flowers-class world
   objects; tier 5 = everything else. Player/companion never reach
   this function (they bypass the queue in loadGLB). */
function __tierOfUrl(url){
  var u = ('' + (Array.isArray(url) ? url[0] : url) || '').toLowerCase();
  if(u.indexOf('kinari-') >= 0 || u.indexOf('humanoid-') >= 0
     || u.indexOf('flight-dock') >= 0 || u.indexOf('flight-balloon') >= 0
     || u.indexOf('flight-roost') >= 0 || u.indexOf('airship-port') >= 0
     || u.indexOf('sea-port') >= 0) return 1;
  if(u.indexOf('obj-tree-') >= 0) return 2;
  if(u.indexOf('obj-rock-') >= 0 || u.indexOf('obj-bush') >= 0
     || u.indexOf('obj-forage-bush') >= 0 || u.indexOf('obj-glow-mushroom') >= 0
     || u.indexOf('obj-crystal-cluster') >= 0 || u.indexOf('obj-coral') >= 0
     || u.indexOf('obj-planter') >= 0 || u.indexOf('obj-bloom-shell') >= 0) return 4;
  var B = ['arena','castle-','guildhall','house-cottage','your-home','kinari-centre',
           'med-centre','research-centre','sanctuary','market-stall','tavern','townhall',
           'watchtower','smelter','lighthouse','tree-observatory','windmill',
           'quarry-office','storm-beacon','swamp-dock','aurora-lodge'];
  for(var i = 0; i < B.length; i++) if(u.indexOf(B[i]) >= 0) return 3;
  return 5;
}
function __tierOfJob(job){
  if(job && job.meta){
    if(typeof job.meta.tier === 'number') return job.meta.tier;
    if(job.meta.url) return __tierOfUrl(job.meta.url);
  }
  return 5;
}
function __govNoteTex(tex, bytes){
  if(!GOV.on || !tex || !(bytes > 0)) return;
  var key = __govTexKey.get(tex);
  if(!key || GOV.texBytes[key] !== undefined) return;
  GOV.texBytes[key] = bytes;
  var cls = GOV.keyCls[key] || 'scenery';
  GOV.totalBytes += bytes;
  if(cls === 'tpl') GOV.tplBytes += bytes; else if(cls === 'scenery') GOV.sceneryBytes += bytes;
  GOV.recent.push([performance.now(), bytes]);
}
function __govRegisterTex(tex, key){
  if(!GOV.on) return;
  __govTexKey.set(tex, key);
  var cur = GOV.cur;
  if(cur){
    (GOV.keyOwners[key] = GOV.keyOwners[key] || {})[cur.url] = true;
    var ow = GOV.owners[cur.url] || (GOV.owners[cur.url] = { keys: {}, cls: cur.cls, exempt: cur.exempt });
    ow.keys[key] = true;
    if(GOV.keyCls[key] === undefined) GOV.keyCls[key] = cur.cls;
  }
}
function __govBuild(url, priFn, exempt, fn){
  if(!GOV.on) return fn();
  var prev = GOV.cur;
  GOV.cur = { url: url || '(unknown)', cls: __govClsOf(url, exempt), exempt: !!exempt };
  try { return fn(); } finally { GOV.cur = prev; }
}
function __govEstFor(url, cls){
  var ow = url && GOV.owners[url];
  if(ow){
    var b = 0; for(var k in ow.keys) b += GOV.texBytes[k] || 0;
    if(b > 0) return b;
  }
  /* V3.2.14: the unknown-template estimate is per class. The old
     flat 4 MB for every tpl URL overstates a Kinari template 3x
     (measured: exactly one 1.33 MB texture per Kinari template in
     the harness admission log) — at tpl 21.3 MB that phantom
     estimate ceiling-blocked Kinari builds whose real 1.33 MB
     fitted the remaining headroom, stalling near swaps the
     ordering had correctly prioritised. NPC templates really are
     ~4 MB (3 x 1.33 MB notes), so their estimate is unchanged.
     Known owners still return their real noted bytes above. */
  if(cls === 'tpl') return (url && url.indexOf('kinari-') >= 0) ? Math.round(1.5 * 1048576) : 4 * 1048576;
  return 3 * 1048576;
}
function __govMakeRoom(needBytes, cls){
  var freed = 0, guard = 0;
  while(freed < needBytes && guard++ < 24){
    var got = 0;
    for(var i = 0; i < GOV.evictors.length; i++){
      try { got += GOV.evictors[i](needBytes - freed) || 0; } catch (e) {}
      if(freed + got >= needBytes) break;
    }
    if(got <= 0) break;
    freed += got;
  }
  return freed;
}
function __govCanBuild(url, cls, exempt, ageMs, fast){
  if(!GOV.on || exempt) return true;
  var est = __govEstFor(url, cls);
  var now = performance.now();
  while(GOV.recent.length && now - GOV.recent[0][0] > GOV.WINDOW_MS) GOV.recent.shift();
  var total = GOV.totalBytes, classBytes = (cls === 'tpl') ? GOV.tplBytes : GOV.sceneryBytes;
  var classCeil = (cls === 'tpl') ? GOV.CEIL_TPL : GOV.CEIL_SCENERY;
  if(classBytes + est > classCeil || total + est > GOV.CEIL_TOTAL){
    GOV.stats.gateWaits++;
    /* Eviction is asked at most once a second, however often the
       build queue re-checks the gate. */
    if(now - (GOV.lastEvictAt || 0) > 1000){ GOV.lastEvictAt = now; __govMakeRoom(est, cls); }
    total = GOV.totalBytes; classBytes = (cls === 'tpl') ? GOV.tplBytes : GOV.sceneryBytes;
    if(classBytes + est > classCeil || total + est > GOV.CEIL_TOTAL){ GOV.blockReason = 'ceiling'; return false; }
  }
  /* Stagger pacing. V3.2.9: the >10 s AGE EXEMPTION IS REMOVED.
     It read "a job that has already waited 10 s is not part of an
     entry burst any more" — true of one job, false of a backlog:
     at a cold spawn the whole queue ages past 10 s TOGETHER, the
     exemption switched pacing off exactly when the burst was
     biggest, and decode ran at ~20 MB/s against the 3 MB/s
     design rate (catch 7). Pacing now applies at every age; the
     window cannot deadlock (it only blocks while bytes are
     landing, and an idle window empties within WINDOW_MS), and
     liveness for genuinely stuck jobs is provided by __pqTick's
     bounded release (one job per window past the deadline),
     not by exempting the flood. ageMs is kept in the signature
     for the caller; it no longer changes the verdict. */
  if(total > GOV.SOFT_FLOOR){
    var win = 0; for(var i = 0; i < GOV.recent.length; i++) win += GOV.recent[i][1];
    if(win + est > GOV.WINDOW_BYTES){
      /* V3.2.14 FAST LANE: a tier-1 character job whose nearest
         instance is within 50 m may proceed ahead of the stagger
         pacing — the ceiling checks above have ALREADY passed for
         this job, so the fast lane can never cross a ceiling; it
         only borrows pace. The borrow is accounted here
         (stats.fastLane / fastEstBytes, shown in the snapshot and
         the recorder's gov line), never hidden. */
      if(fast){ GOV.stats.fastLane++; GOV.stats.fastEstBytes += est; GOV.blockReason = null; return true; }
      GOV.stats.gateWaits++; GOV.blockReason = 'stagger'; return false;
    }
  }
  GOV.blockReason = null;
  return true;
}
/* Called by the character loaders after their own dispose path
   has run for a template: drops the dedup-cache entries whose
   last owner is gone, so the CPU-side texture data is freed too
   (previously the cache ratcheted for the whole session). */
function __govRelease(url){
  if(!GOV.on || !url) return 0;
  var ow = GOV.owners[url]; if(!ow) return 0;
  var freed = 0;
  for(var key in ow.keys){
    var kos = GOV.keyOwners[key];
    if(kos){ delete kos[url]; if(Object.keys(kos).length) continue; }
    delete GOV.keyOwners[key];
    var b = GOV.texBytes[key];
    if(b){
      freed += b; GOV.totalBytes -= b;
      var cls = GOV.keyCls[key];
      if(cls === 'tpl') GOV.tplBytes -= b; else if(cls === 'scenery') GOV.sceneryBytes -= b;
      delete GOV.texBytes[key]; GOV.stats.releasedBytes += b; GOV.stats.releasedTex++;
    }
    delete GOV.keyCls[key];
    if(__texCache[key]) delete __texCache[key];
  }
  delete GOV.owners[url];
  return freed;
}
window.EoUGov = {
  registerEvictor: function(fn){ if(typeof fn === 'function') GOV.evictors.push(fn); },
  release: __govRelease,
  pressure: function(){ return GOV.on ? Math.min(1, Math.max(GOV.tplBytes / GOV.CEIL_TPL, GOV.totalBytes / GOV.CEIL_TOTAL)) : 0; },
  snapshot: function(){
    return { on: GOV.on, totalMB: +(GOV.totalBytes / 1048576).toFixed(1),
      tplMB: +(GOV.tplBytes / 1048576).toFixed(1), sceneryMB: +(GOV.sceneryBytes / 1048576).toFixed(1),
      ceilTplMB: GOV.CEIL_TPL / 1048576, ceilSceneryMB: GOV.CEIL_SCENERY / 1048576, ceilTotalMB: GOV.CEIL_TOTAL / 1048576,
      owners: Object.keys(GOV.owners).length, gatedWaits: GOV.stats.gateWaits, gatedJobs: GOV.stats.gatedJobs,
      releases: GOV.stats.releases, fastLane: GOV.stats.fastLane, fastLaneMB: +(GOV.stats.fastEstBytes / 1048576).toFixed(1), blockReason: GOV.blockReason,
      evictions: GOV.stats.evictions, evictedMB: +(GOV.stats.evictedBytes / 1048576).toFixed(1),
      releasedMB: +(GOV.stats.releasedBytes / 1048576).toFixed(1), releasedTex: GOV.stats.releasedTex,
      /* V3.2.6: upload-time view (UP is defined below; snapshot is
         only called at runtime, after the whole file has run). */
      upTotalMB: +(UP.totalBytes / 1048576).toFixed(1), upTplMB: +(UP.tplBytes / 1048576).toFixed(1),
      upScenMB: +(UP.scenBytes / 1048576).toFixed(1), upOtherMB: +(UP.otherBytes / 1048576).toFixed(1),
      upRateMB: +(__upRateBytes() / 1048576).toFixed(1),
      warmPending: UP.warmPending, warmPendingMB: +(UP.warmPendingMB / 1048576).toFixed(1),
      warmedMB: +(UP.warmedMB / 1048576).toFixed(1),
      warmWinMB: +(__upWarmWindowBytes() / 1048576).toFixed(1), warmCapMB: UP_WARM_CAP_10S / 1048576 };
  }
};
window.__texPressure = function(){ return window.EoUGov.pressure(); };
/* ============================================================
   V3.2.6 — upload-time accounting + paced texture pre-warm
   (PHONES ONLY — same GOV.on gate; desktop never starts the
   timer and uploads stay purely lazy, as before).
   Catch 4 (live V3.2.5) died with every decode-side number flat:
   the governor meters textures when they are DECODED (build
   time), but three.js uploads a texture to the GPU the first
   time a rendered material binds it — and all scenery is built
   (decoded) at world build. Arriving somewhere new therefore
   detonates a stockpile of already-decoded textures in a couple
   of seconds (+81 renderer textures in the final 2 s of catch 4,
   est. +90–300 MB of GPU texture), invisible to the meter.
   Two responses, both in this block:
   (1) ACCOUNTING AT UPLOAD TIME — a census on the warm timer
       polls renderer.properties for every texture attached to a
       scene material (the pool below — GLB textures keep their
       governor class; canvas/other textures are estimated and
       classed 'other') and counts a texture's bytes the first
       time its __webglTexture appears (and again if its
       properties version changes after a dispose/re-upload).
       EoUGov.snapshot gains upTotalMB / upTplMB / upScenMB /
       upOtherMB / upRateMB (MB uploaded in the last 10 s), so
       the recorder's gov line now shows GPU reality next to
       decode reality. This build's three has no texture
       onUpload callback (checked in the vendored source);
       polling is the hook.
   (2) PACED PRE-WARM — the same timer force-uploads ready but
       not-yet-uploaded textures via renderer.initTexture (which
       uploads without rendering), nearest-first to a focus point,
       under a per-tick byte+count budget: on foot the focus is
       the player; during a balloon flight it is the DESTINATION
       dock (published by flight-dock as window.__flightDest),
       with a doubled budget in the descent (p > 0.55) — the
       destination pre-warm. Warming starts as soon as the world
       exists, so the ~175 MB scenery baseline uploads as a ramp
       across the first minute instead of as arrival bursts, and
       an on-foot town entry is covered the same way (its scenery
       was warmed while approaching / standing elsewhere).
       Instance positions come from a scene index rebuilt when
       the texture population changes: up to 6 spread positions
       per texture (shared textures get positions everywhere and
       so warm early — correct, they render everywhere).
       TRADE, stated plainly: a texture can now be GPU-resident
       a while before it is first visible; the total resident set
       is unchanged (the same textures upload eventually anyway),
       only the timing moves earlier and spreads out. Nothing
       visual changes — initTexture uploads the identical bytes
       the first render would have. */
var UP = {
  pool: new Map(),     /* texture uuid -> {tex, bytes, cls, key, lastVer, pos:[[x,z],...]} */
  totalBytes: 0, tplBytes: 0, scenBytes: 0, otherBytes: 0,
  recent: [],          /* [ms, bytes] first-upload events, 10 s rate window */
  warmPending: 0, warmPendingMB: 0, warmedTex: 0, warmedMB: 0,
  poolKeys: -1, tickN: 0,
  /* V3.2.18: attribution logs (rings, newest last). uploadEvents:
     every first-upload the census counts, with class/key/name/
     size — the flight recorder asks __upBurstInfo() who made up
     an upload burst (catch 14's +37 MB step was unattributable).
     warmEvents/warmRecent: the warmer's own spends, for the
     warmer-vs-binds split and the per-10 s warmer budget. */
  uploadEvents: [], warmEvents: [], warmRecent: []
};
/* V3.2.18: per-10 s pre-warmer budget — 12 MB. Rationale: the
   warmer is speculative; its job is to smooth the stockpile
   drain, not to win it. Catch 12 (the longest survival of the
   post-3.2.10 catches) averaged ~12.8 MB per 10 s across ALL
   uploads; catch 14's warmer alone averaged ~9.7 MB/10 s, so
   12 MB/10 s does not slow the observed normal ramp — it only
   removes the warmer's ability to step tens of MB in a couple
   of seconds (its raw tick budget otherwise allows 16 MB/s).
   The cap binds ONLY the warmer: first-render binds and every
   gameplay load path are untouched, and an explicit staging
   request (UP_STAGE — the game itself is holding the player on
   a travel screen) is exempt. */
var UP_WARM_CAP_10S = 12 * 1048576;
function __upWarmWindowBytes(){
  var now = performance.now(), b = 0;
  while(UP.warmRecent.length && now - UP.warmRecent[0][0] > 10000) UP.warmRecent.shift();
  for(var i = 0; i < UP.warmRecent.length; i++) b += UP.warmRecent[i][1];
  return b;
}
function __upRateBytes(){
  var now = performance.now(), b = 0;
  for(var i = 0; i < UP.recent.length; i++) if(now - UP.recent[i][0] <= 10000) b += UP.recent[i][1];
  return b;
}
function __upRenderer(){
  var R = window.renderer;
  return (R && R.properties && typeof R.initTexture === 'function') ? R : null;
}
function __upReady(tex){
  return !!(tex && tex.image && tex.image.width > 0);
}
function __upState(R, tex){
  try { return R.properties.get(tex); } catch (e) { return null; }
}
function __upEstBytes(tex){
  var img = tex.image || {};
  var w = img.width || (tex.mipmaps && tex.mipmaps[0] && tex.mipmaps[0].width) || 0;
  var h = img.height || (tex.mipmaps && tex.mipmaps[0] && tex.mipmaps[0].height) || 0;
  if(!w || !h) return 0;
  return tex.isCompressedTexture ? Math.round(w * h * 4 / 3) : Math.round(w * h * 4 * 4 / 3);
}
/* The pool covers EVERY texture attached to a scene material —
   the V3.2.6 harness census showed most upload bytes are canvas
   textures (terrain/building canvases) that never pass through
   __texCache. Governor-known textures keep their exact bytes and
   class; the rest are estimated and classed 'other'. Positions
   (up to 6 spread instance spots per texture) drive the
   nearest-first warm order. Rebuilt when the GLB texture
   population changes or every ~15 s. */
function __upRebuildPool(){
  var sc = window.scene; if(!sc) return;
  var govByUuid = {};
  for(var key in __texCache){
    var t = __texCache[key];
    if(t && GOV.texBytes[key]) govByUuid[t.uuid] = { key: key, bytes: GOV.texBytes[key], cls: GOV.keyCls[key] || 'scenery' };
  }
  var seen = {};
  sc.traverse(function(o){
    /* Sprites included: label/nameplate textures are a numerous
       small-texture class that otherwise first-renders in a
       burst when entering a populated area (the candidate fly
       run's residual arrival step was mostly small textures
       outside the mesh-only pool). */
    if(!o.isMesh && !o.isSprite) return;
    var e = o.matrixWorld && o.matrixWorld.elements;
    if(!e) return;
    var ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    var x = e[12], z = e[14];
    for(var i = 0; i < ms.length; i++){
      var m = ms[i]; if(!m) continue;
      for(var p in m){
        var v = m[p];
        if(v && v.isTexture){
          seen[v.uuid] = true;
          var g = govByUuid[v.uuid];
          var ent = UP.pool.get(v.uuid);
          if(!ent){
            ent = { tex: v, bytes: g ? g.bytes : __upEstBytes(v), cls: g ? g.cls : 'other', key: g ? g.key : null, lastVer: -1, pos: [] };
            UP.pool.set(v.uuid, ent);
          } else if(g){ ent.bytes = g.bytes; ent.cls = g.cls; ent.key = g.key; }
          else if(!ent.bytes) ent.bytes = __upEstBytes(v);
          if(ent.pos.length < 6){
            var dup = false;
            for(var j = 0; j < ent.pos.length; j++){ var dx = ent.pos[j][0] - x, dz = ent.pos[j][1] - z; if(dx * dx + dz * dz < 400){ dup = true; break; } }
            if(!dup) ent.pos.push([x, z]);
          }
        }
      }
    }
  });
  UP.pool.forEach(function(ent, uuid){
    if(!seen[uuid] && !(ent.key && __texCache[ent.key])) UP.pool.delete(uuid);
  });
  var n = 0; for(var k in __texCache) n++;
  UP.poolKeys = n;
}
function __upCensus(R){
  var now = performance.now();
  while(UP.recent.length && now - UP.recent[0][0] > 10000) UP.recent.shift();
  UP.pool.forEach(function(ent){
    var st = __upState(R, ent.tex);
    if(!st || !st.__webglTexture){ ent.lastVer = -1; return; }
    if(ent.lastVer === st.__version) return;
    ent.lastVer = st.__version;
    if(!ent.bytes) ent.bytes = __upEstBytes(ent.tex);
    UP.totalBytes += ent.bytes;
    if(ent.cls === 'tpl') UP.tplBytes += ent.bytes;
    else if(ent.cls === 'scenery') UP.scenBytes += ent.bytes;
    else UP.otherBytes += ent.bytes;
    UP.recent.push([now, ent.bytes]);
    /* V3.2.18: keep the identity of the upload for burst
       attribution (class + governor key or texture name + pixel
       size — the best tags available; pool keys are content
       keys, not URLs). Ring-capped; written only here, on the
       census tick, never per frame. */
    UP.uploadEvents.push({ t: now, bytes: ent.bytes, cls: ent.cls, key: ent.key || null,
      name: (ent.tex && ent.tex.name) || null,
      w: (ent.tex && ent.tex.image && ent.tex.image.width) || 0,
      h: (ent.tex && ent.tex.image && ent.tex.image.height) || 0 });
    if(UP.uploadEvents.length > 256) UP.uploadEvents.splice(0, UP.uploadEvents.length - 256);
  });
}
function __upWarmTick(){
  if(!GOV.on || document.hidden) return;
  var R = __upRenderer(); if(!R) return;
  UP.tickN++;
  var keyCount = 0; for(var k0 in __texCache) keyCount++;
  if(UP.poolKeys !== keyCount || UP.tickN % 30 === 15){ try { __upRebuildPool(); } catch (e) {} }
  if(UP.tickN % 2 === 0) __upCensus(R);
  var pm = window.playerMesh; if(!pm) return;
  var fx = pm.position.x, fz = pm.position.z, boost = false;
  var fd = window.__flightDest;
  if(window.__flightLock && fd){ fx = fd.x; fz = fd.z; boost = fd.p > 0.55; }
  else if(UP_STAGE){ fx = UP_STAGE.x; fz = UP_STAGE.z; boost = true; }
  var budget = boost ? 16777216 : 8388608, maxN = boost ? 16 : 10;
  /* Warm range: only textures with an instance within this
     radius of the focus are warmed (or counted pending) — the
     warmer prepares the neighbourhood the player is in / flying
     to, it does NOT front-load the whole world. Textures with
     no recorded instance position (shared/global) always warm. */
  var radius = UP_STAGE ? UP_STAGE.radius : ((window.__flightLock && fd) ? 500 : 400), r2 = radius * radius;
  var cands = [], pendN = 0, pendB = 0;
  UP.pool.forEach(function(ent){
    var st = __upState(R, ent.tex);
    if(st && st.__webglTexture) return;
    var d = Infinity;
    for(var i = 0; i < ent.pos.length; i++){ var dx = ent.pos[i][0] - fx, dz = ent.pos[i][1] - fz, dd = dx * dx + dz * dz; if(dd < d) d = dd; }
    if(ent.pos.length && d > r2) return;
    pendN++;
    if(!__upReady(ent.tex)) return;
    pendB += ent.bytes;
    cands.push({ key: ent.key, tex: ent.tex, bytes: ent.bytes, d: d, cls: ent.cls });
  });
  UP.warmPending = pendN; UP.warmPendingMB = pendB;
  if(!cands.length) return;
  /* V3.2.14: Phil's tier order applied to warming as far as the
     pool can see it — character-template textures (cls 'tpl',
     tier 1) warm before scenery GLB textures (tier 2–3 class),
     which warm before canvas/other; nearest-first within a
     class. Finer scenery tiers are NOT identifiable here: pool
     keys are content hashes, not URLs (stated in the report). */
  cands.sort(function(a, b){
    var ta = a.cls === 'tpl' ? 1 : (a.cls === 'scenery' ? 3 : 5);
    var tb = b.cls === 'tpl' ? 1 : (b.cls === 'scenery' ? 3 : 5);
    if(ta !== tb) return ta - tb;
    return (a.d - b.d) || (b.bytes - a.bytes);
  });
  /* V3.2.18: the per-10 s warmer budget (UP_WARM_CAP_10S above)
     trims this tick's byte budget to whatever is left in the
     rolling window. UP_STAGE is exempt — an explicit staging
     request means the game is holding the player on a travel
     screen for exactly this load. Nothing else is gated: a
     capped warmer simply leaves textures to upload lazily on
     first render, exactly as they did before the warmer
     existed. */
  if(!UP_STAGE){
    var capLeft = UP_WARM_CAP_10S - __upWarmWindowBytes();
    if(capLeft <= 0) return;
    if(capLeft < budget) budget = capLeft;
  }
  var spent = 0, done = 0;
  for(var c = 0; c < cands.length && done < maxN && spent < budget; c++){
    try { R.initTexture(cands[c].tex); } catch (e) { continue; }
    spent += cands[c].bytes; done++;
    UP.warmedTex++; UP.warmedMB += cands[c].bytes;
    UP.warmRecent.push([performance.now(), cands[c].bytes]);
    UP.warmEvents.push({ t: performance.now(), bytes: cands[c].bytes, cls: cands[c].cls, key: cands[c].key || null });
    if(UP.warmEvents.length > 256) UP.warmEvents.shift();
  }
}
/* ============================================================
   V3.2.7 — STAGING FOCUS (arrival staging). The warmer above
   prepares the neighbourhood the player is in or flying to;
   an INSTANT arrival (sanctuary teleport, express travel) has
   no approach phase, so its destination first-renders in one
   frame window — catch 7's detonation (up +95/+121/+103 MB
   per 2 s). A caller in world.js that is about to move the
   player instantly can instead STAGE the destination: point
   the warmer at it (boost budget — the descent class) and poll
   __eouStagePending() until the destination neighbourhood is
   resident, then move. Same pool, same budget discipline, no
   new machinery: the stage is just a third warm focus, and it
   stays useful for any future instant transition (or is dead
   code if teleport is ever cut — three small functions).
   Textures with no recorded instance position count as
   pending-at-stage too (shared/global textures render
   everywhere, so they belong to every destination's set). */
var UP_STAGE = null; /* {x, z, radius} */
window.__eouStageWarm = function(x, z, radius){
  UP_STAGE = { x: x, z: z, radius: radius || 400 };
  try { __upRebuildPool(); } catch (e) {}
};
window.__eouStageClear = function(){ UP_STAGE = null; };
window.__eouStagePending = function(radiusOverride){
  if(!UP_STAGE) return { n: 0, mb: 0 };
  var R = __upRenderer(); if(!R) return { n: 0, mb: 0 };
  var rad = radiusOverride || UP_STAGE.radius;
  var r2 = rad * rad, n = 0, b = 0;
  UP.pool.forEach(function(ent){
    var st = __upState(R, ent.tex);
    if(st && st.__webglTexture) return;
    if(!__upReady(ent.tex)) return;
    var d = Infinity;
    for(var i = 0; i < ent.pos.length; i++){ var dx = ent.pos[i][0] - UP_STAGE.x, dz = ent.pos[i][1] - UP_STAGE.z, dd = dx * dx + dz * dz; if(dd < d) d = dd; }
    if(ent.pos.length && d > r2) return;
    n++; b += ent.bytes;
  });
  return { n: n, mb: +(b / 1048576).toFixed(1) };
};
if(GOV.on) setInterval(function(){ try { __upWarmTick(); } catch (e) {} }, 500);
window.__upAudit = function(){
  return { upTotalMB: +(UP.totalBytes / 1048576).toFixed(1), upTplMB: +(UP.tplBytes / 1048576).toFixed(1),
    upScenMB: +(UP.scenBytes / 1048576).toFixed(1), upOtherMB: +(UP.otherBytes / 1048576).toFixed(1),
    upRateMB: +(__upRateBytes() / 1048576).toFixed(1),
    warmPending: UP.warmPending, warmPendingMB: +(UP.warmPendingMB / 1048576).toFixed(1),
    warmedMB: +(UP.warmedMB / 1048576).toFixed(1), poolTextures: UP.pool.size,
    warmWinMB: +(__upWarmWindowBytes() / 1048576).toFixed(1), warmCapMB: UP_WARM_CAP_10S / 1048576 };
};
/* V3.2.18: burst attribution for the flight recorder. Given a
   performance.now() timestamp, returns the uploads the census
   counted after it: total bytes/count, the warmer's share
   (from its own spend log), the remainder (first-render binds),
   and the five largest individual textures with the best tags
   available (governor key or texture name, class, pixel size).
   Called only on burst samples — no per-frame cost. */
window.__upBurstInfo = function(sincePerf){
  var total = 0, evs = [];
  for(var i = 0; i < UP.uploadEvents.length; i++){
    var e = UP.uploadEvents[i];
    if(e.t > sincePerf){ total += e.bytes; evs.push(e); }
  }
  var warm = 0;
  for(var j = 0; j < UP.warmEvents.length; j++) if(UP.warmEvents[j].t > sincePerf) warm += UP.warmEvents[j].bytes;
  evs.sort(function(a, b){ return b.bytes - a.bytes; });
  return { totalMB: +(total / 1048576).toFixed(1), count: evs.length,
    warmerMB: +(warm / 1048576).toFixed(1),
    bindMB: +((total - warm) / 1048576).toFixed(1),
    top: evs.slice(0, 5).map(function(x){
      return { cls: x.cls, mb: +(x.bytes / 1048576).toFixed(1),
               tag: x.key || x.name || '', w: x.w, h: x.h };
    }) };
};
/* ============================================================
   V3.2.5 — proximity gate radius, shared by the character loaders.
   On foot the preload ring is 600 m (V3.2.2). While a balloon
   flight is active (window.__flightLock, set by flight-dock-v4
   from payment to touchdown) the ring SHRINKS to 170 m: at flight
   speed the 600 m ring sweeps the whole route and requests
   everything along it — the catch-3 flood — while the balloon is
   ~25 m above the ground and none of it can be swapped in anyway
   (swaps need the 100 m ring). At 170 m the only places that load
   during a flight are the ground directly below the balloon, the
   origin (already resident) and, on descent, the destination —
   which is exactly the pre-load an arrival wants, paced by the
   descent instead of dumped at touchdown. The unload radius
   (800 m) and the drop threshold in the loaders are unchanged:
   anything requested on foot and left behind is dropped at the
   gate/build when its live distance passes 800 m, flight or not.
   ============================================================ */
window.__eouGateRadius = function(){
  /* Phone queue only: on desktop the loaders' gates keep the
     600 m ring in flight too — desktop behaviour is unchanged
     outside the balloon camera. */
  return (EOU_PHONE_Q && window.__flightLock) ? 170 : 600;
};
function __dedupTexture(bytes, mime){
  var h = 2166136261 >>> 0;
  for(var i = 0; i < bytes.length; i++){ h ^= bytes[i]; h = Math.imul(h, 16777619); }
  var key = bytes.length + ':' + (h >>> 0).toString(36) + ':' + (mime || '');
  var hit = __texCache[key];
  if(hit){ __texHits++; if(GOV.on && GOV.cur) __govRegisterTex(hit, key); return hit; }
  if(mime === 'image/ktx2'){
    var kt = __ktx2Texture(bytes, key);
    __texCache[key] = kt;
    __govRegisterTex(kt, key);
    return kt;
  }
  var url = URL.createObjectURL(new Blob([bytes], { type: mime || 'image/png' }));
  var tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  var image = new Image();
  image.onload = function(){
    var img = image;
    if(EOU_PHONE_TEXCAP && (img.width > 1024 || img.height > 1024)){
      try {
        var sc = 1024 / Math.max(img.width, img.height);
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * sc)); cv.height = Math.max(1, Math.round(img.height * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        img = cv;
      } catch (e) {}
    }
    tex.image = img; tex.needsUpdate = true;
    /* V3.2.4 governor: note the real decoded size (post phone cap,
       RGBA + full mip chain) against this texture's dedup key. */
    __govNoteTex(tex, Math.round(img.width * img.height * 4 * 4 / 3));
  };
  image.src = url;
  __texCache[key] = tex;
  __govRegisterTex(tex, key);
  return tex;
}
window.__texDedupAudit = function(){ var n = 0; for(var k in __texCache) n++; return { uniqueTextures: n, sharedHits: __texHits }; };

/* ============================================================
   V3.2.0 — KTX2 texture support (KHR_texture_basisu).
   The Meshy character GLBs (Kinari, players, NPCs) embed KTX2
   textures instead of JPEG/PNG: ETC1S for Kinari, UASTC for
   humanoids, both with full mip chains. __dedupTexture routes
   image/ktx2 payloads here. The Basis transcoder (three r160's
   vendored basis_transcoder.js + .wasm, shipped as
   assets/basis_transcoder.js and assets/basis_transcoder.wasm.b64
   — the repo's text-only push route cannot carry a raw .wasm)
   transcodes each texture ONCE to the best compressed format the
   device offers, mirroring three r160 KTX2Loader's priority:
     UASTC files: ASTC -> BC7 -> ETC2 -> ETC1 -> DXT -> PVRTC
     ETC1S files: ETC2 -> ETC1 -> BC7 -> DXT -> PVRTC -> ASTC
   with RGBA32 as the last-resort fallback. On the iPhone that
   means ASTC for humanoids and ETC2 for Kinari — both 8 bpp, so
   GPU texture memory is ~4x lower than the old RGBA decode
   (2048^2 + mips: 22.4 MB -> 5.6 MB; 1024^2 + mips: 5.6 -> 1.4).
   The texture object is returned immediately (empty, like the
   Image path before onload) and filled when the transcoder is
   ready; transcoding itself is synchronous CPU work in the same
   call that builds the GLB scene, so on phones it rides the
   round-2 budgeted build queue. Phone texture cap: when
   EOU_PHONE_TEXCAP applies, top mip levels are skipped so the
   resident level is <=1024 px, exactly the old decode cap —
   desktop still gets the full 2048 chain from the same file.
   If the transcoder cannot load, KTX2 textures stay empty and
   __ktx2Audit reports state 'failed' — never a silent wrong
   texture, and PNG/JPEG textures are completely unaffected. */
var __ktx2 = { state: 0, pending: [], mod: null, caps: null, picks: null,
               transcoded: 0, failed: 0, cappedTextures: 0 };
function __ktx2Probe(){
  var caps = { astc:false, bptc:false, etc2:false, etc1:false, dxt:false, pvrtc:false };
  try {
    var cv = document.createElement('canvas');
    var gl = cv.getContext('webgl2') || cv.getContext('webgl') || cv.getContext('experimental-webgl');
    if(gl){
      caps.astc = !!gl.getExtension('WEBGL_compressed_texture_astc');
      caps.bptc = !!gl.getExtension('EXT_texture_compression_bptc');
      caps.etc2 = !!gl.getExtension('WEBGL_compressed_texture_etc') ||
                  (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext);
      caps.etc1 = !!gl.getExtension('WEBGL_compressed_texture_etc1');
      caps.dxt  = !!gl.getExtension('WEBGL_compressed_texture_s3tc');
      caps.pvrtc = !!gl.getExtension('WEBGL_compressed_texture_pvrtc');
      var lose = gl.getExtension('WEBGL_lose_context'); if(lose) lose.loseContext();
    }
  } catch (e) {}
  return caps;
}
/* transcoder format ids (Basis cTF): ETC1 0, ETC2 1, BC1 2, BC3 3,
   BC7_M5 7, PVRTC1_4_RGB 8, PVRTC1_4_RGBA 9, ASTC_4x4 10, RGBA32 13 */
function __ktx2Pick(uastc, alpha, pot, caps){
  var ASTC = (THREE.RGBA_ASTC_4x4_Format !== undefined) ? THREE.RGBA_ASTC_4x4_Format : 0x93B0;
  var BC7  = (THREE.RGBA_BPTC_Format !== undefined) ? THREE.RGBA_BPTC_Format : 0x8E8C;
  var ETC2A = (THREE.RGBA_ETC2_EAC_Format !== undefined) ? THREE.RGBA_ETC2_EAC_Format : 0x9278;
  var ETC2  = (THREE.RGB_ETC2_Format !== undefined) ? THREE.RGB_ETC2_Format : 0x9274;
  var ETC1  = (THREE.RGB_ETC1_Format !== undefined) ? THREE.RGB_ETC1_Format : 0x8D64;
  var DXT5  = (THREE.RGBA_S3TC_DXT5_Format !== undefined) ? THREE.RGBA_S3TC_DXT5_Format : 0x83F2;
  var DXT1  = (THREE.RGB_S3TC_DXT1_Format !== undefined) ? THREE.RGB_S3TC_DXT1_Format : 0x83F0;
  var PVRA  = (THREE.RGBA_PVRTC_4BPPV1_Format !== undefined) ? THREE.RGBA_PVRTC_4BPPV1_Format : 0x8C02;
  var PVR   = (THREE.RGB_PVRTC_4BPPV1_Format !== undefined) ? THREE.RGB_PVRTC_4BPPV1_Format : 0x8C00;
  /* Basis cTF 1 (ETC2) always produces RGBA EAC data (8 bpp), so it
     must pair with RGBA_ETC2_EAC_Format even for no-alpha files —
     pairing it with RGB_ETC2 (4 bpp) made every ETC1S texture upload
     inconsistent and render black (found in round-3 verification:
     kinari map declared format 0x9274 with 8bpp data). three's
     KTX2Loader pairs cTFETC2 with the RGBA format likewise. */
  var order = uastc
    ? [ ['astc', 10, ASTC], ['bptc', 7, BC7], ['etc2', 1, ETC2A],
        ['etc1', 0, ETC1], ['dxt', alpha ? 3 : 2, alpha ? DXT5 : DXT1], ['pvrtc', alpha ? 9 : 8, alpha ? PVRA : PVR] ]
    : [ ['etc2', 1, ETC2A], ['etc1', 0, ETC1], ['bptc', 7, BC7],
        ['dxt', alpha ? 3 : 2, alpha ? DXT5 : DXT1], ['pvrtc', alpha ? 9 : 8, alpha ? PVRA : PVR], ['astc', 10, ASTC] ];
  for(var i = 0; i < order.length; i++){
    var o = order[i];
    if(!caps[o[0]]) continue;
    if(o[0] === 'etc1' && alpha) continue;      // ETC1 has no alpha
    if(o[0] === 'pvrtc' && !pot) continue;      // PVRTC needs power-of-two
    return { tf: o[1], format: o[2], via: o[0] };
  }
  return { tf: 13, format: THREE.RGBAFormat, via: 'rgba32' };
}
function __ktx2Ensure(cb){
  if(__ktx2.state === 2){ cb(__ktx2.mod); return; }
  if(__ktx2.state === -1){ cb(null); return; }
  __ktx2.pending.push(cb);
  if(__ktx2.state === 1) return;
  __ktx2.state = 1;
  __ktx2.caps = __ktx2Probe();
  function fail(err){
    __ktx2.state = -1;
    if(window.console) console.warn('[KTX2] Basis transcoder unavailable (' + (err && err.message || err) + ') — KTX2 textures will not load.');
    var p = __ktx2.pending; __ktx2.pending = [];
    p.forEach(function(f){ try { f(null); } catch (e) {} });
  }
  var wasmP = fetch('assets/basis_transcoder.wasm.b64?v=3200').then(function(r){
    if(!r.ok) throw new Error('HTTP ' + r.status + ' for basis_transcoder.wasm.b64');
    return r.text();
  }).then(function(t){ return b64ToBuffer(t); });
  var jsP = new Promise(function(res, rej){
    var s = document.createElement('script');
    s.src = 'assets/basis_transcoder.js?v=3200';
    s.onload = function(){ res(); };
    s.onerror = function(){ rej(new Error('basis_transcoder.js failed to load')); };
    document.head.appendChild(s);
  });
  Promise.all([wasmP, jsP]).then(function(res){
    if(typeof window.BASIS !== 'function') throw new Error('BASIS factory missing');
    var mod = { wasmBinary: res[0], onRuntimeInitialized: function(){
      try {
        mod.initializeBasis();
        if(!mod.KTX2File) throw new Error('KTX2File missing from transcoder');
        __ktx2.mod = mod; __ktx2.state = 2;
        var p = __ktx2.pending; __ktx2.pending = [];
        p.forEach(function(f){ try { f(mod); } catch (e) {} });
      } catch (e) { fail(e); }
    } };
    var bp = window.BASIS(mod);
    if(bp && bp.catch) bp.catch(function(){});
    setTimeout(function(){ if(__ktx2.state === 1) fail(new Error('transcoder init timed out')); }, 30000);
  }).catch(fail);
}
function __ktx2Fill(tex, bytes, mod){
  var f = new mod.KTX2File(new Uint8Array(bytes)); // copy: bytes is a view into the GLB BIN chunk
  try {
    if(!f.isValid()) throw new Error('invalid KTX2 payload');
    var W = f.getWidth(), H = f.getHeight(), levels = f.getLevels();
    if(!W || !H || !levels) throw new Error('empty KTX2');
    var alpha = !!f.getHasAlpha(), uastc = !!f.isUASTC();
    var pot = ((W & (W - 1)) === 0) && ((H & (H - 1)) === 0);
    var pick = __ktx2Pick(uastc, alpha, pot, __ktx2.caps);
    var start = 0;
    if(EOU_PHONE_TEXCAP){
      while(start < levels - 1 && (Math.max(W >> start, 1) > 1024 || Math.max(H >> start, 1) > 1024)) start++;
      if(start > 0) __ktx2.cappedTextures++;
    }
    if(!f.startTranscoding()) throw new Error('startTranscoding failed');
    var mipmaps = [], w0 = W >> start, h0 = H >> start;
    for(var lv = start; lv < levels; lv++){
      var info = f.getImageLevelInfo(lv, 0, 0);
      var size = f.getImageTranscodedSizeInBytes(lv, 0, 0, pick.tf);
      var dst = new Uint8Array(size);
      if(!f.transcodeImage(dst, lv, 0, 0, pick.tf, 0, -1, -1)) throw new Error('transcodeImage failed at level ' + lv);
      mipmaps.push({ data: dst, width: (levels > 1 ? info.origWidth : info.width), height: (levels > 1 ? info.origHeight : info.height) });
    }
    tex.format = pick.format;
    if(pick.via === 'rgba32'){
      tex.image = { data: mipmaps[0].data, width: mipmaps[0].width, height: mipmaps[0].height };
      tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    } else {
      tex.image = { width: mipmaps[0].width, height: mipmaps[0].height };
      tex.mipmaps = mipmaps;
    }
    tex.needsUpdate = true;
    __ktx2.transcoded++;
    /* V3.2.4 governor: note the exact transcoded byte size (the
       mip data itself; the rgba32 fallback generates its chain on
       the GPU, so price it with the 4/3 mip factor). */
    var __gb = 0;
    for(var __li = 0; __li < mipmaps.length; __li++) __gb += mipmaps[__li].data.length;
    if(pick.via === 'rgba32') __gb = Math.round(__gb * 4 / 3);
    __govNoteTex(tex, __gb);
  } finally {
    try { f.close(); f.delete(); } catch (e) {}
  }
}
function __ktx2Texture(bytes, govKey){
  if(!__ktx2.caps) __ktx2.caps = __ktx2Probe();
  var anyCompressed = __ktx2.caps.astc || __ktx2.caps.bptc || __ktx2.caps.etc2 || __ktx2.caps.etc1 || __ktx2.caps.dxt || __ktx2.caps.pvrtc;
  var rgbaOnly = !anyCompressed;
  var tex;
  if(rgbaOnly){
    tex = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  } else {
    tex = new THREE.CompressedTexture([], 1, 1,
      (THREE.RGBA_ASTC_4x4_Format !== undefined) ? THREE.RGBA_ASTC_4x4_Format : 0x93B0, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = false;
  }
  /* V3.2.4: register with the governor NOW, before __ktx2Ensure —
     once the transcoder is warm it can invoke the fill callback
     synchronously, and a fill that runs before registration loses
     its byte note (found by the fix-v324 probe: only textures
     filled during transcoder warm-up were ever accounted). */
  if(govKey) __govRegisterTex(tex, govKey);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  __ktx2Ensure(function(mod){
    if(!mod){ __ktx2.failed++; return; }
    try { __ktx2Fill(tex, bytes, mod); }
    catch (e) { __ktx2.failed++; if(window.console) console.warn('[KTX2] transcode failed: ' + (e && e.message)); }
  });
  return tex;
}
window.__ktx2Audit = function(){
  return { state: __ktx2.state === 2 ? 'ready' : (__ktx2.state === -1 ? 'failed' : (__ktx2.state === 1 ? 'loading' : 'idle')),
           caps: __ktx2.caps, transcoded: __ktx2.transcoded, failed: __ktx2.failed,
           cappedTextures: __ktx2.cappedTextures, pending: __ktx2.pending.length };
};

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
      mesh.castShadow=!EOU_PHONE_Q; mesh.receiveShadow=true; // V3.1.3: phones — born non-casting, tailor sweep owns the flags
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
/* ============================================================
   V3.1.3 PHONE TAILORING ROUND 2 — streamed GLB loading (phones only).
   Phil's spec (2026-12-21): big models stream in in timed batches
   so arriving in a town no longer parses hundreds of GLBs in one
   burst. On phones loadGLB splits in two:
     - FETCH phase: at most 3 downloads in flight; the payload is
       held RAW (base64 text undecoded — decoding is CPU work and
       belongs to the budgeted phase).
     - BUILD phase: base64 decode + parseGLB + buildGLBScene run
       through a priority queue (callers pass `pri`, lower = sooner;
       the character loaders pass the player-to-model distance, so
       the nearest models build first). The queue works to a
       per-frame TIME BUDGET of ~5 ms: at most one build per
       animation frame, and a build only starts when the rAF
       callback fires within 5 ms of the frame start (i.e. the
       frame still has headroom); otherwise the build carries to
       the next frame. A town arrival therefore spreads over many
       frames instead of one burst. A single GLB parse is
       monolithic and can exceed the budget alone — the budget
       governs when builds START; it cannot slice one parse.
       Staleness escape: a job waiting more than 2.5 s builds
       regardless of headroom, so under sustained saturation the
       queue drains slowly instead of starving.
   A 300 ms watchdog covers pages where rAF is paused (hidden tab,
   menu states without a render loop), so queued loads can never
   stall waiting for a frame that never comes.
   Desktop/iPad: EOU_PHONE_Q is false and loadGLB is the original
   direct path, byte for byte in behaviour.

   V3.1.4 FAIL-OPEN REPAIR (phones). V3.1.3 shipped with NO Meshy
   swap ever landing on a real phone (Phil's playtest: companion,
   player and every walked-up-to Kinari/NPC stayed procedural;
   panel skin count 0). Two defects, both in this file:
   (1) ROOT CAUSE — __fetchRaw re-used the single-file type test
       /\.b64($|\?)/ to decide text vs binary for CHUNKED parts.
       A part URL ends in .b64.partN, so the test failed, parts
       were read as ArrayBuffers, the join kept only part 1's raw
       base64 bytes, and parseGLB threw 'not a GLB (bad magic)'.
       Every chunked template — all 168 Meshy Kinari, every Meshy
       NPC and both player models — failed permanently, while
       single-file assets (world objects, props) loaded normally.
       Parts are now ALWAYS read as base64 text (the
       fetchAssetParts contract).
   (2) NO FAIL-OPEN — the build queue's 2.5 s staleness escape
       only covers jobs that already reached the build phase, and
       the fetch gate had no deadline at all: one wedged fetch
       could hold a gate slot (and every load behind it) forever.
       Now: player variants and the companion species BYPASS the
       queue entirely (pri <= -999999, the values the character
       loaders already pass); any build job older than a 4 s hard
       deadline runs immediately, budget or no budget; a fetch
       waiting >10 s for a gate slot proceeds without one; a fetch
       holding a slot >45 s frees the slot; and if the queue
       machinery itself throws, a circuit breaker drains the queue
       and routes every later load direct. The queue may DELAY a
       swap; it must never be ABLE to prevent one.
   ============================================================ */
var __pq = [], __pqRunning = false, __pqLastTick = 0, __pqWatch = null, __pqBuilt = 0;
var __fetchInFlight = 0, __fetchWaiters = [];
var __pqBroken = false, __pqBypassed = 0, __fetchOverflow = 0;
var PQ_DEADLINE_MS = 4000;   /* hard deadline for build jobs */
var FETCH_WAIT_MS = 10000;   /* gate-wait deadline, then proceed slotless */
var FETCH_SLOT_MS = 45000;   /* slot-holding deadline, then free the slot */
/* V3.2.9 fetch-escape desync (see __fetchGate): the slotless
   escape is rate-spaced and concurrency-capped so a backlog
   that was enqueued together cannot escape together. */
var FETCH_ESCAPE_GAP_MS = 750;  /* min spacing between slotless escapes */
var FETCH_OVERFLOW_MAX = 2;     /* max slotless fetches in flight at once */
var __fetchEscapeNextAt = 0, __fetchOverflowLive = 0;
/* ============================================================
   V3.2.2 — distance-prioritised fetching + build backpressure.
   V3.2.1 evidence (Phil's playtest + harness): encounter swaps
   starved while the open world ran fine, and Crosshaven entry
   crashed. Two structural causes in this file:
   (1) The fetch gate was FIFO and priority-blind: priority only
       ordered the BUILD phase, after the download. NPC variants
       (the largest payloads in the game, ~10 MB each) were
       requested in world-build order at the lowest build
       priority, so the model of the character in front of the
       player downloaded behind the whole world.
   (2) No backpressure: the gate's 10 s slotless escape let
       fetches run arbitrarily far ahead of the 1-per-frame build
       queue (harness audit counted 116 escapes in one session),
       and every fetched job holds its raw base64 payload in
       memory until its build runs. At a dense load point the
       payloads pile up faster than builds drain — resident
       memory spikes exactly where the content is densest.
   Now: priorities may be FUNCTIONS returning the current value
   (the character loaders pass live player distance), the fetch
   gate grants its 3 slots to the lowest-priority-value waiters,
   and a slot is only granted while fewer than FETCH_BUILD_CAP
   builds are queued, so at most ~9 raw payloads are ever held.
   The anti-wedge escapes remain: a waiter whose build queue is
   short still proceeds slotless after FETCH_WAIT_MS, and builds
   cannot stall permanently (deadline + watchdog + circuit
   breaker above), so a saturated queue always drains and the
   gate always re-opens. The queue may DELAY a swap; it must
   never be ABLE to prevent one — that rule is unchanged.
   ============================================================ */
var FETCH_BUILD_CAP = 6;   /* max queued builds before fetches pause */
function __pvOf(holder){
  var now = performance.now();
  if(holder._pvAt && now - holder._pvAt < 500) return holder._pv;
  var p = holder.pri;
  var v = (typeof p === 'function') ? p() : (typeof p === 'number' ? p : 1e9);
  holder._pv = v; holder._pvAt = now;
  return v;
}
function __pqRunJob(job){
  try { job.res(job.run()); } catch (e) { job.rej(e); }
  __pqBuilt++;
  __fetchGrantScan();
}
function __pqDrainDirect(){
  var jobs = __pq; __pq = [];
  __pqRunning = false;
  jobs.forEach(function(job){
    setTimeout(function(){ __pqRunJob(job); }, 0);
  });
}
/* V3.2.5: a queued build/fetch may be DROPPED before it runs when
   its meta.dropIf() says the request has gone stale (the character
   loaders pass "live nearest-instance distance > 800 m" — beyond
   the unload radius, so the template would be unloaded again the
   moment it installed). The job resolves with this sentinel and
   loadGLB converts it into a `dropped` rejection, which the
   loaders treat as "park and re-watch the gate", never as a
   failure. Dropping is what stops the balloon-flight flood
   (fix-v325/REPORT.md): requests created as the 600 m ring sweeps
   the route are cancelled when the ring leaves them behind,
   instead of fetching, piling up as raw payloads and building. */
var PQ_DROPPED = { pqDropped: true };
var __pqDropped = 0;
function __pqDropErr(){
  var e = new Error('GLB load dropped (stale request)');
  e.dropped = true;
  return e;
}
function __pqStale(job){
  try { return !!(job && job.meta && typeof job.meta.dropIf === 'function' && job.meta.dropIf()); }
  catch (e) { return false; }
}
function __pqEnqueue(run, pri, meta){
  if(__pqBroken){
    __pqBypassed++;
    return Promise.resolve().then(run);
  }
  return new Promise(function(res, rej){
    /* V3.2.5: preserve FUNCTION priorities. The V3.2.2 loaders pass
       live-distance functions, but the old line stored 1e9 for any
       non-number, so every queued build tied at 1e9 and candidate
       selection degenerated to FIFO — __pvOf has always known how
       to evaluate a function; it just never received one. */
    __pq.push({ run: run, pri: (typeof pri === 'number' || typeof pri === 'function') ? pri : 1e9, res: res, rej: rej, enq: performance.now(), meta: meta || null });
    __pqKick();
  });
}
function __pqKick(){
  if(__pqWatch == null){
    __pqWatch = setInterval(function(){
      if(!__pq.length){ clearInterval(__pqWatch); __pqWatch = null; return; }
      if(performance.now() - __pqLastTick > 350) __pqTick(performance.now());
    }, 300);
  }
  if(__pqRunning) return;
  __pqRunning = true;
  requestAnimationFrame(__pqTick);
}
function __pqTick(ts){
  __pqLastTick = performance.now();
  try {
    if(__pqBroken){ __pqDrainDirect(); return; }
    if(!__pq.length){ __pqRunning = false; return; }
    var now = performance.now();
    /* V3.2.5: candidate SCAN instead of a single candidate. Order:
       past-deadline jobs first (oldest first), then live priority.
       The tick walks the order and runs the first job that is
       (a) not stale — stale jobs are DROPPED on the spot, freeing
       their held payload without a build; (b) allowed by the
       headroom/staleness rules; (c) not governor-gated. The old
       single-candidate rule let ONE gated head job stall every
       build behind it for up to the gate's 25 s fail-open while
       fetches kept completing into the stalled queue — the dwell
       that let the flight flood pile up (fix-v325/REPORT.md Q4).
       The gate may still delay any individual job exactly as
       before; it can no longer freeze the whole queue. */
    /* V3.2.14 ORDER (Phil, 2026-12-24): tier first, then LIVE
       priority (for character jobs the priority IS the nearest-
       instance distance in metres — closest first), then enqueue
       time. The pre-V3.2.14 sort put every job older than the 4 s
       deadline into an oldest-first bucket ahead of live priority;
       at a cold spawn the whole backlog crosses 4 s together while
       gated, so selection degenerated to FIFO and the bounded
       liveness release was spent on the OLDEST gated job, not the
       nearest — the swap starvation of catch 12. The deadline
       still governs the headroom rule and release eligibility
       below; it no longer overrides distance. */
    var order = __pq.map(function(_, i){ return i; });
    order.sort(function(a, b){
      var ja = __pq[a], jb = __pq[b];
      var ta = __tierOfJob(ja), tb = __tierOfJob(jb);
      if(ta !== tb) return ta - tb;
      var pa = __pvOf(ja), pb = __pvOf(jb);
      if(pa !== pb) return pa - pb;
      return ja.enq - jb.enq;
    });
    var ran = false;
    var jobsInOrder = order.map(function(i){ return __pq[i]; });
    for(var oi = 0; oi < jobsInOrder.length && !ran; oi++){
      var job = jobsInOrder[oi];
      var idx = __pq.indexOf(job);
      if(idx < 0) continue;
      if(__pqStale(job)){
        /* Drops are cheap (resolve + free the held payload): clear
           every stale job the scan passes, not just one per tick. */
        __pq.splice(idx, 1);
        __pqDropped++;
        try { job.res(PQ_DROPPED); } catch (e) {}
        continue;
      }
      var age = now - job.enq;
      /* Headroom / staleness / deadline rules, per job (unchanged
         semantics from the single-candidate era). */
      if(!(now - ts <= 5 || age > 2500 || age > PQ_DEADLINE_MS)) continue;
      /* V3.2.4 governor gate: a non-exempt build that would cross
         the texture ceiling (after eviction has had its chance)
         or the stagger window WAITS in the queue — its fallback
         stays on screen.
         V3.2.9: the old fail-open (age >= GOV_GATE_DEADLINE_MS
         ran the job UNCHECKED) is replaced by a BOUNDED LIVENESS
         RELEASE. The bunch was the bug: a synchronised backlog
         crossed 25 s together, so "fail-open" released the whole
         wave in a few frames (catch 5 tpl 47.3/24, catch 9 tpl
         30/24). Now a gated job past the deadline may run only
         if no other gated job has been released within the last
         GOV.WINDOW_MS — at most one release per pacing window,
         however deep the backlog. The gate can still never
         prevent a load outright (a lone stuck job releases at
         its deadline + up to one window), but the ceiling is
         crossed at a bounded rate — one job's bytes per 2 s in
         the worst, nothing-evictable case — never by a wave.
         CEILING blocks are stricter (candidate stands,
         fix-v329): a soft-deadline release at tpl 21.3 MB
         admitted a 4 MB job and tpl printed 25.3; even a 60 s
         hard-deadline bypass crossed at Frostmere (22.7 + 4 =
         26.7) — at a town-centre spawn most resident templates
         are eviction-protected (instances within 170 m or
         swapped), so "nothing evictable" is the NORMAL case
         there, not an exotic one, and any bypass of the tpl
         ceiling re-opens the catch-9 leak. Rule now: a
         ceiling-blocked job past the soft deadline first gets
         a FORCED EVICTION attempt and runs as a normal
         admission if room was made. A job whose OWN class
         ceiling is the binding constraint is NEVER bypassed —
         it waits for eviction headroom (instances wander, the
         far unload frees templates, headroom recurs; its
         fallback stays on screen meanwhile). The bounded
         bypass remains only for blocks where the job FITS its
         own class ceiling and the binding constraint is the
         total/scenery brake (224/256 MB, far above the ~175 MB
         scenery baseline), past GOV.HARD_DEADLINE_MS. Stagger
         blocks keep the 25 s release: the window self-clears
         and a stagger release cannot cross a ceiling by itself
         (the ceiling check inside __govCanBuild already passed
         for that job — it was admitted under both ceilings and
         only the pace window said wait). */
      var jobFast = !!(job.meta && job.meta.cls === 'tpl' && __tierOfJob(job) === 1 && __pvOf(job) <= 50);
      if(GOV.on && job.meta && !job.meta.exempt
         && !__govCanBuild(job.meta.url, job.meta.cls, false, age, jobFast)){
        var govRun = false;
        if(age >= GOV.GATE_DEADLINE_MS
           && (now - (GOV.lastReleaseAt || 0)) >= GOV.WINDOW_MS){
          if(GOV.blockReason === 'ceiling'){
            var jobEst = __govEstFor(job.meta.url, job.meta.cls);
            __govMakeRoom(jobEst, job.meta.cls);
            if(__govCanBuild(job.meta.url, job.meta.cls, false, age)){
              govRun = true; /* eviction serviced it: normal admission */
            } else if(age >= GOV.HARD_DEADLINE_MS
                       && (job.meta.cls !== 'tpl'
                           || GOV.tplBytes + jobEst <= GOV.CEIL_TPL)){
              /* V3.2.14: the former third condition — the
                 SWAP-DUE exception, which released a tpl job at
                 <= 100 m even when tplBytes + est crossed the
                 24 MB ceiling — is REMOVED. It is the proven
                 catch-12 leak: the harness reproduced tpl
                 24.0 -> 28.0 -> 32 MB through exactly this arm
                 (two near NPC jobs whose forced eviction could
                 make no room at a town spawn). Near jobs now get
                 their priority from ORDER (tier + nearest-first
                 sort, above) and the stagger fast lane — both of
                 which respect the ceiling — never from a ceiling
                 bypass. A tpl job whose own ceiling binds waits
                 for eviction headroom, as the V3.2.9 rule already
                 stated for > 100 m jobs. */
              GOV.lastReleaseAt = now;
              GOV.stats.releases++;
              govRun = true;
            }
          } else {
            GOV.lastReleaseAt = now;
            GOV.stats.releases++;
            govRun = true;
          }
        }
        if(!govRun){
          GOV.stats.gatedTicks++;
          if(!job.meta._gatedCounted){ job.meta._gatedCounted = true; GOV.stats.gatedJobs++; }
          continue;
        }
      }
      __pq.splice(idx, 1);
      __pqRunJob(job);
      ran = true;
    }
    if(__pq.length) requestAnimationFrame(__pqTick);
    else __pqRunning = false;
  } catch (e) {
    /* Circuit breaker: any fault in the queue machinery opens it
       permanently for the session — drain what is queued direct
       and let loadGLB/__pqEnqueue route everything else direct. */
    __pqBroken = true;
    __pqDrainDirect();
  }
}
function __fetchGrantScan(){
  /* V3.2.5: first, DROP stale waiters — a request whose target the
     player has already left behind (dropIf) is settled as dropped
     before it can consume a slot or a byte of payload. Waiters are
     the cheapest place in the pipeline to cancel: nothing has been
     fetched yet. */
  for(var di = __fetchWaiters.length - 1; di >= 0; di--){
    var dw = __fetchWaiters[di];
    if(dw.settled) continue;
    var stale = false;
    try { stale = !!(dw.dropIf && dw.dropIf()); } catch (e) {}
    if(stale){
      dw.settled = true;
      clearTimeout(dw.timer);
      __fetchWaiters.splice(di, 1);
      __pqDropped++;
      dw.res('dropped');
    }
  }
  /* V3.2.2: grant free slots to the lowest-priority-value waiters
     (nearest models first), but only while the build queue is
     short — fetched payloads are held raw in memory until built,
     so fetches must not run ahead of the builders. Runs on every
     gate enqueue, fetch release and build completion. */
  while(__fetchInFlight < 3 && __pq.length < FETCH_BUILD_CAP){
    var best = null;
    for(var i = 0; i < __fetchWaiters.length; i++){
      var w = __fetchWaiters[i];
      if(w.settled) continue;
      /* V3.2.14: tier first, then live priority (distance). */
      if(!best || w.tier < best.tier || (w.tier === best.tier && __pvOf(w) < __pvOf(best))) best = w;
    }
    if(!best) return;
    best.settled = true;
    clearTimeout(best.timer);
    __fetchWaiters.splice(__fetchWaiters.indexOf(best), 1);
    __fetchInFlight++;
    best.res(false);
  }
}
function __fetchGate(pri, dropIf, tier){
  return new Promise(function(res){
    var w = { res: res, settled: false, timer: null, pri: pri, dropIf: dropIf || null, tier: (typeof tier === 'number') ? tier : 5, enq: performance.now() };
    __fetchWaiters.push(w);
    __fetchGrantScan();
    if(w.settled) return;
    w.timer = setTimeout(function escape(){
      if(w.settled) return;
      /* V3.2.5: a stale waiter drops instead of escaping slotless —
         the slotless escape was one of the two leaks that defeated
         the build cap during the flight flood (overflow 2 -> 42 in
         a single sample as a wave of waiters escaped at once). */
      var stale = false;
      try { stale = !!(w.dropIf && w.dropIf()); } catch (e) {}
      if(stale){
        w.settled = true;
        __fetchWaiters.splice(__fetchWaiters.indexOf(w), 1);
        __pqDropped++;
        res('dropped');
        return;
      }
      if(__pq.length >= FETCH_BUILD_CAP){
        /* Build queue saturated: a slotless fetch would only add
           another raw payload to the pile. Re-arm instead — the
           grant scan runs on every build completion and builds
           cannot stall permanently, so this waiter is guaranteed
           a grant or a short-queue escape later. */
        w.timer = setTimeout(escape, FETCH_WAIT_MS);
        return;
      }
      /* V3.2.9 ESCAPE DESYNC. The pre-V3.2.9 escape fired for
         EVERY waiter the moment its own 10 s timer expired while
         the build queue happened to be short. At a cold spawn
         the whole backlog is enqueued within ~1 s, so the timers
         expire within ~1 s of each other and the escape becomes
         a WAVE: dozens of slotless fetches run concurrently
         (past the 3-slot cap entirely), land their payloads
         together and synchronise the build/upload flood the
         governor then has to absorb (catches 7/8/9; the V3.2.7
         stand run watched overflow climb 62 -> 82 while the
         player simply stood still). Two bounds now apply:
         (1) RATE — escapes are spaced at least
             FETCH_ESCAPE_GAP_MS apart globally; a waiter whose
             turn has not come re-arms for the remaining gap plus
             a small per-waiter jitter (from its enqueue time),
             so a synchronised backlog leaves as a spread, not a
             step.
         (2) CONCURRENCY — at most FETCH_OVERFLOW_MAX slotless
             fetches are in flight at once (counted in
             __fetchOverflowLive, released by __fetchRaw when
             the fetch settles); a waiter that finds the cap
             full re-checks shortly.
         The anti-wedge property is unchanged: a lone waiter
         still escapes at its deadline (the gap starts empty and
         the cap starts free), and every waiter keeps re-arming
         until it is granted, dropped as stale, or escapes. */
      var nowE = performance.now();
      if(__fetchOverflowLive >= FETCH_OVERFLOW_MAX){
        w.timer = setTimeout(escape, 500);
        return;
      }
      if(nowE < __fetchEscapeNextAt){
        w.timer = setTimeout(escape, (__fetchEscapeNextAt - nowE) + (w.enq % 250));
        return;
      }
      __fetchEscapeNextAt = nowE + FETCH_ESCAPE_GAP_MS;
      __fetchOverflowLive++;
      w.settled = true;
      __fetchWaiters.splice(__fetchWaiters.indexOf(w), 1);
      __fetchOverflow++;
      res(true); /* waited past the deadline: proceed without a slot */
    }, FETCH_WAIT_MS);
  });
}
function __fetchRelease(){
  __fetchInFlight--;
  __fetchGrantScan();
}
function __fetchRaw(url, pri, opts){
  return __fetchGate(pri, opts && opts.dropIf, (opts && typeof opts.tier === 'number') ? opts.tier : __tierOfUrl(url)).then(function(overflow){
    if(overflow === 'dropped') throw __pqDropErr();
    var freed = false;
    function freeSlot(){
      if(freed) return; freed = true;
      if(!overflow) __fetchRelease();
      /* V3.2.9: a settled slotless fetch returns its overflow
         token (see the escape desync in __fetchGate). Runs once
         via the freed flag, on completion, failure or the
         FETCH_SLOT_MS timer — whichever comes first. */
      else if(__fetchOverflowLive > 0) __fetchOverflowLive--;
    }
    /* A fetch that holds its slot past FETCH_SLOT_MS frees the
       slot anyway; the fetch itself still delivers to its caller
       whenever it lands. The gate can therefore never wedge. */
    var slotTimer = setTimeout(freeSlot, FETCH_SLOT_MS);
    function done(v){ clearTimeout(slotTimer); freeSlot(); return v; }
    function fail(e){ clearTimeout(slotTimer); freeSlot(); throw e; }
    var one = function(u, asText){
      return fetch(u).then(function(r){
        if(!r.ok) throw new Error('HTTP ' + r.status + ' for ' + u);
        return asText ? r.text() : r.arrayBuffer();
      });
    };
    /* Chunked parts are ALWAYS base64 text (the fetchAssetParts
       contract) — V3.1.4 root-cause fix; see the header note. */
    if(Array.isArray(url))
      return Promise.all(url.map(function(u){ return one(u, true); })).then(function(parts){
        return { text: parts.join('') };
      }).then(done, fail);
    return one(url, /\.b64(\.part\d+)?($|\?)/.test(url)).then(function(v){
      return (typeof v === 'string') ? { text: v } : { buf: v };
    }).then(done, fail);
  });
}
window.__glbQueueAudit = function(){
  return { phoneQueue: EOU_PHONE_Q, queued: __pq.length, builtViaQueue: __pqBuilt, fetchInFlight: __fetchInFlight, fetchWaiters: __fetchWaiters.length, fetchBuildCap: FETCH_BUILD_CAP, queueBroken: __pqBroken, bypassed: __pqBypassed, fetchOverflow: __fetchOverflow, fetchOverflowLive: __fetchOverflowLive, dropped: __pqDropped, gov: window.EoUGov.snapshot() };
};
function __directLoadGLB(url){
  var p = Array.isArray(url) ? fetchAssetParts(url) : fetchAsset(url);
  return p.then(function(buf){
    /* Direct path = player/companion bypass or the circuit
       breaker's fail-open route: attributed as exempt (counted,
       never gated). */
    return __govBuild(Array.isArray(url) ? url[0] : url, null, true, function(){
      return buildGLBScene(parseGLB(buf), Array.isArray(url) ? url[0] : url);
    });
  });
}
function loadGLB(url, pri, opts){
  /* Player variants (pri -1000000, passed by humanoids-v4) and the
     companion species (pri -999999, passed by kinari-v4's __lodPri)
     BYPASS the queue on phones too: the two models that must never
     wait take the original direct path, whatever the queue or gate
     state. A broken queue routes everything direct the same way.
     V3.2.2: pri may be a function returning the current priority
     (live distance) — it is evaluated once here for the bypass
     test and then re-evaluated by the gate and the build queue
     as the player moves.
     V3.2.5: opts.dropIf (character loaders only) marks the request
     cancellable: it is dropped at the fetch gate or at build time
     if the player has left its ring (see PQ_DROPPED above). The
     bypass path never drops — player/companion are exempt. */
  var pv = (typeof pri === 'function') ? pri() : pri;
  if(!EOU_PHONE_Q || __pqBroken || (typeof pv === 'number' && pv <= -999999)){
    if(EOU_PHONE_Q) __pqBypassed++;
    return __directLoadGLB(url);
  }
  var base = Array.isArray(url) ? url[0] : url;
  var jobTier = __tierOfUrl(base);
  return __fetchRaw(url, pri, { dropIf: (opts && opts.dropIf) || null, tier: jobTier }).then(function(raw){
    return __pqEnqueue(function(){
      var buf = (raw.text !== undefined) ? b64ToBuffer(raw.text) : raw.buf;
      return __govBuild(base, pri, false, function(){ return buildGLBScene(parseGLB(buf), base); });
    }, pri, { url: base, cls: __govClsOf(base, false), exempt: false, tier: jobTier, dropIf: (opts && opts.dropIf) || null }).then(function(r){
      if(r === PQ_DROPPED) throw __pqDropErr();
      return r;
    });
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
    props:{ url:'assets/models/props.glb.b64', label:'Meshy props cluster (barrel/crate/sack)' }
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

/* per-frame: animation mixers */
window.__v1Tick=function(dt,t){
  EoUAssets.tick(dt);
};

/* test hooks */
window.__testFoundations=function(opts){
  opts=opts||{};
  var out={showcase:null, env:window.__v1Env||null,
    leafkit:null,
    assetState:EoUAssets.state, mixers:EoUAssets.mixers.length,
    mixerTime:EoUAssets.mixers.length?+EoUAssets.mixers[0].time.toFixed(3):null};
  out.ok=!!(window.__v1Env&&window.__v1Env.applied);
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
