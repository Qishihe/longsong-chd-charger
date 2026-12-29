/* 只负责两件事：
   1. 让页面在断网时不至于白屏（壳走缓存）
   2. 让 Android 认定这是一个可安装的应用（有 fetch 处理器是硬条件）
   空位数据一律不缓存 —— 缓存空位等于骗人。
   云端的同步请求同样不能碰：那是同一域名下的接口，一旦被缓存优先命中，
   手机就会永远读到第一份密文，电脑换了凭证它也换不掉。 */

/* ⚠️ 改了预缓存逻辑就必须**同时把这个版本号 +1** ——
   Service Worker 只有「脚本字节变了」才会重新 install；
   只改 install 里的逻辑、不动这个名字，**已装用户的旧壳不会重来一遍** ✗
   v88 → v89（2026-10-22：SHELL 补 map-data.js + addAll 改逐条 add）
   v90 → v91（2026-10-22：fetch 里排除 /api/**，否则凭证信箱会被缓存钉死）
   v306 → v307（2026-12-29 v3.52：修首次打开回放几天前快照，仅换壳）
   v305 → v306（2026-12-29 v3.52：多条公告并存依次弹出，仅换壳）
   v304 → v305（2026-12-29 v3.52：公告关闭按钮黑色焦点圈修复，仅换壳）
   v303 → v304（2026-12-29 v3.52：更新公告按每十个合并归档，仅换壳）
   v302 → v303（2026-12-29 v3.52：公告提速 + 历史公告与撤回，SHELL 的 map-data.js?v=195 同步）
   v301 → v302（2026-12-29 v3.51：弹窗公告上线，页面与 SHELL 的 map-data.js?v=192 同步）
   v296 → v297（2026-12-08 v3.50：/api/snap 开一个**极窄**的口子做 SWR ——
                  只认 `?area=<区>` 的 GET、排除 refresh=1、只存 ok 且 areas 为数组的完整响应。
                  60 秒内纯回放（零请求）、5 分钟内 stale-while-revalidate、
                  超过 5 分钟退回网络优先。**不碰 /api/cred 与 /api/pile** ✗）
   v91 → v92（2026-10-23：两版都上了首屏预渲染 + 刷新按钮不再禁用，HTML 变了要换壳）
   v99 → v100（v2.10：Worker 并发池）
   v100 → v101（2026-10-25：SHELL 里的 map-data.js 从旧版本号跟到 `?v=164`
                  —— 页面已经升到 164，壳还钉在 163，**Cache API 按完整 URL 匹配**
                  → 断网时那份 map-data.js 命中不了，等于没预缓存 ✗
                  ⚠️ 以后改任何 `?v=` 都要回来搜一遍这个文件）
   v101 → v102（2026-10-25 v2.26：首页删掉「正在充电」「全站实时空闲」两块 DOM，
                  导航走网络优先本可自愈，但离线兜底那份壳还是旧结构 —— 换壳保证一致）
   v102 → v103（2026-10-25 v2.27：副标题「手机直连…」换成「致谢 & 贡献名单」弹窗入口）
   v103 → v104（2026-10-25 v2.16/v2.28：`credBoxAvailable()` 去掉 cloudSupport 短路 ——
                  老域名退回 109 台直连会被平台限流打穿，离线壳里存的是旧逻辑）
   v104 → v105（2026-10-25 v2.17/v2.29：刷新取数改回浏览器直连平台
                  （`PILE_DIRECT_ONLY`），离线的壳必须跟着换）
   v105 → v106（2026-10-25 v2.18/v2.29：内测同步正式版 —— 正式版也加了
                  「致谢 & 贡献名单」弹窗，离线壳里的 index.html 还是旧结构）
   v106 → v107（2026-10-25 v2.19/v2.30：致谢名单「元气少女李方朵」→「元气少女」，
                  两版文案都改了，离线壳里的那份还是旧名字）
   v107 → v108（2026-10-25 v2.20/v2.31：新增「使用说明」弹窗 + 赞助码图片，
                  SHELL 补 ./sponsor-qr.png —— 不加的话断网点开说明会裂图）
   v108 → v109（2026-10-25 v2.21/v2.32：致谢名单「卷不动根本卷不动」→「ditto」，
                  赞助说明去掉「掏钱」并标注支付宝收款码 —— index.html 内容变了，
                  不换壳的话老用户的离线副本还是旧文案）
   v109 → v110（2026-10-25 v2.22/v2.33：下掉「一周数据」入口按钮，
                  按钮区改成「地图 / 使用说明 / 设置」—— DOM 变了必须换壳）
   v110 → v111（2026-10-27 v2.23/v2.34：凭证不再写 localStorage，改成内存变量 +
                  首个会话标记 `cpk.had`；`credBoxPull` 的「要不要重新解」判断跟着改了）
   v111 → v112（2026-10-27 v2.24/v2.35：**凭证不再下发给浏览器** —— `/api/cred` 只回
                  `{updatedAt, expiresAt}`，解密和转发搬到 Worker，取数一律走 `/api/pile`。
                  这次是协议级的改动：旧壳里的页面会去读已经不存在的 `data` 字段，
                  表现是「信箱内容损坏」+ 永远不显示桩 —— 必须换壳把页面一起推下去）
   v112 → v113（2026-10-27 v2.25/v2.36：删掉写死在页面里的 `BUILTIN_SYNC_KEY`，
                  同步链路改成「没填密钥就不启用」。页面从此不持有任何解密钥匙 ——
                  原来那把钥匙公开在 HTML 里，等于锁和钥匙一起挂门口）
   v113 → v114（2026-10-29 v2.26/v2.37：开屏提速 —— ① 云服务 SDK 加 defer；
                  ② 首屏骨架卡写进 HTML；③ `seedFirstPaint()` 不再等凭证。
                  两版 HTML 都变了，老用户的离线壳必须换，否则断网时还是旧结构）
   v114 → v115（2026-10-29 v2.27/v2.38：手动刷新放宽到 60 秒 —— 前端加
                  MIN_MANUAL_GAP_MS 闸，Worker 的 PILE_FRESH_MIN 90→60、
                  回源预算 240→160）
   v115 → v116（2026-10-29 v2.28/v2.39：自动刷新 10 分钟 → 60 分钟；
                  抖动 ±60s → ±3min；「切回前台补刷」独立成
                  FOREGROUND_STALE_MS=10min，不再跟着自动刷新一起变成 1 小时）
   v116 → v117（2026-10-29 v2.40：新增「一周回顾」弹窗（头部第四颗按钮，读 /api/stats）。
                  HTML 结构变了 → 必须换壳，否则老用户的离线副本里没有 review-dialog，
                  点按钮会啥也不发生（showModal on null））
   v117 → v118（2026-10-29 v2.30/v2.41：头部加「版本更新」铃铛与齿轮设置，
                  插座格子改成 4 列并写字、占用块加斜纹。两版 HTML 结构都变了
                  → 必须换壳，否则老用户的离线副本里没有 changelog-dialog，
                  点铃铛会什么都不发生）
   v118 → v119（2026-10-29 v2.31/v2.42：插座格子去掉斜纹，改纯色。
                  只动了 CSS，不换壳的话老用户会一直是「带斜纹」的旧副本）
   v119 → v120（2026-10-29 v2.32/v2.43：统计卡数值与标签同行、更新时间改具体时刻。
                  有 DOM 结构变化（`.stat-line` 包了一层），必须换壳）
   v120 → v121（2026-10-29 v2.33/v2.44：更新时间卡改上下居中（`.stat-stack`），
                  公告红点改比「内容指纹」而不是版本号。DOM 又变了 → 换壳）
   v121 → v122（2026-10-29 v2.34/v2.45：重复刷新的黄色横幅条改成底部 toast。
                  新增 `#toast` 节点，老副本里没有它 → 不换壳的话 showToast 静默失效）
   v122 → v123（2026-10-29 v2.35/v2.46：设置弹窗改成三个入口 + 展开面板。
                  `#password-dialog` 删了、`#admin-entry` 没了、多了 `.set-item` /
                  `#set-*-panel`，老副本点齿轮会是一个什么都不做的旧弹窗）
   v123 → v124（2026-10-29 v2.36/v2.47：设置弹窗排版放松（只改 CSS 间距、无 DOM 变化），
                  但 HTML 内联样式变了 → 不换壳老用户会继续看到挤在一起的那版）
   v124 → v125（2026-10-29 v2.37/v2.48：剩下的一次性提示也搬到 toast，
                  并把 toast 改成「弹窗开着就挂进 dialog」—— JS 变、HTML 变，换壳）
   v125 → v126（2026-10-29 v2.38：内测版整体退役，设置里那颗「查看最新测试版」
                  入口和它那行说明删掉。HTML 结构变了 → 换壳）
   v126 → v127（2026-10-29 v2.39：两句过时文案改准 —— 设置底部不再声称「凭证只存在
                  你自己的浏览器里」，指引改指「设备凭证」。顺带修好本文件：从 v123 那条
                  起每行末尾都多了一个注释结束符，注释被提前闭合、正文成了裸文本，
                  SW 一直是语法错误、**从没注册成功过** —— 之前几轮「换壳」其实都没生效）
   v127 → v128（2026-10-29 v2.40：公告精简体 —— 14 条压成 2 条区间条目，
                  删掉测试版/赞赏码这类只有维护者看得懂的条目。HTML 变了 → 换壳）
   v128 → v129（2026-10-29 v2.41：「一周回顾」的日期选择从一排 chip 改成标题旁的气泡
                  （#rv-day 删了、多了 #rv-day-btn/#rv-day-bubble），口径说明改多行 div。
                  DOM 结构变了 → 必须换壳，否则老副本里没有气泡节点）
   v129 → v130（2026-10-29 v2.42：「空闲插座」卡加 .stat--free，数字/标签/副标
                  整组横竖居中（原来是左对齐、贴左上角，和右边居中的更新时间卡
                  并排看着没对齐）。纯 CSS 改动，但 CSS 内联在 index.html 里、
                  index.html 是壳文件 → 仍要换壳）
   v130 → v131（2026-10-29 v2.43：默认排序改「当前空闲」；卡片右上角「空闲 N/4 / 已满」
                  药丸换成定位图标（`data-find` 不变，点击即原来右下角的「查找」），
                  右下角「查找」按钮删除、`.find-btn` / `.pill*` 样式一并清掉。
                  顺带修 `camera` 宽高 NaN：`AMAP_MAP` 没有 w/h，初始化时
                  `camera.w = curMap.w` 得到 undefined → 首次回落静态底图时
                  37 个车位圈 `r="NaN"`。DOM + CSS 都变了 → 换壳）
   v131 → v132（2026-10-29 v2.44：地图打开逻辑改「直接展示当前这块分布，不放大不平移」
                  —— 取消 mount 后的 700ms 飞入动画（applyCamera 一律 immediate）、
                  卡片定位图标不再飞到单桩特写（改 `highlightPile()` 只加描边高亮）。
                  index.html（CSS `.pile.hl` + openMapAt 重写）+ map-amap.js 都变了 → 换壳）
   v132 → v133（2026-10-30 v2.45：地图新增「校区胶囊 + 地址胶囊」两级切换 ——
                  `#map-head` 里多了 #map-campus-btn / #map-campus-bubble，下面那排地址
                  胶囊去掉「渭水-」前缀；四个地址从「两个在线 + 两张手绘图」统一成在线
                  分区视图，手绘图收进 STATIC_MAPS 只作兜底。DOM + JS 都变了 → 换壳）
   v133 → v134（2026-10-30 v2.46：补上漏掉的「20 号楼」地址胶囊 —— `map-data.js` 的 areas
                  里一直有 `渭水-20号楼`、24 台桩挂在上面，却从来没给它做胶囊，这 24 台
                  只能混在校区全图里找。同步删掉地址胶囊下方那条「空闲数 / 已满 / 离线」
                  图例（DOM + CSS 一起删），并把标题行与胶囊行合成一整块顶栏（去分隔线）。
                  DOM + CSS + JS 都变了 → 换壳）
   v134 → v135（2026-10-30 v2.47：首屏凭证引导卡 `#guide` 整块下线 ——
                  「先接上一次」那张卡连同它那段就地显隐的内联脚本、CSS、两颗按钮
                  绑定一起删掉；凭证入口彻底收敛到右上角设置 › 设备凭证。
                  开屏现在是「先把上一次的结果铺出来」（seedFirstPaint 无条件执行），
                  拿不到凭证也只是顶栏说一句，不再清空卡片。
                  DOM + CSS + JS 都变了 → 换壳）
   v135 → v136（2026-10-30 v2.48：列表上方地址筛选从 <select> 下拉改成一行
                  左右滑动的胶囊（#loc-pills / .loc-pill，事件委托在容器上），
                  显示文案去掉「渭水-」前缀；旧 <option> 里写死地址导致新分区
                  不出现的问题一并修掉。排序下拉保留、挪到最右边。
                  DOM + CSS + JS 都变了 → 换壳）
   v136 → v137（2026-10-30 v2.49：卡片标题去掉「渭水校区」前缀（仅显示层，名称数据
                  不动 —— mapForAddress 还要靠全名识别地址）；设置弹窗新增第四个入口
                  「显示方式」：勾选后一行摆两个充电桩（#cards.two-col，插座格字号/高度
                  缩一号），默认仍是一行一个。
                  DOM + CSS + JS 都变了 → 换壳）
   v137 → v138（2026-10-30 v2.50：设置主面板改**分组列表**（小节标题 + 圆角卡，
                  行 = 图标 + 名称 + 右值 + 箭头，照产品方样式图做的），点行进
                  **独立子弹窗**（dlg-cred / dlg-sync / dlg-view / dlg-admin，
                  主面板留在下面）—— 原地展开的手风琴（.set-item/.set-panel）
                  整组退役；四个子弹窗的 DOM/ID 与老面板逐字一致，绑定没动。
                  同时给所有 <dialog> 加 overscroll-behavior:contain +
                  body:has(dialog[open]) 锁页面滚动：弹窗里滑到头不再带动
                  底下的设备列表。
                  DOM + CSS + JS 都变了 → 换壳）
   v138 → v139（2026-10-30 v2.51：卡片地址行压成一行 —— loc 加 nowrap+ellipsis，
                 且放开 flex 子项 min-width（不放开省略号不生效）；显示层再去掉
                 「渭水-」前缀（与胶囊/标题口径一致）。DOM + CSS + JS 变 → 换壳）
   v139 → v140（2026-10-30 v2.52：设置 › 皮肤 —— 风格（杂志编辑 · 书页朱砂，
                 衬线标题/细线/单栏）× 材质（磨砂玻璃 · 雾紫晶光，半透明面板/
                 backdrop-blur/细亮边/@supports 实色兜底），挂 <html> 的
                 data-skin / data-mat；皮肤 CSS 块在暗色 media 之后以覆盖深浅色。
                 DOM + CSS + JS 都变了 → 换壳）
   v140 → v141（2026-10-30 v2.53：不同网络下的加载提速 —— head 挂高德
                 dns-prefetch、boot 空闲时 preconnect 预热高德连接（不带
                 crossorigin，maps 是 no-cors 脚本）、map-data.js 加
                 fetchpriority=low 让带宽让给首屏；SW 壳补上云同步 SDK
                 ./sdk/workbuddy-cloud.global.js（72KB 功能必需文件）。
                 SHELL 变 + 页面变 → 换壳） */
