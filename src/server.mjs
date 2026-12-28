/**
 * Zero-dependency MCP stdio-to-Streamable-HTTP bridge for Olsig Public Intelligence MCP.
 * Reads newline-delimited JSON-RPC 2.0 messages from stdin, forwards them to
 * https://olsig.io/mcp over Streamable HTTP, and writes JSON-RPC responses to stdout.
 * All diagnostics are written strictly to stderr.
 */

import readline from "node:readline";

export const DEFAULT_ENDPOINT = "https://olsig.io/mcp";
const MAX_LINE_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 25_000;
const LOCAL_HTTP_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * Validate the upstream MCP endpoint URL.
 * Allows https: always; allows http: only for loopback hosts (or when allowLocalHttp is true).
 */
export function validateEndpointUrl(raw, { allowLocalHttp = false } = {}) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error("MCP endpoint URL must be a non-empty string.");
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error(`Invalid MCP endpoint URL: ${raw}`);
  }
  if (parsed.protocol === "https:") {
    return parsed.toString();
  }
  if (parsed.protocol === "http:" && (allowLocalHttp || LOCAL_HTTP_HOSTS.has(parsed.hostname))) {
    return parsed.toString();
  }
  throw new Error(
    `Unsupported MCP endpoint URL scheme or host: ${parsed.protocol}//${parsed.host} (https required except localhost).`,
  );
}

/**
 * Parse a JSON-RPC payload from an SSE (`text/event-stream`) response body.
 */
export function parseSseJsonRpc(text) {
  if (typeof text !== "string" || !text.trim()) {
    return null;
  }
  const events = text.split(/\r?\n\r?\n/);
  let lastParsed = null;
  for (const event of events) {
    const dataLines = [];
    for (const line of event.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const rawData = dataLines.join("\n").trim();
    if (!rawData || rawData === "[DONE]") continue;
    try {
      const parsed = JSON.parse(rawData);
      if (parsed && typeof parsed === "object") {
        lastParsed = parsed;
      }
    } catch {
      // Ignore non-JSON heartbeat/comment data frames
    }
  }
  return lastParsed;
}

function formatJsonRpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message },
  };
}

function isNotification(message) {
  return (
    message !== null &&
    typeof message === "object" &&
    !Array.isArray(message) &&
    (!Object.prototype.hasOwnProperty.call(message, "id") || message.id === undefined)
  );
}

function writeLine(output, payload) {
  output.write(`${JSON.stringify(payload)}\n`);
}

function logErr(errOutput, message) {
  if (errOutput && typeof errOutput.write === "function") {
    errOutput.write(`[olsig-mcp] ${message}\n`);
  }
}

/**
 * Create a stdio bridge instance connecting NDJSON streams to a hosted Streamable HTTP MCP server.
 */
