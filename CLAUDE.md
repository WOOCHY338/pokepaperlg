# 포켓페이퍼 리그전 (pokepaperlg) — 인수인계 노트

포켓페이퍼(`../pokepaper`, 저장소 WOOCHY338/pokepaper)의 **대회용 버전**. 게임 안의 "포켓리그"(팀 3개 대항전)와는 다른 것.

## 규칙
- 사용자에게 보이는 글은 전부 한국어. 커밋 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. "올려줘" = 푸시.
- 계정 생성·비밀번호 입력 금지 → 리그전은 **로그인 없이 닉네임만**으로 참가.
- 배포: GitHub Pages (WOOCHY338/pokepaperlg, `main` 루트 `index.html`).

## 구조
- `src/` = 포켓페이퍼 게임 원본 복사본 (**여기서 직접 고치지 말 것** — 게임 고칠 건 pokepaper에서 고치고 `node sync.js`로 가져옴)
- `lg/league.js` (리그전 로직), `lg/league.css`, `lg/screen.html`
- `build.js`: src/ui.html에 리그전 고리(persist 끄기, goMain → LG.home, finishBattle 'tourney' → LG.finish, boot → LG.boot, 관전 ping) 걸고, lg 파일을 끼워 넣고, engine/sfx/art 합쳐서 `index.html`.
- 갱신 순서: `node sync.js` → `node build.js` → 확인 → 커밋·푸시.

## 리그전
- 모든 참가자 팀 고정: 지가르데 · 펄기아 · 원시가이오가, Lv20, +5강 (`PRESET`, `LV`, `ENH`).
- 방 만들기(주최자 = 관전자, 4자리 방 번호) → 참가하기 / 관전하기 (`?room=1234` 주소로 번호 채움).
- 주최자 "대회 시작" → 참가자 무작위 대진(홀수면 부전승), 라운드마다 승자끼리 다시 무작위.
- 경기는 포켓페이퍼 온라인 배틀(joinRoom, 방 `pokepaper-room-<id>`)을 그대로 씀. 관전자는 같은 방 채널을 듣고(ping seq -1 → 호스트가 최신 상태 재전송) 배틀 화면으로 실시간 관전.
- 결과는 두 선수가 주최자에게 보고, 주최자가 대진표 갱신. 주최자는 경기마다 승자 직접 정하기·재경기 가능, 로비에서 참가자 빼기.
- 승리 화면(도장 + 종이 꽃가루), 우승 시 전체 화면 우승 모션(트로피, 회전 빛, 꽃가루).
- 서버: 같은 Supabase(`mqdzetyhwltrjvwhkpty`), Realtime 채널 `pplg-<방번호>`만 씀. 표 없음. 주최자 창을 닫으면 대회 끝.

## 작업 기록
- 2026-12-04: 첫 버전. 탭 3개(주최+2명)로 방 만들기·입장·대진·경기·관전·기권·우승 모션 확인.
