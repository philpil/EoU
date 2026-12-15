/* ============================================================
   ECHOES OF UNITY V2.1.0 — guided new-user tutorial
   One concept at a time, do-it prompts that advance on the real
   action, a guided tour of the player's OWN home region
   (town -> shops/tavern -> sanctuary -> landmark -> scan -> bond
   -> companion care), skip/minimise/replay. State lives on
   player.tutorial, so it is saved per character slot. Existing
   characters default to completed (see continueJourney).
   ============================================================ */

function tutRegion(){ return regionById(draft.homeRegion); }
function tutTown(){
  var r = tutRegion(), ts = r.subs[(typeof r.townSub === 'number' ? r.townSub : 0)];
  return { name: ts[0], x: r.x + ts[1], z: r.z + ts[2] };
}
function tutSanctuary(){ var r = tutRegion(); return { name: r.name + ' Sanctuary', x: r.x, z: r.z + 14, cx: r.x, cz: r.z }; }
function tutLandmark(){
  var r = tutRegion(), townIdx = (typeof r.townSub === 'number' ? r.townSub : 0), best = null, bd = 1e9;
  r.subs.forEach(function(s, i){
    if(i === townIdx) return;
    var x = r.x + s[1], z = r.z + s[2], d = Math.hypot(x - r.x, z - (r.z + 14));
    if(d < 40) return; // e.g. Ashen Plateau sits on the sanctuary — pick a real walk
    if(d < bd){ bd = d; best = { name: s[0], x: x, z: z }; }
  });
  if(!best){ var s0 = r.subs[(townIdx + 1) % r.subs.length]; best = { name: s0[0], x: r.x + s0[1], z: r.z + s0[2] }; }
  return best;
}
/* Where a new Explorer stands: the edge of their home town, on the
   side away from the sanctuary, so the first tour leg walks INTO town.
   Dry-land checked with the world's own helpers. */
function homeStartPoint(r){
  r = r || tutRegion();
  var ts = r.subs[(typeof r.townSub === 'number' ? r.townSub : 0)];
  var tx = r.x + ts[1], tz = r.z + ts[2];
  var dx = tx - r.x, dz = tz - r.z, len = Math.hypot(dx, dz);
  var x, z;
  if(len < 20){ x = tx + 26; z = tz + 10; } // town and sanctuary share a heart (Skyridge, Duskmire)
  else { x = tx + dx / len * 26; z = tz + dz / len * 26; }
  if(typeof findDry === 'function'){ var d = findDry(x, z, tx, tz); x = d[0]; z = d[1]; }
  return { x: Math.round(x), z: Math.round(z) };
}
function tutDist(x, z){
  if(typeof playerMesh === 'undefined' || !playerMesh) return 1e9;
  return Math.hypot(playerMesh.position.x - x, playerMesh.position.z - z);
}
function tutNearestWild(){
  if(typeof wildKinari === 'undefined' || !wildKinari.length) return null;
  var home = draft.homeRegion, best = null, bd = 1e9, bestHome = null, bhd = 1e9;
  wildKinari.forEach(function(w){
    if(!w.mesh || !w.mesh.visible || w.goneHome || w.departing) return;
    var d = tutDist(w.mesh.position.x, w.mesh.position.z);
    if(d < bd){ bd = d; best = w; }
    if(w.region === home && d < bhd){ bhd = d; bestHome = w; }
  });
  return bestHome || best;
}
function tutBondActivityTotal(){
  var n = 0, acts = (player && player.bondActivities) || {};
  Object.keys(acts).forEach(function(id){ var a = acts[id] || {}; n += (a.pet||0) + (a.feed||0) + (a.play||0) + (a.rest||0); });
  return n;
}
function tutModalOpen(id){ var el = byId(id); return !!(el && el.classList.contains('open')); }
function tutBandPanel(){
  if(typeof isBandMenuOpen !== 'function' || !isBandMenuOpen()) return null;
  var el = document.querySelector('#bandMenuSheet .bm-panel.active');
  return el ? el.getAttribute('data-bmpanel') : null;
}

