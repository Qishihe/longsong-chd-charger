#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从站点设备清单生成快照 Worker 的分区表（snapshot-worker/partitions.mjs）。

    生成：python tools/gen_snapshot_partitions.py
    校验：python tools/gen_snapshot_partitions.py --check   （CI / 守门用，不一致时退出码 1）

为什么要生成：分区表里的 `ids` 是「哪台桩归哪个区」的唯一副本，而真源在
`chd-charge/index.html` 的 `DEFAULT_DEVICES`。两份手抄的清单迟早会漂 ——
一旦漂了，症状是**静默的**：快照少了一台桩，占用率的分母变小，页面照样
显示"正常"，只有把两边的台数逐个比才看得出来。

⚠️ 分区**顺序**就是 cron 的分钟偏移顺序（config.mjs 的 AREA_CRON_MINUTES
   按下标对应），所以 AREA_ORDER 不能随手调整。
"""
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'chd-charge', 'index.html')
OUT = os.path.join(ROOT, 'snapshot-worker', 'partitions.mjs')

# location → (key, 展示名)。键是英文短名：它出现在 /api/stats 的 JSON 字段
# 和前端 RV_AREAS 里，**改名等于改接口**，不要动已有的四个。
AREA_ORDER = [
    ('渭水-朝晖体育场南', 'chaohui', '朝晖体育场南'),
    ('渭水-北门', 'beimen', '北门'),
    ('渭水-20号楼', 'b20', '20号楼'),
    ('渭水-物业服务中心', 'wuye', '物业服务中心'),
    ('渭水-住宅', 'zhu', '住宅'),
    # 2026-11-02 v2.72 登记、2026-11-03 v2.76 正式进统计：本部北院的停车场
    # （57 台，B1-01~B7-09）。⚠️ 它排在最后 = 前端 RV_AREAS 的第 6 档。
    # 顺序本身已不再决定 cron 偏移（v2.65 起按 key 取组），但仍按台数从大到小
    # 排，便于人工核对。
    ('北院-体育馆北停车场', 'beiyuan', '体育馆北停车场'),
    # 2026-11-03 v2.79 雁塔校区的水院（3 台，Y-01~Y-03）。
    # ⚠️ 键叫 `shuiyuan` 而不是 `yanta`：`yanta` 是**校区** id（前端 CAMPUSES），
    #    分区键是 /api/stats 里 `areas` 的字段名，两者同名会让「按校区找分区」
    #    和「按分区找校区」混成一件事（回顾那边有 `RV_CAMPUS_AREA` 专门做映射）。
    # ⚠️ 它排最后 = 前端 RV_AREAS 的第 7 档；cron 排班见 config.mjs 的
    #    AREA_CRON_GROUPS（它跟北院同一跳，60 台，70 台那条线还没到）。
    ('雁塔-水利与环境学院', 'shuiyuan', '水利与环境学院'),
    # 2026-11-05 v2.98 雁塔校区第二个场地「图书馆」（8 台，T-01~T-08）。
    # ⚠️ 键叫 tushuguan：前端 RV_AREAS、快照站 /api/stats 的字段名都是它。
    # ⚠️ 排最后 = 前端 RV_AREAS 第 8 档；yanta 从单成员校区变成双成员校区，
    #    一周回顾会改走「多成员加权重算」分支（单成员别名那条不再适用）。
    # ⚠️ cron 排班：四跳里 :01 原本只有北门一个区，这 8 台就补在那一跳
    #    （37 + 8 = 45 台 / 4 批，仍在一跳 ≤2 区且 ≤70 台之内），见 config.mjs。
    ('雁塔-图书馆', 'tushuguan', '图书馆'),
    # 2026-11-05 v2.99 雁塔校区第三、四处场地（产品方标注截图里的两个灰框）。
    # ⚠️ 键 w5 / park 与前端 RV_AREAS、MAP_ORDER 的 id 逐字一致。
    # ⚠️ 排最后 = RV_AREAS 第 9 / 10 档；yanta 变成 4 成员校区。
    # ⚠️ 四跳 cron 到这里彻底满了（每跳两个区），本版起把 wrangler.toml 的
    #    5 条 cron 收成一条 `* * * * *` 主时钟 + config.mjs 里 5 组排班表，
    #    这两个新区单独占第 5 组（12 + 3 = 15 台 / 2 批）。
    ('雁塔-5号学生公寓南部', 'w5', '5号学生公寓南部'),
    ('雁塔-停车场出口', 'park', '停车场出口'),
    # 2026-11-21 v3.30 本部南院 4 个分区（29 台，N/M/L/K）。
    # 🔴 本版**先不进快照分区**，见 NO_SNAPSHOT 的说明 —— 5 个槽位已满，
    #    14 个区装不进「一跳 ≤2 区」的 10 个坑。网页走 /api/pile 实时查，
    #    不受影响；受影响的只有 `/api/snap`（第三方接入）与一周回顾。
    #    ⚠️ 键 n3w/n3e/n7/ndoor 与前端 RV_AREAS、MAP_ORDER 的 id 要逐字一致，
    #       将来接快照时不用再改一遍。
    # 2026-11-22 v3.41：原「3号楼南」(n3w) + 「3号楼东」(n3e) 合并成一个分区
    #   「3号楼东南」(n3se)，12 台、两套编号（南 S-01~06、东 E-01~06）。
    #   ⚠️ 键 n3se 与前端 RV_AREAS、MAP_ORDER 的 id 逐字一致，改名要三处同改。
    ('南院-3号楼东南', 'n3se', '3号楼东南'),
    ('南院-二区7号楼', 'n7', '二区7号楼'),
    # 2026-11-29 v3.47：7号楼补的 14 台（L-10~L-23 → M-01~M-14）独立成三区。
    # ⚠️ 键 n7b 与前端 RV_AREAS / MAP_ORDER 的 id 逐字一致。
    ('南院-三区7号楼', 'n7b', '三区7号楼'),
    # 2026-11-29 v3.46：新增「南院-9号楼」12 台（J-01~J-12，4 列各 3 台）。
    # ⚠️ 键 n9 与前端 RV_AREAS、MAP_ORDER 的 id 逐字一致。
    ('南院-9号楼', 'n9', '9号楼'),
    ('南院-东门', 'ndoor', '东门'),
    # 2026-11-21 v3.34 渭水「公路学院南」24 台（G-01~G-24，一排 24 台）。
    # 🔴 这批桩**平台上还查不到**，暂时放进 NO_SNAPSHOT：真去扫会白得 24 个
    #    「平台没响应」，把覆盖率分母打坏。键 gonglunan 与前端地图页签 id 一致。
    ('渭水-公路学院南', 'gonglunan', '公路学院南'),
    # 2026-11-24 v3.44 渭水「鸿远1区」24 台（H-01~H-16 + Y-01~Y-08，平台上能查）。
    ('渭水-鸿远1区', 'hongyuan1', '鸿远1区'),
    # 2026-12-06 v3.47 小寨校区首批 17 台（源：《本部西院充电桩地图与二维码》PDF）。
    # 三处场地各一档，键名与前端 RV_AREAS、MAP_ORDER 的 id 逐字一致：
    #   · 食堂北   xzb  3 台 B1~B3（自西向东）
    #   · 食堂西北 xza  9 台 A1~A9（自东向西）
    #   · 南门北   xzc  5 台 C1~C5（自北向南）
    # ⚠️ 小寨从「0 台、只有一块死框全图」变成 3 成员校区，前端会多一格「小寨」回顾。
    ('小寨-学生食堂北', 'xzb', '学生食堂北'),
    ('小寨-学生食堂西北', 'xza', '学生食堂西北'),
    ('小寨-南门北', 'xzc', '南门北'),
]

# 「登记在册、但这一版**还不进快照分区**」的 location。
#
# 为什么要有这么一张表：免费版**一个账号**只有 5 条 cron trigger，而 4 跳分区
# + 1 跳统计早就用满了（见 snapshot-worker/config.mjs 里 AREA_CRON_GROUPS 那段）。
# 加一个区不能靠「再开一条 cron」，只能靠**重排已有 4 跳的分组配平**。
# 🔴 2026-11-05 v2.99 起已收成一条 `* * * * *` 主时钟 + 代码内 5 组排班，
#    cron 条数不再是约束；加区只需往 AREA_CRON_GROUPS 末尾加一组（一跳 ≤2 区
#    且 ≤70 台），并同步 wrangler.toml 的主时钟与 selftest 断言。
#
# 🔴 2026-11-03 已清空：北院 57 台**已接入**一周回顾。做法不是加 cron，而是
#    把「住宅」从 :03 挪到 :00 与朝晖同跳、:02 收下物业，空出 :03 给北院独占
#    （实测北院 5 批 5.3 秒，18 秒扫描预算还剩 12.6 秒）。
#    详见 config.mjs 的 AREA_CRON_GROUPS。
#
# ⚠️ 这张表**留着别删**：它还是「先上页面、暂不进统计」的开关，新加的区
#    若一时排不开，可以先用它挡一下，避免 partitions 里有区却没排 cron
#    （那种情况的症状是统计每小时都缺这一区，覆盖率被打成 5/7，比不收录更糟）。
NO_SNAPSHOT = {
    # v3.45：公路学院南已实测平台可查，移出 NO_SNAPSHOT，接进快照与一周回顾。
}
# 2026-11-21 v3.33：本部南院 4 个区（29 台）已接入快照，这里曾随之清空 ——
#   扩槽（5 → 7）+ AREA_CRON_GROUPS 末尾补两组 + MIN_INTERVAL_MIN 5 → 7
#   是同一次改动，缺一处就会出现「有区没排班」或「同槽重复扫」。
#   ⚠️ 这张表本身留着：新加的区若一时排不开，仍可先用它挡一下。

SUBREQUEST_LIMIT = 50

DEV_RE = re.compile(r"\{\s*id:\s*'([^']+)'([^}]*)\}")


def parse_device_records():
    """读 DEFAULT_DEVICES，返回完整记录。

    除了分区表要的 (id, location, src)，这里也带上 code/name/portCount ——
    `gen_catalog.py` 要拿它们生成对外目录。两个生成器共用同一份解析，
    避免「同一条清单被两处各读一遍、然后各自漂」。

    返回 [{id, code, name, location, src, portCount}]；`src` 缺省 'zm'（住芒）。
    """
    src = io.open(INDEX, encoding='utf-8', newline='').read()
    m = re.search(r'const DEFAULT_DEVICES = \[(.*?)\n\s*\];', src, re.S)
    if not m:
        sys.exit('找不到 DEFAULT_DEVICES（index.html 结构变了？）')
    out = []
    for dm in DEV_RE.finditer(m.group(1)):
        dev_id, rest = dm.group(1), dm.group(2)
        loc = re.search(r"location:\s*'([^']+)'", rest)
        if not loc:
            sys.exit('设备 %s 没有 location' % dev_id)
        code = re.search(r"code:\s*'([^']+)'", rest)
        name = re.search(r"name:\s*'([^']+)'", rest)
        s = re.search(r"src:\s*'([^']+)'", rest)
        pc = re.search(r'portCount:\s*(\d+)', rest)
        out.append({
            'id': dev_id,
            'code': code.group(1) if code else '',
            'name': name.group(1) if name else '',
            'location': loc.group(1),
            'src': s.group(1) if s else 'zm',
            'portCount': int(pc.group(1)) if pc else None,
        })
    return out


def parse_devices():
    """读 DEFAULT_DEVICES，返回 [(id, location, src)]。"""
    return [(d['id'], d['location'], d['src']) for d in parse_device_records()]


def build():
    devices = parse_devices()
    known = {loc for loc, _, _ in AREA_ORDER}
    for dev_id, loc, _ in devices:
        if loc not in known:
            sys.exit('设备 %s 的分区「%s」没有登记在 AREA_ORDER 里' % (dev_id, loc))

    areas = []
    for loc, key, name in AREA_ORDER:
        # 登记了但这一版不进快照分区的（北院 57 台）—— 跳过，别让它进 partitions.mjs。
        # ⚠️ 跳过时**不校验有没有设备**：那个校验是给「分区有桩、但漏排了快照」用的，
        #    这里本来就是故意不排。
        if loc in NO_SNAPSHOT:
            continue
        rows = [(i, s) for i, l, s in devices if l == loc]
        if not rows:
            sys.exit('分区「%s」一台设备都没有 —— 要么清单删了，要么 AREA_ORDER 写错了' % loc)
        srcs = {s for _, s in rows}
        if len(srcs) > 1:
            # 一个分区只能走一个数据源：/api/pile 一次只认一个 src，
            # 混着放会让其中一半的 id 打到错的平台、整批报错。
            sys.exit('分区「%s」里混了两个数据源 %s，请拆成两个分区' % (loc, sorted(srcs)))
        one = {'key': key, 'name': name, 'location': loc}
        src = srcs.pop()
        if src != 'zm':
            one['src'] = src
        one['ids'] = [i for i, _ in rows]
        one['count'] = len(one['ids'])
        areas.append(one)

    return {
        # 2026-11-22 v3.41：1 → 2 —— 分区键集合变了（n3w + n3e 合并成 n3se）。
        # 第三方按 `areas[].key` 取数，键没了就该知道契约变过，不能静默当成"这台机器没数据"。
        'schema': 2,
        'source': 'chd-charge/index.html#DEFAULT_DEVICES',
        'generator': 'tools/gen_snapshot_partitions.py',
        'total': sum(a['count'] for a in areas),
        'subrequestLimit': SUBREQUEST_LIMIT,
        'areas': areas,
    }


HEADER = """/**
 * 自动生成，请勿手改。
 * 真源：campus-pile-kit/chd-charge/index.html 的 DEFAULT_DEVICES
 * 重新生成：python tools/gen_snapshot_partitions.py
 * 一致性校验：python tools/gen_snapshot_partitions.py --check
 *
 * ⚠️ `areas` 的**顺序不代表 cron 排班** —— v2.65 起按 key 取组，见 config.mjs
 *    的 AREA_CRON_GROUPS（一张「哪一跳刷哪几个区」的表）。这里只按台数大到小排。
 * ⚠️ 分区里的 `src` 缺省表示住芒；写了 `lvcc` 表示这批桩在驴充充平台，
 *    扫它们时 /api/pile 要带 `src: 'lvcc'`（不需要凭证）。
 */