/* v141 → v142（2026-10-30 v2.54：刷新按钮不再显示「37/109」数字（按钮不被撑宽）；
   红绿语义色变量化并随皮肤/材质适配 —— 新增 --free-deep/--free-soft(-2)/--free-line/
   --busy-soft 衍生档，杂志=墨绿+朱砂、玻璃=冷调青绿+莓紫；JS 画的 marker/pin/cluster
   也改读 var()，换肤即全局变色。DOM + CSS + JS 都变了 → 换壳） */
/* v142 → v143（2026-10-30 v2.55：杂志风不再锁死单栏 —— 「显示方式」的
   一行一个/两个在所有风格下都可手动切换：删掉 data-skin="magazine" 下强制
   #cards.two-col 回单栏的整段 CSS，只保留两列时卡片 padding=14px 的纸面
   呼吸感；皮肤弹窗与设置里的说明文案同步。   CSS + 文案变 → 换壳） */
/* v143 → v144（2026-10-30 v2.56：皮肤扩到 4 风格 × 4 材质 + 新增中性材质。
   新增风格 forest（森林麦穗，暗底）/ moss（苔绿暖橙）/ pixel（奶油草绿像素游戏）；
   新增材质 clear（透明磨砂，不带配色、继承风格）/ peach（桃雾莓光）/ deepsea（深海冰晶，暗底）。
   同时把「辅助面」全部收成变量（--slot、--sk- 系、--pressed、--toast- 系、--warn- 系、
   --bad- 系、--err- 系、--load- 系、--done- 系、--input-bg、--on-free、--on-busy、
   --on-accent），暗色模式与暗底皮肤共用一套，暗色 @media 由逐条覆盖改成只改变量。
   DOM + CSS + JS 变 → 换壳） */