export function createStdioBridge({
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl = globalThis.fetch,
  input = process.stdin,
  output = process.stdout,
  errOutput = process.stderr,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  allowLocalHttp = false,
} = {}) {
  const targetUrl = validateEndpointUrl(endpoint, { allowLocalHttp });
  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required (Node.js 20+).");
  }

  let protocolVersion = null;
  let sessionId = null;
  let lastInitMessage = null;
  let queue = Promise.resolve();
  let stopped = false;

  async function doFetch(message) {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (protocolVersion) {
      headers["MCP-Protocol-Version"] = protocolVersion;
    }
    if (sessionId) {
      headers["Mcp-Session-Id"] = sessionId;
    }

    const fetchOptions = {
      method: "POST",
      headers,
      body: JSON.stringify(message),
    };
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" && timeoutMs > 0) {
      fetchOptions.signal = AbortSignal.timeout(timeoutMs);
    }
    return fetchImpl(targetUrl, fetchOptions);
  }

  function captureSessionHeaders(response) {
    const respProtocol = response.headers?.get?.("mcp-protocol-version");
    if (respProtocol) {
      protocolVersion = respProtocol;
    }
    const respSession = response.headers?.get?.("mcp-session-id");
    if (respSession) {
      sessionId = respSession;
    }
  }

  async function forwardMessage(message) {
    const notification = isNotification(message);
    const reqId = !Array.isArray(message) && message && typeof message === "object" ? message.id : null;
    const isInitRequest = !Array.isArray(message) && message && typeof message === "object" && message.method === "initialize";

    if (isInitRequest) {
      lastInitMessage = message;
    }

    const hadSessionId = Boolean(sessionId);
    let response;
    try {
      response = await doFetch(message);
    } catch (err) {
      if (!notification) {
        const reason = err instanceof Error ? err.message : String(err);
        writeLine(output, formatJsonRpcError(reqId, -32603, `Upstream MCP request failed: ${reason}`));
      } else {
        logErr(errOutput, `Notification forward failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    // MCP 2025-11-25 transport spec: HTTP 404 indicates terminated/unknown session ID.
    // Silently re-initialize once (never writing internal re-init response to stdout) and retry.
    if (response.status === 404 && !isInitRequest && hadSessionId && lastInitMessage) {
      try {
        await response.text();
      } catch {
        // ignore body drain
      }
      logErr(errOutput, "Session expired (HTTP 404); re-initializing MCP session once.");
      sessionId = null;
      try {
        const reinitResp = await doFetch(lastInitMessage);
        if (reinitResp.ok) {
          captureSessionHeaders(reinitResp);
          try {
            const reinitText = await reinitResp.text();
            const reinitCt = (reinitResp.headers?.get?.("content-type") || "").toLowerCase();
            const reinitParsed = reinitCt.includes("text/event-stream")
              ? parseSseJsonRpc(reinitText)
              : reinitText.trim()
                ? JSON.parse(reinitText)
                : null;
            if (reinitParsed?.result?.protocolVersion && typeof reinitParsed.result.protocolVersion === "string") {
              protocolVersion = reinitParsed.result.protocolVersion;
            }
          } catch {
            // ignore re-init body parse errors if session header already captured
          }
          response = await doFetch(message);
        } else {
          try {
            await reinitResp.text();
          } catch {
            // ignore body drain
          }
        }
      } catch (err) {
        if (!notification) {
          const reason = err instanceof Error ? err.message : String(err);
          writeLine(output, formatJsonRpcError(reqId, -32603, `Upstream MCP session recovery failed: ${reason}`));
        } else {
          logErr(errOutput, `Session recovery failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }
    }

    captureSessionHeaders(response);

    if (notification) {
      // Per MCP stdio transport specification, notifications never emit stdout lines.
      try {
        await response.text();
      } catch {
        // ignore body drain error on notification
      }
      if (!response.ok && response.status !== 202 && response.status !== 204) {
        logErr(errOutput, `Upstream returned HTTP ${response.status} for notification.`);
      }
      return;
    }

    if (response.status === 202 || response.status === 204) {
      return;
    }

    const contentType = (response.headers?.get?.("content-type") || "").toLowerCase();
    let rawBody = "";
    try {
      rawBody = await response.text();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      writeLine(output, formatJsonRpcError(reqId, -32603, `Failed to read upstream MCP response: ${reason}`));
      return;
    }

    let parsed = null;
    if (contentType.includes("text/event-stream")) {
      parsed = parseSseJsonRpc(rawBody);
    } else if (rawBody.trim()) {
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        parsed = null;
      }
    }

    if (parsed && typeof parsed === "object") {
      if (
        !Array.isArray(parsed) &&
        !Array.isArray(message) &&
        message?.method === "initialize" &&
        parsed.result &&
        typeof parsed.result === "object" &&
        typeof parsed.result.protocolVersion === "string"
      ) {
        protocolVersion = parsed.result.protocolVersion;
      }
      writeLine(output, parsed);
      return;
    }

    if (!response.ok) {
      writeLine(
        output,
        formatJsonRpcError(reqId, -32603, `Upstream MCP endpoint returned HTTP ${response.status}.`),
      );
      return;
    }

    writeLine(output, formatJsonRpcError(reqId, -32603, "Upstream MCP endpoint returned an invalid response."));
  }

  async function handleLine(line) {
    if (stopped) return;
    if (!line || !line.trim()) return;

    if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) {
      writeLine(output, formatJsonRpcError(null, -32600, "Request exceeds 64 KiB limit."));
      return;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch {
      writeLine(output, formatJsonRpcError(null, -32700, "Parse error: invalid JSON."));
      return;
    }

    if (message === null || typeof message !== "object") {
      writeLine(output, formatJsonRpcError(null, -32600, "Invalid Request: expected JSON object or array."));
      return;
    }

    await forwardMessage(message);
  }

  function start() {
    return new Promise((resolve, reject) => {
      const rl = readline.createInterface({
        input,
        crlfDelay: Infinity,
      });

      const onLine = (line) => {
        queue = queue.then(() => handleLine(line)).catch((err) => {
          logErr(errOutput, `Unhandled line error: ${err instanceof Error ? err.message : String(err)}`);
        });
      };

      rl.on("line", onLine);

      rl.once("close", () => {
        // Wait for all queued upstream requests to finish and flush stdout before resolving.
        queue.then(() => resolve(), reject);
      });

      input.once?.("error", (err) => {
        logErr(errOutput, `Input stream error: ${err instanceof Error ? err.message : String(err)}`);
      });
    });
  }

  function stop() {
    stopped = true;
  }

  return {
    endpoint: targetUrl,
    start,
    stop,
  };
}
