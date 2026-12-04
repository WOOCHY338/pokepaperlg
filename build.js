// 포켓페이퍼 리그전 빌드: src/(포켓페이퍼 원본 복사본) + lg/(리그전 층) → index.html 한 파일
//   node sync.js   ← ../pokepaper/src 에서 최신 게임 파일 복사
//   node build.js
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'src'), LGD = path.join(__dirname, 'lg');
const rd = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
let html = rd(path.join(SRC, 'ui.html'));
const rep = (a, b) => { if (!html.includes(a)) throw new Error('리그전 연결 지점 없음: ' + a.slice(0, 70)); html = html.replace(a, () => b); };

// ---- 게임 코드에 리그전 고리 걸기 (LG 가 있으면 리그전 흐름으로) ----
rep('function persist() {\n  if (!save) return;', 'function persist() {\n  if (!save || LG) return;');
rep("function goMain() {\n  if (!save) return show('auth');", "function goMain() {\n  if (LG) return LG.home();\n  if (!save) return show('auth');");
rep("  if (ctx.cleanup) try { ctx.cleanup(); } catch (e) {}\n  const me = ctx.me, b = ctx.battle;", "  if (ctx.cleanup) try { ctx.cleanup(); } catch (e) {}\n  if (LG && ctx.mode === 'tourney') return LG.finish(ctx, r);\n  const me = ctx.me, b = ctx.battle;");
rep("league: '포켓리그' })[ctx.mode]", "league: '포켓리그', tourney: '🏆 리그전' })[ctx.mode]");
rep('(async function boot() {\n  show(\'auth\');', '(async function boot() {\n  if (LG) return LG.boot();\n  show(\'auth\');');
rep('<title>', '<title>리그전 · ');
// 관전자 ping(seq -1)은 상대 생존 신호로 치지 않음 + 최신 상태를 다시 보내 줌
rep("    net.lastHeard = Date.now();\n    switch (m.t) {", "    if (m.t === 'ping' && m.seq === -1) { if (isHost && net.started && net.last) link.send(net.last); return; }\n    net.lastHeard = Date.now();\n    switch (m.t) {");

// ---- 리그전 층 넣기 ----
const css = rd(path.join(LGD, 'league.css')), screen = rd(path.join(LGD, 'screen.html')), js = rd(path.join(LGD, 'league.js'));
rep('</style>', css + '\n</style>');
rep('<!-- 결과 -->', screen + '\n<!-- 결과 -->');
rep('// ---------- boot ----------', js + '\n// ---------- boot ----------');
if (!/var LG\b/.test(html)) throw new Error('LG 없음');

// ---- engine / sfx / art 합치기 (포켓페이퍼 build.js 와 같음) ----
for (const f of ['engine.js', 'sfx.js', 'art.js']) {
  const re = new RegExp(`<script src="${f.replace('.', '\\.')}"></script>`);
  if (!re.test(html)) { console.warn('no tag for', f); continue; }
  const code = rd(path.join(SRC, f)).replace(/<\/script/gi, '<\\/script');
  html = html.replace(re, () => `<script>\n${code}\n</script>`);
}
if (/src="(engine_stub|sb_mock)/.test(html)) throw new Error('stub/mock left in ui.html');
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('wrote index.html', (html.length / 1024).toFixed(0) + 'KB');