/* v144 → v145（2026-10-30 v2.57：刷新闸放宽 + 北门桩号去掉「北-」。
   新增 scopeStaleAge()：当前地址里有超过 1 分钟的旧记录时，手动刷新只等 20 秒
   （MIN_RETRY_GAP_MS），不再被 60 秒闸拦死；横幅文案同步。
   shortPileLabel() 去掉「北-」前缀并把 A01 补成 A-01。   index.html 变 → 换壳） */
/* v145 → v146（2026-10-30 v2.58：只补查没响应的那几台 + 一周回顾标题行。
   新增 refreshPlan()：手动刷新先算「这一轮该查谁」—— 失败的、从没查过的、
   超过 1 分钟的都算 need；need 只是范围内一部分时只补这几台（不进全量闸），
   need 等于全部才算全量刷新。补查最小间隔 MIN_PARTIAL_GAP_MS = 5000。
   卡片错误行新增 cardErrText()：给「平台没响应」补「· 重新查询」入口。
   #review-dialog 的标题行改两行网格，关闭按钮与标题同行。   index.html 变 → 换壳） */
/* v146 → v147（2026-10-30 v2.59：设置里新增「关于」。
   开发者与致谢 & 贡献名单整块从首页副标题搬进 #dlg-about（入口 = 设置 › 关于本站）；
   首页副标题那条 by长歌 与 #thanks-open 链接、以及 #thanks-dialog 一并删除。
   顺带把唤起 QQ 前「关掉宿主弹窗」改成 link.closest('dialog')，不再写死使用说明。
   DOM + CSS + JS 变 → 换壳） */
/* v148 → v149（2026-10-30 v2.60：刷新误判 + 首屏并行。
   ①「连续 5 台没响应就砍整轮」改成失败率判定（查够 10 台、失败占比 ≥70% 才提前结束），
     平台偶发抖动不再误杀整轮；② 首屏查询与 /api/cred 凭证同步并行，KEY_BOX_EXP 持久化
     服务端凭证到期时间，refresh 不再串行等跨境往返。
   DOM + JS 变 → 换壳） */
/* v149 → v150（2026-10-30 v2.61：设置里加「字体」维度。
   第四个 data-* 维度 data-font（serif/mono/round，默认不挂属性），
   --font-ui / --font-display 两个变量收编正文与标题字体。
   DOM + CSS + JS 变 → 换壳） */
/* v150 → v151（2026-10-30 v2.62：15 处「关闭」文字链换成 30px 圆圈叉图标，
   「一周回顾」标题行改回三项一行（标题缩成「各时段占用率」）。
   DOM + CSS 变 → 换壳） */
/* v154 → v155（2026-10-30：图标定稿为花体字标「Changge」，并给图标链接加 `?v=1`
   打破浏览器自带的 favicon 缓存 —— 光换文件内容不够，Chrome/Edge 的 favicon 库
   按「图标 URL」缓存，URL 不变就一直显示旧图标（旧的内联 SVG 是绿闪电）。
   SHELL 里的 favicon 条目同步带上 `?v=1`：Cache API 按完整 URL 匹配，
   少一个 query 断网时就命中不了。icon-192/512 也进了壳，所以照样换壳） */
/* v153 → v154（2026-10-30：图标换成花体字标「Changge」，
   顶上 v153 那版「长」字 + 闪电（v152/v153 都没发过版）。
   SHELL 新加 ./icons/favicon.svg（页面改成外链它了），
   icon-192/512/favicon.svg 都是预缓存文件，内容变了必须换壳） */
/* v155 → v156（2026-10-31 v2.63：新增「渭水-住宅区」8 台 —— 另一个平台（驴充充）的机器，
   前端要按 `src` 分源、地图要认 `R-01~R-08` 这条线，`map-data.js` / `map-amap.js` / index 三份都变。
   SHELL 里的 `./map-data.js?v=` 跟着 164 → 165（Cache API 按完整 URL 匹配，少改一处就断网失效） */
/* v156 → v157（2026-10-31 v2.64：住宅这 8 台**合并成一个分区 + 重排桩号**——
   分区名 `渭水-住宅区`/`渭水-住宅区(校外)` → `渭水-住宅`，桩号 `R-01~R-08` → `Z-01~Z-08`，
   8 台全部上图并沿尚苑路排成一排。`map-data.js` 的 `areas` 键改了、`map-amap.js` 换成一排 8 个
   落点、index 加了 schema 7 迁移，三份都变。SHELL 里的 `./map-data.js?v=` 跟着 166 → 167。 */
/* v157 → v158（2026-10-31 v2.65：「一周回顾」加「住宅」这一路 —— 只动 index.html 里
   RV_AREAS 与「缺区」判定，共享 js / 地图数据都没变，所以 SHELL 的 `?v=` 不动，只换壳） */
/* v158 → v159（同一版，v158 只上线了几分钟）：住宅这一档在还没有统计点时会是一排
   灰桩，补了一句「这一档还没有数据」的说明。index.html 变了就必须换壳 ——
   壳名不变的话，已经装了 v158 的浏览器会一直用缓存里那份旧的 index.html。 */
/* v159 → v160（2026-10-31 v2.66）：回顾的地址档改成左右滑动的胶囊、地图的地址气泡
   多了一颗「住宅」。只动 index.html（样式 + MAP_ORDER + 页签按钮），
   共享 js / 地图数据都没变 → SHELL 的 `?v=` 不动，只换壳。 */
/* v160 → v161（同一版，v160 只上线了十几分钟）：地图地址气泡加到 6 颗后
   「朝晖」会被整颗推出可视区，收短了两颗的文案、收紧内距；另外给横滑行加了两端渐隐。
   样式与文案都在 index.html 里 → 只换壳（版本号不动，沿用 v158→v159 那次的做法）。 */
/* v161 → v162（2026-11-01 v2.67）：「换一串凭证」弹窗补上真正的上传通道 ——
   10-27 删掉内置同步密钥后，那条「加密传到云端」的链路恒 null，弹窗却在承诺
   「所有打开的人自动用上」，用户看到的是「传了没反应、刷新就没了」。
   现在弹窗多一个「写口令」输入框，校验通过后直接 POST /api/cred 写 KV。
   改动全在 index.html 与 help.html 的文案里，共享 js / 地图数据没变 → SHELL 的 `?v=` 不动，只换壳。 */
/* v162 → v163（2026-11-01 v2.68）：人多的时候不再被当成「平台封了你」——
   站点 Worker 对同一出口 IP 有每分钟 30 批的限流，校园网 NAT 下几个人就能吃满，
   而前端把 429 当成「整批失败」→ 剩下上百台逐台标成「平台没响应」→ 触发 10 分钟冷却 +
   劝用户换网络。现在 429 单独认、退一步重试、只提示「同时查的人有点多」。
   改动全在 index.html 里 → 共享 js / 地图数据没变，`?v=` 不动，只换壳。 */
/* v165 → v166（2026-11-02 v2.71）：扫码弹窗加闪光灯 —— 走库的
   applyVideoConstraints({advanced:[{torch:true}]})，按钮挂在 .scan-stage 上，
   按 getRunningTrackCapabilities().torch 决定显示（iOS Safari 不支持 → 藏起来）。
   改动全在 index.html 里 → 共享 js / 地图数据没变，`?v=` 不动，只换壳。 */
/* v164 → v165（2026-11-02 v2.70）：扫码弹窗的「摄像头打不开」是假警报 ——
   html5-qrcode 的 start() 成功后会把 #scan-reader 整个清空，而角标 hud 当时就在
   这个容器里，被一起抹掉；随后 .then 里 `$('scan-hud').hidden = false` 抛
   TypeError，又被紧邻的 .catch 当成摄像头失败显示出来（真错误被掩盖）。
   现在 hud/hint 移到容器外层的 .scan-stage 里，库再怎么清也碰不到。
   改动全在 index.html 里 → 共享 js / 地图数据没变，`?v=` 不动，只换壳。 */
/* v166 → v167（2026-11-02 v2.72）：新增「本部北院」57 台 + 首页校区下拉。
   这一版**共享 js 真的变了**（`map-data.js` 加了 `areas['北院-体育馆北停车场']`，
   `map-amap.js` 加了 57 个落点），所以 SHELL 里的 `./map-data.js?v=` 跟着 166 → 167 ——
   只换 CACHE 名不动 `?v=` 的话，Cache API 按完整 URL 匹配，新页面会去要 `?v=167`
   而壳里存的是 `?v=166`，断网开页面就没有 CHD_MAP。 */
/* v167 → v168（2026-11-02 v2.72 补丁）：v167 上线后又改了两处 index.html ——
   ① 空校区（雁塔/小寨）会把整条工具栏藏掉，连校区胶囊一起消失，用户切不回来；
   ② `#cards` 的 `min-height:100vh` 把空状态顶到一屏之外，看起来是白屏。
   两处都只动 index.html，但 v167 已经被一部分浏览器缓存了 → 必须换壳才拿得到新版。 */
