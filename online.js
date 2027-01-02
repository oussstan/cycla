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
   #lobby{position:fixed;inset:0;z-index:900;background:linear-gradient(180deg,#143f5e,#0e2e47);color:#fff6e2;
    display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,sans-serif;overflow:auto}
   #lobby .card{width:min(430px,100%);background:rgba(255,246,226,.08);border:1px solid rgba(255,246,226,.25);
    border-radius:20px;padding:20px}
   #lobby h1{margin:0 0 4px;font-size:28px} #lobby p{opacity:.85;margin:6px 0 14px}
   #lobby input,#lobby select{width:100%;padding:12px;border-radius:12px;border:0;margin:6px 0;font-size:16px;box-sizing:border-box}
   #lobby button{padding:12px 16px;border-radius:12px;border:0;font-size:16px;font-weight:700;cursor:pointer}
   #lobby .go{background:#f4b942;color:#1d2b3a;width:100%;margin:6px 0}
   #lobby .ghost{background:rgba(255,246,226,.15);color:#fff6e2;width:100%;margin:6px 0}
   #lobby .code{font-size:30px;font-weight:800;letter-spacing:2px;text-align:center;margin:10px 0}
   #lobby .seats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}
   #lobby .seat{border:2px solid var(--c);border-radius:14px;padding:10px;min-height:64px;background:rgba(0,0,0,.18)}
   #lobby .seat b{color:var(--c)} #lobby .seat button{padding:6px 10px;font-size:14px;margin-top:6px}
   #lobby .err{color:#ffb3ab;min-height:20px} #lobby .row{display:flex;gap:8px} #lobby .row>*{flex:1}
   #lobby label{font-size:14px;opacity:.9}
  </style>
  <div class="card" id="lobbycard"></div>`;
  document.body.append(overlay);
  const card = $('lobbycard');
  const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
  const saved = () => { try { return JSON.parse(localStorage.getItem('cycla-online')) } catch { return null } };
  const save = () => localStorage.setItem('cycla-online', JSON.stringify({ code, token, name: $('lname')?.value || '' }));

  function home(err = '') {
    const s = saved();
    card.innerHTML = `<h1>Cycla en ligne</h1><p>Créez un salon, partagez le code, jouez chacun depuis votre téléphone.</p>
     <label>Votre prénom</label><input id="lname" maxlength="24" value="${esc(s?.name || '')}" placeholder="Prénom">
     <button class="go" id="create">Créer un salon</button>
     <div class="row"><input id="lcode" placeholder="CYCLA-1234" style="text-transform:uppercase"><button class="ghost" id="join">Rejoindre</button></div>
     ${s?.code ? `<button class="ghost" id="resume">Reprendre le salon ${esc(s.code)}</button>` : ''}
     <button class="ghost" id="local">Jouer sur ce téléphone (bots)</button>
     <p class="err">${esc(err)}</p>`;
    $('create').onclick = () => enter('/api/rooms', { name: $('lname').value });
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
    card.innerHTML = `<h1>Salon</h1><div class="code">${esc(code)}</div>
     <p>Partagez ce code. La couleur appartient à la place : changer de place, c'est prendre sa couleur.</p>
     <div class="seats">${ORDER.map(i => {
       const s = state.seats[i];
       return `<div class="seat" style="--c:${SEAT[i].c}"><b>${SEAT[i].name}</b> · ${SEAT[i].corner}<br>
        ${s ? esc(s.name) + (s.host ? ' (hôte)' : '') + (s.ready ? ' ✓ prêt' : '') + (i === me ? ' — vous' : '')
            : 'Libre<br><button data-seat="' + i + '">Prendre cette place</button>'}</div>`;
     }).join('')}</div>
     ${host ? `<label>Mode</label><select id="lmode">
        <option value="standard" ${state.mode === 'standard' ? 'selected' : ''}>Standard — règles standards</option>
        <option value="capture" ${state.mode === 'capture' ? 'selected' : ''}>Capture — capture obligatoire</option></select>
       <label><input type="checkbox" id="lbots" ${state.fillBots ? 'checked' : ''} style="width:auto"> Les bots complètent les places vides</label>` : ''}
     <button class="go" id="ready">${state.seats[me]?.ready ? 'Pas prêt' : 'Prêt'}</button>
     ${host ? '<button class="go" id="start">Démarrer la partie</button>' : '<p>En attente de l’hôte…</p>'}
     <p class="err" id="lerr"></p>`;
    card.querySelectorAll('[data-seat]').forEach(b => b.onclick = () => send({ type: 'seat', seat: +b.dataset.seat }));
    $('ready').onclick = () => send({ type: 'ready', ready: !state.seats[me]?.ready });
    if (host) {
      $('start').onclick = () => send({ type: 'start' });
      $('lmode').onchange = e => send({ type: 'options', mode: e.target.value });
      $('lbots').onchange = e => send({ type: 'options', fillBots: e.target.checked });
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
