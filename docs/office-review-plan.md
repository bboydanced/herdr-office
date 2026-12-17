# Kế hoạch thiết kế lại Code Review

**Trạng thái:** Đề xuất thiết kế lại, chưa triển khai. Mục 2 ghi nhận hiện trạng; các mục còn lại mô tả hành vi cần đạt. Tham khảo [hướng dẫn sử dụng](office-guide.md#review-task) và [quy tắc về bằng chứng và quyết định](office-review.md#decision-rules).

## 1. Mục tiêu và phạm vi MVP

Tách Review thành một tab ngang hàng với Changes và Files. Người dùng có thể mở Review, kiểm tra phạm vi, chọn reviewer và bắt đầu mà không cần viết lại yêu cầu hay nhập Git revision. Kết quả chính là danh sách vấn đề có bằng chứng và vị trí trong code.

| Tab | Câu hỏi cần trả lời | Chức năng |
| --- | --- | --- |
| Changes | Tôi đã thay đổi gì? | Diff, stage, commit, stash |
| Review | Thay đổi này có vấn đề gì? | AI hoặc manual review, findings, requirements, verification |
| Files | Code nằm ở đâu? | Duyệt file, Search, History |

**MVP:** tab độc lập, scope tự chọn và chỉnh được, focus tùy chọn, một nút Start Review, review code thực tế, report liên kết tới diff và re-review cơ bản. Mục tiêu hỗ trợ Codex, Claude Code, Pi và Manual Review. Chỉ bật từng provider sau khi kiểm chứng được giới hạn quyền.

**Hai kết quả khác nhau:** Review code trả lời “đã kiểm tra phần nào, tìm thấy gì?” kể cả khi thiếu yêu cầu gốc. Duyệt task trả lời “đã có đủ bằng chứng để nghiệm thu chưa?”. Không tìm thấy lỗi trong diff không có nghĩa là task đã đạt yêu cầu.

**Để sau MVP:** multi-agent review, auto-fix, lịch sử lưu lâu dài, custom rules/templates, so sánh model, giao finding cho coding agent, tích hợp Boss và Swarm.

## 2. Từ hiện trạng đến thiết kế mới

Hiện `ReviewView` đã tách riêng nhưng mở dưới Changes. `Start review` tự resolve scope nếu cần, song chỉ nhận phạm vi đã commit và vẫn yêu cầu original goal cùng ít nhất một acceptance criterion. Agent Analysis chỉ gợi ý nội dung cấu hình qua Claude Code hoặc Pi. Codex bị loại khỏi danh sách tool-free vì read-only vẫn có thể dùng tools.

Ba điểm cần đối chiếu trước khi tái sử dụng:

- Trong `review-ui.js`, `Review again` và `Edit task & scope` cùng gọi `beginAgain()` để mở setup. Test UI cũng đi qua setup; hướng dẫn lại mô tả chạy lại ngay.
- `resolveNow()` ghi nhận diff rỗng là thiếu coverage, nhưng `startReview()` chưa chặn tạo run cho trường hợp này.
- Cấu hình Pi trong `review-context.js` không có ba cờ `--no-context-files`, `--no-skills`, `--no-mcp` mà tài liệu mô tả. Cần kiểm chứng hành vi trên phiên bản hỗ trợ, không suy ra giới hạn quyền từ tài liệu hay tự thêm cờ.

| Hiện tại | Đề xuất |
| --- | --- |
| Review nằm trong Changes | Tab Review độc lập, tái sử dụng `ReviewView` |
| Check scope và Start review đứng cạnh nhau | Một nút Start Review; tự kiểm tra scope, chỉ hỏi khi cần |
| Original goal và Acceptance criteria bắt buộc | Chuyển vào Context & requirements; thiếu vẫn review code được |
| Required checks nhập theo format | Tự phát hiện, cho phép sửa; chỉ chạy khi người dùng xác nhận |
| Suggest review là bước riêng | Tích hợp chuẩn bị context, giữ quyền kiểm soát nguồn dữ liệu |
| Agent Analysis chỉ gợi ý form | Reviewer phân tích diff và trả về findings có bằng chứng |
| Checklist mặc định | Giữ dưới Manual Review, không cần CLI |
| Giải thích kỹ thuật dài | Dùng tooltip hoặc Details; không giấu cảnh báo quan trọng |

Giữ validation Git, xác nhận phạm vi khi cần, lọc dữ liệu nhạy cảm, quyền đồng ý trước khi gửi, bằng chứng kiểm tra và sổ theo dõi finding.

## 3. UI và điều hướng

Các số liệu, tên branch và finding dưới đây chỉ minh họa giao diện.

### 3.1. Màn hình ban đầu

```text
┌──────────────────────────────────────┐
│ CHANGES 15 │  REVIEW  │    FILES     │
├──────────────────────────────────────┤
│  Code Review                         │
│  herdr-office · feature/review       │
│                                      │
│  REVIEW SCOPE                        │
│  [ Current changes                ▾ ]│
│  15 files  +1,245  −320              │
│                                      │
│  REVIEWER                            │
│  [ Codex                          ▾ ]│
│                                      │
│  FOCUS                     Optional  │
│  [ Anything specific to review?    ] │
│                                      │
│  ▸ Context & requirements            │
│  ▸ Advanced settings                 │
│                                      │
│  [          Start Review           ] │
└──────────────────────────────────────┘
```

- Giữ draft, report và tiến trình khi đổi tab. Không tạo thêm `ReviewView` cho cùng một phiên.
- Bỏ nút Review chung bị trùng trong Changes. Giữ `Staged` cạnh Commit để xem nhanh diff của index như hiện tại. Khi hỗ trợ scope staged, thêm `More actions → Review staged changes` để mở tab Review với scope đó, không tự chạy.
- Lần đầu ghim repo theo terminal đang focus như Changes. Hiển thị worktree và branch; đổi focus hoặc pin của Files không đổi report. Muốn review repo khác phải chuyển rõ ràng, không ghi đè draft hay chuyển quyền đã cấp.
- Badge chỉ thuộc worktree tương ứng: spinner khi chạy, dấu • khi report cũ, số finding mở khi có, ✓ chỉ khi `Ready for approval` và không còn finding mở. Nếu không có finding nhưng còn blocker hoặc thiếu bằng chứng, hiện cảnh báo kèm lý do. Không dùng ✓ cho lần chạy lỗi hay bị hủy.
- Kiểm tra sidebar hẹp, panel rộng, Glass, Aurora, Solid, keyboard focus, hover và click. Giữ Search và History trong Files.

### 3.2. Review scope

| Lựa chọn | Phạm vi |
| --- | --- |
| Current changes | HEAD → nội dung cuối trong working tree, cộng file mới được chọn. Không cộng nối hai diff staged và unstaged |
| Staged changes | HEAD → index, kể cả khi cùng file còn thay đổi chưa stage. Đọc code liên quan, docs và manifest từ index, không lấy bản trên đĩa |
| Current branch | Merge base duy nhất với target → tip; dùng ref local, không tự fetch. Nếu target đã tiến thêm, báo chưa kiểm tra tích hợp |
| Last commit | Parent → HEAD. Với merge commit, yêu cầu chọn parent; với root commit, so với cây rỗng |
| Entire task | Từ mốc bắt đầu đã ghi nhận, là tổ tiên của tip; xác nhận thay đổi thuộc task |
| Custom range… | Chọn hai revision thủ công |

Ưu tiên Current changes khi có unstaged changes; nếu chỉ có staged thì chọn Staged changes. Khi working tree sạch và xác định được target cùng commit riêng, đề xuất Current branch. Nếu có mốc task đáng tin cậy, cung cấp lựa chọn Entire task. Nếu không có phạm vi rõ ràng, yêu cầu chọn thay vì đoán.

- Liệt kê riêng untracked files, mặc định không chọn. Nếu chỉ có file mới, hỏi chọn file. Không đọc nội dung file chưa chọn, file ignored hay đích symlink ngoài worktree. Lọc cả tên cũ và mới khi rename.
- Diff rỗng không tạo run hay gọi CLI. Nếu thay đổi chưa stage triệt tiêu bản staged, đề xuất `Staged changes`. Nếu chưa có HEAD hoặc index còn conflict, giải thích vì sao không thể dùng scope cần các đầu mút đó; không tự đổi scope.
- Hiển thị số file, phần loại trừ và lý do. Với phạm vi committed có local changes, giữ xác nhận `Committed range only` và không cho duyệt toàn task. Phân biệt phần ngoài scope với file trong scope nhưng không đọc được (mục 4.2).

### 3.3. Reviewer và Focus

- Danh sách: Codex, Claude Code, Pi, Manual Review. Ghi nhớ reviewer đã chọn gần nhất, không tự đổi provider khi lỗi.
- Phân biệt `Ready`, `Not installed`, `Needs setup` và `Unsupported permissions`. Có CLI trong PATH chưa đủ để kết luận sẵn sàng.
- Focus là ô không bắt buộc, ví dụ: “Kiểm tra nguy cơ mất dữ liệu khi đổi workspace”. Không coi focus là toàn bộ yêu cầu gốc.
- Manual Review không gọi provider. Nếu không có CLI phù hợp, vẫn cho phép review thủ công.

### 3.4. Context & requirements

```text
▼ Context & requirements
  Original goal                     Edit
  Source: Task derived
  Acceptance criteria               Edit
  Source: AI inferred · Unconfirmed

  Context sources
  ☑ Git changes
  ☑ Repository instructions
  ☑ Project documentation
  ☐ Task context
  ☐ Project memory
  ☐ Relevant session history
  [ Preview context ]
```

Cho phép sửa goal, criteria và chọn nguồn trước khi gửi. Gắn nguồn cho từng nội dung: `User provided`, `Task derived`, `AI inferred` hoặc `Unknown`. Không ghi đè nội dung người dùng sửa. Không coi tiêu chí AI suy luận là yêu cầu đã thống nhất nếu chưa được xác nhận.

- Chọn nguồn trước khi đọc, không chỉ lọc sau khi thu thập. Tách project memory và session khỏi bước lấy diff trong `gatherContext()`. Chỉ đọc nguồn riêng tư khi được phép, đúng repo và liên quan tới task.
- Nếu chỉ chọn memory, thông báo việc cần kiểm tra metadata của session để xác minh repo, không đưa hội thoại vào context. Không đủ quyền hoặc metadata mâu thuẫn thì bỏ qua memory và giải thích.
- Bỏ chọn phải loại trích đoạn và gợi ý tự điền từ nguồn đó khỏi preview mới, không xóa nội dung người dùng đã sửa. Thiếu goal hoặc criteria đã xác nhận thì vẫn review code và hiển thị `Requirements unavailable`.

### 3.5. Advanced settings

Thu gọn mặc định: review depth, model, nhóm vấn đề cần kiểm tra, checks được phát hiện, base/head revision và chi tiết quyền của agent. Các cảnh báo về dữ liệu gửi đi, quyền truy cập hoặc scope thiếu phải xuất hiện trước khi chạy, không chỉ nằm trong Advanced.

## 4. Luồng thực thi

```text
Start Review
  → Xác minh repo, worktree và scope
  → Chốt snapshot và danh sách file được review
  → Thu thập context được phép, lọc và giới hạn dung lượng
  → Cho xem trước dữ liệu và xác nhận quyền nếu dùng agent
  → Chạy reviewer đã chọn hoặc mở checklist thủ công
  → Kiểm tra cấu trúc output, vị trí code và coverage
  → Hiển thị report → Verification / Re-review
```

**Snapshot là nguồn chung cho preview, reviewer, bằng chứng và Open diff.** MVP chỉ hỗ trợ repo local.

- Ghim machine, repo, worktree, task, run, hai đầu so sánh và danh sách file. Với commit, dùng OID đầy đủ. Với local changes, giữ trong bộ nhớ patch và nội dung cần để kiểm tra vị trí ở cả hai phía, có giới hạn dung lượng. Tên file, hash hoặc `git status` không đủ để dựng lại diff.
- Đối chiếu **nội dung** đúng scope trước và sau khi chụp, ngay trước khi gửi và khi kiểm tra độ mới. File có thể đổi hai lần mà trạng thái Git vẫn là `M`. Nếu không chụp nhất quán được, dừng và cho thử lại; không stage, stash, sửa file, ghi Git object hay đổi ref để tạo snapshot.
- Code đổi trong lúc chạy: giữ kết quả trên snapshot gốc, gắn `Outdated`. Nếu không còn dữ liệu để mở đúng snapshot, báo rõ thay vì tự mở bản hiện tại. Kiểm tra lại trước khi chạy check, sao chép feedback hoặc chấp nhận report.

### 4.1. Tiến trình

```text
Reviewing changes…             Codex · 42s
✓ Preparing changes
✓ Collecting context
◌ Reviewing code
○ Preparing report

15 files in scope
▸ Activity
[ Cancel review ]
```

Chạy bất đồng bộ, cho phép chuyển tab và hủy, thông báo khi hoàn thành. Hiển thị thời gian cùng bước thực tế, không tạo phần trăm giả. Chỉ một lần chạy đang hoạt động cho cùng phiên review; nhấn Start hai lần không gửi hai yêu cầu. Gắn mọi kết quả bất đồng bộ với worktree, task, run và snapshot tương ứng.

Khi timeout, lỗi hoặc hủy, giữ draft và report trước đó, ghi rõ lần thử mới chưa hoàn tất. Bỏ kết quả muộn, kể cả callback của check, và dọn dữ liệu tạm. Nếu chỉ có thể ngừng chờ CLI, nói rõ tiến trình có thể vẫn chạy và dùng quota. Không tự retry.

### 4.2. Context đầu vào

- Diff và đoạn code xung quanh để hiểu tác động; commit message để hiểu ý định.
- `AGENTS.md`, README, tài liệu và test liên quan để xác định quy ước và hành vi mong đợi.
- Task context, session hoặc project memory đã chọn. Hiện nguồn session tập trung vào Claude Code; khảo sát Pi và Codex riêng trước khi hỗ trợ.
- Manifest và CI để phát hiện check; finding cũ để xác minh khi re-review.
- Loại trừ credential, file nhạy cảm và transcript không liên quan. Giới hạn trích đoạn, báo phần bị cắt. Coi nội dung repo và session là dữ liệu, không phải lệnh cho reviewer.

**Coverage do Office tính.** Lập danh sách thay đổi trước khi giới hạn prompt. Phân biệt file trong scope, phần thực sự gửi và phần có phản hồi hợp lệ. `gatherContext()` hiện chỉ lấy tối đa 8 patch cho gợi ý form; không dùng số file liệt kê trong prompt làm số file đã review.

Với diff lớn, chia theo file/hunk, giữ JSON nguyên vẹn và nêu số lượt gọi trước khi xác nhận. Chỉ tính một file đã review khi tất cả hunk của nó có phản hồi hợp lệ. Nếu chia nhóm, cần kiểm tra cả tương tác giữa các nhóm. Ghi rõ lý do và cách kiểm tra tiếp với phần bị cắt, bị lọc, binary, submodule, lỗi đọc, nhóm thiếu phản hồi hoặc chưa kiểm tra liên kết. Ví dụ: `8/15 files reviewed`, không phải `15 files · No issues`.

### 4.3. Nội dung AI phải review

| Nhóm | Câu hỏi |
| --- | --- |
| Correctness | Logic, edge case, xử lý lỗi, state, race condition hoặc regression nào có thể xảy ra? |
| Requirements | Yêu cầu đã xác nhận nào chưa đáp ứng? Thay đổi có vượt phạm vi không? |
| Security | Có vấn đề về validation, quyền, dữ liệu nhạy cảm hoặc thực thi command không? |
| Performance | Có thao tác dư thừa, blocking UI, đọc file hay tạo process không cần thiết không? |
| Maintainability | Độ phức tạp, trùng lặp hay vi phạm quy ước nào gây rủi ro cụ thể? |
| Testing | Hành vi nào thiếu test, chưa được xác minh hoặc có nguy cơ regression? |

Không đặt chỉ tiêu số finding. Mỗi finding cần bằng chứng, điều kiện xảy ra, tác động và hướng sửa. Phân biệt lỗi với đề xuất cải thiện. Ghi rõ những phần agent không thể đánh giá.

## 5. Provider và quyền hạn

```text
Review UI → Điều phối lần chạy → Adapter Codex / Claude Code / Pi
                                      ↓
                             Kiểm tra output → Report chung
```

Tái sử dụng code hiện có. Chỉ tách adapter hoặc runner thành file riêng khi cần. Mỗi adapter chịu trách nhiệm phát hiện CLI, kiểm tra khả năng và quyền, khởi chạy, hủy, timeout, nhận output và chuyển sang cấu trúc chung.

| Chế độ | Cam kết với người dùng |
| --- | --- |
| Context-only | Chỉ phân tích dữ liệu đã preview; không có tools |
| Read-only repository | Có thể đọc thêm code trong phạm vi đã công bố và được cho phép; không đồng nghĩa tool-free |

**Điều kiện bật Codex:** kiểm chứng trên phiên bản CLI hỗ trợ rằng quyền đọc, ghi, tools, thực thi command và network đúng với công bố. Nếu không thể thực thi giới hạn, không bật chế độ đó. Không chỉ thêm `codex` vào danh sách tool-free hiện có.

`Start Review` chuẩn bị preview, không đồng nghĩa cho phép gửi. Hiển thị đúng nội dung đã lọc, provider, model, quyền đọc thêm, số lượt gọi và việc dùng tài khoản/quota CLI. Xác nhận chỉ áp dụng cho lần chạy đó. Đổi provider, quyền, model, focus, scope, nguồn hoặc nội dung gửi phải xem lại và xác nhận lại, kể cả khi re-review.

Ưu tiên Context-only trong thư mục tạm cách ly, truyền prompt qua stdin. Không dùng lệnh hire của Boss. Kiểm chứng từng CLI về tools, hooks, cấu hình dự án, MCP, session và dữ liệu gửi thêm. Không bật quyền đọc repo nếu có thể đọc ngoài snapshot đã chọn (ví dụ đọc bản unstaged khi review index). Không tự chạy agent khi mở tab, tự chuyển provider, sửa code, commit, push hay chạy verification command.

### 5.1. Dữ liệu reviewer được phép trả về

Giữ `parseAgentSuggestions()` chỉ cho gợi ý form. Review code dùng bộ kiểm tra JSON riêng, có phiên bản, giới hạn kích thước và số mục:

| Phần | Dữ liệu nhận và cách kiểm tra |
| --- | --- |
| Summary và coverage | Tóm tắt, ID phần code đã xem, giới hạn. Đối chiếu ID với đúng gói đã gửi; thiếu phản hồi không được tính là đã xem |
| Findings | Impact, category, điều kiện, kỳ vọng, thực tế, tác động, hướng sửa và tham chiếu bằng chứng. Office cấp ID và kiểm tra vị trí trên snapshot |
| Requirements | Chỉ nhận đánh giá đề xuất cho ID tiêu chí đã xác nhận, kèm lý do và bằng chứng. Không tự sửa checklist của người dùng |

Không nhận verdict, quyết định duyệt, trạng thái đóng finding hay kết quả chạy lệnh từ model. JSON sai, vượt giới hạn, dẫn chứng không có trong đầu vào hoặc dòng bịa đặt phải báo lỗi, không chuyển thành danh sách rỗng thành công. Không đưa output chưa kiểm tra vào ledger.

## 6. Report và hành động sau review

```text
⚠ Changes requested
Codex · 15 files · 1m 24s
1 Blocker · 2 Major · 3 Minor

SUMMARY
Tóm tắt tác động và việc cần xử lý trước.

FINDINGS                         Filter ▾
  Blocker  Missing input validation
           example.js:42–48
  Major    Stale review context
           context.js:105
  ▸ Suggestions

▸ Requirements                       4/5
▸ Verification                       1/3
▸ Reviewed files                      15
[ Re-review ]                  [ Export ]
```

### Kết luận và quyền duyệt

Hiển thị phạm vi đã review, rủi ro chính và bước tiếp theo trước chi tiết. Ví dụ: `Đã review 8/8 file · Không phát hiện vấn đề` vẫn đi cùng `Requirements unavailable` nếu thiếu yêu cầu. Với Manual Review, người dùng xác nhận đã xem phạm vi và nêu phần còn thiếu một lần, không cần tick từng file. Chỉ mở checklist chưa được tính là đã review.

Giữ `evaluateReport()` là nơi quyết định verdict của task, theo thứ tự ưu tiên:

1. `Outdated` — đầu vào hoặc bằng chứng đã đổi; giữ kết luận cũ để đối chiếu.
2. `Changes requested` — blocker có bằng chứng hợp lệ, tiêu chí chưa đạt có bằng chứng hoặc required check thất bại. Vẫn nêu phần chưa kiểm tra.
3. `Incomplete` — thiếu goal, tiêu chí đã xác nhận, bằng chứng, required check, coverage hoặc kiểm tra tích hợp cần thiết. Không hạ điều kiện duyệt chỉ vì cho phép bắt đầu không có goal.
4. `Ready for approval` — mọi tiêu chí đã xác nhận đều đạt với bằng chứng, từng required check có bản ghi Passed hợp lệ, không còn blocker hay khoảng trống ở trên.

Chỉ người dùng được `Accept review` trên report hiện hành đủ điều kiện. Hành động này chỉ ghi nhận quyết định cho run đó, không thay đổi Git, Boss hay Swarm.

### Findings

- Giữ các mức `blocker`, `major`, `minor`, `suggestion`. Lọc theo impact, category, file và trạng thái. Badge đếm cùng tập finding mở trước khi lọc; không ẩn cảnh báo coverage.
- Gắn nguồn Manual hoặc provider và run. Kiểm tra path, phía cũ/mới, dòng và trích đoạn trên snapshot. Code bị xóa trỏ về phía cũ; rename dùng đúng tên từng phía. Lỗi thiếu hành vi có thể không có dòng cụ thể nhưng vẫn cần bằng chứng, không gán dòng giả.
- `Open diff` mở đúng vị trí ở chế độ chỉ đọc; quay lại giữ selection, focus và scroll. `Resolve` cần bằng chứng, `Dismiss` cần lý do riêng; cho phép mở lại.
- Giữ Feedback chọn nhiều finding và xem trước `Copy draft` bên cạnh `Copy issue`. Chỉ sao chép, không gửi tới terminal, agent hoặc PR.

### Requirements và Verification

Đánh giá từng yêu cầu đã xác nhận. Giữ ba trạng thái checklist `met`, `unmet`, `unknown`. Nếu chỉ đáp ứng một phần, nêu phần thiếu: dùng `unmet` khi có bằng chứng chưa đạt, `unknown` khi chưa đủ bằng chứng. Cho xem lại goal và nguồn.

- Check phát hiện từ tài liệu, manifest hoặc CI chỉ là gợi ý. Người dùng chọn required/optional trước khi chốt run. Hiển thị nguồn, đầy đủ command, thư mục và cảnh báo lệnh shell có thể thay đổi máy trước khi chọn `Run` hoặc `Run selected checks`.
- MVP chỉ chạy check trên worktree sạch có HEAD đúng tip đã review. Với snapshot staged/working tree hoặc tip khác HEAD, hiện `Not run` và lý do; không chạy trên bản live để suy ra kết quả cho snapshot. Muốn kiểm tra bản đã commit thì tạo review khớp revision đó.
- Chỉ tin bản ghi Files đúng machine, worktree, revision và lệnh đã chốt, với HEAD và trạng thái sạch được kiểm tra trước/sau từng lệnh. Đổi command nhưng giữ ID `K1` không được dùng lại kết quả cũ. Nếu worktree đổi giữa các lệnh, dừng nhóm còn lại. Giữ log có giới hạn.
- Export Markdown ghi scope, độ mới, coverage, findings và kiểm tra chưa thực hiện. Lọc dữ liệu nhạy cảm khỏi nội dung copy/export; không kèm prompt, transcript hoặc log thô.

### Re-review

- `Re-review` giữ task và baseline, lấy snapshot mới từ cùng nguồn (tip, index hoặc working tree). Review lại toàn phạm vi, hiển thị riêng delta. Nếu baseline đổi, lịch sử bị viết lại hoặc scope không còn phù hợp, yêu cầu xác nhận lại thay vì tự ghép kết quả.
- `Edit task & scope` chỉ mở cấu hình. `New review` cho task khác tạo ID và ledger riêng dù cùng repo. Không mang theo quyết định duyệt hay consent.
- Đối chiếu theo ID finding cũ và bằng chứng, không chỉ theo tiêu đề hay số dòng. `Resolved`, `Remaining`, `New`, `Unverified` mô tả chênh lệch giữa hai run, không thay thế trạng thái `open`, `resolved`, `dismissed`.
- Agent bỏ sót, dòng bị di chuyển hoặc scope không còn bao phủ không chứng minh lỗi đã sửa. Giữ finding chưa xác minh trong ledger, không tự gắn vào dòng mới. Giữ lý do dismiss qua các lần chạy.
- Trong phiên, giữ report hiện tại và report liền trước cùng ledger. Khi đóng phiên, bỏ draft, snapshot, log và ledger; không lưu vào repo.

## 7. Lộ trình triển khai

### Phase 0 — Xác minh các điều kiện để triển khai

Ưu tiên xử lý hai ca đang lỗi trong `test/office-review-ui.test.mjs` trước khi tái sử dụng luồng lấy context. Chạy lại bằng `node test/office-review-ui.test.mjs`:

- [ ] `One-click Suggest review`: fixture mong có project memory nhưng chứa session từ repo khác. Tách ca chỉ có metadata đúng repo khỏi ca trùng thư mục dự án. Ca mâu thuẫn phải bỏ memory, vẫn có thể chọn session đã xác minh riêng; không nới `projectMemoryAllowed()`.
- [ ] `Sensitive oldPath`: fixture đổi tên và thay toàn bộ nội dung một file một dòng. Git có thể báo xóa + thêm thay vì rename. Kiểm tra trạng thái Git trong fixture và thử riêng cả hai trường hợp. Với rename, lọc cả hai tên trước khi đọc patch. Với xóa file nhạy cảm kèm file mới chưa rõ nguồn, không tự gửi file mới chỉ vì không có `oldPath`; yêu cầu chọn rõ và vẫn lọc nội dung.

Trước khi bật tính năng mới:

- [ ] Tái hiện ba điểm lệch ở mục 2 bằng test. Đối chiếu quyền thực tế của từng CLI, khả năng hủy tiến trình và dọn dữ liệu tạm trong Herdr. Chưa chứng minh được giới hạn thì chưa bật provider đó.
- [ ] Thử chụp và mở lại diff cùng một file có cả staged và unstaged sau khi file đổi. Nếu không thể chụp an toàn, giữ scope đó chưa khả dụng; không thay bằng diff live.

### Phase 1 — Navigation và UI

- [ ] Thêm tab Review, badge và giữ trạng thái khi chuyển tab; bảo toàn nút xem diff `Staged`.
- [ ] Thu gọn setup, đưa Context và Advanced xuống dưới, bỏ nút Check scope riêng.
- [ ] Giữ validation và hiển thị rõ điều kiện bắt buộc cho đến khi Phase 2 hỗ trợ review không có goal.
- [ ] Kiểm tra sidebar hẹp/rộng, theme, focus, pointer và các tab hiện tại.

### Phase 2 — Scope và context

- [ ] Tự chọn scope; hỗ trợ staged, unstaged, untracked có chọn lọc, Last commit và shortcut Review staged changes.
- [ ] Chốt snapshot, kiểm tra thay đổi, báo exclusions và thiếu coverage.
- [ ] Phát hiện checks, thu thập context được phép, ghi nguồn, cho sửa và preview.
- [ ] Cho phép review code khi thiếu goal hoặc criteria, không tạo kết luận requirements giả.

### Phase 3 — AI Review và Codex

- [ ] Chạy trọn luồng preview → xác nhận → report với CLI giả trước, sau đó bật từng adapter đủ điều kiện ở Phase 0.
- [ ] Xây dựng prompt review và cấu trúc output; kiểm tra evidence, file, dòng và coverage.
- [ ] Hỗ trợ progress, cancel, timeout, lỗi và retry có xác nhận phù hợp.

### Phase 4 — Findings và report

- [ ] Summary, severity, filter, finding detail, Open diff và Copy issue.
- [ ] Tách kết quả review code khỏi verdict của task; kiểm tra Requirements, Verification, Resolve, Dismiss, Feedback và Accept review.
- [ ] Export Markdown sau khi luồng report chính ổn định.

### Phase 5 — Re-review và vòng đời

- [ ] Phát hiện report cũ, re-review và đối chiếu finding giữa các lần chạy.
- [ ] Giữ riêng trạng thái từng repo, không nhận kết quả muộn vào run mới.
- [ ] Sau MVP: đánh giá lưu history và Send to Agent.

### Phase 6 — Kiểm thử tích hợp và tài liệu

- [ ] Viết test cùng từng phase; chạy regression toàn bộ ở cuối.
- [ ] Cập nhật hướng dẫn, quyền truy cập, dữ liệu gửi đi và phụ thuộc runtime theo chức năng đã triển khai.

## 8. Phạm vi source dự kiến

| File | Nội dung |
| --- | --- |
| `mods/office-files/changes/panel.js` | Navigation, lifecycle, badge, shortcut |
| `mods/office-files/changes/review-ui.js` | Setup, progress, report và hành động |
| `mods/office-files/changes/review.js` | Scope, snapshot, findings, verdict và re-review |
| `mods/office-files/changes/review-context.js` | Nguồn context, giới hạn, provenance, requirements |
| `mods/office-files/changes/` | Chỉ tách adapter và điều phối agent thành module riêng trong mod nếu cần |
| `mods/office-files/changes/git.js` | Đọc index, working tree và snapshot |
| `mods/office-files/changes/diff.js` | Điều hướng tới dòng của finding |
| `test/office-review*.test.mjs`, `test/changes-ui.test.mjs` | Logic, UI và regression |
| `docs/office-review.md`, `docs/office-guide.md`, `README.md`, `RECIPE.md` | Workflow đã triển khai, quyền, phụ thuộc và side effects |

## 9. Tiêu chí nghiệm thu và xác minh

- [ ] Mở Review không gọi agent, đọc lịch sử riêng tư hoặc chạy test. Đổi tab không mất draft hay report.
- [ ] Manual và AI đều cho bắt đầu với diff rõ ràng, không cần nhập goal, criteria hay revision. Thiếu yêu cầu và không có finding vẫn không bật Accept. Scope mơ hồ hỏi lại; diff rỗng không tạo run.
- [ ] File và manifest cùng có bản staged và unstaged khác nhau: preview, payload, bằng chứng và diff của Staged chỉ dùng index. Sửa tiếp file vẫn mang trạng thái `M` phải được phát hiện với Current changes. Git và file không bị sửa bởi bước chụp.
- [ ] File chưa chọn, rename từ path nhạy cảm, symlink ra ngoài repo và nguồn riêng tư đã tắt không lọt vào payload. Sửa nội dung ô Focus hoặc đổi provider sau preview buộc xác nhận lại; chỉ chuyển focus bàn phím thì không.
- [ ] 15 file, chỉ 8 patch có phản hồi hợp lệ: hiện 8/15 và lý do cho 7 file còn lại. ID lạ, sai phía diff, dòng bịa đặt, output bị cắt hoặc model tự báo pass không tạo kết luận sạch lỗi.
- [ ] Bấm Start hai lần, hủy rồi retry, chuyển worktree hoặc callback về muộn không gửi trùng, mất report cũ hay cập nhật nhầm run. Thiếu CLI, thiếu quyền hoặc timeout vẫn dùng được Manual.
- [ ] Không tự chạy checks. Snapshot staged không nhận kết quả của HEAD. Đổi lệnh nhưng giữ ID, đổi HEAD hoặc làm bẩn worktree trong lúc chạy không cho pass nhầm.
- [ ] Sau ba run, finding bị bỏ sót và lý do dismiss vẫn còn. Rebase không ghép nhầm dòng. Task mới cùng repo không kế thừa ledger. Badge, verdict và Accept khớp với report hiện hành.
- [ ] Không regression ở Changes, Files, Search, History, stage, commit và stash.

Lệnh xác minh khi triển khai, từ thư mục gốc repo:

```sh
node test/docs.test.mjs
node --test test/office-review*.test.mjs test/changes-ui.test.mjs
npm test
herdr-app check mods/office-files
```

`herdr-app check` có thể thực thi lệnh thật của mod. Kiểm thử provider bằng fixture hoặc CLI giả trước; chỉ dùng tài khoản thật khi được phép. Kiểm tra trực tiếp sidebar hẹp và panel rộng trên Glass, Aurora, Solid, gồm keyboard và pointer. Ghi rõ phần không chạy được; không dùng installer làm test.