/* v168 → v169（2026-11-02 v2.73）：北院那 57 个落点**重算了一遍**（位置没挪到对的地方：
   第一版压到求是路西侧运动场，第二版铺得比停车场还宽）。`map-amap.js` 的 `BY_GEO`
   与 `map-data.js` 的 `line` 都变了 → 两个 `?v=` 各 +1，壳跟着换。 */
/* v169 → v170（2026-11-02 v2.74）：顶部精简与设置补位，**壳必须换**。
   `index.html` 改了（地址胶囊去掉「全部」、排序搬进设置、新增校区/排序两个子弹窗、
   地址胶囊两端渐隐），`map-amap.js` 也改了（limitBounds 跟着视图走 —— 之前一进北院，
   轻轻拖一下就被高德拽回渭水）。两个 `?v=` 各 +1。 */
/* v170 → v171（2026-11-02 v2.75）：只改了 `index.html`（双列网格 + 北院地址行），
   两个外链 js 没动，所以 `?v=` 一个都不升 —— 只换壳，让旧壳里的旧 HTML 失效。 */
/* v171 → v172（2026-11-03 v2.76）：北院进一周回顾、回顾改成按校区分档。
   改动全在 `index.html`（RV_AREAS 加 beiyuan、校区档 + 分隔线、加权合并），
   快照站的分区表与 cron 分组是 Worker 侧的事，与壳无关 → `?v=` 一个都不升。 */
/* v172 → v173（2026-11-03 v2.77）：回顾里的校区从三颗并列胶囊收成一颗「选择校区」
   下拉。仍然只动 `index.html` → 只换壳。 */
/* v173 → v174（2026-11-03 v2.78）：雁塔、小寨两块校区地图接进来（先只有底图，点位等补）。
   `map-data.js` 的 areas 多了 `雁塔-校区` / `小寨-校区` 两个取景框，所以
   SHELL 里的 `./map-data.js?v=` 跟着 169 → 170（Cache API 按完整 URL 匹配，
   只换壳不动 `?v=` 的话，新页面会去要 `?v=170` 而壳里存的是 `?v=169`，断网就没 CHD_MAP）。 */
/* v174 → v175（2026-11-03 v2.79）：雁塔接进 3 台桩（水院 Y-01~Y-03）。
   `map-data.js` 的 areas 多了 `雁塔-水利与环境学院` 一个取景框，`map-amap.js` 多了
   `Y_GEO` 与那条 LINE_AREAS —— 两个外链 js 都变了，所以 `?v=` 两个都升
   （map-data 170 → 171、map-amap 147 → 148），壳里那条 SHELL 也同步到 171。
   ⚠️ map-amap.js 不进 SHELL（它靠 HTTP 缓存），但 `?v=` 一样要升 ——
      页面引的是完整 URL，不升就等于让老浏览器继续跑旧的落点表。 */
/* v175 → v176（2026-11-03 v2.80：「定位图标点完，那颗桩一定会被圈出来」——
   高亮从「换一次 marker 内容」改成引擎侧 sticky：`highlightPile()` 记下 id，
   之后每次 rebuildPins()（数据二次到位、切分区）都自己带上那一圈；
   表头的「已标出 xx」也挪进 paintMapSub，不再被下一次 notifyView 冲掉。
   线上冷开实测：旧写法约 1/3 次数只切了地图、圈和那句字都没了。
   index.html + map-amap.js 都变了 → 换壳名，两个 ?v= 也一起升。） */
/* v176 → v177（2026-11-03 v2.81：两列列表不再空出一大片 + 「共统计」跟着校区走。
   ① `#cards.two-col` 补 `align-content:start` —— `#cards` 有 min-height:100vh，
      grid 默认 stretch 会把剩余高度摊进行盒，雁塔 3 台时第三张卡被顶到屏幕底部；
   ② render() 里补写 `#s-free-sub` —— 原来只有 refresh() 的 paintRolling 会写，
      切校区后副标还挂着上一个校区的「共统计 x/（y）插座」（雁塔写着北院的 228）。
   index.html 变了 → 换壳名。） */
/* v177 → v178（2026-11-03 v2.82：「刷新时没查通的桩会自己再试一次」——
   ① 一轮结束后若失败台不多（≤18）且不是整片没响应，隔 1.2 秒只补这几台（6 台一批）；
   ② 批与批之间留 260ms、两条流水线错峰 800ms，57 台不再 4.4 秒内全打出去；
   都是 index.html 的改动 → 换壳名。） */
/* v178 → v179（2026-11-03 v2.83：全站提示文案收敛 —— 副标题、页脚、各弹窗说明、
   刷新提示全部收短，「使用说明」删掉自述段；顺带 `.note:empty` 不再占位。
   index.html 变了 → 换壳名。） */
/* v179 → v180（2026-11-03 v2.84：设置里「凭证与同步」并入「管理员」，关于页致谢恢复完整文字。
   index.html 变了 → 换壳名。） */
/* v180 → v181（2026-11-03 v2.85：「怎么抓一串凭证」教程页下线，SHELL 里去掉
   `./help.html`；「换一串凭证」弹窗里的教学文字一并清空。
   index.html 与 sw.js 都变了 → 换壳名。） */
/* v181 → v182（2026-11-03 v2.86：壳清单瘦身 —— 去掉与 index.html 同内容的 './'，
   赞助码与云同步 SDK 改按需；index.html 的 warmBaseMaps 补上省流判断。
   两个文件都变了 → 换壳名。） */
/* v182 → v183（2026-11-04 v2.87）：index.html 只动了凭证信箱那段架构注释
   （admin.html 已下线，入口改成弹窗 / 本机 push-cred.bat）和页脚版本号，
   壳清单本身没变 —— 但页面变了就得换壳，否则老用户断网拿到的还是 v2.86 那份。
   A4 再确认：SHELL 里从来没有 admin.html，这里不需要摘。） */
/* v183 → v184（2026-11-04 v2.88）：回顾的校区胶囊 / 地址胶囊、地图「← 总览」按校区、
   状态过期提示 —— 页面（含内联样式与脚本）都变了，不换壳老用户断网拿到的是旧版。
   SHELL 清单本身没变。 */
/* v184 → v185（2026-11-04 v2.89）：回顾校区胶囊两字化、地图点分区圈切页签、
   地址视图的刷新键 —— 页面与 map-amap.js 都变了（后者 ?v=149 → 150），
   不换壳老用户断网拿到的是旧版。SHELL 清单本身没变。 */
/* v185 → v186：v2.89 又调了一次地图表头（状态文字从标题行搬到独立一行，
   v185 那版线上已发出过，同壳名不会触发重新预缓存 —— 改了 index.html 就得换壳名）。 */
/* v186 → v187（2026-11-04 v2.90）：设置里加了「充满要多久」估算器 ——
   页面（内联样式 + 脚本 + 一个新 dialog）变了，不换壳老用户断网拿到的是
   没有这个入口的旧版。SHELL 清单本身没变。 */
/* v187 → v188（2026-11-04 v2.91）：估算器整体换模型（三种电压档的续航系数、
   按化学体系分开的恒流/恒压拆分、删掉充电器电压输入框）——
   和 v187 同一天，但 index.html 又变了一次，壳名必须再换。
   同一版号连发两次就是这个坑：不换名老用户永远拿到 v187 那份。 */
/* v188 → v189（2026-11-04 v2.91）：估算器入口从「设置 › 工具」搬进
   **管理员后台**（#settings-dialog），普通访客面板回到三组。
   页面又变了一次 —— 同一版号第三次改，壳名照规矩继续换。SHELL 清单没变。 */
/* v189 → v190（2026-11-04 v2.92）：天气提醒 —— 首页多一条 #wx-banner、
   设置多一行入口和一个 #dlg-wx 弹窗，页面变了就得换壳名。
   SHELL 清单没变（天气是联网功能，不该进离线壳）。 */
/* v190 → v191（2026-11-04 v2.92）：天气改成按校区查（渭水与市区相隔 16km），
   同版号第二次改页面 —— 照规矩继续换名，否则老用户的缓存里还是上一版脚本。
   SHELL 清单仍没变。 */
/* v191 → v192（2026-11-04 v2.93）：天气提醒改成「每次打开都重新查一次并重新提醒」
   （打开的这次跳过 30 分钟缓存、并清掉上回点的「×」）—— 页面又变了，壳名继续换。
   SHELL 清单仍没变。 */
