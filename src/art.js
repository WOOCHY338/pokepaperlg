/* 포켓페이퍼 — art.js (종이 오리기 스타일 SVG 그림)
 * 오리지널 단순화 일러스트. DOM 접근 없음 — SVG 문자열만 반환.
 * API:
 *   PP.art(speciesId, {flip=false, size=160, shiny=false, texture=true})
 *   PP.itemArt(itemId, size=48)
 *   PP.bushArt(size=140, {variant=0..3, texture})
 *   PP.uiArt(name, opts)  name: logo | tape | torn-edge | badge-<tier> | coin | hammer | sparkle | grass-bg | sky-bg
 *   PP.ART_LITE = true  → 모든 그림에서 종이 결 필터 끔(성능용)
 */
(function () {
  var PP = (window.PP = window.PP || {});
  var INK = '#2b2622';
  var CREAM = '#fbf5e6';
  var _n = 0;
  // id 끝의 '_' = 경계 표시 (캐시가 id를 새로 바꿔 끼울 때 'ppa1f' 같은 모호함 방지)
  function uid() { _n++; return 'ppa' + _n.toString(36) + '_'; }
  var STILL = false;   // 작은 그림: 불꽃·빛 애니메이션 끔 (필터 매 프레임 재계산 방지)
  // ---------- 그림 캐시 ----------
  // 같은 인자 → 같은 SVG (시드 지터라 결정적). 결과를 틀로 저장하고, 부를 때마다 id만 새로 매겨서 돌려줌
  // (같은 id가 문서에 두 번 들어가면 숨긴 화면의 defs를 참조하는 문제가 생기므로 id는 매번 새로).
  var MEMO = {}, MEMO_N = 0, MEMO_MAX = 300;
  function memoize(fn, keyOf) {
    return function () {
      var key = keyOf.apply(null, arguments);
      if (key == null) return fn.apply(this, arguments);
      key += '|' + (PP.ART_LITE ? 1 : 0);
      var t = MEMO[key], i, out;
      if (t) {
        var base = _n; _n += t.ids; out = t.parts[0];
        for (i = 1; i < t.parts.length; i += 2) out += 'ppa' + (base + t.parts[i]).toString(36) + '_' + t.parts[i + 1];
        return out;
      }
      var n0 = _n; out = fn.apply(this, arguments);
      var cnt = _n - n0, parts = out.split(/ppa([0-9a-z]+)_/), ok = true;
      for (i = 1; i < parts.length; i += 2) { var v = parseInt(parts[i], 36) - n0; if (!(v >= 1 && v <= cnt)) { ok = false; break; } parts[i] = v; }
      if (ok) { if (MEMO_N >= MEMO_MAX) { MEMO = {}; MEMO_N = 0; } MEMO[key] = { parts: parts, ids: cnt }; MEMO_N++; }
      return out;
    };
  }
  PP.artCacheClear = function () { MEMO = {}; MEMO_N = 0; };
  // 움직이는 그림(<animate>)은 자기 레이어로 분리 → 매 프레임 다시 그릴 때 주변의 필터 그림들까지 같이 다시 그리지 않음
  function animLayer(svg) {
    return svg.indexOf('<animate') < 0 ? svg : svg.replace('style="overflow:visible"', 'style="overflow:visible;will-change:transform"');
  }

  // ---------- deterministic jitter ----------
  var R = Math.random, J = 1, SW = 3.2;
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function hash(str) { var h = 2166136261; str = String(str); for (var i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
  function begin(seed, jit, sw) { R = rng(hash(seed)); J = jit == null ? 1 : jit; SW = sw || 3.2; }
  function f(n) { return Math.round(n * 10) / 10; }
  function jit(p) { return [p[0] + (R() - 0.5) * 2 * J, p[1] + (R() - 0.5) * 2 * J, p[2]]; }
  function seg(p0, p1, p2, p3) {
    var t1 = p1[2] ? 0 : 1 / 6, t2 = p2[2] ? 0 : 1 / 6;
    return 'C' + f(p1[0] + (p2[0] - p0[0]) * t1) + ' ' + f(p1[1] + (p2[1] - p0[1]) * t1) + ' ' +
      f(p2[0] - (p3[0] - p1[0]) * t2) + ' ' + f(p2[1] - (p3[1] - p1[1]) * t2) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
  }
  function cpath(pts, closed, nojit) {
    var P = nojit ? pts : pts.map(jit), n = P.length, d = 'M' + f(P[0][0]) + ' ' + f(P[0][1]), i;
    if (closed) { for (i = 0; i < n; i++) d += seg(P[(i - 1 + n) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]); return d + 'Z'; }
    for (i = 0; i < n - 1; i++) d += seg(P[Math.max(i - 1, 0)], P[i], P[i + 1], P[Math.min(i + 2, n - 1)]);
    return d;
  }
  function stroke(o) { o = o || {}; var w = o.sw == null ? SW : o.sw; return w ? ' stroke="' + (o.stroke || INK) + '" stroke-width="' + w + '" stroke-linejoin="round" stroke-linecap="round"' : ''; }
  function op(o) { return o && o.op != null ? ' opacity="' + o.op + '"' : ''; }
  // smooth closed shape (points: [x,y] or [x,y,1]=sharp corner)
  // auto shading: each paper piece gets a soft light→dark gradient + its own small cast shadow
  var GR = null;
  function gfill(fill, o) {
    if (!GR || (o && o.flat) || !/^#[0-9a-f]{6}$/i.test(fill) || fill.toLowerCase() === '#ffffff' || fill === INK) return fill;
    var k = fill.toLowerCase();
    if (!GR.map[k]) {
      var gid = GR.id + 'p' + (GR.n++);
      GR.map[k] = gid;
      GR.defs += '<linearGradient id="' + gid + '" x1=".1" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="' + shade(k, 22) + '"/><stop offset=".16" stop-color="' + shade(k, 22) + '"/><stop offset=".16" stop-color="' + k + '"/><stop offset=".66" stop-color="' + k + '"/><stop offset=".66" stop-color="' + shade(k, -26) + '"/><stop offset="1" stop-color="' + shade(k, -30) + '"/></linearGradient>';
    }
    return 'url(#' + GR.map[k] + ')';
  }
  function S(pts, fill, o) {
    var d = cpath(pts, true, o && o.nojit), s = '';
    if (GR && GR.cast && fill !== 'none' && !(o && (o.sw === 0 || o.noshadow))) s = '<path d="' + d + '" fill="#2a1c12" opacity=".2" transform="translate(' + GR.cast + ')"/>';
    return s + '<path d="' + d + '" fill="' + gfill(fill, o) + '"' + stroke(o) + op(o) + '/>';
  }
  function shadeOn(id, cast) { GR = { id: id, n: 0, map: {}, defs: '', cast: cast || '1.8 2.4' }; }
  function shadeOff() { var d = GR ? GR.defs : ''; GR = null; return d; }
  // angular cut polygon
  function K(pts, fill, o) { return S(pts.map(function (p) { return [p[0], p[1], 1]; }), fill, o); }
  // hand-cut ellipse
  function O(cx, cy, rx, ry, fill, o) {
    o = o || {}; var n = o.n || 12, rot = (o.rot || 0) * Math.PI / 180, pts = [];
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    return S(pts, fill, o);
  }
  // exact circle
  function C(cx, cy, r, fill, o) { return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + fill + '"' + (o && o.sw === undefined ? '' : stroke(o)) + op(o) + '/>'; }
  function CE(cx, cy, rx, ry, fill, o) { o = o || {}; return '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="' + fill + '"' + (o.sw === undefined ? '' : stroke(o)) + op(o) + (o.rot ? ' transform="rotate(' + o.rot + ' ' + f(cx) + ' ' + f(cy) + ')"' : '') + '/>'; }
  // open ink line
  function L(pts, o) { o = o || {}; return '<path d="' + cpath(pts, false, o.nojit) + '" fill="none" stroke="' + (o.color || INK) + '" stroke-width="' + (o.w || SW) + '" stroke-linecap="round" stroke-linejoin="round"' + op(o) + '/>'; }
  // tube: outlined thick stroke along raw path d
  function T(d, color, w, o) { o = o || {}; var cap = o.cap || 'round'; return '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + (w + SW * 2) + '" stroke-linecap="' + cap + '" stroke-linejoin="round"/>' + '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="' + cap + '" stroke-linejoin="round"/>'; }
  function hl(cx, cy, r) { return C(cx, cy, r, '#fff'); }
  function eye(cx, cy, rx, ry, iris, o) {
    o = o || {}; var s = '';
    if (o.white) s += CE(cx, cy, rx * 1.25, ry * 1.15, '#fff', { sw: SW * 0.8 });
    s += CE(cx + (o.dx || 0), cy, rx, ry, iris, o.white ? {} : { sw: SW * 0.6 });
    if (o.pupil) s += CE(cx + (o.dx || 0) + rx * 0.15, cy + ry * 0.1, rx * 0.5, ry * 0.55, o.pupil);
    s += hl(cx + (o.dx || 0) + rx * 0.3, cy - ry * 0.35, Math.max(1.2, Math.min(rx, ry) * 0.38));
    return s;
  }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

  // ---------- defs / wrapper ----------
  function paperFilter(id, o) {
    o = o || {};
    var dil = o.edge == null ? 2.6 : o.edge, dx = o.dx == null ? 4 : o.dx, dy = o.dy == null ? 5 : o.dy;
    var tex = o.texture !== false && !PP.ART_LITE;
    var s = '<filter id="' + id + '" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">';
    if (dil) s += '<feMorphology in="SourceAlpha" operator="dilate" radius="' + dil + '" result="d"/><feFlood flood-color="' + (o.edgeColor || CREAM) + '"/><feComposite in2="d" operator="in" result="edge"/>';
    s += '<feFlood flood-color="#3a2b20" flood-opacity="' + (o.shadow == null ? 0.33 : o.shadow) + '"/><feComposite in2="' + (dil ? 'd' : 'SourceAlpha') + '" operator="in"/><feOffset dx="' + dx + '" dy="' + dy + '" result="sh"/>';
    if (tex) {
      s += '<feTurbulence type="fractalNoise" baseFrequency="' + (o.freq || 0.55) + ' ' + (o.freq2 || 0.9) + '" numOctaves="2" seed="' + (o.seed || 4) + '" result="n"/>' +
        '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0 0.08  .55 0 0 0 -0.3" result="dk"/>' +
        '<feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 0.95  0 -.6 0 0 0.3" result="lt"/>' +
        '<feMerge result="nn"><feMergeNode in="dk"/><feMergeNode in="lt"/></feMerge>' +
        '<feComposite in="nn" in2="SourceAlpha" operator="in" result="tx"/>';
    }
    s += '<feMerge><feMergeNode in="sh"/>' + (dil ? '<feMergeNode in="edge"/>' : '') + '<feMergeNode in="SourceGraphic"/>' + (tex ? '<feMergeNode in="tx"/>' : '') + '</feMerge></filter>';
    return s;
  }
  function goldDefs(id) {
    return '<linearGradient id="' + id + 'g1" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fff2b2"/><stop offset=".3" stop-color="#f1c34a"/><stop offset=".5" stop-color="#fde58c"/><stop offset=".75" stop-color="#d9a032"/><stop offset="1" stop-color="#f6d775"/></linearGradient>' +
      '<linearGradient id="' + id + 'g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e5b04a"/><stop offset=".5" stop-color="#c58a26"/><stop offset="1" stop-color="#9c6a1a"/></linearGradient>' +
      '<linearGradient id="' + id + 'g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff9de"/><stop offset=".5" stop-color="#f7e3a0"/><stop offset="1" stop-color="#e8c66a"/></linearGradient>';
  }
  function svgOpen(vw, vh, w, h, extra) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vw + ' ' + vh + '" width="' + w + '" height="' + h + '" style="overflow:visible"' + (extra || '') + '>';
  }
  function sparkleShape(x, y, r, fill, o) {
    var k = r * 0.28;
    return '<path d="M' + f(x) + ' ' + f(y - r) + 'Q' + f(x + k) + ' ' + f(y - k) + ' ' + f(x + r) + ' ' + f(y) + 'Q' + f(x + k) + ' ' + f(y + k) + ' ' + f(x) + ' ' + f(y + r) + 'Q' + f(x - k) + ' ' + f(y + k) + ' ' + f(x - r) + ' ' + f(y) + 'Q' + f(x - k) + ' ' + f(y - k) + ' ' + f(x) + ' ' + f(y - r) + 'Z" fill="' + fill + '"' + stroke(o || { sw: SW * 0.7 }) + '/>';
  }

  // ---------- species ----------
  // each: pal (colors), gold: {key:'g1'|'g2'|'g3'} for shiny, draw(C) → string (200x200, faces right)
  var SP = {};
  // chibi helpers
  function ceye(cx, cy, rx, ry, col, o) {
    o = o || {};
    var s = CE(cx, cy, rx, ry, col, { sw: SW * 0.75 });
    s += CE(cx + rx * 0.08, cy + ry * 0.18, rx * 0.62, ry * 0.62, o.pupil || INK);
    s += CE(cx + rx * 0.26, cy - ry * 0.32, rx * 0.34, ry * 0.3, '#fff');
    s += C(cx - rx * 0.32, cy + ry * 0.42, Math.max(1, rx * 0.2), '#fff', { op: 0.9 });
    return s;
  }
  function blush() { return ''; }
  function smile(x1, y, x2, o) { o = o || {}; var mx = (x1 + x2) / 2; return L([[x1, y], [mx, y + (o.d || 5)], [x2, y - (o.up || 0)]], { w: o.w || 2.6 }); }
  function openMouth(x, y, w, h, col) {
    return S([[x - w / 2, y], [x + w / 2, y - 1], [x + w * 0.3, y + h], [x - w * 0.25, y + h]], col || '#c84a4a', { sw: SW * 0.7 }) +
      CE(x, y + h * 0.65, w * 0.26, h * 0.28, '#ff9aa6');
  }

  SP.lucario = {
    pal: { main: '#4183d6', dark: '#2d62a2', black: '#2f2d33', cream: '#f4de98', spike: '#e8ecf2', eye: '#e0343c' },
    gold: { main: 'g1', dark: 'g2', cream: 'g3' },
    draw: function (c) {
      var s = '';
      s += S([[90, 122], [66, 130], [50, 152, 1], [74, 146], [94, 136]], c.main);
      s += S([[100, 38], [86, 58], [80, 92, 1], [92, 66], [106, 48]], c.black);
      s += S([[104, 46], [96, 72], [96, 100, 1], [104, 74], [112, 54]], c.black);
      // far arm
      s += T('M100 74 C 90 86, 86 96, 90 110', c.dark, 9) + O(91, 115, 6.5, 6.5, c.black);
      // far leg
      s += S([[96, 120], [88, 142], [92, 156], [106, 154], [108, 128]], c.black);
      s += S([[90, 150], [88, 176], [80, 193, 1], [104, 194], [100, 178], [104, 152]], c.dark);
      // torso
      s += S([[100, 64], [92, 84], [94, 106], [96, 124], [128, 124], [130, 104], [132, 82], [124, 64]], c.main);
      s += S([[94, 110], [92, 132], [130, 132], [130, 110], [112, 116]], c.black);
      s += S([[102, 66], [98, 86], [108, 102, 1], [114, 92], [120, 102, 1], [128, 84], [124, 66]], c.cream);
      s += K([[110, 82], [134, 87], [110, 93]], c.spike);
      // near leg
      s += S([[110, 124], [108, 148], [118, 158], [132, 154], [132, 128]], c.black);
      s += S([[114, 152], [118, 176], [112, 194], [146, 195, 1], [134, 178], [132, 154]], c.main);
      // near arm
      s += T('M126 72 C 140 82, 148 94, 152 104', c.main, 10);
      s += O(155, 109, 7.5, 7.5, c.black) + K([[148, 102], [146, 89], [157, 100]], c.spike, { sw: SW * .8 });
      // neck + ears + head
      s += S([[108, 50], [108, 68], [124, 68], [124, 50]], c.main);
      s += S([[106, 28], [98, 0, 1], [120, 20]], c.main) + S([[122, 20], [132, -6, 1], [140, 24]], c.main);
      s += S([[107, 22], [102, 6, 1], [114, 20]], c.black, { sw: 0 }) + S([[126, 18], [131, 2, 1], [135, 20]], c.black, { sw: 0 });
      s += S([[98, 40], [104, 24], [120, 18], [138, 22], [150, 34], [166, 44, 1], [152, 52], [134, 58], [112, 58], [100, 50]], c.main);
      s += S([[132, 50], [150, 47], [166, 44, 1], [156, 54], [138, 58]], c.cream, { sw: SW * .7 });
      s += S([[98, 42], [108, 34], [130, 33], [148, 37], [146, 43], [128, 46], [108, 48]], c.black);
      s += K([[126, 40], [134, 37], [140, 40], [133, 43]], c.eye, { sw: SW * .5 }) + C(134.5, 39.5, 1.2, '#fff');
      s += K([[143, 40], [147, 39], [147, 42]], c.eye, { sw: SW * .4 });
      s += CE(165, 45, 2.2, 1.8, INK);
      return s;
    }
  };

  SP.mewtwo = {
    pal: { main: '#e2d7ee', dark: '#bcaad3', purple: '#9364c4', purpleDark: '#6f45a0', eye: '#7b3fb6' },
    gold: { main: 'g3', dark: 'g2', purple: 'g1', purpleDark: 'g2' },
    draw: function (c) {
      var s = '';
      // tail
      s += T('M94 138 C 58 150, 28 192, 14 162 C 4 140, 20 118, 36 124', c.purple, 16);
      s += O(38, 124, 10, 9, c.purple);
      // tube
      s += T('M110 30 C 82 28, 76 58, 98 76', c.main, 10);
      // far arm
      s += T('M98 78 C 86 96, 82 110, 78 124', c.dark, 9);
      s += C(76, 131, 5, c.dark, {}) + C(83, 133, 5, c.dark, {}) + C(71, 126, 5, c.dark, {});
      // far leg
      s += S([[96, 136], [86, 158], [92, 176], [84, 194, 1], [104, 195], [104, 176], [108, 148]], c.dark);
      // torso
      s += S([[98, 66], [86, 82], [88, 106], [96, 124], [92, 144], [126, 146], [124, 122], [132, 102], [130, 76], [118, 64]], c.main);
      s += S([[94, 98], [92, 120], [100, 132], [124, 130], [128, 102], [112, 96]], c.purple);
      s += L([[100, 84], [110, 90], [124, 84]], { w: 2, op: .35 });
      // near leg
      s += S([[108, 134], [104, 156], [118, 172], [112, 194, 1], [140, 195], [134, 176], [130, 150], [128, 134]], c.main);
      s += L([[116, 160], [124, 156]], { w: 1.8, op: .35 });
      // near arm
      s += T('M124 78 C 136 94, 142 102, 154 98', c.main, 9);
      s += C(160, 91, 5, c.main, {}) + C(163, 99, 5, c.main, {}) + C(158, 106, 5, c.main, {});
      // neck
      s += S([[106, 46], [106, 68], [120, 68], [120, 46]], c.main);
      // head
      s += '<g transform="translate(118 50) scale(1.3) translate(-118 -50)">';
      s += S([[98, 34, 1], [99, 17], [110, 24], [118, 22], [125, 12], [132, 28], [142, 36], [138, 46], [126, 54], [110, 54], [100, 46]], c.main);
      s += L([[116, 30], [126, 33], [134, 32]], { w: 2.4 });
      s += K([[118, 37], [126, 34], [133, 37], [126, 41]], c.eye, { sw: SW * .5 }) + C(128, 36.5, 1.3, '#fff');
      s += K([[136, 36], [140, 35], [140, 39]], c.eye, { sw: SW * .5 });
      s += L([[130, 48], [138, 46]], { w: 1.8 }) + '</g>';
      return s;
    }
  };

  // ---- 메가뮤츠X: 근육질, 뒤로 휜 굵은 머리 관이 어깨로 이어짐, 짧고 굵은 남색 꼬리, 주먹 + 파란 오라 ----
  SP.mewtwo_mega_x = {
    pal: { main: '#dedde8', dark: '#b3b1c6', purple: '#4f5cc4', purpleDark: '#3a4496', eye: '#3a78e0', aura: '#6fb8ff' },
    gold: { main: 'g3', dark: 'g2', purple: 'g1', purpleDark: 'g2' },
    draw: function (c) {
      var s = '';
      // 오라 (뒤)
      s += '<g opacity=".8">' + glowLine([[60, 60], [44, 110], [58, 160], [96, 188], [140, 186], [170, 150], [176, 100], [160, 56]], c.aura, 2.2, { still: 1 }) + '</g>';
      // 짧고 굵은 꼬리
      s += T('M96 146 C 70 156, 48 176, 40 160 C 34 148, 44 140, 54 142', c.purple, 20);
      s += O(54, 142, 11, 10, c.purple);
      // 먼 쪽 팔 (굽혀서 주먹)
      s += T('M96 80 C 76 92, 70 108, 80 118', c.dark, 13);
      s += O(84, 120, 9, 8, c.dark);
      // 먼 쪽 다리 (넓게 벌림)
      s += S([[96, 138], [80, 158], [80, 176], [70, 194, 1], [98, 195], [98, 176], [108, 150]], c.dark);
      // 몸통: 넓은 어깨·가슴
      s += S([[92, 64], [76, 78], [80, 104], [92, 124], [90, 148], [130, 150], [128, 124], [140, 102], [142, 74], [124, 62]], c.main);
      s += L([[96, 82], [110, 90], [128, 82]], { w: 2.2, op: .4 }) + L([[110, 90], [110, 104]], { w: 1.8, op: .35 });
      // 배 (남색)
      s += S([[96, 104], [94, 126], [102, 138], [124, 136], [130, 106], [112, 100]], c.purple);
      s += L([[100, 116], [124, 116]], { color: c.purpleDark, w: 2, op: .6 });
      // 가까운 다리
      s += S([[112, 136], [106, 158], [118, 174], [110, 195, 1], [144, 195], [138, 172], [134, 148], [132, 134]], c.main);
      s += L([[116, 160], [128, 156]], { w: 1.8, op: .35 });
      // 머리 뒤 굵은 관 → 어깨로
      s += T('M104 34 C 76 28, 62 50, 72 74 C 76 82, 84 84, 90 80', c.main, 13);
      s += L([[96, 36], [76, 46], [72, 64]], { w: 1.8, op: .3 });
      // 목
      s += S([[106, 48], [104, 68], [122, 68], [122, 48]], c.main);
      // 머리: 둥글고 작은 얼굴, 뒤로 짧게 솟은 볏
      s += '<g transform="translate(118 46) scale(1.25) translate(-118 -46)">';
      s += S([[100, 36], [96, 24, 1], [108, 26], [116, 20], [128, 22], [138, 30], [140, 40], [132, 50], [118, 54], [106, 50]], c.main);
      s += K([[98, 26], [86, 14], [104, 22]], c.dark, { sw: SW * .7 });
      s += K([[116, 34], [126, 31], [132, 35], [124, 39]], c.eye, { sw: SW * .5 }) + C(126, 34.5, 1.3, '#fff');
      s += K([[134, 34], [138, 33], [138, 37]], c.eye, { sw: SW * .5 });
      s += L([[128, 46], [136, 44]], { w: 1.8 }) + '</g>';
      // 가까운 팔: 앞으로 내민 주먹
      s += T('M128 76 C 146 84, 150 92, 158 86', c.main, 13);
      s += O(164, 84, 10, 9, c.main) + L([[160, 80], [160, 88]], { w: 1.4, op: .4 }) + L([[166, 79], [166, 89]], { w: 1.4, op: .4 });
      s += '<g opacity=".9">' + glowLine([[176, 76], [182, 84], [176, 94]], c.aura, 1.8, { still: 1 }) + glowLine([[72, 112], [68, 122], [74, 130]], c.aura, 1.6, { still: 1 }) + '</g>';
      return s;
    }
  };

  // ---- 메가뮤츠Y: 작고 날씬함, 머리 뒤에서 길게 늘어진 보라 꼬리(머리채), 가는 꼬리, 떠 있는 자세 + 보라 오라 ----
  SP.mewtwo_mega_y = {
    pal: { main: '#e6def0', dark: '#c3b4da', purple: '#a468da', purpleDark: '#7a44b4', eye: '#9b4fd8', aura: '#c89bff' },
    gold: { main: 'g3', dark: 'g2', purple: 'g1', purpleDark: 'g2' },
    draw: function (c) {
      var s = '';
      // 오라 고리
      s += '<g opacity=".75">' + glowLine([[70, 40], [50, 90], [62, 150], [110, 176], [156, 156], [170, 100], [150, 44]], c.aura, 2, { still: 1 }) + '</g>';
      // 머리 뒤에서 길게 늘어진 머리채
      s += T('M108 38 C 84 44, 70 70, 64 104 C 58 140, 40 170, 22 188', c.purple, 9);
      s += O(22, 188, 7, 6, c.purple);
      // 가는 꼬리 (끝이 둥글게)
      s += T('M106 134 C 120 156, 150 168, 170 160 C 184 154, 182 140, 170 140', c.purple, 7);
      s += O(168, 140, 6.5, 6, c.purple);
      // 먼 쪽 팔 (세 손가락)
      s += T('M104 82 C 92 94, 84 104, 78 112', c.dark, 6);
      s += C(74, 116, 3.6, c.dark, {}) + C(78, 119, 3.6, c.dark, {}) + C(71, 112, 3.6, c.dark, {});
      // 먼 쪽 다리 (떠 있어서 발끝이 아래로)
      s += S([[104, 128], [98, 146], [102, 164], [98, 180, 1], [110, 168], [112, 146]], c.dark);
      // 몸통: 날씬
      s += S([[104, 70], [96, 84], [98, 104], [102, 118], [100, 134], [122, 136], [122, 116], [126, 98], [126, 80], [118, 70]], c.main);
      s += S([[100, 100], [100, 118], [106, 128], [120, 126], [122, 102], [112, 98]], c.purple);
      // 가까운 다리
      s += S([[112, 128], [110, 148], [118, 164], [116, 184, 1], [128, 166], [124, 146], [124, 130]], c.main);
      // 가까운 팔 (손을 펼친 초능력 자세)
      s += T('M120 82 C 134 88, 144 86, 152 76', c.main, 6);
      s += C(156, 70, 3.6, c.main, {}) + C(160, 75, 3.6, c.main, {}) + C(152, 66, 3.6, c.main, {});
      s += '<g opacity=".9">' + glowLine([[162, 60], [170, 68], [166, 80]], c.aura, 1.6, { still: 1 }) + '</g>';
      // 목
      s += S([[108, 56], [108, 72], [118, 72], [118, 56]], c.main);
      // 머리: 작고 둥글게, 짧은 귀 두 개
      s += '<g transform="translate(116 46) scale(1.1) translate(-116 -46)">';
      s += K([[104, 34], [100, 22], [110, 30]], c.main, { sw: SW * .7 }) + K([[124, 30], [130, 18], [130, 32]], c.main, { sw: SW * .7 });
      s += S([[102, 42], [104, 30], [116, 26], [130, 30], [136, 40], [130, 52], [116, 56], [106, 52]], c.main);
      s += K([[114, 38], [122, 35], [128, 39], [121, 43]], c.eye, { sw: SW * .5 }) + C(123, 38.5, 1.2, '#fff');
      s += L([[122, 50], [128, 48]], { w: 1.6 }) + '</g>';
      s += '<g opacity=".9">' + sparkleShape(44, 60, 4, c.aura, { sw: 1.2 }) + sparkleShape(176, 120, 3.4, c.aura, { sw: 1.1 }) + '</g>';
      return s;
    }
  };

  function palkiaBody(c, origin) {
    var s = '';
    // wings
    s += S([[90, 84], [60, 54], [30, 22, 1], [50, 56], [28, 60, 1], [62, 74], [48, 92, 1], [86, 100]], c.dark);
    s += L([[86, 84], [36, 30]], { color: c.stripe, w: 3.2 }) + L([[80, 92], [36, 64]], { color: c.stripe, w: 3.2 });
    if (origin) s += S([[94, 96], [56, 106], [20, 136, 1], [54, 130], [30, 156, 1], [70, 140], [96, 120]], c.dark) + L([[90, 104], [32, 140]], { color: c.stripe, w: 3 });
    // tail
    s += S([[88, 148], [60, 160], [30, 178], [8, 192, 1], [42, 188], [74, 176], [100, 166]], c.main);
    s += L([[64, 166], [70, 178]], { color: c.stripe, w: 3.4 }) + L([[40, 180], [44, 188]], { color: c.stripe, w: 3.4 });
    // far leg & arm
    s += S([[92, 140], [78, 160], [84, 180], [76, 195, 1], [104, 195], [104, 172], [108, 148]], c.dark);
    s += S([[94, 92], [76, 116], [72, 130], [82, 128], [98, 108]], c.dark) + K([[72, 128], [66, 138], [74, 134], [78, 140], [82, 128]], c.claw, { sw: SW * .8 });
    s += O(92, 84, 14, 12, c.armor) + C(88, 82, 6.5, c.pearl, {}) + C(86, 80, 2, '#fff');
    // torso
    s += S([[98, 72], [86, 96], [86, 128], [92, 150], [132, 150], [136, 122], [138, 92], [126, 70]], c.main);
    s += S([[104, 96], [102, 142], [124, 142], [126, 96]], c.armor, { sw: SW * .8 });
    s += L([[103, 110], [125, 110]], { color: c.stripe, w: 3 }) + L([[103, 126], [125, 126]], { color: c.stripe, w: 3 });
    // near leg
    s += S([[112, 138], [104, 160], [118, 176], [110, 195, 1], [142, 195], [138, 172], [136, 146]], c.main);
    s += L([[110, 160], [134, 156]], { color: c.stripe, w: 3.4 }) + K([[112, 195], [108, 198], [118, 196]], c.claw, { sw: 1.6 }) + K([[130, 195], [130, 199], [138, 196]], c.claw, { sw: 1.6 });
    // neck & head
    s += S([[106, 82], [110, 54], [122, 32], [140, 32], [134, 58], [126, 84]], c.main);
    s += L([[116, 62], [128, 40]], { color: c.stripe, w: 3.2 });
    s += '<g transform="translate(128 34) scale(1.22) translate(-128 -34)">';
    s += S([[124, 20], [104, 4, 1], [134, 12]], c.stripe);
    s += S([[118, 32], [124, 18], [144, 12], [164, 18], [182, 24, 1], [166, 34], [144, 40], [126, 42]], c.main);
    s += L([[126, 26], [142, 20], [158, 22]], { color: c.stripe, w: 2.8 });
    s += K([[148, 24], [156, 22], [158, 28], [150, 29]], c.eye, { sw: SW * .5 }) + C(154, 24.5, 1.2, '#fff');
    s += L([[164, 30], [176, 28]], { w: 1.8 });
    s += '</g>';
    // near arm
    s += S([[126, 96], [148, 108], [162, 120], [154, 128], [136, 118], [120, 108]], c.main);
    s += L([[138, 104], [134, 116]], { color: c.stripe, w: 3 });
    s += K([[156, 118], [170, 120], [162, 124], [168, 130], [152, 128]], c.claw, { sw: SW * .8 });
    // shoulders + pearls
    s += S([[118, 80], [134, 74], [150, 84], [150, 102], [134, 108], [120, 98]], c.armor) + C(136, 91, 10, c.pearl, {}) + C(132.5, 87, 3.4, '#fff') + C(139.5, 95, 1.5, '#fff');
    return s;
  }
  SP.palkia = {
    pal: { main: '#eee6f6', dark: '#c9b8e2', stripe: '#e77aa9', armor: '#a48fcc', pearl: '#f39cc0', eye: '#c43c5a', claw: '#f4f0fa' },
    gold: { main: 'g3', dark: 'g2', armor: 'g1' },
    draw: function (c) { return palkiaBody(c, false); }
  };
  // ---- realistic-proportion species (overrides above) ----
  // ================= 실제 비율 그림 (realistic proportions) =================
  // CL: shape + inner markings clipped to it + outline on top
  function CL(pts, fill, inner, o) {
    o = o || {};
    var d = cpath(pts, true, o.nojit), id = uid(), s = '';
    if (GR && GR.cast && !o.noshadow) s += '<path d="' + d + '" fill="#2a1c12" opacity=".2" transform="translate(' + GR.cast + ')"/>';
    s += '<path d="' + d + '" fill="' + gfill(fill, o) + '"' + op(o) + '/>';
    s += '<clipPath id="' + id + 'c"><path d="' + d + '"/></clipPath><g clip-path="url(#' + id + 'c)">' + inner + '</g>';
    return s + '<path d="' + d + '" fill="none"' + stroke(o) + '/>';
  }
  // flat markings (no outline, no cast shadow) — for use inside CL
  function M(pts, fill, o) { o = o || {}; o.sw = 0; o.noshadow = 1; return S(pts, fill, o); }
  function MK(pts, fill, o) { o = o || {}; o.sw = 0; o.noshadow = 1; return K(pts, fill, o); }
  function oval(cx, cy, rx, ry, rotd, n) {
    var pts = [], rot = (rotd || 0) * Math.PI / 180; n = n || 12;
    for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry; pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); }
    return pts;
  }
  // almond eye facing right
  function aeye(cx, cy, w, h, iris, o) {
    o = o || {};
    var pts = [[cx - w, cy + h * 0.15, 1], [cx - w * 0.35, cy - h], [cx + w * 0.45, cy - h * 0.85], [cx + w, cy - h * 0.05, 1], [cx + w * 0.35, cy + h * 0.75], [cx - w * 0.4, cy + h * 0.7]];
    var ir = o.ir || h * 0.64, ix = cx + (o.dx == null ? w * 0.18 : o.dx);
    var inner = C(ix, cy, ir, iris) + C(ix + ir * 0.1, cy + ir * 0.05, ir * (o.pr || 0.5), o.pupil || INK) + C(ix - ir * 0.3, cy - ir * 0.38, Math.max(1, ir * 0.32), '#fff');
    var s = '<g' + (o.tilt ? ' transform="rotate(' + o.tilt + ' ' + f(cx) + ' ' + f(cy) + ')"' : '') + '>';
    s += CL(pts, o.white || '#fff', inner, { sw: SW * 0.55, flat: 1, noshadow: 1, nojit: 1 });
    if (o.lid !== false) s += L([[cx - w * 1.15, cy - h * 0.1], [cx - w * 0.35, cy - h * 1.12], [cx + w * 0.5, cy - h * 0.95], [cx + w * 1.1, cy - h * 0.25]], { w: SW * (o.lidw || 0.85), nojit: 1 });
    return s + '</g>';
  }
  // glossy round eye (pikachu-like)
  function reye(cx, cy, rx, ry, col) { return CE(cx, cy, rx, ry, col || INK) + CE(cx + rx * 0.18, cy - ry * 0.32, rx * 0.5, ry * 0.4, '#fff'); }
  // friendly rounded eye (turtle line etc.): white oval, big warm iris toward the front, bright catchlight
  function teye(cx, cy, rx, ry, iris, o) {
    o = o || {};
    var ix = cx + rx * (o.look == null ? 0.22 : o.look), iy = cy + ry * 0.06, irx = rx * 0.76, iry = ry * 0.8;
    var inner = CE(ix, iy, irx, iry, iris) + CE(ix + irx * 0.12, iy + iry * 0.1, irx * 0.5, iry * 0.5, o.pupil || '#2a1712') +
      CE(ix - irx * 0.28, iy - iry * 0.36, Math.max(1.3, irx * 0.42), Math.max(1.3, iry * 0.36), '#fff') + C(ix + irx * 0.35, iy + iry * 0.42, Math.max(0.8, irx * 0.16), '#fff', { op: .85 });
    var s = CL(oval(cx, cy, rx, ry, o.rot || 0, 14), '#fff', inner, { sw: SW * 0.6, flat: 1, noshadow: 1, nojit: 1 });
    if (o.brow) s += L([[cx - rx * 1.05, cy - ry * 1.05 - o.brow * 0.3], [cx, cy - ry * 1.25], [cx + rx * 1.05, cy - ry * 1.05 + o.brow]], { w: SW * 0.75, nojit: 1 });
    return s;
  }
  // paper flame (base at x,y, pointing up)
  function pflame(x, y, sc, rot, o) {
    o = o || {};
    var cols = o.cols || ['#e8452c', '#ff9a2e', '#ffe066'];
    var outer = [[0, 0], [-15, -5], [-20, -20], [-13, -30], [-17, -46], [-5, -36], [0, -60], [8, -38], [18, -48], [20, -26], [14, -6]];
    var g = '<g transform="translate(' + f(x) + ' ' + f(y) + ') rotate(' + (rot || 0) + ') scale(' + sc + ')"><g>';
    var sw0 = SW; SW = SW / sc;
    g += '<path d="M0 6 C -30 -10, -36 -54, 0 -74 C 36 -54, 30 -10, 0 6Z" fill="' + cols[1] + '" opacity=".22"/>';
    g += K(outer, cols[0]);
    g += '<g transform="translate(0 -3) scale(.68)">' + K(outer, cols[1], { noshadow: 1, sw: SW * 1.1 }) + '</g>';
    g += '<g transform="translate(0 -3) scale(.38)">' + K(outer, cols[2], { sw: 0 }) + '</g>';
    SW = sw0;
    if (!o.still && !STILL) g += '<animateTransform attributeName="transform" type="skewX" values="0;6;-5;3;0" dur="1.2s" repeatCount="indefinite"/>';
    return g + '</g></g>';
  }
  function bez(p0, p1, p2, p3, t) {
    var u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
  }

  SP.pikachu = {
    pal: { main: '#f6cf3a', dark: '#dba62a', tip: '#2b2622', cheek: '#e4503a', brown: '#8a5a2c', light: '#fbe58a' },
    gold: { main: 'g1', dark: 'g2', brown: 'g2' },
    draw: function (c) {
      var s = '';
      s += CL([[88, 172], [64, 160], [74, 150], [44, 128], [56, 120], [20, 76, 1], [36, 70], [74, 108], [62, 114], [96, 140], [86, 146], [102, 158]], c.main, MK([[60, 150], [104, 136], [112, 186], [60, 186]], c.brown));
      s += O(94, 189, 12, 6, c.dark) + O(131, 191, 15, 6.5, c.main);
      s += CL([[92, 106], [78, 128], [72, 156], [80, 181], [106, 192], [134, 186], [146, 160], [142, 128], [130, 106]], c.main,
        MK([[60, 134], [86, 130], [86, 137], [60, 142]], c.brown) + MK([[60, 150], [84, 148], [84, 155], [60, 159]], c.brown) + M([[110, 130], [132, 128], [138, 160], [118, 176], [104, 160]], c.light, { op: .55 }));
      s += S([[106, 122], [99, 134], [103, 142], [114, 134]], c.dark);
      s += CL([[88, 70], [74, 42], [56, 6, 1], [86, 28], [106, 58]], c.main, MK([[30, -10], [100, -10], [96, 26], [70, 34], [30, 30]], c.tip));
      s += CL([[126, 56], [146, 28], [174, 2, 1], [166, 36], [150, 66]], c.main, MK([[140, -10], [210, -10], [210, 26], [168, 30], [152, 26]], c.tip));
      s += S([[80, 88], [84, 66], [102, 53], [128, 52], [148, 61], [157, 80], [152, 100], [132, 112], [104, 113], [86, 105]], c.main);
      s += CE(98, 64, 11, 5, '#fff', { op: .3, rot: -20 });
      s += O(98, 96, 9, 8.5, c.cheek, { sw: SW * .7 }) + O(153, 94, 4.5, 8, c.cheek, { sw: SW * .7 });
      s += reye(114, 80, 6, 7.2) + reye(143, 78, 4.2, 6.6);
      s += CE(136, 89, 2.2, 1.5, INK);
      s += L([[125, 96], [130, 99.5], [135, 96.5], [140, 99.5], [144, 96]], { w: 2 });
      s += S([[126, 122], [141, 131], [148, 141], [140, 147], [124, 137]], c.main);
      return s;
    }
  };

  SP.raichu = {
    pal: { main: '#ee8a2e', dark: '#cc6c1c', belly: '#fde6c0', ear: '#8a5530', earIn: '#f6cf3a', tail: '#2f2622', bolt: '#f6cf3a', cheek: '#f6cf3a', paw: '#8a5530' },
    gold: { main: 'g1', dark: 'g2', ear: 'g2', paw: 'g2' },
    draw: function (c) {
      var s = '';
      s += T('M86 176 C 50 198, 16 178, 22 140 C 28 108, 12 96, 26 72', c.tail, 4.5);
      s += K([[30, 78], [10, 54], [25, 54], [14, 26], [48, 54], [32, 54], [42, 74]], c.bolt);
      s += S([[84, 186], [76, 195], [104, 196], [104, 186]], c.dark);
      s += S([[118, 186], [114, 196], [148, 197], [144, 186]], c.main) + L([[132, 196], [133, 192]], { w: 1.8 }) + L([[140, 196], [141, 192]], { w: 1.8 });
      s += CL([[94, 100], [80, 126], [76, 158], [86, 184], [112, 192], [138, 184], [148, 156], [140, 124], [130, 100]], c.main,
        M([[110, 120], [138, 118], [146, 160], [126, 186], [104, 176], [102, 146]], c.belly));
      s += S([[110, 116], [100, 130], [102, 144], [112, 136], [118, 122]], c.dark) + O(104, 144, 5, 4.5, c.paw, { sw: SW * .7 });
      s += CL([[96, 58], [74, 34], [44, 10, 1], [80, 22], [112, 48]], c.ear, M([[100, 56], [80, 36], [56, 18], [86, 26], [110, 50]], c.earIn) + MK([[30, 0], [62, 0], [62, 24], [40, 26]], c.ear));
      s += T('M52 15 C 60 13, 64 22, 58 25 C 53 27, 51 21, 56 20', c.earIn, 2.6);
      s += CL([[132, 46], [148, 22], [178, 0, 1], [172, 30], [154, 58]], c.ear, M([[136, 46], [152, 24], [172, 8], [166, 30], [150, 52]], c.earIn) + MK([[160, -6], [200, -6], [200, 20], [166, 22]], c.ear));
      s += T('M171 7 C 164 8, 162 17, 167 19 C 171 20, 173 15, 169 14', c.earIn, 2.6);
      s += S([[86, 76], [92, 56], [110, 45], [132, 45], [150, 54], [158, 72], [152, 92], [134, 104], [108, 104], [90, 94]], c.main);
      s += S([[96, 94], [110, 102], [136, 102], [150, 92], [134, 98], [110, 98]], c.belly, { sw: 0, op: .8 });
      s += CE(102, 58, 11, 5, '#fff', { op: .3, rot: -20 });
      s += O(100, 86, 8, 7.5, c.cheek, { sw: SW * .7 }) + O(155, 84, 4, 7, c.cheek, { sw: SW * .7 });
      s += reye(116, 72, 5.6, 6.8) + reye(143, 70, 4, 6.2);
      s += CE(138, 81, 2.1, 1.5, INK);
      s += S([[128, 87], [144, 86], [141, 93], [131, 94]], '#c84a4a', { sw: SW * .6 }) + L([[127, 87], [125, 85]], { w: 1.8 });
      s += S([[128, 118], [144, 128], [152, 140], [144, 146], [126, 134]], c.main) + O(150, 143, 5.5, 5, c.paw, { sw: SW * .7 });
      return s;
    }
  };

  // ---- squirtle line ----
  function shellBack(c, cx, cy, rx, ry) {
    var inner = L([[cx - rx * .7, cy - ry * .4], [cx - rx * .1, cy - ry * .25], [cx + rx * .1, cy + ry * .2], [cx - rx * .35, cy + ry * .6]], { w: 2.2, op: .5 }) +
      L([[cx - rx * .1, cy - ry * .25], [cx + rx * .3, cy - ry * .7]], { w: 2.2, op: .5 }) + L([[cx + rx * .1, cy + ry * .2], [cx + rx * .7, cy + ry * .3]], { w: 2.2, op: .5 }) +
      M([[cx - rx * .6, cy - ry * .8], [cx - rx * .1, cy - ry * .9], [cx - rx * .4, cy - ry * .5]], '#fff', { op: .2 });
    return O(cx + 6, cy + 2, rx + 7, ry + 7, c.shellRim, { rot: -10, n: 14 }) + CL(oval(cx, cy, rx, ry, -10, 14), c.shell, inner);
  }
  function plastron(c, pts, y1, y2, xm) {
    return CL(pts, c.belly, L([[xm - 30, y1], [xm, y1 + 3], [xm + 30, y1 - 1]], { w: 2, op: .55 }) + L([[xm - 30, y2], [xm, y2 + 3], [xm + 30, y2 - 1]], { w: 2, op: .55 }) + L([[xm, y1 - 40], [xm + 2, y2 + 40]], { w: 2, op: .4 }));
  }

  SP.squirtle = {
    pal: { main: '#86cbee', dark: '#5fa6d2', shell: '#a8683a', shellRim: '#f0e2bc', belly: '#f2d68a', iris: '#8a3a26' },
    gold: { main: 'g1', dark: 'g2', shell: 'g2' },
    draw: function (c) {
      var s = '';
      s += S([[80, 168], [54, 180], [26, 172], [16, 148], [30, 128], [54, 128], [64, 148], [52, 160], [40, 152], [42, 142], [32, 146], [32, 160], [52, 170], [76, 158]], c.main);
      s += S([[92, 162], [88, 184], [82, 195], [106, 196], [108, 168]], c.dark);
      s += shellBack(c, 92, 134, 30, 40);
      s += S([[118, 162], [118, 186], [112, 196], [142, 197], [138, 168]], c.main) + L([[124, 196], [125, 192]], { w: 1.8 }) + L([[132, 196], [133, 192]], { w: 1.8 });
      s += S([[104, 108], [96, 120], [98, 132], [110, 126]], c.dark);
      s += plastron(c, [[108, 102], [102, 136], [108, 168], [126, 176], [142, 162], [146, 132], [138, 104], [122, 98]], 128, 152, 124);
      s += S([[130, 112], [148, 120], [158, 132], [150, 139], [132, 130]], c.main) + L([[152, 136], [155, 132]], { w: 1.6 });
      s += '<g transform="translate(132 92) scale(1.14) translate(-132 -92)">' + S([[98, 64], [104, 44], [122, 33], [146, 35], [162, 48], [167, 66], [160, 82], [142, 92], [118, 94], [102, 84]], c.main);
      s += CE(114, 44, 11, 5, '#fff', { op: .3, rot: -20 });
      s += teye(131, 59, 8, 9.5, c.iris) + teye(155, 57, 4.6, 8.6, c.iris, { look: .1 });
      s += CE(165, 62, 1.4, 1.1, INK);
      s += L([[136, 79], [148, 82], [160, 77], [166, 72]], { w: 2.2 }) + L([[136, 79], [133, 77]], { w: 1.8 }); s += '</g>';
      return s;
    }
  };

  SP.wartortle = {
    pal: { main: '#8aa2e8', dark: '#6680c8', shell: '#94582f', shellRim: '#f0e2bc', belly: '#f2d68a', iris: '#5a2a24', fluff: '#eef0fb', fluff2: '#b9c0e6' },
    gold: { main: 'g1', dark: 'g2', shell: 'g2' },
    draw: function (c) {
      var s = '';
      s += S([[86, 160], [60, 174], [32, 168], [12, 146], [14, 118], [30, 104], [48, 110], [52, 128], [40, 134], [32, 124], [28, 136], [40, 150], [62, 152], [82, 142]], c.fluff);
      s += L([[20, 128], [26, 150], [52, 162]], { color: c.fluff2, w: 3 }) + L([[34, 112], [46, 116]], { color: c.fluff2, w: 2.4 });
      s += S([[94, 158], [90, 184], [84, 195], [108, 196], [110, 164]], c.dark);
      s += shellBack(c, 94, 128, 28, 42);
      s += S([[120, 158], [120, 186], [114, 196], [144, 197], [140, 164]], c.main) + K([[116, 196], [114, 199], [122, 197]], '#fff', { sw: 1.4 }) + K([[134, 197], [134, 200], [141, 197]], '#fff', { sw: 1.4 });
      s += S([[106, 102], [96, 116], [98, 128], [110, 122]], c.dark);
      s += plastron(c, [[110, 96], [104, 130], [110, 162], [128, 170], [144, 156], [148, 126], [140, 98], [124, 92]], 122, 146, 126);
      s += S([[112, 48], [92, 40], [70, 34], [50, 20], [52, 8], [66, 4], [74, 14], [66, 20], [80, 22], [100, 28], [120, 38]], c.fluff);
      s += L([[110, 42], [84, 30], [66, 16]], { color: c.fluff2, w: 2.4 });
      s += S([[134, 40], [128, 22], [124, 6], [136, 0], [146, 6], [142, 16], [138, 10], [140, 22], [150, 36]], c.fluff);
      s += L([[140, 34], [134, 14]], { color: c.fluff2, w: 2.2 });
      s += S([[104, 60], [110, 44], [128, 36], [148, 38], [162, 50], [166, 64], [158, 78], [142, 86], [120, 86], [106, 78]], c.main);
      s += teye(134, 58, 7, 8, c.iris, { brow: .4 }) + teye(156, 56, 4, 7.2, c.iris, { look: .1, brow: .3 });
      s += CE(164, 60, 1.3, 1, INK);
      s += L([[140, 74], [152, 77], [164, 70]], { w: 2.2 }) + K([[146, 76], [148, 81], [151, 76.5]], '#fff', { sw: 1.2 });
      s += S([[130, 108], [148, 116], [158, 128], [150, 135], [132, 126]], c.main);
      return s;
    }
  };

  SP.blastoise = {
    pal: { main: '#5a8bd4', dark: '#416eb2', shell: '#8c5230', shellRim: '#f0e2bc', belly: '#f2d68a', iris: '#6a3322', cannon: '#bcc5cf', cannonDark: '#7f8a99' },
    gold: { main: 'g1', dark: 'g2', shell: 'g2', cannon: 'g3' },
    draw: function (c) {
      var s = '';
      function cannon(x1, y1, x2, y2, w) {
        var dx = x2 - x1, dy = y2 - y1, Ln = Math.sqrt(dx * dx + dy * dy), nx = -dy / Ln * w, ny = dx / Ln * w, ang = Math.atan2(dy, dx) * 180 / Math.PI;
        return K([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], c.cannon) +
          L([[x1 - nx * .45, y1 - ny * .45], [x2 - nx * .45, y2 - ny * .45]], { color: '#fff', w: 2, op: .6 }) +
          O(x2, y2, w * .55, w * 1.15, c.cannonDark, { rot: ang, sw: SW * .8 }) + CE(x2, y2, w * .3, w * .7, INK, { rot: ang });
      }
      s += K([[70, 170], [46, 184], [74, 188]], c.main);
      // shell behind the body
      s += O(84, 122, 46, 62, c.shellRim, { rot: -6, n: 14 }) + CL(oval(80, 122, 38, 54, -6, 14), c.shell, L([[48, 100], [74, 112], [80, 146], [58, 168]], { w: 2.4, op: .45 }) + L([[74, 112], [92, 80]], { w: 2.4, op: .45 }));
      s += cannon(92, 74, 146, 40, 8.5);
      s += S([[88, 166], [82, 186], [76, 197], [110, 198], [112, 170]], c.dark);
      // bulky upright body
      s += S([[96, 80], [80, 110], [78, 150], [92, 180], [122, 190], [154, 180], [168, 150], [164, 110], [148, 82]], c.main);
      s += S([[126, 172], [124, 188], [118, 198], [158, 199], [154, 172]], c.main) + K([[120, 198], [118, 201], [126, 199]], '#fff', { sw: 1.4 }) + K([[144, 199], [145, 202], [152, 199]], '#fff', { sw: 1.4 });
      s += plastron(c, [[110, 98], [102, 134], [108, 168], [130, 180], [152, 168], [158, 130], [150, 100], [130, 92]], 124, 152, 130);
      // head
      s += K([[120, 58], [120, 44], [132, 54]], c.main) + K([[134, 52], [140, 38], [146, 52]], c.main);
      s += S([[114, 74], [118, 58], [134, 49], [156, 50], [170, 62], [170, 78], [154, 88], [130, 88]], c.main);
      s += CE(130, 56, 9, 4, '#fff', { op: .3, rot: -20 });
      s += teye(142, 66, 6.4, 7, c.iris, { brow: 2.4 }) + teye(162, 64, 3.6, 6.2, c.iris, { look: .1, brow: 1.6 });
      s += CE(169, 70, 1.2, 1, INK);
      s += L([[146, 81], [158, 83], [168, 78]], { w: 2.2 });
      s += cannon(98, 110, 168, 108, 9);
      s += S([[146, 118], [166, 128], [174, 148], [162, 155], [146, 136]], c.main) + L([[166, 153], [168, 148]], { w: 1.8 }) + L([[160, 154], [161, 149]], { w: 1.8 });
      return s;
    }
  };

  // ---- bulbasaur line (quadruped, 3/4 facing right) ----
  function quadBody(c, k) {
    // k: size factor (1 = bulbasaur). returns {back, front} drawing strings and head anchor
    var s = '';
    s += S([[64, 150], [60, 182], [56, 192], [80, 192], [82, 156]], c.dark) + S([[132, 148], [136, 182], [130, 192], [152, 192], [152, 154]], c.dark);
    s += CL([[44, 152], [54, 124], [90, 112], [134, 116], [158, 134], [152, 164], [112, 174], [62, 172]], c.main,
      M(oval(74, 150, 8, 5, 10, 8), c.spot) + M(oval(118, 162, 9, 5, -6, 8), c.spot) + M(oval(98, 134, 6, 4, 0, 8), c.spot) + M([[60, 166], [150, 160], [150, 180], [60, 180]], c.dark, { op: .35 }));
    return s;
  }
  function quadLegs(c) {
    var s = S([[72, 156], [70, 184], [64, 195], [94, 195], [96, 160]], c.main) + S([[132, 152], [140, 184], [134, 195], [164, 195], [160, 156]], c.main);
    s += K([[66, 195], [64, 199], [72, 196]], '#fff', { sw: 1.3 }) + K([[78, 195], [78, 199], [85, 196]], '#fff', { sw: 1.3 });
    s += K([[138, 195], [137, 199], [145, 196]], '#fff', { sw: 1.3 }) + K([[151, 195], [152, 199], [158, 196]], '#fff', { sw: 1.3 });
    return s;
  }
  function quadHead(c, cx, cy, sc, mood) {
    var s = '<g transform="translate(' + cx + ' ' + cy + ') scale(' + sc + ') translate(-150 -100)">';
    s += K([[128, 82], [124, 60], [142, 74]], c.main) + K([[154, 72], [166, 54], [170, 78]], c.main);
    s += K([[129, 79], [126, 65], [137, 75]], c.dark, { sw: 0 }) + K([[158, 72], [165, 60], [167, 76]], c.dark, { sw: 0 });
    s += CL([[114, 104], [120, 84], [140, 72], [166, 72], [184, 84], [192, 102], [184, 118], [162, 126], [134, 124], [118, 116]], c.main,
      M(oval(134, 82, 6, 3.5, -10, 8), c.spot) + M(oval(160, 78, 4, 3, 0, 8), c.spot) + M(oval(124, 102, 3.5, 5, 0, 8), c.spot));
    s += CE(136, 80, 9, 3.5, '#fff', { op: .3, rot: -15 });
    s += teye(148, 94, 8.5, 9.5, c.iris, { brow: mood || 0, pupil: '#3a1410' }) + teye(174, 92, 4.6, 8.4, c.iris, { look: .1, brow: (mood || 0) * .7, pupil: '#3a1410' });
    s += CE(188, 102, 1.3, 1, INK);
    s += L([[160, 114], [172, 116], [186, 110]], { w: 2.2 });
    return s + '</g>';
  }

  SP.bulbasaur = {
    pal: { main: '#7fd0b4', dark: '#5aaa92', spot: '#3f8a74', bulb: '#6cbc58', bulbDark: '#3f8f3e', bulbLight: '#9ed672', iris: '#c8402e' },
    gold: { main: 'g1', dark: 'g2', spot: 'g2' },
    draw: function (c) {
      var s = quadBody(c);
      s += S([[42, 132], [44, 104], [62, 80], [88, 70], [114, 78], [128, 102], [124, 128], [96, 140], [62, 142]], c.bulbDark);
      s += CL([[48, 128], [50, 100], [66, 80], [84, 70], [88, 60, 1], [94, 70], [112, 78], [122, 100], [118, 124], [92, 134], [62, 136]], c.bulb,
        M([[60, 96], [74, 78], [88, 66], [84, 100], [70, 124], [56, 118]], c.bulbLight, { op: .8 }) + L([[88, 64], [72, 96], [70, 134]], { w: 2, op: .5 }) + L([[88, 64], [104, 96], [104, 134]], { w: 2, op: .45 }) + L([[88, 64], [88, 136]], { w: 1.6, op: .3 }));
      s += quadLegs(c);
      s += quadHead(c, 144, 104, 1.22);
      return s;
    }
  };

  SP.ivysaur = {
    pal: { main: '#6cbcb0', dark: '#4f9a90', spot: '#3d7a72', leaf: '#58aa48', leafDark: '#3a8638', bud: '#ee8cae', budDark: '#c9607f', iris: '#c8402e' },
    gold: { main: 'g1', dark: 'g2', spot: 'g2', bud: 'g1' },
    draw: function (c) {
      var s = quadBody(c);
      s += S([[88, 122], [62, 108], [22, 104], [2, 118], [30, 132], [68, 134]], c.leafDark) + S([[94, 120], [124, 104], [162, 100], [184, 112], [158, 126], [108, 132]], c.leafDark);
      s += L([[86, 122], [10, 116]], { w: 1.8, op: .5 }) + L([[96, 122], [176, 108]], { w: 1.8, op: .5 });
      s += S([[80, 116], [56, 96], [30, 74], [26, 60], [46, 62], [72, 82], [90, 110]], c.leaf) + S([[94, 114], [104, 86], [124, 62], [140, 58], [138, 76], [116, 100], [100, 118]], c.leaf);
      s += L([[84, 112], [32, 64]], { w: 1.8, op: .5 }) + L([[96, 114], [136, 62]], { w: 1.8, op: .5 });
      s += CL([[66, 118], [62, 92], [72, 68], [88, 48, 1], [104, 68], [114, 92], [110, 118]], c.bud, M([[88, 48], [104, 68], [114, 92], [110, 118], [92, 118]], c.budDark, { op: .5 }) + L([[88, 50], [84, 118]], { w: 1.6, op: .4 }));
      s += S([[60, 116], [68, 98], [86, 110], [104, 98], [116, 114], [88, 126]], c.leafDark, { sw: SW * .8 });
      s += quadLegs(c);
      s += quadHead(c, 146, 104, 1.12, 1.6);
      return s;
    }
  };

  SP.venusaur = {
    pal: { main: '#6cbcb0', dark: '#4f9a90', spot: '#3d7a72', leaf: '#4c9c44', leafDark: '#347834', petal: '#f07a8a', petalDark: '#c85468', dot: '#fff5f0', trunk: '#9a6a3e', iris: '#c8402e' },
    gold: { main: 'g1', dark: 'g2', petal: 'g1', leaf: 'g2' },
    draw: function (c) {
      var s = '<g transform="translate(100 197) scale(1.06) translate(-100 -192)">' + quadBody(c);
      s += S([[92, 120], [56, 100], [14, 100], [-2, 120], [26, 138], [72, 140]], c.leafDark) + S([[102, 118], [140, 100], [184, 102], [200, 122], [170, 138], [112, 136]], c.leafDark);
      s += L([[90, 124], [6, 116]], { w: 1.8, op: .45 }) + L([[104, 122], [190, 114]], { w: 1.8, op: .45 }) + L([[50, 110], [44, 124]], { w: 1.4, op: .35 }) + L([[150, 108], [156, 124]], { w: 1.4, op: .35 });
      s += K([[88, 118], [90, 96], [104, 96], [106, 120]], c.trunk) + L([[90, 106], [104, 104]], { w: 1.6, op: .5 });
      var cx = 96, cy = 70;
      function petal(a, len, wd, col) {
        var ca = Math.cos(a), sa = Math.sin(a), p = function (u, v) { return [cx + ca * u - sa * v, cy + sa * u * .62 + ca * v * .62]; };
        return CL([p(4, 0), p(len * .4, -wd), p(len, -wd * .5), p(len * 1.08, 0, 1), p(len, wd * .5), p(len * .4, wd)], col,
          C(p(len * .72, 0)[0], p(len * .72, 0)[1], 3.2, c.dot) + C(p(len * .5, wd * .45)[0], p(len * .5, wd * .45)[1], 2.2, c.dot) + M([p(len * .3, -wd * .2), p(len, -wd * .3), p(len, wd * .1), p(len * .3, wd * .2)], c.petalDark, { op: .35 }));
      }
      s += petal(-2.3, 62, 22, c.petal) + petal(-0.85, 64, 22, c.petal) + petal(-1.57, 50, 20, c.petalDark);
      s += petal(2.75, 70, 24, c.petal) + petal(0.4, 72, 24, c.petal);
      s += O(cx, cy - 2, 11, 7, '#f6d36a');
      s += quadLegs(c);
      s += quadHead(c, 150, 114, .98, 3) + '</g>';
      return s;
    }
  };

  SP.mew = {
    pal: { main: '#f7b6d0', dark: '#e891b4', iris: '#3a86e8', light: '#ffe2ee' },
    gold: { main: 'g1', dark: 'g2' },
    draw: function (c) {
      var s = '';
      s += T('M100 146 C 66 176, 22 166, 20 128 C 18 94, 50 88, 52 62 C 54 40, 36 30, 28 38', c.main, 4.5);
      s += O(29, 37, 9, 6.5, c.main, { rot: -30 });
      s += S([[104, 150], [96, 170], [90, 184, 1], [104, 180], [112, 158]], c.dark);
      s += S([[100, 118], [92, 136], [98, 156], [112, 164], [126, 156], [128, 134], [120, 116]], c.main);
      s += CE(110, 142, 7, 10, c.light, { op: .55 });
      s += S([[114, 154], [116, 176], [128, 190, 1], [132, 174], [124, 152]], c.main);
      s += S([[104, 126], [94, 134], [92, 142], [102, 138]], c.dark);
      s += S([[120, 126], [134, 132], [140, 128], [126, 120]], c.main);
      s += K([[94, 62], [86, 26], [116, 50]], c.main) + K([[96, 54], [91, 34], [108, 50]], c.dark, { sw: 0 });
      s += K([[138, 50], [160, 22], [158, 64]], c.main) + K([[143, 49], [157, 30], [155, 58]], c.dark, { sw: 0 });
      s += S([[86, 84], [90, 62], [106, 50], [128, 48], [148, 56], [160, 74], [158, 96], [144, 110], [120, 114], [98, 106]], c.main);
      s += CE(104, 60, 11, 5, '#fff', { op: .35, rot: -25 });
      s += teye(122, 80, 8.5, 11, c.iris, { look: .2, pupil: '#173c80' }) + teye(148, 78, 5, 10, c.iris, { look: .1, pupil: '#173c80' });
      s += L([[136, 100], [142, 102], [148, 99]], { w: 2 });
      return s;
    }
  };


  function claws3(x, y, dir, sz) {
    sz = sz || 1; var s = '';
    for (var i = 0; i < 3; i++) { var cx = x + i * 6 * sz * dir; s += K([[cx - 2 * sz, y], [cx + 1.5 * sz * dir, y + 4.5 * sz], [cx + 3 * sz * dir, y]], '#fff', { sw: 1.2 }); }
    return s;
  }
  SP.charmander = {
    pal: { main: '#f4924a', dark: '#d8743a', belly: '#f9e2a0', iris: '#2a8a96' },
    gold: { main: 'g1', dark: 'g2' },
    draw: function (c) {
      var s = '';
      s += S([[98, 172], [70, 182], [44, 178], [30, 160], [32, 136], [42, 134], [46, 154], [62, 166], [92, 156]], c.main);
      s += pflame(37, 140, .72, 4);
      s += S([[96, 166], [90, 186], [86, 195], [114, 196], [114, 172]], c.dark) + claws3(88, 195, 1, .9);
      s += S([[96, 118], [78, 126], [68, 136], [74, 142], [98, 134]], c.dark) + K([[68, 136], [62, 134], [66, 140]], '#fff', { sw: 1.2 }) + K([[70, 141], [65, 145], [72, 144]], '#fff', { sw: 1.2 });
      s += CL([[104, 92], [88, 116], [82, 150], [90, 178], [118, 190], [144, 180], [154, 150], [148, 116], [134, 94]], c.main,
        M(oval(124, 150, 21, 31, -6, 12), c.belly));
      s += S([[124, 170], [126, 186], [120, 196], [150, 197], [144, 170]], c.main) + claws3(124, 196, 1, .95);
      s += S([[92, 64], [98, 40], [120, 26], [148, 27], [167, 42], [173, 62], [166, 82], [146, 94], [118, 96], [100, 86]], c.main);
      s += CE(114, 38, 12, 5, '#fff', { op: .3, rot: -20 });
      s += teye(134, 56, 8.5, 11, c.iris, { look: .25 }) + teye(159, 54, 4.8, 10, c.iris, { look: .12 });
      s += CE(170, 62, 1.3, 1, INK);
      s += S([[146, 77], [166, 74], [161, 82], [151, 83]], '#b8463a', { sw: SW * .6 }) + CE(156, 80, 3.6, 1.6, '#ff9aa6');
      s += S([[136, 118], [156, 124], [168, 130], [160, 138], [136, 132]], c.main) + K([[166, 128], [172, 126], [168, 131]], '#fff', { sw: 1.2 }) + K([[167, 133], [173, 134], [166, 136]], '#fff', { sw: 1.2 });
      return s;
    }
  };

  SP.charmeleon = {
    pal: { main: '#e0533a', dark: '#bb402c', belly: '#f5d690', iris: '#2a7a8a' },
    gold: { main: 'g1', dark: 'g2' },
    draw: function (c) {
      var s = '';
      s += S([[96, 160], [66, 176], [38, 178], [20, 162], [24, 148], [36, 150], [40, 162], [62, 162], [90, 146]], c.main);
      s += pflame(26, 150, .9, -8);
      s += S([[94, 156], [86, 180], [82, 195], [110, 196], [110, 162]], c.dark) + claws3(84, 195, 1, .9);
      s += S([[100, 100], [84, 112], [76, 124], [84, 128], [104, 116]], c.dark) + K([[76, 122], [70, 126], [78, 128]], '#fff', { sw: 1.2 }) + K([[78, 127], [74, 133], [82, 130]], '#fff', { sw: 1.2 });
      s += CL([[106, 78], [90, 104], [86, 140], [96, 166], [122, 176], [142, 164], [148, 130], [138, 94], [126, 76]], c.main,
        M([[112, 90], [134, 88], [142, 128], [130, 168], [106, 162], [100, 124]], c.belly));
      s += S([[120, 156], [126, 180], [118, 196], [150, 197], [142, 158]], c.main) + claws3(120, 196, 1, 1);
      s += K([[112, 46], [80, 26], [96, 46], [108, 56]], c.main);
      s += S([[102, 60], [110, 38], [132, 28], [156, 30], [172, 40], [181, 55], [173, 68], [150, 74], [124, 76], [108, 72]], c.main);
      s += CE(124, 36, 11, 4, '#fff', { op: .28, rot: -12 });
      s += teye(144, 50, 6.5, 7, c.iris, { look: .3, brow: 3 }) + teye(166, 48, 3.6, 6, c.iris, { look: .15, brow: 2 });
      s += CE(176, 52, 1.2, 1, INK);
      s += L([[150, 66], [164, 68], [175, 63]], { w: 2.2 }) + K([[158, 67], [160, 72], [163, 67.5]], '#fff', { sw: 1.1 });
      s += S([[130, 100], [150, 110], [164, 118], [158, 126], [132, 116]], c.main) + K([[162, 116], [170, 114], [165, 120]], '#fff', { sw: 1.2 }) + K([[164, 121], [171, 123], [163, 125]], '#fff', { sw: 1.2 });
      return s;
    }
  };

  SP.charizard = {
    pal: { main: '#f08a3c', dark: '#cf6a2c', belly: '#f8dc94', wing: '#2f8a9a', iris: '#2d4f8a' },
    gold: { main: 'g1', dark: 'g2', wing: 'g2' },
    draw: function (c) {
      var s = '';
      s += CL([[100, 94], [70, 54], [34, 12, 1], [30, 50], [6, 58, 1], [28, 82], [12, 104, 1], [52, 102], [88, 120]], c.main,
        M([[94, 96], [66, 58], [38, 20], [36, 54], [14, 60], [32, 82], [20, 100], [54, 98], [88, 114]], c.wing) +
        L([[96, 98], [36, 18]], { w: 2.4 }) + L([[92, 104], [10, 60]], { w: 2.2, op: .7 }) + L([[90, 110], [16, 102]], { w: 2.2, op: .7 }));
      s += S([[90, 156], [60, 172], [30, 178], [14, 168], [20, 160], [36, 166], [58, 160], [84, 140]], c.main);
      s += pflame(17, 164, .9, -30);
      s += CL([[126, 100], [154, 78], [186, 52, 1], [180, 80], [199, 94, 1], [174, 104], [192, 128, 1], [154, 120], [132, 124]], c.main,
        M([[134, 102], [156, 84], [180, 62], [174, 84], [190, 96], [168, 104], [182, 122], [152, 116], [134, 120]], c.wing) +
        L([[130, 104], [184, 56]], { w: 2.4 }) + L([[134, 108], [196, 96]], { w: 2.2, op: .7 }) + L([[134, 116], [188, 126]], { w: 2.2, op: .7 }));
      s += S([[90, 150], [78, 178], [72, 196], [108, 197], [110, 158]], c.dark) + claws3(74, 196, 1, 1);
      s += CL([[102, 86], [84, 112], [80, 148], [94, 174], [124, 182], [150, 170], [156, 136], [148, 100], [134, 86]], c.main,
        M(oval(124, 140, 22, 36, -6, 12), c.belly) + L([[104, 124], [144, 122]], { w: 1.4, op: .35 }) + L([[104, 146], [146, 144]], { w: 1.4, op: .35 }));
      s += S([[118, 150], [126, 182], [116, 197], [156, 198], [148, 154]], c.main) + claws3(118, 197, 1, 1.05);
      s += CL([[110, 98], [110, 74], [120, 54], [148, 54], [142, 78], [140, 100]], c.main, M([[130, 62], [148, 56], [140, 82], [136, 102], [124, 102]], c.belly));
      s += '<g transform="translate(150 50) scale(1.15) translate(-150 -38)">';
      s += K([[132, 30], [104, 10], [126, 22]], c.belly) + K([[142, 24], [128, 0], [150, 18]], c.belly);
      s += S([[120, 42], [130, 24], [154, 16], [176, 22], [194, 36, 1], [180, 48], [156, 54], [132, 52]], c.main);
      s += CE(146, 24, 10, 3.5, '#fff', { op: .3, rot: -10 });
      s += teye(156, 34, 5.4, 5.8, c.iris, { look: .3, brow: 2.4 }) + teye(174, 32, 2.8, 4.8, c.iris, { look: .2, brow: 1.6 });
      s += CE(190, 38, 1.2, 1, INK);
      s += L([[162, 47], [178, 47], [192, 41]], { w: 2.1 }) + '</g>';
      s += S([[132, 112], [152, 122], [164, 134], [156, 140], [132, 128]], c.main) + K([[162, 132], [170, 130], [165, 136]], '#fff', { sw: 1.2 }) + K([[162, 137], [168, 142], [160, 141]], '#fff', { sw: 1.2 });
      return s;
    }
  };

  // ---- glow helper for primal markings: soft halo + bright paper strip ----
  function glowLine(pts, col, w, o) {
    o = o || {};
    var d = cpath(pts, false, true);
    return '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (w * 3.2) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".28">' + (o.still || STILL ? '' : '<animate attributeName="opacity" values=".18;.42;.18" dur="2.4s" repeatCount="indefinite"/>') + '</path>' +
      '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + (w + 2.4) + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="' + (w * .35) + '" stroke-linecap="round" opacity=".7"/>';
  }

  // ---- rayquaza: serpentine coil built from a tapered tube ----
  function serpent(segs, w0, w1, n) {
    var pts = [], i, k, L0 = [], R0 = [];
    for (k = 0; k < segs.length; k++) for (i = (k ? 1 : 0); i <= n; i++) pts.push(bez(segs[k][0], segs[k][1], segs[k][2], segs[k][3], i / n));
    var N = pts.length;
    for (i = 0; i < N; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1;
      var t = i / (N - 1), w = w0 + (w1 - w0) * Math.pow(t, 0.6);
      L0.push([pts[i][0] - dy / l * w, pts[i][1] + dx / l * w]); R0.push([pts[i][0] + dy / l * w, pts[i][1] - dx / l * w]);
    }
    return { pts: pts, L: L0, R: R0, outline: L0.concat(R0.reverse()) };
  }
  SP.rayquaza = {
    pal: { main: '#2f8f4e', dark: '#1f6a3a', yellow: '#f2cf3a', red: '#d94a3a', fin: '#3aa25a', iris: '#f2cf3a' },
    gold: { main: 'g2', dark: 'g2', fin: 'g1' },
    draw: function (c) {
      var s = '<g transform="translate(0 8) scale(.96)">';
      var segs = [[[14, 186], [60, 200], [150, 198], [170, 160]], [[170, 160], [188, 124], [150, 102], [112, 116]], [[112, 116], [70, 132], [36, 112], [48, 80]], [[48, 80], [58, 54], [96, 46], [124, 52]]];
      var B = serpent(segs, 4, 19, 14), P = B.pts, N = P.length, i;
      // fins along the outer side
      function fin(idx, len, side) {
        var p = P[idx], q = P[Math.min(N - 1, idx + 2)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(dx * dx + dy * dy) || 1, nx = dy / l * side, ny = -dx / l * side;
        var bw = 7 + idx / N * 6, base1 = [p[0] - dx / l * bw, p[1] - dy / l * bw], base2 = [p[0] + dx / l * bw, p[1] + dy / l * bw];
        var tip = [p[0] + nx * len - dx / l * len * .5, p[1] + ny * len - dy / l * len * .5];
        return CL([base1, [tip[0], tip[1], 1], base2], c.fin, MK([tip, [lerp(tip, base1, .3)[0], lerp(tip, base1, .3)[1]], [lerp(tip, base2, .3)[0], lerp(tip, base2, .3)[1]]], c.yellow));
      }
      s += fin(10, 30, -1) + fin(21, 42, -1) + fin(32, 50, -1) + fin(44, 54, -1) + fin(50, 40, 1);
      // tail fin
      s += K([[8, 180], [0, 160], [20, 182], [2, 200]], c.fin);
      var inner = '';
      for (i = 4; i < N - 2; i += 4) {
        var a = P[i - 1], b = P[i + 1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, t = i / (N - 1), w = 3 + 12 * Math.pow(t, 0.6);
        inner += '<g transform="translate(' + f(P[i][0]) + ' ' + f(P[i][1]) + ') rotate(' + f(ang) + ')">' + CE(0, w * .1, w * .32, w * .9, c.yellow, { sw: 1.4 }) + CE(0, w * .1, w * .12, w * .45, c.dark) + '</g>';
      }
      var back = [];
      for (i = 0; i < N; i++) back.push(lerp(B.L[i], P[i], .35));
      inner += L(back, { color: c.dark, w: 4, op: .55, nojit: 1 });
      s += CL(B.outline.map(function (p) { return [p[0], p[1]]; }), c.main, inner, { nojit: 1 });
      // head: long horns streaming back, jaw, mouth markings
      s += '<g transform="translate(124 54) scale(1.2) translate(-130 -50)">';
      s += T('M128 38 C 110 16, 86 4, 58 8', c.main, 6) + K([[60, 2], [44, 8], [60, 14]], c.yellow, { sw: SW * .7 });
      s += T('M134 46 C 114 34, 96 24, 74 26', c.dark, 4.5) + K([[76, 21], [62, 26], [76, 31]], c.yellow, { sw: SW * .7 });
      s += K([[136, 34], [124, 18], [142, 28]], c.fin);
      s += CL([[114, 56], [120, 36], [146, 26], [172, 28], [198, 38, 1], [182, 47], [196, 57, 1], [168, 66], [140, 68], [120, 64]], c.main,
        L([[150, 50], [168, 48], [194, 47]], { color: c.yellow, w: 3, nojit: 1 }) + L([[146, 58], [170, 58]], { color: c.red, w: 2.4, nojit: 1 }) +
        M([[130, 36], [146, 32], [138, 42]], c.yellow, { op: .9 }));
      s += aeye(156, 41, 5.5, 3.6, c.iris, { tilt: 8, ir: 2.8, pr: .55, lidw: 1.1 });
      s += CE(190, 43, 1.1, .9, INK);
      s += K([[136, 60], [128, 74], [142, 64]], c.fin) + K([[146, 62], [144, 76], [154, 64]], c.fin) + '</g></g>';
      return s;
    }
  };

  // ---- mega rayquaza: darker body, gold markings, glowing sparkles ----
  SP.rayquaza_mega = {
    pal: { main: '#1f5a34', dark: '#123f24', yellow: '#ffd84a', red: '#e8503a', fin: '#2e8048', iris: '#ffe066' },
    gold: { main: 'g2', dark: 'g2', fin: 'g1' },
    draw: function (c) {
      return SP.rayquaza.draw(c) + '<g opacity=".95">' + sparkleShape(40, 40, 6, '#ffe066', { sw: 1.6 }) + sparkleShape(182, 92, 5, '#ffe066', { sw: 1.4 }) + sparkleShape(96, 172, 5, '#ffe066', { sw: 1.4 }) + '</g>';
    }
  };

  // ---- zygarde (퍼펙트폼): 우뚝 선 근육질 거인, 어깨에서 땅까지 늘어진 망토 날개, 가슴 지그재그 줄, 초록·흰 육각형 ----
  SP.zygarde = {
    pal: { main: '#5a5650', dark: '#3a3733', hi: '#7d776d', cape: '#433e39', blue: '#3c6fc4', lime: '#a6e34c', white: '#f6f6ee', red: '#d8432f', orange: '#f08a2c', mask: '#ece8dc', iris: '#5fe0d8' },
    gold: { main: 'g2', dark: 'g2', hi: 'g1', cape: 'g2', mask: 'g3' },
    draw: function (c) {
      var s = '';
      function hp(cx, cy, r, rot) { var p = [], a0 = (rot == null ? 30 : rot) * Math.PI / 180; for (var k = 0; k < 6; k++) { var a = a0 + k * Math.PI / 3; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1]); } return p; }
      function hx(cx, cy, r, fill, o) { o = o || {}; return S(hp(cx, cy, r, o.rot), fill, { sw: o.sw == null ? 1.5 : o.sw, nojit: 1, noshadow: 1 }) + (o.shine === false ? '' : M(hp(cx - r * .18, cy - r * .2, r * .42, o.rot), '#fff', { op: .45, nojit: 1 })); }
      function claw(x, y, dx, dy, len) { var tx = x + dx * len, ty = y + dy * len, nx = -dy * 3.2, ny = dx * 3.2; return S([[x + nx, y + ny], [lerp([x, y], [tx, ty], .6)[0] + nx * .5 + dx * 2, lerp([x, y], [tx, ty], .6)[1] + ny * .5 + dy * 2], [tx, ty, 1], [x - nx * .6, y - ny * .6]], c.white, { sw: 1.6 }); }
      // ===== 망토 날개 (뒤) =====
      // 왼쪽: 어깨에서 땅까지 늘어짐, 파란 안감이 보임
      s += CL([[74, 52], [60, 38, 1], [44, 52], [28, 80], [16, 118], [6, 160], [1, 196, 1], [16, 186], [26, 197, 1], [38, 184], [50, 196, 1], [56, 170], [64, 132], [72, 96], [80, 70]], c.cape,
        M([[74, 60], [60, 90], [42, 130], [26, 168], [18, 198], [52, 198], [58, 168], [66, 128], [76, 92], [82, 66]], c.blue) + M([[72, 68], [58, 100], [42, 140], [30, 176], [38, 178], [52, 142], [66, 104], [78, 72]], '#6d9be0', { op: .7 }) + M(oval(60, 70, 22, 60, -12, 10), '#6a635b', { op: .3 }) +
        L([[64, 104], [48, 144], [36, 186]], { color: '#24488a', w: 2, op: .8 }) + L([[70, 112], [58, 150], [50, 190]], { color: '#24488a', w: 1.6, op: .6 }) +
        L([[44, 70], [32, 110], [24, 150]], { color: '#4a4640', w: 2.2, op: .8 }) + L([[56, 60], [42, 104], [32, 150], [26, 184]], { color: '#4a4640', w: 1.6, op: .6 }));
      // 오른쪽: 더 길게 끌림, 빨간 X 무늬 + 주황 육각형
      s += CL([[126, 52], [140, 38, 1], [160, 52], [180, 80], [194, 116], [199, 156], [199, 196, 1], [184, 186], [174, 197, 1], [162, 184], [150, 196, 1], [146, 168], [138, 128], [130, 90], [122, 68]], c.cape,
        MK([[173, 106], [180, 102], [196, 136], [189, 140]], c.red) + MK([[190, 102], [197, 107], [180, 142], [173, 137]], c.red) + M(oval(140, 70, 22, 60, 12, 10), '#6a635b', { op: .35 }) +
        L([[150, 66], [168, 100], [180, 140], [188, 178]], { color: '#4a4640', w: 2.2, op: .8 }) + L([[140, 74], [152, 120], [160, 160], [164, 186]], { color: '#4a4640', w: 1.6, op: .6 }));
      s += hx(174, 172, 7.5, c.orange);
      // ===== 꼬리 (뒤, 왼쪽 땅으로) =====
      var tail = serpent([[[100, 140], [94, 168], [100, 188], [124, 194]]], 8, 2, 12);
      s += CL(tail.outline.map(function (p) { return [p[0], p[1]]; }), c.main, L(tail.pts.slice(2), { color: c.dark, w: 2, op: .8, nojit: 1 }), { nojit: 1 });
      s += hx(98, 172, 3.4, c.lime) + hx(108, 189, 2.8, c.lime);
      // ===== 다리 (넓게 버팀) =====
      // 왼다리
      s += CL([[90, 124], [100, 134], [96, 150], [84, 164], [80, 178], [86, 188], [84, 196, 1], [52, 196, 1], [54, 186], [60, 176], [58, 160], [62, 140], [74, 126]], c.main,
        M([[62, 140], [72, 130], [70, 160], [64, 178], [56, 186], [58, 170]], c.hi, { op: .8 }) + M([[92, 136], [100, 134], [96, 152], [84, 164], [82, 180], [76, 176], [80, 158]], c.dark, { op: .7 }) +
        hx(76, 140, 4.5, c.lime));
      s += hx(70, 162, 7.5, c.white) + hx(58, 192, 5, c.white, { rot: 0 }) + hx(70, 193, 5, c.white, { rot: 0 }) + hx(81, 192, 4.4, c.white, { rot: 0 });
      // 오른다리 (가까움, 조금 더 큼)
      s += CL([[110, 124], [100, 134], [104, 150], [116, 164], [120, 178], [114, 188], [116, 196, 1], [150, 196, 1], [148, 186], [142, 176], [144, 160], [140, 140], [126, 126]], c.main,
        M([[104, 136], [114, 134], [122, 150], [126, 170], [120, 186], [116, 178], [116, 162], [106, 150]], c.hi, { op: .7 }) + M([[140, 142], [144, 160], [146, 184], [138, 176], [136, 158], [132, 140]], c.dark, { op: .7 }) +
        hx(124, 140, 4.5, c.lime));
      s += hx(130, 162, 7.5, c.white) + hx(120, 193, 4.4, c.white, { rot: 0 }) + hx(131, 193, 5, c.white, { rot: 0 }) + hx(143, 192, 5, c.white, { rot: 0 });
      // ===== 몸통: 커다란 통가슴 → 잘록한 허리 → 골반 =====
      var torso = [[60, 64], [78, 52], [100, 49], [122, 52], [140, 64], [146, 82], [138, 100], [124, 110], [116, 122], [118, 134], [108, 142], [100, 144], [92, 142], [82, 134], [84, 122], [76, 110], [62, 100], [54, 82]];
      var tin = M([[54, 60], [100, 46], [100, 104], [80, 108], [58, 96]], c.hi, { op: .55 }) +
        M([[100, 92], [140, 90], [128, 110], [118, 124], [118, 146], [100, 146]], c.dark, { op: .65 }) +
        // 가슴 근육 갈라짐
        L([[100, 60], [100, 94]], { color: c.dark, w: 2, op: .8 }) + L([[70, 96], [86, 102], [100, 98], [114, 102], [130, 96]], { color: c.dark, w: 2.4, op: .9 }) +
        // 배 근육 마디
        L([[88, 116], [100, 113], [112, 116]], { color: c.dark, w: 1.8, op: .8 }) + L([[89, 128], [100, 125], [111, 128]], { color: c.dark, w: 1.8, op: .8 }) +
        // 가슴 지그재그 줄 (흰·주황·파랑·빨강)
        T('M60 76 L70 86 L80 74', c.white, 3.6) + T('M80 74 L90 87 L100 75', c.orange, 3.6) + T('M100 75 L110 87 L120 74', c.blue, 3.6) + T('M120 74 L130 86 L142 74', c.red, 3.6);
      s += CL(torso, c.main, tin);
      // 가슴·배 초록 육각형
      s += hx(84, 62, 4.6, c.lime) + hx(116, 62, 4.6, c.lime) + hx(100, 58, 3.4, c.lime) + hx(80, 96, 3.6, c.lime) + hx(120, 96, 3.6, c.lime);
      s += S([[92, 104], [96, 100], [100, 104], [104, 100], [108, 104], [106, 110], [103, 113], [103, 128], [106, 131], [108, 137], [104, 141], [100, 137], [96, 141], [92, 137], [94, 131], [97, 128], [97, 113], [94, 110]], c.lime, { sw: 1.6, noshadow: 1, nojit: 1 }) + M([[96, 103], [99, 106], [98, 126], [96, 132]], '#fff', { op: .4, nojit: 1 });
      // ===== 머리: 작고, 왕관 같은 뾰족 볏 + 하얀 가면 얼굴 =====
      s += K([[88, 40], [80, 22], [91, 30], [92, 10], [99, 26], [104, 6], [108, 26], [117, 12], [114, 32], [124, 26], [114, 44]], c.dark);
      s += CL([[90, 38], [96, 28], [106, 28], [112, 38], [110, 50], [101, 56], [92, 50]], c.main,
        M([[93, 36], [101, 33], [109, 36], [108, 47], [101, 53], [94, 47]], c.mask) + M([[101, 33], [109, 36], [108, 47], [101, 53]], '#c9c3b2', { op: .7 }));
      s += aeye(97.2, 42, 2.4, 1.5, c.iris, { tilt: 14, ir: 1.5, pr: .45, lidw: .8, pupil: '#1f4a50' }) + aeye(105.2, 42, 2.4, 1.5, c.iris, { tilt: -14, ir: 1.5, pr: .45, lidw: .8, pupil: '#1f4a50' });
      s += hx(101, 32, 2.4, c.lime, { sw: 1.1, shine: false });
      // ===== 어깨 (크고 둥근 근육) =====
      s += CL(oval(56, 70, 19, 15, -18, 12), c.main, M(oval(50, 64, 12, 7, -18, 10), c.hi, { op: .8 }) + M(oval(60, 80, 16, 6, -18, 10), c.dark, { op: .6 }));
      s += CL(oval(144, 70, 19, 15, 18, 12), c.main, M(oval(138, 64, 12, 7, 18, 10), c.hi, { op: .8 }) + M(oval(140, 80, 16, 6, 18, 10), c.dark, { op: .6 }));
      s += hx(51, 66, 6.2, c.lime) + hx(63, 75, 4.6, c.lime) + hx(44, 77, 3.8, c.lime) + hx(60, 61, 3.2, c.lime);
      s += hx(149, 66, 6.2, c.lime) + hx(137, 75, 4.6, c.lime) + hx(156, 77, 3.8, c.lime) + hx(140, 61, 3.2, c.lime);
      // ===== 팔 =====
      // 왼팔: 몸 옆으로 내려와 흰 발톱을 펼침
      s += CL([[42, 76], [58, 82], [56, 100], [52, 118], [46, 132], [34, 130], [34, 112], [36, 94]], c.main,
        M([[34, 90], [44, 82], [42, 120], [34, 128]], c.hi, { op: .7 }) + M([[52, 92], [58, 90], [52, 124], [46, 132]], c.dark, { op: .6 }));
      s += hx(46, 100, 4, c.lime) + hx(42, 116, 3.4, c.lime);
      s += CL([[32, 124], [48, 124], [50, 136], [40, 142], [30, 136]], c.dark, '');
      s += claw(32, 136, -.45, .9, 14) + claw(40, 140, -.1, 1, 15) + claw(48, 136, .3, .95, 13);
      // 오른팔 (가까움): 굵은 팔뚝, 주먹 쥐고 흰 발톱
      s += CL([[158, 76], [142, 82], [144, 100], [148, 118], [154, 134], [168, 130], [166, 112], [164, 94]], c.main,
        M([[142, 84], [150, 84], [154, 120], [156, 134], [148, 122]], c.hi, { op: .7 }) + M([[160, 90], [168, 100], [168, 130], [160, 126]], c.dark, { op: .6 }));
      s += hx(156, 100, 4, c.lime) + hx(160, 116, 3.4, c.lime);
      s += CL([[150, 128], [168, 126], [172, 138], [162, 146], [150, 142]], c.dark, '');
      s += claw(152, 142, -.3, .95, 13) + claw(160, 144, .1, 1, 15) + claw(168, 140, .45, .9, 14);
      s += hx(160, 132, 3.2, c.white, { sw: 1.2 });
      return s;
    }
  };

  // ---- kyogre ----
  function kyogreBody(c, primal) {
    var s = '';
    function mk(pts, w) { return primal ? glowLine(pts, c.mark, w * .8) : L(pts, { color: c.mark, w: w }); }
    // far (upper) pectoral fin sweeping back
    s += CL(primal ? [[118, 84], [96, 58], [66, 36], [30, 24], [44, 36], [22, 40], [52, 52], [36, 60], [70, 70], [92, 92]] : [[116, 84], [94, 58], [64, 38], [30, 28], [48, 44], [72, 66], [90, 90]], c.dark,
      M([[20, 20], [66, 34], [62, 44], [30, 34]], c.fin) + mk([[108, 80], [80, 58], [52, 42]], 3));
    // tail flukes
    s += CL([[40, 106], [14, 88], [2, 94], [18, 112], [4, 130], [14, 136], [42, 122]], c.dark, M([[0, 84], [16, 90], [12, 100]], c.fin) + M([[0, 140], [16, 132], [14, 124]], c.fin));
    // small rear fin
    s += S([[74, 128], [60, 148], [46, 154], [54, 140], [62, 126]], c.dark);
    // body
    var inner = M([[118, 140], [150, 136], [184, 124], [200, 112], [200, 160], [118, 160]], c.belly) +
      mk([[52, 100], [84, 92], [104, 100], [130, 90]], 3.6) + mk([[62, 120], [92, 126], [120, 118], [140, 124]], 3.4) +
      mk([[148, 90], [162, 86], [176, 92]], 3.2) + mk([[150, 106], [164, 108], [178, 102]], 3);
    if (!primal) inner += C(160, 130, 2.6, '#fff', { sw: 1 }) + C(170, 128, 2.2, '#fff', { sw: 1 });
    s += CL([[30, 110], [56, 90], [104, 78], [148, 80], [176, 88], [194, 104], [192, 124], [168, 138], [118, 144], [68, 136], [38, 122]], c.main, inner);
    s += CE(92, 86, 22, 4, '#fff', { op: .22, rot: -4 });
    s += aeye(164, 97, 5.6, 4, c.iris, { tilt: 4, ir: 2.8, lidw: 1, pupil: '#1a2240' });
    s += L([[150, 128], [174, 124], [192, 112]], { w: 2.2 });
    // near (lower) pectoral fin sweeping back-down
    s += CL(primal ? [[126, 128], [104, 156], [72, 178], [34, 192], [50, 178], [26, 176], [58, 164], [46, 156], [82, 148], [100, 126]] : [[126, 128], [104, 156], [74, 176], [36, 188], [54, 172], [80, 150], [98, 126]], c.main,
      M([[20, 196], [60, 172], [70, 182], [30, 200]], c.fin) + mk([[116, 134], [90, 158], [58, 176]], 3));
    return s;
  }
  SP.kyogre = {
    pal: { main: '#2f63c4', dark: '#244c9c', belly: '#f2f0ea', fin: '#f4f2ec', mark: '#e0483c', iris: '#f6d64a' },
    gold: { main: 'g2', dark: 'g2' },
    draw: function (c) { return kyogreBody(c, false); }
  };
  SP.kyogre_primal = {
    pal: { main: '#3346a8', dark: '#28307e', belly: '#d8e4f6', fin: '#c8f4ff', mark: '#6ff0ff', iris: '#ffffff' },
    gold: { main: 'g2', dark: 'g2', fin: 'g3' },
    draw: function (c) {
      var s = kyogreBody(c, true);
      s += '<g opacity=".9">' + sparkleShape(110, 40, 6, '#c8f4ff', { sw: 1.6 }) + sparkleShape(186, 160, 5, '#c8f4ff', { sw: 1.4 }) + '</g>';
      return s;
    }
  };

  // ---- groudon: hunched kaiju, head low and forward ----
  function groudonBody(c, primal) {
    var s = '';
    function mk(pts, w) { return primal ? glowLine(pts, c.mark, w * .8) : L(pts, { color: c.mark, w: w }); }
    // tail with spikes
    s += K([[58, 122], [50, 104], [68, 120]], c.spike) + K([[38, 130], [26, 114], [46, 128]], c.spike) + K([[20, 140], [6, 128], [26, 138]], c.spike);
    s += CL([[86, 118], [52, 124], [18, 138], [0, 154], [26, 154], [62, 148], [96, 146]], c.main, mk([[70, 136], [42, 140], [18, 148]], 3) + M([[0, 150], [40, 146], [30, 160], [0, 160]], c.plate));
    // far legs
    s += S([[88, 140], [80, 168], [74, 190], [108, 190], [108, 150]], c.dark) + K([[76, 190], [72, 195], [82, 191]], c.claw, { sw: 1.4 }) + K([[88, 191], [88, 196], [95, 191]], c.claw, { sw: 1.4 });
    // back spikes
    s += K([[86, 86], [70, 66], [96, 78]], c.spike) + K([[104, 74], [94, 50], [116, 68]], c.spike) + K([[124, 68], [122, 44], [136, 66]], c.spike) + K([[76, 104], [56, 92], [80, 116]], c.spike);
    if (primal) s += K([[144, 70], [148, 50], [154, 74]], c.spike) + K([[66, 120], [44, 112], [70, 128]], c.spike);
    // body
    s += CL([[68, 112], [80, 84], [112, 68], [148, 72], [168, 92], [168, 124], [152, 150], [112, 158], [78, 146]], c.main,
      mk([[84, 96], [100, 108], [96, 128], [84, 140]], 4) + mk([[112, 80], [124, 96], [114, 110]], 3.4) + mk([[104, 140], [126, 132], [140, 146]], 3.4) +
      M([[130, 112], [166, 110], [166, 150], [130, 156]], c.belly, { op: .45 }));
    // shoulder plate
    s += CL([[124, 78], [150, 70], [170, 84], [166, 102], [138, 104], [124, 94]], c.plate, mk([[134, 86], [154, 82], [160, 94]], 2.6));
    // near hind leg (big thigh) with knee plate
    s += CL([[110, 130], [146, 126], [162, 152], [158, 178], [166, 190], [118, 190], [126, 170], [112, 152]], c.main,
      M([[136, 140], [160, 146], [164, 164], [146, 168]], c.plate) + mk([[140, 150], [154, 160]], 2.4));
    s += K([[120, 190], [116, 196], [128, 191]], c.claw, { sw: 1.4 }) + K([[136, 191], [136, 197], [144, 191]], c.claw, { sw: 1.4 }) + K([[152, 191], [156, 197], [160, 190]], c.claw, { sw: 1.4 });
    // head (low, forward)
    s += CL([[150, 92], [158, 76], [178, 70], [194, 78], [199, 96], [190, 108], [168, 108], [154, 104]], c.main,
      M([[158, 74], [184, 70], [194, 80], [176, 84], [160, 86]], c.plate) + mk([[166, 88], [176, 92]], 2.2) + M([[170, 100], [200, 94], [200, 112], [170, 112]], c.belly, { op: .55 }));
    s += aeye(182, 88, 4.6, 3, c.iris, { tilt: 12, ir: 2.2, lidw: 1.3, pupil: '#2a1208' });
    s += L([[174, 104], [186, 103], [197, 98]], { w: 2 }) + K([[182, 103], [184, 107], [186, 103]], '#fff', { sw: 1 });
    // near arm with plated forearm and big claws
    s += CL([[140, 100], [164, 108], [180, 130], [174, 146], [158, 136], [144, 120]], c.main, M([[160, 116], [182, 128], [176, 146], [160, 134]], c.plate) + mk([[164, 124], [172, 134]], 2.2));
    s += K([[166, 144], [170, 156], [174, 144]], c.claw, { sw: 1.4 }) + K([[174, 144], [182, 154], [182, 140]], c.claw, { sw: 1.4 }) + K([[180, 136], [192, 142], [184, 130]], c.claw, { sw: 1.4 });
    return s;
  }
  SP.groudon = {
    pal: { main: '#d8453a', dark: '#a83228', belly: '#f0b89a', plate: '#e2ddd4', spike: '#c23a30', claw: '#f2ede4', mark: '#35302e', iris: '#f6d64a' },
    gold: { main: 'g1', dark: 'g2', plate: 'g3' },
    draw: function (c) { return groudonBody(c, false); }
  };
  SP.groudon_primal = {
    pal: { main: '#c22c24', dark: '#8c1e1a', belly: '#e8987a', plate: '#3a3234', spike: '#2e2628', claw: '#f2ede4', mark: '#ffd23a', iris: '#ffffff' },
    gold: { main: 'g1', dark: 'g2', plate: 'g2' },
    draw: function (c) {
      var s = groudonBody(c, true);
      s += '<g opacity=".9">' + sparkleShape(30, 110, 5, '#ffe28a', { sw: 1.4 }) + sparkleShape(176, 20, 6, '#ffe28a', { sw: 1.6 }) + '</g>';
      return s;
    }
  };

  // ---- dialga: tall steel sauropod ----
  SP.dialga = {
    pal: { main: '#3f60a0', dark: '#2a4372', steel: '#bcc8d8', fin: '#8fb0e0', line: '#73dcff', gem: '#a8ecff', claw: '#dde2ea', eye: '#e04040' },
    gold: { main: 'g2', dark: 'g2', steel: 'g1', fin: 'g3' },
    draw: function (c) {
      var s = '';
      s += CL([[64, 118], [30, 104], [2, 98], [22, 116], [6, 130], [40, 134], [68, 138]], c.main, L([[56, 120], [18, 110]], { color: c.line, w: 2.4 }));
      s += K([[68, 108], [50, 62], [86, 98]], c.fin) + K([[86, 98], [78, 46], [104, 92]], c.fin) + K([[104, 92], [104, 50], [120, 90]], c.fin);
      s += L([[70, 102], [56, 70]], { color: c.line, w: 2 }) + L([[88, 94], [82, 58]], { color: c.line, w: 2 }) + L([[106, 88], [106, 60]], { color: c.line, w: 2 });
      s += S([[70, 130], [64, 170], [58, 192], [84, 192], [88, 136]], c.dark) + S([[130, 128], [136, 170], [132, 192], [154, 192], [152, 132]], c.dark);
      s += CL([[54, 124], [66, 100], [104, 88], [140, 94], [158, 114], [150, 140], [104, 148], [66, 144]], c.main,
        L([[64, 112], [90, 102], [120, 104]], { color: c.line, w: 2.6 }) + L([[76, 134], [112, 138]], { color: c.line, w: 2.6 }));
      s += CL([[78, 132], [98, 130], [100, 166], [96, 194], [66, 194], [74, 168]], c.main, M([[60, 160], [110, 156], [110, 166], [60, 172]], c.steel));
      s += K([[66, 194], [64, 199], [72, 195]], c.claw, { sw: 1.3 }) + K([[78, 195], [78, 200], [85, 195]], c.claw, { sw: 1.3 });
      s += CL([[134, 124], [158, 126], [162, 164], [160, 194], [130, 194], [138, 164]], c.main, M([[120, 158], [170, 154], [170, 164], [120, 170]], c.steel));
      s += K([[130, 194], [128, 199], [136, 195]], c.claw, { sw: 1.3 }) + K([[144, 195], [144, 200], [151, 195]], c.claw, { sw: 1.3 }) + K([[156, 194], [160, 199], [162, 193]], c.claw, { sw: 1.3 });
      s += K([[132, 76], [114, 66], [134, 66]], c.steel) + K([[138, 60], [122, 48], [142, 50]], c.steel);
      s += CL([[126, 104], [130, 72], [144, 42], [164, 42], [158, 76], [154, 106]], c.main, L([[138, 96], [142, 70], [152, 48]], { color: c.line, w: 2.4 }));
      s += S([[134, 98], [158, 94], [166, 118], [154, 138], [134, 130]], c.steel);
      s += K([[150, 104], [158, 116], [150, 128], [142, 116]], c.gem, { sw: SW * .8 }) + C(150, 116, 2.4, '#fff', { op: .9 });
      s += K([[158, 28], [148, 4], [170, 22]], c.steel) + K([[150, 32], [134, 18], [154, 24]], c.steel);
      s += S([[144, 42], [154, 28], [174, 22], [190, 30], [200, 42, 1], [182, 48], [160, 52]], c.main);
      s += L([[156, 44], [176, 40], [196, 42]], { color: c.line, w: 2 });
      s += K([[168, 30], [176, 28], [178, 33], [170, 35]], c.eye, { sw: SW * .5 }) + C(174, 30.5, 1.1, '#fff');
      return s;
    }
  };
  SP.dialga_origin = {
    pal: { main: '#2c4282', dark: '#1d2c5a', steel: '#c9d4e4', fin: '#7fa0dc', gold: '#e0b850', line: '#7ff0ff', gem: '#c6f6ff', claw: '#e8e2c8', eye: '#ff5040' },
    gold: { main: 'g2', dark: 'g2', steel: 'g3', gold: 'g1' },
    draw: function (c) {
      var s = '';
      s += CL([[82, 152], [46, 162], [8, 174], [34, 180], [84, 174]], c.main, L([[70, 162], [30, 172]], { color: c.line, w: 2.4 }));
      s += CL([[84, 100], [48, 46], [96, 84]], c.fin, MK([[40, 30], [70, 44], [60, 60]], c.gold)) + CL([[96, 88], [74, 20], [110, 76]], c.fin, MK([[64, 10], [92, 26], [82, 40]], c.gold)) + CL([[110, 78], [108, 8], [124, 70]], c.fin, MK([[98, 0], [124, 4], [116, 26]], c.gold));
      s += L([[88, 94], [56, 54]], { color: c.line, w: 2 }) + L([[100, 82], [80, 30]], { color: c.line, w: 2 }) + L([[112, 72], [110, 20]], { color: c.line, w: 2 });
      s += S([[90, 150], [80, 178], [74, 196], [108, 196], [108, 156]], c.dark);
      s += CL([[94, 80], [82, 110], [86, 150], [110, 164], [136, 152], [144, 116], [134, 84]], c.main,
        L([[90, 112], [104, 126], [100, 146]], { color: c.line, w: 2.6 }));
      s += CL([[104, 144], [132, 144], [140, 176], [136, 197], [102, 197], [112, 176]], c.main, M([[96, 166], [146, 162], [146, 172], [96, 178]], c.gold));
      s += K([[104, 197], [102, 201], [110, 197]], c.claw, { sw: 1.3 }) + K([[118, 197], [118, 202], [125, 197]], c.claw, { sw: 1.3 }) + K([[132, 197], [136, 201], [138, 196]], c.claw, { sw: 1.3 });
      s += S([[116, 92], [142, 88], [150, 114], [140, 136], [118, 128]], c.steel) + K([[134, 98], [142, 112], [134, 126], [126, 112]], c.gem, { sw: SW * .8 }) + C(134, 112, 2.4, '#fff');
      s += C(134, 112, 13, 'none', { sw: 1.6, stroke: c.gold, op: .9 });
      s += CL([[108, 84], [112, 56], [128, 34], [148, 36], [138, 62], [134, 88]], c.main, L([[120, 78], [124, 56], [136, 40]], { color: c.line, w: 2.4 }));
      s += K([[146, 22], [132, -2], [162, 16]], c.steel) + K([[136, 26], [114, 8], [142, 18]], c.gold) + K([[162, 18], [170, 0], [174, 22]], c.gold);
      s += S([[128, 36], [140, 20], [162, 14], [180, 22], [196, 34, 1], [178, 40], [152, 44]], c.main);
      s += L([[146, 36], [168, 32], [192, 34]], { color: c.line, w: 2 });
      s += K([[158, 22], [166, 20], [168, 25], [160, 27]], c.eye, { sw: SW * .5 }) + C(164, 22.5, 1.1, '#fff');
      s += S([[132, 100], [158, 94], [180, 104], [178, 116], [156, 112], [136, 116]], c.main) + K([[178, 104], [190, 106], [180, 112]], c.gold, { sw: SW * .7 }) + K([[178, 112], [188, 118], [176, 117]], c.gold, { sw: SW * .7 });
      return s;
    }
  };

  // ---- origin palkia: quadruped with big wing fins ----
  SP.palkia_origin = {
    pal: { main: '#f1ebf8', dark: '#b9a2dc', stripe: '#ec6fa3', armor: '#8a6fc4', pearl: '#ff86b6', eye: '#c43c5a', claw: '#f4f0fa', wing: '#cdbbe8' },
    gold: { main: 'g3', dark: 'g2', armor: 'g1' },
    draw: function (c) {
      var s = '';
      s += CL([[96, 96], [66, 58], [26, 26], [38, 58], [8, 66], [46, 86], [22, 104], [74, 110]], c.wing, L([[90, 96], [32, 32]], { color: c.stripe, w: 2.6 }) + L([[86, 100], [14, 68]], { color: c.stripe, w: 2.2 }) + L([[82, 104], [28, 104]], { color: c.stripe, w: 2.2 }));
      s += CL([[62, 124], [30, 130], [2, 146], [30, 150], [66, 142]], c.main, L([[48, 132], [52, 142]], { color: c.stripe, w: 3 }) + L([[24, 140], [28, 148]], { color: c.stripe, w: 3 }));
      s += S([[70, 132], [64, 170], [58, 192], [84, 192], [88, 138]], c.dark) + S([[130, 130], [136, 170], [132, 192], [154, 192], [152, 134]], c.dark);
      s += CL([[56, 124], [70, 102], [110, 94], [146, 100], [160, 120], [150, 142], [104, 150], [66, 144]], c.main,
        L([[80, 110], [84, 140]], { color: c.stripe, w: 3 }) + L([[100, 104], [104, 146]], { color: c.stripe, w: 3 }) + L([[120, 104], [122, 146]], { color: c.stripe, w: 3 }));
      s += CL([[118, 100], [140, 64], [176, 38], [168, 72], [198, 76], [164, 96], [136, 112]], c.wing, L([[130, 100], [170, 48]], { color: c.stripe, w: 2.6 }) + L([[136, 104], [190, 80]], { color: c.stripe, w: 2.2 }));
      s += CL([[78, 134], [98, 132], [100, 166], [96, 194], [66, 194], [74, 168]], c.main, L([[70, 164], [100, 160]], { color: c.stripe, w: 3 }));
      s += K([[66, 194], [64, 199], [72, 195]], c.claw, { sw: 1.3 }) + K([[80, 195], [80, 200], [87, 195]], c.claw, { sw: 1.3 });
      s += CL([[134, 126], [158, 128], [162, 164], [160, 194], [130, 194], [138, 164]], c.main, L([[132, 160], [162, 156]], { color: c.stripe, w: 3 }));
      s += K([[130, 194], [128, 199], [136, 195]], c.claw, { sw: 1.3 }) + K([[146, 195], [146, 200], [153, 195]], c.claw, { sw: 1.3 });
      s += CL([[128, 106], [132, 74], [146, 44], [166, 44], [158, 80], [154, 110]], c.main, L([[140, 98], [144, 70], [154, 50]], { color: c.stripe, w: 2.6 }));
      s += S([[124, 100], [140, 92], [158, 102], [156, 122], [138, 126], [124, 116]], c.armor) + C(141, 109, 9, c.pearl, {}) + C(138, 105.5, 3, '#fff');
      s += K([[156, 34], [144, 10], [168, 28]], c.stripe, { sw: SW * .8 });
      s += S([[146, 46], [156, 32], [176, 28], [198, 36, 1], [180, 46], [160, 52]], c.main);
      s += L([[156, 38], [174, 34], [190, 36]], { color: c.stripe, w: 2.2 });
      s += K([[170, 36], [178, 34], [180, 39], [172, 41]], c.eye, { sw: SW * .5 }) + C(176, 36.5, 1.1, '#fff');
      return s;
    }
  };

  SP.magnezone = {
    pal: { main: '#b4bcc8', dark: '#7f8999', ring: '#98a2b2', bolt: '#f2cf4a', red: '#e0483c', blue: '#4a7ee0', iris: '#2b2622' },
    gold: { main: 'g1', dark: 'g2', ring: 'g2' },
    draw: function (c) {
      var s = '';
      function magnet(x, y, sc, rot) {
        var g = '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sc + ')">';
        g += T('M-11 -6 L-11 6 A11 11 0 0 0 11 6 L11 -6', c.dark, 8, { cap: 'butt' });
        g += K([[-15, -6], [-7, -6], [-7, -14], [-15, -14]], c.red, { sw: SW * .8, nojit: 1 }) + K([[7, -6], [15, -6], [15, -14], [7, -14]], c.blue, { sw: SW * .8, nojit: 1 });
        return g + '</g>';
      }
      s += T('M100 70 L100 34', c.dark, 4) + C(100, 30, 6, c.bolt, {});
      s += CE(100, 112, 94, 26, c.dark, { sw: SW });
      s += CE(100, 112, 80, 18, c.ring, { sw: SW * .7 });
      s += magnet(30, 150, 1.05, 20) + magnet(170, 150, 1.05, -20);
      s += O(26, 118, 17, 15, c.main) + C(28, 117, 6, '#fff', {}) + C(29, 117, 3, INK) + C(30.5, 115.5, 1.1, '#fff');
      s += O(174, 118, 17, 15, c.main) + C(172, 117, 6, '#fff', {}) + C(173, 117, 3, INK) + C(174.5, 115.5, 1.1, '#fff');
      s += S([[56, 112], [60, 82], [80, 64], [100, 60], [120, 64], [140, 82], [144, 112]], c.main);
      s += CE(84, 74, 10, 5, '#fff', { op: .35, rot: -30 });
      s += O(100, 90, 17, 16, '#fff', { flat: 1 }) + C(103, 91, 8.5, c.iris) + C(106, 87.5, 3, '#fff');
      s += '<path d="M8 112 A92 26 0 0 0 192 112" fill="none" stroke="' + INK + '" stroke-width="' + (SW * 2.6) + '"/><path d="M8 112 A92 26 0 0 0 192 112" fill="none" stroke="' + c.ring + '" stroke-width="' + SW * 1.2 + '"/>';
      s += C(56, 128, 3, c.bolt, {}) + C(100, 136, 3, c.bolt, {}) + C(144, 128, 3, c.bolt, {});
      s += K([[96, 140], [100, 160], [104, 140]], c.dark, { sw: SW * .8 });
      return s;
    }
  };

  // ---- deoxys (노말폼): 주황·청록 외계 몸, 가슴의 보라 수정체, 리본처럼 꼬인 촉수 팔 두 가닥, 줄무늬 머리 ----
  SP.deoxys = {
    pal: { main: '#e0603a', dark: '#b2432a', teal: '#3fb6b0', tealDark: '#277f84', core: '#8a4cc8', coreHi: '#e2c8fa', eye: '#3fb6b0' },
    gold: { main: 'g1', dark: 'g2', teal: 'g3', tealDark: 'g2' },
    draw: function (c) {
      var s = '';
      function ribbon(a, b, wa, wb, tipA, tipB) {
        return T(a, c.dark, wa) + T(b, c.tealDark, wb) + T(a, c.main, wa * .55) + K(tipA, c.main, { sw: SW * .7 }) + K(tipB, c.teal, { sw: SW * .7 });
      }
      // 뒤쪽 팔: 왼쪽 아래로 흘러내리는 촉수
      s += ribbon('M80 72 C 48 74, 32 104, 50 124 C 68 144, 60 168, 32 182', 'M82 78 C 56 90, 46 112, 62 130 C 78 150, 62 174, 42 190', 8, 5,
        [[34, 178], [16, 190, 1], [32, 186]], [[44, 186], [30, 199, 1], [42, 194]]);
      // 다리: 가늘고 긴 다리, 바깥은 주황 · 안쪽 청록 줄
      s += CL([[84, 116], [100, 120], [98, 148], [93, 174], [96, 197, 1], [74, 197, 1], [80, 174], [80, 146]], c.main,
        M([[92, 130], [100, 130], [98, 150], [94, 176], [96, 198], [88, 198], [88, 172], [92, 150]], c.teal) + M([[80, 120], [86, 122], [84, 150], [80, 176], [76, 176]], c.dark, { op: .55 }) +
        L([[82, 158], [96, 160]], { color: c.tealDark, w: 1.8, op: .8 }));
      s += CL([[104, 118], [118, 114], [124, 146], [126, 172], [132, 197, 1], [110, 197, 1], [112, 172], [106, 146]], c.main,
        M([[112, 128], [120, 126], [124, 150], [126, 176], [132, 198], [122, 198], [118, 172], [114, 148]], c.teal) + M([[104, 120], [110, 122], [110, 150], [108, 176], [104, 170]], c.dark, { op: .45 }) +
        L([[110, 158], [124, 158]], { color: c.tealDark, w: 1.8, op: .8 }));
      // 몸통: 어깨가 넓고 허리가 잘록, 가운데 청록 판
      s += CL([[72, 74], [84, 62], [100, 58], [118, 62], [130, 74], [124, 92], [116, 106], [112, 124], [90, 124], [86, 106], [78, 92]], c.main,
        M([[90, 68], [110, 68], [114, 92], [106, 122], [94, 122], [86, 92]], c.teal) +
        M([[118, 64], [130, 76], [122, 96], [114, 122], [108, 122], [114, 98], [120, 80]], c.dark, { op: .6 }) +
        M([[74, 74], [86, 64], [88, 86], [80, 90]], '#fff', { op: .2 }) +
        L([[94, 104], [100, 108], [106, 104]], { color: c.tealDark, w: 1.6, op: .8 }) + L([[95, 114], [100, 117], [105, 114]], { color: c.tealDark, w: 1.6, op: .8 }));
      // 가슴 수정체 (보라, 빛남)
      s += '<path d="M100 72 L109 84 L100 98 L91 84Z" fill="' + c.core + '" opacity=".3" transform="translate(100 85) scale(1.7) translate(-100 -85)"/>';
      s += K([[100, 73], [109, 84], [100, 97], [91, 84]], c.core, { sw: SW * .7 }) + MK([[100, 75], [105, 83], [100, 86], [95, 82]], c.coreHi, { op: .8 }) + C(98, 80, 1.4, '#fff');
      // 머리: 뒤로 솟은 투구 모양, 청록·주황 줄무늬
      s += CL([[88, 60], [84, 42], [88, 24], [98, 10], [110, 8], [118, 18], [118, 36], [114, 52], [106, 62], [96, 64]], c.main,
        M([[94, 14], [100, 10], [100, 40], [94, 40]], c.teal) + M([[106, 10], [112, 12], [110, 40], [104, 40]], c.teal) +
        M([[92, 44], [116, 42], [114, 54], [104, 62], [94, 60]], c.teal) + M([[112, 14], [120, 20], [118, 40], [112, 52], [110, 42]], c.dark, { op: .5 }) +
        L([[92, 44], [116, 42]], { color: c.dark, w: 2, op: .9 }));
      // 눈: 청록 얼굴 줄 위의 작고 날카로운 눈 한 쌍 (흰자 + 어두운 청록 홍채 + 반짝임), 왼눈은 좌우 반전
      s += '<g transform="translate(197 0) scale(-1 1)">' + aeye(98.5, 49.5, 4.6, 2.8, '#1d5a60', { tilt: 10, ir: 2.1, pr: .5, lidw: .8, dx: 1.2 }) + '</g>' +
        aeye(110, 49, 4.6, 2.8, '#1d5a60', { tilt: 10, ir: 2.1, pr: .5, lidw: .8, dx: 1.2 });
      s += L([[101, 57], [107, 57]], { w: 1.4, op: .8 });
      // 앞쪽 팔: 오른쪽 위로 휘감아 올라가는 촉수
      s += ribbon('M120 72 C 152 68, 172 44, 162 26 C 154 12, 168 2, 186 10', 'M122 78 C 158 82, 182 54, 172 34 C 166 20, 180 12, 194 22', 8, 5,
        [[184, 6], [198, 6, 1], [188, 14]], [[192, 18], [199, 30, 1], [190, 26]]);
      s += sparkleShape(60, 30, 4, '#c9a0f0', { sw: 1.2 }) + sparkleShape(178, 120, 3.4, '#9fe8e0', { sw: 1.1 });
      return s;
    }
  };

  // ---- ho-oh (칠색조): 무지개 불사조. 빨강 몸·흰 배, 위로 활짝 편 두 날개(빨강 덮깃 → 금색 → 초록 끝 깃), 금 볏, 노란 갈고리 부리, 긴 꼬리깃, 검은 다리 ----
  SP.hooh = {
    pal: { main: '#e04a2e', dark: '#a83224', gold: '#f4c63c', green: '#3e9e58', white: '#f7f1de', beak: '#f4c63c', leg: '#2e2624', eye: '#d42a2a', crest: '#f6d24a' },
    gold: { main: 'g1', dark: 'g2', gold: 'g3', green: 'g2', white: 'g3', beak: 'g3', crest: 'g3' },
    draw: function (c) {
      var s = '';
      // 깃털 한 장: 뿌리(빨강/어두운 빨강) → 가운데 금색 → 끝 초록
      function feather(r, t, w, base, gA, gB) {
        var dx = t[0] - r[0], dy = t[1] - r[1], l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l, ny = dx / l;
        function P(u, k) { var p = lerp(r, t, u); return [p[0] + nx * w * k, p[1] + ny * w * k]; }
        var tt = [t[0] + dx / l * 6, t[1] + dy / l * 6];
        var inner = M([P(gA || .48, 1.9), tt, P(gA || .48, -1.9)], c.gold, { nojit: 1 }) + M([P(gB || .8, 1.9), tt, P(gB || .8, -1.9)], c.green, { nojit: 1 }) +
          L([P(.05, 0), P(.92, 0)], { color: '#7a2a1c', w: 1.1, op: .5, nojit: 1 });
        return CL([P(0, .4), P(.45, 1), P(.8, .8), [t[0], t[1], 1], P(.8, -.8), P(.45, -1), P(0, -.4)], base || c.main, inner, { sw: SW * .75 });
      }
      // 날개 한 쪽: 어깨 S → 손목 Wr 를 따라 뿌리를 놓고 tips 쪽으로 부채꼴, 위에 빨간 덮깃(물결 가장자리)
      function wing(Sh, Wr, tips, w, base) {
        var n = tips.length, i, roots = [], out = '', cov = [Sh], back = [];
        for (i = 0; i < n; i++) roots.push(lerp(Wr, Sh, i / (n - 1) * .8));
        for (i = 0; i < n; i++) out += feather(roots[i], tips[i], w, base);
        for (i = 0; i < n; i++) { cov.push(lerp(roots[i], tips[i], .4)); if (i < n - 1) cov.push(lerp(lerp(roots[i], tips[i], .3), lerp(roots[i + 1], tips[i + 1], .3), .5)); }
        cov = [Sh, Wr].concat(cov.slice(1)).concat([lerp(Sh, roots[n - 1], .3)]);
        out += CL(cov.map(function (p, k) { return k > 1 && k % 2 === 0 ? [p[0], p[1], 1] : p; }), base, M([Sh, Wr, lerp(Wr, tips[0], .2), lerp(Sh, Wr, .5)], '#fff', { op: .18 }) +
          L([lerp(Sh, Wr, .1), lerp(Wr, tips[Math.floor(n / 2)], .25)], { color: '#7a2a1c', w: 1.3, op: .5 }));
        return out;
      }
      // 꼬리: 몸 뒤에서 왼쪽 아래로 길게 (금색·초록 끝)
      s += feather([104, 136], [6, 168], 7, c.main, .3, .7) + feather([106, 140], [18, 190], 8, c.main, .3, .7) + feather([110, 142], [44, 199], 8, c.main, .3, .7) + feather([114, 144], [74, 199], 6.5, c.main, .3, .7);
      // 먼 날개: 목 뒤로 오른쪽 위를 향해 활짝 (조금 어둡게)
      s += wing([124, 94], [142, 50], [[199, 40], [198, 20], [186, 6], [168, 0], [148, 0], [128, 6]], 8, c.dark);
      // 다리 (검고 가늘게) + 발톱
      s += T('M118 140 C 116 158, 112 172, 108 186', c.leg, 4.5) + T('M134 140 C 136 158, 136 172, 134 188', c.leg, 4.5);
      s += K([[108, 186], [96, 196], [104, 192], [104, 199], [110, 192], [118, 197]], c.leg, { sw: SW * .6 }) + K([[134, 188], [124, 197], [130, 193], [132, 199], [137, 193], [146, 197]], c.leg, { sw: SW * .6 });
      // 몸통 + 흰 배(깃털 무늬)
      s += CL([[94, 112], [108, 94], [130, 88], [150, 98], [154, 120], [142, 140], [120, 148], [100, 142], [90, 128]], c.main,
        M([[124, 100], [152, 102], [150, 126], [136, 142], [116, 146], [118, 120]], c.white) +
        L([[124, 112], [132, 116], [140, 112], [148, 116]], { color: '#d8cfb8', w: 1.3, nojit: 1 }) + L([[120, 126], [128, 130], [136, 126], [144, 130]], { color: '#d8cfb8', w: 1.3, nojit: 1 }) +
        M([[90, 124], [106, 134], [112, 148], [94, 140]], c.dark, { op: .5 }));
      // 가까운 날개: 왼쪽 위로 크게 펼침
      s += wing([116, 100], [72, 62], [[0, 104], [0, 78], [6, 52], [18, 30], [34, 12], [54, 2], [78, 0]], 9, c.main);
      // 목: 아래에서 S자로 올라감, 앞쪽 흰 털
      s += CL([[132, 104], [134, 84], [142, 70], [154, 60], [170, 62], [166, 76], [158, 90], [154, 108], [146, 112]], c.main,
        M([[160, 66], [174, 66], [164, 84], [156, 108], [150, 104], [154, 84]], c.white) + L([[140, 84], [148, 70]], { color: c.dark, w: 1.4, op: .6 }));
      s += '<g transform="translate(166 58) scale(1.18) translate(-171 -58)">';
      // 볏: 머리 위에서 뒤로 흩날리는 금색 깃
      s += K([[156, 52], [130, 34], [150, 40], [136, 18], [158, 34], [154, 10], [168, 32], [176, 16], [178, 40]], c.crest, { sw: SW * .8 });
      s += L([[150, 42], [138, 26]], { color: c.green, w: 1.6, op: .85 }) + L([[160, 36], [156, 18]], { color: c.green, w: 1.6, op: .85 }) + L([[170, 36], [174, 22]], { color: c.green, w: 1.4, op: .8 });
      // 부리: 노랗고 끝이 아래로 굽음
      s += K([[178, 50], [196, 54], [199, 62, 1], [192, 58], [184, 64], [176, 60]], c.beak, { sw: SW * .8 }) + L([[180, 58], [192, 57]], { w: 1.1, op: .8 });
      // 머리: 빨강, 뺨 아래 흰 털
      s += CL([[150, 64], [154, 50], [166, 42], [180, 46], [186, 54], [180, 64], [166, 70], [154, 72]], c.main,
        M([[154, 64], [172, 64], [180, 62], [166, 72], [154, 74]], c.white) + M([[160, 44], [180, 46], [178, 50], [164, 50]], c.gold, { op: .6 }));
      // 눈: 흰자 + 빨간 홍채, 검은 테두리(아이라인)
      s += teye(168, 55, 5.4, 4.2, c.eye, { look: .25 }) + K([[161, 47], [176, 47], [176, 53], [161, 50]], c.main, { sw: 0, noshadow: 1, flat: 1 }) + L([[162, 50.5], [175.5, 53.5]], { w: 2.4, nojit: 1 });
      s += L([[176, 56], [182, 58]], { w: 1.6, op: .9 }) + '</g>';
      s += sparkleShape(30, 140, 4, '#fff3a8', { sw: 1.2 }) + sparkleShape(186, 110, 3.6, '#c8f0a0', { sw: 1.1 });
      return s;
    }
  };

  // ---- lunala (루나아라): 정면. 바깥 가장자리의 키 큰 연노랑 초승달 뼈 + 남보라 박쥐 날개막(흰 틈·흰 뼈 팔·흰 발톱), 아래 가장자리의 노란 네모별 끝,
  //      가는 흰 몸과 가슴의 파란 빛 구슬, 몸 아래 연노랑 초승달, 작고 둥근 머리(연노랑 테두리 + 남색 얼굴 + 빛나는 빨간 눈 + 머리 위 흰 초승달) ----
  SP.lunala = {
    pal: { bone: '#e6e39a', boneDark: '#b9b46a', memb: '#3b2c8c', membHi: '#6a46c0', face: '#1d1d4a', body: '#ece8f4', orb: '#7fd0ff', eye: '#e8306a', white: '#f4f2fa' },
    gold: { bone: 'g3', boneDark: 'g2', memb: 'g2', membHi: 'g1', face: 'g2', body: 'g3', orb: 'g1' },
    draw: function (c) {
      var s = '';
      function mir(p) { return p.map(function (q) { return [200 - q[0], q[1], q[2]]; }); }
      function X(p, sg) { return sg > 0 ? p : [200 - p[0], p[1]]; }
      // 한쪽 날개막 (왼쪽 기준) — 바깥은 초승달 뼈가 덮음
      var memb = [[74, 18], [70, 48], [66, 86], [80, 100], [94, 104], [96, 128], [90, 148], [82, 156], [72, 160], [60, 164], [46, 168], [34, 142], [28, 100], [36, 62], [54, 34]];
      // 초승달 뼈: 위 끝 → 바깥으로 크게 휘어 → 아래 끝
      var bone = [[78, 10, 1], [52, 26], [28, 56], [14, 98], [18, 140], [34, 172], [56, 190, 1], [42, 166], [30, 136], [28, 98], [38, 62], [56, 32]];
      function wingInner(sg) {
        var g = M(sg > 0 ? [[66, 40], [62, 90], [90, 104], [92, 140], [70, 158], [52, 120]] : mir([[66, 40], [62, 90], [90, 104], [92, 140], [70, 158], [52, 120]]), c.membHi, { op: .6 });
        // 흰 틈
        [[48, 78, 0], [54, 110, 20], [42, 130, -10], [72, 126, 30], [60, 60, -20]].forEach(function (q) { var p = X(q, sg); g += CE(p[0], p[1], 1.4, 5, c.white, { rot: q[2] * sg }); });
        // 흰 뼈 (날개를 가로지르는 갈비)
        g += L([X([94, 106], sg), X([70, 126], sg), X([50, 160], sg)], { color: c.white, w: 1.8, op: .75, nojit: 1 }) + L([X([94, 110], sg), X([84, 134], sg), X([80, 156], sg)], { color: c.white, w: 1.6, op: .7, nojit: 1 });
        return g;
      }
      s += CL(memb, c.memb, wingInner(1)) + CL(mir(memb), c.memb, wingInner(-1));
      // 아래 가장자리의 노란 네모별 끝
      [[60, 166, 6], [82, 160, 5.4]].forEach(function (q) { s += sparkleShape(q[0], q[1], q[2], c.bone, { sw: SW * .6 }) + sparkleShape(200 - q[0], q[1], q[2], c.bone, { sw: SW * .6 }); });
      // 초승달 뼈 (양쪽)
      s += CL(bone, c.bone, M([[30, 60], [18, 98], [22, 140], [36, 168], [28, 140], [24, 98]], c.boneDark, { op: .6 }) + L([[60, 26], [36, 54], [22, 96]], { color: '#fff', w: 1.6, op: .6 }));
      s += CL(mir(bone), c.bone, M(mir([[30, 60], [18, 98], [22, 140], [36, 168], [28, 140], [24, 98]]), c.boneDark, { op: .6 }) + L(mir([[60, 26], [36, 54], [22, 96]]), { color: '#fff', w: 1.6, op: .6 }));
      // 흰 뼈 팔 + 흰 발톱 (위쪽 가운데)
      [1, -1].forEach(function (sg) {
        s += T('M' + X([96, 104], sg).join(' ') + ' L' + X([76, 104], sg).join(' ') + ' L' + X([66, 90], sg).join(' '), c.white, 3.2);
        s += K([X([62, 92], sg), X([56, 80], sg), X([64, 86], sg), X([64, 76], sg), X([68, 86], sg), X([74, 80], sg), X([70, 92], sg)], c.white, { sw: SW * .5 });
      });
      // 몸 아래 연노랑 초승달
      s += '<path d="M82 148 Q100 192 118 148 Q100 172 82 148Z" fill="' + c.bone + '" stroke="' + INK + '" stroke-width="' + SW * .8 + '" stroke-linejoin="round"/>';
      // 가는 흰 몸 + 가슴의 파란 빛 구슬
      s += CL([[94, 94], [106, 94], [107, 116], [104, 144], [100, 154, 1], [96, 144], [93, 116]], c.body, M([[102, 96], [107, 116], [104, 144], [101, 150]], '#c9c3dc', { op: .7 }));
      s += C(100, 116, 11, c.orb, { op: .3 }) + C(100, 116, 6, c.orb, { sw: SW * .5 }) + C(98, 114, 2, '#fff', {});
      // 작고 둥근 머리: 연노랑 테두리 + 남색 얼굴
      s += C(100, 78, 14, c.bone, { sw: SW * .7 }) + C(101, 79.5, 10.5, c.face, {});
      // 머리 위 흰 초승달 (위로 열림)
      s += '<path d="M84 62 Q100 82 116 62 Q100 72 84 62Z" fill="' + c.white + '" stroke="' + INK + '" stroke-width="' + SW * .6 + '" stroke-linejoin="round"/>';
      // 얼굴의 흰 줄무늬 + 빛나는 빨간 눈 (가늘게 찢어진 눈)
      s += L([[92, 74], [98, 76]], { color: c.white, w: 1.6, nojit: 1 }) + L([[104, 76], [110, 74]], { color: c.white, w: 1.6, nojit: 1 });
      s += C(101, 81, 6, c.eye, { op: .3 }) + CE(101, 81, 4.6, 2.4, c.eye, { sw: SW * .45 }) + CE(101.4, 81, 1.4, 1.9, '#4a0a20') + C(99.2, 80.2, .9, '#fff', {});
      return s;
    }
  };

  // ---- 자시안 (역전의 용사): 망토처럼 늘어진 덥수룩한 파란 털, 크림색 가는 다리·배, 크고 풍성한 연어색 꼬리, 몸을 감는 연어색 땋은 끈, 끝이 연어색인 귀 ----
  SP.zacian = {
    pal: { main: '#3d7fd0', dark: '#28589e', cream: '#efe2c2', creamDark: '#c9ba94', salmon: '#dd8a76', salmonDark: '#a85848', hoof: '#2a2522', eye: '#f4c83c', muzzle: '#f2e6d4' },
    gold: { main: 'g1', dark: 'g2', cream: 'g3', creamDark: 'g2', salmon: 'g2', salmonDark: 'g2' },
    draw: function (c) {
      var s = '';
      // 날카로운 눈: 흰자 + 금빛 홍채(teye) 위를 비스듬히 덮어 눈꼬리를 세움 + 굵은 윗눈꺼풀
      function sharpEye(cx, cy, rx, ry, iris, fur) {
        return teye(cx, cy, rx, ry, iris, { look: .28 }) + K([[cx - rx - 2, cy - ry - 4], [cx + rx + 3, cy - ry - 4], [cx + rx + 3, cy - ry * .2], [cx - rx - 2, cy - ry * .95]], fur, { sw: 0, noshadow: 1, flat: 1 }) +
          L([[cx - rx - 1.5, cy - ry * .95], [cx + rx + 2, cy - ry * .2]], { w: 2.4, nojit: 1 });
      }
      function hoof(x, y) { return K([[x - 6, y - 4], [x + 6, y - 4], [x + 8, y + 2], [x - 6, y + 2]], c.hoof, { sw: SW * .6 }); }
      function slash(x, y, k) { return L([[x - 6 * k, y - 2 * k], [x + 5 * k, y - 6 * k]], { color: '#f4f4ff', w: 2.2, nojit: 1 }) + L([[x - 5 * k, y + 3 * k], [x + 6 * k, y - 1 * k]], { color: '#f4f4ff', w: 2.2, nojit: 1 }); }
      // 꼬리: 크고 풍성한 연어색, 엉덩이에서 아래로 늘어짐
      s += CL([[50, 88], [34, 86], [20, 96], [10, 114], [4, 138], [4, 162], [10, 182, 1], [16, 166], [22, 180, 1], [28, 160], [32, 138], [40, 118], [52, 104]], c.salmon,
        L([[44, 92], [24, 112], [14, 150]], { color: c.salmonDark, w: 1.6, op: .8 }) + L([[46, 100], [32, 124], [24, 164]], { color: c.salmonDark, w: 1.4, op: .7 }) + M([[48, 88], [30, 90], [16, 108], [32, 96]], '#fff', { op: .25 }));
      // 먼 다리 (크림, 어둡게, 가늘게)
      s += S([[54, 122], [64, 122], [64, 140], [58, 158], [60, 186], [52, 186], [50, 160], [52, 140]], c.creamDark) + hoof(56, 189);
      s += S([[130, 122], [140, 122], [140, 186], [132, 186], [132, 150]], c.creamDark) + hoof(136, 189);
      // 크림색 배
      s += CL([[58, 112], [150, 112], [150, 128], [100, 126], [60, 128]], c.cream, M([[58, 122], [150, 122], [150, 130], [58, 130]], c.creamDark, { op: .5 }));
      // 가까운 뒷다리: 가늘고 발목이 뒤로 꺾임
      s += CL([[66, 118], [84, 118], [84, 138], [74, 156], [70, 166], [74, 188], [64, 188], [62, 166], [66, 148], [64, 134]], c.cream,
        M([[72, 158], [78, 158], [76, 188], [72, 188]], c.creamDark, { op: .5 })) + hoof(69, 191);
      // 가까운 앞다리: 길고 가늘게
      s += CL([[148, 118], [160, 118], [160, 150], [158, 188], [148, 188], [150, 150]], c.cream, M([[155, 150], [160, 150], [158, 188], [154, 188]], c.creamDark, { op: .5 })) + hoof(154, 191);
      // 망토처럼 덮은 덥수룩한 파란 털 (등은 삐죽, 아래 끝은 들쭉날쭉) + 목 앞으로 흘러내린 긴 갈기
      s += CL([[36, 96, 1], [44, 84], [52, 86, 1], [60, 74], [68, 78, 1], [78, 68], [86, 72, 1], [98, 64], [106, 68, 1], [118, 60], [126, 62, 1], [138, 54], [148, 48], [158, 44], [170, 60],
        [174, 78], [178, 98], [180, 118], [176, 142, 1], [170, 122], [164, 148, 1], [158, 124], [150, 138, 1], [142, 120], [132, 132, 1], [122, 118], [112, 130, 1], [102, 118], [92, 128, 1], [82, 116], [72, 126, 1], [62, 114], [52, 122, 1], [46, 108]], c.main,
        L([[56, 84], [80, 76], [104, 70], [130, 64]], { color: c.dark, w: 1.6, op: .6 }) + L([[166, 66], [170, 96], [172, 128]], { color: c.dark, w: 1.6, op: .7 }) + L([[156, 70], [160, 104], [160, 132]], { color: c.dark, w: 1.4, op: .6 }) +
        M([[46, 84], [90, 68], [146, 52], [100, 76], [54, 94]], '#fff', { op: .22 }) + M([[56, 108], [172, 100], [178, 144], [46, 126]], c.dark, { op: .35 }) +
        slash(76, 92, 1) + slash(114, 86, .8) + slash(140, 80, .7) + slash(96, 106, .6));
      // 몸을 감는 연어색 땋은 끈 (가슴 → 옆구리 → 엉덩이) + 어깨 위 리본 매듭
      var cord = 'M146 70 C 160 80, 170 92, 172 102 C 156 114, 128 118, 100 116 C 82 115, 64 110, 48 102';
      s += T(cord, c.salmon, 5) + '<path d="' + cord + '" fill="none" stroke="' + c.salmonDark + '" stroke-width="5" stroke-dasharray="2.2 3.2"/>';
      s += CL([[130, 74], [136, 58], [150, 54], [146, 64], [152, 78, 1], [142, 72], [136, 84, 1]], c.salmon, M([[138, 70], [152, 76], [146, 82]], c.salmonDark, { op: .7 }) + L([[138, 64], [146, 60]], { color: '#fff', w: 1.2, op: .5 }));
      // 먼 귀
      s += CL([[152, 46], [146, 18, 1], [162, 40]], c.dark, MK([[140, 12], [154, 12], [156, 28], [146, 30]], c.salmon));
      // 머리: 파랑, 길쭉한 주둥이(끝은 연한 크림), 뺨 뒤 연어색 털
      s += CL([[150, 50], [156, 40], [168, 36], [180, 40], [190, 48], [198, 54], [199, 60, 1], [192, 66], [180, 68], [166, 70], [154, 64]], c.main,
        M([[182, 52], [200, 56], [200, 70], [180, 70]], c.muzzle) + M([[156, 42], [168, 38], [164, 46]], '#fff', { op: .25 }));
      s += K([[152, 58], [162, 62], [160, 78, 1], [154, 68]], c.salmon, { sw: SW * .7 });
      // 가까운 귀: 파랑, 끝 연어색, 뒤로 살짝 누움
      s += CL([[160, 42], [160, 12, 1], [174, 40]], c.main, MK([[152, 6], [168, 6], [168, 22], [156, 24]], c.salmon) + MK([[163, 38], [161, 22], [170, 38]], c.dark, { op: .5 }));
      // 눈 둘레 검은 줄 무늬 + 눈
      s += K([[162, 51], [184, 51], [187, 54], [183, 58], [162, 57]], '#1e2230', { sw: 0, noshadow: 1 });
      s += sharpEye(176, 54, 5.4, 3.8, c.eye, c.main);
      s += CE(198, 58, 2.2, 1.8, INK) + L([[197, 64], [186, 66], [180, 66]], { w: 1.3, op: .8 });
      return s;
    }
  };
  // ---- 자마젠타 (역전의 용사): 덥수룩한 빨간 몸(흰 상처 무늬), 머리 위로 크게 솟아 뒤로 휘는 진한 파란 갈기, 가슴의 파란 털, 회색 다리 + 뾰족한 파란 발목 털, 파란 꼬리 ----
  SP.zamazenta = {
    pal: { main: '#c8323a', dark: '#8e1f2a', blue: '#2c3e9a', blueDark: '#1c2768', grey: '#b3b6c2', greyDark: '#868a99', muzzle: '#dcdce2', claw: '#2a2522', eye: '#f4c83c' },
    gold: { main: 'g1', dark: 'g2', blue: 'g2', blueDark: 'g2', grey: 'g3', greyDark: 'g2', muzzle: 'g3' },
    draw: function (c) {
      var s = '';
      function sharpEye(cx, cy, rx, ry, iris, fur) {
        return teye(cx, cy, rx, ry, iris, { look: .28 }) + K([[cx - rx - 2, cy - ry - 4], [cx + rx + 3, cy - ry - 4], [cx + rx + 3, cy - ry * .2], [cx - rx - 2, cy - ry * .95]], fur, { sw: 0, noshadow: 1, flat: 1 }) +
          L([[cx - rx - 1.5, cy - ry * .95], [cx + rx + 2, cy - ry * .2]], { w: 2.4, nojit: 1 });
      }
      // 발: 뾰족한 파란 발목 털 + 검은 발톱
      function cuff(x, y, w) { return K([[x, y - 16], [x + w * .25, y - 8], [x + w * .45, y - 18], [x + w * .65, y - 8], [x + w * .9, y - 16], [x + w + 2, y], [x - 2, y]], c.blue, { sw: SW * .8 }) + K([[x + w + 2, y - 4], [x + w + 6, y], [x + w + 1, y]], c.claw, { sw: 1 }); }
      function slash(x, y, k) { return L([[x - 3 * k, y - 7 * k], [x + 2 * k, y + 7 * k]], { color: '#f6f4f4', w: 2.6, nojit: 1 }) + L([[x + 4 * k, y - 6 * k], [x + 8 * k, y + 4 * k]], { color: '#f6f4f4', w: 2.2, nojit: 1 }) + L([[x - 8 * k, y - 2 * k], [x - 5 * k, y + 6 * k]], { color: '#f6f4f4', w: 1.8, nojit: 1 }); }
      // 꼬리: 진한 파랑, 아래로 늘어진 덥수룩한 털
      s += CL([[40, 88], [24, 96], [12, 116], [6, 140], [8, 166], [14, 184, 1], [18, 164], [26, 176, 1], [28, 150], [34, 124], [46, 104]], c.blue,
        L([[34, 96], [20, 122], [16, 156]], { color: c.blueDark, w: 1.6, op: .8 }) + M([[38, 90], [22, 100], [14, 118], [28, 98]], '#fff', { op: .2 }));
      // 먼 다리 (회색, 어둡게)
      s += S([[44, 128], [62, 128], [62, 158], [56, 174], [58, 190], [44, 190], [44, 170], [46, 150]], c.greyDark) + cuff(42, 192, 16);
      s += S([[110, 130], [128, 130], [126, 166], [124, 190], [108, 190], [110, 166]], c.greyDark) + cuff(106, 192, 18);
      // 몸통: 덥수룩한 빨간 털 (위는 삐죽, 아래 끝 들쭉날쭉) + 흰 상처 무늬, 아래는 회색
      s += CL([[28, 108], [30, 92, 1], [42, 88], [48, 76, 1], [60, 80], [70, 68, 1], [82, 74], [94, 64, 1], [106, 70], [118, 60, 1], [130, 66], [146, 70], [152, 96], [150, 122],
        [142, 146, 1], [132, 132], [122, 150, 1], [112, 134], [100, 148, 1], [88, 134], [76, 146, 1], [64, 132], [50, 144, 1], [42, 128], [30, 130, 1]], c.main,
        M([[40, 136], [146, 130], [140, 150], [40, 150]], c.dark, { op: .35 }) + L([[46, 90], [80, 80], [120, 72]], { color: c.dark, w: 1.6, op: .6 }) + L([[60, 104], [96, 100], [130, 94]], { color: c.dark, w: 1.4, op: .5 }) +
        M([[40, 90], [80, 74], [126, 66], [90, 84], [50, 100]], '#fff', { op: .2 }) + slash(84, 100, 1.1) + slash(110, 92, .9) + slash(62, 110, .8));
      // 가까운 뒷다리: 회색, 굵게, 발목이 뒤로 꺾임
      s += CL([[58, 124], [80, 124], [82, 146], [74, 162], [76, 180], [82, 190], [64, 190], [64, 176], [60, 160], [58, 144]], c.grey,
        M([[74, 150], [86, 150], [86, 190], [76, 190]], c.greyDark, { op: .5 })) + cuff(62, 194, 22);
      // 가까운 앞다리: 앞으로 내딛는 걸음 (무릎 굽힘)
      s += CL([[128, 124], [150, 124], [162, 148], [164, 166], [168, 178], [150, 180], [150, 166], [146, 152], [132, 142]], c.grey,
        M([[156, 150], [164, 150], [166, 178], [158, 178]], c.greyDark, { op: .5 })) + cuff(148, 184, 20);
      // 가슴의 진한 파란 털
      s += CL([[138, 90], [164, 94], [176, 110], [170, 134, 1], [164, 120], [158, 142, 1], [152, 122], [144, 134, 1], [136, 114]], c.blue,
        L([[156, 100], [160, 126]], { color: c.blueDark, w: 1.6, op: .8 }) + L([[146, 104], [146, 124]], { color: c.blueDark, w: 1.4, op: .7 }));
      // 머리 위로 크게 솟아 뒤로 휘는 파란 갈기
      s += CL([[152, 68], [148, 50], [138, 36], [122, 28], [104, 30], [92, 40], [86, 54, 1], [98, 46], [110, 44], [118, 50], [116, 60], [108, 74, 1], [120, 68], [124, 82, 1], [134, 74], [140, 88, 1], [154, 78]], c.blue,
        L([[146, 64], [138, 46], [122, 36], [104, 38]], { color: c.blueDark, w: 1.8, op: .8 }) + L([[134, 70], [128, 54], [116, 46]], { color: c.blueDark, w: 1.4, op: .7 }) +
        M([[140, 40], [124, 30], [106, 32], [122, 36]], '#fff', { op: .3 }));
      // 귀 (빨강)
      s += CL([[154, 62], [150, 36, 1], [164, 56]], c.dark, MK([[152, 46], [150, 36], [158, 52]], '#000', { op: .3 }));
      // 머리: 빨간 정수리, 파란 눈가, 회색 주둥이, 빨간 뺨 털
      s += CL([[148, 68], [156, 58], [170, 54], [180, 60], [190, 70], [198, 80], [196, 88, 1], [184, 92], [170, 94], [156, 90], [148, 80]], c.main,
        M([[158, 66], [180, 64], [194, 78], [184, 84], [162, 80]], c.blue) + M([[178, 78], [200, 80], [198, 94], [174, 94]], c.muzzle) + M([[156, 58], [170, 54], [164, 62]], '#fff', { op: .25 }));
      s += K([[150, 78], [160, 86], [158, 100, 1], [152, 92], [146, 98, 1]], c.main, { sw: SW * .7 });
      s += CL([[162, 58], [168, 32, 1], [176, 58]], c.main, MK([[166, 54], [168, 40], [172, 54]], c.dark, { op: .6 }));
      // 눈: 흰자 + 금빛 홍채, 파란 털이 눈꼬리를 덮음
      s += sharpEye(172, 72, 5.4, 3.9, c.eye, c.blue);
      s += CE(197, 83, 2.4, 1.9, INK) + L([[196, 90], [184, 92], [178, 91]], { w: 1.3, op: .8 });
      return s;
    }
  };

  // ---- chikorita (치코리타): 연두색 몸, 큰 머리, 머리 위로 길게 솟은 큰 잎, 목둘레의 작은 초록 봉오리, 짙은 빨간 눈 ----
  SP.chikorita = {
    pal: { main: '#c6e39a', dark: '#9cc070', leaf: '#86c868', leafDark: '#4f9a3e', bud: '#4f9e3c', iris: '#8a2232' },
    gold: { main: 'g1', dark: 'g2', leaf: 'g3', leafDark: 'g2', bud: 'g2' },
    draw: function (c) {
      var s = '';
      // 머리 위 큰 잎 (줄기 + 잎몸 + 잎맥)
      s += T('M98 62 C 98 50, 102 42, 110 36', c.leafDark, 3.2);
      s += CL([[106, 40], [118, 24], [140, 12], [166, 6], [194, 2, 1], [182, 22], [162, 38], [136, 50], [114, 52]], c.leaf,
        M([[118, 46], [150, 40], [182, 22], [194, 2], [170, 30], [140, 48]], c.leafDark, { op: .35 }) + L([[110, 44], [140, 30], [170, 16], [192, 4]], { color: c.leafDark, w: 1.6, op: .8 }) +
        M([[116, 28], [140, 14], [160, 10], [136, 22]], '#fff', { op: .3 }));
      // 뒷다리·먼 앞다리
      s += O(78, 182, 10, 13, c.dark) + O(118, 184, 9, 12, c.dark);
      // 몸통
      s += CL([[66, 150], [78, 128], [100, 122], [128, 126], [142, 144], [142, 166], [128, 180], [92, 182], [70, 172]], c.main,
        M([[120, 130], [142, 146], [140, 168], [126, 178], [124, 150]], c.dark, { op: .45 }) + M([[72, 146], [84, 132], [98, 128], [82, 150]], '#fff', { op: .25 }));
      // 가까운 다리 (짧고 뭉툭)
      s += CL([[84, 168], [102, 168], [102, 194], [84, 194]], c.main, M([[96, 170], [102, 170], [102, 194], [96, 194]], c.dark, { op: .4 })) +
        CL([[124, 166], [140, 162], [142, 192], [126, 194]], c.main, M([[136, 164], [142, 164], [142, 194], [136, 194]], c.dark, { op: .4 }));
      // 큰 머리
      s += CL([[62, 98], [68, 74], [86, 60], [110, 58], [132, 68], [144, 90], [142, 112], [128, 126], [104, 132], [80, 128], [66, 116]], c.main,
        M([[126, 70], [144, 92], [140, 114], [126, 126], [132, 96]], c.dark, { op: .4 }) + M([[70, 80], [86, 64], [102, 62], [80, 82]], '#fff', { op: .3 }));
      // 목둘레 봉오리
      [[74, 124], [86, 131], [100, 134], [114, 133], [128, 128], [138, 120]].forEach(function (p) { s += C(p[0], p[1], 4.2, c.bud, { sw: SW * .5 }) + C(p[0] - 1.2, p[1] - 1.4, 1.2, '#b8e89a', {}); });
      // 눈 (흰자 + 짙은 빨간 홍채) + 입
      s += teye(100, 92, 7.5, 10, c.iris, { look: .3 }) + teye(126, 90, 6.5, 9.5, c.iris, { look: .3 });
      s += L([[108, 110], [114, 113], [120, 110]], { w: 2, nojit: 1 });
      return s;
    }
  };

  // ---- grookey (흥나숭): 초록 털 원숭이, 노란 얼굴 무늬, 큰 둥근 주황 코, 갈색 귀·꼬리, 머리에 꽂은 나뭇가지와 새싹, 주황 손발 ----
  SP.grookey = {
    pal: { main: '#7cc04e', dark: '#4f9636', face: '#f4e7a8', ear: '#9a6a3e', earDark: '#6e4626', nose: '#e0642c', hand: '#e88848', stick: '#8a5a32', sprout: '#5cb848', iris: '#2a1c14' },
    gold: { main: 'g1', dark: 'g2', face: 'g3', ear: 'g2', nose: 'g1', hand: 'g1', stick: 'g2', sprout: 'g3' },
    draw: function (c) {
      var s = '';
      // 꼬리: 갈색, 몸 뒤에서 말려 올라감
      s += T('M72 166 C 44 176, 26 152, 40 136 C 50 126, 66 136, 58 148', c.ear, 9);
      // 몸통 + 다리
      s += O(84, 186, 13, 8, c.hand) + O(118, 186, 13, 8, c.hand);
      s += CL([[70, 134], [86, 122], [116, 122], [132, 136], [134, 166], [122, 184], [80, 184], [68, 166]], c.main,
        M([[116, 126], [134, 140], [132, 168], [120, 182], [120, 150]], c.dark, { op: .45 }) + M([[84, 150], [118, 150], [114, 178], [88, 178]], c.face, { op: .5 }));
      // 내린 팔(왼쪽) + 흔드는 팔(오른쪽)
      s += T('M76 142 C 68 152, 64 162, 66 170', c.main, 9) + O(66, 172, 7, 6, c.hand);
      s += T('M128 140 C 142 140, 154 134, 162 124', c.main, 9) + CL([[158, 114], [168, 110], [176, 116], [174, 128], [164, 130]], c.hand, '');
      // 귀 (갈색)
      s += O(48, 86, 12, 15, c.ear) + O(49, 87, 6, 9, c.earDark, { sw: 0 }) + O(152, 86, 12, 15, c.ear) + O(151, 87, 6, 9, c.earDark, { sw: 0 });
      // 머리 (초록) + 노란 얼굴 무늬
      s += CL([[54, 82], [60, 56], [80, 42], [100, 38], [120, 42], [140, 56], [146, 82], [140, 108], [120, 124], [100, 128], [80, 124], [60, 108]], c.main,
        S(oval(86, 86, 18, 20, 0, 14), c.face, { sw: 0, noshadow: 1 }) + S(oval(114, 86, 18, 20, 0, 14), c.face, { sw: 0, noshadow: 1 }) + M([[74, 98], [126, 98], [118, 118], [82, 118]], c.face) +
        M([[124, 46], [142, 60], [146, 84], [136, 70]], c.dark, { op: .35 }) + M([[64, 60], [80, 46], [96, 42], [74, 62]], '#fff', { op: .25 }));
      // 머리의 털 뭉치 + 꽂은 나뭇가지 + 새싹
      s += K([[88, 42], [96, 30], [100, 40], [108, 28], [112, 42]], c.main, { sw: SW * .8 });
      s += T('M60 40 L 140 32', c.stick, 6) + T('M124 34 L 130 24', c.stick, 3.4);
      s += S([[100, 34], [86, 22], [82, 10], [94, 14], [102, 30]], c.sprout, { sw: SW * .7 }) + S([[102, 34], [112, 18], [124, 14], [120, 26], [104, 34]], c.sprout, { sw: SW * .7 });
      // 눈 (흰자 + 검은 홍채 + 반짝임)
      s += teye(88, 84, 8.5, 11, c.iris, { look: .1 }) + teye(114, 84, 8.5, 11, c.iris, { look: .1 });
      // 큰 둥근 주황 코 + 입
      s += O(108, 104, 13, 9.5, c.nose) + C(104, 100, 2.6, '#fff', { op: .6 }) + L([[96, 112], [106, 116], [118, 112]], { w: 1.8, op: .8, nojit: 1 });
      return s;
    }
  };

  // ---- rowlet (나몰빼미): 달걀처럼 둥근 갈색 몸, 하얀 얼굴 원반(두 개의 원), 흰 부리(아래 주황), 검은 세로 눈, 초록 잎 나비넥타이, 회백색 배, 주황 발 ----
  SP.rowlet = {
    pal: { main: '#d9a983', dark: '#b88460', face: '#f6f0e4', belly: '#e4e0d8', bow: '#3aa78a', bowDark: '#24806a', beak: '#f8f4ee', beakLow: '#f08a50', foot: '#f08a50' },
    gold: { main: 'g1', dark: 'g2', face: 'g3', belly: 'g3', bow: 'g2', bowDark: 'g2', foot: 'g1' },
    draw: function (c) {
      var s = '';
      // 발 (주황, 세 갈래)
      s += K([[78, 180], [70, 196], [78, 190], [82, 198], [86, 190], [94, 196], [88, 180]], c.foot, { sw: SW * .7 }) + K([[112, 180], [106, 196], [114, 190], [118, 198], [122, 190], [130, 196], [122, 180]], c.foot, { sw: SW * .7 });
      // 둥근 몸 + 회백색 배 + 날개 자국
      s += CL([[100, 20], [138, 30], [160, 66], [166, 112], [156, 156], [128, 182], [100, 186], [72, 182], [44, 156], [34, 112], [40, 66], [62, 30]], c.main,
        S(oval(100, 152, 50, 36, 0, 14), c.belly, { sw: 0, noshadow: 1 }) + M([[140, 40], [160, 70], [166, 112], [154, 150], [148, 100]], c.dark, { op: .35 }) +
        M([[54, 50], [72, 30], [92, 24], [68, 46]], '#fff', { op: .3 }) +
        S(oval(80, 86, 28, 30, 0, 14), c.face, { sw: 0, noshadow: 1 }) + S(oval(120, 86, 28, 30, 0, 14), c.face, { sw: 0, noshadow: 1 }) +
        L([[40, 104], [48, 128], [56, 140]], { color: c.dark, w: 2, op: .7 }) + L([[160, 104], [152, 128], [144, 140]], { color: c.dark, w: 2, op: .7 }));
      // 눈 (검은 세로 타원 + 반짝임)
      s += CE(76, 88, 7, 11, INK) + CE(78, 83, 2.8, 3.4, '#fff') + C(74, 94, 1.3, '#fff', { op: .8 });
      s += CE(124, 88, 7, 11, INK) + CE(126, 83, 2.8, 3.4, '#fff') + C(122, 94, 1.3, '#fff', { op: .8 });
      // 부리: 위는 흰색, 아래는 주황
      s += CL([[92, 76], [108, 76], [112, 96], [100, 112, 1], [88, 96]], c.beak, M([[86, 98], [114, 98], [100, 114]], c.beakLow), { sw: SW * .8 });
      // 초록 잎 나비넥타이
      s += S([[100, 136], [86, 122], [66, 124], [58, 138], [68, 150], [88, 148]], c.bow, { sw: SW * .8 }) + S([[100, 136], [114, 122], [134, 124], [142, 138], [132, 150], [112, 148]], c.bow, { sw: SW * .8 });
      s += L([[96, 136], [70, 134]], { color: c.bowDark, w: 1.6, op: .8 }) + L([[104, 136], [130, 134]], { color: c.bowDark, w: 1.6, op: .8 }) + O(100, 137, 6, 7, c.bowDark, { sw: SW * .7 });
      return s;
    }
  };

  // ---- end realistic species ----
  SP._generic = {
    pal: { main: '#c8c2a8', dark: '#a59e84', eye: INK },
    gold: { main: 'g1', dark: 'g2' },
    draw: function (c) {
      var s = '';
      s += O(82, 178, 14, 8, c.dark) + O(122, 180, 14, 8, c.dark);
      s += K([[72, 70], [64, 34], [92, 60]], c.dark) + K([[124, 58], [146, 30], [146, 70]], c.dark);
      s += S([[60, 120], [70, 72], [104, 52], [142, 64], [156, 110], [146, 164], [102, 182], [66, 166]], c.main);
      s += O(100, 150, 26, 18, c.dark, { sw: 0, op: .35 });
      s += C(108, 98, 7, INK) + hl(110, 95, 2.6) + C(136, 96, 6, INK) + hl(138, 93, 2.2);
      s += L([[118, 116], [124, 120], [130, 116]], { w: 2.4 });
      return s;
    }
  };

  function shade(hex, amt) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
    var n = parseInt(m[1], 16), r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    function cl(v) { return Math.max(0, Math.min(255, v)); }
    return '#' + ((1 << 24) | (cl(r) << 16) | (cl(g) << 8) | cl(b)).toString(16).slice(1);
  }

  PP.art = function (speciesId, opts) {
    opts = opts || {};
    var size = opts.size || 160, flip = !!opts.flip, shiny = !!opts.shiny;
    var def = SP[speciesId], pal;
    if (!def) {
      def = SP._generic;
      var sd = PP.SPECIES && PP.SPECIES[speciesId];
      pal = { main: (sd && sd.color) || '#c8c2a8', dark: (sd && sd.color2) || shade((sd && sd.color) || '#c8c2a8', -40) };
    } else pal = def.pal;
    var id = uid(), c = {}, k;
    for (k in pal) c[k] = pal[k];
    if (shiny) for (k in def.gold) c[k] = 'url(#' + id + def.gold[k] + ')';
    // 64px 이하(목록·팀 아이콘): 종이 결 노이즈는 화소보다 잘아서 안 보이고, 불꽃 흔들림도 거의 안 보임 → 끔 (모바일 렌더링 비용 절감)
    var small = typeof size === 'number' && size <= 64;
    var tex = opts.texture != null ? opts.texture : (small ? false : undefined);
    begin(speciesId, 1.1, 3.4);
    shadeOn(id);
    STILL = opts.still != null ? !!opts.still : small;
    var body; try { body = def.draw(c); } finally { STILL = false; }
    var sdefs = shadeOff();
    var s = svgOpen(200, 200, size, size, ' class="pp-art pp-' + String(speciesId).replace(/[^\w-]/g, '') + '"');
    s += '<defs>' + paperFilter(id + 'f', { texture: tex, seed: hash(speciesId) % 50, edge: 1.8, dx: 3, dy: 3.5, shadow: .28 }) + (shiny ? goldDefs(id) : '') + sdefs + '</defs>';
    s += '<g filter="url(#' + id + 'f)"><g' + (flip ? ' transform="translate(200 0) scale(-1 1)"' : '') + '>' + body + '</g></g>';
    if (shiny) {
      begin('shiny', 0, 2.4);
      s += '<g class="pp-shine">' + sparkleShape(flip ? 176 : 24, 30, 11, '#fff3a8') + sparkleShape(flip ? 26 : 174, 150, 8, '#fff3a8') + sparkleShape(flip ? 150 : 50, 176, 6, '#fff') + '</g>';
    }
    return animLayer(s + '</svg>');
  };

  // ---------- items ----------
  var ITEM_KO = {
    '상처약': 'potion', '좋은상처약': 'superpotion', '고급상처약': 'hyperpotion', '풀회복약': 'maxpotion', '회복약': 'fullrestore',
    '기력의조각': 'revive', '기력의덩어리': 'maxrevive', '이상한사탕': 'rarecandy',
    'PP에이드': 'ppade', 'PP에이더': 'ppade', 'PP회복': 'ppade', 'PP맥스': 'ppade', '포인트업': 'ppade',
    '만병통치제': 'fullheal', '몬스터볼': 'pokeball', '슈퍼볼': 'greatball', '하이퍼볼': 'ultraball', '마스터볼': 'masterball',
    '금강옥': 'adamantorb', '백옥': 'lustrousorb', '금속코트': 'metalcoat', '전기구슬': 'lightball', '신비의물방울': 'mysticwater',
    '기적의씨': 'miracleseed', '휘어진스푼': 'twistedspoon', '검은띠': 'blackbelt', '생명의구슬': 'lifeorb', '이상한사탕꾸러미': 'candybag', '확정강화권': 'enhanceticket', '강화권': 'enhanceticket'
  };
  var ITEM_ALIAS = {
    potion: 'potion', superpotion: 'superpotion', goodpotion: 'superpotion', hyperpotion: 'hyperpotion', maxpotion: 'maxpotion', fullpotion: 'maxpotion',
    fullrestore: 'fullrestore', revive: 'revive', maxrevive: 'maxrevive', rarecandy: 'rarecandy', candy: 'rarecandy',
    ether: 'ppade', maxether: 'ppade', elixir: 'ppade', maxelixir: 'ppade', ppup: 'ppade', ppmax: 'ppade', ppade: 'ppade', ppaid: 'ppade', pprestore: 'ppade',
    fullheal: 'fullheal', panacea: 'fullheal', pokeball: 'pokeball', monsterball: 'pokeball', greatball: 'greatball', superball: 'greatball',
    ultraball: 'ultraball', hyperball: 'ultraball', masterball: 'masterball', adamantorb: 'adamantorb', lustrousorb: 'lustrousorb',
    metalcoat: 'metalcoat', lightball: 'lightball', mysticwater: 'mysticwater', miracleseed: 'miracleseed', twistedspoon: 'twistedspoon',
    blackbelt: 'blackbelt', lifeorb: 'lifeorb', candybag: 'candybag', rarecandybag: 'candybag', enhanceticket: 'enhanceticket', ticket: 'enhanceticket'
  };
  function itemKey(itemId) {
    var it = PP.ITEMS && PP.ITEMS[itemId];
    if (it && it.name) { var nm = String(it.name).replace(/\s+/g, ''); if (ITEM_KO[nm]) return ITEM_KO[nm]; }
    if (ITEM_KO[itemId]) return ITEM_KO[itemId];
    var norm = String(itemId).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ITEM_ALIAS[norm]) return ITEM_ALIAS[norm];
    return null;
  }

  function spray(c1, c2, cap, label) {
    var s = '';
    s += K([[26, 8], [38, 8], [40, 14], [24, 14]], '#e9e6e0', {}) + K([[38, 9], [48, 9], [48, 13], [38, 13]], '#cfcac0', { sw: 1.6 });
    s += K([[22, 14], [42, 14], [42, 22], [22, 22]], cap, {});
    s += S([[20, 22], [44, 22], [48, 32], [48, 54], [42, 60], [22, 60], [16, 54], [16, 32]], c1);
    if (c2) s += S([[16, 42], [48, 42], [48, 54], [42, 60], [22, 60], [16, 54]], c2, { sw: 0 }) + S([[20, 22], [44, 22], [48, 32], [48, 54], [42, 60], [22, 60], [16, 54], [16, 32]], 'none');
    s += O(32, 41, 10, 9, '#fffaf0', { sw: 1.8 });
    s += label || (K([[30, 34], [34, 34], [34, 39], [39, 39], [39, 43], [34, 43], [34, 48], [30, 48], [30, 43], [25, 43], [25, 39], [30, 39]], '#e5523c', { sw: 1.2 }));
    s += L([[21, 28], [21, 50]], { color: '#fff', w: 2.4, op: .6 });
    return s;
  }
  function ball(top, extra) {
    var s = '';
    s += O(32, 33, 24, 24, '#f6f2ea', { n: 14 });
    s += '<path d="M8.5 33 A24 24 0 0 1 55.5 33 Z" fill="' + top + '" stroke="' + INK + '" stroke-width="' + SW + '" stroke-linejoin="round"/>';
    s += (extra || '');
    s += L([[9, 33], [55, 33]], { w: SW * 1.6, nojit: 1 });
    s += C(32, 33, 7.5, '#f6f2ea', {}) + C(32, 33, 3.5, '#fff', { sw: 1.4 });
    s += L([[16, 18], [22, 13]], { color: '#fff', w: 2.6, op: .7 });
    return s;
  }
  function orb(fillA, fillB, rim, id, extra) {
    var s = '<defs><radialGradient id="' + id + 'o" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="' + fillA + '"/><stop offset="1" stop-color="' + fillB + '"/></radialGradient></defs>';
    s += O(32, 34, 22, 22, 'url(#' + id + 'o)', { n: 14 });
    if (rim) s += rim;
    s += (extra || '');
    s += O(24, 25, 6, 4, '#fff', { sw: 0, op: .75, rot: -35 });
    return s;
  }
  function shard(c, big) {
    var s = '';
    if (big) {
      s += K([[32, 4], [52, 24], [32, 60], [12, 24]], c);
      s += K([[12, 24], [52, 24]], 'none', { sw: 2 }) + L([[22, 24], [32, 4], [42, 24], [32, 60], [22, 24]], { w: 1.8, nojit: 1 });
      s += K([[32, 6], [40, 22], [24, 22]], '#fffbe0', { sw: 0, op: .7 });
    } else {
      s += K([[32, 12], [46, 32], [32, 54], [18, 32]], c);
      s += L([[18, 32], [46, 32]], { w: 1.8, nojit: 1 }) + L([[32, 12], [32, 54]], { w: 1.6, op: .5, nojit: 1 });
      s += K([[32, 14], [40, 30], [32, 30]], '#fffbe0', { sw: 0, op: .7 });
    }
    return s;
  }
  function bottle(body, label, txt) {
    var s = '';
    s += K([[26, 6], [38, 6], [38, 14], [26, 14]], '#a8794a', {});
    s += S([[27, 14], [37, 14], [37, 22], [48, 32], [50, 48], [42, 58], [22, 58], [14, 48], [16, 32], [27, 22]], body);
    s += S([[18, 36], [46, 36], [47, 48], [17, 48]], label, { sw: 1.8 });
    if (txt) s += '<text x="32" y="46" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="10" font-weight="700" fill="' + INK + '">' + txt + '</text>';
    s += L([[20, 30], [18, 50]], { color: '#fff', w: 2.2, op: .55 });
    return s;
  }

  var ITEM_DRAW = {
    potion: function () { return spray('#9a6fd2', null, '#5e3e94'); },
    superpotion: function () { return spray('#f08a3a', null, '#b85a1e'); },
    hyperpotion: function () { return spray('#f9d34c', '#f07fb0', '#d04c84'); },
    maxpotion: function (id) {
      return '<defs><linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f26d6d"/><stop offset=".25" stop-color="#f7b54c"/><stop offset=".5" stop-color="#f7e15c"/><stop offset=".75" stop-color="#6fd08a"/><stop offset="1" stop-color="#6fa8f0"/></linearGradient></defs>' + spray('url(#' + id + 'r)', null, '#7d5bc4');
    },
    fullrestore: function (id) {
      return '<defs><linearGradient id="' + id + 'r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b2"/><stop offset=".5" stop-color="#f1c34a"/><stop offset="1" stop-color="#d9a032"/></linearGradient></defs>' + spray('url(#' + id + 'r)', null, '#3f8f3e');
    },
    revive: function () { return shard('#f7d33c', false); },
    maxrevive: function () { return shard('#f7d33c', true); },
    rarecandy: function () {
      var s = '';
      s += K([[18, 32], [4, 20], [8, 32], [4, 44]], '#5d8fe0', {}) + K([[46, 32], [60, 20], [56, 32], [60, 44]], '#5d8fe0', {});
      s += O(32, 32, 16, 13, '#4a7ee0', { n: 12 });
      s += L([[22, 22], [28, 42]], { color: '#fff', w: 3 }) + L([[32, 20], [38, 44]], { color: '#fff', w: 3 }) + L([[41, 23], [45, 38]], { color: '#fff', w: 3 });
      s += O(32, 32, 16, 13, 'none', { n: 12 });
      return s;
    },
    candybag: function () {
      var s = '';
      s += S([[14, 26], [50, 26], [56, 58], [8, 58]], '#e9c98e');
      s += S([[18, 26], [24, 16], [32, 22], [40, 14], [46, 26]], '#d9b070', { sw: 2 });
      s += T('M16 28 Q32 34 48 28', '#e5483c', 3);
      s += O(24, 46, 7, 5.5, '#4a7ee0', { sw: 1.8 }) + O(38, 44, 7, 5.5, '#4a7ee0', { sw: 1.8 }) + O(31, 52, 6, 4.5, '#6fa8e0', { sw: 1.6 });
      s += L([[22, 42], [25, 49]], { color: '#fff', w: 1.6 }) + L([[36, 40], [39, 47]], { color: '#fff', w: 1.6 });
      s += '<text x="46" y="20" font-family="Jua, sans-serif" font-size="11" fill="' + INK + '">×3</text>';
      return s;
    },
    enhanceticket: function (id) {
      var s = '<defs><linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4b8"/><stop offset=".3" stop-color="#f2c64a"/><stop offset=".5" stop-color="#fff0a0"/><stop offset=".7" stop-color="#d9a032"/><stop offset="1" stop-color="#f7d56e"/></linearGradient>' +
        '<clipPath id="' + id + 'k"><path d="M4 14 L60 14 L60 26 A6 6 0 0 0 60 38 L60 50 L4 50 L4 38 A6 6 0 0 0 4 26Z"/></clipPath></defs>';
      s += '<path d="M4 14 L60 14 L60 26 A6 6 0 0 0 60 38 L60 50 L4 50 L4 38 A6 6 0 0 0 4 26Z" fill="url(#' + id + 't)" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/>';
      s += '<path d="M44 16 L44 48" stroke="' + INK + '" stroke-width="1.4" stroke-dasharray="3 3" opacity=".6"/>';
      s += C(25, 32, 13, '#e5483c', { sw: 2, op: .9 }) + C(25, 32, 10, 'none', { sw: 1.2, stroke: '#fff' });
      s += '<g transform="rotate(-30 25 32)">' + K([[23, 28], [27, 28], [27, 42], [23, 42]], '#c08a4e', { sw: 1.4 }) + K([[17, 22], [33, 22], [33, 29], [17, 29]], '#dfe4ea', { sw: 1.4 }) + '</g>';
      s += '<text x="52" y="36" text-anchor="middle" font-family="Jua, sans-serif" font-size="9" fill="' + INK + '" transform="rotate(90 52 32)">100%</text>';
      s += '<g clip-path="url(#' + id + 'k)"><rect x="-30" y="0" width="12" height="70" fill="#fff" opacity=".6" transform="rotate(20 32 32)"><animate attributeName="x" values="-30;-30;80" keyTimes="0;.5;1" dur="2.6s" repeatCount="indefinite"/></rect></g>';
      s += sparkleShape(58, 10, 5, '#fff', { sw: 1.4 });
      return s;
    },
    ppade: function () { return bottle('#e9e2cf', '#f2b84a', 'PP'); },
    fullheal: function () {
      var s = '';
      s += K([[24, 6], [40, 6], [40, 14], [24, 14]], '#3f8f3e', {});
      s += S([[20, 14], [44, 14], [46, 24], [46, 56], [40, 60], [24, 60], [18, 56], [18, 24]], '#f7d64e');
      s += K([[29, 26], [35, 26], [35, 33], [42, 33], [42, 39], [35, 39], [35, 46], [29, 46], [29, 39], [22, 39], [22, 33], [29, 33]], '#5fbf5a', { sw: 1.6 });
      s += L([[22, 22], [22, 52]], { color: '#fff', w: 2.2, op: .6 });
      return s;
    },
    pokeball: function () { return ball('#e5483c'); },
    greatball: function () {
      return ball('#4a7ee0', K([[14, 20], [10, 10], [24, 14]], '#e5483c', { sw: 2 }) + K([[50, 20], [54, 10], [40, 14]], '#e5483c', { sw: 2 }));
    },
    ultraball: function () {
      return ball('#3a3a40', K([[20, 12], [25, 12], [25, 19], [39, 19], [39, 12], [44, 12], [44, 31], [39, 31], [39, 24], [25, 24], [25, 31], [20, 31]], '#f5cc3c', { sw: 1.6 }));
    },
    masterball: function () {
      return ball('#8a4fc8', C(18, 20, 4.5, '#f07fb0', { sw: 1.6 }) + C(46, 20, 4.5, '#f07fb0', { sw: 1.6 }) +
        '<path d="M24 28 L26 15 L32 23 L38 15 L40 28" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>');
    },
    adamantorb: function (id) {
      return orb('#cfe6ff', '#3d6fc0', '', id, '<path d="M14 40 Q32 50 50 40" fill="none" stroke="#dfe6ee" stroke-width="5"/><path d="M14 40 Q32 50 50 40" fill="none" stroke="' + INK + '" stroke-width="1.4" opacity=".6"/>' + K([[32, 40], [37, 46], [32, 52], [27, 46]], '#c9d3df', { sw: 1.6 }));
    },
    lustrousorb: function (id) {
      return orb('#fffafc', '#f0bcd0', '', id, O(32, 34, 13, 13, 'none', { sw: 1.4, op: .35 }));
    },
    metalcoat: function (id) {
      var s = '<defs><linearGradient id="' + id + 'm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f9"/><stop offset=".45" stop-color="#aeb7c4"/><stop offset=".55" stop-color="#e6eaef"/><stop offset="1" stop-color="#8d97a6"/></linearGradient></defs>';
      s += S([[10, 18], [26, 12], [42, 18], [56, 12], [54, 46], [38, 52], [22, 46], [8, 52]], 'url(#' + id + 'm)');
      s += L([[14, 24], [26, 20], [40, 26]], { color: '#fff', w: 2.4, op: .8 }) + L([[22, 38], [36, 42], [48, 36]], { color: '#6d7787', w: 1.8, op: .6 });
      return s;
    },
    lightball: function (id) {
      return orb('#fff6b0', '#f2c230', '', id, K([[34, 16], [24, 36], [32, 36], [28, 52], [42, 30], [34, 30], [38, 16]], '#fff', { sw: 1.6 }));
    },
    mysticwater: function () {
      var s = S([[32, 4, 1], [44, 26], [50, 40], [44, 54], [32, 59], [20, 54], [14, 40], [20, 26]], '#58a8e8');
      s += S([[22, 40], [26, 30], [30, 34], [26, 48]], '#cfe9ff', { sw: 0, op: .8 });
      return s;
    },
    miracleseed: function () {
      var s = '';
      s += L([[32, 26], [32, 14]], { w: 3 }) + S([[32, 16], [20, 6], [10, 12], [22, 20]], '#7ccc5a') + S([[32, 14], [44, 4], [54, 10], [42, 18]], '#5fb04a');
      s += S([[32, 24], [44, 30], [48, 44], [40, 56], [24, 56], [16, 44], [20, 30]], '#a8d65a');
      s += L([[32, 28], [32, 52]], { w: 1.8, op: .6 }) + L([[24, 34], [22, 44]], { color: '#fff', w: 2, op: .6 });
      return s;
    },
    twistedspoon: function () {
      var s = '';
      s += T('M44 58 C 44 44, 30 40, 34 28', '#c9d0da', 6);
      s += O(30, 18, 9, 12, '#dde3ea', { rot: 25 });
      s += O(30, 18, 5, 8, '#aab3c0', { sw: 0, rot: 25 });
      s += L([[42, 52], [40, 44]], { color: '#fff', w: 1.8, op: .8 });
      return s;
    },
    blackbelt: function () {
      var s = '';
      s += S([[4, 26], [60, 24], [60, 34], [4, 36]], '#34323a');
      s += S([[28, 30], [18, 54, 1], [26, 56], [32, 36]], '#34323a') + S([[34, 30], [46, 52, 1], [38, 56], [30, 36]], '#34323a');
      s += O(32, 30, 8, 7, '#45434c');
      s += L([[8, 29], [56, 28]], { color: '#6c6a74', w: 1.4 });
      return s;
    },
    lifeorb: function (id) {
      return orb('#f27a9a', '#7a2f6a', '', id, '<path d="M22 34 C 22 24, 40 22, 40 32 C 40 40, 28 40, 30 32" fill="none" stroke="#ffd0dc" stroke-width="3" stroke-linecap="round" opacity=".85"/>');
    }
  };
  var KIND_FALLBACK = { heal: 'potion', revive: 'revive', pp: 'ppade', cure: 'fullheal', levelup: 'rarecandy', ball: 'pokeball' };

  // ---------- 지가르데 빙고 뽑기 아이템 (zygarde_egg / zygarde_hammer / zygarde_cell / zg_ticket10) ----------
  ITEM_KO['지가르데알'] = 'zygardeegg'; ITEM_KO['지가르데알망치'] = 'zygardehammer'; ITEM_KO['지가르데셀'] = 'zygardecell';
  ITEM_KO['지가르데뽑기10연무료권'] = 'zgticket10'; ITEM_KO['지가르데10연무료권'] = 'zgticket10';
  ITEM_ALIAS.zygardeegg = 'zygardeegg'; ITEM_ALIAS.zygardehammer = 'zygardehammer'; ITEM_ALIAS.zygardecell = 'zygardecell';
  ITEM_ALIAS.zgticket10 = 'zgticket10'; ITEM_ALIAS.zygardeticket10 = 'zgticket10';
  var ZG_G = '#4fe06a', ZG_D = '#26282d';
  // flat-top hexagon points (sharp corners)
  function zgHex(cx, cy, r, rot) {
    var p = [], a0 = (rot || 0) * Math.PI / 180;
    for (var i = 0; i < 6; i++) { var a = a0 + i * Math.PI / 3; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1]); }
    return p;
  }
  function zgHexD(cx, cy, r, rot) {
    return 'M' + zgHex(cx, cy, r, rot).map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join('L') + 'Z';
  }
  function zgGlow(id) {
    return '<filter id="' + id + 'gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  }

  // 지가르데 알: black egg, glowing neon-green hex pattern, green aura + sparkles (rarest prize)
  ITEM_DRAW.zygardeegg = function (id) {
    var pts = [], n = 16;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, sn = Math.sin(a);
      pts.push([32 + Math.cos(a) * 19 * (1 + 0.13 * sn), 36 + sn * (sn < 0 ? 26 : 22)]);
    }
    var d = cpath(pts, true, true);
    var s = '<defs>' + zgGlow(id) +
      '<radialGradient id="' + id + 'A" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="' + ZG_G + '" stop-opacity=".75"/><stop offset=".6" stop-color="' + ZG_G + '" stop-opacity=".28"/><stop offset="1" stop-color="' + ZG_G + '" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id + 'E" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#4a4e56"/><stop offset=".55" stop-color="#25272c"/><stop offset="1" stop-color="#121316"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><path d="' + d + '"/></clipPath></defs>';
    // aura (pulses)
    s += '<circle cx="32" cy="35" r="31" fill="url(#' + id + 'A)"><animate attributeName="opacity" values=".55;1;.55" dur="2.4s" repeatCount="indefinite"/></circle>';
    // egg body
    s += '<path d="' + d + '" fill="#2a1c12" opacity=".25" transform="translate(1.8 2.4)"/>';
    s += '<path d="' + d + '" fill="url(#' + id + 'E)" stroke="' + INK + '" stroke-width="' + SW + '" stroke-linejoin="round"/>';
    // honeycomb pattern clipped to the egg
    var hx = '', lit = '', r = 5.6, w = r * 1.5, h = r * Math.sqrt(3);
    for (var col = -1; col < 10; col++) for (var row = -1; row < 12; row++) {
      var cx = 4 + col * w, cy = 6 + row * h + (col % 2 ? h / 2 : 0);
      hx += zgHexD(cx, cy, r - 0.9);
      if ((col * 7 + row * 3) % 5 === 0) lit += zgHexD(cx, cy, r - 1.8);
    }
    s += '<g clip-path="url(#' + id + 'c)">';
    s += '<path d="' + lit + '" fill="' + ZG_G + '" opacity=".35"><animate attributeName="opacity" values=".2;.55;.2" dur="1.8s" repeatCount="indefinite"/></path>';
    s += '<path d="' + hx + '" fill="none" stroke="' + ZG_G + '" stroke-width="1.3" stroke-linejoin="round" filter="url(#' + id + 'gl)" opacity=".9"/>';
    // big glowing core hexagon
    s += '<path d="' + zgHexD(32, 38, 9, 30) + '" fill="#0e1a10" stroke="' + ZG_G + '" stroke-width="2.4" stroke-linejoin="round" filter="url(#' + id + 'gl)"/>';
    s += '<path d="' + zgHexD(32, 38, 4.2, 30) + '" fill="' + ZG_G + '" filter="url(#' + id + 'gl)"><animate attributeName="opacity" values=".6;1;.6" dur="1.2s" repeatCount="indefinite"/></path>';
    // bottom shade
    s += '<path d="M8 44 Q32 66 56 44 L56 66 L8 66Z" fill="#000" opacity=".25"/>';
    s += '</g>';
    s += '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + SW + '" stroke-linejoin="round"/>';
    // gloss
    s += '<path d="M20 22 Q23 14 30 11" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".65"/><circle cx="18.5" cy="28" r="1.6" fill="#fff" opacity=".6"/>';
    // sparkles
    s += sparkleShape(56, 10, 6, '#eaffd8', { sw: 1.4 });
    s += '<g opacity="1">' + sparkleShape(7, 22, 4.2, ZG_G, { sw: 1.2 }) + '<animate attributeName="opacity" values="1;.2;1" dur="1.6s" repeatCount="indefinite"/></g>';
    s += '<g opacity="1">' + sparkleShape(58, 52, 3.8, '#fff', { sw: 1.2 }) + '<animate attributeName="opacity" values=".2;1;.2" dur="1.9s" repeatCount="indefinite"/></g>';
    return s;
  };

  // 지가르데 알 망치: dark metal head with green hex emblem, wooden handle with black wraps
  ITEM_DRAW.zygardehammer = function (id) {
    var s = '<defs>' + zgGlow(id) +
      '<linearGradient id="' + id + 'M" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a707b"/><stop offset=".35" stop-color="#454a53"/><stop offset=".36" stop-color="#3a3e46"/><stop offset="1" stop-color="#22252a"/></linearGradient></defs>';
    s += '<g transform="rotate(-35 32 34)">';
    // handle
    s += K([[29, 26], [35, 26], [35.5, 60], [28.5, 60]], '#b07f4c', { sw: 2.6 });
    s += L([[30.8, 30], [30.6, 56]], { color: '#e0b27a', w: 1.6, op: .8 });
    s += K([[28.2, 52], [35.8, 52], [36, 58], [28, 58]], ZG_D, { sw: 2 }) + K([[28.6, 36], [35.4, 36], [35.5, 40], [28.5, 40]], ZG_D, { sw: 1.8 });
    s += L([[29, 54.5], [35, 54.5]], { color: ZG_G, w: 1.2, nojit: 1 });
    // head
    s += '<path d="M10 12 L54 12 L56 15 L56 27 L54 30 L10 30 L8 27 L8 15Z" fill="#2a1c12" opacity=".22" transform="translate(1.6 2.2)"/>';
    s += '<path d="M10 12 L54 12 L56 15 L56 27 L54 30 L10 30 L8 27 L8 15Z" fill="url(#' + id + 'M)" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round"/>';
    s += K([[5, 13], [11, 13], [11, 29], [5, 29]], ZG_D, { sw: 2.2 }) + K([[53, 13], [59, 13], [59, 29], [53, 29]], ZG_D, { sw: 2.2 });
    s += L([[8, 16], [8, 26]], { color: ZG_G, w: 1.3, nojit: 1, op: .9 }) + L([[56, 16], [56, 26]], { color: ZG_G, w: 1.3, nojit: 1, op: .9 });
    s += L([[14, 15], [50, 15]], { color: '#fff', w: 1.8, op: .45, nojit: 1 });
    // green hex emblem
    s += '<path d="' + zgHexD(32, 21, 7.6, 30) + '" fill="#121416" stroke="' + INK + '" stroke-width="1.8" stroke-linejoin="round"/>';
    s += '<path d="' + zgHexD(32, 21, 5.6, 30) + '" fill="none" stroke="' + ZG_G + '" stroke-width="1.8" stroke-linejoin="round" filter="url(#' + id + 'gl)"/>';
    s += '<path d="' + zgHexD(32, 21, 2.4, 30) + '" fill="' + ZG_G + '" filter="url(#' + id + 'gl)"/>';
    s += '</g>';
    s += sparkleShape(54, 46, 4.5, ZG_G, { sw: 1.2 }) + sparkleShape(60, 38, 2.6, '#fff', { sw: 1 });
    return s;
  };

  // 지가르데 셀: tiny green gel blob with a red core dot (junk tier)
  ITEM_DRAW.zygardecell = function () {
    var s = '';
    s += O(32, 54, 15, 3.5, '#2a1c12', { sw: 0, op: .18, n: 10 });
    s += S([[32, 20], [41, 24], [47, 33], [48, 44], [42, 52], [32, 54], [22, 52], [16, 44], [17, 33], [23, 24]], ZG_G);
    s += S([[19, 44], [24, 50], [32, 52], [40, 50], [45, 44], [40, 47], [32, 48], [24, 47]], '#2fa84a', { sw: 0, op: .7 });
    // core
    s += O(32, 39, 6.2, 5.8, '#1d1f23', { sw: 1.8, n: 10 });
    s += C(32.4, 39.4, 3.3, '#e0403a', { sw: 0 }) + C(31.2, 38, 1.1, '#ffb0a8');
    // gloss + drip
    s += '<path d="M24 30 Q27 25 32 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75"/><circle cx="22.4" cy="34" r="1.3" fill="#fff" opacity=".7"/>';
    s += O(48, 52, 2.6, 2.2, ZG_G, { sw: 1.6, n: 8 });
    return s;
  };

  // 지가르데 뽑기 10연 무료권: black/green ticket with hex crest and big "10"
  ITEM_DRAW.zgticket10 = function (id) {
    var tk = 'M3 12 L61 12 L61 24 A7 7 0 0 0 61 40 L61 52 L3 52 L3 40 A7 7 0 0 0 3 24Z';
    var s = '<defs>' + zgGlow(id) +
      '<linearGradient id="' + id + 'T" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a3e45"/><stop offset=".5" stop-color="#25272c"/><stop offset="1" stop-color="#16171a"/></linearGradient>' +
      '<linearGradient id="' + id + 'B" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9df2a8"/><stop offset=".5" stop-color="' + ZG_G + '"/><stop offset="1" stop-color="#2fa84a"/></linearGradient>' +
      '<clipPath id="' + id + 'k"><path d="' + tk + '"/></clipPath></defs>';
    s += '<path d="' + tk + '" fill="#2a1c12" opacity=".25" transform="translate(1.5 2)"/>';
    s += '<path d="' + tk + '" fill="url(#' + id + 'T)" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/>';
    s += '<g clip-path="url(#' + id + 'k)">';
    // faint honeycomb backdrop
    var hx = '';
    for (var c = 0; c < 9; c++) for (var r = 0; r < 6; r++) hx += zgHexD(4 + c * 7.5, 10 + r * 8.6 + (c % 2 ? 4.3 : 0), 4.2);
    s += '<path d="' + hx + '" fill="none" stroke="' + ZG_G + '" stroke-width=".8" opacity=".22"/>';
    // green bands
    s += '<rect x="0" y="12" width="64" height="5" fill="url(#' + id + 'B)"/><rect x="0" y="47" width="64" height="5" fill="url(#' + id + 'B)"/>';
    s += '<rect x="-30" y="0" width="12" height="70" fill="#fff" opacity=".35" transform="rotate(20 32 32)"><animate attributeName="x" values="-30;-30;80" keyTimes="0;.5;1" dur="2.6s" repeatCount="indefinite"/></rect>';
    s += '</g>';
    s += '<path d="' + tk + '" fill="none" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/>';
    s += L([[3, 17], [61, 17]], { w: 1.2, nojit: 1, op: .7 }) + L([[3, 47], [61, 47]], { w: 1.2, nojit: 1, op: .7 });
    s += '<path d="M44 18 L44 46" stroke="' + ZG_G + '" stroke-width="1.3" stroke-dasharray="3 3" opacity=".7"/>';
    // hex crest
    s += '<path d="' + zgHexD(15, 32, 8, 30) + '" fill="#111214" stroke="' + ZG_G + '" stroke-width="1.8" stroke-linejoin="round" filter="url(#' + id + 'gl)"/>';
    s += '<path d="' + zgHexD(15, 32, 3.4, 30) + '" fill="' + ZG_G + '" filter="url(#' + id + 'gl)"/>';
    // "10"
    s += '<text x="33" y="39" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="19" font-weight="700" fill="' + ZG_G + '" stroke="' + INK + '" stroke-width="2.4" paint-order="stroke" filter="url(#' + id + 'gl)">10</text>';
    s += '<text x="53" y="35" text-anchor="middle" font-family="Jua, sans-serif" font-size="8" fill="#eaffd8" transform="rotate(90 53 32)">무료</text>';
    s += sparkleShape(60, 8, 5, '#eaffd8', { sw: 1.4 }) + sparkleShape(5, 56, 3.6, ZG_G, { sw: 1.1 });
    return s;
  };

  PP.itemArt = function (itemId, size) {
    size = size || 48;
    var id = uid(), key = itemKey(itemId), it = (PP.ITEMS && PP.ITEMS[itemId]) || {}, body;
    begin('item' + (key || itemId), 0.7, 2.4);
    shadeOn(id, '1 1.4');
    if (key && ITEM_DRAW[key]) body = ITEM_DRAW[key](id);
    else if (KIND_FALLBACK[it.kind]) body = ITEM_DRAW[KIND_FALLBACK[it.kind]](id);
    else if (it.kind === 'hold') {
      var hue = hash(itemId) % 360;
      body = orb('hsl(' + hue + ',80%,85%)', 'hsl(' + hue + ',55%,45%)', '', id, '');
    } else {
      var ch = String(it.name || itemId || '?').charAt(0);
      body = S([[14, 10], [50, 8], [54, 54], [10, 56]], '#f3e6c4') + C(20, 18, 3, '#fff', { sw: 1.4 }) +
        '<text x="32" y="42" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="22" fill="' + INK + '">' + ch.replace(/[<&]/g, '') + '</text>';
    }
    var idefs = shadeOff();
    return animLayer(svgOpen(64, 64, size, size, ' class="pp-item"') + '<defs>' + idefs + paperFilter(id + 'f', { edge: 1.8, dx: 2, dy: 2.5, freq: 1.1, shadow: .3, texture: typeof size === 'number' && size <= 64 ? false : undefined }) + '</defs><g filter="url(#' + id + 'f)">' + body + '</g></svg>');
  };

  // ---------- bushes ----------
  var BUSH_PAL = [
    ['#3f7f3a', '#5aa04a', '#79bd5a', '#9ed46e'],
    ['#356f44', '#4c935a', '#6db574', '#94d08e'],
    ['#4f7a2c', '#6e9c38', '#93bb48', '#bcd768'],
    ['#2f6b4f', '#46906a', '#62b083', '#8fd0a2']
  ];
  PP.bushArt = function (size, opts) {
    if (typeof size === 'object' && size) { opts = size; size = opts.size; }
    size = size || 140; opts = opts || {};
    var v = opts.variant == null ? 0 : opts.variant;
    if (typeof v === 'string') v = hash(v);
    v = ((v % 4) + 4) % 4;
    var p = BUSH_PAL[v], id = uid(), s = '';
    begin('bush' + v, 1.4, 3.6); shadeOn(id, '2 3');
    function leafy(cx, cy, r, fill, n, spike) {
      var pts = [], k = n || 9;
      for (var i = 0; i < k; i++) {
        var a = Math.PI + i / (k - 1) * Math.PI, rr = r * (0.9 + R() * 0.2);
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.9, spike ? 1 : 0]);
        if (i < k - 1) { var a2 = a + Math.PI / (k - 1) / 2; pts.push([cx + Math.cos(a2) * rr * 0.8, cy + Math.sin(a2) * rr * 0.72]); }
      }
      pts.push([cx + r * 0.9, cy + r * 0.5]); pts.push([cx - r * 0.9, cy + r * 0.5]);
      return S(pts, fill);
    }
    var spike = v === 2;
    if (v === 2) {
      // tall grass tuft
      s += K([[18, 128], [14, 60], [30, 100], [34, 30], [48, 96], [58, 20], [70, 94], [84, 26], [92, 96], [108, 40], [112, 100], [128, 58], [124, 128]], p[1]);
      s += K([[28, 128], [30, 80], [44, 108], [56, 56], [66, 108], [80, 62], [90, 110], [104, 76], [110, 128]], p[2]);
      s += K([[40, 130], [50, 96], [60, 118], [72, 90], [82, 118], [94, 100], [100, 130]], p[3]);
    } else {
      s += leafy(40, 92, 34, p[0], 8, spike) + leafy(100, 90, 34, p[0], 8, spike);
      s += leafy(70, 70, 40, p[1], 10, spike);
      s += leafy(34, 108, 28, p[2], 8) + leafy(106, 106, 28, p[2], 8) + leafy(70, 104, 34, p[3], 9);
      s += S([[14, 120], [126, 120], [122, 130], [18, 130]], p[0]);
      s += L([[50, 78], [58, 70]], { w: 2.2, op: .5 }) + L([[88, 64], [96, 72]], { w: 2.2, op: .5 }) + L([[60, 108], [68, 100]], { w: 2.2, op: .5 });
      if (v === 1) s += C(46, 96, 5, '#e5523c', {}) + C(96, 84, 5, '#e5523c', {}) + C(76, 58, 4.5, '#e5523c', {}) + C(110, 104, 4, '#e5523c', {});
      if (v === 3) s += sparkleShape(54, 62, 7, '#fff6c2', { sw: 2 }) + C(92, 100, 4, '#fff', {}) + C(36, 104, 3.5, '#f6b7cf', {}) + C(100, 66, 3.5, '#f6b7cf', {});
    }
    var bdefs = shadeOff();
    return svgOpen(140, 140, size, size, ' class="pp-bush"') + '<defs>' + bdefs + paperFilter(id + 'f', { texture: opts.texture }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };

  // ---------- UI decorations ----------
  var TIERS = {
    bronze: { ko: '브론즈', a: '#e0a26a', b: '#a8693a', c: '#f4c9a0' },
    silver: { ko: '실버', a: '#d9dee6', b: '#97a0ad', c: '#f5f7fa' },
    gold: { ko: '골드', a: '#f5cf4a', b: '#c9952a', c: '#fff0a8' },
    platinum: { ko: '플래티넘', a: '#a9e3dc', b: '#5fa8a2', c: '#e3fbf7' },
    diamond: { ko: '다이아', a: '#8ecbff', b: '#4a86d8', c: '#e2f3ff' },
    legendary: { ko: '레전더리', a: '#c39af0', b: '#7a4fc0', c: '#efe0ff' },
    champion: { ko: '포켓챔피언', a: '#ff8a7a', b: '#d0453a', c: '#ffe0a0' }
  };
  var TIER_KO = { '브론즈': 'bronze', '실버': 'silver', '골드': 'gold', '플래티넘': 'platinum', '다이아': 'diamond', '다이아몬드': 'diamond', '레전더리': 'legendary', '포켓챔피언': 'champion', '챔피언': 'champion' };
  var TIER_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'legendary', 'champion'];

  function starPts(cx, cy, R1, R2, n, rot) {
    var p = [], k = n * 2; rot = rot || -90;
    for (var i = 0; i < k; i++) { var a = (rot + i * 180 / n) * Math.PI / 180, r = i % 2 ? R2 : R1; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1]); }
    return p;
  }
  function rays(cx, cy, n, r1, r2, col, op, spin) {
    var s = '<g opacity="' + op + '">';
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, w = Math.PI / n * 0.45;
      s += '<path d="M' + f(cx + Math.cos(a - w) * r1) + ' ' + f(cy + Math.sin(a - w) * r1) + 'L' + f(cx + Math.cos(a) * r2) + ' ' + f(cy + Math.sin(a) * r2) + 'L' + f(cx + Math.cos(a + w) * r1) + ' ' + f(cy + Math.sin(a + w) * r1) + 'Z" fill="' + col + '"/>';
    }
    if (spin) s += '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="360 ' + cx + ' ' + cy + '" dur="' + spin + 's" repeatCount="indefinite"/>';
    return s + '</g>';
  }
  function wing(side, col, col2, big) {
    // side: -1 left, 1 right; feathers fanning out from (60±18, 56)
    var s = '', bx = 60 + side * 20, n = big ? 4 : 3;
    for (var i = n - 1; i >= 0; i--) {
      var len = (big ? 46 : 36) - i * 6, y0 = 44 + i * 9, tipx = bx + side * len, tipy = y0 - 18 + i * 8;
      s += S([[bx, y0 - 6], [bx + side * len * 0.55, y0 - 16 + i * 4], [tipx, tipy, 1], [bx + side * len * 0.6, y0 + 4 + i * 2], [bx, y0 + 8]], i % 2 ? col2 : col, { sw: 2.4 });
    }
    return s;
  }
  function laurel(side, col) {
    var s = '';
    for (var i = 0; i < 6; i++) {
      var a = (110 + i * 22) * Math.PI / 180, x = 60 + side * Math.cos(a) * -44, y = 60 + Math.sin(a) * 44;
      s += O(x, y, 8, 3.6, col, { sw: 2, rot: side * (i * 22 + 20) + (side < 0 ? 180 : 0), n: 8 });
    }
    return s;
  }
  function shimmerBand(id, clipD, dur, strength) {
    return '<clipPath id="' + id + 'c"><path d="' + clipD + '"/></clipPath><g clip-path="url(#' + id + 'c)"><rect x="-60" y="-20" width="26" height="170" fill="#fff" opacity="' + (strength || .55) + '" transform="rotate(25 60 60)">' +
      '<animate attributeName="x" values="-60;-60;160" keyTimes="0;.55;1" dur="' + dur + 's" repeatCount="indefinite"/></rect></g>';
  }
  function twinkle(x, y, r, delay) {
    return '<g opacity="0">' + sparkleShape(x, y, r, '#fff', { sw: 1.6 }) + '<animate attributeName="opacity" values="0;1;0" dur="1.8s" begin="' + delay + 's" repeatCount="indefinite"/></g>';
  }

  function badge(tier, opts) {
    var t = TIERS[tier] || TIERS.bronze, lvl = TIER_ORDER.indexOf(tier); if (lvl < 0) lvl = 0;
    var id = uid(), s = '', fx = '', size = opts.size || 64, anim = opts.animate !== false;
    begin('badge' + tier, 0.6, 3);
    var G = 'url(#' + id + 'b)', G2 = 'url(#' + id + 'd)';
    var defs = '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + t.c + '"/><stop offset=".35" stop-color="' + t.a + '"/><stop offset=".55" stop-color="' + t.c + '"/><stop offset="1" stop-color="' + t.b + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + t.a + '"/><stop offset="1" stop-color="' + t.b + '"/></linearGradient>' +
      '<radialGradient id="' + id + 'g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' + t.c + '" stop-opacity=".9"/><stop offset="1" stop-color="' + t.a + '" stop-opacity="0"/></radialGradient>';
    var shieldD = cpath([[24, 24, 1], [60, 13], [96, 24, 1], [94, 66], [60, 104, 1], [26, 66]], true, true);
    var clipD = shieldD;
    var paperBall = function (cx, cy, r, top) {
      return C(cx, cy, r, '#fbf5e6', { sw: 2.4 }) + '<path d="M' + (cx - r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy + 'Z" fill="' + top + '" stroke="' + INK + '" stroke-width="2.4"/>' +
        L([[cx - r, cy], [cx + r, cy]], { w: 3.6, nojit: 1 }) + C(cx, cy, r * 0.32, '#fbf5e6', { sw: 2.2 });
    };
    if (tier === 'bronze') {
      s += '<path d="' + shieldD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2"/>';
      s += S([[34, 30], [60, 23], [86, 30], [84, 64], [60, 92], [36, 64]], t.b, { sw: 2, op: .55, flat: 1 });
      s += paperBall(60, 56, 17, t.a);
      s += C(32, 30, 2.6, t.c, { sw: 1.4 }) + C(88, 30, 2.6, t.c, { sw: 1.4 }) + C(60, 94, 2.6, t.c, { sw: 1.4 });
    } else if (tier === 'silver') {
      s += wing(-1, '#f4f7fb', '#cfd6e0') + wing(1, '#f4f7fb', '#cfd6e0');
      s += '<path d="' + shieldD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2"/>';
      s += S([[34, 30], [60, 23], [86, 30], [84, 64], [60, 92], [36, 64]], t.b, { sw: 2, op: .45, flat: 1 });
      s += paperBall(60, 54, 16, '#7f8b9c');
      s += sparkleShape(60, 84, 6, '#fff', { sw: 1.6 });
    } else if (tier === 'gold') {
      s += K([[38, 92], [28, 116], [42, 110], [50, 120], [56, 96]], '#d0453a', { sw: 2.4 }) + K([[82, 92], [92, 116], [78, 110], [70, 120], [64, 96]], '#d0453a', { sw: 2.4 });
      var crestD = cpath([[22, 34, 1], [40, 30], [60, 36, 1], [80, 30], [98, 34, 1], [96, 70], [60, 106, 1], [24, 70]], true, true);
      clipD = crestD;
      s += '<path d="' + crestD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2"/>';
      s += O(60, 66, 22, 22, t.b, { sw: 2.2 }) + O(60, 66, 17, 17, t.c, { sw: 1.6 });
      s += K(starPts(60, 66, 14, 6, 5), '#fff', { sw: 2 });
      // crown
      s += K([[36, 34], [32, 8], [46, 20], [60, 2], [74, 20], [88, 8], [84, 34]], G, { sw: 2.8 });
      s += C(32, 8, 3, '#fff', { sw: 1.4 }) + C(60, 2, 3.4, '#fff', { sw: 1.4 }) + C(88, 8, 3, '#fff', { sw: 1.4 });
      s += C(60, 24, 4, '#d0453a', { sw: 1.6 }) + C(45, 27, 2.6, '#4a86d8', { sw: 1.2 }) + C(75, 27, 2.6, '#4a86d8', { sw: 1.2 });
    } else if (tier === 'platinum') {
      s += laurel(-1, '#7cc6a6') + laurel(1, '#7cc6a6');
      var hexD = cpath([[60, 10, 1], [94, 30, 1], [94, 74, 1], [60, 100, 1], [26, 74, 1], [26, 30, 1]], true, true);
      clipD = hexD;
      s += '<path d="' + hexD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2"/>';
      s += '<path d="M60 10 L60 34 M94 30 L78 40 M94 74 L78 64 M60 100 L60 72 M26 74 L42 64 M26 30 L42 40" stroke="' + INK + '" stroke-width="1.6" opacity=".45"/>';
      s += K([[60, 34], [78, 40], [78, 64], [60, 72], [42, 64], [42, 40]], t.c, { sw: 2.2 });
      s += K(starPts(60, 53, 15, 6.5, 5), '#fff', { sw: 2 });
      s += K([[26, 30], [60, 10], [60, 34], [42, 40]], '#fff', { sw: 0, op: .35 });
    } else if (tier === 'diamond') {
      fx += rays(60, 56, 12, 20, 60, '#bfe6ff', .75, anim ? 18 : 0);
      s += O(60, 56, 40, 40, 'url(#' + id + 'g)', { sw: 0, n: 16 });
      var gemD = cpath([[34, 30, 1], [86, 30, 1], [104, 50, 1], [60, 108, 1], [16, 50, 1]], true, true);
      clipD = gemD;
      s += '<path d="' + gemD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2" stroke-linejoin="round"/>';
      s += '<path d="M16 50 L104 50 M34 30 L46 50 L60 30 L74 50 L86 30 M46 50 L60 108 L74 50 M16 50 L60 108 M104 50 L60 108" fill="none" stroke="' + INK + '" stroke-width="1.6" opacity=".5"/>';
      s += K([[34, 30], [46, 50], [16, 50]], '#fff', { sw: 0, op: .55 }) + K([[60, 30], [74, 50], [46, 50]], '#fff', { sw: 0, op: .35 }) + K([[46, 50], [60, 108], [16, 50]], t.b, { sw: 0, op: .35 });
      s += sparkleShape(84, 26, 7, '#fff', { sw: 1.6 });
    } else if (tier === 'legendary') {
      // flames
      var fl = [[22, 92], [14, 58], [26, 70], [26, 34], [40, 54], [46, 14], [56, 40], [60, 2], [64, 40], [74, 14], [80, 54], [94, 34], [94, 70], [106, 58], [98, 92]];
      fx += '<g opacity=".55">' + O(60, 50, 50, 50, 'url(#' + id + 'g)', { sw: 0, n: 16 }) + '</g>';
      s += wing(-1, '#d9b8ff', '#9e70e0', true) + wing(1, '#d9b8ff', '#9e70e0', true);
      s += '<g transform="translate(60 70) scale(1.25 1.4) translate(-60 -70)">' + S(fl.map(function (p, i) { return [p[0], p[1], i % 2]; }), '#ff5f9a', { sw: 2.2 });
      s += S(fl.map(function (p, i) { return [60 + (p[0] - 60) * .7, 66 + (p[1] - 66) * .74, i % 2]; }), '#ffb14a', { sw: 0 });
      s += S(fl.map(function (p, i) { return [60 + (p[0] - 60) * .45, 70 + (p[1] - 70) * .5, i % 2]; }), '#ffe58a', { sw: 0 }) + '</g>';
      var ld = cpath([[60, 22, 1], [88, 40], [92, 72], [60, 100, 1], [28, 72], [32, 40]], true, true);
      clipD = ld;
      s += '<path d="' + ld + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2"/>';
      s += O(60, 62, 18, 18, '#2f1f4a', { sw: 2.2 });
      s += K(starPts(60, 62, 14, 5.5, 4, -90), '#ffd36b', { sw: 1.8 }) + C(60, 62, 3.4, '#fff');
    } else {
      // champion: rays + ribbons + crowned trophy-star
      fx += rays(60, 58, 16, 24, 62, '#ffe27a', .8, anim ? 14 : 0);
      s += O(60, 58, 44, 44, 'url(#' + id + 'g)', { sw: 0, n: 16 });
      s += K([[40, 84], [22, 122], [36, 114], [44, 126], [56, 92]], '#4a7ee0', { sw: 2.4 }) + K([[80, 84], [98, 122], [84, 114], [76, 126], [64, 92]], '#e5483c', { sw: 2.4 });
      var sp = starPts(60, 62, 42, 19, 5);
      clipD = cpath(sp, true, true);
      s += '<path d="' + clipD + '" fill="' + G + '" stroke="' + INK + '" stroke-width="3.2" stroke-linejoin="round"/>';
      s += K(starPts(60, 62, 30, 13.5, 5), '#fff6c2', { sw: 1.8, op: .9 });
      // trophy cup in the middle
      s += S([[48, 50], [72, 50], [70, 66], [60, 72], [50, 66]], '#f5cf4a', { sw: 2.2 });
      s += L([[48, 54], [42, 54], [44, 62], [50, 64]], { w: 2.2 }) + L([[72, 54], [78, 54], [76, 62], [70, 64]], { w: 2.2 });
      s += K([[56, 72], [64, 72], [66, 80], [54, 80]], '#c9952a', { sw: 2 });
      // crown
      s += K([[40, 24], [36, 2], [49, 12], [60, -6], [71, 12], [84, 2], [80, 24]], G, { sw: 2.8 });
      s += C(36, 2, 3, '#fff', { sw: 1.4 }) + C(60, -6, 3.4, '#ff6b6b', { sw: 1.4 }) + C(84, 2, 3, '#fff', { sw: 1.4 }) + C(60, 16, 3.6, '#4a7ee0', { sw: 1.4 });
    }
    var shine = (lvl >= 4 && anim) ? shimmerBand(id, clipD, tier === 'champion' ? 2.4 : 3.2, tier === 'champion' ? .7 : .5) : '';
    var tw = '';
    if (anim && lvl >= 4) tw = twinkle(18, 20, 6, 0) + twinkle(102, 34, 5, .6) + twinkle(96, 96, 4.5, 1.2) + (lvl >= 5 ? twinkle(20, 92, 5, .9) : '');
    var label = '';
    if (opts.label) {
      label = K([[14, 120], [106, 118], [110, 140], [10, 142]], '#fbf5e6', { sw: 2.4, nojit: 1 }) +
        '<text x="60" y="137" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="' + (t.ko.length > 4 ? 14 : 17) + '" fill="' + INK + '">' + t.ko + '</text>';
    }
    var vh = opts.label ? 148 : 130;
    return animLayer(svgOpen(120, vh, size, Math.round(size * vh / 120), ' class="pp-badge pp-badge-' + tier + '" role="img" aria-label="' + t.ko + '"') +
      '<defs>' + defs + paperFilter(id + 'f', { edge: 2.4, dx: 3, dy: 4, texture: opts.texture }) + '</defs>' +
      '<g transform="translate(0 6)">' + fx + '<g filter="url(#' + id + 'f)">' + s + '</g>' + shine + tw + '</g>' + label + '</svg>');
  }

  var UI = {};
  UI.logo = function (o) {
    var id = uid(), w = o.size || o.width || 360, s = '';
    begin('logo', 1, 3.2);
    // paper ball (original): kraft & cream halves with a folded corner
    s += '<g transform="rotate(-10 52 60)">';
    s += O(52, 60, 40, 40, CREAM, { n: 16 });
    s += '<path d="M12 60 A40 40 0 0 1 92 60 Z" fill="#ef6a4c" stroke="' + INK + '" stroke-width="3.2"/>';
    s += K([[64, 24], [86, 40], [70, 44]], '#c9452e', { sw: 2.4 });
    s += L([[13, 60], [91, 60]], { w: 6, nojit: 1 });
    s += C(52, 60, 12, CREAM, {}) + C(52, 60, 5.5, '#f7cf3e', { sw: 2 });
    s += L([[24, 42], [32, 32]], { color: '#fff', w: 3.2, op: .7 }) + '</g>';
    var letters = ['포', '켓', '페', '이', '퍼'], cols = ['#f7cf3e', '#86cdef', '#f7b6cf', '#7fd3b7', '#f2a65a'], rots = [-6, 4, -3, 5, -4];
    letters.forEach(function (ch, i) {
      var x = 112 + i * 49, y = 60;
      s += '<g transform="rotate(' + rots[i] + ' ' + (x + 21) + ' ' + y + ')">';
      s += K([[x, y - 26], [x + 44, y - 28], [x + 46, y + 24], [x + 2, y + 26]], cols[i]);
      s += '<text x="' + (x + 23) + '" y="' + (y + 13) + '" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="38" fill="' + INK + '">' + ch + '</text></g>';
    });
    return svgOpen(360, 120, w, Math.round(w / 3), ' class="pp-logo" role="img" aria-label="포켓페이퍼"') + '<defs>' + paperFilter(id + 'f', { dx: 4, dy: 5 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };
  UI.tape = function (o) {
    var w = o.width || o.w || 120, h = o.height || o.h || 34, col = o.color || '#f3d36b', s = '', pts = [], i;
    begin('tape' + w, 0, 0);
    var n = Math.max(3, Math.round(h / 6));
    for (i = 0; i <= n; i++) pts.push([i % 2 ? 4 : 0, i * h / n]);
    for (i = n; i >= 0; i--) pts.push([w - (i % 2 ? 4 : 0), i * h / n]);
    var d = 'M' + pts[0][0] + ' 0 L' + pts.map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join(' L') + 'Z';
    // reorder: left edge down then right edge up
    var left = [], right = [];
    for (i = 0; i <= n; i++) left.push([i % 2 ? 4 : 0, i * h / n]);
    for (i = n; i >= 0; i--) right.push([w - (i % 2 ? 4 : 0), i * h / n]);
    d = 'M' + left.concat(right).map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join(' L') + 'Z';
    s += '<path d="' + d + '" fill="' + col + '" opacity=".78"/>';
    s += '<path d="M6 ' + f(h * .3) + ' L' + (w - 6) + ' ' + f(h * .3) + '" stroke="#fff" stroke-width="2" opacity=".35"/>';
    return svgOpen(w, h, w, h, ' class="pp-tape"') + s + '</svg>';
  };
  UI['torn-edge'] = function (o) {
    var w = o.width || o.w || 400, h = o.height || o.h || 24, col = o.color || CREAM, flipY = o.side === 'top';
    var r = rng(hash('torn' + w + (o.seed || ''))), pts = ['0 0'], x = 0;
    while (x < w) { x = Math.min(w, x + 6 + r() * 12); pts.push(f(x) + ' ' + f(h * 0.35 + r() * h * 0.55)); }
    pts.push(w + ' 0');
    var d = 'M' + pts.join(' L') + 'Z';
    var g = flipY ? ' transform="translate(0 ' + h + ') scale(1 -1)"' : '';
    return svgOpen(w, h, '100%', h, ' class="pp-torn" preserveAspectRatio="none"') + '<g' + g + '><path d="' + d + '" fill="#000" opacity=".18" transform="translate(0 3)"/><path d="' + d + '" fill="' + col + '"/></g></svg>';
  };
  UI['sticky-note'] = function (o) {
    var id = uid(), size = o.size || 120, col = o.color || '#fbe68a', s = '';
    begin('sticky' + col, 0.8, 0);
    s += S([[6, 8], [114, 6], [116, 104], [92, 116], [8, 114]], col, { sw: 0 });
    s += S([[92, 116], [96, 98], [116, 104]], shade(col, -30), { sw: 0 });
    s += '<path d="M14 36 H106 M14 58 H106 M14 80 H100" stroke="#c9a63c" stroke-width="1.4" opacity=".55"/>';
    var tape = '<rect x="38" y="-4" width="44" height="14" fill="#f3f0e6" opacity=".75" transform="rotate(-4 60 3)"/>';
    return svgOpen(120, 120, size, size, ' class="pp-sticky"') + '<defs>' + paperFilter(id + 'f', { edge: 0, dx: 2, dy: 4, shadow: .25 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g>' + tape + '</svg>';
  };
  UI['stamp-done'] = function (o) {
    var id = uid(), size = o.size || 110, red = o.color || '#d9362b', txt = o.text || '완료!';
    var s = '<defs><filter id="' + id + 'r" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.55"/><feComposite in="SourceGraphic" operator="in"/></filter></defs>';
    s += '<g filter="url(#' + id + 'r)" transform="rotate(-14 60 60)" opacity=".9">';
    s += '<circle cx="60" cy="60" r="50" fill="none" stroke="' + red + '" stroke-width="6"/><circle cx="60" cy="60" r="41" fill="none" stroke="' + red + '" stroke-width="2.4"/>';
    s += '<rect x="8" y="44" width="104" height="32" fill="' + red + '"/>';
    s += '<text x="60" y="70" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="26" fill="#fff8ee">' + txt + '</text>';
    s += '<path d="M42 30 l4 -8 l4 8 l-8 -5 h8z M70 30 l4 -8 l4 8 l-8 -5 h8z M56 96 l4 -8 l4 8 l-8 -5 h8z" fill="' + red + '"/>';
    s += '</g>';
    return svgOpen(120, 120, size, size, ' class="pp-stamp"') + s + '</svg>';
  };
  UI['quest-scroll'] = function (o) {
    var id = uid(), size = o.size || 120, s = '';
    begin('scroll', 0.8, 3);
    shadeOn(id, '1.6 2');
    s += S([[22, 18], [100, 14], [102, 100], [24, 104]], '#f6e7c4');
    s += '<path d="M34 38 H90 M34 54 H92 M34 70 H86 M34 86 H70" stroke="#b9925c" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>';
    s += K([[30, 36], [33, 40], [28, 41]], '#e5483c', { sw: 0 });
    s += O(18, 18, 10, 10, '#d9b070') + O(18, 18, 4, 4, '#a8794a', { sw: 1.6 });
    s += S([[14, 8], [104, 4], [108, 18], [18, 28]], '#e2c38a') + O(106, 12, 8, 9, '#c9a066');
    s += S([[18, 96], [104, 94], [106, 112], [20, 114]], '#e2c38a') + O(106, 104, 8, 9, '#c9a066');
    s += K([[56, 104], [52, 122], [60, 116], [66, 124], [66, 104]], '#d9362b', { sw: 2 }) + C(61, 104, 7, '#e5483c', { sw: 2 });
    var d = shadeOff();
    return svgOpen(120, 130, size, Math.round(size * 130 / 120), ' class="pp-scroll"') + '<defs>' + d + paperFilter(id + 'f', { edge: 1.6, dx: 3, dy: 3 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };
  UI.coin = function (o) {
    var id = uid(), size = o.size || 32, s = '';
    begin('coin', 0.6, 2.6);
    s += O(32, 34, 26, 26, '#c9952a', { n: 16 });
    s += O(30, 31, 26, 26, '#f5cf4a', { n: 16 });
    s += O(30, 31, 18, 18, 'none', { sw: 1.8, op: .55, n: 14 });
    s += '<text x="30" y="40" text-anchor="middle" font-family="Jua, Gaegu, sans-serif" font-size="24" fill="#9c6a1a" stroke="' + INK + '" stroke-width="1" paint-order="stroke">P</text>';
    s += L([[14, 20], [20, 13]], { color: '#fff', w: 3, op: .7 });
    return svgOpen(64, 64, size, size, ' class="pp-coin"') + '<defs>' + paperFilter(id + 'f', { edge: 1.6, dx: 2, dy: 2, freq: 1.1 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };
  UI.hammer = function (o) {
    var id = uid(), size = o.size || 48, s = '';
    begin('hammer', 0.6, 2.6);
    s += '<g transform="rotate(-35 32 32)">';
    s += K([[29, 22], [35, 22], [36, 62], [28, 62]], '#c08a4e');
    s += L([[31, 28], [31, 58]], { color: '#e9b77a', w: 1.6 });
    s += K([[12, 8], [52, 8], [54, 24], [10, 24]], '#aeb6c2');
    s += K([[12, 8], [20, 8], [20, 24], [10, 24]], '#7f8999', { sw: 2 });
    s += L([[24, 12], [48, 12]], { color: '#fff', w: 2, op: .7 }) + '</g>';
    s += sparkleShape(54, 46, 7, '#fff3a8', { sw: 1.8 });
    return svgOpen(64, 64, size, size, ' class="pp-hammer"') + '<defs>' + paperFilter(id + 'f', { edge: 1.6, dx: 2, dy: 2, freq: 1.1 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };
  UI.sparkle = function (o) {
    var size = o.size || 32, col = o.color || '#fff3a8';
    begin('sparkle', 0, 2.4);
    return svgOpen(64, 64, size, size, ' class="pp-sparkle"') + sparkleShape(30, 30, 26, col) + sparkleShape(52, 52, 9, '#fff') + '</svg>';
  };
  UI['grass-bg'] = function (o) {
    var id = uid(), w = o.width || o.w || 320, h = o.height || o.h || Math.round(w * 0.28), s = '';
    begin('grass' + (o.variant || 0), 1.2, 3.2);
    var cx = 160, cy = 40;
    var pal = o.dark ? ['#3b5e2c', '#4f7a36', '#6b9a46'] : ['#6b5236', '#7fb75a', '#a6d47a'];
    s += O(cx, cy + 9, 150, 30, pal[0], { n: 18 });   // side (dirt)
    s += O(cx, cy, 150, 30, pal[1], { n: 18 });
    s += O(cx - 6, cy - 3, 112, 19, pal[2], { n: 16, sw: 0, op: .8 });
    var r = rng(hash('tufts' + (o.variant || 0)));
    for (var i = 0; i < 9; i++) {
      var a = (i / 9) * Math.PI * 2 + 0.3, tx = cx + Math.cos(a) * 128, ty = cy + Math.sin(a) * 22;
      if (Math.sin(a) < -0.3) continue;
      var tw = 6 + r() * 6;
      s += K([[tx - tw, ty + 3], [tx - tw * 0.6, ty - 10 - r() * 6], [tx - 1, ty - 1], [tx + 2, ty - 14 - r() * 6], [tx + tw * 0.4, ty - 2], [tx + tw, ty - 9 - r() * 4], [tx + tw, ty + 3]], pal[2], { sw: 2.4 });
    }
    s += C(110, 44, 3, '#fff', { sw: 1.4 }) + C(116, 47, 2.6, '#f7cf3e', { sw: 1.2 }) + C(214, 36, 3, '#f7b6cf', { sw: 1.4 });
    return svgOpen(320, 90, w, h, ' class="pp-ground" preserveAspectRatio="none"') + '<defs>' + paperFilter(id + 'f', { edge: 0, dx: 0, dy: 6, shadow: .25 }) + '</defs><g filter="url(#' + id + 'f)" transform="translate(0 10)">' + s + '</g></svg>';
  };
  UI['sky-bg'] = function (o) {
    var id = uid(), w = o.width || o.w || 800, h = o.height || o.h || 400, s = '';
    var night = !!o.night;
    begin('sky', 2, 3);
    var g = '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1">' + (night ?
      '<stop offset="0" stop-color="#2b3a66"/><stop offset="1" stop-color="#6a6fa8"/>' :
      '<stop offset="0" stop-color="#9fd3ee"/><stop offset=".7" stop-color="#d6efe8"/><stop offset="1" stop-color="#f6efd2"/>') + '</linearGradient>';
    s += '<rect x="-10" y="-10" width="820" height="420" fill="url(#' + id + 's)"/>';
    // sun / moon
    s += night ? O(660, 80, 34, 34, '#fbf0c0') + O(676, 70, 30, 30, '#2f3f6c', { sw: 0 }) : O(660, 86, 44, 44, '#ffd66b') + O(660, 86, 30, 30, '#ffe79a', { sw: 0 });
    function cloud(x, y, sc) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')">' + S([[-70, 20], [-60, -4], [-34, -10], [-18, -34], [16, -36], [36, -14], [62, -16], [78, 4], [70, 22]], night ? '#8d93c4' : '#fffdf6') + '</g>';
    }
    s += cloud(160, 90, 1.1) + cloud(460, 60, 0.8) + cloud(720, 200, 0.7) + cloud(300, 190, 0.6);
    // distant paper hills
    s += S([[-20, 330], [80, 270], [200, 300], [320, 250], [460, 300], [580, 260], [720, 290], [830, 270], [830, 420], [-20, 420]], night ? '#3d5a4a' : '#a9d38a');
    s += S([[-20, 360], [120, 320], [260, 350], [420, 316], [560, 352], [700, 324], [830, 350], [830, 420], [-20, 420]], night ? '#2f4a3b' : '#8cc06e');
    if (night) for (var i = 0; i < 14; i++) s += sparkleShape(40 + (i * 53) % 760, 20 + (i * 37) % 160, 4 + (i % 3) * 2, '#fff6c2', { sw: 0 });
    return svgOpen(800, 400, w, h, ' class="pp-sky" preserveAspectRatio="xMidYMid slice"') + '<defs>' + g + paperFilter(id + 'f', { edge: 0, dx: 0, dy: 0, shadow: 0, freq: .5, freq2: .2 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };

  // 캐시 적용 (결정적인 그림만)
  PP.art = memoize(PP.art, function (sid, o) {
    o = o || {};
    return 'a|' + sid + '|' + o.size + '|' + !!o.flip + '|' + !!o.shiny + '|' + o.texture + '|' + o.still;
  });
  PP.itemArt = memoize(PP.itemArt, function (iid, size) { return 'i|' + iid + '|' + size; });
  PP.bushArt = memoize(PP.bushArt, function (size, o) {
    if (typeof size === 'object' && size) { o = size; size = o.size; }
    o = o || {};
    return 'b|' + size + '|' + o.variant + '|' + o.texture;
  });

  PP.uiArt = function (name, opts) {
    opts = opts || {};
    name = String(name || '');
    if (name.indexOf('badge-') === 0 || name === 'badge') {
      var t = name.slice(6) || opts.tier || 'bronze';
      t = TIER_KO[t] || t;
      return badge(t, opts);
    }
    if (TIER_KO[name] || TIERS[name]) return badge(TIER_KO[name] || name, opts);
    return UI[name] ? UI[name](opts) : '';
  };
  PP.TIER_ART_IDS = TIER_ORDER.slice();
  PP.ART_TIERS = TIER_ORDER.map(function (k) { return { id: k, name: TIERS[k].ko }; });
  PP.ART_SPECIES = ['pikachu', 'squirtle', 'bulbasaur', 'lucario', 'mew', 'mewtwo', 'mewtwo_mega_x', 'mewtwo_mega_y', 'palkia', 'dialga', 'magnezone'];
  PP.ART_SPECIES_ALL = ['pikachu', 'raichu', 'charmander', 'charmeleon', 'charizard', 'squirtle', 'wartortle', 'blastoise', 'bulbasaur', 'ivysaur', 'venusaur', 'lucario', 'mew', 'mewtwo', 'mewtwo_mega_x', 'mewtwo_mega_y', 'palkia', 'palkia_origin', 'dialga', 'dialga_origin', 'magnezone', 'rayquaza', 'rayquaza_mega', 'zygarde', 'kyogre', 'kyogre_primal', 'groudon', 'groudon_primal', 'deoxys', 'hooh', 'lunala', 'zacian', 'zamazenta', 'chikorita', 'grookey', 'rowlet'];
  // ================= 배틀/연출 이펙트 (종이 스타일) =================
  // PP.playFx(layerEl, { move, type, cat, from:{x,y}, to:{x,y}, crit, eff, side, ... }) -> Promise
  var FXI = '#2b2622';
  function reduced() { if (typeof PP.FX_REDUCED === 'boolean') return PP.FX_REDUCED; try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function psvg(body, vb) { vb = vb || 100; return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vb + ' ' + vb + '" width="100%" height="100%" style="overflow:visible;display:block">' + body + '</svg>'; }
  function pshape(d, fill, sw, extra) {
    return '<path d="' + d + '" fill="rgba(40,25,15,.28)" transform="translate(3 4)"/><path d="' + d + '" fill="' + fill + '" stroke="' + FXI + '" stroke-width="' + (sw == null ? 4 : sw) + '" stroke-linejoin="round" stroke-linecap="round"/>' + (extra || '');
  }
  function starD(n, R1, R2, cx, cy) {
    var d = '', k = n * 2; cx = cx || 50; cy = cy || 50;
    for (var i = 0; i < k; i++) { var a = (i / k) * Math.PI * 2 - Math.PI / 2 + (i % 2 ? 0 : (Math.random() - .5) * .15), r = i % 2 ? R2 : R1 * (0.85 + Math.random() * 0.3); d += (i ? 'L' : 'M') + f(cx + Math.cos(a) * r) + ' ' + f(cy + Math.sin(a) * r); }
    return d + 'Z';
  }
  var FD = {
    bolt: 'M58 2 L20 56 L46 54 L30 98 L82 36 L54 38 L72 2Z',
    leaf: 'M50 4 C 88 26, 86 74, 50 96 C 14 74, 12 26, 50 4Z',
    drop: 'M50 4 C 62 32, 82 50, 82 66 A32 32 0 0 1 18 66 C 18 50, 38 32, 50 4Z',
    shard: 'M50 4 L92 58 L42 96 L10 38Z',
    cross: 'M38 8H62V38H92V62H62V92H38V62H8V38H38Z',
    up: 'M50 4 L92 50 L66 50 L66 96 L34 96 L34 50 L8 50Z',
    down: 'M50 96 L92 50 L66 50 L66 4 L34 4 L34 50 L8 50Z',
    scale: 'M50 4 C 88 30, 86 70, 50 96 C 34 70, 26 34, 50 4Z',
    flame: 'M50 98 C 18 96, 10 64, 30 40 C 30 56, 40 58, 40 50 C 36 30, 50 14, 62 2 C 60 24, 86 36, 86 64 C 86 86, 70 98, 50 98Z',
    puff: 'M20 70 C 4 70, 4 46, 22 46 C 20 26, 46 18, 56 32 C 66 16, 92 26, 86 46 C 100 50, 98 74, 80 74 Z',
    spark: 'M50 2 Q58 42 98 50 Q58 58 50 98 Q42 58 2 50 Q42 42 50 2Z',
    wave: 'M0 70 C 12 34, 40 18, 58 36 C 68 48, 56 62, 44 54 C 62 74, 88 62, 100 28 L100 100 L0 100Z',
    ball: 'M50 6 A44 44 0 1 1 49.9 6Z'
  };
  function shapeSvg(kind, fill, o) {
    o = o || {};
    var extra = '';
    if (kind === 'leaf') extra = '<path d="M50 10 L50 90" stroke="' + FXI + '" stroke-width="3" opacity=".6"/>';
    if (kind === 'ball') extra = '<path d="M20 40 L46 52 L40 74 M60 22 L58 48 L80 60" fill="none" stroke="' + FXI + '" stroke-width="2.6" opacity=".45"/>';
    if (kind === 'drop') extra = '<path d="M34 62 C 34 52, 40 46, 44 44" stroke="#fff" stroke-width="5" fill="none" opacity=".7" stroke-linecap="round"/>';
    if (kind === 'shard' || kind === 'scale') extra = '<path d="M50 8 L42 92" stroke="#fff" stroke-width="4" opacity=".45"/>';
    return psvg(pshape(FD[kind] || kind, fill, o.sw, extra));
  }
  function Fx(layer) {
    this.layer = layer; this.nodes = []; this.ps = []; this.ext = []; this.after = []; this.r = reduced(); this.k = this.r ? 0.45 : 1;
    var cs = window.getComputedStyle ? getComputedStyle(layer) : null;
    if (cs && cs.position === 'static') layer.style.position = 'relative';
    this.w = layer.clientWidth || 400; this.h = layer.clientHeight || 300;
    this.sc = Math.max(0.75, Math.min(1.8, Math.min(this.w, this.h) / 330 * 1.15));
  }
  Fx.prototype.add = function (html, x, y, w, h, z, raw) {
    if (!raw) { w *= this.sc; h *= this.sc; }
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:' + f(x - w / 2) + 'px;top:' + f(y - h / 2) + 'px;width:' + w + 'px;height:' + h + 'px;pointer-events:none;z-index:' + (z || 5) + ';will-change:transform,opacity';
    d.innerHTML = html; this.layer.appendChild(d); this.nodes.push(d); return d;
  };
  Fx.prototype.anim = function (el, kf, opt) {
    opt = opt || {};
    var multi = kf.length > 2;
    if (multi) kf.forEach(function (k) { if (!k.easing) k.easing = opt.easing && opt.easing !== 'linear' ? opt.easing : (opt.easing === 'linear' ? 'linear' : 'ease-out'); });
    var o = { duration: (opt.duration || 600) * this.k, delay: (opt.delay || 0) * this.k, easing: multi ? 'linear' : (opt.easing || 'cubic-bezier(.2,.7,.3,1)'), fill: 'both' };
    var p;
    if (el.animate) { var a = el.animate(kf, o); if (this.nodes.indexOf(el) < 0) this.ext.push(a); p = a.finished ? a.finished.catch(function () { }) : new Promise(function (r) { a.onfinish = r; }); }
    else p = new Promise(function (r) { setTimeout(r, o.duration + o.delay); });
    this.ps.push(p); return p;
  };
  Fx.prototype.wait = function (ms) { var p = new Promise(function (r) { setTimeout(r, ms * (reduced() ? .45 : 1)); }); this.ps.push(p); return p; };
  Fx.prototype.done = function () {
    var self = this;
    return Promise.all(this.ps).then(function () {
      // further animations may have been queued while waiting
      if (self.ps.length > self._n) { self._n = self.ps.length; return self.done(); }
      self.ext.forEach(function (a) { try { a.cancel(); } catch (e) { } });
      self.after.forEach(function (fn) { try { fn(); } catch (e) { } });
      self.nodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    });
  };
  Fx.prototype.n = function (count) { return Math.max(1, Math.round(count * (this.r ? 0.4 : 1))); };
  // ---- building blocks ----
  Fx.prototype.burst = function (at, kind, colors, count, dist, size, delay, spin) {
    for (var i = 0, n = this.n(count); i < n; i++) {
      var a = (i / n) * Math.PI * 2 + rnd(-.3, .3), dd = dist * this.sc * rnd(.6, 1.15), sz = size * rnd(.7, 1.2);
      var el = this.add(shapeSvg(kind, colors[i % colors.length]), at.x, at.y, sz, sz, 7);
      var rot = rnd(-180, 180), r2 = rot + (spin || 0) * rnd(.5, 1.2);
      this.anim(el, [{ transform: 'translate(0,0) rotate(' + rot + 'deg) scale(.3)', opacity: 1 },
        { transform: 'translate(' + f(Math.cos(a) * dd) + 'px,' + f(Math.sin(a) * dd) + 'px) rotate(' + r2 + 'deg) scale(1)', opacity: 1, offset: .7 },
        { transform: 'translate(' + f(Math.cos(a) * dd * 1.1) + 'px,' + f(Math.sin(a) * dd * 1.1 + 24) + 'px) rotate(' + r2 + 'deg) scale(.8)', opacity: 0 }], { duration: 650, delay: delay || 0 });
    }
  };
  Fx.prototype.fly = function (from, to, kind, color, size, delay, o) {
    o = o || {};
    var el = this.add(shapeSvg(kind, color), from.x, from.y, size, size, 8), dx = to.x - from.x, dy = to.y - from.y, arc = o.arc == null ? -40 : o.arc;
    var spin = o.spin || 0, ang = Math.atan2(dy, dx) * 180 / Math.PI + (o.angOff || 0);
    var kf = [];
    for (var i = 0; i <= 6; i++) {
      var t = i / 6, j = o.wiggle ? Math.sin(t * Math.PI * 3) * o.wiggle : 0;
      kf.push({ transform: 'translate(' + f(dx * t) + 'px,' + f(dy * t + arc * Math.sin(t * Math.PI) + j) + 'px) rotate(' + f((o.face ? ang : 0) + spin * t) + 'deg) scale(' + f(o.grow ? 0.5 + t * 0.7 : 1) + ')', opacity: i === 6 ? 0.2 : 1 });
    }
    return this.anim(el, kf, { duration: o.duration || 420, delay: delay || 0, easing: 'linear' });
  };
  Fx.prototype.ring = function (at, color, r, delay, o) {
    o = o || {};
    var el = this.add(psvg('<circle cx="50" cy="50" r="40" fill="none" stroke="' + FXI + '" stroke-width="' + ((o.w || 8) + 6) + '"/><circle cx="50" cy="50" r="40" fill="none" stroke="' + color + '" stroke-width="' + (o.w || 8) + '"' + (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + '/>'), at.x, at.y, r * 2, r * 2, o.z || 6);
    return this.anim(el, [{ transform: 'scale(.15) rotate(0deg)' + (o.skew ? ' skewX(0deg)' : ''), opacity: 1 }, { transform: 'scale(1) rotate(' + (o.rot || 0) + 'deg)' + (o.skew ? ' skewX(' + o.skew + 'deg)' : ''), opacity: 0 }], { duration: o.duration || 600, delay: delay || 0 });
  };
  Fx.prototype.flash = function (color, op, delay) {
    var el = this.add('', this.w / 2, this.h / 2, this.w, this.h, 4, true);
    el.style.background = color;
    return this.anim(el, [{ opacity: 0 }, { opacity: op || .6, offset: .25 }, { opacity: 0 }], { duration: 380, delay: delay || 0 });
  };
  Fx.prototype.banner = function (text, at, o) {
    o = o || {};
    var el = document.createElement('div'), fs = (o.fs || 30) * Math.min(1.4, this.sc);
    el.textContent = text;
    var clip = o.torn ? 'clip-path:polygon(0 8%,6% 0,14% 6%,24% 0,36% 5%,48% 0,60% 6%,72% 0,84% 5%,94% 0,100% 10%,97% 50%,100% 92%,90% 100%,78% 94%,64% 100%,50% 95%,36% 100%,22% 94%,10% 100%,0 90%,3% 50%);' : '';
    el.style.cssText = 'position:absolute;left:' + f(at.x) + 'px;top:' + f(at.y) + 'px;transform:translate(-50%,-50%);pointer-events:none;z-index:20;white-space:nowrap;' +
      'font-family:Jua,Gaegu,sans-serif;font-size:' + fs + 'px;line-height:1;padding:' + (fs * .3) + 'px ' + (fs * .55) + 'px;color:' + (o.color || FXI) + ';background:' + (o.bg || '#fff6d8') + ';' +
      'border:3px solid ' + FXI + ';border-radius:6px;box-shadow:4px 5px 0 rgba(40,25,15,.3);' + clip + (o.stroke ? '-webkit-text-stroke:1.2px ' + FXI + ';' : '');
    this.layer.appendChild(el); this.nodes.push(el);
    var rot = o.rot == null ? rnd(-8, 8) : o.rot;
    return this.anim(el, [
      { transform: 'translate(-50%,-50%) scale(2.2) rotate(' + (rot * 2) + 'deg)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(.92) rotate(' + rot + 'deg)', opacity: 1, offset: .18 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(' + rot + 'deg)', opacity: 1, offset: .3 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(' + rot + 'deg)', opacity: 1, offset: .8 },
      { transform: 'translate(-50%,-62%) scale(.96) rotate(' + rot + 'deg)', opacity: 0 }], { duration: o.duration || 1000, delay: o.delay || 0, easing: 'ease-out' });
  };
  Fx.prototype.comic = function (at, text, fill, size, delay) {
    var body = pshape(starD(12, 48, 30), fill || '#ffd84a', 4) + pshape(starD(12, 36, 22), '#fff', 0).replace(/rgba\(40,25,15,\.28\)/, 'none');
    if (text) body += '<text x="50" y="59" text-anchor="middle" font-family="Jua,Gaegu,sans-serif" font-size="26" fill="' + FXI + '" stroke="#fff" stroke-width="1" paint-order="stroke">' + text + '</text>';
    var el = this.add(psvg(body), at.x, at.y, size || 110, size || 110, 12);
    return this.anim(el, [{ transform: 'scale(.2) rotate(-20deg)', opacity: 1 }, { transform: 'scale(1.1) rotate(4deg)', opacity: 1, offset: .3 }, { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: .7 }, { transform: 'scale(1.15) rotate(0deg)', opacity: 0 }], { duration: 620, delay: delay || 0 });
  };
  Fx.prototype.beam = function (from, to, color, delay, o) {
    o = o || {};
    var dx = to.x - from.x, dy = to.y - from.y, L = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx) * 180 / Math.PI, h = o.h || 34;
    var pts = '';
    if (o.zig) { var n = Math.max(6, Math.round(L / 28)); for (var i = 0; i <= n; i++) pts += (i ? ' L' : 'M') + f(i / n * 1000) + ' ' + f(50 + (i % 2 ? -1 : 1) * rnd(18, 34) * (i && i < n ? 1 : 0)); }
    var body = o.zig ? '<path d="' + pts + '" fill="none" stroke="' + FXI + '" stroke-width="26" stroke-linejoin="miter"/><path d="' + pts + '" fill="none" stroke="' + color + '" stroke-width="15" stroke-linejoin="miter"/><path d="' + pts + '" fill="none" stroke="#fff" stroke-width="4" opacity=".8"/>'
      : '<path d="M0 30 L1000 18 L1000 82 L0 70Z" fill="' + FXI + '"/><path d="M0 36 L1000 26 L1000 74 L0 64Z" fill="' + color + '"/><path d="M0 46 L1000 42 L1000 56 L0 52Z" fill="#fff" opacity=".75"/>';
    var el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:' + f(from.x) + 'px;top:' + f(from.y - h / 2) + 'px;width:' + f(L) + 'px;height:' + h + 'px;transform-origin:0 50%;pointer-events:none;z-index:6;transform:rotate(' + f(ang) + 'deg)';
    el.innerHTML = '<svg viewBox="0 0 1000 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;overflow:visible">' + body + '</svg>';
    this.layer.appendChild(el); this.nodes.push(el);
    return this.anim(el, [{ transform: 'rotate(' + f(ang) + 'deg) scaleX(0)', opacity: 1 }, { transform: 'rotate(' + f(ang) + 'deg) scaleX(1)', opacity: 1, offset: .35 }, { transform: 'rotate(' + f(ang) + 'deg) scaleX(1) scaleY(.2)', opacity: 0 }], { duration: o.duration || 520, delay: delay || 0, easing: 'ease-out' });
  };
  Fx.prototype.rise = function (at, kind, color, count, spread, size, delay) {
    for (var i = 0, n = this.n(count); i < n; i++) {
      var x = at.x + rnd(-spread, spread), y = at.y + rnd(-10, 30), el = this.add(shapeSvg(kind, color), x, y, size, size, 9);
      this.anim(el, [{ transform: 'translateY(0) scale(.3)', opacity: 0 }, { transform: 'translateY(-20px) scale(1)', opacity: 1, offset: .3 }, { transform: 'translateY(-' + f(rnd(60, 100)) + 'px) scale(.9)', opacity: 0 }], { duration: 900, delay: (delay || 0) + i * 70 });
    }
  };
  Fx.prototype.debris = function (at, count) {
    var cols = ['#fbf5e6', '#e9dcc0', '#d9c6a0'];
    for (var i = 0, n = this.n(count); i < n; i++) {
      var a = rnd(-Math.PI, 0), d = rnd(30, 70), el = this.add(shapeSvg('ball', cols[i % 3], { sw: 3 }), at.x, at.y, rnd(10, 16), rnd(10, 16), 8);
      this.anim(el, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(' + f(Math.cos(a) * d) + 'px,' + f(Math.sin(a) * d) + 'px) rotate(200deg)', opacity: 1, offset: .5 }, { transform: 'translate(' + f(Math.cos(a) * d * 1.3) + 'px,' + f(Math.sin(a) * d + 50) + 'px) rotate(380deg)', opacity: 0 }], { duration: 700, easing: 'ease-out' });
    }
  };

  PP.fxShake = function (el, power, dur) {
    if (!el || !el.animate || reduced()) return Promise.resolve();
    power = power || 8; var kf = [];
    for (var i = 0; i <= 8; i++) { var p = power * (1 - i / 8); kf.push({ transform: i === 8 ? 'translate(0,0)' : 'translate(' + f(rnd(-p, p)) + 'px,' + f(rnd(-p, p)) + 'px)' }); }
    var a = el.animate(kf, { duration: dur || 360, easing: 'linear' });
    return a.finished ? a.finished.catch(function () { }) : Promise.resolve();
  };

  var TYPE_FX_COL = { normal: '#e9e1c6', fire: '#ff8a3c', water: '#5fa8f0', grass: '#6fc25a', electric: '#ffd83a', ice: '#a6e6f0', fighting: '#e0644a', poison: '#b06ad0', ground: '#d6a85a', flying: '#cfd8ff', psychic: '#ff7fb0', bug: '#a8c040', rock: '#b9a066', ghost: '#7d62b8', dragon: '#7a66f0', dark: '#5a4a44', steel: '#c9d2de', fairy: '#ffb0d8' };
  var DEBUFF = { growl: 1, leer: 1, tailwhip: 1, screech: 1, scaryface: 1, sandattack: 1, charm: 1, faketears: 1, metalsound: 1, stringshot: 1, smokescreen: 1, sweetscent: 1, featherdance: 1, confide: 1, supersonic: 1, thunderwave: 1, toxic: 1, poisonpowder: 1, sleeppowder: 1, stunspore: 1, hypnosis: 1, willowisp: 1, leechseed: 1, confuseray: 1, swagger: 1 };

  function moveFx(F, o) {
    var A = o.from || { x: F.w * .3, y: F.h * .7 }, B = o.to || { x: F.w * .7, y: F.h * .3 };
    var type = o.type || 'normal', mv = String(o.move || '').toLowerCase().replace(/[^a-z]/g, ''), col = TYPE_FX_COL[type] || '#e9e1c6', T0 = 0;
    if (o.cat === 'status') {
      if (o.change < 0 || DEBUFF[mv]) {
        var at = B;
        if (type === 'electric') F.burst(at, 'bolt', ['#ffd83a', '#fff27a'], 6, 50, 26, 0);
        else if (type === 'poison' || type === 'grass') F.burst(at, 'drop', [col, '#fff'], 7, 50, 20, 0);
        for (var i = 0; i < F.n(4); i++) {
          var el = F.add(shapeSvg('down', '#6fa0e8'), at.x + (i - 1.5) * 26, at.y - 40, 26, 34, 9);
          F.anim(el, [{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: .3 }, { transform: 'translateY(50px)', opacity: 0 }], { duration: 800, delay: i * 90 });
        }
      } else {
        F.ring(A, col, 70, 0, { w: 6, dash: '14 8', rot: 120 });
        F.rise(A, 'up', '#ff8a5a', 4, 40, 28, 100);
        F.burst(A, 'spark', ['#fff6b0', '#fff', col], 8, 70, 18, 150);
      }
      return T0;
    }
    if (mv === 'roaroftime') {
      var C0 = { x: F.w / 2, y: F.h / 2 };
      var clk = F.add(psvg(pshape('M50 4 A46 46 0 1 1 49.9 4Z', '#2f4684', 4) + '<circle cx="50" cy="50" r="36" fill="none" stroke="#7ff0ff" stroke-width="3" stroke-dasharray="4 6"/>' +
        '<g><path d="M50 50 L50 18" stroke="#7ff0ff" stroke-width="6" stroke-linecap="round"/><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="1080 50 50" dur="1s" repeatCount="1" fill="freeze"/></g>' +
        '<g><path d="M50 50 L72 50" stroke="#fff" stroke-width="5" stroke-linecap="round"/><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="-360 50 50" dur="1s" fill="freeze"/></g><circle cx="50" cy="50" r="6" fill="#c6f6ff" stroke="' + FXI + '" stroke-width="3"/>'), C0.x, C0.y, 150, 150, 6);
      F.anim(clk, [{ transform: 'scale(.2) rotate(-30deg)', opacity: 0 }, { transform: 'scale(1) rotate(0)', opacity: .95, offset: .25 }, { transform: 'scale(1.05)', opacity: .95, offset: .75 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 1100 });
      for (var r = 0; r < 4; r++) F.ring(A, r % 2 ? '#7ff0ff' : '#4f6fd0', Math.max(F.w, F.h) * .7, 150 + r * 120, { w: 5, duration: 800 });
      F.beam(A, B, '#73dcff', 420, { h: 46 });
      F.burst(B, 'shard', ['#3f60a0', '#73dcff', '#c6f6ff'], 10, 90, 26, 620, 300);
      F.flash('#c6f6ff', .5, 600);
      return 640;
    }
    if (mv === 'spacialrend') {
      for (var s2 = 0; s2 < 3; s2++) {
        var ang = -35 + s2 * 28, cut = F.add(psvg('<path d="M0 46 L100 40 L100 60 L0 54Z" fill="' + FXI + '"/><path d="M0 48 L100 44 L100 56 L0 52Z" fill="' + (s2 === 1 ? '#fff' : '#ff8ac0') + '"/>'), B.x, B.y, 260, 26, 9);
        F.anim(cut, [{ transform: 'rotate(' + ang + 'deg) scaleX(0)', opacity: 1 }, { transform: 'rotate(' + ang + 'deg) scaleX(1)', opacity: 1, offset: .3 }, { transform: 'rotate(' + ang + 'deg) scaleX(1.1) scaleY(.2)', opacity: 0 }], { duration: 600, delay: 100 + s2 * 120 });
      }
      F.ring(B, '#e783ad', 120, 0, { w: 5, skew: 30, rot: 90 });
      F.burst(B, 'shard', ['#f1ebf8', '#e77aa9', '#b9a2dc'], 10, 90, 22, 380, 400);
      F.flash('#ffd6ea', .45, 380);
      return 420;
    }
    if (mv === 'aurasphere' || mv === 'focusblast' || mv === 'energyball' || mv === 'shadowball') {
      var sc = mv === 'energyball' ? '#7cc85a' : mv === 'shadowball' ? '#5a3f8a' : '#6fb8ff';
      var sph = psvg(pshape('M50 6 A44 44 0 1 1 49.9 6Z', sc, 4) + '<circle cx="50" cy="50" r="28" fill="#fff" opacity=".55"/><circle cx="38" cy="36" r="9" fill="#fff"/>');
      var e2 = F.add(sph, A.x, A.y, 60, 60, 8), dx = B.x - A.x, dy = B.y - A.y;
      F.anim(e2, [{ transform: 'translate(0,0) scale(.3)', opacity: 1 }, { transform: 'translate(0,0) scale(1)', opacity: 1, offset: .25 }, { transform: 'translate(' + f(dx) + 'px,' + f(dy) + 'px) scale(1.15) rotate(360deg)', opacity: 1, offset: .95 }, { transform: 'translate(' + f(dx) + 'px,' + f(dy) + 'px) scale(1.4)', opacity: 0 }], { duration: 560 });
      F.ring(A, sc, 50, 0, { w: 5 });
      F.ring(B, sc, 100, 520, { w: 8 }); F.ring(B, '#fff', 70, 600, { w: 5 });
      return 540;
    }
    switch (type) {
      case 'electric':
        if (o.cat === 'special') F.beam(A, B, '#ffd83a', 0, { zig: true, h: 60, duration: 460 });
        for (var b = 0; b < F.n(3); b++) {
          var bx = B.x + (b - 1) * 34, bl = F.add(shapeSvg('bolt', b === 1 ? '#fff27a' : '#ffd83a'), bx, B.y - 10, 60, 90, 10);
          F.anim(bl, [{ transform: 'translateY(-140px) scale(.6)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: .35 }, { opacity: .2, offset: .5 }, { opacity: 1, offset: .62 }, { transform: 'translateY(6px) scale(1.05)', opacity: 0 }], { duration: 560, delay: 180 + b * 70 });
        }
        F.burst(B, 'shard', ['#ffd83a', '#fff27a', '#ffffff'], 12, 80, 12, 320, 360);
        F.flash('#fff6b0', .35, 260);
        return 360;
      case 'water':
        for (var d1 = 0; d1 < F.n(6); d1++) F.fly(A, { x: B.x + rnd(-20, 20), y: B.y + rnd(-14, 14) }, 'drop', d1 % 2 ? '#8ec8ff' : '#5fa8f0', rnd(18, 28), d1 * 50, { arc: -30, face: true, angOff: 90 });
        for (var wv = 0; wv < 3; wv++) {
          var we = F.add(shapeSvg('wave', ['#3f86d8', '#5fa8f0', '#a8d8ff'][wv]), B.x + (wv - 1) * 24, B.y + 30, 120 - wv * 16, 70 - wv * 10, 9 + wv);
          F.anim(we, [{ transform: 'translateY(40px) scaleY(.2)', opacity: 0 }, { transform: 'translateY(-10px) scaleY(1)', opacity: 1, offset: .45 }, { transform: 'translateY(30px) scaleY(.6)', opacity: 0 }], { duration: 640, delay: 300 + wv * 70 });
        }
        F.burst(B, 'drop', ['#5fa8f0', '#cfe9ff'], 8, 70, 16, 420);
        return 380;
      case 'grass': case 'bug':
        for (var l = 0; l < F.n(8); l++) F.fly(A, { x: B.x + rnd(-30, 30), y: B.y + rnd(-24, 24) }, 'leaf', l % 2 ? '#7cc85a' : '#4fa046', rnd(20, 30), l * 45, { arc: rnd(-70, 20), spin: 720, duration: 460 });
        for (var v = 0; v < 2; v++) {
          var vn = F.add(psvg('<path d="M0 50 C 20 20, 40 80, 60 50 S 90 30, 100 50" fill="none" stroke="' + FXI + '" stroke-width="14" stroke-linecap="round"/><path d="M0 50 C 20 20, 40 80, 60 50 S 90 30, 100 50" fill="none" stroke="#5fae4a" stroke-width="7" stroke-linecap="round"/>'), B.x, B.y + (v ? 16 : -16), 150, 50, 10);
          F.anim(vn, [{ transform: 'rotate(' + (v ? 25 : -25) + 'deg) scaleX(0)', opacity: 1 }, { transform: 'rotate(' + (v ? -10 : 10) + 'deg) scaleX(1)', opacity: 1, offset: .5 }, { transform: 'rotate(0) scaleX(1.1)', opacity: 0 }], { duration: 520, delay: 380 + v * 80 });
        }
        return 420;
      case 'fighting':
        F.ring(B, '#6fb8ff', 90, 0, { w: 9 }); F.ring(B, '#2d62a2', 120, 90, { w: 6, dash: '20 10', rot: 60 }); F.ring(B, '#fff', 60, 160, { w: 5 });
        F.burst(B, 'shard', ['#6fb8ff', '#ffffff'], 10, 90, 18, 120, 200);
        return 160;
      case 'psychic':
        for (var pr = 0; pr < F.n(5); pr++) F.ring(B, pr % 2 ? '#c77dff' : '#ff7fb0', 70 + pr * 18, pr * 90, { w: 6, skew: 25 * (pr % 2 ? 1 : -1), rot: 90, duration: 700 });
        F.ring(A, '#ff7fb0', 50, 0, { w: 4 });
        if (o.targetEl && o.targetEl.animate) F.anim(o.targetEl, [{ transform: 'none' }, { transform: 'skewX(12deg) scale(1.05,.95)' }, { transform: 'skewX(-10deg) scale(.95,1.05)' }, { transform: 'none' }], { duration: 600, delay: 150 });
        return 360;
      case 'dragon':
        for (var dg = 0; dg < F.n(8); dg++) F.fly(A, { x: B.x + rnd(-26, 26), y: B.y + rnd(-26, 26) }, 'scale', dg % 2 ? '#7a66f0' : '#a898ff', rnd(20, 30), dg * 40, { arc: rnd(-60, 30), spin: 540, duration: 440 });
        F.ring(B, '#7a66f0', 100, 420, { w: 7, dash: '24 10', rot: 90 });
        return 420;
      case 'steel':
        if (o.cat === 'special') F.beam(A, B, '#e6ecf4', 0, { h: 44 });
        F.flash('#ffffff', .6, 260);
        F.burst(B, 'shard', ['#dfe6ef', '#aeb8c6', '#ffffff'], 12, 90, 22, 260, 400);
        return 300;
      case 'fire':
        if (o.cat === 'special') for (var fl = 0; fl < F.n(5); fl++) F.fly(A, B, 'flame', fl % 2 ? '#ff8a3c' : '#ffc04a', 30, fl * 50, { arc: -20, grow: true });
        F.rise(B, 'flame', '#ff8a3c', 6, 40, 34, 260); F.rise(B, 'flame', '#ffd04a', 4, 28, 22, 320);
        return 320;
      case 'ice':
        F.burst(B, 'shard', ['#a6e6f0', '#e8fbff', '#6fc8e0'], 12, 80, 20, 150, 200); F.ring(B, '#e8fbff', 80, 100, { w: 6, dash: '6 6' });
        return 160;
      case 'ghost': case 'dark':
        F.ring(B, col, 90, 0, { w: 10, skew: 20 }); F.burst(B, 'puff', [col, '#3a2e44'], 6, 50, 34, 120);
        return 160;
      case 'fairy':
        F.burst(B, 'spark', ['#ffb0d8', '#ffffff', '#ffe08a'], 12, 80, 22, 100, 200);
        return 160;
      case 'ground': case 'rock':
        F.burst(B, 'shard', [col, '#8a6a42', '#e8d6a8'], 10, 80, 22, 100, 160);
        return 140;
      default:
        if (o.cat === 'special') F.fly(A, B, 'spark', col, 40, 0, { spin: 360 });
        else if (o.from && o.to) F.fly(A, B, 'spark', '#fff6d8', 26, 0, { arc: -10, duration: 260 });
        return o.cat === 'special' ? 380 : 220;
    }
  }

  function hitFx(F, o, delay) {
    var B = o.to || { x: F.w * .7, y: F.h * .3 };
    if (o.eff === 0) { F.banner('효과가 없다…', { x: B.x, y: B.y - 70 }, { bg: '#e6e2da', color: '#6b665e', fs: 20, delay: delay }); return; }
    var big = o.eff > 1 || o.crit;
    F.comic(B, o.crit ? '급소!' : o.eff > 1 ? '쾅!' : o.eff < 1 ? '툭' : '퍽!', o.eff < 1 ? '#e6e2da' : o.crit ? '#ff6a4a' : '#ffd84a', o.eff < 1 ? 70 : big ? 140 : 110, delay);
    F.debris(B, o.eff < 1 ? 3 : big ? 8 : 5);
    var shakeEl = o.shakeEl || F.layer.parentElement;
    setTimeout(function () { PP.fxShake(shakeEl, big ? 12 : o.eff < 1 ? 3 : 6, big ? 420 : 300); }, delay * F.k);
    if (o.crit) F.banner('급소!', { x: F.w / 2, y: F.h * .22 }, { bg: '#ff5a3c', color: '#fff8ee', fs: 46, rot: -6, stroke: 1, delay: delay + 60 });
    if (o.eff > 1) F.banner('효과 굉장!', { x: B.x, y: B.y + 70 }, { bg: '#e8342a', color: '#fff8ee', fs: 30, torn: 1, delay: delay + (o.crit ? 260 : 80) });
    else if (o.eff > 0 && o.eff < 1) F.banner('별로…', { x: B.x, y: B.y + 60 }, { bg: '#d9d5cc', color: '#6b665e', fs: 18, delay: delay + 60 });
  }

  var SPECIAL_FX = {
    heal: function (F, o) {
      var at = o.at || o.from || { x: F.w / 2, y: F.h / 2 };
      F.ring(at, '#7cd67a', 80, 0, { w: 5 });
      F.rise(at, 'cross', '#6fd06a', 7, 50, 26, 0);
      F.burst(at, 'spark', ['#e8ffd8', '#ffffff'], 6, 60, 14, 200);
    },
    faint: function (F, o) {
      var at = o.at || o.to || { x: F.w / 2, y: F.h / 2 }, t = o.target;
      if (t && t.animate) F.anim(t, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.9,.7) rotate(-6deg)', opacity: 1, offset: .25 }, { transform: 'scale(.35,.3) rotate(25deg)', opacity: .6, offset: .5 }, { transform: 'scale(.1) rotate(60deg)', opacity: 0 }], { duration: 650 });
      var ball = F.add(shapeSvg('ball', '#fbf5e6'), at.x, at.y, 54, 54, 9);
      F.anim(ball, [{ transform: 'translateY(0) scale(.1) rotate(0)', opacity: 0 }, { transform: 'translateY(0) scale(.1)', opacity: 0, offset: .4 }, { transform: 'translateY(0) scale(1) rotate(90deg)', opacity: 1, offset: .55 }, { transform: 'translateY(70px) scale(1) rotate(200deg)', opacity: 1, offset: .8 }, { transform: 'translateY(60px) scale(1,.85) rotate(210deg)', opacity: 1, offset: .87 }, { transform: 'translateY(90px) scale(.9) rotate(240deg)', opacity: 0 }], { duration: 1200, easing: 'ease-in' });
      F.burst(at, 'puff', ['#e6e2da', '#cfc8bc'], 5, 40, 30, 400);
      if (t) F.after.push(function () { t.style.opacity = '0'; });
    },
    'switch-in': function (F, o) {
      var at = o.at || o.to || o.from || { x: F.w / 2, y: F.h / 2 }, t = o.target;
      var ball = F.add(shapeSvg('ball', '#fbf5e6'), at.x, at.y + 30, 44, 44, 9);
      F.anim(ball, [{ transform: 'scale(.6) rotate(-90deg)', opacity: 1 }, { transform: 'scale(1.3) rotate(0)', opacity: 1, offset: .4 }, { transform: 'scale(2.4,.2)', opacity: 0 }], { duration: 480 });
      for (var i = 0; i < F.n(6); i++) {
        var a = i * 60, sq = F.add(psvg(pshape('M10 10 L90 6 L94 90 L6 94Z', ['#fbf5e6', '#f2e6c8'][i % 2], 4)), at.x, at.y, 46, 46, 8);
        F.anim(sq, [{ transform: 'rotate(' + a + 'deg) translateY(0) scale(.2) rotateX(80deg)', opacity: 0 }, { transform: 'rotate(' + a + 'deg) translateY(-50px) scale(1) rotateX(0)', opacity: 1, offset: .5 }, { transform: 'rotate(' + a + 'deg) translateY(-80px) scale(.6)', opacity: 0 }], { duration: 650, delay: 200 });
      }
      if (t) { t.style.opacity = '1'; if (t.animate) F.anim(t, [{ transform: 'scale(.1,.02) rotateX(80deg)', opacity: 0 }, { transform: 'scale(1.1,.6)', opacity: 1, offset: .5 }, { transform: 'scale(.95,1.08)', offset: .75 }, { transform: 'none', opacity: 1 }], { duration: 560, delay: 300 }); }
    },
    'ball-throw': function (F, o) {
      var A = o.from || { x: F.w * .2, y: F.h * .8 }, B = o.to || { x: F.w * .7, y: F.h * .35 };
      var html = PP.itemArt(o.item || o.ball || 'pokeball', 44), el = F.add(html, A.x, A.y, 44, 44, 12), dx = B.x - A.x, dy = B.y - A.y, kf = [];
      for (var i = 0; i <= 8; i++) { var t = i / 8; kf.push({ transform: 'translate(' + f(dx * t) + 'px,' + f(dy * t - 120 * Math.sin(t * Math.PI)) + 'px) rotate(' + f(t * 900) + 'deg)' }); }
      var shakes = o.shakes == null ? 3 : o.shakes, caught = !!o.caught, T = 520, dur;
      F.anim(el, kf, { duration: T, easing: 'linear' });
      if (o.target && o.target.animate) F.anim(o.target, [{ transform: 'none', opacity: 1, filter: 'brightness(1)' }, { transform: 'scale(.2) translateY(40px)', opacity: 0, filter: 'brightness(3)' }], { duration: 300, delay: T });
      F.ring(B, '#fff6b0', 60, T, { w: 6 });
      // drop to ground + wobble
      var land = { transform: 'translate(' + f(dx) + 'px,' + f(dy + 40) + 'px) rotate(0deg)' }, seq = [{ transform: 'translate(' + f(dx) + 'px,' + f(dy) + 'px) rotate(0deg)' }, land];
      for (var s = 0; s < shakes; s++) seq.push(land, { transform: 'translate(' + f(dx) + 'px,' + f(dy + 40) + 'px) rotate(-24deg)' }, { transform: 'translate(' + f(dx) + 'px,' + f(dy + 40) + 'px) rotate(20deg)' }, land, land);
      dur = 300 + shakes * 520;
      F.anim(el, seq, { duration: dur, delay: T + 280, easing: 'ease-in-out' });
      var endAt = T + 280 + dur;
      var Bg = { x: B.x, y: B.y + 40 };
      if (o.target) F.after.push(function () { o.target.style.opacity = caught ? '0' : '1'; });
      if (caught) {
        F.burst(Bg, 'spark', ['#ffe08a', '#ffffff'], 8, 60, 18, endAt);
        F.banner('잡았다!', { x: Bg.x, y: Bg.y - 60 }, { bg: '#ffe08a', fs: 30, delay: endAt });
        F.anim(el, [{ opacity: 1 }, { opacity: 1 }], { duration: 900, delay: endAt });
      } else {
        F.anim(el, [{ opacity: 1, transform: 'translate(' + f(dx) + 'px,' + f(dy + 40) + 'px) scale(1)' }, { opacity: 0, transform: 'translate(' + f(dx) + 'px,' + f(dy + 40) + 'px) scale(1.6)' }], { duration: 260, delay: endAt });
        F.burst(Bg, 'shard', ['#fbf5e6', '#ff8a7a'], 8, 60, 16, endAt);
        if (o.target && o.target.animate) F.anim(o.target, [{ transform: 'scale(.2) translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: endAt });
      }
    },
    evolve: function (F, o) {
      var at = o.at || o.to || { x: F.w / 2, y: F.h / 2 }, t = o.target;
      for (var i = 0; i < F.n(8); i++) {
        var a = i * 45, ray = F.add(psvg(pshape('M44 100 L50 0 L56 100Z', i % 2 ? '#fff6c2' : '#ffffff', 3)), at.x, at.y - 60, 24, 120, 6);
        ray.style.transformOrigin = '50% 100%';
        F.anim(ray, [{ transform: 'rotate(' + a + 'deg) scaleY(0)', opacity: 0 }, { transform: 'rotate(' + (a + 30) + 'deg) scaleY(1)', opacity: 1, offset: .4 }, { transform: 'rotate(' + (a + 90) + 'deg) scaleY(1.3)', opacity: 0 }], { duration: 1300, delay: 100 });
      }
      if (t && t.animate) F.anim(t, [{ filter: 'brightness(1)', transform: 'none' }, { filter: 'brightness(3) saturate(0)', transform: 'scale(1.05,.9)', offset: .3 }, { filter: 'brightness(3) saturate(0)', transform: 'scaleX(.2)', offset: .5 }, { filter: 'brightness(3) saturate(0)', transform: 'scaleX(1.1)', offset: .7 }, { filter: 'brightness(1)', transform: 'none' }], { duration: 1400 });
      F.ring(at, '#fff6c2', 120, 200, { w: 6, dash: '10 8', rot: 180, duration: 1000 });
      F.flash('#ffffff', .8, 900);
      F.burst(at, 'spark', ['#fff6c2', '#ffffff', '#ffd84a'], 12, 110, 22, 1000);
    },
    'enhance-success': function (F, o) {
      var at = o.at || o.to || { x: F.w / 2, y: F.h / 2 };
      var h = F.add(PP.uiArt('hammer', { size: 90 }), at.x + 40, at.y - 50, 90, 90, 12);
      h.style.transformOrigin = '70% 80%';
      F.anim(h, [{ transform: 'rotate(50deg)', opacity: 0 }, { transform: 'rotate(60deg)', opacity: 1, offset: .3 }, { transform: 'rotate(-30deg)', opacity: 1, offset: .5 }, { transform: 'rotate(-20deg)', opacity: 1, offset: .8 }, { transform: 'rotate(-20deg)', opacity: 0 }], { duration: 800 });
      F.comic(at, '', '#ffd84a', 120, 380);
      F.burst(at, 'spark', ['#ffe08a', '#ffffff', '#ff9a4a'], 14, 110, 20, 400, 200);
      F.banner('강화 성공!', { x: at.x, y: at.y - 80 }, { bg: '#ffd84a', fs: 32, delay: 450, duration: 1100 });
    },
    'enhance-fail': function (F, o) {
      var at = o.at || o.to || { x: F.w / 2, y: F.h / 2 };
      var h = F.add(PP.uiArt('hammer', { size: 90 }), at.x + 40, at.y - 50, 90, 90, 12);
      h.style.transformOrigin = '70% 80%';
      F.anim(h, [{ transform: 'rotate(50deg)', opacity: 0 }, { transform: 'rotate(60deg)', opacity: 1, offset: .3 }, { transform: 'rotate(-30deg)', opacity: 1, offset: .5 }, { transform: 'rotate(-40deg) translateY(30px)', opacity: 0 }], { duration: 800 });
      F.burst(at, 'puff', ['#bdb7ad', '#d9d4cb', '#8f897f'], 7, 60, 44, 380);
      F.debris(at, 5);
      F.banner('강화 실패…', { x: at.x, y: at.y - 80 }, { bg: '#d9d5cc', color: '#5a554e', fs: 26, delay: 450, duration: 1100 });
    },
    levelup: function (F, o) {
      var at = o.at || o.to || o.from || { x: F.w / 2, y: F.h / 2 };
      F.rise(at, 'up', '#ffb04a', 5, 50, 30, 0);
      F.ring(at, '#ffd84a', 90, 0, { w: 6 });
      F.banner(o.text || '레벨 업!', { x: at.x, y: at.y - 80 }, { bg: '#ffe08a', fs: 30, delay: 150 });
    },
    'tier-up': function (F, o) {
      var at = o.at || { x: F.w / 2, y: F.h / 2 }, sz = Math.min(F.w, F.h) * .45;
      F.flash('#fff6d8', .5, 280);
      var bd = F.add(PP.uiArt('badge-' + (o.tier || 'gold'), { size: sz }), at.x, at.y, sz, sz * 130 / 120, 15, true);
      F.anim(bd, [{ transform: 'scale(4) rotate(-25deg)', opacity: 0 }, { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: .22 }, { transform: 'scale(1.05) rotate(0)', opacity: 1, offset: .3 }, { transform: 'scale(1)', opacity: 1, offset: .9 }, { transform: 'scale(1)', opacity: 0 }], { duration: 2000, easing: 'ease-out' });
      setTimeout(function () { PP.fxShake(o.shakeEl || F.layer.parentElement, 10, 360); }, 400 * F.k);
      F.ring(at, '#ffd84a', sz * .9, 420, { w: 8 });
      var cols = ['#ff6a6a', '#ffd84a', '#6fd08a', '#5fa8f0', '#c77dff', '#ff9ad0'];
      for (var i = 0; i < F.n(24); i++) {
        var c = F.add(psvg('<rect x="10" y="30" width="80" height="40" fill="' + cols[i % 6] + '" stroke="' + FXI + '" stroke-width="5"/>'), at.x, at.y, 16, 10, 14);
        var a = rnd(0, Math.PI * 2), d = rnd(80, Math.max(F.w, F.h) * .5);
        F.anim(c, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(' + f(Math.cos(a) * d) + 'px,' + f(Math.sin(a) * d * .7 - 40) + 'px) rotate(' + f(rnd(200, 600)) + 'deg)', opacity: 1, offset: .5 }, { transform: 'translate(' + f(Math.cos(a) * d * 1.1) + 'px,' + f(Math.sin(a) * d * .7 + 120) + 'px) rotate(' + f(rnd(700, 1000)) + 'deg)', opacity: 0 }], { duration: 1600, delay: 380 });
      }
      F.banner(o.text || ((TIERS[o.tier] ? TIERS[o.tier].ko : '') + ' 승급!'), { x: at.x, y: at.y + sz * .62 }, { bg: '#ffe08a', fs: 30, delay: 600, duration: 1400, rot: -3 });
    },
    'gacha-open': function (F, o) {
      var at = o.at || { x: F.w / 2, y: F.h / 2 }, W = 160, H = 110;
      var col = o.special ? '#c9a0f0' : '#f2d08a';
      var body = F.add(psvg(pshape('M4 30 L96 30 L96 96 L4 96Z', col, 3) + '<path d="M4 96 L50 60 L96 96" fill="none" stroke="' + FXI + '" stroke-width="3"/><path d="M4 30 L50 66 L96 30" fill="none" stroke="' + FXI + '" stroke-width="2" opacity=".4"/>'), at.x, at.y + 10, W, H, 10);
      var flap = F.add(psvg(pshape('M4 30 L50 70 L96 30Z', shade(col, -20), 3) + '<circle cx="50" cy="56" r="8" fill="#e5483c" stroke="' + FXI + '" stroke-width="3"/>'), at.x, at.y + 10, W, H, 13);
      flap.style.transformOrigin = '50% 27%';
      F.anim(body, [{ transform: 'scale(.6) rotate(-6deg)', opacity: 0 }, { transform: 'scale(1) rotate(2deg)', opacity: 1, offset: .15 }, { transform: 'rotate(-3deg)', offset: .25 }, { transform: 'rotate(3deg)', offset: .35 }, { transform: 'rotate(0)', opacity: 1, offset: .85 }, { transform: 'translateY(30px)', opacity: 0 }], { duration: 1600 });
      F.anim(flap, [{ transform: 'scale(.6) rotateX(0)', opacity: 0 }, { transform: 'scale(1) rotateX(0)', opacity: 1, offset: .15 }, { transform: 'rotateX(0)', opacity: 1, offset: .38 }, { transform: 'rotateX(180deg)', opacity: 1, offset: .5 }, { transform: 'rotateX(180deg)', opacity: 0, offset: .6 }, { opacity: 0 }], { duration: 1600 });
      // torn strip
      var strip = F.add(psvg('<path d="M0 40 L10 30 L20 42 L30 30 L40 42 L50 30 L60 42 L70 30 L80 42 L90 30 L100 40 L100 60 L0 60Z" fill="' + shade(col, 20) + '" stroke="' + FXI + '" stroke-width="3"/>', 100), at.x, at.y - 18, W, 30, 14);
      F.anim(strip, [{ transform: 'translate(0,0) rotate(0)', opacity: 0 }, { opacity: 1, offset: .3 }, { transform: 'translate(0,0) rotate(0)', opacity: 1, offset: .4 }, { transform: 'translate(140px,-60px) rotate(40deg)', opacity: 0 }], { duration: 1200 });
      var card = o.item ? PP.itemArt(o.item, 80) : psvg(pshape(FD.spark, '#ffe08a', 4));
      var cd = F.add(card, at.x, at.y, 80, 80, 12);
      F.anim(cd, [{ transform: 'translateY(20px) scale(.4)', opacity: 0 }, { transform: 'translateY(20px) scale(.4)', opacity: 0, offset: .4 }, { transform: 'translateY(-90px) scale(1.25) rotate(-8deg)', opacity: 1, offset: .62 }, { transform: 'translateY(-80px) scale(1.15) rotate(0)', opacity: 1, offset: .9 }, { transform: 'translateY(-80px) scale(1.15)', opacity: 0 }], { duration: 2000 });
      F.burst({ x: at.x, y: at.y - 80 }, 'spark', o.special ? ['#e8c8ff', '#ffffff', '#ffd84a'] : ['#fff6b0', '#ffffff'], 12, 100, 18, 850, 200);
    }
  };
  SPECIAL_FX['switch'] = SPECIAL_FX['switch-in'];
  SPECIAL_FX.ball = SPECIAL_FX['ball-throw'];
  SPECIAL_FX.hit = function (F, o) { hitFx(F, o, 0); };

  PP.playFx = function (layer, opts) {
    opts = opts || {};
    if (!layer || typeof document === 'undefined') return Promise.resolve();
    var F = new Fx(layer);
    try {
      var key = String(opts.move || opts.kind || '');
      if (SPECIAL_FX[key]) SPECIAL_FX[key](F, opts);
      else if (opts.type === 'heal') SPECIAL_FX.heal(F, opts);
      else {
        var t = moveFx(F, opts);
        if (opts.cat !== 'status' && opts.hit !== false) hitFx(F, opts, t);
      }
    } catch (e) { if (window.console) console.warn('playFx', e); }
    F._n = F.ps.length;
    return F.done();
  };
  PP.FX_KINDS = ['faint', 'switch-in', 'ball-throw', 'evolve', 'enhance-success', 'enhance-fail', 'levelup', 'tier-up', 'gacha-open', 'heal', 'hit'];
  // ---- extra items / ballgacha / move fx ----
  // ================= 추가 아이템 / UI / 이펙트 =================
  ITEM_KO['전설확정권'] = 'legendticket'; ITEM_KO['전설포켓몬확정권'] = 'legendticket';
  ITEM_ALIAS.legendticket = 'legendticket'; ITEM_ALIAS.legendaryticket = 'legendticket';

  // nicer paper balls: shaded halves, rim highlight, chunky button
  ball = function (top, extra, id) {
    var s = '';
    s += O(32, 33, 25, 25, '#f6f2ea', { n: 16 });
    s += '<path d="M7.5 33 A24.5 24.5 0 0 1 56.5 33 Z" fill="' + top + '" stroke="' + INK + '" stroke-width="' + SW + '" stroke-linejoin="round"/>';
    s += '<path d="M12 33 A20 20 0 0 1 52 33 A24 14 0 0 0 12 33Z" fill="#000" opacity=".12"/>';
    s += '<path d="M10 37 A23 23 0 0 0 54 37 A26 18 0 0 1 10 37Z" fill="#7a6a58" opacity=".18"/>';
    s += (extra || '');
    s += '<path d="M14 22 A21 21 0 0 1 30 12" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" opacity=".75"/><circle cx="36" cy="12.5" r="1.8" fill="#fff" opacity=".7"/>';
    s += L([[8, 33], [56, 33]], { w: SW * 1.7, nojit: 1 });
    s += C(32, 33, 8.5, '#f6f2ea', { sw: SW }) + C(32, 33, 4.2, '#fff', { sw: 1.4 }) + C(31, 32, 1.4, '#e8e2d8');
    return s;
  };
  ITEM_DRAW.pokeball = function () { return ball('#e5483c'); };
  ITEM_DRAW.greatball = function () {
    return ball('#3f78dc', '<path d="M12 24 Q16 14 22 12 L24 20 Q18 22 16 28Z" fill="#e5483c" stroke="' + INK + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M52 24 Q48 14 42 12 L40 20 Q46 22 48 28Z" fill="#e5483c" stroke="' + INK + '" stroke-width="1.8" stroke-linejoin="round"/>');
  };
  ITEM_DRAW.ultraball = function () {
    return ball('#34343c', '<path d="M17 13 L23 11 L25 24 L39 24 L41 11 L47 13 L46 32 L40 32 L39 28 L25 28 L24 32 L18 32Z" fill="#f5cc3c" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>');
  };
  ITEM_DRAW.masterball = function () {
    return ball('#7c44bf', C(17, 21, 5, '#f07fb0', { sw: 1.6 }) + C(47, 21, 5, '#f07fb0', { sw: 1.6 }) +
      '<path d="M23 29 L25 15 L32 23 L39 15 L41 29" fill="none" stroke="' + INK + '" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M23 29 L25 15 L32 23 L39 15 L41 29" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>');
  };
  // 전설 확정권: premium golden ticket, star crest, shimmer
  ITEM_DRAW.legendticket = function (id) {
    var tk = 'M3 12 L61 12 L61 24 A7 7 0 0 0 61 40 L61 52 L3 52 L3 40 A7 7 0 0 0 3 24Z';
    var s = '<defs><linearGradient id="' + id + 'L" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c4"/><stop offset=".25" stop-color="#f3c440"/><stop offset=".5" stop-color="#fff2a6"/><stop offset=".75" stop-color="#d49a24"/><stop offset="1" stop-color="#f8d66a"/></linearGradient>' +
      '<radialGradient id="' + id + 'R" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#ff8ad0"/><stop offset=".55" stop-color="#8a4fd8"/><stop offset="1" stop-color="#3a2a8a"/></radialGradient>' +
      '<clipPath id="' + id + 'k"><path d="' + tk + '"/></clipPath></defs>';
    s += '<path d="' + tk + '" fill="#2a1c12" opacity=".25" transform="translate(1.5 2)"/>';
    s += '<path d="' + tk + '" fill="url(#' + id + 'L)" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/>';
    s += '<path d="M7 16 L57 16 L57 26 A5 5 0 0 0 57 38 L57 48 L7 48 L7 38 A5 5 0 0 0 7 26Z" fill="none" stroke="#9a6a14" stroke-width="1.1" stroke-dasharray="2 2" opacity=".8"/>';
    s += '<path d="M46 14 L46 50" stroke="' + INK + '" stroke-width="1.3" stroke-dasharray="3 3" opacity=".55"/>';
    // wings + star medallion
    s += '<path d="M14 30 C 8 26, 6 20, 8 16 C 12 22, 16 22, 19 25Z M36 30 C 42 26, 44 20, 42 16 C 38 22, 34 22, 31 25Z" fill="#fffaf0" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="round"/>';
    s += C(25, 32, 11, 'url(#' + id + 'R)', { sw: 2 });
    s += K(starPts(25, 32, 8, 3.4, 5, -90), '#ffe46a', { sw: 1.3, nojit: 1 });
    s += '<text x="25" y="50" text-anchor="middle" font-family="Jua, sans-serif" font-size="7" fill="#5a3a08">LEGEND</text>';
    s += '<text x="54" y="35" text-anchor="middle" font-family="Jua, sans-serif" font-size="8.5" fill="#5a3a08" transform="rotate(90 54 32)">전설</text>';
    s += '<g clip-path="url(#' + id + 'k)"><rect x="-30" y="0" width="12" height="70" fill="#fff" opacity=".7" transform="rotate(20 32 32)"><animate attributeName="x" values="-30;-30;80" keyTimes="0;.45;1" dur="2.2s" repeatCount="indefinite"/></rect></g>';
    s += sparkleShape(60, 8, 5.5, '#fff', { sw: 1.4 }) + sparkleShape(4, 56, 4, '#fff6b0', { sw: 1.2 });
    return s;
  };

  // 볼 뽑기 기계 (paper capsule machine)
  UI.ballgacha = function (o) {
    if (typeof o === 'number') o = { size: o };
    o = o || {};
    var id = uid(), size = o.size || 96, s = '';
    begin('ballgacha', 0.8, 2.6);
    shadeOn(id, '1.4 1.8');
    function mini(x, y, r, top, mark) {
      return '<g transform="translate(' + x + ' ' + y + ') rotate(' + ((x * 7) % 40 - 20) + ')">' + C(0, 0, r, '#f6f2ea', { sw: 1.6 }) + '<path d="M' + (-r) + ' 0 A' + r + ' ' + r + ' 0 0 1 ' + r + ' 0Z" fill="' + top + '" stroke="' + INK + '" stroke-width="1.6"/>' + (mark || '') +
        L([[-r, 0], [r, 0]], { w: 1.6, nojit: 1 }) + C(0, 0, r * .3, '#fff', { sw: 1.2 }) + '</g>';
    }
    // legs / base
    s += K([[22, 92], [78, 92], [84, 118], [16, 118]], '#e5483c');
    s += K([[16, 118], [84, 118], [86, 124], [14, 124]], '#a8323a');
    s += K([[40, 98], [60, 98], [60, 112], [40, 112]], '#3a3440', { sw: 2 }) + mini(50, 108, 5, '#f5cc3c');
    s += K([[64, 98], [74, 98], [74, 104], [64, 104]], '#f2d08a', { sw: 1.6 });
    // crank
    s += T('M80 100 L92 100', '#cfd6df', 3) + C(93, 100, 4.5, '#f5cc3c', { sw: 2 });
    // collar
    s += K([[18, 80], [82, 80], [80, 94], [20, 94]], '#f2d08a');
    s += L([[24, 87], [76, 87]], { w: 1.4, op: .4 });
    // glass dome with balls
    var dome = '<circle cx="50" cy="52" r="37"/>';
    s += '<clipPath id="' + id + 'g">' + dome + '</clipPath>';
    s += '<circle cx="50" cy="52" r="37" fill="#dff2fa" opacity=".85"/>';
    s += '<g clip-path="url(#' + id + 'g)">' + mini(26, 74, 8, '#e5483c') + mini(44, 76, 8, '#3f78dc') + mini(62, 74, 8, '#34343c', '<path d="M-5 -6 L-2 -1 L2 -1 L5 -6" fill="none" stroke="#f5cc3c" stroke-width="2"/>') + mini(78, 72, 7, '#e5483c') +
      mini(34, 60, 8, '#7c44bf') + mini(52, 60, 8, '#e5483c') + mini(70, 58, 7, '#3f78dc') + mini(42, 45, 7, '#e5483c') + mini(60, 44, 7, '#34343c') + mini(26, 48, 6, '#3f78dc') + '</g>';
    s += '<circle cx="50" cy="52" r="37" fill="none" stroke="' + INK + '" stroke-width="' + SW + '"/>';
    s += '<path d="M24 52 A28 28 0 0 1 44 30" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>';
    s += K([[16, 80], [84, 80], [82, 94], [18, 94]], '#f2d08a') + L([[24, 87], [76, 87]], { w: 1.4, op: .4 }) + K([[38, 84], [62, 84], [62, 91], [38, 91]], '#e5483c', { sw: 1.4 });
    // cap
    s += K([[40, 11], [60, 11], [62, 18], [38, 18]], '#e5483c', { sw: 2.2 });
    s += sparkleShape(88, 20, 6, '#fff3a8', { sw: 1.6 });
    var d = shadeOff();
    return svgOpen(100, 128, size, Math.round(size * 1.28), ' class="pp-ballgacha"') + '<defs>' + d + paperFilter(id + 'f', { edge: 1.8, dx: 2.5, dy: 3, freq: 1.0, shadow: .3 }) + '</defs><g filter="url(#' + id + 'f)">' + s + '</g></svg>';
  };

  // ---------- 이펙트: 새 모양 ----------
  FD.feather = 'M50 2 C 72 22, 74 62, 52 98 L48 98 C 30 66, 28 24, 50 2Z';
  FD.crescent = 'M6 74 C 22 24, 72 4, 96 26 C 66 22, 36 40, 22 86Z';
  FD.rock = 'M12 62 L22 26 L54 10 L86 26 L92 64 L66 90 L28 88Z';
  FD.ash = 'M20 30 L46 18 L60 34 L82 30 L74 58 L84 76 L52 82 L30 70 L14 54Z';
  FD.blade = 'M50 0 L66 70 L50 100 L34 70Z';
  var _shapeSvg = shapeSvg;
  shapeSvg = function (kind, fill, o) {
    if (kind === 'feather') return psvg(pshape(FD.feather, fill, 3.5, '<path d="M50 8 L50 96 M50 40 L36 30 M50 56 L64 44 M50 70 L38 62" stroke="' + FXI + '" stroke-width="2.4" fill="none" opacity=".55"/>'));
    if (kind === 'ash') return psvg(pshape(FD.ash, fill, 3, '<path d="M20 30 L46 18 L60 34 L82 30" fill="none" stroke="#ff8a3c" stroke-width="4" opacity=".9"/>'));
    if (kind === 'rock') return psvg(pshape(FD.rock, fill, 4, '<path d="M30 40 L50 50 L70 36 M50 50 L48 78" fill="none" stroke="' + FXI + '" stroke-width="2.6" opacity=".4"/>'));
    return _shapeSvg(kind, fill, o);
  };
  function psvgN(body) { return psvg(body).replace('<svg ', '<svg preserveAspectRatio="none" '); }
  // ground crack strip under a point
  Fx.prototype.crack = function (at, w, delay, col) {
    var pts = 'M0 50', x = 0;
    while (x < 100) { x += 6 + Math.random() * 8; pts += ' L' + f(Math.min(100, x)) + ' ' + f(50 + (Math.random() - .5) * 40); }
    var br = 'M30 50 L' + f(26 + rnd(-6, 6)) + ' 20 M62 50 L' + f(66 + rnd(-6, 6)) + ' 84';
    var el = this.add(psvgN('<path d="' + pts + '" fill="none" stroke="' + FXI + '" stroke-width="9" stroke-linejoin="miter"/><path d="' + pts + '" fill="none" stroke="' + (col || '#ffb04a') + '" stroke-width="3.5" stroke-linejoin="miter"/><path d="' + br + '" stroke="' + FXI + '" stroke-width="4" fill="none"/>'), at.x, at.y, w, w * .3, 5);
    return this.anim(el, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: .3 }, { transform: 'scaleX(1)', opacity: 1, offset: .8 }, { transform: 'scaleX(1)', opacity: 0 }], { duration: 900, delay: delay || 0, easing: 'ease-out' });
  };
  // big paper wave sweeping from A toward B
  Fx.prototype.bigWave = function (A, B, cols, delay) {
    var self = this;
    cols.forEach(function (cl, i) {
      var w = Math.min(self.w * .6, 380) * (1 - i * .14), h = self.h * (0.5 - i * .07);
      var el = self.add(psvgN(pshape('M0 100 C 6 70, 24 52, 46 40 C 62 30, 80 18, 94 30 C 102 38, 96 54, 84 50 C 76 46, 80 36, 88 38 C 92 60, 96 80, 100 100Z', cl, 4, '<path d="M14 78 C 26 60, 44 48, 62 40 M70 34 C 78 28, 86 28, 90 32" stroke="#fff" stroke-width="4" fill="none" opacity=".75" stroke-linecap="round"/>')), A.x, B.y + 40 + i * 14, w, h, 9 + i, true);
      el.style.transformOrigin = '50% 100%';
      self.anim(el, [{ transform: 'translateX(-30%) scaleY(.1)', opacity: 0 }, { transform: 'translateX(0) scaleY(1)', opacity: 1, offset: .35 }, { transform: 'translateX(' + f((B.x - A.x) * .9) + 'px) scaleY(1.05)', opacity: 1, offset: .75 }, { transform: 'translateX(' + f(B.x - A.x) + 'px) scaleY(.3)', opacity: 0 }], { duration: 1000, delay: (delay || 0) + i * 90, easing: 'ease-in-out' });
    });
  };
  Fx.prototype.slash = function (at, col, n, delay, len) {
    for (var i = 0; i < n; i++) {
      var ang = -40 + i * (60 / Math.max(1, n - 1)), cut = this.add(psvg('<path d="M0 46 L100 40 L100 60 L0 54Z" fill="' + FXI + '"/><path d="M2 48 L100 44 L100 56 L2 52Z" fill="' + col + '"/><path d="M10 49 L96 48 L96 51 L10 51Z" fill="#fff" opacity=".8"/>'), at.x + (i - (n - 1) / 2) * 14, at.y, len || 180, 22, 11);
      this.anim(cut, [{ transform: 'rotate(' + ang + 'deg) scaleX(0)', opacity: 1 }, { transform: 'rotate(' + ang + 'deg) scaleX(1)', opacity: 1, offset: .3 }, { transform: 'rotate(' + ang + 'deg) scaleX(1.1) scaleY(.2)', opacity: 0 }], { duration: 520, delay: (delay || 0) + i * 90 });
    }
  };

  var FIRE_C = ['#ff8a3c', '#ffc04a', '#e8452c'];
  function fireBurnt(F, B, delay) {
    F.burst(B, 'ash', ['#3a2a20', '#5a3e2a', '#2b2622'], 8, 80, 18, delay, 300);
    F.rise(B, 'flame', '#ff8a3c', 6, 44, 36, delay); F.rise(B, 'flame', '#ffd04a', 4, 30, 24, delay + 60);
    F.flash('#ffb060', .3, delay);
  }
  function quake(F, A, B, o) {
    var shakeEl = o.shakeEl || F.layer.parentElement;
    for (var q = 0; q < 3; q++) (function (q) { setTimeout(function () { PP.fxShake(shakeEl, 14 - q * 3, 300); }, (q * 260) * F.k); })(q);
    F.crack({ x: B.x, y: B.y + 70 }, 240, 0); F.crack({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 + 80 }, 300, 120); F.crack({ x: A.x + 40, y: A.y + 60 }, 200, 240, '#ffd04a');
    F.burst({ x: B.x, y: B.y + 50 }, 'rock', ['#b9905a', '#8a6a42', '#d6b47a'], 9, 90, 24, 200, 200);
  }
  function wind(F, A, B, delay) {
    for (var i = 0; i < F.n(4); i++) {
      var r = F.add(psvg('<path d="M10 60 C 20 20, 80 20, 86 50 C 90 74, 60 80, 52 62 C 46 50, 60 42, 66 52" fill="none" stroke="' + FXI + '" stroke-width="10" stroke-linecap="round"/><path d="M10 60 C 20 20, 80 20, 86 50 C 90 74, 60 80, 52 62 C 46 50, 60 42, 66 52" fill="none" stroke="#eef4ff" stroke-width="5" stroke-linecap="round"/>'), B.x + rnd(-40, 40), B.y + rnd(-30, 30), 90, 60, 10);
      F.anim(r, [{ transform: 'rotate(0) scale(.3)', opacity: 0 }, { transform: 'rotate(180deg) scale(1)', opacity: 1, offset: .4 }, { transform: 'rotate(420deg) scale(1.3)', opacity: 0 }], { duration: 760, delay: (delay || 0) + i * 110 });
    }
  }

  function extraFx(F, o) {
    var A = o.from || { x: F.w * .3, y: F.h * .7 }, B = o.to || { x: F.w * .7, y: F.h * .3 };
    var type = o.type || 'normal', mv = String(o.move || '').toLowerCase().replace(/[^a-z]/g, '');
    if (o.cat === 'status') return -1;
    // ---- fire ----
    if (mv === 'flamethrower' || mv === 'ember' || mv === 'firespin' || mv === 'heatwave' || mv === 'mysticalfire' || mv === 'blastburn' || mv === 'inferno' || (type === 'fire' && o.cat === 'special' && mv !== 'fireblast' && mv !== 'eruption' && mv !== 'overheat')) {
      var big = mv !== 'ember';
      for (var i = 0; i < F.n(big ? 12 : 5); i++) F.fly(A, { x: B.x + rnd(-18, 18), y: B.y + rnd(-16, 16) }, 'flame', FIRE_C[i % 3], (big ? 26 : 20) + i * 1.5, i * 32, { arc: rnd(-26, 8), grow: true, duration: 380 });
      fireBurnt(F, B, 380);
      return 420;
    }
    if (mv === 'fireblast') {
      F.fly(A, B, 'flame', '#ff8a3c', 50, 0, { arc: -30, grow: true, duration: 420 });
      for (var k = 0; k < 5; k++) {
        var ang = -90 + k * 72, arm = F.add(shapeSvg('flame', k % 2 ? '#ffc04a' : '#ff6a2c'), B.x, B.y, 46, 60, 10);
        F.anim(arm, [{ transform: 'rotate(' + (ang + 90) + 'deg) translateY(0) scale(.2)', opacity: 0 }, { transform: 'rotate(' + (ang + 90) + 'deg) translateY(-46px) scale(1.2)', opacity: 1, offset: .4 }, { transform: 'rotate(' + (ang + 90) + 'deg) translateY(-70px) scale(.8)', opacity: 0 }], { duration: 700, delay: 400 });
      }
      F.ring(B, '#ff8a3c', 110, 420, { w: 8 }); fireBurnt(F, B, 480);
      return 520;
    }
    if (mv === 'eruption' || mv === 'overheat' || mv === 'sacredfire' || mv === 'magmastorm') {
      F.ring(A, '#ff6a2c', 80, 0, { w: 7, dash: '16 8', rot: 90 }); F.rise(A, 'flame', '#ff8a3c', 8, 50, 34, 0);
      for (var e = 0; e < F.n(8); e++) F.fly({ x: A.x + rnd(-30, 30), y: A.y - 20 }, { x: B.x + rnd(-40, 40), y: B.y + rnd(-20, 20) }, e % 2 ? 'rock' : 'flame', e % 2 ? '#5a3e2a' : '#ff8a3c', rnd(22, 34), 200 + e * 60, { arc: -140, spin: 300, duration: 560 });
      fireBurnt(F, B, 700);
      return 760;
    }
    if (type === 'fire') { // physical fire (flare blitz, fire fang, fire punch…)
      F.ring(A, '#ff8a3c', 70, 0, { w: 6 }); F.rise(A, 'flame', '#ff8a3c', 4, 36, 28, 0);
      F.slash(B, '#ffb04a', mv === 'firefang' ? 2 : 1, 160, 140);
      fireBurnt(F, B, 200);
      return 260;
    }
    // ---- ground ----
    if (mv === 'precipiceblades') {
      quake(F, A, B, o);
      for (var p = 0; p < F.n(7); p++) {
        var bx = B.x + (p - 3) * 26, bl = F.add(psvgN(pshape(FD.blade, p % 2 ? '#e85a3a' : '#7a4a32', 4, '<path d="M50 8 L50 92" stroke="#ffd04a" stroke-width="5" opacity=".9"/>')), bx, B.y + 10, 62, 150, 9);
        bl.style.transformOrigin = '50% 100%';
        F.anim(bl, [{ transform: 'scaleY(0) rotate(' + ((p - 3) * 6) + 'deg)', opacity: 1 }, { transform: 'scaleY(1.1) rotate(' + ((p - 3) * 6) + 'deg)', opacity: 1, offset: .35 }, { transform: 'scaleY(1) rotate(' + ((p - 3) * 6) + 'deg)', opacity: 1, offset: .8 }, { transform: 'scaleY(.2)', opacity: 0 }], { duration: 1200, delay: 200 + Math.abs(p - 3) * 60 });
      }
      F.flash('#ff9a4a', .35, 300);
      return 520;
    }
    if (mv === 'earthquake' || mv === 'bulldoze' || mv === 'magnitude' || mv === 'fissure' || mv === 'landswrath' || mv === 'stomp') {
      quake(F, A, B, o);
      return 420;
    }
    if (mv === 'earthpower' || mv === 'mudslap' || mv === 'mudshot' || mv === 'mudbomb' || (type === 'ground' && o.cat === 'special')) {
      F.crack({ x: B.x, y: B.y + 60 }, 220, 0);
      for (var ep = 0; ep < F.n(5); ep++) {
        var col = F.add(psvgN(pshape('M30 100 L36 20 L50 0 L64 20 L70 100Z', ep % 2 ? '#ffb04a' : '#d6a85a', 4)), B.x + (ep - 2) * 24, B.y + 10, 30, 120, 9);
        col.style.transformOrigin = '50% 100%';
        F.anim(col, [{ transform: 'scaleY(0)', opacity: 1 }, { transform: 'scaleY(1)', opacity: 1, offset: .4 }, { transform: 'scaleY(1.1)', opacity: 0 }], { duration: 700, delay: 300 + ep * 50 });
      }
      F.burst(B, 'rock', ['#8a6a42', '#d6b47a'], 8, 80, 18, 380, 200);
      return 420;
    }
    if (type === 'ground') { quake(F, A, B, o); return 380; }
    // ---- flying ----
    if (mv === 'airslash' || mv === 'aircutter' || mv === 'aerialace' || mv === 'airslash') {
      for (var c2 = 0; c2 < F.n(4); c2++) F.fly(A, { x: B.x + rnd(-14, 14), y: B.y + rnd(-14, 14) }, 'crescent', c2 % 2 ? '#eef4ff' : '#cfd8ff', 54, c2 * 80, { arc: (c2 % 2 ? -50 : 30), spin: 720, duration: 400 });
      F.slash(B, '#eef4ff', 2, 380, 150);
      F.burst(B, 'feather', ['#ffffff', '#cfd8ff'], 6, 70, 22, 380, 400);
      return 420;
    }
    if (mv === 'hurricane' || mv === 'gust' || mv === 'twister' || mv === 'aeroblast' || mv === 'bleakwindstorm') {
      wind(F, A, B, 0);
      for (var h = 0; h < F.n(6); h++) F.ring(B, h % 2 ? '#eef4ff' : '#a9b8f0', 60 + h * 16, h * 80, { w: 5, dash: '30 12', rot: 300, skew: 20, duration: 700 });
      F.burst(B, 'feather', ['#ffffff', '#cfd8ff', '#a9b8f0'], 10, 100, 22, 250, 800);
      return 520;
    }
    if (mv === 'dragonascent' || mv === 'bravebird' || mv === 'skyattack' || mv === 'fly' || mv === 'bounce') {
      var top = { x: B.x - 60, y: -40 }, dcol = mv === 'dragonascent' ? '#5fe08a' : '#eef4ff';
      F.beam(top, B, dcol, 200, { h: 50, duration: 460 });
      F.beam({ x: top.x - 30, y: top.y }, { x: B.x - 20, y: B.y }, '#ffffff', 260, { h: 22, duration: 420 });
      F.ring(B, dcol, 120, 520, { w: 8 }); F.ring(B, '#fff', 80, 580, { w: 5 });
      F.burst(B, mv === 'dragonascent' ? 'scale' : 'feather', [dcol, '#ffffff', '#ffd84a'], 12, 110, 24, 560, 500);
      F.flash('#ffffff', .5, 520);
      return 600;
    }
    if (type === 'flying') {
      F.fly(A, B, 'feather', '#ffffff', 34, 0, { arc: -30, spin: 360 });
      F.slash(B, '#eef4ff', 2, 300, 140);
      F.burst(B, 'feather', ['#ffffff', '#cfd8ff'], 7, 70, 20, 320, 400);
      return 360;
    }
    // ---- dragon ----
    if (mv === 'dragonpulse' || mv === 'dracometeor' || mv === 'dragonenergy' || mv === 'dynamaxcannon') {
      if (mv === 'dracometeor') {
        for (var m = 0; m < F.n(6); m++) F.fly({ x: B.x - 200 + m * 30, y: -30 }, { x: B.x + rnd(-40, 40), y: B.y + rnd(-20, 20) }, 'rock', m % 2 ? '#7a66f0' : '#ff8a5a', 34, m * 90, { arc: 0, spin: 400, duration: 420 });
        F.flash('#c8b8ff', .4, 500);
        return 640;
      }
      F.beam(A, B, '#8a6ef8', 0, { h: 50 });
      for (var dp = 0; dp < 4; dp++) F.ring({ x: A.x + (B.x - A.x) * (dp + 1) / 5, y: A.y + (B.y - A.y) * (dp + 1) / 5 }, dp % 2 ? '#c8b8ff' : '#7a66f0', 50 + dp * 10, 60 + dp * 70, { w: 6, duration: 420 });
      F.burst(B, 'scale', ['#7a66f0', '#c8b8ff', '#ffffff'], 12, 100, 24, 380, 400);
      return 420;
    }
    if (mv === 'outrage' || mv === 'dragonrush' || mv === 'scaleshot') {
      F.ring(A, '#ff5a3c', 80, 0, { w: 8, dash: '18 8', rot: 180 }); F.rise(A, 'flame', '#c84ad8', 5, 40, 30, 0);
      for (var r = 0; r < 3; r++) { F.comic(B, '', r % 2 ? '#c84ad8' : '#ff6a3c', 90, 240 + r * 150); F.burst(B, 'scale', ['#7a66f0', '#ff6a3c', '#ffffff'], 6, 80, 22, 240 + r * 150, 300); }
      return 560;
    }
    if (mv === 'dragonbreath') {
      for (var db = 0; db < F.n(7); db++) F.fly(A, { x: B.x + rnd(-20, 20), y: B.y + rnd(-20, 20) }, 'puff', db % 2 ? '#8ae0a0' : '#9a86f8', rnd(30, 44), db * 45, { arc: rnd(-20, 10), grow: true });
      F.burst(B, 'spark', ['#ffd83a', '#ffffff'], 6, 60, 16, 380);
      return 400;
    }
    if (type === 'dragon' && o.cat === 'physical' && mv !== 'dragonclaw') { F.slash(B, '#a898ff', 3, 100); F.burst(B, 'scale', ['#7a66f0', '#a898ff'], 8, 80, 22, 200, 400); return 260; }
    if (mv === 'dragonclaw') { F.slash(B, '#a898ff', 3, 0, 170); F.burst(B, 'scale', ['#7a66f0', '#a898ff', '#ffffff'], 8, 80, 22, 200, 400); return 260; }
    // ---- water ----
    if (mv === 'originpulse') {
      for (var op2 = 0; op2 < F.n(6); op2++) F.beam(A, { x: B.x + (op2 - 2.5) * 24, y: B.y + rnd(-20, 20) }, op2 % 2 ? '#6ff0ff' : '#3f86d8', op2 * 70, { h: 26, duration: 520 });
      F.ring(A, '#6ff0ff', 90, 0, { w: 6, dash: '10 6' });
      F.bigWave(A, B, ['#2f63c4', '#5fa8f0', '#c8f4ff'], 380);
      F.flash('#c8f4ff', .4, 500);
      return 720;
    }
    if (mv === 'surf' || mv === 'waterspout' || mv === 'muddywater' || mv === 'wavecrash') {
      if (mv === 'waterspout') {
        var sp = F.add(psvgN(pshape('M30 100 C 34 60, 20 30, 40 10 C 50 0, 60 6, 64 14 C 80 40, 66 70, 70 100Z', '#5fa8f0', 4, '<path d="M44 90 C 44 60, 36 40, 46 20" stroke="#fff" stroke-width="5" fill="none" opacity=".7"/>')), A.x, A.y - 60, 60, 150, 9);
        sp.style.transformOrigin = '50% 100%';
        F.anim(sp, [{ transform: 'scaleY(0)', opacity: 1 }, { transform: 'scaleY(1)', opacity: 1, offset: .5 }, { transform: 'scaleY(1.1)', opacity: 0 }], { duration: 600 });
        for (var w2 = 0; w2 < F.n(8); w2++) F.fly({ x: A.x, y: A.y - 120 }, { x: B.x + rnd(-40, 40), y: B.y + rnd(-20, 20) }, 'drop', w2 % 2 ? '#8ec8ff' : '#3f86d8', rnd(22, 32), 300 + w2 * 50, { arc: -100, face: true, angOff: 90, duration: 520 });
        F.burst(B, 'drop', ['#5fa8f0', '#cfe9ff'], 10, 80, 18, 760);
        return 780;
      }
      F.bigWave(A, B, mv === 'muddywater' ? ['#8a6a42', '#b9905a', '#e8d6a8'] : ['#2f63c4', '#5fa8f0', '#cfe9ff'], 0);
      F.burst(B, 'drop', ['#5fa8f0', '#cfe9ff'], 10, 80, 18, 700);
      return 720;
    }
    // ---- rock ----
    if (type === 'rock') {
      for (var rk = 0; rk < F.n(5); rk++) F.fly({ x: B.x + rnd(-60, 60), y: -30 }, { x: B.x + rnd(-24, 24), y: B.y + rnd(-14, 14) }, 'rock', rk % 2 ? '#b9a066' : '#8a7a52', rnd(26, 36), rk * 70, { arc: 0, spin: 300, duration: 380 });
      F.burst(B, 'rock', ['#b9a066', '#e8d6a8'], 8, 70, 16, 420, 200);
      return 440;
    }
    return -1;
  }
  var _moveFx = moveFx;
  moveFx = function (F, o) { var r = extraFx(F, o); return r >= 0 ? r : _moveFx(F, o); };

  // 볼 뽑기 연출: machine shakes, capsule ball drops, pops open
  SPECIAL_FX['ballgacha-open'] = function (F, o) {
    var at = o.at || { x: F.w / 2, y: F.h / 2 }, sz = Math.min(170, F.h * .6);
    var m = F.add(PP.uiArt('ballgacha', { size: sz }), at.x, at.y - 10, sz, sz * 1.28, 10, true);
    F.anim(m, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1) rotate(0)', opacity: 1, offset: .12 }, { transform: 'rotate(-4deg)', offset: .2 }, { transform: 'rotate(4deg)', offset: .28 }, { transform: 'rotate(-3deg)', offset: .36 }, { transform: 'rotate(0)', opacity: 1, offset: .85 }, { transform: 'rotate(0)', opacity: 0 }], { duration: 2000 });
    var bh = PP.itemArt(o.ball || o.item && /ball$/.test(o.item) && o.item || 'pokeball', 56), b = F.add(bh, at.x, at.y + sz * .38, 56, 56, 12, true);
    F.anim(b, [{ transform: 'translateY(-10px) scale(.3)', opacity: 0, offset: 0 }, { transform: 'translateY(-10px) scale(.3)', opacity: 0, offset: .3 }, { transform: 'translateY(20px) scale(1)', opacity: 1, offset: .42 }, { transform: 'translateY(4px) scale(1.05,.9)', opacity: 1, offset: .5 }, { transform: 'translateY(-60px) scale(1.3) rotate(360deg)', opacity: 1, offset: .68 }, { transform: 'translateY(-60px) scale(1.6)', opacity: 0, offset: .75 }, { opacity: 0 }], { duration: 2200 });
    F.flash('#ffffff', .6, 1600);
    var card = o.item ? PP.itemArt(o.item, 90) : psvg(pshape(FD.spark, '#ffe08a', 4));
    var cd = F.add(card, at.x, at.y + sz * .38 - 60, 90, 90, 14, true);
    F.anim(cd, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(.2)', opacity: 0, offset: .72 }, { transform: 'scale(1.3) rotate(-8deg)', opacity: 1, offset: .82 }, { transform: 'scale(1.15) rotate(0)', opacity: 1, offset: .96 }, { transform: 'scale(1.15)', opacity: 0 }], { duration: 2300 });
    F.burst({ x: at.x, y: at.y + sz * .38 - 60 }, 'spark', ['#fff6b0', '#ffffff', '#ffd84a'], 14, 110, 20, 1650, 200);
  };
  PP.FX_KINDS.push('ballgacha-open');

  // ---- end extras ----
})();
