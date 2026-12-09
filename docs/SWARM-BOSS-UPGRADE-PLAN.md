# Kế hoạch nâng cấp Boss theo Swarm Engineering — bản plan (design-first)

> Trạng thái: **PLAN — chờ duyệt**. Chưa code, chưa PR, theo đúng luật design-first của repo:
> chủ repo duyệt tài liệu này (và trả lời các câu hỏi ở mục 5) trước khi có bất kỳ PR triển khai nào.
> Nguồn cảm hứng: bài "How to Master Swarm Engineering" (@Av1dlive, 08/12/2026),
> đối chiếu với `GEMINI-swarm.md` (Antigravity) của chính chủ repo, và trạng thái thật của repo
> đọc trực tiếp từ GitHub ngày 09/12/2026.

---

## 0. Cập nhật quyết định — tối 09/12/2026 (phần này thay thế hướng đi ở các mục dưới khi có mâu thuẫn)

Chủ repo đã chốt lại hướng swarm trong tối 09/12/2026; các mục 1–6 bên dưới giữ lại làm hồ sơ
đối chiếu, nhưng khi mâu thuẫn thì mục 0 này thắng:

1. **Ưu tiên runtime, không ưu tiên UI.** Chủ repo ít dùng UI của office-workflows nữa
   (chủ yếu prompt là chạy), nên swarm chạy tốt là việc trước nhất. Không đổi tên
   office-workflows nữa.
2. **Làm mod MỚI tên `office-swarm`** — một mod riêng trong repo này, theo mô hình
   Antigravity `/swarm` đưa vào Herdr.
3. **Ngoại lệ luật repo cho riêng việc swarm này:** các luật đứng của Boss
   (trần 4 hire, một hire một role, chỉ chạy theo template, design-first, merge phải xin phép…)
   **không áp dụng** cho office-swarm; làm đúng như Antigravity `/swarm`.
   Các việc herdr-office khác vẫn theo luật cũ.
4. **Nền fork: `shentry/herdr-swarm` (MIT)** — mod Herdr hoàn chỉnh sao chép/mở rộng
   `/swarm`: panel Overview/Board/Members/Graph, thành viên đa dạng (claude, codex, pi, agy,
   cursor-agent, omp, grok), board SQLite cấp số nguyên tử, scheduler claim-trước-khi-gửi,
   ngủ 0 token + đánh thức theo @mention/@group/@all, cách ly inherit/worktree,
   hợp nhất 3 chiều tài liệu `.herdr-swarm/`, không bao giờ ép gửi vào terminal đang blocked.
   Điều kiện: phải qua **code review đầy đủ** (an toàn/đúng đắn/test) trước khi fork —
   tài liệu review đang soạn tại `HERDR-SWARM-REVIEW.md` (bản thiết kế ngoài repo).
5. **Bỏ `ythx-101/herd-skill`** khỏi danh sách ứng viên (đã review xong trước đó;
   herdr-swarm vượt trội ở mọi mặt liên quan). `herdr-team` của @sfarfanc giữ vai trò
   tài liệu tham khảo về đội hình theo role và luật trung thực ép bằng quyền.
6. **Đổi tên đồng nhất khi fork:** mod `swarm` → `office-swarm`; skill `herdr-swarm` →
   `office-swarm`; mọi lệnh gọi → `/office-swarm` (gồm `/swarm-board` của Pi →
   `/office-swarm-board` — bắt buộc, tránh đụng lệnh khi cài song song bản gốc);
   thư mục dữ liệu `~/.config/herdr-swarm/` → `~/.config/office-swarm/`.
   Giữ nguyên: tên file lõi `swarm.py`, biến môi trường `HERDR_SWARM_*`.
   Bảng ánh xạ chi tiết: `HERDR-SWARM-RENAME-SKILL-COMMANDS.md` (bản thiết kế ngoài repo).