/* v192 → v193（2026-11-04 v2.94）：加了可拖动的扫码快捷按钮（默认关闭），
   页面变了壳名继续换。SHELL 清单仍没变 —— 它不读任何静态资源。 */
/* v193 → v194（2026-11-04 v2.95）：扫码按钮的微信 scheme 改 `weixin://dl/scan`、
   默认品牌改支付宝、微信跳不动时弹兜底卡片。页面变了壳名继续换，
   SHELL 清单仍没变（它不读任何静态资源）。 */
/* v195 → v196（2026-11-04 v2.97）：支付宝那一路从「直达街电小程序」改回「扫一扫」
   （小程序首页还得再点一次扫码，不如扫一扫直扫桩上的码）；微信那一路从实测失效的
   `weixin://dl/scan` 降级成只把微信叫到前台 `weixin://`，扫一扫由用户自己点。
   页面变了壳名继续换，SHELL 清单仍没变。 */
/* v196 → v197（2026-11-05 v2.98）：雁塔校区加了第二个场地「图书馆」8 台
   （T-01~T-08），地图取景框比水院更紧。index.html / map-data.js / map-amap.js
   三个文件都变了，壳名跟着换；SHELL 仍是 6 项，只把 map-data.js 的 ?v= 升到 172。
   v197 → v198（同日 v2.99）：雁塔再添「5号学生公寓南部」12 台（W-01~W-12）
   与「停车场出口」3 台（P-01~P-03），四个文件都变了；SHELL 仍是 6 项，
   map-data.js 的 ?v= 升到 173。 */
/* v198 → v199（2026-11-05 v3.00）：地图里给北院 / 雁塔各补一颗「校区全图」，
   四个校区都有全图视图了。index.html 与 map-amap.js（聚合圈改用地址短名）都变了，
   页面里两处 `map-amap.js?v=` 跟着 152 → 153；map-amap.js 本来就不进 SHELL，
   map-data.js 也没动 → SHELL 仍是 6 项、`map-data.js?v=174` 不动，只换壳名。 */
/* v199 → v200（2026-11-05 v3.01）：地图给四个校区的建筑补名字，
   并按缩放做分级抽稀（缩小只留地标、不挤字）。改了 index.html 与 map-amap.js，
   页面里两处 `map-amap.js?v=` 跟着 153 → 154；map-data.js 没动
   → SHELL 仍是 6 项、`map-data.js?v=173` 不动，只换壳名。 */
/* v200 → v201（2026-11-06 v3.02）：只改「设置 › 关于」里的致谢名单 ——
   按校区拆分（渭水 / 本部北院 / 雁塔），并给「采集设备编码功能」单列一句感谢。
   纯文案，没有新增或删除资源 → 页面里 ?v= 全不动、SHELL 仍是 6 项，只换壳名。 */
/* v201 → v202（2026-11-06 v3.03）：「设置 › 关于」底部新增「分享本站」——
   二维码 + 复制链接 / 分享两颗按钮，页面 DOM 和 CSS 都变了。
   不换壳的话老用户的离线副本里没这一块。
   SHELL 仍是 6 项：二维码只在这个弹窗里看得见，不值得让每个访客首装先付 6KB。 */
/* v202 → v203（2026-11-06 v3.04）：「分享本站」从「关于」里拆出去，设置列表多了一颗「分享本站」、
   新增独立弹窗 #dlg-share。DOM 变了就得换壳——老离线副本里没这颗按钮，点不出来。
   SHELL 仍是 6 项（二维码不进壳的理由不变）。 */
/* v203 → v204（2026-11-06 v3.05）：「设置 › 设备凭证」里多了一张「自动续期」卡。
   页面 DOM 变了就得换壳，否则老离线副本里没这一块。
   SHELL 仍是 6 项：那张卡的数据跟凭证元数据同路径（GET /api/cred 的 renew 字段），零新增请求。 */
/* v210 → v211（2026-11-07 v3.12）：设置›「记一次充电」整行改成打开充电记录页面，交互变了就得换壳。
   SHELL 仍是 6 项。 */
/* v211 → v212（2026-11-07 v3.13）：设置列表多了「实用功能」一栏（天气提醒 / 扫码快捷按钮 /
   记一次充电整块搬过去），新增节点就要换壳，否则老离线副本里还是旧分组。SHELL 仍是 6 项。 */
/* v212 → v213（2026-11-07 v3.14）：充电记录加了电费字段和三颗导入/导出按钮，
   页面 DOM 变了就得换壳，否则老离线副本里还是旧的一屏。SHELL 仍是 6 项。 */
/* v213 → v214（2026-11-07 v3.15）：充电记录加了识图确认弹窗与电费明细开关，
   DOM 变了就得换壳。识图引擎放在 /ocr/，不进 SHELL —— 它是按需下载的大文件，
   塞进预缓存会让每次装壳多下 3MB。 */
/* v214 → v215（2026-11-08 v3.16）：识图确认页改了年份纠正、存疑时长高亮与第三遍复核，
   页面脚本和 CSS 都变了，换壳让离线副本一起跟上。/ocr/ 仍不进 SHELL。 */
/* v215 → v216（2026-11-08 v3.17）：折线图加第三条费用线、使用说明补齐并撤掉赞助码、
   CHANGELOG 按 0.1 级重切，页面 DOM 与内容都变了，换壳。SHELL 仍是 6 项，
   赞助码原本也不在 SHELL 里（v2.86 起按需取），这次连图片一起撤了。 */
/* v216 → v217（2026-11-08 v3.17）：把右侧两列刻度的间距拉开（原先「kWh 元」和
   「2.3 2.29」几乎连读）。页脚仍是 v3.17，但 index.html 变了就得再换一次壳，
   否则老离线副本还是挤在一起的旧图。 */
/* v217 → v218（2026-11-08 v3.18）：识图解析器改成按订单号 / 账单重复读数 / 加法自证
   定值，确认页不再条条标黄。index.html 变了，换壳让离线副本一起跟上。 */
/* v218 → v219（同日）：电量精度对齐到两位（确认页核过的 0.55 不再被存成 0.6）。
   页脚仍是 v3.18，但 index.html 又变了就得再换一次壳。 */
/* v219 → v220（2026-11-08 v3.19）：折线图加五项筛选、电费与服务费分开累计，
   index.html 变了，换壳让离线副本一起跟上。 */
/* v220 → v221（2026-11-10 v3.20）：新增违规车牌登记页与管理员按月排行榜，
   index.html 变了，换壳让离线副本一起跟上。 */
/* v221 → v222（同日）：车牌 D1 加每日 / 总量双上限，前端补触顶提示。
   页脚仍是 v3.20，但 index.html 又变了就得再换一次壳。 */
/* v222 → v223（同日）：违规排行榜入口搬进管理员后台「设备与设置 › 工具」，
   公告删掉管理员功能那条；index.html 又变了，再换一次壳。 */
/* v223 → v224（同日）：次数统计段 90 天 → 180 天，与记录保留窗口对齐；
   index.html 的提示 / 使用说明 / 公告文案都改了，再换一次壳。 */
/* v224 → v225（同日）：违规排行榜弹窗重做——先输写口令进主界面，顶部「某一天 / 整月」
   分段 + 原生日历选择器（date / month）+ 校区下拉，下方展示当天 / 当月排行；
   登记 / 查询方框统一盒模型（不再有的大有的小）。index.html 变了 → 换壳。 */
/* v225 → v226（2026-11-10）：新增独立说明页 `guide.html`（站内 `/guide`），
   「使用说明」弹窗底部加一颗「完整版说明」入口。index.html 变了 → 换壳。
   说明页不进 SHELL（只有想离线读的人才会打开，没必要为首装多下一份 21KB）。 */
/* v233 → v234（2026-11-19）：CLS 修复 —— 两条「正在查询…」从 #banner 改走 showToast。
   banner 是文档流块（44px + 12px 外边距），凭证同步回来时撑开、查询结束再收起，
   每次冷启动白推 56px，实测 CLS 0.103（及格线 0.1）。换 toast 后不再参与布局。
   index.html 变了 → 换壳。 */
/* v234 → v235（2026-11-19）：加「新版本提示」与「诊断信息」。
   页面现在会监听 controllerchange：新壳经 skipWaiting + clients.claim 接管时，
   给一条「刷新一下」的浮条（fixed，不进文档流，不动 CLS）。
   index.html 变了 → 换壳。 */
/* v235 → v236（2026-11-21 v3.25）：首屏预热按流量 / 弱链路收口（`netWorthWarming()`），
   页面新增 LCP 观测与批次耗时记录。这一版还试过把导航改成「缓存先出」，
   结果真机白屏，见 v236 → v237。 */
