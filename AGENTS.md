# AGENTS.md — Olsig Public Intelligence MCP (`olsig-mcp`) 작업 지침

**`olsig-mcp`**는 호스팅 공개 원격 MCP 서버(`https://olsig.io/mcp`, `jjongguet-org/olsig` `web/api/mcp.mjs`)를 `stdio` 클라이언트에 연결하는 **무의존성(zero-dependency) Node.js 20+ ESM `stdio`-to-Streamable-HTTP 브리지** 및 레지스트리 매니페스트(`server.json`, `glama.json`) 저장소다.

## Code-as-SSOT & 폴더 구조

레이어 경계와 결합 규약은 `architecture/contracts.json`과 `tests/server.test.mjs`가 강제한다.

- `src/server.mjs` — 순수 브리지 코어 (`DEFAULT_ENDPOINT`, `validateEndpointUrl`, `parseSseJsonRpc`, `createStdioBridge`). Node.js 표준 모듈(`node:readline`) + Web Fetch API만 사용한다.
- `src/local-calculators.mjs` — 무의존성·무네트워크 오프라인 `--local` 결정론 계산기 5종 코어 (`ev_calculator`, `kelly_sizer`, `brier_score`, `vig_remover`, `bayes_updater`). Node.js 표준 모듈(`node:readline`)만 사용한다.
- `bin/olsig-mcp.mjs` — CLI 진입점 (`--endpoint`, `--local`, `OLSIG_MCP_URL`, `-h/--help`, `-v/--version`, `SIGINT`/`SIGTERM`).
- `server.json` — Official MCP Registry 스키마(`2025-12-11/server.schema.json`) 정본 매니페스트 (`io.olsig/public-intelligence`, `description <= 100`자, `Governance v7`).
- `gemini-extension.json`, `GEMINI.md` — Gemini CLI 1-command 확장 매니페스트 및 에이전트 지침(14개 도구 + `--local` 계산기).
- `.cursor-plugin/plugin.json` — Cursor 네이티브 플러그인 매니페스트(`https://olsig.io/mcp` + `SKILL.md`).
- `glama.json` — Glama 서버 클레임 매니페스트.
- `Dockerfile` — `stdio` 실행용 최소 런타임 이미지.
- `examples/client.mjs`, `examples/client.py` — `https://olsig.io/mcp` 라이브 스모크 클라이언트(14개 도구·4개 리소스·4개 프롬프트 검증).
- `tests/server.test.mjs`, `tests/local-calculators.test.mjs`, `tests/distribution_manifests.test.mjs` — 단위·모의 HTTP·오프라인 `--local`·라이브 `stdio` 서브프로세스·매니페스트/아키텍처 계약 테스트.
- `.github/workflows/ci.yml` — 매니페스트 검증, `npm test`, `--local` 스모크, Node/Python 스모크, Docker `stdio` 핸드셰이크 CI.

## 핵심 불변식 (항상 적용)

- **무의존성 & 표준 출력 순수성:** `package.json`의 `dependencies`는 반드시 빈 객체(`{}`)로 유지한다. `stdout`은 오직 개행 구분 JSON-RPC 2.0 응답만 출력하고 모든 진단 로그는 `stderr`로만 기록한다. JSON-RPC 알림(`id` 없음)에는 `stdout` 라인을 절대 출력하지 않는다.
- **엔드포인트 & 크기 보안 가드:** `validateEndpointUrl()`은 `https:`만 허용하며 `http:`는 루프백(`127.0.0.1`, `localhost`, `::1`) 외 원격 호스트를 거부한다. 단일 입력 라인 상한은 `64 KiB`(`MAX_LINE_BYTES`)다.
- **레지스트리·거버넌스 패리티:** `server.json`의 `name`(`io.olsig/public-intelligence`), `description`(1~100자), `remotes[0].url`(`https://olsig.io/mcp`), `_meta["io.olsig/governance"].policy_version`(`2026-12-28.v7`)은 상류 `jjongguet-org/olsig`의 `web/api/mcp.mjs`·`contracts/market_governance_policy.json`과 동기화한다. 도구 수(14개)·리소스 수(4개)·프롬프트 수(4개) 변경 시 `examples/client.*`, `README.md`, `GEMINI.md`, `tests/server.test.mjs`, `.github/workflows/ci.yml`을 함께 갱신한다.
- **오프라인 `--local` 격리:** `src/local-calculators.mjs`는 네트워크·파일·프로세스 모듈 및 `fetch`를 절대 사용하지 않는다.
- **비영리·읽기 전용 경계:** 본 브리지는 인증 키 없는 공개 읽기 전용(`$0`-LLM) 프록시이며 API 키·비밀을 코드·로그·커밋에 포함하지 않는다.

## 검증 명령

```bash
npm test
OLSIG_SKIP_LIVE_TEST=1 npm test
node examples/client.mjs
python3 examples/client.py
```
