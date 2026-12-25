#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""住芒回源代理（腾讯云 SCF / 本地均可用，零第三方依赖）。

## 为什么需要它（2026-12-25）

住芒 WAF 拦截了 Cloudflare Workers 的出站 IP：同一枚 token，本机直连
`union.zhumanggroup.com/api/rent/scan-code` 返回 200，经 CF Worker 转发却返回
405。CF 免费版无法指定出口 IP，所以需要一个**非 Cloudflare 出口**的跳板：
本代理部署在腾讯云 SCF（或任意国内 Python 环境），Worker 把请求交给它，
由它代为打住芒 —— 住芒看到的出口 IP 是云函数的，不是 Cloudflare 的。

## 腾讯云 SCF 部署（约 3 分钟）

1. 腾讯云控制台 → 云函数 SCF → 新建函数 → Python 3.9 / 3.11 → 「从头开始」
2. 执行方法填 `main_handler`，把本文件全文贴进 `index.py`
3. 环境变量加 `PROXY_KEY` = 一串随机密钥（例如 32 位字母数字）
4. 开通「HTTP 访问服务」（函数 URL），拿到形如
   `https://xxxx.service.tcloudbase.com` 或 API 网关的 https 地址
5. 先自检：`curl -H "x-proxy-key: <KEY>" "<URL>/health"` 应返回 `{"ok":true,...}`
6. 把 URL 和 KEY 分别填进 Cloudflare Worker 的 `UPSTREAM_PROXY` /
   `UPSTREAM_PROXY_KEY` 密钥，重新部署 Worker 即切流；清空这两个密钥即切回直连。

## 安全边界

- 只放行住芒的两个只读查询路径，其余一律 404 —— 不是开放代理；
- 必须带 `x-proxy-key` 与 `PROXY_KEY` 一致，否则 403；
- 不透传调用方任意 Host，上游地址写死；
- 日志不打印 token 和 body。

## 本地模式（调试用）

    python tools/upstream_proxy.py --local --port 8787
    PROXY_KEY=xxx python tools/upstream_proxy.py --local
"""

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

UPSTREAM = "https://union.zhumanggroup.com"
ALLOWED_PATHS = frozenset({"/api/rent/scan-code", "/api/shop/info"})
PASS_HEADERS = (
    "content-type", "sd-version", "sd-env", "app-source",
    "zm-origin", "authorization", "user-agent",
)
PROXY_KEY = os.environ.get("PROXY_KEY", "").strip()
TIMEOUT = 9
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _lower_headers(headers):
    out = {}
    for k, v in (headers or {}).items():
        if isinstance(k, str) and isinstance(v, (str, bytes)):
            out[k.lower()] = v.decode("latin-1") if isinstance(v, bytes) else v
    return out


def _resp(status, body, content_type="application/json; charset=utf-8"):
    if not isinstance(body, str):
        body = json.dumps(body, ensure_ascii=False)
    return {
        "statusCode": status,
        "headers": {
            "content-type": content_type,
            "cache-control": "no-store",
            "access-control-allow-origin": "*",
        },
        "body": body,
        "isBase64Encoded": False,
    }


def _upstream(path, method, headers, body):
    """透传住芒请求，原样带回状态码与响应体。"""
    req = urllib.request.Request(UPSTREAM + path, data=body or None, method=method)
    for k in PASS_HEADERS:
        if k in headers:
            req.add_header(k, headers[k])
    if "user-agent" not in headers:
        req.add_header("user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36")
    try:
        with OPENER.open(req, timeout=TIMEOUT) as r:
            return r.status, r.read(), r.headers.get("content-type") or "application/json"
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers.get("content-type") or "application/json"
    except Exception as e:
        return 502, json.dumps({"ok": False, "error": "upstream_" + type(e).__name__}).encode(), "application/json"


def handle(method, path, headers, body):
    """核心分发；SCF 与本地 HTTP 共用这一份逻辑。"""
    method = (method or "").upper()
    path = urllib.parse.urlparse(path or "/").path

    if path == "/health":
        return _resp(200, {"ok": True, "ts": int(time.time()), "upstream": UPSTREAM,
                           "key_set": bool(PROXY_KEY), "paths": sorted(ALLOWED_PATHS)})

    if PROXY_KEY and headers.get("x-proxy-key") != PROXY_KEY:
        return _resp(403, {"ok": False, "error": "bad_proxy_key"})
    # SCF 的 HTTP 访问服务可能给 path 加触发前缀（如 /proxy/api/rent/scan-code），
    # 按后缀认白名单，既兼容前缀又不会放行别的路径。
    matched = next((p for p in ALLOWED_PATHS if path == p or path.endswith(p)), None)
    if method != "POST" or not matched:
        return _resp(404, {"ok": False, "error": "not_found"})

    status, raw, ctype = _upstream(matched, method, headers, body)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return _resp(status, base64.b64encode(raw).decode("ascii"), "application/octet-stream")
    return _resp(status, text, ctype)


def main_handler(event, context):
    """腾讯云 SCF 入口（HTTP 访问服务 / API 网关触发）。"""
    headers = _lower_headers(event.get("headers"))
    body = event.get("body") or b""
    if event.get("isBase64Encoded"):
        body = base64.b64decode(body)
    elif isinstance(body, str):
        body = body.encode("utf-8")
    return handle(event.get("httpMethod") or event.get("requestContext", {}).get("httpMethod"),
                  event.get("path") or event.get("requestContext", {}).get("path") or "/",
                  headers, body)


def _local_server(port):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _do(self):
            n = int(self.headers.get("content-length") or 0)
            body = self.rfile.read(n) if n > 0 else b""
            res = handle(self.command, self.path, _lower_headers(self.headers), body)
            raw = res["body"].encode("utf-8")
            self.send_response(res["statusCode"])
            for k, v in res["headers"].items():
                self.send_header(k, v)
            self.send_header("content-length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        do_GET = do_POST = _do

        def log_message(self, fmt, *args):
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    print("本地代理已启动：http://127.0.0.1:%d  key_set=%s" % (port, bool(PROXY_KEY)))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    port = 8787
    if "--local" in sys.argv or "--port" in sys.argv:
        if "--port" in sys.argv:
            port = int(sys.argv[sys.argv.index("--port") + 1])
        _local_server(port)
    else:
        # 不带参数直接运行 = 打印自检说明，防止误当成 SCF 入口
        print(__doc__)