/* v236 → v237（2026-11-21 v3.26）：导航回到「网络优先 + 1.2 秒超时才放缓存」，
   缓存副本一律**重建**（丢掉 content-encoding / content-length 并校验 </html>），
   且不再把导航响应写进缓存。换壳是为了把 v236 里可能写坏的 `./index.html` 清掉。 */
/* v237 → v238（2026-11-21 v3.27）：查询流水线 2 路 → 3 路（成片失败自动回落 2 路）。
   index.html 变了 → 换壳。 */
/* v238 → v239（2026-11-21 v3.28）：弱链路按网络收窄车道、整批失败不再清空口数。
   index.html 变了 → 换壳。 */
/* v239 → v240（2026-11-21 v3.29）：Worker 限流改成「只算回源批次」并放宽到 60/分；
   index.html 只动了注释和版本号，仍然换壳 —— 免得壳里那份写着「30 批」的旧说明
   在排查时误导人。 */
/* v247 → v248（2026-11-21 v3.34）：新增「渭水-公路学院东」24 台 —— 设备清单、
   地图落点、地址页签、首页胶囊都变了，index.html / map-amap.js / map-data.js 全动过，
   必须换壳，否则已装 v247 的浏览器会继续用缓存里的旧页面（新分区完全看不到）。 */
/* v265 → v266（2026-11-22 v3.39）：底部改成「设备 / 地图 / 设置」三栏布局 —— index.html 的
   结构、样式、状态机全换了（地图与设置不再是 <dialog>）。不换壳的话，已装旧壳的浏览器
   会继续用缓存里的旧页面，点新底栏没有任何元素响应。 */
/* v266 → v267（2026-11-22 v3.39 续）：地图页去掉「一周回顾 / 使用说明」那一行 ——
   只动 CSS，但 index.html 变了就得换壳：否则已装 v266 的浏览器拿到的仍是带那两行的旧页面。 */
/* v272 → v273（2026-11-22 v3.40 续）：南院「3号楼东」5、6 号与左侧 4 台拉开 7 m —— 只动
   map-amap.js 的 M_GEO 与 map-data.js 的 line，index.html 的 ?v= 也跟了。
   页面没坏，但 map-amap.js 内容变了，不换壳旧壳会继续用缓存的旧坐标。 */
/* v273 → v274（2026-11-22 v3.40 续）：东门 8 台改成「左列 5 台（1/2/3/7/8）+ 右列 3 台（4/5/6）」——
   K_GEO 与 map-data 的 line 都变了，不换壳旧壳会继续用缓存的旧点位。 */
/* v274 → v275（2026-11-22 v3.41）：南院「3号楼南」+「3号楼东」合并成「3号楼东南」（12 台、编号改 S/E）。
   设备清单、地图落点、页签、地图取景框全变了，不换壳旧页面会继续用两个地址 + N/M 编号。 */
/* v289 → v290（2026-11-29 v3.46 勘误）：9号楼 J-10/11/12 三台原先写成同一坐标，
   地图上叠成一个点。最西列按手绘图拆成 10/11/12 竖排 —— map-amap.js 内容变了，
   页面里 `map-amap.js?v=` 178 → 179；map-data.js 没动 → SHELL 仍是 6 项、?v= 不动，只换壳名。 */
/* v309 → v310（2026-12-29 v3.53）：管理员查询数据统计上线，
   页面 #app-ver、?v= 与 SHELL 的 map-data.js?v=195 同步升号。 */
/* v310 → v311（2026-12-29 v3.53 续）：统计后台补 my_chu 来源列；
   改了 index.html，按发布红线单独再换一次壳。 */
/* v311 → v312（2026-12-29 v3.53 续）：my_chu 从「全部」行拆出，后台单列展示；
   改了 index.html，按发布红线单独再换一次壳。 */
/* v312 → v313（2026-12-29 v3.53 续）：统计收窄为只记主动刷新、去掉首屏与网页列；
   改了 index.html，按发布红线单独再换一次壳。 */
/* v313 → v314（2026-12-29 v3.53 续）：自动换新改比对 shell（只换壳也生效），
   统计响应补 snap:0 兼容旧 HTML，qTable 空值兜底；改了 index.html 再换一次壳。 */
/* v314 → v315（2026-12-29 v3.54）：统计后台补各时段刷新与校区/区域对比图，
   页面 #app-ver、?v=、__shell 与 SHELL 的 map-data.js?v=195 同步升号。 */
const CACHE = 'campus-pile-v315';
/* v256 → v257（2026-11-22 v3.36）：缓存高德 SDK 主脚本，回访秒出。
 * 实测：webapi.amap.com/maps?v=2.0 这个 284KB 的脚本**没有任何 HTTP 缓存头**
 * （无 Cache-Control / ETag / Expires），所以每次刷新/新开标签都 fromDisk=N 重下，
 * 弱网下这一步最拖「点开地图」。而瓦片 get_tile 是 POST（URL 相同、body 带坐标），
 * 样式/图标已 fromDisk=Y，日志/ipLocation 带时间戳 —— 这些统统不碰，只缓存这一个 GET。
 * 🔴 用**独立桶且不带版本号**：activate 的清桶白名单要放行它，这样换壳（CACHE 改名）
 *    也不会清掉 SDK 缓存，真正做到「第一次缓存、以后一直快」。SDK 的 URL 固定带 ?v=2.0，
 *    高德升级 SDK 时内容变了但 URL 不变 → 靠下面的 stale-while-revalidate 后台换新。 */
const SDK_CACHE = 'campus-pile-amapsdk';
/* v3.50（2026-12-08）：首屏快照 `/api/snap?area=all` 的缓存桶。
 *
 * 🔴 这个文件开头那句「空位数据一律不缓存 —— 缓存空位等于骗人」依然是最高原则。
 *    所以这里不是「把空位缓存住」，而是**把缓存的新鲜度卡死的三级窗口**：
 *
 *      ① ≤ 60 秒   → 纯回放，连网络都不发（0 ms）        ← 切 tab 回来、返回上一页
 *      ② ≤ 5 分钟  → stale-while-revalidate（先给旧的，后台换新）
 *      ③ > 5 分钟  → 网络优先，压根不用缓存（等价于没有这层缓存；
 *                     🔴 连网络失败也不回退旧桶，见 serveSnapRequest 第③步）
 *
 *    为什么 5 分钟是这个上限：上游快照本身就是「20 区轮流刷、约 5 分钟一轮」，
 *    比它还旧的缓存没有任何信息价值，拿它去糊用户才是真的骗人。
 *    页面侧另有 `SNAP_STALE_MS = 30 分钟` 的偏旧标记与「更新时间 x 分钟前」副标题，
 *    两层各自独立，谁都不靠对方兜底。
 *
 * 🔴 桶名**不带版本号**（与 SDK_CACHE 同理）：换壳时不清空，否则每次发版后
 *    第一个访客都得白等一次网络。陈旧由上面的三级窗口兜，不靠清桶。
 * 🔴 v3.52（2026-12-29）修：桶永不清空 + 第③步原本 `.catch(() => hit)` 回退，
 *    导致用户隔几天回来、首次打开恰逢网络抖动时，SW 把几天前的快照回放给
 *    paintSnapFirst()，前端当成"新鲜快照"写进 cpk.cache，首屏显示
 *    「12-25 11:05 · 更新于 100 小时前」。第③步改为绝不回退过期桶。
 * 🔴 activate 的清桶白名单必须同时放行它 —— 漏了就等于每次换壳清空一次。 */