"""


def render(data):
    body = json.dumps(data, ensure_ascii=False, indent=2)
    return HEADER + 'export const PARTITIONS = ' + body + ';\n'


def build_inject_dir():
    """生成可部署的 Worker 副本：把 partitions.mjs 里的占位符换成真号。

    仓库里的 partitions.mjs 是 `PILE0001` 这类占位符（真值在 private/ 清单），
    直接 `wrangler deploy` 会拿一串假号去打平台 —— 每台都「平台没响应」，
    而且 cron 静默失败没人发现。所以部署走这条：

        python tools/gen_snapshot_partitions.py --inject
        cd snapshot-worker/.deploy && wrangler deploy

    `.deploy/` 在 .gitignore 里，含真号，**绝不能提交**。
    """
    import shutil
    import inject_private

    src = os.path.join(ROOT, 'snapshot-worker')
    dest = os.path.join(src, '.deploy')
    if os.path.exists(dest):
        shutil.rmtree(dest)
    shutil.copytree(src, dest, ignore=shutil.ignore_patterns(
        '.deploy', 'node_modules', '.wrangler', '*.log', '.DS_Store'))

    # 先按源码重算一遍，保证 .deploy/partitions.mjs 与 DEFAULT_DEVICES 同源
    data = build()
    io.open(os.path.join(dest, 'partitions.mjs'), 'w',
            encoding='utf-8', newline='\n').write(render(data))

    stats = inject_private.inject_dir(dest)
    left = inject_private.verify_dir(dest)
    print('已生成 %s（%d 个文件、%d 处编号）'
          % (os.path.relpath(dest, ROOT), stats['files'], stats['ids']))
    if left:
        print('[X] 注入后仍有问题：')
        for x in left:
            print('   ', x)
        return 1
    print('下一步：cd %s && wrangler deploy' % os.path.relpath(dest, ROOT))
    return 0


def main():
    if '--inject' in sys.argv:
        return build_inject_dir()
    text = render(build())
    if '--check' in sys.argv:
        try:
            old = io.open(OUT, encoding='utf-8', newline='').read()
        except OSError:
            sys.exit('partitions.mjs 还不存在，先跑一次生成')
        if old.replace('\r\n', '\n') == text.replace('\r\n', '\n'):
            print('[OK] partitions.mjs 与 DEFAULT_DEVICES 一致')
            return
        data = build()
        print('[X] partitions.mjs 与 DEFAULT_DEVICES 已经漂了：')
        try:
            cur = json.loads(re.search(r'export const PARTITIONS = (\{.*\});', old, re.S).group(1))
        except Exception:
            sys.exit('    现有文件解析失败，直接重新生成吧')
        for a in data['areas']:
            got = next((x for x in cur.get('areas', []) if x.get('key') == a['key']), None)
            if not got:
                print('    + 缺分区 %s（%d 台）' % (a['key'], a['count']))
                continue
            if got.get('ids') != a['ids']:
                print('    ~ 分区 %s 的 id 列表不一致（现在 %d 台 / 应为 %d 台）'
                      % (a['key'], len(got.get('ids') or []), a['count']))
        if cur.get('total') != data['total']:
            print('    ~ total %s → %s' % (cur.get('total'), data['total']))
        sys.exit(1)

    io.open(OUT, 'w', encoding='utf-8', newline='\n').write(text)
    data = build()
    print('已生成 %s：%d 个分区 / %d 台（%s）' % (
        os.path.relpath(OUT, ROOT), len(data['areas']), data['total'],
        '、'.join('%s=%d' % (a['key'], a['count']) for a in data['areas'])))


if __name__ == '__main__':
    main()
