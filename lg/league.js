// ======================================================================
// 포켓페이퍼 리그전 (pokepaperlg) — 방 만들기 · 무작위 대진 · 관전 · 우승 모션
// 이 코드는 build.js 가 포켓페이퍼 ui.html 안(같은 클로저)에 끼워 넣음 → save, B, joinRoom, roomLink, enterBattle 등을 그대로 씀
// 서버: 같은 Supabase, Realtime broadcast 채널 'pplg-<방번호>' 만 씀 (표 없음). 주최자 브라우저가 대진표의 주인.
// ======================================================================
var LG = (function () {
  const PRESET = ['zygarde', 'palkia', 'kyogre_primal'], LV = 20, ENH = 5, MAXP = 32;
  const st = { view: 'home', role: null, code: '', name: '', ch: null, ready: false, s: null, heard: 0, w: null, cur: null, done: {}, reported: {}, champShown: '', beat: null };
  let T = null;   // 주최자만: 대회 상태 { code, status, players:[{id,name,seen}], watchers:[{id,name,seen}], rounds:[[{a,b,w,room,att}]], round, champ }
  const nameOf = id => { const s = st.s || T; const p = s && s.players.find(x => x.id === id); return p ? p.name : '???'; };

  function presetTeam() {
    return PRESET.map(id => { const m = PP.makeMon(id, LV); m.enh = ENH; try { PP.recalc(m); } catch (e) {} m.hp = m.maxHp; return m; });
  }
  function makeSave(name) {
    const mons = presetTeam();
    return { name, coins: 0, mons, team: mons.map(m => m.uid), bag: {}, rankPts: 0, wins: 0, losses: 0, pid: 'lg', owner: null, v: 1 };
  }
  const presetHtml = size => `<div class="lg-preset">${PRESET.map(id => `<div>${PP.art(id, { size })}<div>${esc(sp(id).name)}</div></div>`).join('')}</div>`;

  // ---------------- 채널 ----------------
  function connect(code, onMsg) {
    if (st.ch) { try { sb.removeChannel(st.ch); } catch (e) {} }
    st.ready = false;
    const ch = sb.channel('pplg-' + code, { config: { broadcast: { self: false, ack: false } } });
    st.ch = ch;
    ch.on('broadcast', { event: 'm' }, ({ payload }) => { if (payload && payload.from !== CLIENT_ID) onMsg(payload); });
    ch.subscribe(s => { if (st.ch !== ch) return; st.ready = s === 'SUBSCRIBED'; if (st.ready) tick(); });
  }
  function send(m) { if (!st.ch || !st.ready) return; m.from = CLIENT_ID; try { const r = st.ch.send({ type: 'broadcast', event: 'm', payload: m }); if (r && r.catch) r.catch(() => {}); } catch (e) {} }

  // ---------------- 주최자 (대진표 주인) ----------------
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const roomId = () => T.code + Math.random().toString(36).slice(2, 8);
  function mkRound(ids) {
    ids = shuffle(ids); const ms = [];
    for (let i = 0; i < ids.length; i += 2) { const a = ids[i], b = ids[i + 1] || null; ms.push({ a, b, w: b ? null : a, room: roomId(), att: 0 }); }
    return ms;
  }
  function advance() {
    const r = T.rounds[T.round]; if (!r || r.some(m => !m.w)) return;
    const win = r.map(m => m.w);
    if (win.length === 1) { T.status = 'done'; T.champ = win[0]; snd('levelup'); }
    else { T.rounds.push(mkRound(win)); T.round++; }
  }
  function hostMsg(m) {
    if (!T) return;
    const now = Date.now();
    if (m.t === 'join') {
      const name = cleanText(m.name).slice(0, 12) || '트레이너';
      if (m.role === 'play' && !T.kicked.includes(m.from)) {
        let p = T.players.find(x => x.id === m.from);
        if (p) p.seen = now;
        else if (T.status === 'lobby' && T.players.length < MAXP) {
          let nm = name, k = 2; while (T.players.some(x => x.name === nm)) nm = name + k++;
          T.players.push({ id: m.from, name: nm, seen: now }); hostPush();
        } else if (!T.watchers.find(x => x.id === m.from)) { T.watchers.push({ id: m.from, name, seen: now, late: 1 }); hostPush(); }
      } else {
        let w = T.watchers.find(x => x.id === m.from);
        if (w) w.seen = now; else { T.watchers.push({ id: m.from, name, seen: now }); hostPush(); }
      }
    } else if (m.t === 'leave') {
      if (T.status === 'lobby') T.players = T.players.filter(x => x.id !== m.from);
      T.watchers = T.watchers.filter(x => x.id !== m.from); hostPush();
    } else if (m.t === 'result') {
      const [ri, mi] = String(m.key).split('-').map(Number);
      const mt = T.rounds[ri] && T.rounds[ri][mi];
      if (!mt || mt.w || mt.att !== m.att || (m.from !== mt.a && m.from !== mt.b) || (m.winner !== mt.a && m.winner !== mt.b)) return;
      mt.w = m.winner; advance(); hostPush();
    }
  }
  function hostPush() { if (!T) return; const s = JSON.parse(JSON.stringify(T)); st.s = s; send({ t: 'state', s }); render(); }
  function hostSet(ri, mi, who) {   // 주최자가 직접 승자 정하기 / 재경기
    const mt = T.rounds[ri] && T.rounds[ri][mi]; if (!mt || T.round !== ri) return;
    if (who === 'redo') { mt.w = null; mt.att++; mt.room = roomId(); }
    else { mt.w = who; advance(); }
    hostPush();
  }

  // ---------------- 참가자 / 관전자 ----------------
  function onMsg(m) {
    if (st.role === 'host') return hostMsg(m);
    if (m.t !== 'state' || !m.s || m.s.code !== st.code) return;
    st.s = m.s; st.heard = Date.now();
    if (st.role === 'play' && m.s.kicked && m.s.kicked.includes(CLIENT_ID)) { st.role = 'watch'; toast('주최자가 참가자 명단에서 뺐어요. 관전만 할 수 있어요'); }
    checkMyMatch();
    if (current === 'lg') render();
    if (st.s.status === 'done') champ();
  }
  function myMatch() {
    const s = st.s; if (!s || s.status !== 'running') return null;
    const r = s.rounds[s.round] || []; const i = r.findIndex(m => m.a === CLIENT_ID || m.b === CLIENT_ID);
    return i < 0 ? null : { m: r[i], key: s.round + '-' + i };
  }
  const inBattle = () => B && !B.finished && !B.dead && B.mode === 'tourney' && !B.watch;
  function checkMyMatch() {
    if (st.role !== 'play') return;
    const mm = myMatch(); if (!mm) return;
    const k = mm.key + '@' + mm.m.att;
    if (mm.m.w) { delete st.reported[k]; return; }
    if (st.reported[k]) { send(st.reported[k]); return; }   // 결과가 아직 반영 안 됐으면 다시 보냄
    if (!mm.m.b || st.done[k]) return;
    if (inBattle() || MM.net) return;
    if (st.w) stopWatch(true);
    st.cur = { key: mm.key, att: mm.m.att, opp: mm.m.a === CLIENT_ID ? mm.m.b : mm.m.a };
    MM.mode = 'tourney'; MM.on = false;
    toast(`⚔ ${nameOf(st.cur.opp)} 님과 경기 시작!`); snd('switch');
    joinRoom(mm.m.room + '-' + mm.m.att, mm.m.a === CLIENT_ID, st.cur.opp);
  }
  function finish(ctx, r) {
    const cur = st.cur; st.cur = null;
    const win = r.winner === ctx.me, lose = r.winner === 1 - ctx.me;
    if (cur) {
      const k = cur.key + '@' + cur.att; st.done[k] = true;
      if (win || lose) {
        const msg = { t: 'result', key: cur.key, att: cur.att, winner: win ? CLIENT_ID : cur.opp };
        st.reported[k] = msg; send(msg); setTimeout(() => send(msg), 600);
      }
    }
    B = null;
    const oppName = cur ? nameOf(cur.opp) : '상대';
    $('res-box').innerHTML = fixJosa(`<div class="lg-winbox">
      <div class="lg-stamp ${win ? '' : 'lose'}">${win ? '승리!' : lose ? '패배…' : '무승부'}</div>
      ${r.note ? `<p class="jua center">${esc(r.note)}</p>` : ''}
      <p class="jua" style="font-size:20px">vs ${esc(oppName)}</p>
      ${win ? `<div class="lg-mons">${PRESET.map(id => `<div>${PP.art(id, { size: 120 })}</div>`).join('')}</div><p class="jua" style="font-size:22px">이겼어요! 대진표에서 다음 경기를 기다려요</p>` : lose ? '<p class="jua">아쉽지만 여기까지! 남은 경기를 관전할 수 있어요.</p>' : '<p class="jua">주최자가 결과를 정해 줄 거예요.</p>'}
      ${!win && !lose ? '' : ''}
      <button class="btn green" id="lg-res-ok" style="font-size:22px;margin-top:8px">대진표 보기</button></div>`);
    show('result');
    if (win) { SFX.win(); confetti(70); } else SFX.lose();
    $('lg-res-ok').onclick = () => home();
  }

  // ---------------- 관전 ----------------
  function watch(m, label) {
    stopWatch(true);
    const w = { room: m.room + '-' + m.att, last: -1, heard: 0, chain: Promise.resolve(), ctx: null, label };
    st.w = w;
    w.link = roomLink(w.room, msg => onWatch(w, msg));
    w.ping = setInterval(() => { if (Date.now() - w.heard > 5000) w.link.send({ t: 'ping', seq: -1 }); }, 2000);
    w.link.send({ t: 'ping', seq: -1 });
    toast('관전 연결 중… (경기가 시작되면 보여요)');
  }
  function onWatch(w, m) {
    if ((m.t !== 'start' && m.t !== 'step') || !m.battle) return;
    w.heard = Date.now();
    w.chain = w.chain.then(async () => {
      if (st.w !== w || m.seq <= w.last) return;
      if (!w.ctx || w.ctx.dead || B !== w.ctx) {
        w.ctx = { battle: m.battle, me: 0, kind: 'watch', mode: 'tourney', online: false, timer: 0, watch: true };
        w.last = m.seq; enterBattle(w.ctx);
        $('bt-mode').innerHTML = `👁 관전 · ${esc(w.label)}`;
        $('lg-watch-exit').style.display = '';
        await say('관전 중이에요!', 400);
      } else if (m.t === 'step' && m.seq === w.last + 1) {
        w.last = m.seq; w.ctx.battle = m.battle;
        try { await playEvents(m.events || []); } catch (e) { if (!(e instanceof Abort)) console.warn(e); }
        syncView();
      } else { w.last = m.seq; w.ctx.battle = m.battle; syncView(); }
      if (m.battle.over && st.w === w) {
        const wn = m.battle.winner, nm = wn == null ? null : m.battle.sides[wn].name;
        $('tbox').textContent = nm ? `🏆 ${nm} 승리!` : '경기 끝!';
        if (nm) confetti(40);
      }
    }).catch(() => {});
  }
  function stopWatch(silent) {
    const w = st.w; if (!w) return; st.w = null;
    clearInterval(w.ping); try { w.link.close(); } catch (e) {}
    if (w.ctx && B === w.ctx) { abortBattle(w.ctx, 'watch'); B = null; }
    $('lg-watch-exit').style.display = 'none';
    if (!silent) home();
  }

  // ---------------- 우승 모션 ----------------
  function confetti(n) {
    const cols = ['#ff6b6b', '#ffd93b', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f43'];
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i'); d.className = 'lg-conf';
      d.style.left = Math.random() * 100 + 'vw'; d.style.background = cols[i % cols.length];
      d.style.setProperty('--dx', (Math.random() * 200 - 100) + 'px'); d.style.setProperty('--rot', (Math.random() * 1080 - 540) + 'deg');
      d.style.animationDuration = (2.2 + Math.random() * 2.2) + 's'; d.style.animationDelay = (Math.random() * .8) + 's';
      document.body.appendChild(d); setTimeout(() => d.remove(), 5500);
    }
  }
  const TROPHY = `<svg viewBox="0 0 120 130"><g stroke="#2b2622" stroke-width="4" stroke-linejoin="round">
    <path d="M22 18 C2 18 4 52 30 56" fill="none"/><path d="M98 18 C118 18 116 52 90 56" fill="none"/>
    <path d="M24 10 H96 C96 60 80 74 60 76 C40 74 24 60 24 10 Z" fill="#ffd23f"/>
    <path d="M36 18 C36 46 44 60 56 66" fill="none" stroke="#fff6c2" stroke-width="5" opacity=".8"/>
    <rect x="52" y="76" width="16" height="20" fill="#e8b020"/><rect x="34" y="96" width="52" height="14" rx="3" fill="#ffd23f"/>
    <rect x="26" y="110" width="68" height="14" rx="3" fill="#8a5a2b"/></g>
    <text x="60" y="50" text-anchor="middle" font-family="Jua" font-size="26" fill="#2b2622">1</text></svg>`;
  function champ() {
    const s = st.s; if (!s || s.status !== 'done' || !s.champ) return;
    const key = s.code + ':' + s.champ; if (st.champShown === key) return; st.champShown = key;
    const me = s.champ === CLIENT_ID;
    const box = $('lg-champ');
    box.innerHTML = `<div class="rays"></div><div class="in">
      <div class="trophy">${TROPHY}</div>
      <div class="ttl">${me ? '내가 우승!!' : '리그전 우승!'}</div>
      <div class="nm">👑 ${esc(nameOf(s.champ))}</div>
      <div class="lg-mons">${PRESET.map(id => `<div>${PP.art(id, { size: 130 })}</div>`).join('')}</div>
      <button class="btn yellow" id="lg-champ-x" style="font-size:22px">대진표 보기</button></div>`;
    box.classList.add('on');
    SFX.win(); setTimeout(() => snd('levelup'), 700);
    confetti(120); setTimeout(() => confetti(80), 1600); setTimeout(() => confetti(60), 3200);
    $('lg-champ-x').onclick = () => { box.classList.remove('on'); box.innerHTML = ''; };
  }

  // ---------------- 화면 ----------------
  function roundName(i, total) { const left = total - i; return left === 1 ? '결승' : left === 2 ? '준결승' : `${i + 1}라운드`; }
  function bracketHtml(s) {
    if (!s.rounds.length) return '<p class="muted center">대회가 시작되면 대진표가 나와요</p>';
    let total = s.rounds.length, n = s.rounds[s.rounds.length - 1].length; while (n > 1) { n = Math.ceil(n / 2); total++; }
    return `<div class="lg-bracket">${s.rounds.map((r, ri) => `<div class="lg-round"><h4>${roundName(ri, total)}</h4>${r.map((m, mi) => {
      const live = !m.w && m.b && ri === s.round && s.status === 'running';
      const side = id => !id ? '<div class="lg-side l">부전승</div>' : `<div class="lg-side ${m.w ? (m.w === id ? 'w' : 'l') : ''} ${id === CLIENT_ID ? 'me' : ''}">${esc(nameOf(id))}</div>`;
      const btns = [];
      if (live) btns.push(`<button data-watch="${ri}-${mi}">👁 관전</button>`);
      if (st.role === 'host' && ri === s.round && m.b && s.status === 'running') {
        btns.push(`<button class="w" data-set="${ri}-${mi}-a">${esc(nameOf(m.a))} 승</button>`, `<button class="w" data-set="${ri}-${mi}-b">${esc(nameOf(m.b))} 승</button>`, `<button data-set="${ri}-${mi}-redo">↺ 재경기</button>`);
      }
      return `<div class="lg-match ${live ? 'live' : ''}">${side(m.a)}${side(m.b)}${btns.length ? `<div class="lg-mbtn">${btns.join('')}</div>` : ''}</div>`;
    }).join('')}</div>`).join('')}</div>`;
  }
  function banner(s) {
    if (st.role === 'host') {
      if (s.status === 'lobby') return `<div class="lg-banner wait">👑 주최자 · 관전자 — 참가자가 다 들어오면 시작!</div>`;
      if (s.status === 'running') return `<div class="lg-banner wait">👑 대회 진행 중 · LIVE 경기를 눌러 관전하세요</div>`;
      return `<div class="lg-banner win">🏆 우승: ${esc(nameOf(s.champ))}</div>`;
    }
    if (s.status === 'done') return `<div class="lg-banner win">🏆 우승: ${esc(nameOf(s.champ))}${s.champ === CLIENT_ID ? ' (나!)' : ''}</div>`;
    if (st.role === 'watch') return `<div class="lg-banner wait">👁 관전 중 — LIVE 경기를 눌러 볼 수 있어요</div>`;
    if (s.status === 'lobby') return `<div class="lg-banner wait">⏳ 주최자가 시작하기를 기다리는 중…</div>`;
    const mm = myMatch();
    if (!mm) return `<div class="lg-banner out">탈락했어요 — 남은 경기를 관전해 보세요</div>`;
    if (!mm.m.b) return `<div class="lg-banner win">부전승! 다음 라운드를 기다려요</div>`;
    if (mm.m.w) return mm.m.w === CLIENT_ID ? `<div class="lg-banner win">이겼어요! 다른 경기가 끝나면 다음 라운드</div>` : `<div class="lg-banner out">탈락했어요 — 남은 경기를 관전해 보세요</div>`;
    return `<div class="lg-banner go">⚔ 내 경기: vs ${esc(nameOf(mm.m.a === CLIENT_ID ? mm.m.b : mm.m.a))} — 연결 중…</div>`;
  }
  function render() {
    const root = $('lg-root'); if (!root) return;
    if (st.view === 'home') {
      root.innerHTML = `<div class="lg-wrap"><div class="lg-logo"><div class="logo">포켓<span>페이퍼</span></div><div class="sub">🏆 리그전</div></div>
        <div class="card lined tape lg-form">
          <h3 style="margin:0">모든 참가자가 같은 팀으로 겨뤄요</h3>
          ${presetHtml(90)}
          <p class="small center" style="margin:0">지가르데 · 펄기아 · 원시가이오가 — 모두 <b>Lv${LV} · +${ENH}강</b></p>
          <label class="jua" for="lg-nm">닉네임</label>
          <input class="input" id="lg-nm" maxlength="12" placeholder="1~12자" value="${esc(st.name)}">
          <button class="btn yellow" id="lg-host" style="font-size:22px">👑 방 만들기 (주최 · 관전)</button>
          <div class="row" style="align-items:center"><input class="input" id="lg-cd" inputmode="numeric" maxlength="4" placeholder="방 번호 4자리" style="flex:1;font-size:22px;text-align:center" value="${esc(st.code)}"></div>
          <div class="row"><button class="btn green" id="lg-join" style="flex:1;font-size:20px">⚔ 참가하기</button><button class="btn blue" id="lg-watch" style="flex:1;font-size:20px">👁 관전하기</button></div>
          <p class="small muted">방을 만든 사람은 주최자 겸 관전자예요. 참가자를 모은 뒤 "대회 시작"을 누르면 대진이 <b>무작위</b>로 정해져요. 주최자 창을 닫으면 대회가 끝나요.</p>
          <div class="err" id="lg-err"></div></div></div>`;
      const nm = () => cleanText($('lg-nm').value).slice(0, 12);
      const err = t => { $('lg-err').textContent = t; };
      $('lg-host').onclick = () => { if (!nm()) return err('닉네임을 적어 주세요'); if (!sb) return err('서버에 연결할 수 없어요'); snd('click'); startHost(nm()); };
      $('lg-join').onclick = () => { const c = $('lg-cd').value.trim(); if (!nm()) return err('닉네임을 적어 주세요'); if (!/^\d{4}$/.test(c)) return err('방 번호 4자리를 적어 주세요'); if (!sb) return err('서버에 연결할 수 없어요'); snd('click'); enter(c, nm(), 'play'); };
      $('lg-watch').onclick = () => { const c = $('lg-cd').value.trim(); if (!/^\d{4}$/.test(c)) return err('방 번호 4자리를 적어 주세요'); if (!sb) return err('서버에 연결할 수 없어요'); snd('click'); enter(c, nm() || '관전자', 'watch'); };
      return;
    }
    const s = st.s;
    if (!s) { root.innerHTML = `<div class="lg-wrap"><div class="card lined center"><h3>방 ${esc(st.code)}에 연결 중…</h3><p class="muted">주최자의 방을 찾고 있어요. 번호가 맞는지 확인해 주세요.</p><button class="btn" id="lg-back">← 처음으로</button></div></div>`; $('lg-back').onclick = leave; return; }
    const pl = s.players, isHost = st.role === 'host';
    const outIds = new Set(); s.rounds.forEach(r => r.forEach(m => { if (m.w) { if (m.a !== m.w) outIds.add(m.a); if (m.b && m.b !== m.w) outIds.add(m.b); } }));
    root.innerHTML = `<div class="lg-wrap">
      <div class="row" style="align-items:center;gap:10px;flex-wrap:wrap"><button class="btn small" id="lg-back">← 나가기</button><div class="spacer"></div><span class="jua">방 번호</span><span class="lg-code">${esc(s.code)}</span></div>
      ${banner(s)}
      <div class="lg-cols">
        <div class="card lined"><h3 style="margin-top:0">참가자 ${pl.length}명</h3>
          ${pl.map(p => `<div class="lg-pl ${p.id === CLIENT_ID ? 'me' : ''} ${outIds.has(p.id) ? 'out' : ''}">⚔ ${esc(p.name)}${isHost && s.status === 'lobby' ? `<button class="x" data-kick="${p.id}">빼기</button>` : ''}</div>`).join('') || '<p class="muted">아직 아무도 없어요</p>'}
          <h3>관전자 ${s.watchers.length + 1}명</h3>
          <div class="lg-pl">👑 ${esc(s.hostName)} (주최)</div>
          ${s.watchers.map(w => `<div class="lg-pl ${w.id === CLIENT_ID ? 'me' : ''}">👁 ${esc(w.name)}</div>`).join('')}
          ${isHost && s.status === 'lobby' ? `<button class="btn red" id="lg-start" style="width:100%;margin-top:10px;font-size:22px" ${pl.length < 2 ? 'disabled' : ''}>🎲 대회 시작 (무작위 대진)</button>` : ''}
          ${isHost && s.status === 'done' ? `<button class="btn yellow" id="lg-again" style="width:100%;margin-top:10px">↺ 같은 사람들로 다시 하기</button>` : ''}
        </div>
        <div class="card lined"><h3 style="margin-top:0">대진표</h3>${bracketHtml(s)}</div>
      </div></div>`;
    $('lg-back').onclick = async () => { if (await confirmBox(isHost ? '나가면 대회가 끝나요. 나갈까요?' : '대회에서 나갈까요?', '나가기')) leave(); };
    root.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => { T.players = T.players.filter(p => p.id !== b.dataset.kick); T.kicked.push(b.dataset.kick); hostPush(); });
    const sb_ = $('lg-start'); if (sb_) sb_.onclick = () => { if (T.players.length < 2) return; T.status = 'running'; T.rounds = [mkRound(T.players.map(p => p.id))]; T.round = 0; advance(); snd('stamp'); hostPush(); };
    const ag = $('lg-again'); if (ag) ag.onclick = () => { T.status = 'lobby'; T.rounds = []; T.round = 0; T.champ = null; st.champShown = ''; hostPush(); };
    root.querySelectorAll('[data-watch]').forEach(b => b.onclick = () => { const [ri, mi] = b.dataset.watch.split('-').map(Number); const m = s.rounds[ri][mi]; snd('click'); watch(m, `${nameOf(m.a)} vs ${nameOf(m.b)}`); });
    root.querySelectorAll('[data-set]').forEach(b => b.onclick = async () => {
      const [ri, mi, who] = b.dataset.set.split('-'); const m = T.rounds[+ri][+mi];
      const id = who === 'a' ? m.a : who === 'b' ? m.b : 'redo';
      if (await confirmBox(id === 'redo' ? '이 경기를 처음부터 다시 할까요?' : `${esc(nameOf(id))} 승리로 정할까요?`, '정하기')) hostSet(+ri, +mi, id);
    });
  }

  // ---------------- 흐름 ----------------
  function startHost(name) {
    st.role = 'host'; st.name = name; st.code = String(1000 + Math.floor(Math.random() * 9000)); st.view = 'room';
    T = { code: st.code, hostName: name, status: 'lobby', players: [], watchers: [], kicked: [], rounds: [], round: 0, champ: null };
    st.s = JSON.parse(JSON.stringify(T));
    save = makeSave(name);
    connect(st.code, onMsg); show('lg'); render();
  }
  function enter(code, name, role) {
    st.role = role; st.name = name; st.code = code; st.view = 'room'; st.s = null; st.heard = 0; st.done = {}; st.reported = {};
    save = makeSave(name);
    connect(code, onMsg); show('lg'); render();
  }
  function leave() {
    if (st.role && st.role !== 'host') send({ t: 'leave' });
    stopWatch(true);
    if (MM.net) MM.net.close(true);
    if (st.ch) { const ch = st.ch; st.ch = null; setTimeout(() => { try { sb.removeChannel(ch); } catch (e) {} }, 400); }
    T = null; st.s = null; st.role = null; st.view = 'home'; home();
  }
  function tick() {
    if (!st.ch || !st.ready) return;
    if (st.role === 'host' && T) {
      const now = Date.now();
      if (T.status === 'lobby') { const n = T.players.length; T.players = T.players.filter(p => now - p.seen < 15000); if (T.players.length !== n) return hostPush(); }
      T.watchers = T.watchers.filter(w => now - w.seen < 15000);
      hostPush();
    } else if (st.role) {
      send({ t: 'join', role: st.role, name: st.name });
      if (st.s && Date.now() - st.heard > 15000 && current === 'lg') { $('lg-root').querySelector('.lg-banner') && ($('lg-root').querySelector('.lg-banner').textContent = '⚠ 주최자와 연결이 끊긴 것 같아요…'); }
      checkMyMatch();
    }
  }
  function home() {
    if (st.w) return stopWatch(true), home();
    show('lg'); render();
    if (st.s && st.s.status === 'done') champ();
  }
  function boot() {
    document.body.classList.add('lgmode');
    $('lg-watch-exit').onclick = () => stopWatch(false);
    window.addEventListener('beforeunload', e => { if (st.role === 'host' && T && T.status === 'running') { e.preventDefault(); e.returnValue = ''; } if (st.role && st.role !== 'host') send({ t: 'leave' }); });
    st.beat = setInterval(tick, 2500);
    try { const q = new URLSearchParams(location.search); if (/^\d{4}$/.test(q.get('room') || '')) st.code = q.get('room'); } catch (e) {}
    st.view = 'home'; show('lg'); render();
  }
  return { boot, home, finish };
})();
