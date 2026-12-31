# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.5.x` | Yes |
| `< 1.5.0` | No (please upgrade to `1.5.0+`) |

## Security Posture

`olsig-mcp` and the hosted Olsig Public Intelligence MCP endpoint (`https://olsig.io/mcp`) are designed with a minimal attack surface:

- **Read-Only, Zero-Auth (`$0`-LLM):** All 22 MCP tools are strictly read-only (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`) and require no API keys, OAuth tokens, cookies, or user credentials. No trade execution, wallet signing, brokerage routing, or state mutation is supported.
- **Zero Dependencies & Strict Transport Guards:** The Node.js 20+ ESM `stdio`-to-Streamable-HTTP bridge ships with `"dependencies": {}` (Node.js standard library + Web Fetch API only). `validateEndpointUrl()` enforces `https:` for all remote hosts (allowing `http:` strictly for loopback `127.0.0.1`, `localhost`, and `::1`), rejects JSON-RPC lines exceeding `64 KiB`, and isolates diagnostics strictly to `stderr` so `stdout` carries only newline-delimited JSON-RPC 2.0 responses.
- **Zero PII & Zero Secrets:** Neither the bridge nor the public MCP server collects personal identifying information (PII), requires user accounts, or stores secrets. Raw on-chain wallet addresses in `get_money_flow`, `get_wallet_profile`, and `get_fresh_wallet_clusters` responses are truncated or PIPA-pseudonymized (`opaque_wallets`, zero raw `0x` addresses, zero `ancillaryData`, DEATH BETS Act prohibited topics excluded) before publication. Secrets are never committed to source control or emitted to logs.
- **Governance & Data Licensing:** Olsig operates under Governance Policy `2026-12-28.v7` (`non_commercial_zero_ad_zero_affiliate`) with jurisdiction-isolated surfaces (`lang="en"` US *Lowe v. SEC* impersonal research; `lang="ko"` KR KCSC-resilient research). Code and manifests in this repository are licensed under [MIT](LICENSE); Olsig open data and CSV exports are licensed under **CC-BY-4.0** for Olsig original commentary and aggregated outputs; raw upstream odds remain owned by respective providers ([olsig.io/terms#data-license](https://olsig.io/terms#data-license)).

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub issues or pull requests.

1. **Preferred channel:** Open a private report via [GitHub Security Advisories](https://github.com/jjongguet-org/olsig-mcp/security/advisories/new) or email `hello@olsig.io`.
2. **What to include:** Affected component (`olsig-mcp` stdio bridge, manifest/CI, or `https://olsig.io/mcp` hosted endpoint), version, minimal reproduction steps or JSON-RPC payload, and observed vs. expected behavior.
3. **Response targets:**
   - Acknowledgement within **48 hours**.
   - Triage and remediation plan within **7 days** for confirmed vulnerabilities.
   - Coordinated disclosure once a fix is deployed and verified.
4. **Scope exclusions:** Rate-limit triggers, missing optional headers on non-sensitive static assets, automated scanner noise without reproducible impact, and upstream market-venue data availability are out of scope.
