/* Echoes of Unity V2.2.0 — region weather, music & SFX, honour reward
   items, functional Research Hub. Loaded after world.js/tutorial.js.
   Phil's audit decisions 2026-12-11: weather + Duskmire clouds, music
   with separate toggles (music / Kinari / attack / gather-interaction),
   honour items boosting cooldowns & strike speed in-region, Research
   Hub tasks ~36 in-game hours, 1 at a time unless honour rises. */
(function(){
'use strict';
function $(id){ return document.getElementById(id); }
function esc(t){ return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function settings(){ try{ if(typeof player!=='undefined'&&player){ if(typeof ensureBatch2==='function') ensureBatch2(player); return player.settings||{}; } }catch(e){} return {}; }
function currentRegionId(){
  try{
    if(typeof playerMesh!=='undefined'&&playerMesh){
      var x=playerMesh.position.x,z=playerMesh.position.z;
      if(Math.hypot(x,z)<=240) return 'crosshaven';
      if(typeof regionAt==='function'){ var r=regionAt(x,z); if(r) return r.id; }
    }
  }catch(e){}
  return 'crosshaven';
}
function absHours(){ var d=(typeof player!=='undefined'&&player&&player.gameDay)||1; var t=(typeof timeHours==='number')?timeHours:8; return (d-1)*24+t; }

/* ---------- persistent V2.2.0 state ---------- */
function ensureV220(){
  if(typeof player==='undefined'||!player) return null;
  if(!player.v220||typeof player.v220!=='object') player.v220={};
  var v=player.v220;
  if(!v.honourItems||typeof v.honourItems!=='object') v.honourItems={};
  if(!Array.isArray(v.research)) v.research=[];           // active {id,startAbs,dur}
  if(!v.researchDone||typeof v.researchDone!=='object') v.researchDone={};
  if(!Array.isArray(v.unlocks)) v.unlocks=[];
  return v;
}
window.ensureV220=ensureV220;

/* ================= AUDIO ================= */
var AC=null, master=null, catGain={}, musicGain=null, started=false;
var audioStats={musicNotes:0,kinari:0,attack:0,interact:0};
function ensureAudio(){
  if(AC) { if(AC.state==='suspended') AC.resume(); return AC; }
  try{
    AC=new (window.AudioContext||window.webkitAudioContext)();
    master=AC.createGain(); master.connect(AC.destination);
    ['music','kinari','attack','interact'].forEach(function(c){ catGain[c]=AC.createGain(); catGain[c].connect(master); });
    musicGain=catGain.music;
    window.audioCtx=AC;
    applyAudioSettings();
  }catch(e){ AC=null; }
  return AC;
}
function applyAudioSettings(){
  var s=settings();
  if(master) master.gain.value=(typeof s.masterVolume==='number'?s.masterVolume:.8);
  if(catGain.music) catGain.music.gain.value=(s.music===false?0:.5);
  if(catGain.kinari) catGain.kinari.gain.value=(s.kinariSounds===false?0:.7);
  if(catGain.attack) catGain.attack.gain.value=(s.attackSounds===false?0:.8);
  if(catGain.interact) catGain.interact.gain.value=(s.interactSounds===false?0:.7);
}
window.v220ApplyAudioSettings=applyAudioSettings;
function envNote(cat,freq,dur,type,vol,slideTo,delay){
  if(!ensureAudio()) return;
  var s=settings();
  if(cat==='music'&&s.music===false) return;
  if(cat==='kinari'&&s.kinariSounds===false) return;
  if(cat==='attack'&&s.attackSounds===false) return;
  if(cat==='interact'&&s.interactSounds===false) return;
  var t0=AC.currentTime+(delay||0);
  var o=AC.createOscillator(),g=AC.createGain();
  o.type=type||'sine'; o.frequency.setValueAtTime(freq,t0);
  if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30,slideTo),t0+dur);
  g.gain.setValueAtTime(0.0001,t0);
  g.gain.exponentialRampToValueAtTime(vol||.08,t0+Math.min(.04,dur*.3));
  g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  o.connect(g); g.connect(catGain[cat]||master);
  o.start(t0); o.stop(t0+dur+.05);
  if(audioStats[cat]!=null) audioStats[cat]++;
}
function noiseBurst(cat,dur,vol,freq,delay){
  if(!ensureAudio()) return;
  var s=settings();
  if(cat==='attack'&&s.attackSounds===false) return;
  if(cat==='interact'&&s.interactSounds===false) return;
  var t0=AC.currentTime+(delay||0), n=Math.floor(AC.sampleRate*dur);
  var buf=AC.createBuffer(1,n,AC.sampleRate), d=buf.getChannelData(0);
  for(var i=0;i<n;i++) d[i]=(Math.random()*2-1)*(1-i/n);
  var src=AC.createBufferSource(); src.buffer=buf;
  var f=AC.createBiquadFilter(); f.type='lowpass'; f.frequency.value=freq||1200;
  var g=AC.createGain(); g.gain.setValueAtTime(vol||.12,t0);
  g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  src.connect(f); f.connect(g); g.connect(catGain[cat]||master); src.start(t0);
  if(audioStats[cat]!=null) audioStats[cat]++;
}
var AFFINITY_PITCH={Verdant:660,Tide:520,Ember:440,Storm:880,Terra:330,Frost:990,Gale:740,Umbral:392};
function kinariChirp(affinity){
  var base=AFFINITY_PITCH[affinity]||600;
  envNote('kinari',base*(0.95+Math.random()*.15),.16,'sine',.05,base*1.35);
  envNote('kinari',base*1.2,.12,'sine',.035,base*1.5,.13);
}
function sfx(cat,kind){
  if(!started) return;
  if(cat==='attack'){
    if(kind==='strike'){ noiseBurst('attack',.12,.10,2400); envNote('attack',220,.08,'triangle',.05,140); }
    else if(kind==='skill'){ envNote('attack',880,.22,'triangle',.07,1320); kinariChirp(companionAffinity()); }
    else if(kind==='surge'){ noiseBurst('attack',.45,.14,900); envNote('attack',330,.4,'sawtooth',.04,660); }
    else if(kind==='mend'){ envNote('attack',540,.25,'sine',.06,810); }
    else if(kind==='hurt'){ envNote('attack',180,.15,'square',.04,110); }
  } else if(cat==='interact'){
    if(kind==='gather'){ noiseBurst('interact',.15,.09,700); envNote('interact',392,.12,'triangle',.05,523,.05); }
    else if(kind==='bond'){ [523,659,784].forEach(function(f,i){ envNote('interact',f,.3,'sine',.06,null,i*.12); }); kinariChirp(companionAffinity()); }
    else if(kind==='attune'){ [392,523,659,784].forEach(function(f,i){ envNote('interact',f,.5,'sine',.06,null,i*.15); }); }
    else if(kind==='quest'){ [659,784,1047].forEach(function(f,i){ envNote('interact',f,.35,'triangle',.06,null,i*.13); }); }
    else if(kind==='research'){ [523,784].forEach(function(f,i){ envNote('interact',f,.4,'sine',.06,null,i*.16); }); }
    else if(kind==='thunder'){ noiseBurst('interact',1.4,.10,220); }
    else { envNote('interact',700,.06,'sine',.025); }
  } else if(cat==='kinari'){ kinariChirp(kind); }
}
window.v220Sfx=sfx;
function companionAffinity(){
  try{ var d=(typeof getCompanionDef==='function')?getCompanionDef():null; if(d&&d.affinity) return d.affinity; }catch(e){}
  var r=currentRegionId();
  var map={greenhollow:'Verdant',azure:'Tide',embercrag:'Ember',stormvale:'Storm',stonefall:'Terra',frostmere:'Frost',skyridge:'Gale',duskmire:'Umbral',crosshaven:'Verdant'};
  return map[r]||'Verdant';
}
/* Generative ambient music: slow pads + sparse pentatonic melody,
   root/scale flavour per region, quieter at night. */
var REGION_ROOT={crosshaven:261.6,greenhollow:293.7,azure:246.9,embercrag:220,stormvale:233.1,stonefall:196,frostmere:329.6,skyridge:311.1,duskmire:207.7};
var musicTimer=null, chordStep=0;
function musicTick(){
  if(!started||!AC) return;
  var s=settings(); if(s.music===false) return;
  if(typeof player==='undefined'||!player) return;
  var root=REGION_ROOT[currentRegionId()]||261.6;
  var night=(typeof timeHours==='number'&&(timeHours>=19||timeHours<6));
  var chords=[[1,1.5,2],[0.89,1.335,1.78],[1.122,1.68,2.24],[0.75,1.122,1.5]];
  var ch=chords[chordStep%chords.length]; chordStep++;
  ch.forEach(function(m){ envNote('music',root*m,4.6,'triangle',night?.016:.024); envNote('music',root*m*2,4.6,'sine',.006); });
  var scale=[1,1.122,1.26,1.5,1.68,2];
  var notes=night?2:3;
  for(var i=0;i<notes;i++){
    if(Math.random()<.75) envNote('music',root*2*scale[Math.floor(Math.random()*scale.length)],1.4,'sine',.028,null,.6+i*1.3+Math.random()*.5);
  }
  audioStats.musicNotes+=ch.length;
}
function startAudio(){
  if(started){ ensureAudio(); return; }
  if(!ensureAudio()) return;
  started=true; applyAudioSettings();
  if(!musicTimer) musicTimer=setInterval(musicTick,4200);
  setTimeout(musicTick,300);
}
['pointerdown','keydown','touchstart'].forEach(function(ev){
  document.addEventListener(ev,function(){ startAudio(); },{passive:true});
});
/* Route legacy tone() beeps through interact category + toggles. */
if(typeof window.tone==='function'||typeof tone==='function'){
  window.tone=function(freq,dur){
    if(!started) return;
    envNote('interact',freq||660,dur||.12,'sine',.05);
  };
  try{ tone=window.tone; }catch(e){}
}
/* UI taps */
var lastTapSfx=0;
document.addEventListener('click',function(e){
  var now=Date.now(); if(now-lastTapSfx<90) return;
  if(e.target&&e.target.closest&&e.target.closest('button')){ lastTapSfx=now; sfx('interact','tap'); }
},true);
/* Companion idle chirps */
setInterval(function(){
  if(!started||typeof player==='undefined'||!player) return;
  if(Math.random()<.55) kinariChirp(companionAffinity());
},16000);

/* ================= HONOUR REWARD ITEMS ================= */
var HONOUR_ITEMS={
 greenhollow:[['Fernweave Charm','Cooldowns 10% faster in Greenhollow.'],['Heartwood Grip','Strike hits 10% harder in Greenhollow.'],['Grovewarden Sigil','Cooldowns 10% faster again and movement 8% swifter in Greenhollow.']],
 azure:[['Tideglass Charm','Cooldowns 10% faster in Azure Reach.'],['Harbourmaster Grip','Strike hits 10% harder in Azure Reach.'],['Sapphire Current Sigil','Cooldowns 10% faster again and movement 8% swifter in Azure Reach.']],
 embercrag:[['Emberheart Charm','Cooldowns 10% faster in Embercrag.'],['Cinderforge Grip','Strike hits 10% harder in Embercrag.'],['Ashen Crown Sigil','Cooldowns 10% faster again and movement 8% swifter in Embercrag.']],
 stormvale:[['Stormglass Charm','Cooldowns 10% faster in Stormvale.'],['Conductor Grip','Strike hits 10% harder in Stormvale.'],['Tempest Sigil','Cooldowns 10% faster again and movement 8% swifter in Stormvale.']],
 stonefall:[['Quarryheart Charm','Cooldowns 10% faster in Stonefall.'],['Bastion Grip','Strike hits 10% harder in Stonefall.'],['Summit Sigil','Cooldowns 10% faster again and movement 8% swifter in Stonefall.']],
 frostmere:[['Rimeglass Charm','Cooldowns 10% faster in Frostmere.'],['Aurora Grip','Strike hits 10% harder in Frostmere.'],['Glacier Sigil','Cooldowns 10% faster again and movement 8% swifter in Frostmere.']],
 skyridge:[['Cloudsilk Charm','Cooldowns 10% faster in Skyridge.'],['Thermals Grip','Strike hits 10% harder in Skyridge.'],['Celestial Sigil','Cooldowns 10% faster again and movement 8% swifter in Skyridge.']],
 duskmire:[['Mooncap Charm','Cooldowns 10% faster in Duskmire.'],['Reedwarden Grip','Strike hits 10% harder in Duskmire.'],['Veil Sigil','Cooldowns 10% faster again and movement 8% swifter in Duskmire.']]
};
var HONOUR_LEVELS=[2,3,5];
function honourEffects(regionId){
  var fx={cdMul:1,strikeMul:1,speedMul:1,items:[]};
  var v=ensureV220(); if(!v||!HONOUR_ITEMS[regionId]) return fx;
  var owned=v.honourItems[regionId]||[];
  HONOUR_LEVELS.forEach(function(lvl,i){
    if(owned.indexOf(lvl)>=0){
      fx.items.push({level:lvl,name:HONOUR_ITEMS[regionId][i][0],desc:HONOUR_ITEMS[regionId][i][1]});
      if(lvl===2) fx.cdMul*=.9;
      if(lvl===3) fx.strikeMul*=1.1;
      if(lvl===5){ fx.cdMul*=.9; fx.speedMul*=1.08; }
    }
  });
  return fx;
}
function checkHonourItems(announce){
  var v=ensureV220(); if(!v||typeof honourLevel!=='function') return [];
  var granted=[];
  Object.keys(HONOUR_ITEMS).forEach(function(rid){
    var lvl=honourLevel(rid);
    if(!Array.isArray(v.honourItems[rid])) v.honourItems[rid]=[];
    HONOUR_LEVELS.forEach(function(need,i){
      if(lvl>=need&&v.honourItems[rid].indexOf(need)<0){
        v.honourItems[rid].push(need);
        granted.push({region:rid,level:need,name:HONOUR_ITEMS[rid][i][0]});
        if(announce&&typeof toast==='function'){
          var rn=(typeof regionById==='function')?regionById(rid).name:rid;
          toast('🏅 '+rn+' Honour Level '+need+' reward: '+HONOUR_ITEMS[rid][i][0]+' — '+HONOUR_ITEMS[rid][i][1],5600);
        }
      }
    });
  });
  if(granted.length){ sfx('interact','quest'); if(typeof saveGame==='function') saveGame(false); }
  return granted;
}
window.v220CdMul=function(){ return honourEffects(currentRegionId()).cdMul; };
window.v220StrikeMul=function(){ return honourEffects(currentRegionId()).strikeMul; };
window.v220SpeedMul=function(){ return honourEffects(currentRegionId()).speedMul; };
window.v220HonourEffects=honourEffects;
window.v220CheckHonourItems=checkHonourItems;
/* Grant on honour gain + backfill existing honour on load/tick. */
if(typeof gainHonour==='function'){
  var _gainHonour=gainHonour;
  window.gainHonour=function(id,pts,why){ _gainHonour(id,pts,why); checkHonourItems(true); };
  try{ gainHonour=window.gainHonour; }catch(e){}
}

/* ================= RESEARCH HUB ================= */
function cropCount(){
  if(typeof player==='undefined'||!player||!player.items) return 0;
  var n=0; ['heartberry','tidepear','pebblenut','cloudplum','frostbell','sparkpod','emberpod','mooncap'].forEach(function(id){ n+=player.items[id]||0; });
  return n;
}
function takeCrops(n){
  var ids=['heartberry','tidepear','pebblenut','cloudplum','frostbell','sparkpod','emberpod','mooncap'];
  for(var i=0;i<ids.length&&n>0;i++){ var take=Math.min(n,player.items[ids[i]]||0); player.items[ids[i]]-=take; n-=take; }
}
var RESEARCH=[
 {id:'timber',name:'Reinforced Timber',icon:'🪵',cost:{wood:8},desc:'New uses for gathered wood: laminated beams for sanctuary building. Unlocks the Reinforced Timber recipe for future crafting.',reward:function(){ player.gold+=60; return '60 Coins · Reinforced Timber recipe unlocked (future crafting)'; }},
 {id:'cutstone',name:'Cut Stone & Mortar',icon:'🪨',cost:{stone:8},desc:'Dress gathered stone into true blocks. Unlocks the Cut Stone recipe for future crafting.',reward:function(){ player.gold+=60; return '60 Coins · Cut Stone recipe unlocked (future crafting)'; }},
 {id:'preserves',name:'Berry Preserves',icon:'🍓',cost:{sweetbloom:3},desc:'Keep Sweetbloom berries good for the long roads. The Hub shares its first batch.',reward:function(){ player.items.sweetbloom=(player.items.sweetbloom||0)+5; return '5× Sweetbloom Berry · Berry Preserves recipe unlocked'; }},
 {id:'forage',name:'Regional Forage Uses',icon:'🌿',cost:{crops:6},desc:'Catalogue heartberries, tidepears, mooncap and kin — which help, which heal, which Kinari love.',reward:function(){ player.items.trailTreat=(player.items.trailTreat||0)+4; player.gold+=40; return '4× Trail Treats · 40 Coins · Forage guide unlocked'; }},
 {id:'phial',name:'Essence Phials',icon:'✦',cost:{essence:10},desc:'Bottle affinity essence safely for travel. Unlocks essence phial crafting for the future.',reward:function(){ player.items.unityTonic=(player.items.unityTonic||0)+3; return '3× Unity Tonic · Essence Phial recipe unlocked'; }},
 {id:'shell',name:'Azure Shell Lacquer',icon:'🐚',cost:{shells:3},desc:'Bloom-shell lacquer that shrugs off sea air — boatwrights pay well for the method.',reward:function(){ player.gold+=120; return '120 Coins · Shell Lacquer recipe unlocked'; }},
 {id:'salve',name:'Field Salve Improvements',icon:'🧴',cost:{wood:4,essence:4},desc:'Resin, essence and patience: a better field salve for Explorers and Kinari alike.',reward:function(){ player.items.healingSalve=(player.items.healingSalve||0)+4; return '4× Healing Salve · Improved Salve recipe unlocked'; }},
 {id:'band',name:'Unity Band Resonance',icon:'◈',cost:{essence:16},desc:'How the Band hears each region. Careful, academic, purely for understanding the sanctuaries.',reward:function(){ player.essence+=8; player.gold+=80; return '80 Coins · 8 Essence · Band Resonance notes unlocked'; }}
];
function researchSlots(){
  var maxLvl=0;
  if(typeof honourLevel==='function') Object.keys(HONOUR_ITEMS).forEach(function(rid){ maxLvl=Math.max(maxLvl,honourLevel(rid)); });
  return 1+(maxLvl>=3?1:0)+(maxLvl>=5?1:0);
}
function costText(cost){
  var names={wood:'Wood',stone:'Stone',essence:'Essence',sweetbloom:'Sweetbloom Berry',crops:'regional forage crops',shells:'Azure Bloom Shells'};
  return Object.keys(cost).map(function(k){ return cost[k]+' '+names[k]; }).join(' · ');
}
function canAfford(cost){
  if(cost.wood&&player.wood<cost.wood) return false;
  if(cost.stone&&player.stone<cost.stone) return false;
  if(cost.essence&&player.essence<cost.essence) return false;
  if(cost.sweetbloom&&(player.items.sweetbloom||0)<cost.sweetbloom) return false;
  if(cost.crops&&cropCount()<cost.crops) return false;
  if(cost.shells&&(player.items.azureBloomShell||0)<cost.shells) return false;
  return true;
}
function payCost(cost){
  if(cost.wood) player.wood-=cost.wood;
  if(cost.stone) player.stone-=cost.stone;
  if(cost.essence) player.essence-=cost.essence;
  if(cost.sweetbloom) player.items.sweetbloom-=cost.sweetbloom;
  if(cost.crops) takeCrops(cost.crops);
  if(cost.shells) player.items.azureBloomShell-=cost.shells;
}
function researchProgress(rec){
  var done=Math.max(0,absHours()-rec.startAbs);
  return {doneHours:done,frac:Math.min(1,done/rec.dur),ready:done>=rec.dur,leftHours:Math.max(0,rec.dur-done)};
}
function startResearch(id){
  var v=ensureV220(); if(!v) return {ok:false};
  var def=RESEARCH.filter(function(r){return r.id===id;})[0]; if(!def) return {ok:false};
  if(v.researchDone[id]){ if(typeof toast==='function') toast(def.name+' is already researched — its notes are in your Bag.'); return {ok:false,reason:'done'}; }
  if(v.research.some(function(r){return r.id===id;})) return {ok:false,reason:'active'};
  if(v.research.length>=researchSlots()){
    if(typeof toast==='function') toast('The Research Hub can run '+researchSlots()+' task'+(researchSlots()>1?'s':'')+' at once. Raise regional Honour (Level 3, then 5) to open more benches.',5200);
    return {ok:false,reason:'slots'};
  }
  if(!canAfford(def.cost)){ if(typeof toast==='function') toast('Research needs '+costText(def.cost)+' — gather more first.'); return {ok:false,reason:'cost'}; }
  payCost(def.cost);
  v.research.push({id:id,startAbs:absHours(),dur:36});
  sfx('interact','research');
  if(typeof toast==='function') toast('🔬 Research begun: '+def.name+' — about 36 in-game hours. It progresses while you explore.',5200);
  if(typeof saveGame==='function') saveGame(false);
  if(typeof updateHUD==='function') updateHUD();
  return {ok:true};
}
function claimResearch(id){
  var v=ensureV220(); if(!v) return {ok:false};
  var idx=-1,rec=null;
  v.research.forEach(function(r,i){ if(r.id===id){ idx=i; rec=r; } });
  if(!rec) return {ok:false};
  if(!researchProgress(rec).ready) return {ok:false,reason:'not-ready'};
  var def=RESEARCH.filter(function(r){return r.id===id;})[0];
  v.research.splice(idx,1);
  v.researchDone[id]=true;
  if(v.unlocks.indexOf(def.name)<0) v.unlocks.push(def.name);
  var got=def.reward();
  sfx('interact','quest');
  if(typeof toast==='function') toast('🔬 Research complete: '+def.name+'! '+got,6400);
  if(typeof saveGame==='function') saveGame(false);
  if(typeof updateHUD==='function') updateHUD();
  return {ok:true,reward:got};
}
function checkResearchReady(){
  var v=ensureV220(); if(!v) return;
  v.research.forEach(function(rec){
    if(researchProgress(rec).ready&&!rec.notified){
      rec.notified=true;
      var def=RESEARCH.filter(function(r){return r.id===rec.id;})[0];
      if(typeof toast==='function') toast('🔬 Research ready to collect at the Crosshaven Research Hub: '+(def?def.name:rec.id),5600);
      sfx('interact','research');
      if(typeof saveGame==='function') saveGame(false);
    }
  });
}
function openResearchHub(){
  var v=ensureV220(); if(!v||typeof openB5Modal!=='function') return;
  checkResearchReady();
  var slots=researchSlots();
  var html='<p>The Hub studies what Explorers gather — wood, stone, berries, forage and essence — and finds new uses for them. Each task takes about <b>36 in-game hours</b> and progresses while you explore. Benches open: <b>'+v.research.length+' / '+slots+'</b> in use. Raise any region’s Honour to Level 3 for a second bench, Level 5 for a third.</p>';
  if(v.research.length){
    html+='<div class="sanct-sec-title">In progress</div>';
    v.research.forEach(function(rec){
      var def=RESEARCH.filter(function(r){return r.id===rec.id;})[0]; if(!def) return;
      var p=researchProgress(rec);
      html+='<p>'+def.icon+' <b>'+esc(def.name)+'</b> — '+(p.ready?'<b>ready to collect</b>':Math.floor(p.doneHours)+' / 36 hours ('+Math.ceil(p.leftHours)+' to go)')
        +'<span class="region-bar" style="display:block;margin-top:4px"><i style="width:'+Math.round(p.frac*100)+'%"></i></span></p>';
    });
  }
  html+='<div class="sanct-sec-title">Research topics</div>';
  RESEARCH.forEach(function(def){
    var done=!!v.researchDone[def.id];
    var active=v.research.some(function(r){return r.id===def.id;});
    html+='<p>'+def.icon+' <b>'+esc(def.name)+'</b>'+(done?' ✓ researched':active?' — in progress':'')+'<br><small>'+esc(def.desc)+'<br>Needs: '+esc(costText(def.cost))+' · 36 in-game hours</small></p>';
  });
  if(v.unlocks.length) html+='<p><small>Unlocked notes & recipes: '+v.unlocks.map(esc).join(' · ')+'</small></p>';
  var btns=[];
  v.research.forEach(function(rec){
    if(researchProgress(rec).ready){
      var def=RESEARCH.filter(function(r){return r.id===rec.id;})[0];
      btns.push({label:'Collect: '+(def?def.name:rec.id),primary:true,fn:function(){ claimResearch(rec.id); openResearchHub(); }});
    }
  });
  RESEARCH.forEach(function(def){
    if(!v.researchDone[def.id]&&!v.research.some(function(r){return r.id===def.id;})){
      btns.push({label:'Research: '+def.name,disabled:!canAfford(def.cost)||v.research.length>=slots,fn:function(){ startResearch(def.id); openResearchHub(); }});
    }
  });
  btns.push({label:'Close',fn:function(){ if(typeof closeModals==='function') closeModals(); }});
  openB5Modal('🔬 Crosshaven Research Hub',html,btns);
}
window.openResearchHub=openResearchHub;
window.v220StartResearch=startResearch;
window.v220ClaimResearch=claimResearch;
window.v220ResearchSlots=researchSlots;
/* Floating entry when near the Hub building (72,78 in Crosshaven). */
var hubBtn=null;
function ensureHubBtn(){
  if(hubBtn) return hubBtn;
  hubBtn=document.createElement('button');
  hubBtn.type='button'; hubBtn.id='researchHubBtn'; hubBtn.textContent='🔬 Research Hub';
  hubBtn.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:118px;z-index:60;display:none;padding:10px 18px;border-radius:999px;border:1px solid #d9b45b;background:rgba(16,32,48,.92);color:#f5e7bd;font-weight:700;box-shadow:0 4px 18px rgba(0,0,0,.4)';
  hubBtn.addEventListener('click',openResearchHub);
  document.body.appendChild(hubBtn);
  return hubBtn;
}

/* ================= WEATHER ================= */
var WEATHER={
 crosshaven:[['clear','Clear skies',5],['breeze','Sea breeze',3],['rain','Light rain',2]],
 greenhollow:[['clear','Bright canopy',4],['pollen','Pollen drift',3],['rain','Soft rain',3]],
 azure:[['clear','Bright coast',4],['breeze','Sea breeze',4],['rain','Coastal rain',2]],
 stormvale:[['storm','Thunderstorm',4],['rain','Driving rain',3],['clear','Charged calm',3]],
 frostmere:[['snow','Snowfall',5],['clear','Aurora-bright cold',3],['mist','Ice mist',2]],
 embercrag:[['ash','Ash fall',5],['clear','Heat haze',3],['dust','Cinder dust',2]],
 duskmire:[['mist','Heavy mist',5],['rain','Mire rain',3],['clear','Veiled gloom',2]],
 skyridge:[['breeze','High winds',4],['clear','Cloud sea',4],['rain','Cloud rain',2]],
 stonefall:[['dust','Quarry dust',4],['clear','Dry highland sun',4],['breeze','Canyon wind',2]]
};
var WEATHER_ICON={clear:'☀',breeze:'🍃',rain:'🌧',storm:'⛈',snow:'❄',ash:'🌋',mist:'🌫',pollen:'🌼',dust:'💨'};
function pickWeather(regionId){
  var list=WEATHER[regionId]||WEATHER.crosshaven;
  var period=Math.floor(absHours()/4); /* changes roughly every 4 in-game hours */
  var seed=0; var key=regionId+':'+period+':'+(((typeof player!=='undefined'&&player&&player.gameDay)||1));
  for(var i=0;i<key.length;i++) seed=(seed*31+key.charCodeAt(i))>>>0;
  var total=list.reduce(function(a,w){return a+w[2];},0);
  var roll=(seed%1000)/1000*total;
  for(var j=0;j<list.length;j++){ roll-=list[j][2]; if(roll<=0) return {type:list[j][0],label:list[j][1],region:regionId}; }
  return {type:list[0][0],label:list[0][1],region:regionId};
}
var weatherNow={type:'clear',label:'Clear skies',region:'crosshaven'};
var weatherOverride=null;
window.v220SetWeather=function(type){ weatherOverride=type?{type:type,label:type,region:currentRegionId()}:null; return weatherOverride; };
window.v220Weather=function(){ return weatherOverride||weatherNow; };

var P_COUNT=1200, pGeo=null,pMat=null,pPoints=null,pVel=null,pPos=null;
var cloudGroup=null,cloudMats=[];
var flashEl=null,lastLightning=0;
function initWeatherFX(){
  if(typeof scene==='undefined'||!scene||typeof THREE==='undefined') return false;
  if(pPoints) return true;
  pPos=new Float32Array(P_COUNT*3); pVel=new Float32Array(P_COUNT*3);
  for(var i=0;i<P_COUNT;i++){
    pPos[i*3]=(Math.random()-.5)*100; pPos[i*3+1]=Math.random()*45; pPos[i*3+2]=(Math.random()-.5)*100;
    pVel[i*3]=0; pVel[i*3+1]=-1; pVel[i*3+2]=0;
  }
  pGeo=new THREE.BufferGeometry();
  pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
  pMat=new THREE.PointsMaterial({color:0xcfe4ff,size:.22,transparent:true,opacity:.75,depthWrite:false});
  pPoints=new THREE.Points(pGeo,pMat);
  pPoints.frustumCulled=false; pPoints.name='v220-weather';
  scene.add(pPoints);
  /* Extra overhead cloud deck — heaviest over Duskmire (Phil's ask). */
  cloudGroup=new THREE.Group(); cloudGroup.name='v220-clouddeck';
  var cm1=new THREE.MeshLambertMaterial({color:0x6f6488,transparent:true,opacity:0,depthWrite:false});
  var cm2=new THREE.MeshLambertMaterial({color:0x8a7fa8,transparent:true,opacity:0,depthWrite:false});
  cloudMats=[cm1,cm2];
  for(var c=0;c<30;c++){
    var puff=new THREE.Group();
    var n=3+Math.floor(Math.random()*3);
    for(var k=0;k<n;k++){
      var r=9+Math.random()*14;
      var m=new THREE.Mesh(new THREE.SphereGeometry(r,10,8),k%2?cm2:cm1);
      m.position.set((Math.random()-.5)*26,(Math.random()-.5)*4,(Math.random()-.5)*18);
      m.scale.y=.42; puff.add(m);
    }
    puff.position.set((Math.random()-.5)*340,58+Math.random()*26,(Math.random()-.5)*340);
    cloudGroup.add(puff);
  }
  cloudGroup.visible=false;
  scene.add(cloudGroup);
  flashEl=document.createElement('div');
  flashEl.id='lightningFlash';
  flashEl.style.cssText='position:fixed;inset:0;background:#e8ecff;opacity:0;pointer-events:none;z-index:55;transition:opacity .12s';
  document.body.appendChild(flashEl);
  return true;
}
var TYPE_FX={
 clear:{count:60,color:0xfff2b0,size:.14,opacity:.5,fall:-.4,drift:.6},
 breeze:{count:320,color:0xd8f2c8,size:.2,opacity:.65,fall:-.8,drift:5},
 rain:{count:900,color:0xa9c8e8,size:.17,opacity:.7,fall:-26,drift:2},
 storm:{count:1200,color:0x9fb4d8,size:.18,opacity:.8,fall:-32,drift:6},
 snow:{count:800,color:0xffffff,size:.26,opacity:.9,fall:-2.6,drift:1.2},
 ash:{count:700,color:0x9a8a7a,size:.22,opacity:.75,fall:-1.8,drift:1.6},
 mist:{count:420,color:0xb8aed4,size:2.6,opacity:.16,fall:-.25,drift:.8},
 pollen:{count:520,color:0xffe98a,size:.18,opacity:.8,fall:-.7,drift:1.4},
 dust:{count:620,color:0xd8bd8a,size:.2,opacity:.6,fall:-1.1,drift:4}
};
function qualityScale(){
  var q=settings().quality||'balanced';
  return q==='performance'?.35:(q==='quality'?1:.65);
}
var weatherPill=null,lastWeatherText='';
function ensureWeatherPill(){
  if(weatherPill) return weatherPill;
  var clock=$('hudClock');
  weatherPill=document.createElement('div');
  weatherPill.id='hudWeather'; weatherPill.className='hud-clock';
  weatherPill.setAttribute('role','status'); weatherPill.setAttribute('aria-label','Current weather');
  if(clock&&clock.parentNode) clock.parentNode.insertBefore(weatherPill,clock.nextSibling);
  else document.body.appendChild(weatherPill);
  var fm=$('fullMapClock');
  if(fm&&fm.parentNode&&!$('fullMapWeather')){
    var s=document.createElement('span'); s.id='fullMapWeather'; s.className='fullmap-clock';
    fm.parentNode.insertBefore(s,fm.nextSibling);
  }
  return weatherPill;
}
var lastT=performance.now(), tickAcc=0;
function weatherLoop(now){
  requestAnimationFrame(weatherLoop);
  var dtRaw=(now-lastT)/1000; var dt=Math.min(.05,dtRaw); lastT=now;
  if(typeof player==='undefined'||!player||typeof playerMesh==='undefined'||!playerMesh) return;
  if(!initWeatherFX()) return;
  ensureV220();
  var rid=currentRegionId();
  weatherNow=pickWeather(rid);
  var w=weatherOverride||weatherNow;
  var fx=TYPE_FX[w.type]||TYPE_FX.clear;
  var indoors=(typeof b6Inside!=='undefined'&&!!b6Inside);
  var count=indoors?0:Math.floor(Math.min(P_COUNT,fx.count)*qualityScale());
  pGeo.setDrawRange(0,count);
  pMat.color.setHex(fx.color); pMat.size=fx.size; pMat.opacity=fx.opacity;
  var px=playerMesh.position.x,py=playerMesh.position.y,pz=playerMesh.position.z;
  pPoints.position.set(px,py,pz);
  for(var i=0;i<count;i++){
    var ix=i*3;
    pPos[ix]+= (fx.drift+Math.sin(now/900+i)*.7)*dt;
    pPos[ix+1]+= fx.fall*dt*(0.75+((i*37)%10)/20);
    pPos[ix+2]+= Math.cos(now/1100+i*.7)*.5*dt;
    if(pPos[ix+1]<0){ pPos[ix+1]=42+Math.random()*4; pPos[ix]=(Math.random()-.5)*100; pPos[ix+2]=(Math.random()-.5)*100; }
    if(pPos[ix]>55) pPos[ix]=-55; if(pPos[ix]<-55) pPos[ix]=55;
    if(pPos[ix+2]>55) pPos[ix+2]=-55; if(pPos[ix+2]<-55) pPos[ix+2]=55;
  }
  pGeo.attributes.position.needsUpdate=true;
  /* Cloud deck: Duskmire heaviest, storm/skyridge medium. */
  var target=(rid==='duskmire')?.88:(rid==='stormvale'?.62:(rid==='skyridge'?.5:(w.type==='storm'?.7:(w.type==='rain'?.35:0))));
  if(indoors) target=0;
  cloudMats.forEach(function(m,mi){
    var goal=target*(mi?0.82:1);
    m.opacity+=(goal-m.opacity)*Math.min(1,dtRaw*1.2);
  });
  cloudGroup.visible=cloudMats[0].opacity>.02;
  if(cloudGroup.visible){
    cloudGroup.position.set(px,0,pz);
    cloudGroup.rotation.y+=dt*.004;
    var dark=(rid==='duskmire')?0x5d5478:0x7d84a0;
    cloudMats[0].color.setHex(dark);
  }
  /* Fog coupling: mist/storm close the world in (cap only, day/night eases back). */
  if(typeof scene!=='undefined'&&scene&&scene.fog&&!indoors){
    if(w.type==='mist') scene.fog.far=Math.min(scene.fog.far,620);
    else if(w.type==='storm') scene.fog.far=Math.min(scene.fog.far,780);
    else if(w.type==='ash') scene.fog.far=Math.min(scene.fog.far,900);
  }
  /* Lightning */
  if(w.type==='storm'&&!indoors&&now-lastLightning>3500+Math.random()*5000){
    lastLightning=now;
    if(flashEl){ flashEl.style.opacity=.55; setTimeout(function(){ flashEl.style.opacity=.12; setTimeout(function(){ flashEl.style.opacity=0; },90); },70); }
    setTimeout(function(){ sfx('interact','thunder'); },500+Math.random()*900);
  }
  /* HUD + map label, research/honour/hub periodic checks */
  tickAcc+=dtRaw;
  if(tickAcc>.5){
    tickAcc=0;
    ensureWeatherPill();
    var rn=(rid==='crosshaven')?'Crosshaven':((typeof regionById==='function')?regionById(rid).name:rid);
    var txt=(WEATHER_ICON[w.type]||'☀')+' '+w.label;
    if(txt!==lastWeatherText){ lastWeatherText=txt; if(weatherPill) weatherPill.textContent=txt; var fm=$('fullMapWeather'); if(fm) fm.textContent=' · '+txt+' in '+rn; }
    checkHonourItems(false);
    checkResearchReady();
    var btn=ensureHubBtn();
    var nearHub=Math.hypot(px-90.4,pz-40.3)<16&&rid==='crosshaven'&&!indoors&&!document.body.classList.contains('modal-open');
    btn.style.display=nearHub?'':'none';
  }
}
requestAnimationFrame(weatherLoop);

/* ================= WRAPPERS: SFX + inventory/profile ================= */
function wrap(name,before,after){
  var orig=window[name]||(typeof eval!=='undefined'?null:null);
  try{ if(!orig) orig=eval(name); }catch(e){}
  if(typeof orig!=='function') return;
  var fn=function(){
    if(before) before.apply(null,arguments);
    var r=orig.apply(this,arguments);
    if(after) after.apply(null,[r].concat([].slice.call(arguments)));
    return r;
  };
  window[name]=fn;
  try{ eval(name+'=window.'+name); }catch(e){}
}
wrap('doAttack',function(){ sfx('attack','strike'); });
wrap('doSkill',function(){ sfx('attack','skill'); });
wrap('doSurge',function(){ sfx('attack','surge'); });
wrap('doMend',function(){ sfx('attack','mend'); });
wrap('gather',null,function(){ sfx('interact','gather'); });
wrap('doAttune',null,function(){ sfx('interact','attune'); });
wrap('completeQuest',null,function(){ sfx('interact','quest'); });
wrap('performEvolution',null,function(r){ if(r&&r.ok!==false) sfx('interact','bond'); });
wrap('applySettings',null,function(){ applyAudioSettings(); });
if(typeof inventoryEntries==='function'){
  var _inv=inventoryEntries;
  window.inventoryEntries=function(){
    var list=_inv();
    var v=ensureV220(); if(!v) return list;
    Object.keys(HONOUR_ITEMS).forEach(function(rid){
      var rn=(typeof regionById==='function')?regionById(rid).name:rid;
      honourEffects(rid).items.forEach(function(it){
        list.push({id:'honour:'+rid+':'+it.level,icon:'🏅',name:it.name,cat:'Key Items',count:1,
          desc:rn+' Honour Level '+it.level+' reward. '+it.desc+' Passive while you are in '+rn+'.',key:true});
      });
    });
    v.unlocks.forEach(function(u){
      list.push({id:'research:'+u,icon:'🔬',name:u+' (research notes)',cat:'Tools',count:1,
        desc:'Research Hub findings — new uses for gathered materials, ready for future crafting.',key:true});
    });
    return list;
  };
  try{ inventoryEntries=window.inventoryEntries; }catch(e){}
}
if(typeof buildProfileRegions==='function'){
  var _prof=buildProfileRegions;
  window.buildProfileRegions=function(){
    _prof();
    var wrapEl=$('profRegions'); if(!wrapEl) return;
    var rid=currentRegionId(), fx=honourEffects(rid);
    var all=[];
    Object.keys(HONOUR_ITEMS).forEach(function(r2){ honourEffects(r2).items.forEach(function(it){ all.push(it.name); }); });
    var div=document.createElement('div');
    div.innerHTML='<div class="sanct-sec-title">Honour Reward Items</div><p class="hint">'
      +(all.length?('Held: '+all.map(esc).join(' · ')+'. '):'None yet — reach Honour Level 2 in a region to earn its first item. ')
      +(fx.items.length?('Active here: '+fx.items.map(function(i){return esc(i.name);}).join(', ')+' (cooldowns ×'+fx.cdMul.toFixed(2)+', Strike ×'+fx.strikeMul.toFixed(2)+', speed ×'+fx.speedMul.toFixed(2)+').'):'No honour item is active in this region.')
      +'</p>';
    wrapEl.appendChild(div);
  };
  try{ buildProfileRegions=window.buildProfileRegions; }catch(e){}
}
/* Codex test alias (internal dex keys unchanged for save compat). */
if(typeof window.__testDex==='function') window.__testCodex=window.__testDex;

window.__testV220=function(){
  var v=ensureV220();
  return {
    ok:!!v,
    weather:window.v220Weather(),
    audioStarted:started,
    audioStats:audioStats,
    settings:{music:settings().music,kinariSounds:settings().kinariSounds,attackSounds:settings().attackSounds,interactSounds:settings().interactSounds,masterVolume:settings().masterVolume},
    honourItems:v?v.honourItems:{},
    effectsHere:honourEffects(currentRegionId()),
    researchSlots:researchSlots(),
    researchActive:v?v.research:[],
    researchDone:v?Object.keys(v.researchDone):[],
    unlocks:v?v.unlocks:[],
    cloudOpacity:cloudMats.length?cloudMats[0].opacity:0,
    particleCount:pGeo?pGeo.drawRange.count:0
  };
};
})();
