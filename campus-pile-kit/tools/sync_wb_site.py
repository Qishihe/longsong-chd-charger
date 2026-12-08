#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 dist-cloudflare 同步到 WB 应用容器（wb-app-site/public）。

    python tools/sync_wb_site.py            # 同步
    python tools/sync_wb_site.py --check    # 只比对，不写

为什么需要这一步：2026-11-23 起 WB 应用不再反代 pages.dev，而是**自己带一份静态**
（见 wb-app-site/server.js 顶部注释）。好处是静态从容器出、不再跨境回源；代价是
每次发版多一步同步 —— 漏了就靠容器里的版本守卫兜底（发现 version.json 不一致会
整体切回全透传，用户看到的是新版但慢一点，不会看到旧版）。

🔴 必须排除 `_worker.js` / `_headers` / `_routes.json`：这三个是 Pages 的构建期文件，
放到容器里就成了可以 GET 到的静态资源，`_worker.js` 会直接泄露全部后端源码。
"""
import argparse
import filecmp
import json
import shutil
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parent.parent
DIST = KIT / "dist-cloudflare"
TARGET = KIT.parent / "wb-app-site" / "public"
SKIP = {"_worker.js", "_headers", "_routes.json"}


def collect(root: Path):
    out = {}
    for f in sorted(root.rglob("*")):
        if not f.is_file():
            continue
        rel = f.relative_to(root).as_posix()
        if rel in SKIP:
            continue
        out[rel] = f
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description="同步静态到 WB 应用容器")
    ap.add_argument("--check", action="store_true", help="只比对，不写文件")
    args = ap.parse_args(argv)

    if not DIST.exists():
        print(f"x 找不到 {DIST}，先跑 tools/make_cloudflare.py", file=sys.stderr)
        return 2
    ver_file = DIST / "version.json"
    if not ver_file.exists():
        print("x dist 缺 version.json（WB 容器靠它做版本守卫）", file=sys.stderr)
        return 3
    ver = json.loads(ver_file.read_text(encoding="utf-8"))
    print(f"来源版本：v{ver.get('v')} / {ver.get('shell')}（{ver.get('built')}）")

    src = collect(DIST)
    if args.check:
        dst = collect(TARGET) if TARGET.exists() else {}
        same = [k for k in src if k in dst and filecmp.cmp(src[k], dst[k], shallow=False)]
        diff = [k for k in src if k not in dst or k not in same]
        extra = [k for k in dst if k not in src]
        print(f"一致 {len(same)} / 需更新 {len(diff)} / 多余 {len(extra)}")
        for k in diff[:10]:
            print(f"  ≠ {k}")
        for k in extra[:10]:
            print(f"  + {k}（目标有、来源没有）")
        return 0 if not diff and not extra else 1

    if TARGET.exists():
        shutil.rmtree(TARGET)
    for rel, f in src.items():
        dest = TARGET / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dest)

    total = sum(f.stat().st_size for f in TARGET.rglob("*") if f.is_file())
    print(f"已同步 {len(src)} 个文件 / {total:,} B → {TARGET}")
    print("下一步：重新发布 WB 应用（目录 wb-app-site），startCmd 带 pkill")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