const SNAP_CACHE = 'campus-pile-snap';
const SNAP_FRESH_MS = 60 * 1000;        // ① 纯回放窗口
const SNAP_MAX_MS = 5 * 60 * 1000;      // ③ 超过它就不用缓存
const SHELL = [
  /* v2.86：`'./'` 删了。线上实测 `/` 与 `/index.html` 返回的字节完全相同（md5 一致），
     而 fetch 拦截只把 `'./index.html'` 当主 key，`'./'` 只是回退链的第二顺位 ——
     留着等于每次首装白下一份 583KB 的首页。 */
  './index.html',
  /* 2026-11-03 v2.85：`./help.html` 从这里去掉 —— 教程页已下线（Worker 那层回 410），
     再预缓存它会让 `cache.addAll` 整批失败，一条都装不进壳。 */
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  /* 标签页图标（8.9KB，花体字标转成的路径）。index.html 是外链它而不是内联 data URI，
     所以要进壳 —— 否则断网重开时标签页会退回默认图标。
     ⚠️ 必须带 `?v=1`，与页面里的 `<link rel="icon" ... ?v=1>` 逐字一致（Cache API 按完整 URL 匹配）。 */
  './icons/favicon.svg?v=1',
  /* v2.86：赞助码（39KB）与云同步 SDK（72KB）从壳里撤了。两个都只在弹窗里才用得上
     （赞助图在「关于」、SDK 是管理员点「云端同步」时），却让每个访客首装先付 110KB。
     出壳不影响可用性：`<img>` 与 `<script src>` 照样发请求，SW 的
     stale-while-revalidate 会给它们进缓存；代价是断网状态下第一次打开「关于」
     时赞助图是破图。 */
  /* ⚠️ 必须带 `?v=` —— Cache API 按**完整 URL** 匹配：
     存不带 query 的 `./map-data.js`，断网时那个带 `?v=xxx` 的请求**命中不了**，等于没存 ✗
     ⚠️ 而且这个 `?v=` 要与页面里的**静态标签** `<script src="map-data.js?v=...">`
     和 `loadScriptOnce('map-data.js?v=...')` **保持一致**（升级时要一起改）✗

     为什么非要缓存它：首访那次导航发生在 SW 接管**之前**，所以它平时进不了缓存 ✗
     而断网时它是 `window.CHD_MAP` 的**唯一来源** —— 取不到就会让
     `mapAreaOf()` 与 `arcArea` 落到**同一个兜底值**，判据恒真，
     朝晖弧于是多画 20号楼(E-*) 与物流(W-*) 的桩（74 个点、24 个重合槽）✗
     （修好后应为 38 个节点 = 36 点 + 2 弧线） */
  './map-data.js?v=195',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      /* 🔴 2026-10-22 改：原来是 `cache.addAll(SHELL)` —— 它是**原子**的，
         SHELL 里**任何一条 404，整个预缓存就全空**；而下面那句 `.catch(() => skipWaiting())`
         又把失败**吞掉**了 → 页面上**零信号**，直到**真断网才表现为白屏** ✗
         （本次就是 `./help.html` 引起的，实测 cache = []、断网 reload = chrome-error 页。）
         改成逐条 add + allSettled：**单条失败不再拖垮整个壳** ✓
         ⚠️ 不要写成 `Promise.all` —— 那样一条失败就整体 reject，等于回到老问题 ✗ */
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then((results) => {
        // 把失败项**喊出来**：SW 的 console 在 DevTools 里看得到。
        // 这是把「静默失败」变成「可观测」的唯一便宜手段 —— 否则下次还是只能靠断网白屏来发现 ✗
        results.forEach((r, i) => {
          if (r && r.status === 'rejected') {
            console.warn('[sw] 预缓存失败: ' + SHELL[i], r.reason);
          }
        });
        // ⚠️ **无论成败都要 skipWaiting**：若让某条失败把 activate 卡住，
        //    会变成「壳没备好、SW 也没接管」的更糟状态 ✗（旧代码用双 then/catch 表达同一语义）
        return self.skipWaiting();
      })
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k !== CACHE && k !== SDK_CACHE && k !== SNAP_CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* 从缓存里取一份**可以安全回放**的首页（细节见导航分支那段注释）。
 * 读成文本 → 验完整性 → 包一个只带 content-type 的新 Response。 */
async function readCachedDoc(key) {
  let hit = null;
  try {
    hit = (await caches.match(key)) || (await caches.match('./index.html'));
  } catch (e) {
    return null;
  }
  if (!hit) return null;
  try {
    const text = await hit.text();
    if (text.length < 50000) return null;
    if (!/<\/html>\s*$/i.test(text)) return null;
    return new Response(text, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  } catch (e) {
    return null;
  }
}

/* 既没缓存也连不上时给一句人话，不要留一个 chrome-error 页 */
function offlinePage() {
  return new Response(
    '<!doctype html><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>暂时连不上</title>'
    + '<body style="font:16px/1.7 system-ui,-apple-system,sans-serif;padding:2em;color:#333">'
    + '<p>现在连不上网，本地也还没存下页面。</p>'
    + '<p>等网络恢复后再打开一次即可。</p></body>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }
  );
}

/* v3.50：`/api/snap` 只读快照的 stale-while-revalidate。
 *
 * 命中条件**极窄**，四条缺一不可：
 *   1. pathname 正好是 `/api/snap`
 *   2. 有 `area` 参数（`area=all` 是唯一真实调用，但单区也一并认）
 *   3. **没有 `refresh=1`** —— 那是用户点「强制刷新」时真去扫上游的瞬态请求
 *      （Worker 侧 22 秒超时、会返回 refreshing/inflight），缓存它等于把转圈钉死 ✗
 *   4. 上游返回 `ok === true`、无 `error`、`areas` 是数组 —— 降级态
 *      （`snapshot_unavailable`）绝不能进桶，否则一次上游抖动会糊住后面所有人 ✗
 *
 * 缓存键归一到 `?area=<区>`：把 `t=` / `probe=` 这类噪声参数丢掉，
 * 否则同一份数据会在桶里堆成 N 份，还各自算各自的年龄。
 *
 * 返回值 = 是否已接管（true 时调用方直接 return，不再走「/api/** 一律直连」那条）。
 * 任何一步出错都当没接管，退回直连 —— 这层只是加速，不能变成新的故障点。 */
function serveSnapRequest(event, request, url) {
  if (url.pathname !== '/api/snap') return false;
  if (url.searchParams.get('refresh') === '1') return false;
  const area = url.searchParams.get('area');
  if (!area) return false;

  const key = new Request(url.origin + '/api/snap?area=' + encodeURIComponent(area), { method: 'GET' });

  event.respondWith((async () => {
    let cache = null;
    try { cache = await caches.open(SNAP_CACHE); } catch (e) { return fetch(request); }

    /* 拉网络 + 校验 + 落桶。注意：**校验与落桶都在后台跑**，绝不 await，
       否则「先给缓存」就变成「等落完桶再给」，等于没做 SWR。 */
    const fetchAndStore = () => fetch(request).then((resp) => {
      if (!resp || !resp.ok) return resp;
      resp.clone().json().then((d) => {
        if (!d || d.ok !== true || d.error || !Array.isArray(d.areas)) return null;
        /* 🔴 快照自身比 5 分钟窗口还旧也不进桶（上游停刷 / 降级残留），
           别让一个陈年快照靠"刚存下来"的时间戳洗白成新鲜数据。 */
        const oldestAge = d.summary && Number(d.summary.oldest_age);
        if (Number.isFinite(oldestAge) && oldestAge > SNAP_MAX_MS / 1000) return null;
        return cache.put(key, new Response(JSON.stringify(d), {
          status: 200,
          statusText: 'OK',
          headers: {
            'content-type': 'application/json; charset=utf-8',
            /* 自己记一笔入库时间：Cache API 不会自动过期，年龄得自己算。
               也**不能**用 body 里的 snapshot.at —— 那是「上游抓取时刻」，
               跟「我们什么时候存下来的」是两件事，混用会把 5 分钟窗口算歪。 */
            'x-cpk-stored-at': String(Date.now()),
          },
        })).catch(() => {});
      }).catch(() => {});
      return resp;
    });

    const hit = await cache.match(key).catch(() => null);
    if (!hit) return fetchAndStore();            // 没缓存：老实等网络

    let age = Infinity;
    try {
      const storedAt = Number(hit.headers.get('x-cpk-stored-at')) || 0;
      if (storedAt > 0) age = Date.now() - storedAt;
    } catch (e) { age = Infinity; }

    /* ① 60 秒内：连网络都不发，纯本地回放 */
    if (age <= SNAP_FRESH_MS) return hit;

    /* ② 5 分钟内：先给旧的，后台换新（写桶失败不影响本次） */
    if (age <= SNAP_MAX_MS) {
      fetchAndStore().catch(() => {});
      return hit;
    }

    /* ③ 超过 5 分钟：比上游本身还旧，没有价值 —— 走网络。
       🔴 绝不 `.catch(() => hit)`：SNAP_CACHE 不带版本号、换壳不清，
       隔几天回来时桶里那份陈年快照会在首次打开的网络抖动中复活，
       被 paintSnapFirst() 当成"新快照"写进 cpk.cache，首屏直接显示
       「12-25 11:05 / 更新于 100 小时前」。网络失败就让前端回退本地缓存 /
       实时查询，宁可显示「正在查询…」也不拿几天前的数据糊人。 */
    return fetchAndStore();
  })());
  return true;
}

/* v3.38：跨域 <script src> 通用「缓存优先 + 后台更新」。
 * 跨域 no-cors 响应 type='opaque'、resp.ok 恒为 false，要按 opaque 放行才写得进桶
 * （若按 resp.ok 过滤就永远不写桶 —— 高德那版第一次实测就踩过：fromSW=Y 但桶 0 条）；
 * 写桶失败一律静默：配额满 / 隐私模式不该影响功能可用。 */
function serveScriptCacheFirst(event, request) {
  event.respondWith((async () => {
    const cache = await caches.open(SDK_CACHE);
    const hit = await cache.match(request).catch(() => null);
    const network = fetch(request).then((resp) => {
      if (resp && (resp.ok || resp.type === 'opaque')) {
        cache.put(request, resp.clone()).catch(() => {});
      }
      return resp;
    });
    if (hit) {
      network.catch(() => {});   // 后台更新失败别变成未处理 rejection
      return hit;                // 缓存优先：不等待网络
    }
    return network;              // 首访：正常拉，成功后由上面的 then 写桶
  })());
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* v3.52：版本指纹必须每次回源，绝不走下方静态资源的缓存回放 ——
   * 否则页面 __verPrefetch 一直拿到旧版号，自动换新永远不会触发。
   * 🔴 只认同源，别把外部 URL 顺手拦了。 */
  if (url.origin === self.location.origin && url.pathname === '/version.json') {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  /* ===== v3.36：高德 SDK 主脚本缓存（只此一个 URL）=====
   * 命中条件极窄：host = webapi.amap.com、path = /maps、且 query 里 v=2.0、无其它业务参数。
   * 这么严是为了绝不误伤同域的 checkredirect / ipLocation / theme 图标等动态接口，
   * 更不碰 POST 的瓦片 get_tile（它在 jsapi.amap.com，本就不匹配）。
   * 策略 = 缓存优先 + 后台悄悄换新：命中就立刻回放缓存（秒出），同时后台拉一份写回桶；
   * 没命中就正常拉，成功后写桶。写桶失败一律静默（配额满/隐私模式不该影响地图可用）。 */
  if (url.hostname === 'webapi.amap.com' && url.pathname === '/maps'
      && url.searchParams.get('v') === '2.0' && url.searchParams.size <= 2) {
    serveScriptCacheFirst(event, request);
    return;
  }

  /* 扫码兜底库 jsQR@1.4.0 吃同一套缓存（v3.44 起用，html5-qrcode 已不用）。
   * 它只在不支持 BarcodeDetector 的浏览器上下载（gzip 约 45KB），但下过就该留住 ——
   * 校园网第一次刷新后重下会明显拖慢打开扫码。
   * 只命中这一条固定版本 URL，别误伤同 CDN 的其它脚本。 */
  if ((url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com')
      && /\/jsqr@1\.4\.0\/dist\/jsQR(\.min)?\.js$/.test(url.pathname)) {
    serveScriptCacheFirst(event, request);
    return;
  }

  // 跨域（充电平台接口）一律直连，不介入
  if (url.origin !== self.location.origin) return;

  // 云服务数据面（/.cloud/**）：直连，绝不用缓存兜底
  if (url.pathname.indexOf('/.cloud/') === 0) return;

  /* 凭证信箱（/api/**，由 _worker.js 直出）：**必须排除**。
     这条是同一条原则的第二次踩点 —— 静态资源走的是「缓存优先 + 后台更新」，
     一旦把 /api/cred 也缓存了，手机会**永远读到第一份密文**，
     站长每周换凭证等于白换，而且没有任何报错信号 ✗ */
  if (url.pathname.indexOf('/api/') === 0) {
    /* v3.50：唯一例外 —— 只读快照。命中条件见 serveSnapRequest 上方注释，
       四条缺一不可。 /api/cred 与 /api/pile 仍然一律直连，这条底线没动。 */
    if (serveSnapRequest(event, request, url)) return;
    return;
  }

  /* 导航请求：**网络优先，1.2 秒没回来才用缓存**（v3.26 从「缓存先出」改回来）。
   *
   * 为什么回退：v3.25 试过「缓存先出 + 后台换新」，桌面 Chromium 连开三次都正常，
   * 但真机上出现「第二次打开白屏、过一会儿再刷又好了」。原因不是玄学：
   * 直接把 `caches.match()` 拿到的原始 Response 回放给渲染进程时，
   * 它身上还带着 `content-encoding: br` 与 `content-length` —— 缓存里那份副本
   * 只要不完整（发布窗口期的边缘节点、弱网断流），浏览器按这两个头去解就是乱码 → 整页白。
   * 更糟的是「过一会儿自己好」：因为下面那段代码会把网络响应 `cache.put` 回去，
   * 等于坏副本被顺手盖掉了 —— 掩盖了问题，却挡不住下一个用户在同样的时机再撞一次。
   *
   * 现在的策略：
   *   1. 网络 1.2 秒内回来就用网络（正常链路 TTFB 就在 700ms 量级，等于没有额外等待）；
   *   2. 超过 1.2 秒才放缓存，并且**重建**一个干净的 Response（只留 content-type，
   *      丢掉 content-encoding / content-length 这些能导致白屏的头）；
   *   3. 交给页面前先验一遍「有没有 </html>、够不够长」，不完整就当没有缓存；
   *   4. **不再把导航响应写进缓存** —— 缓存的 HTML 只来自 install 阶段的
   *      `cache.add('./index.html')`（原子写，半截会整条失败）。
   *      所以最坏是「落后一版」，靠 sw.js 自身的 no-cache + 更新浮条兜住。
   *
   * 🔴 绝不要在 `_headers` 里给 HTML 设 `max-age`：那是 CDN + 浏览器两层缓存，
   *    发布后既不能立刻生效、也不好回滚，和这里的「SW 单层」是两回事。
   * 🔴 缓存键必须与 install 里的 SHELL 逐字一致（`./index.html`）。 */
  if (request.mode === 'navigate') {
    const isRoot = url.pathname === '/' || url.pathname === '';
    const cacheKey = isRoot ? './index.html' : '.' + url.pathname;

    event.respondWith((async () => {
      const ctrl = new AbortController();
      const netP = fetch(request, { signal: ctrl.signal })
        .then((r) => (r && r.ok ? r : null))
        .catch(() => null);

      /* 先确认有没有可安全回放的缓存副本。没有就别起超时 —— 首访 / 换壳时
         老实等网络，否则 1.2 秒一到会主动掐掉，反而把唯一那份响应也弄丢。 */
      const cached = await readCachedDoc(cacheKey);
      if (!cached) return (await netP) || offlinePage();

      /* v3.52：页面探测到新版本后的自动重载带 ?__up=1，必须直连网络 ——
       * 否则 v3.49 的「缓存先出」会把旧 HTML 再放一遍，等于白换。
       * 后台写桶照常执行，新 HTML 入桶后下次正常打开也是新版。 */
      if (url.searchParams.get('__up') === '1') return (await netP) || cached;

      /* v3.49（2026-12-08）：导航改「缓存先出 + 后台换新」。
       *
       * 旧策略是「网络优先，1.2 秒超时才放缓存」，当初退回来的理由是回放原始
       * Response 会带着 content-encoding: br / content-length —— 弱网下副本不完整就白屏。
       * 那个根因**已经在 readCachedDoc() 里修掉了**：它会把副本重建成干净 Response
       * （只留 content-type），并且校验长度与结尾的 </html>。所以回放缓存现在是安全的。
       *
       * 为什么值得改：实测本机 → CF 西雅图 TTFB ≈ 0.9 s，旧策略等于**每次打开都白等
       * 这 0.9 秒**，install 阶段预缓存的壳形同虚设。改成缓存先出后，重复打开 ≈ 0.03 s。
       *
       * 🔴 后台那份网络响应**不直接回放、也不直接写桶**：先校验（够长 + 以 </html> 结尾），
       *    再重建 Response 后 put —— 半截副本进不了缓存。写失败一律静默（隐私模式 /
       *    配额满 / 断网都不该影响本次打开）。最坏退化成旧行为：这一版稍旧，
       *    靠 sw.js 自身的 no-cache + 更新浮条兜住。 */
      netP.then((r) => {
        if (!r || !r.ok) return;
        r.clone().text().then((text) => {
          if (text.length < 50000 || !/<\/html>\s*$/i.test(text)) return null;
          return caches.open(CACHE).then((c) => c.put(cacheKey, new Response(text, {
            status: 200,
            statusText: 'OK',
            headers: { 'content-type': 'text/html; charset=utf-8' },
          })));
        }).catch(() => {});
      }).catch(() => {});
      return cached;
    })());
    return;
  }

  // 静态资源：先用缓存出图，同时后台悄悄拉一份新的存起来
  // （原来纯缓存优先，URL 不变就永远发旧文件，改完自己在手机上看不到效果，
  //   以为是没发布 —— 这套 stale-while-revalidate 就是为这个坑加的）
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
      if (!hit) return network;
      network.catch(() => {});   // 断网时后台请求会失败，别让它变成未处理的 rejection
      return hit;
    })
  );
});
