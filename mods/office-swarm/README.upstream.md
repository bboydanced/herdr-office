# Herdr Swarm（异构多 Agent 蜂群协作插件）

[![herdr-mod](https://img.shields.io/badge/herdr-mod-plugin-brightgreen)](https://github.com/topics/herdr-mod)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

在 **Herdr** 中复刻并扩展 **Google Antigravity `/swarm`** 的多智能体蜂群协作体验——不仅拥有原生的 **Overview（目标 / 任务 / 线程总览） / Board（公共看板） / Members（蜂群名册） / Graph（Hive 蜂巢与 @mention 拓扑回放）** 面板，更打破了单一厂商限制，支持在同一蜂群中自由混编 **Claude Code (`claude`)、Codex (`codex`)、Pi (`pi`)、Antigravity (`agy`)、Cursor (`agent`)、oh-my-pi (`omp`)、Grok (`grok`)** 等异构终端 Agent。

所有成员作为真实的 `herdr-core` (`hc`) 持久交互终端运行：
- **公共 `@mention` 看板驱动**：所有任务简报（Brief）、跨成员提问、Diff 摘要与测试报告统一发布在单调递增（`#1, #2, ...`）的公共看板上。
- **空闲零 Token 休眠、提及自动唤醒**：成员完成当前轮次后自动进入 `Standing by (Waiting)` 休眠态，零消耗等待；一旦看板出现 `@member`、`@group`（如 `@fix` 匹配 `fix-1..N`）或 `@all` 提及，后台调度器会在目标终端空闲时通过 `hc send` 自动投递未读看板贴并唤醒它。
- **双模式工作区隔离**：按成员角色支持 `inherit`（共享仓库目录）与 `worktree`（复用 Herdr 原生 `~/.herdr/worktrees/<repo>/swarm-...` 独立 Git 分支副本），并行改代码互不踩踏。
- **Herdr 原生自适应 GPUI 面板**（`Overview | Board | Members | Graph` 四页签，可停靠右侧边栏、弹出独立窗口或作为标签页打开）：
  - `Overview` 汇总目标、任务、线程与团队；`Board` 是可搜索的看板与发帖框；`Members` 管理异构引擎、worktree handoff 与引擎热切换；`Graph` 提供 Hive 蜂巢、Mentions 拓扑与时间线回放。
  - 支持 `j/k`、`f`、`p`、`o`、`1`-`4` 键盘导航。
  - 一键 `Peek` 悬浮预览任意成员实时终端、一键转为独立 Tab、查看成员 Git `Diff`、或发送一对一私聊干预（`Steer`）。

---

## 快速安装

先预览将要安装的文件（默认只读不写入）：

```sh
python3 scripts/install.py --dry-run --integrate-herdr-ui
```

确认无误后执行安装（包含 Herdr Mod、通用 `office-swarm` Skill、Pi `/office-swarm` 扩展、Claude `/office-swarm` 命令，以及个人克隆布局顶栏的 `Swarm` 按钮与快捷键）：

```sh
python3 scripts/install.py --apply --integrate-herdr-ui
```

若后续更新代码后需要覆盖已安装的蜂群文件（会自动将旧文件以 `0600` 权限备份至 `~/.config/office-swarm/backups/`）：

```sh
python3 scripts/install.py --apply --replace --integrate-herdr-ui
```

---

## 打开蜂群面板的三种方式

1. **顶栏右侧 `Swarm` 按钮 / 快捷键 `Cmd+Alt+S`**：在当前工作空间右侧面板栈展开或收起 Swarm 侧边栏（与 `Files`、`Changes`、`Bridge` 并列，按 Space 记忆状态）。
2. **快捷键 `Cmd+Shift+S` 或命令面板 `Swarm: Open Multi-Agent Board`**：呼出 `780×780` 独立大看板窗口（也可以执行 `herdr-app do mod.open --name office-swarm`）。
3. **独立标签页**：执行 `herdr-app do tab.new --name "Office Swarm" --mod office-swarm`，将其作为标准 Tab 打开并支持与终端左右分屏。

---

## 两种发起与编排方式

### 方式一：在任意终端 Agent 中用命令发起（Agent 驱动 Coordinator）

- **Pi**：直接输入 `/office-swarm <任务描述>`（由 `extensions/office-swarm.ts` 提供），当前 Pi 会话自动注册为 `@coordinator` 并打开右侧 Swarm 面板。
- **Claude Code**：输入 `/office-swarm <任务描述>`（由 `~/.claude/commands/office-swarm.md` 提供）。
- **Antigravity (`agy`)**：输入 `/office-swarm <任务描述>`（已全局安装至 `~/.gemini/config/skills/office-swarm/`，避免与 AGY 内置同构 `/swarm` 冲突）或直接描述使用 `office-swarm`。
- **Codex / 其他支持 `~/.agents/skills` 的客户端**：直接告诉它「使用 `office-swarm` 组建异构蜂群完成……」。

### 方式二：在 Herdr Swarm 面板中可视化编排（UI 驱动）

1. 点击面板右上角 **`+ 蜂群`**，输入标题与目标，可选择：
   - **绑定当前空间已运行的 Agent** 作为 `@coordinator`；
   - **新启动一个 Coordinator**（任选 Claude Code / Antigravity / Pi / Codex 等）；
   - **人工直接编排**（由你在面板里掌控全局）。
2. 点击 **`+ 成员`**（或 Members 页签中的 `+ 添加 Worker` / `+ 添加 @verifier`）：
   - 选择角色（`Worker` / `Verifier` / `Monitor`）；
   - 选择该成员使用的 **Agent 引擎**（可自由混搭）与可选 `--model`；
   - 选择 `inherit`（共享目录）或 `worktree`（独立 Git 分支副本）及分片数量 `1x..4x`；
   - 填写公开 Brief 并启动，面板将实时展示每个成员的原生图标、状态旋转动画、Worktree 分支与看板汇报。

---

## 核心 CLI 参考 (`swarm.py`)

所有 Agent 与面板底层共用零第三方依赖的 Python 标准库核心 `~/.config/herdr-app/mods/office-swarm/swarm.py`：

```sh
SWARM="python3 ~/.config/herdr-app/mods/office-swarm/swarm.py"

# 1. 查看本机已检出的异构 Agent 列表
$SWARM agents

# 2. 初始化蜂群（在终端内加 --bind-self 自动绑定 $HC_TERMINAL_ID 为 @coordinator）
$SWARM init --bind-self --title "Auth & Billing Refactor" --goal "..."

# 3. 添加异构 Worker 或 @verifier（支持 --workspace worktree 与 --n 批量分片）
$SWARM add --name auth-worker --agent claude --workspace worktree --brief "..."
$SWARM add --name verifier --role verifier --agent agy --workspace inherit --brief "..."

# 4. 在公共看板发帖并自动唤醒被 @ 的空闲成员
$SWARM post --from auth-worker --body "@verifier @coordinator 已提交分支，单测通过，请审查。"

# 5. 阅读看板或查看实时成员状态
$SWARM board --text
$SWARM status --text

# 6. 查看成员工作区 Git Diff、移除已完成成员或标记蜂群完成
#    kill 默认只停止终端并保留 worktree；加 --cleanup-worktree 才删除检出目录（分支保留）。
#    worktree 有未提交修改时 --cleanup-worktree 会拒绝且不停止成员，--force 才强制删除。
$SWARM diff --member auth-worker
$SWARM kill --member auth-worker --cleanup-worktree
$SWARM complete --summary "全部模块验证通过并已合并。"
```

> **安全边界**：当某个成员终端处于 `blocked`（等待人工权限确认或提问）状态时，自动调度器绝不会强制注入回车绕过审批，而是在面板顶部高亮显示橙色 **`! 等待审批 · 立即处理`** 横幅，点击即可通过 `terminal.peek` 接管确认。

---

## 开发与测试

```sh
npm test
herdr-app check ./mods/office-swarm
```

测试全部运行于临时隔离目录（`HERDR_SWARM_HOME` 与模拟 `hc` 状态），不会向真实运行中的 Agent 注入消息，也不会触碰真实用户数据库，也不读取你的全局 git 配置与 hook。

### 并发与一致性约定

- **看板序号**：发帖在 `BEGIN IMMEDIATE` 写事务内分配 `#seq`，多个成员同时发帖不会撞号。
- **不在写事务里做慢操作**：`hc run` / `hc send` / git 子进程都在提交之后执行，一次慢投递不会让其他成员发帖超时。
- **投递先认领再发送**：调度器用一次条件更新认领某成员的未读，再复查终端状态后才 `hc send`，后台 daemon 与 CLI 不会重复投递；认领 18 秒后过期。
- **共享文档三方合并**：`.office-swarm/` 里的 `CONTEXT.md`、`DECISIONS.md`、`handoffs/*.md` 以上次镜像出去的版本（`docs/.base/`）为基准做合并，多个 worktree 各自的修改都会保留。
- **面板轮询只读**：`snapshot` 不再同步文档；同步发生在 `init`、`add`、`post`、`handoff`、`context`、`switch`、`revive`、`board`、`status`。
- **启动失败不留孤儿**：Coordinator 启动失败时回收刚建的蜂群；Worker 启动失败时保留为 `Stopped` 成员，可 `revive`、`switch` 或 `kill`。
