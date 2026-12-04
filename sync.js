// 포켓페이퍼(../pokepaper/src)의 최신 게임 파일을 src/ 로 복사. 그다음 node build.js
const fs = require('fs'), path = require('path');
const from = process.argv[2] || path.join(__dirname, '..', 'pokepaper', 'src'), to = path.join(__dirname, 'src');
fs.mkdirSync(to, { recursive: true });
for (const f of ['ui.html', 'engine.js', 'sfx.js', 'art.js']) {
  fs.copyFileSync(path.join(from, f), path.join(to, f));
  console.log('copied', f);
}
