# ED — EasyDefense

브라우저에서 바로 실행되는 가벼운 타워 디펜스 게임.
Vite + TypeScript + Canvas 2D, **런타임 의존성 0개**, 정적 호스팅 어디서나 배포 가능.

## 빠른 시작

```bash
npm ci
npm run dev        # http://localhost:5173
```

| 조작 | 키 |
|---|---|
| 타워 선택 | `1` Arrow · `2` Cannon · `3` Frost (또는 오른쪽 패널 클릭) |
| 건설 | 맵 클릭 (건설 모드 유지, 우클릭/`Esc` 로 취소) |
| 웨이브 시작 | `Space` |
| 업그레이드 / 판매 | 타워 클릭 후 `U` / `S` |
| 배속 / 일시정지 | `F` / `P` |

## 스크립트

| 명령 | 설명 |
|---|---|
| `npm run check` | 타입체크 + 테스트 + 빌드 (PR 전 필수) |
| `npm test` | 단위·밸런스 테스트 |
| `npm run sim` | 봇 자동 플레이 → 웨이브별 라이프/골드 표 |
| `npm run build` | `dist/` 정적 빌드 (상대 경로라 어느 하위 경로에 올려도 동작) |

## 구조

```
src/core   순수 게임 로직 (DOM 없음, 결정적, Node 에서 테스트)
src/data   밸런스·콘텐츠 JSON  ← 기획/밸런스 수정은 대부분 여기서 끝
src/render Canvas 렌더러
src/ui     HUD, 문자열
tests      Vitest
docs       GAME_DESIGN.md, ROADMAP.md
```

## AI 에이전트 협업 (Codex · Claude Code)

- 공통 규칙: [AGENTS.md](AGENTS.md) — Codex 가 자동으로 읽고, Claude Code 는 [CLAUDE.md](CLAUDE.md) 를 통해 읽는다.
- 작업 카드: [docs/ROADMAP.md](docs/ROADMAP.md) — 카드 1개 = 브랜치 1개 = PR 1개.
- 모든 PR 은 CI(`npm run check`)를 통과해야 머지.

## 배포

`main` 에 푸시하면 GitHub Actions 가 빌드해서 **GitHub Pages** 에 배포한다.

1. GitHub 에 저장소를 만들고 푸시
2. 저장소 Settings → Pages → Source 를 **GitHub Actions** 로 설정
3. 이후 `main` 푸시마다 자동 배포 (`.github/workflows/deploy.yml`)

`dist/` 는 순수 정적 파일이라 Netlify, Vercel, Cloudflare Pages, itch.io(zip 업로드)에도 그대로 올릴 수 있다.