var tutCtx = null;       // per-step snapshots (runtime only)
var tutPollTimer = null;
var tutInteractAt = 0;
document.addEventListener('click', function(e){
  var t = e.target;
  if(t && t.closest && t.closest('#interactBtn,#tInteract,#abInteract,#abGather')) tutInteractAt = Date.now();
}, true);
document.addEventListener('keydown', function(e){
  if(e.key && e.key.toLowerCase() === 'e') tutInteractAt = Date.now();
}, true);

function tutSteps(){
  var r = tutRegion(), town = tutTown(), sanct = tutSanctuary(), land = tutLandmark();
  var kin = KINARI[r.kinari];
  return [
    { id:'welcome', info:true, title:'Welcome to ' + r.name,
      text:'This is your <b>home region</b> — ' + r.affinity + ' country, and ' + kin.name + '’s home too. The continent has <b>eight regions</b> like this around the hub town of <b>Crosshaven</b>. Severance broke them apart; your job is to reconnect them, one sanctuary at a time. We will take it step by step.' },
    { id:'move', title:'Moving', target:'#joystick',
      text:'Push the <b>thumbstick</b> (bottom left) to walk. On a keyboard, use <b>W A S D</b>. Tap <b>SPRINT</b> above the stick to run. Walk a few steps now.',
      check:function(c){ return tutDist(c.x, c.z) > 5; } },
    { id:'camera', title:'Looking around',
      text:'<b>Drag</b> on empty ground to swing the camera around you. Try it now — a good look at ' + town.name + ' and the hills beyond.',
      check:function(c){ return Math.abs(((camYaw - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > 0.4; } },
    { id:'hud', info:true, title:'Your vitals', target:'#hudVitals',
      text:'Top left is <b>you</b>: the red bar is <b>Health</b>, the blue bar is <b>Unity</b> — bond energy for Mend and your Kinari’s surge. The badge is your <b>level</b>, and the dots are your Unity Band’s eight segments. Tap the panel any time for your profile.' },
    { id:'interact', title:'One button does it all', target:'#interactBtn',
      text:'The big <b>Interact</b> button talks to people, gathers, attunes sanctuaries and meets wild Kinari — whatever is nearest. Press it now (nothing needs to be in reach).',
      check:function(c){ return tutInteractAt > c.at; } },
    { id:'radial', title:'The Unity Band menu', target:'#bandMenuBtn',
      text:'Tap the gold <b>✦ Band button</b> at the bottom. It opens your Unity Band menu — sanctuaries, Kinari, Codex, quests, map and more.',
      check:function(){ return typeof radialOpen !== 'undefined' && radialOpen; } },
    { id:'dex', title:'The Kinari Codex', target:'[data-radial="dex"]',
      text:'Those ten bubbles are the whole menu. Tap <b>Codex</b> — your field guide to every Kinari form, region by region. Scanned Kinari appear greyed; bonded ones in colour.',
      check:function(){ return tutBandPanel() === 'dex'; } },
    { id:'closeband', title:'Closing menus', target:'#bmCloseBubble',
      text:'Close the Band menu with the <b>✕</b> bubble (top of the sheet). You can reopen it whenever you like with the gold ✦ button.',
      check:function(){ return typeof isBandMenuOpen === 'function' && !isBandMenuOpen(); } },
    { id:'map', title:'The map', target:'#minimap',
      text:'Tap the <b>minimap</b> (top right) for the full map of the continent — regions, towns, sanctuaries and roads, with fog over places you have not visited.',
      check:function(){ return tutModalOpen('fullMap'); } },
    { id:'waypoint', title:'Setting a waypoint',
      text:'Tap any empty spot on the map to drop a <b>gold waypoint</b>. It shows as a beacon in the world and a diamond on your minimap, so you can always find your way back.',
      check:function(c){ return !!(player && player.waypoint) && JSON.stringify(player.waypoint) !== c.wp; } },
    { id:'closemap', title:'Back to the world', target:'#fullMapClose',
      text:'Tap <b>Close</b> to return to ' + r.name + '. Next, a short tour of your home region — follow the gold beacon each time.',
      check:function(){ return !tutModalOpen('fullMap'); } },
    { id:'questtracker', title:'Your quest tracker', target:'#questToggleBtn',
      text:'The <b>Quest</b> card (top right) shows your current charge. Tap the <b>✦ Quest</b> button to hide or show it — try it now. It will be back on for the tour.',
      check:function(c){ return player && player.settings && player.settings.questTracker !== c.qt; },
      onComplete:function(){
        if(player && player.settings && player.settings.questTracker === false){
          player.settings.questTracker = true;
          if(typeof saveSettings === 'function') saveSettings();
          if(typeof applySettings === 'function') applySettings();
        }
      } },
    { id:'town', title:'Your home town: ' + town.name,
      text:'Follow the gold beacon into <b>' + town.name + '</b>. Every region has a town like this — people, a notice board, shops and an inn. Walk in and look around.',
      onEnter:function(){ if(typeof setWaypoint === 'function') setWaypoint(town.x, town.z, true); },
      check:function(){ return tutDist(town.x, town.z) < 20; },
      reward:{ key:'town', coins:10, label:'+10 Coins for reaching ' + town.name } },
    { id:'shops', title:'Shops and the tavern',
      text:'Towns keep you supplied: <b>market stalls</b> sell food, gear and crafting goods, and the <b>tavern</b> sells drinks that boost your health. Step up to a stall or the inn door and press <b>Interact</b> to peek inside. (No need to buy anything.)',
      check:function(){ return tutModalOpen('b5Modal') || (typeof b6Inside !== 'undefined' && !!b6Inside); } },
    { id:'sanctuary', title:'Attune your sanctuary',
      text:'Follow the beacon to the <b>' + sanct.name + '</b> — the stone temple with the great crystal. Stand before it and press <b>Interact</b> to <b>attune</b> it: its crystal wakes, your Band lights its ' + r.affinity + ' segment, and instant travel opens. Bonded Kinari will live here.',
      onEnter:function(){ if(typeof setWaypoint === 'function') setWaypoint(sanct.x, sanct.z, true); },
      check:function(c){
        var attuned = !!(player && player.band && player.band[r.id]);
        return attuned && (!c.wasAttuned || tutDist(sanct.cx, sanct.cz) < 16);
      } },
    { id:'jobs', info:true, title:'Sanctuary jobs',
      text:'Kinari living at a sanctuary can work there — <b>Garden, Forge, Gathering and Rest</b> — up to <b>three jobs a day</b> across all sanctuaries. Open <b>Band → Sanctuaries</b>, tap a sanctuary, and use its Jobs tab. Rest heals a tired Kinari; the others earn coins, essence and honour.' },
    { id:'landmark', title:'A landmark: ' + land.name,
      text:'Regions are more than their towns. Follow the beacon to <b>' + land.name + '</b> — one of ' + r.name + '’s named places. Exploring like this reveals the map and earns regional honour.',
      onEnter:function(){ if(typeof setWaypoint === 'function') setWaypoint(land.x, land.z, true); },
      check:function(){ return tutDist(land.x, land.z) < 18; },
      reward:{ key:'landmark', treats:2, label:'+2 Trail Treats for reaching ' + land.name } },
    { id:'scan', title:'Scan a wild Kinari',
      text:'Wild Kinari roam every road. Follow the beacon to the wild Kinari marked there, step close and press <b>Interact</b>, then <b>Scan with the Unity Band</b> to learn its behaviour. Here is some essence for the next step.',
      onEnter:function(c){
        var w = tutNearestWild();
        c.wildSpecies = w ? w.species : null;
        if(w && typeof setWaypoint === 'function') setWaypoint(w.mesh.position.x, w.mesh.position.z, true);
        if(player && !(player.tutorial.rewards || {}).scanEssence){
          player.tutorial.rewards = player.tutorial.rewards || {};
          player.tutorial.rewards.scanEssence = true;
          player.essence = (player.essence || 0) + 3;
          toast('Tutorial: +3 Essence — enough for trail treats when you bond.', 3600);
          if(typeof updateHUD === 'function') updateHUD();
        }
      },
      check:function(c){
        var scans = (player && player.stats && player.stats.scans) || 0;
        if(scans > c.scans) return true;
        return !!(c.wildSpecies && player && player.codex && player.codex[c.wildSpecies] && !c.codexBefore);
      } },
    { id:'bond', title:'Bond — never by combat alone',
      text:'Now bond with it the way its behaviour suggests: <b>care and food</b>, a <b>friendly challenge</b>, or <b>helping it</b>. Press Interact beside it and choose. Your new Kinari will step through a Band portal to live at your sanctuary.',
      onEnter:function(c){
        var w = tutNearestWild();
        if(w && typeof setWaypoint === 'function') setWaypoint(w.mesh.position.x, w.mesh.position.z, true);
        c.coll = (typeof getCollection === 'function') ? getCollection().length : 0;
      },
      check:function(c){
        var bonds = (player && player.stats && player.stats.bonds) || 0;
        var coll = (typeof getCollection === 'function') ? getCollection().length : 0;
        return bonds > c.bonds || coll > (c.coll || 0);
      } },
    { id:'care', title:'Care for your companion', target:'#bandMenuBtn',
      text:'Bonds grow with attention. Open the <b>Band menu → Kinari</b>, tap your companion, open the <b>Bond</b> tab and <b>Pet</b> them (Feed, Play and Rest live there too).',
      check:function(c){ return tutBondActivityTotal() > c.acts; } },
    { id:'finish', info:true, title:'You are ready, Explorer',
      text:'That is the heart of it: explore a region, attune its sanctuary, bond its Kinari, and reconnect the continent toward <b>Crosshaven</b>. Your quest card points the way. Replay this tour any time from <b>How to Play</b>.',
      reward:{ key:'finish', coins:25, treats:2, label:'+25 Coins and +2 Trail Treats — tutorial complete!' } }
  ];
}

function tutState(){ return player ? player.tutorial : null; }
function tutActive(){ var t = tutState(); return !!(t && t.status === 'active'); }

function tutSnapshot(step){
  var c = { at: Date.now() };
  if(typeof playerMesh !== 'undefined' && playerMesh){ c.x = playerMesh.position.x; c.z = playerMesh.position.z; }
  c.yaw = (typeof camYaw !== 'undefined') ? camYaw : 0;
  c.wp = (player && player.waypoint) ? JSON.stringify(player.waypoint) : '';
  c.qt = (player && player.settings) ? player.settings.questTracker : true;
  c.scans = (player && player.stats && player.stats.scans) || 0;
  c.bonds = (player && player.stats && player.stats.bonds) || 0;
  c.acts = tutBondActivityTotal();
  c.wasAttuned = !!(player && player.band && player.band[draft.homeRegion]);
  c.codexBefore = null;
  if(step && step.onEnter) step.onEnter(c);
  if(c.wildSpecies && player && player.codex) c.codexBefore = player.codex[c.wildSpecies] || null;
  return c;
}
function tutClearPulse(){
  document.querySelectorAll('.tut-pulse').forEach(function(el){ el.classList.remove('tut-pulse'); });
}
function tutApplyPulse(step){
  tutClearPulse();
  if(!step || !step.target) return;
  var el = document.querySelector(step.target);
  if(el && el.offsetParent !== null) el.classList.add('tut-pulse');
}
function tutRender(){
  var card = byId('tutCard'); if(!card) return;
  if(!tutActive() || !byId('gameScreen').classList.contains('active')){
    card.classList.remove('open'); tutClearPulse(); return;
  }
  var t = tutState(), steps = tutSteps();
  var idx = Math.max(0, Math.min(t.step || 0, steps.length - 1));
  var step = steps[idx];
  card.classList.add('open');
  card.classList.toggle('minimised', !!t.minimised);
  byId('tutResume').style.display = t.minimised ? '' : 'none';
  if(t.minimised){
    byId('tutResume').textContent = '✦ Tutorial · step ' + (idx + 1) + ' of ' + steps.length + ' — tap to resume';
    tutClearPulse();
    return;
  }
  byId('tutStepLabel').textContent = 'Step ' + (idx + 1) + ' of ' + steps.length;
  byId('tutTitle').textContent = step.title;
  byId('tutText').innerHTML = step.text;
  var dots = byId('tutDots'); dots.innerHTML = '';
  steps.forEach(function(_, i){
    var d = document.createElement('i');
    if(i < idx) d.className = 'done'; else if(i === idx) d.className = 'now';
    dots.appendChild(d);
  });
  byId('tutNext').style.display = step.info ? '' : 'none';
  byId('tutNext').textContent = (idx === steps.length - 1) ? 'Finish ✦' : 'Next';
  byId('tutStuck').style.display = step.info ? 'none' : '';
  tutApplyPulse(step);
}
function tutEnterStep(){
  var steps = tutSteps(), t = tutState();
  var idx = Math.max(0, Math.min(t.step || 0, steps.length - 1));
  t.step = idx;
  tutCtx = tutSnapshot(steps[idx]);
  tutRender();
}
function tutGrantReward(step){
  if(!step.reward || !player) return;
  var t = tutState(); t.rewards = t.rewards || {};
  if(t.rewards[step.reward.key]) return; // once per character, even on replay
  t.rewards[step.reward.key] = true;
  if(step.reward.coins) player.gold = (player.gold || 0) + step.reward.coins;
  if(step.reward.treats){
    if(typeof ensureBatch2 === 'function') ensureBatch2(player);
    if(player.items) player.items.trailTreat = (player.items.trailTreat || 0) + step.reward.treats;
  }
  toast('✦ ' + step.reward.label, 4200);
  tone(880, .25);
}
function tutAdvance(){
  if(!tutActive()) return;
  var steps = tutSteps(), t = tutState();
  var idx = Math.max(0, Math.min(t.step || 0, steps.length - 1));
  var step = steps[idx];
  tutGrantReward(step);
  if(step.onComplete) step.onComplete();
  if(idx >= steps.length - 1){
    t.status = 'completed'; t.minimised = false;
    if(typeof clearWaypoint === 'function') clearWaypoint(true);
    toast('✦ Tutorial complete — ' + tutRegion().name + ' is yours to explore. Crosshaven awaits when you are ready.', 5200);
    tutStopPolling();
  } else {
    t.step = idx + 1;
    tutEnterStep();
  }
  if(typeof updateHUD === 'function') updateHUD();
  if(typeof saveGame === 'function') saveGame(false);
  tutRender();
}
function tutSkip(){
  if(!player) return;
  var t = tutState(); if(!t) return;
  var wasTour = (t.step || 0) >= 12;
  t.status = 'skipped'; t.minimised = false;
  if(wasTour && typeof clearWaypoint === 'function') clearWaypoint(true);
  tutStopPolling();
  toast('Tutorial skipped — replay it any time from How to Play.', 3600);
  if(typeof saveGame === 'function') saveGame(false);
  tutRender();
}
function tutPoll(){
  if(!tutActive()){ tutStopPolling(); tutRender(); return; }
  // Keep the card clear of the dialogue box when one is open.
  var card = byId('tutCard'), dlg = byId('dialogue');
  if(card && dlg){
    if(dlg.classList.contains('open')){ card.style.top = '170px'; card.style.bottom = 'auto'; }
    else { card.style.top = ''; card.style.bottom = ''; }
  }
  var steps = tutSteps(), t = tutState();
  var idx = Math.max(0, Math.min(t.step || 0, steps.length - 1));
  var step = steps[idx];
  tutApplyPulse(t.minimised ? null : step);
  if(step.check && tutCtx && step.check(tutCtx)) tutAdvance();
}
function tutStartPolling(){
  tutStopPolling();
  tutPollTimer = setInterval(tutPoll, 350);
}
function tutStopPolling(){
  if(tutPollTimer){ clearInterval(tutPollTimer); tutPollTimer = null; }
  tutClearPulse();
}

/* Called when a character enters the world (new or continued). */
function tutorialOnEnterWorld(isNew){
  if(!player) return;
  if(!player.tutorial) player.tutorial = { status:'completed', step:0, rewards:{} };
  if(tutActive()){
    tutEnterStep();
    tutStartPolling();
  } else {
    tutStopPolling();
    tutRender();
  }
}
function tutorialOnQuitToMenu(){
  tutStopPolling();
  var card = byId('tutCard'); if(card) card.classList.remove('open');
}
function replayTutorial(){
  if(!player || !byId('gameScreen').classList.contains('active')){
    toast('Continue or create a character first — the tutorial plays in your home region.', 4200);
    return false;
  }
  if(!player.tutorial) player.tutorial = { status:'completed', step:0, rewards:{} };
  player.tutorial.status = 'active';
  player.tutorial.step = 0;
  player.tutorial.minimised = false;
  closeModals();
  if(typeof closeBandMenu === 'function') closeBandMenu();
  if(typeof toggleRadial === 'function') toggleRadial(false);
  tutEnterStep();
  tutStartPolling();
  if(typeof saveGame === 'function') saveGame(false);
  toast('✦ Tutorial replay — step by step through ' + tutRegion().name + '. Skip any time.', 4200);
  return true;
}

(function wireTutorial(){
  var next = byId('tutNext'), stuck = byId('tutStuck'), skip = byId('tutSkip'),
      min = byId('tutMin'), resume = byId('tutResume'), replay = byId('btnReplayTutorial');
  if(next) next.addEventListener('click', function(){ tutAdvance(); });
  if(stuck) stuck.addEventListener('click', function(){ tutAdvance(); });
  if(skip) skip.addEventListener('click', function(){ tutSkip(); });
  if(min) min.addEventListener('click', function(){
    if(player && player.tutorial){ player.tutorial.minimised = true; if(typeof saveGame === 'function') saveGame(false); }
    tutRender();
  });
  if(resume) resume.addEventListener('click', function(){
    if(player && player.tutorial){ player.tutorial.minimised = false; if(typeof saveGame === 'function') saveGame(false); }
    tutRender();
  });
  if(replay) replay.addEventListener('click', function(){ replayTutorial(); });
})();

window.__testTutorial = function(){
  var steps = tutSteps();
  return {
    ok: !!player,
    status: player && player.tutorial ? player.tutorial.status : null,
    step: player && player.tutorial ? player.tutorial.step : null,
    stepId: (player && player.tutorial && steps[player.tutorial.step]) ? steps[player.tutorial.step].id : null,
    totalSteps: steps.length,
    stepIds: steps.map(function(s){ return s.id; }),
    homeRegion: draft.homeRegion,
    town: tutTown(), sanctuary: tutSanctuary(), landmark: tutLandmark(),
    start: homeStartPoint(tutRegion()),
    cardOpen: !!(byId('tutCard') && byId('tutCard').classList.contains('open')),
    cardTitle: byId('tutTitle') ? byId('tutTitle').textContent : null,
    rewards: player && player.tutorial ? player.tutorial.rewards : null
  };
};
window.__testSlots = function(){
  migrateLegacySave();
  var out = { ok:true, activeSlot:activeSlot, pendingSlot:pendingSlot, slots:[], legacyPresent:false };
  try{ out.legacyPresent = !!localStorage.getItem(SAVE_KEY); }catch(e){}
  for(var i = 1; i <= SLOT_COUNT; i++){
    var sv = readSlot(i);
    out.slots.push(sv ? { slot:i, name:sv.player.name, level:sv.player.level, homeRegion:sv.draft.homeRegion,
                          gender:sv.draft.gender, playSeconds:sv.player.playSeconds || 0,
                          companion:slotCompanionName(sv),
                          tutorial:sv.player.tutorial ? sv.player.tutorial.status : null } : { slot:i, empty:true });
  }
  out.slotCards = document.querySelectorAll('[data-slot-card]').length;
  return out;
};
