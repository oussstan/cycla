// Cycla online client: lobby overlay + WebSocket bridge to the room server.
// The game itself is the exact current Cycla (patched only with hooks).
(() => {
  const $ = id => document.getElementById(id);
  const SEAT = [ // slot index -> colour fixed to the seat
    { name: 'Rouge', c: '#e63946', corner: 'haut-droite' },
    { name: 'Vert', c: '#27ae60', corner: 'haut-gauche' },
    { name: 'Jaune', c: '#f4b942', corner: 'bas-gauche' },
    { name: 'Bleu', c: '#2f80ed', corner: 'bas-droite' },
  ];
  const ORDER = [1, 0, 3, 2]; // Vert -> Rouge -> Bleu -> Jaune
  const O = window.__online; // created by patched game
  const SERVEUR = 'https://cycla-en-ligne.himou1517.workers.dev'; // fixed game server (page may be served from GitHub)
  let ws = null, code = null, token = null, me = -1, state = null, queue = [], busy = false;

  const overlay = document.createElement('div');
  overlay.id = 'lobby';
  overlay.innerHTML = `
  <style>
   /* Design du premier prototype (espace cycla-en-ligne-prototype v1) */
   #lobby{position:fixed;inset:0;z-index:900;background:#143f5e;color:#fff8ea;overflow-y:auto;overflow-x:hidden;
    font:500 16px/1.4 ui-rounded,"SF Pro Rounded","Trebuchet MS",system-ui,sans-serif;
    -webkit-tap-highlight-color:transparent;box-sizing:border-box}
   #lobby *{box-sizing:border-box}
   #lobby .scene{position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}
   #lobby .app{position:relative;z-index:1;max-width:560px;margin:0 auto;min-height:100dvh;
    padding:calc(10px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px))
            calc(16px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
    display:flex;flex-direction:column;gap:8px}
   #lobby header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
   #lobby header h1{font-size:28px;line-height:1.05;font-weight:600;margin:0 auto 0 0;display:flex;align-items:center;gap:8px}
   #lobby .logo{width:30px;height:30px;flex:none}
   #lobby .badge{font-size:12px;font-weight:700;background:#0e2e47;color:#c6dbe6;border-radius:999px;padding:3px 9px}
   #lobby main{display:flex;flex-direction:column;gap:12px;padding-bottom:8px}
   #lobby .sub{margin:2px 0 0;color:#c6dbe6;font-size:16px}
   #lobby .note{margin:0;color:#c6dbe6;font-size:14.5px}
   #lobby .card{background:#0e2e47;border-radius:22px;padding:16px;display:flex;flex-direction:column;gap:10px}
   #lobby .card h2{margin:0;font-size:22px}
   #lobby .field{display:flex;flex-direction:column;gap:5px;font-weight:600}
   #lobby .field input,#lobby .join input{font:inherit;font-size:17px;min-height:52px;border-radius:16px;
    border:2px solid transparent;background:#fff6e2;color:#1d2b3a;padding:0 14px;width:100%;min-width:0}
   #lobby .join{display:flex;gap:8px}
   #lobby .join input{flex:1;text-transform:uppercase;letter-spacing:.06em;font-weight:700}
   #lobby button{font:inherit;cursor:pointer;border:0}
   #lobby .btn{white-space:nowrap;min-height:40px;padding:0 14px;border-radius:20px;background:#0e2e47;color:#fff8ea;font-size:14px}
   #lobby .btn.big{min-height:52px;border-radius:26px;font-size:17px;font-weight:600;width:100%}
   #lobby .btn.go{background:#c92743;color:#fff}
   #lobby .btn.soft{background:#e9dcc0;color:#1d2b3a}
   #lobby .btn:disabled{opacity:.45;cursor:not-allowed}
   #lobby .join .btn{width:auto;flex:none;padding:0 20px;background:#fff6e2;color:#1d2b3a}
   #lobby .tlabel{font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;opacity:.65;margin:6px 0 0}
   #lobby .seg{display:flex;background:#e9dcc0;border-radius:22px;padding:3px;gap:3px}
   #lobby .seg button{flex:1;min-width:0;min-height:52px;border-radius:20px;background:none;padding:6px 4px;
    font-size:15px;color:#1d2b3a;font-weight:600}
   #lobby .seg button b{display:block;font-size:16px}
   #lobby .seg button span{display:block;font-size:12.5px;font-weight:400;opacity:.75}
   #lobby .seg [aria-pressed=true]{background:#1d2b3a;color:#fff6e2}
   #lobby .err{margin:0;color:#ff8fa3;font-weight:600;min-height:0}
   #lobby .codebox{background:#fff6e2;color:#1d2b3a;border-radius:22px;padding:16px;text-align:center;
    display:flex;flex-direction:column;gap:6px;align-items:center}
   #lobby .codebox span{font-size:14px;opacity:.75}
   #lobby .codebox strong{font-size:38px;letter-spacing:.08em;line-height:1.1;overflow-wrap:anywhere}
   #lobby .slots{display:grid;grid-template-columns:1fr 1fr;gap:8px}
   #lobby .slot{background:#0e2e47;color:#fff8ea;border:0;border-bottom:6px solid var(--c);border-radius:18px;
    padding:14px 10px;display:flex;flex-direction:column;align-items:center;gap:2px;font:inherit;min-height:132px;min-width:0}
   #lobby .slot.mine{background:#fff6e2;color:#1d2b3a}
   #lobby .slot.free{opacity:.75;border:2px dashed #c6dbe6;border-bottom:6px solid var(--c)}
   #lobby .slot svg{width:52px;height:52px;display:block}
   #lobby .slot b{font-size:17px;overflow-wrap:anywhere}
   #lobby .slot>span{font-size:13.5px;opacity:.8}
   #lobby .tags{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin-top:4px}
   #lobby .tags em{font-style:normal;font-size:11.5px;font-weight:700;background:#143f5e;color:#fff8ea;
    border-radius:999px;padding:2px 8px;opacity:.85}
   #lobby .slot.mine .tags em{background:#e9dcc0;color:#1d2b3a}
   #lobby .tags em.ready{background:#27ae60;color:#fff;opacity:1}
   #lobby .take{font-size:12.5px;text-decoration:underline}
   @media(max-width:480px){#lobby header h1{font-size:22px}#lobby .codebox strong{font-size:32px}}
  </style>
  <svg class="scene" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="100" fill="#143f5e"/>
    <path d="M0 58Q20 46 42 57T100 50V100H0Z" fill="#1b5272"/>
    <path d="M0 74Q26 60 55 73T100 67V100H0Z" fill="#236680"/>
    <path d="M0 89Q30 79 62 88T100 84V100H0Z" fill="#17495f"/>
  </svg>
  <div class="app">
   <header><h1>
    <svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect x="3" y="3" width="58" height="58" rx="15" fill="#fff6e2"/>
     <circle cx="20" cy="20" r="7" fill="#e63946"/><circle cx="44" cy="20" r="7" fill="#27ae60"/>
     <circle cx="20" cy="44" r="7" fill="#f4b942"/><circle cx="44" cy="44" r="7" fill="#2f80ed"/>
     <path d="M24 34q8 7 16 0" fill="none" stroke="#1d2b3a" stroke-width="3" stroke-linecap="round"/></svg>
    Cycla <span class="badge" id="lobbybadge" hidden>en ligne</span></h1></header>
   <main id="lobbycard"></main>
  </div>`;
  document.body.append(overlay);
  const card = $('lobbycard');
  const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
  const saved = () => { try { return JSON.parse(localStorage.getItem('cycla-online')) } catch { return null } };
  const save = () => localStorage.setItem('cycla-online', JSON.stringify({ code, token, name: $('lname')?.value || '' }));

  let wantMode = 'standard', wantBots = true, pendingOpts = false;
  const face = c => `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="${c}" stroke="#1d2b3a" stroke-width="3"/><circle cx="23" cy="27" r="3.4" fill="#1d2b3a"/><circle cx="41" cy="27" r="3.4" fill="#1d2b3a"/><path d="M21 39q11 9 22 0" fill="none" stroke="#1d2b3a" stroke-width="3.4" stroke-linecap="round"/></svg>`;
  function home(err = '') {
    const s = saved();
    $('lobbybadge').hidden = true;
    card.innerHTML = `<p class="sub">Quatre joueurs, chacun sur son téléphone — ou tous sur le même.</p>
     <label class="field"><span>Ton prénom</span>
      <input id="lname" maxlength="24" value="${esc(s?.name || '')}" placeholder="Ex. Oussama"></label>
     <section class="card" aria-label="Jouer en ligne"><h2>En ligne</h2>
      <p class="tlabel">Mode de jeu</p>
      <div class="seg" role="group" aria-label="Mode de jeu">
       <button type="button" id="mstd" aria-pressed="${wantMode === 'standard'}"><b>Standard</b><span>Règles standards</span></button>
       <button type="button" id="mcap" aria-pressed="${wantMode === 'capture'}"><b>Capture</b><span>Capture obligatoire</span></button></div>
      <p class="tlabel">Places vides</p>
      <div class="seg" role="group" aria-label="Places vides">
       <button type="button" id="bbots" aria-pressed="${wantBots}"><b>Bots</b><span>Les bots complètent</span></button>
       <button type="button" id="bina" aria-pressed="${!wantBots}"><b>Inactives</b><span>Humains seulement</span></button></div>
      <button type="button" class="btn go big" id="create">Créer un salon</button>
      <div class="join"><input id="lcode" placeholder="CYCLA-4832" autocapitalize="characters" autocomplete="off">
       <button type="button" class="btn big" id="join">Rejoindre</button></div>
      ${s?.code ? `<button type="button" class="btn soft big" id="resume">Reprendre le salon ${esc(s.code)}</button>` : ''}
      ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}
     </section>
     <section class="card" aria-label="Jouer sur le même téléphone"><h2>Même téléphone</h2>
      <p class="note">Le Cycla habituel : joueurs sur le même écran et bots, hors ligne.</p>
      <button type="button" class="btn big" id="local" style="background:#fff6e2;color:#1d2b3a">Jouer ici</button>
     </section>`;
    const seg = (id, fn) => $(id).onclick = () => { fn(); home(err); };
    seg('mstd', () => wantMode = 'standard'); seg('mcap', () => wantMode = 'capture');
    seg('bbots', () => wantBots = true); seg('bina', () => wantBots = false);
    $('create').onclick = () => { pendingOpts = true; enter('/api/rooms', { name: $('lname').value }); };
    $('join').onclick = () => {
      const c = $('lcode').value.trim().toUpperCase();
      enter('/api/rooms/' + c + '/join', { name: $('lname').value });
    };
    if ($('resume')) $('resume').onclick = () => { code = s.code; token = s.token; connect(); };
    $('local').onclick = () => overlay.remove();
  }
  async function enter(path, body) {
    try {
      const r = await fetch(SERVEUR + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) return home(d.error || 'Erreur');
      code = d.code; token = d.token; me = d.seat; state = d.state; save(); connect();
    } catch { home('Connexion impossible'); }
  }
  function connect() {
    ws = new WebSocket(`wss://cycla-en-ligne.himou1517.workers.dev/ws?code=${code}&token=${token}`);
    ws.onmessage = e => onEvent(JSON.parse(e.data));
    ws.onclose = () => { if (O.active) setTimeout(connect, 1500); }; // reconnection, same token
    setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'ping' })), 25000);
  }
  const send = m => ws?.readyState === 1 && ws.send(JSON.stringify(m));
  O.sendRoll = (vx, vy, swipe) => send({ type: 'roll', gesture: { vx, vy, dist: swipe?.dist || 0 } });
  O.sendMove = k => send({ type: 'move', k });

  function lobby() {
    const host = state.seats[me]?.host;
    $('lobbybadge').hidden = false;
    if (pendingOpts && host) { pendingOpts = false;
      send({ type: 'options', mode: wantMode }); send({ type: 'options', fillBots: wantBots }); }
    const humans = state.seats.filter(Boolean);
    const allReady = humans.length >= 2 && humans.every(x => x.ready);
    card.innerHTML = `
     <div class="codebox"><span>Code du salon — partage-le aux autres joueurs</span>
      <strong>${esc(code)}</strong>
      <button type="button" class="btn soft" id="copycode">Copier le code</button></div>
     <div class="slots">${ORDER.map(i => {
       const x = state.seats[i];
       return `<button type="button" class="slot ${i === me ? 'mine' : ''} ${x ? '' : 'free'}" style="--c:${SEAT[i].c}" ${x ? '' : `data-seat="${i}"`}>
        ${face(SEAT[i].c)}<b>${x ? esc(x.name) : 'Place libre'}</b><span>${SEAT[i].name}</span>
        ${x ? `<span class="tags">${x.host ? '<em>Hôte</em>' : ''}${i === me ? '<em>Toi</em>' : ''}
          <em class="${x.ready ? 'ready' : ''}">${x.ready ? 'Prêt ✓' : 'Pas prêt'}</em></span>`
            : '<span class="take">Toucher pour prendre</span>'}</button>`;
     }).join('')}</div>
     ${host ? `<p class="tlabel">Mode de jeu</p>
      <div class="seg" role="group" aria-label="Mode de jeu">
       <button type="button" data-mode="standard" aria-pressed="${state.mode === 'standard'}"><b>Standard</b><span>Règles standards</span></button>
       <button type="button" data-mode="capture" aria-pressed="${state.mode === 'capture'}"><b>Capture</b><span>Capture obligatoire</span></button></div>
      <p class="tlabel">Places vides</p>
      <div class="seg" role="group" aria-label="Places vides">
       <button type="button" data-bots="1" aria-pressed="${!!state.fillBots}"><b>Bots</b><span>Les bots complètent</span></button>
       <button type="button" data-bots="0" aria-pressed="${!state.fillBots}"><b>Inactives</b><span>Humains seulement</span></button></div>`
     : `<p class="note">Mode ${state.mode === 'capture' ? 'Capture — capture obligatoire' : 'Standard'} · places vides : ${state.fillBots ? 'bots' : 'inactives'} (réglé par l’hôte)</p>`}
     <button type="button" class="btn big ${state.seats[me]?.ready ? 'soft' : 'go'}" id="ready">${state.seats[me]?.ready ? 'Je ne suis plus prêt' : 'Prêt !'}</button>
     ${host ? `<button type="button" class="btn go big" id="start">${humans.length < 2 ? 'En attente d’un 2e joueur…' : allReady ? 'Démarrer la partie' : 'En attente que tout le monde soit prêt…'}</button>`
            : '<p class="note">L’hôte démarrera quand tout le monde sera prêt.</p>'}
     <p class="err" id="lerr"></p>`;
    card.querySelectorAll('[data-seat]').forEach(b => b.onclick = () => send({ type: 'seat', seat: +b.dataset.seat }));
    $('copycode').onclick = e => navigator.clipboard?.writeText(code).then(() => {
      e.target.textContent = 'Copié !'; setTimeout(() => e.target.textContent = 'Copier le code', 1800); }).catch(() => {});
    $('ready').onclick = () => send({ type: 'ready', ready: !state.seats[me]?.ready });
    if (host) {
      $('start').onclick = () => send({ type: 'start' });
      card.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => send({ type: 'options', mode: b.dataset.mode }));
      card.querySelectorAll('[data-bots]').forEach(b => b.onclick = () => send({ type: 'options', fillBots: b.dataset.bots === '1' }));
    }
  }

  // --- event queue: replay roll/move animations in order, snap to server state
  function onEvent(e) {
    if (e.type === 'pong') return;
    if (e.type === 'error') { const el = $('lerr'); if (el) el.textContent = e.error; return; }
    if (e.type === 'seat') { me = e.seat; O.me = me; return; }
    if (e.state) state = e.state;
    if (e.type === 'sync') { me = e.you; O.me = me; if (state.phase === 'lobby') lobby(); else startGame(); return; }
    if (e.type === 'lobby') { if (state.phase === 'lobby') lobby(); return; }
    queue.push(e); pump();
  }
  function startGame() {
    O.active = true; O.me = me; overlay.remove();
    const g = structuredClone(state.game);
    window.__cycla.begin(g.kind, g, g.mode);
  }
  function pump() {
    if (busy || !queue.length) return;
    const e = queue.shift(); busy = true;
    const done = () => { busy = false; pump(); };
    const C = window.__cycla;
    if (e.type === 'start') { startGame(); return done(); }
    if (e.type === 'roll') {
      if (e.player === me) { window.__dieRetarget?.(e.val); return done(); } // my die already flying
      C.syncGame(e.state.game); C.remoteRoll(e.val, e.gesture, done); return;
    }
    if (e.type === 'move') { C.remoteMove(e, done); return; }
    if (e.type === 'turn') { C.syncGame(e.state.game); C.turn(); return done(); }
    if (e.type === 'over') { C.syncGame(e.state.game); C.finish(e.rank); return done(); }
    done();
  }
  O.onLocalDone = () => {}; // local animation completion hook (queue is server-paced)
  home();
})();
