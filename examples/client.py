#!/usr/bin/env python3
"""Stdlib-only smoke client for the hosted Olsig Public Intelligence MCP server.

Zero auth, zero API keys, zero external dependencies.

Usage: python3 examples/client.py
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

ENDPOINT = os.environ.get("OLSIG_MCP_URL", "https://olsig.io/mcp")


def rpc(req_id: int, method: str, params: dict | None = None) -> dict:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}}
    ).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": "olsig-mcp-example-py/1.5.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:300]
        raise RuntimeError(f"{method} failed with HTTP {exc.code}: {detail}") from exc

    if "error" in data:
        raise RuntimeError(f"{method} JSON-RPC error: {data['error']}")
    return data["result"]


def main() -> int:
    init = rpc(
        1,
        "initialize",
        {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "olsig-mcp-example-py", "version": "1.5.0"},
        },
    )
    server_info = init.get("serverInfo", {})
    print(
        "initialize:",
        server_info.get("name"),
        server_info.get("version"),
        init.get("protocolVersion"),
    )

    tools = rpc(2, "tools/list").get("tools", [])
    tool_names = [t["name"] for t in tools]
    print(f"tools/list ({len(tool_names)}):", ", ".join(tool_names))
    if len(tool_names) != 22:
        raise RuntimeError(f"Expected 22 tools, got {len(tool_names)}")
    if "analyze_macro_impact" not in tool_names:
        raise RuntimeError("Expected composite tool analyze_macro_impact")
    if "get_fresh_wallet_clusters" not in tool_names:
        raise RuntimeError("Expected anomaly radar tool get_fresh_wallet_clusters")
    if "get_prediction_arena" not in tool_names:
        raise RuntimeError("Expected arena tool get_prediction_arena")
    if "get_live_shocks" not in tool_names:
        raise RuntimeError("Expected shock radar tool get_live_shocks")

    resources = rpc(3, "resources/list").get("resources", [])
    resource_uris = [r["uri"] for r in resources]
    print(f"resources/list ({len(resource_uris)}):", ", ".join(resource_uris))
    if len(resource_uris) != 4:
        raise RuntimeError(f"Expected 4 resources, got {len(resource_uris)}")

    prompts = rpc(4, "prompts/list").get("prompts", [])
    prompt_names = [p["name"] for p in prompts]
    print(f"prompts/list ({len(prompt_names)}):", ", ".join(prompt_names))
    if len(prompt_names) != 4:
        raise RuntimeError(f"Expected 4 prompts, got {len(prompt_names)}")

    call_result = rpc(
        5,
        "tools/call",
        {"name": "get_live_signals", "arguments": {"limit": 3, "lang": "en"}},
    )
    payload = call_result.get("structuredContent")
    if not isinstance(payload, dict):
        text = call_result.get("content", [{}])[0].get("text", "")
        if "\n\n" not in text:
            raise RuntimeError(f"Unexpected get_live_signals text payload: {text[:200]}")
        payload = json.loads(text.rsplit("\n\n", 1)[1])
    signals = payload.get("signals", [])
    print(
        f"get_live_signals: returned {len(signals)} signal(s) "
        f"(policy {payload.get('governance_policy_version')})"
    )
    for sig in signals:
        print(f"  - [{sig.get('source')}] {sig.get('title')} ({sig.get('metric')})")
    if not signals:
        raise RuntimeError("Expected at least 1 live signal from get_live_signals")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
