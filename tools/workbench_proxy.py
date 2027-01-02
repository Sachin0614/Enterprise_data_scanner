#!/usr/bin/env python3
"""Hardened local reverse proxy for embedding Query Workbench in the portal iframe.

Local development only. On the VPS, Nginx handles upstream proxying and header rewrites.
"""

from __future__ import annotations

import argparse
import html
import http.client
import json
import os
import socket
import ssl
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

UPSTREAM_SCHEME = "https"
UPSTREAM_HOST = "chat-excel.onrender.com"
UPSTREAM_PORT = 443
UPSTREAM_ORIGIN = f"{UPSTREAM_SCHEME}://{UPSTREAM_HOST}"

MAX_REQUEST_BODY_BYTES = 20 * 1024 * 1024  # 20 MB guard

HOP_BY_HOP_AND_REWRITTEN_RESPONSE_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "content-length",
    "content-security-policy",
    "x-frame-options",
    "date",
    "server",
}

SKIPPED_REQUEST_HEADERS = {
    "host",
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "accept-encoding",
    "origin",
    "referer",
    "content-length",
}

DEFAULT_FRAME_ANCESTORS = (
    "'self' http://127.0.0.1:8080 http://localhost:8080 "
    "http://127.0.0.1:5173 http://localhost:5173"
)
DEFAULT_CORS_ORIGINS = (
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
)


def rewrite_csp(value: str, frame_ancestors: str) -> str:
    """Preserve all upstream CSP directives and replace only frame-ancestors."""
    directives = [part.strip() for part in value.split(";") if part.strip()]
    kept = [d for d in directives if not d.lower().startswith("frame-ancestors")]
    kept.append(f"frame-ancestors {frame_ancestors}")
    return "; ".join(kept)


def rewrite_location(location: str) -> str:
    """Rewrite absolute upstream redirects back onto the local proxy origin."""
    for prefix in (f"https://{UPSTREAM_HOST}", f"http://{UPSTREAM_HOST}"):
        if location.startswith(prefix):
            return location[len(prefix) :] or "/"
    return location


def sanitize_cookie(cookie: str) -> str:
    """Allow local HTTP iframe testing if upstream ever sets cookies."""
    parts = [p.strip() for p in cookie.split(";") if p.strip()]
    kept = [
        p
        for p in parts
        if p.lower() != "secure" and not p.lower().startswith("domain=")
    ]
    return "; ".join(kept)


def sanitize_request_path(raw_path: str) -> str | None:
    """Reject open-proxy or malformed absolute/protocol-relative targets."""
    split = urlsplit(raw_path)
    if split.scheme or split.netloc:
        return None
    if not split.path.startswith("/"):
        return None
    return f"{split.path}?{split.query}" if split.query else split.path


