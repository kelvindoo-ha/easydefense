# AGENTS.md — EasyDefense (ED)

이 파일은 **모든 AI 코딩 에이전트(Codex, Claude Code 등)와 사람**이 공유하는 작업 규칙이다.
Codex 는 이 파일을, Claude Code 는 `CLAUDE.md`(이 파일을 import)를 읽는다. 규칙은 여기 한 곳에서만 관리한다.

## 저장소

- GitHub: https://github.com/kelvindoo-ha/easydefense (공개, `main` 푸시 시 GitHub Pages 자동 배포)
- 플레이: https://kelvindoo-ha.github.io/easydefense/
- 자매 프로젝트: **백귀야행 · 마지막 등불** (Unity Android) — https://github.com/kelvindoo-ha/night-parade (비공개)
  같은 협업 방식(카드 → 브랜치 → PR → 검사 → 머지)을 쓰지만 엔진이 달라 코드는 공유하지 않는다.
  그쪽 규칙은 그 저장소의 AGENTS.md 를 따른다.

## 프로젝트 한 줄 요약

브라우저에서 바로 실행되는 가벼운 타워 디펜스. Vite + TypeScript + Canvas 2D, 런타임 의존성 0개.
게임 로직은 순수 TS(`src/core`), 밸런스는 JSON(`src/data`), 화면은 `src/render` + `src/ui`.

## 명령어

| 목적 | 명령 |
|---|---|
| 의존성 설치 | `npm ci` |
| 개발 서버 | `npm run dev` (http://localhost:5173) |
| 전체 검증 (PR 전 필수) | `npm run check` = 타입체크 + 테스트 + 빌드 |
| 테스트만 | `npm test` |
| 밸런스 리포트 | `npm run sim` (봇이 전 웨이브를 플레이하고 웨이브별 표 출력) |
| 배포 빌드 | `npm run build` → `dist/` |

**작업을 끝냈다고 말하기 전에 `npm run check` 가 통과해야 한다.**

## 구조와 경계 (가장 중요)

```
src/
  core/      순수 게임 로직. DOM·Canvas·window·Date·Math.random 사용 금지
    types.ts   모든 타입 (단위: 타일, 초)
    game.ts    Game 클래스: 커맨드(placeTower/upgradeTower/sellTower/startWave) + step(dt)
    path.ts    경로 계산
    config.ts  JSON 로드 + validateConfig()
    bot.ts     밸런스 검증용 자동 플레이 봇
  data/      밸런스·콘텐츠 JSON (towers / enemies / waves / mapNN / game)
  render/    Canvas 그리기. 게임 상태를 읽기만 한다
  ui/        DOM HUD, 문자열(strings.ts)
  main.ts    입력 → 커맨드, 고정 스텝 루프
tests/       Vitest (core + balance)
```

규칙:
1. **`src/core` 는 순수하게 유지**한다. 브라우저 API 를 import 하지 않는다. 그래야 Node 에서 테스트·시뮬레이션된다.
2. **상태 변경은 `Game` 의 커맨드/step 으로만.** render/ui 는 `game.state` 를 읽기만 한다 (디버그용 `window.ED` 제외).
3. **결정성 유지**: 같은 입력 + 같은 dt → 같은 결과. 랜덤이 필요하면 시드 기반 RNG 를 `core` 에 추가하고 state 에 시드를 둔다.
4. **단위는 타일/초.** 픽셀 변환은 `render` 에서만 (`TILE` 상수).
5. 사용자에게 보이는 문자열은 `src/ui/strings.ts` 에만 둔다.
6. 런타임 의존성 추가는 사전 합의 없이 하지 않는다 (devDependencies 는 필요 시 OK, PR 설명에 이유 기재).

## 콘텐츠/밸런스 수정 방법

- 새 타워·적·웨이브는 **코드 수정 없이 `src/data/*.json` 편집**으로 끝나는 게 원칙이다.
  - 새 필드가 필요하면: `types.ts` 타입 → `config.ts` 검증 → `game.ts` 로직 → 테스트 순서로 추가.
- 웨이브 난이도는 `waves.json` 의 `hpMul`(체력 배수)·`count`·`interval` 로 조절한다.
- 새 맵: `src/data/mapNN.json` 추가 → `src/core/config.ts` 의 `maps` 배열에 등록 → `npm run sim` 으로 맵 `hpMul` 조정 (경로가 길면 높게, 짧으면 낮게).
- 밸런스를 바꾸면 `npm run sim` 결과(웨이브별 라이프/골드 표)를 PR 설명에 붙인다.
- `tests/balance.test.ts` 기준: **기준 봇이 클리어하되, 무손실 클리어는 아니어야** 한다. 깨지면 의도된 변경인지 판단하고 기준/데이터를 조정한다.

## 테스트 규칙

- `core` 에 로직을 추가/수정하면 `tests/` 에 테스트를 같이 추가한다.
- 테스트는 `new Game(config)` → 커맨드 → `step(1/60)` 반복 → `state` 검증 패턴을 따른다. 작은 전용 config(`tinyConfig`)를 쓰면 데이터 밸런스 변경에 덜 깨진다.
- 렌더링/UI 는 현재 자동 테스트 대상이 아니다. 변경 시 `npm run dev` 로 직접 확인하고 PR 에 스크린샷을 첨부한다.

## 협업 워크플로 (Codex ↔ Claude ↔ 사람)

- 브랜치: `feat/<짧은-설명>`, `fix/...`, `balance/...`, `docs/...`. `main` 에 직접 푸시하지 않는다.
- 작업 단위: `docs/ROADMAP.md` 의 카드 1개 = PR 1개. 카드에 적힌 **완료 조건**을 만족해야 한다.
- 커밋 메시지: Conventional Commits (`feat:`, `fix:`, `balance:`, `docs:`, `refactor:`, `test:`, `chore:`).
- PR 설명에 포함: 무엇/왜, 검증 방법(`npm run check` 결과), 밸런스 변경 시 `npm run sim` 표, UI 변경 시 스크린샷.
- 동시에 같은 파일을 크게 고치는 카드 두 개를 서로 다른 에이전트에 주지 않는다. 충돌이 잦은 파일: `game.ts`, `hud.ts`, `waves.json`.
- 다른 에이전트가 만든 PR 은 다른 에이전트(또는 사람)가 리뷰한다. 리뷰 기준은 이 파일의 규칙.

## 하지 말 것

- `src/core` 에서 `document`, `window`, `performance`, `requestAnimationFrame`, `Math.random`, `Date.now` 사용
- 테스트를 지우거나 `skip` 처리해서 통과시키기 (밸런스 기준 조정은 이유를 PR 에 쓰면 OK)
- `dist/`, `node_modules/` 커밋
- 실존 게임의 이름·캐릭터·아트·맵을 베끼는 콘텐츠 추가
