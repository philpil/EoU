/* Echoes of Unity V2.4.1 — fullscreen / minimal browser chrome.
   - Requests fullscreen on the first Enter World / Continue gesture
     where the Fullscreen API is supported (Android Chrome, desktop,
     iPad Safari). Never traps: Esc / browser gesture / the Help &
     Settings toggle all exit; toggling off suppresses auto-request
     for the rest of the session.
   - iPhone Safari has no element fullscreen: we do not pretend.
     viewport-fit=cover + safe-area insets (CSS), a scroll nudge to
     collapse the address bar where possible, and Add to Home Screen
     guidance (Help & Settings) for a true full-screen launch. */
(function(){
'use strict';
var doc=document, root=doc.documentElement;
var supported=!!(root.requestFullscreen||root.webkitRequestFullscreen);
var standalone=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
var autoWanted=true, tried=false;
function isFs(){ return !!(doc.fullscreenElement||doc.webkitFullscreenElement); }
function request(){
  if(!supported||standalone||isFs()) return Promise.resolve(false);
  try{
    var r=root.requestFullscreen?root.requestFullscreen({navigationUI:'hide'}):root.webkitRequestFullscreen();
    return Promise.resolve(r).then(function(){return true;}).catch(function(){
      try{ var r2=root.requestFullscreen?root.requestFullscreen():null;
        return Promise.resolve(r2).then(function(){return true;}).catch(function(){return false;});
      }catch(e){ return false; }
    });
  }catch(e){ return Promise.resolve(false); }
}
function exit(){
  try{
    var r=doc.exitFullscreen?doc.exitFullscreen():(doc.webkitExitFullscreen&&doc.webkitExitFullscreen());
    return Promise.resolve(r).catch(function(){});
  }catch(e){ return Promise.resolve(); }
}
function collapseBar(){
  /* iOS Safari: a small scroll can collapse the address bar where
     the page allows it; harmless no-op elsewhere. */
  if(supported||standalone) return;
  setTimeout(function(){ try{ window.scrollTo(0,1); }catch(e){} },60);
}
function firstGesture(){
  if(tried||!autoWanted) return; tried=true;
  if(supported) request(); else collapseBar();
}
doc.addEventListener('click',function(e){
  var t=e.target;
  if(!t||!t.closest) return;
  if(t.closest('#btnEnterWorld,#btnContinue,.char-continue')) firstGesture();
},true);
function refreshBtn(){
  var b=doc.getElementById('bmFullscreen'); if(!b) return;
  b.textContent=standalone?'⛶ Fullscreen — on (Home Screen app)'
    :!supported?'⛶ Fullscreen — Add to Home Screen on iPhone'
    :isFs()?'⛶ Exit Fullscreen':'⛶ Fullscreen';
}
doc.addEventListener('DOMContentLoaded',refreshBtn);
['fullscreenchange','webkitfullscreenchange'].forEach(function(ev){
  doc.addEventListener(ev,function(){
    refreshBtn();
    setTimeout(function(){ try{ window.dispatchEvent(new Event('resize')); }catch(e){} },60);
  });
});
doc.addEventListener('click',function(e){
  var t=e.target;
  if(!t||!t.closest||!t.closest('#bmFullscreen')) return;
  if(standalone){ if(typeof toast==='function') toast('Already full-screen from your Home Screen icon.'); return; }
  if(!supported){
    if(typeof toast==='function') toast('iPhone Safari cannot fullscreen web pages — Share → Add to Home Screen, then open the game from its icon.',5200);
    collapseBar(); return;
  }
  if(isFs()){ autoWanted=false; exit(); }
  else { autoWanted=true; request(); }
});
window.__fullscreen={supported:supported,standalone:standalone,isFullscreen:isFs,
  request:request,exit:exit};
refreshBtn();
})();