7. Hệ quả cho các phase cũ: Phase 1–3 ở mục dưới (nâng Boss trong office-workflows)
   **đóng băng** — không triển khai theo hướng đó nữa. Riêng ý tưởng `brain/` + evals
   (issue #2) không chết: board/events của office-swarm sẽ là nguồn dữ liệu run tự nhiên
   cho evals về sau; quyết định cuối để khi office-swarm chạy ổn định.

---

## 1. Bối cảnh & mục tiêu

### 1.1 Trạng thái thật của repo (đọc từ GitHub, 09/12/2026)

- **PR #1 đã merge** ngày 05/12/2026 (head `5422a03`), sau đó PR #3 (RECIPE.md, 06/12) và
  PR #4 (06–08/12, head `2317bdf`) từ cùng branch `feat/office-workflows` cũng đã merge.
  Hiện **không có PR nào đang mở**. `main` head: `21a6cc8` (09/12, office-mascots).
  → office-workflows không còn là "PR chờ merge" mà là một phần của main.
- `brain/` + evals (issue #2, phase 1a) **chưa làm**: repo chưa có folder `brain/`,
  chưa có `runs.jsonl`, `taste.md` vẫn là bản nháp ngoài repo.

### 1.2 Boss hiện nay có gì (cơ chế cụ thể, theo file)

**`mods/office-agents/boss.md`** (405 dòng, ~22,8K ký tự — playbook của Boss):

- Vòng làm việc 6 bước: Classify (phân loại fix / how-to / khác, grill ≤5 câu) → Understand
  (đọc README + `LESSONS.md` của project đích) → Plan (chọn workflow có sẵn, cấm tự chế quy trình)
  → Hire → Follow (`hc wait --children`, event-driven, không polling) → Review → Report.
- Trần cứng dạng chữ: tối đa 4 hire làm cùng lúc, tối đa 1 hire đang làm theo mỗi role;
  hành động phá hoại (push, merge, xóa, migration…) phải hỏi người trước.
- Giao thức send-back có cấu trúc: `FAILED / EXPECTED / SAW / FENCE / DEAD ENDS`, ghi lại bằng
  label `office.sendbacks` + `office.saw` trên hire (sống qua compaction). **Luật thoát vòng lặp đã có:**
  SAW lặp lại, hoặc send-back lần 3 → piece `:stuck`, dừng và escalate cho người.
- Multi-boss: mỗi Boss một workflow, giữ run trong label riêng; trước khi hire phải xem run của
  Boss khác (`hc ls`/`hc get`), đụng area thì lấy worktree riêng hoặc hỏi người.
- Merge worktree chỉ khi người đồng ý; phân biệt được tin đồng ý thật của người
  (`[Office] The person accepts…`, không gắn tag) với câu chữ giống hệt nằm trong report của hire
  (gắn tag `<hc from=…>`) — đây là một cơ chế chống giả mạo danh tính đã có sẵn.
- Báo cáo cuối theo mẫu Done / Left / For you.

**`mods/office-workflows/lib.js`** (327 dòng — phần thuần, có test):

- 9 workflow templates (bugfix, feature, clean, optimize, security, retro, refactor, prompt,
  investigation); mỗi step có `role`, `tier` (fast/mid/strong — định tuyến theo tier kiểu Magpie),
  `needs`, `gate` (điều kiện qua bước, dạng chữ), `area`, `check` (lệnh kiểm chứng của step).
- `validateWorkflows()` — kiểm tra cấu trúc **bằng code**: trùng id/piece, step >8 (giới hạn whiteboard),
  `needs` trỏ bước chưa có, và đặc biệt: **hai step cùng role có thể sẵn sàng cùng lúc = lỗi**
  (ép luật "một hire một role" ở tầng template, không chỉ là chữ).
- `readRuns()` / `readySteps()` / `runState()` / `stagesOf()`: panel đọc trạng thái mọi run từ
  label của các Boss (`office.workflow`, `office.plan`, `office.piece`, `office.sendbacks`) —
  tức **labels qua hc chính là shared state** của hệ thống hiện nay.
- `selectWorkflow()`: label thắng, rồi keyword dài nhất, mặc định investigation.

**`mods/office-agents/hiring.js`**:

- `HIRE_FLAGS`: 8 loại agent (claude, codex, agy, gemini, cursor-agent, grok, pi, omp), gần như
  tất cả chạy cờ bypass-permissions (vì hire chạy nền, prompt xin quyền sẽ treo không ai thấy);
  chỉ pi không cần cờ.
- `HIRE_RULES`: bộ luật nhét vào mọi hire trước task (chỉ làm trong Area, không push/cài/xóa,
  không in secret, đọc `LESSONS.md` trước, check xong mới báo cáo qua `hc send`).
- Boss.md quy định thêm: fallback theo tier (agent này chết → agent kế tiếp cùng tier, mỗi agent
  thử 1 lần/piece) và **sticky hire** (step sau cùng role dùng lại hire cũ còn sống, giữ context).

**Các mod/file phụ trợ:**

- `mods/office-agents/usage.js` + `usage-collect.mjs`: usage meter — token/cost theo CLI theo ngày,
  quota probe (agy), đọc transcript. Đây là observability về *chi tiêu*, nhưng theo CLI/ngày,
  **không gắn được vào từng run**.
- `LESSONS.md` (gốc repo + gốc project đích): retro workflow là người viết duy nhất; mỗi lesson
  phải nêu layer sở hữu (harness/loop/graph/memory) và thành ràng buộc ở layer đó (mức L7).
- Test: `test/*.test.mjs` (workflows, lib, usage, search, changes, browser) — mọi thay đổi ở
  `lib.js` đều có chỗ kiểm chứng.

### 1.3 Điểm mềm đã biết (lý do có plan này)

1. **Nhiều luật vẫn là chữ trong boss.md mà Boss tự thực thi** (trần 4 hire, một-hire-một-role
   lúc chạy thật, không đụng file ngoài Area, merge chỉ khi được duyệt…). Herdr core không có
   sandbox/permission system; Claude Code deny rules + PreToolUse hook fail-closed đã được
   kiểm chứng riêng (kit ngày 02/12) nhưng **chưa đóng gói vào repo/mod**.
2. **Evaluation & Observability là lớp mỏng nhất:** panel chỉ cho xem run đang chạy;
   không có run record tích lũy, không metrics, không replay. Đã có bản nháp
   `EVALS-DESIGN.md` (~20 case thật, 5 held-out, grader PASS/FAIL) và issue #2 (brain/ + runs.jsonl)
   nhưng chưa triển khai.

### 1.4 Mục tiêu của plan

Mang các thành phần *control layer* của swarm engineering vào Boss **theo đúng tỉ lệ của Herdr**
(tối đa 4 hire, 1 người duyệt, chạy trên máy của người dùng), với thứ tự ưu tiên:

1. Có dữ liệu run tích lũy (replay-log rút gọn) — nền cho mọi cải tiến đo được.
2. Chuyển dần luật-chữ thành cơ chế code-enforced ở đúng các điểm Herdr cho phép
   (template validation, panel cảnh báo, hook, script kiểm tra diff).
3. Giữ nguyên các luật đứng của chủ repo: template có sẵn, rẽ ngoài template phải báo duyệt,
   maintenance chỉ khi được gọi, LESSONS.md chỉ retro được ghi.

---

## 2. Đối chiếu bài swarm (@Av1dlive) với hệ thống hiện tại

Thang trạng thái: **Có** = cơ chế đã chạy · **Một phần** = có nhưng dạng chữ trong boss.md /
chưa code-enforced · **Chưa có**.

### 2.1 Bảy thành phần control layer

| # | Thành phần của bài | Trạng thái | Hiện có ở đâu / thiếu gì |
|---|---|---|---|
| 1 | Outside proxy + fail-closed filter, zero secret trong sandbox | **Một phần (yếu)** | Không có proxy — Herdr core không có lớp này, hire là tiến trình terminal thật. Secret: chỉ là luật chữ ("never print secrets" trong boss.md + `HIRE_RULES`). Fail-closed: kit guard hook (PreToolUse) đã kiểm chứng ngoài repo ngày 02/12, chưa đóng gói vào mod. |
| 2 | Shared-state DB: claim nguyên tử + lease 5 phút + ghi idempotent | **Một phần** | Shared state = labels qua hc (`office.plan`, `office.workflow`, `office.sendbacks`…), mỗi Boss ghi label của mình nên không ghi đè nhau. Không có claim/lease: chống đụng area giữa các Boss là luật chữ ("lấy worktree riêng hoặc hỏi người"). |
| 3 | Messaging công khai, ngắn + unread-mention commit guard | **Một phần** | Mọi liên lạc đi qua `hc send` về Boss và hiện trên panel cho người xem — không có DM khuất. Nhưng không có "commit guard": không có cơ chế code nào chặn merge khi còn thông tin chưa đọc; merge an toàn nhờ luật "chỉ merge khi người đồng ý" + phân biệt tin `[Office]` thật/giả (điểm này đã rất gần tinh thần của bài). |
| 4 | Merge phía server + trọng tài test thực thi được + review mù khác họ model | **Một phần** | Merge: Boss merge tay, nối tiếp theo từng run — ở quy mô này tương đương merge queue, không cần server. Trọng tài: mỗi step có `check` (lệnh thật) và Boss chạy check **như một job** rồi đọc diff thật trước khi tin — khá mạnh. Review: step review là analyst/strong, khác hire xây dựng, nhưng **không mù và không khác họ model theo thiết kế**; luật sticky còn chủ động cho analyst đã scope quay lại review (giữ context — đánh đổi ngược với "blind review" của bài). |
| 5 | Khởi động theo đợt (staggered waves) + completion suite trước + context flush khi chững điểm | **Chưa có / không áp dụng phần lớn** | Waves: không cần ở trần 4 hire. Completion suite: có mầm — gate + check từng step, workflow refactor có step baseline-tests, bugfix có gate "test fail trước khi fix". Context flush: không có; Herdr giữ session sống và sticky hire là tính năng. Điểm chững được xử lý bằng luật thoát send-back (SAW lặp / 3 lần → `:stuck` + escalate), không phải flush-and-fork. |
| 6 | Định tuyến model theo ghế + wind-down ở 90% ngân sách | **Có (routing) / Chưa có (wind-down)** | Routing theo tier fast/mid/strong + fallback từng tier + sticky đã ở cả `lib.js` lẫn boss.md — tương đương "planner/worker tiers" của bài ở quy mô nhỏ. Wind-down: chưa có trần ngân sách theo run; usage meter đo theo CLI/ngày, không theo run, nên chưa cảnh báo 90% được. |
| 7 | Observability: hidden eval ngoài hộp, replay log, editor agent | **Chưa có (điểm yếu nhất)** | Panel = "editor board" trực tiếp (đọc run đang chạy từ labels). Không replay log/run record, không eval, không held-out. Đã có thiết kế chờ: `EVALS-DESIGN.md` + issue #2 phase 1a/1b. |

### 2.2 Năm kiểu hỏng của swarm — đối chiếu nhanh

| Kiểu hỏng | Mức độ ở Herdr | Cơ chế đang chống |
|---|---|---|
| Clone convergence | Thấp | Một-hire-một-role ép ở tầng template bởi `validateWorkflows()`; các step song song khác role/area (vd build + ui của feature). |
| Context blindness | Trung bình | Task là brief viết sẵn (mẫu Writing a task: Request/Area/Don't touch/Check/Report to); state nằm ở labels ngoài chat; Boss đọc diff thật chứ không tin lời hire. |
| Early stopping | Thấp–trung bình | Hire không tự tuyên bố xong: Boss chạy lại check như job, đọc diff, mới gắn `:ok`. Chất lượng phụ thuộc check của project đích. |
| Stale reads | Trung bình | Multi-boss: Boss phải xem label run khác trước khi hire (luật chữ, chưa có guard lúc merge). Worktree riêng khi đụng area. |
| Stampedes / sit-outs | Gần như không | Trần 4 hire; `hc wait` là event-driven (không polling); hire blocked hiện ở panel "Needs you" cho người. |

### 2.3 Tám shapes & blueprint 6 agent — cái gì áp dụng, cái gì không

- Hệ thống hiện tại về bản chất là **Hierarchy with a lead (shape 5) lai Pipeline (shape 1)**:
  Boss = lead planner không viết code, workflow = pipeline các stage có gate. Đây là shape đúng
  cho quy mô 4 hire — giữ nguyên.
- **Blackboard (shape 4)** tồn tại ở dạng rút gọn: whiteboard `office.plan` + labels là bảng chung
  mà Boss, hire và panel cùng đọc. Không cần task-table/claim như bài.
- **Fan-out/fan-in (shape 2)** bị giới hạn có chủ đích bởi luật một-hire-một-role — chấp nhận,
  vì việc trong office hiếm khi chia lát độc lập thật sự.
- **Không áp dụng**: Debate with referee (shape 3) cho việc thường ngày (tốn token, ít việc cần);
  Peer mesh (shape 6 — ngược kiến trúc Boss/hire); Isolated islands (shape 7 — chống groupthink
  cho search 30–200 agent, vô nghĩa ở 4 hire); Staged planner flush-and-fork (shape 8) ở phần
  flush — xem quyết định D4 ở mục 5.
- **Không áp dụng, nói rõ lý do**: toàn bộ hạ tầng cỡ 50–200 agent của bài — Postgres/5 bảng +
  lease, merge service phía server, VM riêng từng worker, staggered waves, editor agent riêng,
  swarm thuê compute / computer-use swarm. Herdr chạy trên máy cá nhân, trần 4 hire, 1 người
  duyệt: các cơ chế đó tốn công xây và bảo trì hơn hẳn rủi ro chúng xử lý. "Trọng tài" và
  "checkpoint" của bài ở đây tương ứng là: **check thực thi được + gate của workflow** và
  **labels + worktree branch + LESSONS.md** (state nằm ngoài context của agent — đúng tinh thần,
  đúng tỉ lệ).

---

## 3. Phần học từ GEMINI-swarm.md (Antigravity) của chủ repo

`GEMINI-swarm.md` (bản slim, ~57 dòng) và bản đầy đủ `GEMINI.md` (132 dòng) mã hóa cùng một triết lý
từ phía Antigravity — nơi platform đã có sẵn Orchestrator/`/swarm`. Những điểm đáng mang sang Boss:

| Pattern trong GEMINI(-swarm) | Boss hiện tại | Đáng mang sang |
|---|---|---|
| **Một lệnh check duy nhất của repo** làm cổng verifier; chỉ nói "xong" kèm output thật | Mỗi step có slot `check` nhưng là chữ tự do Boss điền theo issue ("the project's own check") | Quy ước hoá: check của step phải là **một lệnh duy nhất, chạy được**, và final report phải dẫn **exit code/output thật** của lần chạy check quyết định — không chỉ "đã kiểm tra". Sửa nhỏ ở boss.md (Review + Final report). |
| **Test mới phải fail trên code cũ trước**, rồi mới pass | Đã có ở gate của bugfix regression ("it failed before the fix") và refactor baseline | Giữ; cân nhắc nâng thành luật chung trong mục Review của boss.md cho mọi piece có test mới, không chỉ bugfix. |
| **Lỗi sửa miệng ≥2 lần → thành lint/test/hook, không viết thêm rule chữ** | Đã có ở tầng retro/L7 (lesson phải thành ràng buộc ở đúng layer) nhưng mới chạy khi retro được gọi | Nối với dữ liệu run (phase 3): SAW lặp **xuyên run** tự động thành đề xuất thay đổi cấu trúc đưa người duyệt — biến luật này từ "nhớ mà làm" thành "số liệu nhắc". |
| `LESSONS.md` chỉ ghi khi đã kiểm chứng, kèm nguồn/ngày | Trùng khớp hoàn toàn (retro là người viết duy nhất, lesson phải truy được về collect report) | Không đổi. |
| Báo cáo trạng thái `done \| needs_input \| blocked` + bằng chứng | Final report Done/Left/For you đã gần | Thêm dòng bằng chứng (check + exit code) là đủ; không đổi format. |
| Loop có ngân sách cứng: tối đa 3 vòng, 2 lần fail giống hệt → dừng | Gần như trùng: SAW lặp hoặc send-back thứ 3 → `:stuck` + escalate | Không đổi — hai hệ độc lập đi tới cùng một con số, đó là tín hiệu tốt. |
| Debug thực nghiệm: chưa reproduce thì chưa sửa | Đã có: step reproduce của bugfix, gate "no files changed" | Không đổi. |
| Task mơ hồ → diễn đạt lại mục tiêu, hỏi từng câu | Đã có: Classify + grill ≤5 câu + prompt workflow (bản Herdr còn chặt hơn: grill qua Boss, không hỏi dồn) | Không đổi. |
| Handoff có cấu trúc (task_id, status, facts, evidence…) | Brief của hire (Writing a task) + format send-back FAILED/EXPECTED/SAW/FENCE/DEAD ENDS đã là handoff có cấu trúc hai chiều | Không đổi. |

**Khác biệt nền tảng cần nhớ:** GEMINI-swarm *bỏ* các mục loop/review/handoff vì platform
Antigravity lo sẵn; Boss của Herdr **chính là** lớp điều phối đó nên không bỏ được mục nào.
Và GEMINI là một file tĩnh cho một repo; Boss là bộ ba boss.md (luật) + `lib.js` (cơ chế + test) +
labels (trạng thái) — mọi nâng cấp phải quyết định rõ nó thuộc lớp nào trong ba lớp đó,
theo đúng nguyên tắc L7: bài học đặt sai lớp sẽ thành lời khuyên, đặt đúng lớp mới thành cấu trúc.

---

## 4. Kế hoạch theo giai đoạn

Nguyên tắc chung: mỗi phase độc lập merge được, test hiện có (`test/*.test.mjs`) phải xanh nguyên,
hàm thuần mới vào `lib.js` thì có test đi kèm trong `test/workflows.test.mjs` / `test/lib.test.mjs`.
Thứ tự ưu tiên: **dữ liệu trước, cơ chế ép buộc sau, tự động hoá cải tiến cuối cùng.**

### Phase 1 — Replay log rút gọn + bằng chứng trong báo cáo (observability nền)

*Mục tiêu:* mọi run kết thúc đều để lại một run record máy đọc được — "replay log" đúng tỉ lệ Herdr —
và báo cáo cuối luôn có bằng chứng kiểm chứng. Phase này **chính là issue #2 phase 1a**,
plan này không tạo đường song song.

Thay đổi cụ thể:

- Tạo `brain/` theo đúng cấu trúc issue #2 đã chốt (`brain/taste.md`, `brain/evals/runs.jsonl`,
  `brain/evals/grader.md`, `brain/evals/cases/`, `brain/evals/log.md`); đưa bản nháp `taste.md`
  và `EVALS-DESIGN.md` từ ngoài repo vào.
- `mods/office-agents/boss.md`: mục Report/Final report thêm (a) bước ghi 1 dòng JSON vào
  `brain/evals/runs.jsonl` với schema đã chốt ở EVALS-DESIGN (date, project, workflow, boss,
  steps[{id,status,sendbacks,saw}], result, duration_min, fallbacks, escalated) — ghi chú rõ đây là
  cơ chế ghi file đầu tiên của hệ thống, chỉ ghi vào repo herdr-office bất kể run làm ở project nào;
  (b) dòng bằng chứng bắt buộc: lệnh check quyết định + exit code cho từng piece `:ok`;
  (c) Boss và hire đọc `brain/taste.md` trước khi bắt đầu (như cách đọc LESSONS.md hiện nay) —
  sửa cả `mods/office-agents/hiring.js` (`HIRE_RULES`) và bản sao ở `mods/office-workflows/hiring.js`
  (hai file là bản sao nguyên văn, test đã canh việc trôi nhau).
- Thêm checker thuần cho format runs.jsonl (parse từng dòng, đúng schema, status thuộc tập hợp lệ)
  vào `test/` để "test đi kèm" như issue #2 yêu cầu.

Tiêu chí nghiệm thu:

- Chạy thử 1 run thật (bugfix trên một project mẫu): xuất hiện đúng 1 dòng JSON hợp lệ trong
  `brain/evals/runs.jsonl`, checker xanh; final report có dòng bằng chứng kèm exit code.
- Toàn bộ test hiện có xanh; `validateWorkflows()` không đổi hành vi.

Rủi ro: bước ghi runs.jsonl vẫn là hành động của Boss theo chữ trong boss.md — Boss có thể quên.
Chấp nhận ở phase 1 (đo tỉ lệ thiếu bằng chính dữ liệu), phase 2 mới thêm panel nhắc/cảnh báo.

### Phase 2 — Chuyển luật-chữ thành cơ chế (code-enforced gates)

*Mục tiêu:* tấn công trực tiếp điểm mềm số 1: các luật an toàn quan trọng nhất có ít nhất một
điểm ép buộc bằng code, thay vì chỉ Boss tự nhớ.

Thay đổi cụ thể (theo thứ tự giá trị):

- **(a) Trọng tài diff-scope chạy bằng code.** Trước khi gắn `:ok`, Boss chạy một job kiểm tra
  diff của piece: danh sách file thay đổi phải nằm trong Area của step. Muốn máy kiểm được thì
  Area phải có cấu trúc: mở rộng mẫu Writing a task trong boss.md — Area khai thêm dạng danh sách
  glob (vẫn giữ mô tả chữ cho hire đọc). Script kiểm tra thuần (nhận diff file list + glob list →
  pass/fail + file lọt ngoài) đặt ở `mods/office-agents/` cạnh `usage-collect.mjs`, có test.
  Boss.md mục Review: thay "read its diff" bằng "chạy job diff-scope; fail = send-back với
  SAW = file ngoài Area".
- **(b) Đóng gói guard hook fail-closed vào repo.** Đưa kit đã kiểm chứng ngày 02/12
  (Claude Code deny rules + PreToolUse hook chặn push/`rm -rf`/đọc `.env`,*.pem,*.key kể cả khi
  `--dangerously-skip-permissions`) thành tài sản chính thức: thư mục template trong
  `mods/office-agents/` (hoặc `brain/` — theo quyết định D6), kèm README áp dụng cho project đích
  và ghi rõ giới hạn: hook ép được hire Claude Code; agy chỉ có `--sandbox` và soft-refuse;
  pi không có permission system (chỉ containment bằng worktree).
- **(c) Cảnh báo ở panel thay cho guard không xây được.** `mods/office-workflows/main.js` +
  hàm thuần trong `lib.js`: từ dữ liệu `readRuns()` hiện có, gắn cờ cảnh báo cho run có
  step `working` quá lâu không đổi trạng thái, hire có `sendbacks ≥ 2` (sắp chạm luật thoát),
  hoặc piece `:ok` mà run record (phase 1) thiếu dòng bằng chứng. Đây là dạng "commit guard"
  đúng tỉ lệ: không chặn được hành động của Boss, nhưng làm vi phạm *hiện hình* cho người.
- **(d) Review khác họ model khi có thể.** Thêm trường tuỳ chọn cho step review trong
  `lib.js` (vd `family: "other"`), `validateWorkflows()` kiểm tra tính hợp lệ, boss.md mục Hiring
  thêm luật khớp tier: step có `family: "other"` thì chọn agent khác họ với agent đã làm piece
  được review, khi brief có ≥2 họ model; chỉ có 1 họ thì giữ nguyên (ghi rõ trong report).
  Cập nhật các template có step review (bugfix, feature, clean, optimize, security, refactor).

Tiêu chí nghiệm thu:

- Test mới cho: diff-scope checker (file trong/ngoài glob, worktree path), validateWorkflows
  với trường `family`, hàm cảnh báo panel (dữ liệu label giả lập). Test cũ xanh toàn bộ.
- Chạy thử: một piece cố tình sửa file ngoài Area bị job diff-scope bắt và bị send-back,
  ghi lại trong runs.jsonl.

Rủi ro: điểm ép buộc trong kiến trúc Herdr có giới hạn thật — mod không chặn được lệnh shell
của Boss, hook chỉ phủ tốt hire Claude Code. Phase này cố ý ghi rõ cơ chế nào là *chặn thật*,
cơ chế nào chỉ là *cảnh báo hiện hình*, tránh cảm giác an toàn giả.

### Phase 3 — Đóng vòng cải tiến bằng số liệu (+ shape tuỳ chọn, chỉ khi được duyệt riêng)

*Mục tiêu:* dùng dữ liệu phase 1–2 để hệ thống tự phát hiện điểm yếu của chính nó —
tương ứng "improvement loop" của cả hai bài, và issue #2 phase 1b/2.

Thay đổi cụ thể:

- Metrics trong Workflows panel (issue #2 phase 1b): hàm tổng hợp thuần trong
  `mods/office-workflows/lib.js` đọc runs.jsonl — step fail/send-back nhiều nhất, SAW lặp lại
  nhất (trong một run và **xuyên run**), tỉ lệ pass/escalate theo workflow, trong 30 ngày.
- Retro nối số liệu: khi một SAW/vi phạm lặp ≥2 lần xuyên run, retro workflow (vốn là người viết
  LESSONS.md duy nhất) nhận thêm đầu vào là bảng metrics và phải đề xuất thay đổi cấu trúc tương ứng
  (thêm check bắt buộc, sửa split rule, thêm never-list) trình người duyệt — cơ chế hoá luật
  "lỗi lặp ≥2 lần thành cơ chế" của GEMINI-swarm ở tầng xuyên-run.
- Chạy bộ eval held-out của EVALS-DESIGN (5 case không dùng khi tuning, mỗi case 3 lượt) —
  chỉ bắt đầu sau khi có ≥2 tuần dữ liệu run thật, khớp điều kiện issue #2 phase 2.
- *Tuỳ chọn, cần duyệt riêng từng mục:* (i) luật flush-and-fork khi `:stuck` (hire mới nhận brief
  FAILED/EXPECTED/SAW/DEAD ENDS trong cùng worktree, trước khi escalate); (ii) thêm shape Debate
  rút gọn cho workflow investigation khi câu hỏi kiến trúc đắt giá (2 analyst khác họ + Boss làm
  trọng tài bằng check/diff, không bỏ phiếu cảm tính).

Tiêu chí nghiệm thu:

- Panel hiện đúng số liệu từ runs.jsonl thật (đối chiếu tay 1 run mẫu); test cho hàm tổng hợp.
- Ít nhất 1 vòng retro chạy bằng đầu vào metrics và cho ra đề xuất cấu trúc có truy vết số liệu.

Rủi ro: dữ liệu run còn mỏng trong vài tuần đầu → metrics dễ gây kết luận vội; held-out eval
tốn token thật — chỉ chạy theo lịch người duyệt, không tự chạy nền.

---

## 5. Quyết định cần chủ repo duyệt

- **D1 — Quan hệ với issue #2:** phase 1 của plan này *là* issue #2 phase 1a (brain/ + runs.jsonl).
  Gộp chung một mạch triển khai, hay tách plan swarm thành mạch riêng sau khi #2 xong?
  (Khuyến nghị: gộp — tránh hai đường cùng sửa boss.md.)
- **D2 — Area có cấu trúc:** chấp nhận khai Area dạng danh sách glob trong task của hire
  để job diff-scope (phase 2a) kiểm được bằng máy không? Đây là thay đổi mẫu Writing a task
  mà mọi hire đều chịu ảnh hưởng.
- **D3 — Review khác họ model:** bắt buộc khi brief có ≥2 họ model, hay chỉ "ưu tiên khi tiện"?
  Lưu ý đánh đổi với luật sticky hiện tại (analyst đã scope quay lại review để giữ context).
- **D4 — Khi `:stuck`:** giữ nguyên luật hiện nay (dừng + escalate cho người), hay thêm một lần
  flush-and-fork (hire mới, brief DEAD ENDS, cùng worktree) trước khi escalate?
- **D5 — Ngân sách theo run:** có đặt trần mềm cho run (thời lượng / số send-back tổng) và cảnh báo
  kiểu "wind-down 90%" ở panel không? Trần token theo run hiện **không đo trực tiếp được**
  (usage meter theo CLI/ngày) — nếu muốn đo đúng phải thêm ghi nhận ở tầng run record (ước lượng),
  có chấp nhận số ước lượng không?
- **D6 — Guard hook đóng gói ở đâu:** vào `mods/office-agents/` như template chính thức của mod,
  vào `brain/` như tài sản hệ thống, hay giữ kit rời ngoài repo như hiện nay (02/12)?
- **D7 — Thêm template/shape mới:** phase 3 có được đề xuất workflow Debate rút gọn cho
  investigation không — đây là thêm template mới, theo luật đứng phải được duyệt riêng.

## 6. Ngoài phạm vi (out of scope) — tường minh

- Outside proxy thật, sandbox/container/VM riêng cho từng hire, tách secret khỏi môi trường hire
  bằng hạ tầng: Herdr core không cung cấp các lớp này; plan chỉ dùng hook + deny rules + worktree
  containment ở mức hiện có.
- Shared-state DB (SQLite/Postgres), claim/lease, merge queue phía server, staggered startup waves:
  hạ tầng cho swarm 50–200 agent, quá cỡ với trần 4 hire.
- Tăng trần hire quá 4, bỏ luật một-hire-một-role, cho hire tự mở subagent/terminal:
  ngược luật đứng của chủ repo.
- Sửa Herdr core, sửa các mod ngoài `office-agents` / `office-workflows` (trừ bản sao
  `hiring.js` vốn phải giữ đồng bộ theo test hiện có).
- Tự chạy eval/retro theo lịch nền: maintenance và eval chỉ chạy khi người gọi, như luật hiện nay.
- Computer-use swarm, swarm đa người dùng, gán công lao (credit assignment): các bài toán mở
  của bài gốc, không thuộc office này.