def make_handler_class(
    *,
    timeout: float,
    frame_ancestors: str,
    cors_origins: set[str],
    ssl_context: ssl.SSLContext,
):
    class WorkbenchProxyHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args) -> None:
            timestamp = time.strftime("%H:%M:%S")
            sys.stderr.write(f"[proxy {timestamp}] {fmt % args}\n")

        def _apply_cors_headers(self) -> None:
            origin = self.headers.get("Origin", "").strip()
            if origin and origin in cors_origins:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")

        def _send_error_payload(self, status: int, title: str, detail: str, is_api: bool) -> None:
            try:
                if is_api:
                    body = json.dumps({"error": title, "detail": detail}).encode("utf-8")
                    ctype = "application/json; charset=utf-8"
                else:
                    safe_title = html.escape(title)
                    safe_detail = html.escape(detail)
                    body = (
                        "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                        f"<title>{safe_title}</title>"
                        "<style>body{font-family:system-ui,sans-serif;background:#f3f6fb;"
                        "color:#0f172a;display:flex;align-items:center;justify-content:center;"
                        "height:100vh;margin:0;padding:16px;}"
                        ".card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;"
                        "padding:28px 24px;max-width:440px;text-align:center;"
                        "box-shadow:0 12px 28px rgba(15,23,42,.1);}"
                        "h1{font-size:18px;margin:0 0 8px;}p{color:#64748b;font-size:13.5px;"
                        "line-height:1.5;margin:0 0 18px;}"
                        "a{display:inline-block;padding:8px 16px;border-radius:9px;"
                        "background:#1d63dc;color:#fff;text-decoration:none;font-size:13px;"
                        "font-weight:600;}</style></head><body><div class='card'>"
                        f"<h1>{safe_title}</h1><p>{safe_detail}</p>"
                        f"<a href='{html.escape(self.path)}'>Retry</a></div></body></html>"
                    ).encode("utf-8")
                    ctype = "text/html; charset=utf-8"

                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Security-Policy", f"frame-ancestors {frame_ancestors}")
                self._apply_cors_headers()
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _read_request_body(self) -> bytes | None:
            raw_len = self.headers.get("Content-Length")
            if not raw_len:
                return None
            try:
                length = int(raw_len)
            except ValueError:
                return b""
            if length < 0:
                return b""
            if length > MAX_REQUEST_BODY_BYTES:
                raise OverflowError("Request body exceeds 20 MB limit.")
            return self.rfile.read(length) if length > 0 else b""

        def _handle_request(self) -> None:
            started = time.monotonic()
            clean_path = sanitize_request_path(self.path)
            if clean_path is None:
                self._send_error_payload(
                    400,
                    "Invalid request target",
                    "Only relative paths on the configured upstream are permitted.",
                    is_api=True,
                )
                return

            is_api = clean_path.startswith("/api/") or clean_path == "/api"

            # Handle local CORS preflight strictly for allowlisted portal origins
            if self.command == "OPTIONS":
                origin = self.headers.get("Origin", "").strip()
                if origin in cors_origins and is_api:
                    self.send_response(204)
                    self.send_header("Access-Control-Allow-Origin", origin)
                    self.send_header(
                        "Access-Control-Allow-Methods",
                        "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
                    )
                    self.send_header(
                        "Access-Control-Allow-Headers",
                        "Content-Type, X-Role, Authorization, X-API-Key",
                    )
                    self.send_header("Access-Control-Max-Age", "600")
                    self.send_header("Vary", "Origin")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return

            try:
                req_body = self._read_request_body()
            except OverflowError as exc:
                self._send_error_payload(413, "Payload too large", str(exc), is_api=is_api)
                return

            fwd_headers: dict[str, str] = {
                "Host": UPSTREAM_HOST,
                "Accept-Encoding": "identity",
                "Origin": UPSTREAM_ORIGIN,
                "Referer": f"{UPSTREAM_ORIGIN}/",
                "Connection": "close",
            }
            for key, value in self.headers.items():
                if key.lower() not in SKIPPED_REQUEST_HEADERS:
                    fwd_headers[key] = value
            if req_body is not None:
                fwd_headers["Content-Length"] = str(len(req_body))

            conn = None
            try:
                conn = http.client.HTTPSConnection(
                    UPSTREAM_HOST,
                    UPSTREAM_PORT,
                    timeout=timeout,
                    context=ssl_context,
                )
                conn.request(self.command, clean_path, body=req_body, headers=fwd_headers)
                resp = conn.getresponse()

                raw_headers = resp.getheaders()
                upstream_status = resp.status
                upstream_reason = resp.reason
                upstream_content_type = resp.getheader("Content-Type", "")
                upstream_content_length = resp.getheader("Content-Length")
                has_no_body = (
                    self.command == "HEAD"
                    or upstream_status in (204, 304)
                    or (100 <= upstream_status < 200)
                )
                body = b"" if has_no_body else resp.read()
            except (socket.timeout, TimeoutError):
                elapsed_ms = int((time.monotonic() - started) * 1000)
                self.log_message("%s %s -> 504 TIMEOUT (%dms)", self.command, clean_path, elapsed_ms)
                self._send_error_payload(
                    504,
                    "Query Workbench timed out",
                    "Upstream Render service may still be waking up (~30-50s). Please retry.",
                    is_api=is_api,
                )
                return
            except Exception as exc:
                elapsed_ms = int((time.monotonic() - started) * 1000)
                self.log_message("%s %s -> 502 %s (%dms)", self.command, clean_path, type(exc).__name__, elapsed_ms)
                self._send_error_payload(
                    502,
                    "Unable to reach Query Workbench",
                    f"Upstream connection error ({type(exc).__name__}). Confirm internet access and retry.",
                    is_api=is_api,
                )
                return
            finally:
                if conn is not None:
                    try:
                        conn.close()
                    except Exception:
                        pass

            try:
                self.send_response_only(upstream_status, upstream_reason)
                self.send_header("Date", self.date_time_string())
                self.send_header("Server", "iWerk-Local-Workbench-Proxy")

                saw_csp = False
                for key, value in raw_headers:
                    low = key.lower()
                    if low in HOP_BY_HOP_AND_REWRITTEN_RESPONSE_HEADERS:
                        continue
                    if low == "content-security-policy":
                        continue
                    if low == "location":
                        self.send_header("Location", rewrite_location(value))
                    elif low == "set-cookie":
                        self.send_header("Set-Cookie", sanitize_cookie(value))
                    elif low.startswith("access-control-allow-"):
                        continue
                    else:
                        self.send_header(key, value)

                upstream_csps = [v for k, v in raw_headers if k.lower() == "content-security-policy"]
                if upstream_csps:
                    saw_csp = True
                    for csp_val in upstream_csps:
                        self.send_header("Content-Security-Policy", rewrite_csp(csp_val, frame_ancestors))
                if not saw_csp and "text/html" in upstream_content_type.lower():
                    self.send_header("Content-Security-Policy", f"frame-ancestors {frame_ancestors}")

                self._apply_cors_headers()

                if self.command == "HEAD":
                    if upstream_content_length is not None:
                        self.send_header("Content-Length", upstream_content_length)
                elif upstream_status not in (204, 304) and not (100 <= upstream_status < 200):
                    self.send_header("Content-Length", str(len(body)))

                self.send_header("Connection", "close")
                self.end_headers()
                if not has_no_body and body:
                    self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

            elapsed_ms = int((time.monotonic() - started) * 1000)
            self.log_message("%s %s -> %d (%dms)", self.command, clean_path, upstream_status, elapsed_ms)

        do_GET = _handle_request
        do_HEAD = _handle_request
        do_POST = _handle_request
        do_PUT = _handle_request
        do_PATCH = _handle_request
        do_DELETE = _handle_request
        do_OPTIONS = _handle_request

    return WorkbenchProxyHandler


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Local reverse proxy for Query Workbench iframe embedding.")
    parser.add_argument("--host", default=os.getenv("WORKBENCH_PROXY_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("WORKBENCH_PROXY_PORT", "8001")))
    parser.add_argument("--timeout", type=float, default=float(os.getenv("WORKBENCH_PROXY_TIMEOUT", "90")))
    parser.add_argument(
        "--frame-ancestors",
        default=os.getenv("WORKBENCH_FRAME_ANCESTORS", DEFAULT_FRAME_ANCESTORS),
    )
    parser.add_argument(
        "--allow-origin",
        action="append",
        dest="allow_origins",
        default=None,
        help="Additional CORS origin allowed for /api/* probes (repeatable).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.host not in ("127.0.0.1", "localhost"):
        sys.stderr.write(
            f"[proxy] Warning: binding to {args.host}. Keep this local dev proxy on 127.0.0.1.\n"
        )

    cors_origins = set(DEFAULT_CORS_ORIGINS)
    if args.allow_origins:
        cors_origins.update(o.strip() for o in args.allow_origins if o.strip())

    ssl_context = ssl.create_default_context()
    handler_cls = make_handler_class(
        timeout=args.timeout,
        frame_ancestors=args.frame_ancestors,
        cors_origins=cors_origins,
        ssl_context=ssl_context,
    )

    server = ThreadingHTTPServer((args.host, args.port), handler_cls)
    server.daemon_threads = True

    print(f"Query Workbench local proxy listening on http://{args.host}:{args.port}")
    print(f"Upstream locked to: {UPSTREAM_ORIGIN} (timeout: {args.timeout}s)")
    print(f"CSP frame-ancestors: {args.frame_ancestors}")
    print("Press Ctrl+C to stop.")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping proxy...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())