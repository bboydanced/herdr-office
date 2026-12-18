# Herdr Office · Công việc hằng ngày với nhiều agent

**Khuyến nghị:** dùng **Peek** khi chỉ cần xem việc khác, thêm **Back to last desk** khi phải chuyển hẳn sang việc khác. Giữ thao tác này độc lập với Boss và Swarm để dùng được cả khi làm trực tiếp với một agent.

Trong 171 lần quay lại một thư mục đã làm trong ngày, **136 lần (80%) có dạng A → B → A**. Trong số đó, 101 lần quay lại đúng phiên ở A. Vì vậy, ưu tiên đưa người dùng về đúng terminal đang mở trước khi xây thêm bảng quản lý task hay cơ chế khôi phục hội thoại.

## 1. Dữ liệu quan sát

Khoảng khảo sát: **19/11–18/12/2026**, đến thời điểm khảo sát chiều 18/12, theo giờ máy local (UTC+7). Có 20 ngày ghi nhận hoạt động. Đây là lịch sử của các CLI và IDE trên máy, không phải nhật ký thao tác riêng trong Herdr.

| Nguồn | Ngày có dữ liệu | Phiên | Lượt đầu vào | Lượt sau lọc | Chủ đề nổi bật sau lọc |
|---|---:|---:|---:|---:|---|
| Claude Code | 20 | 283 | 1.510 | 1.243 | UI (199), môi trường local (167), lỗi và chỉnh sửa (162), điều tra (157) |
| Antigravity | 14 | 77 | 413 | 387 | Tài liệu và task (67), API và dữ liệu (66), lỗi và chỉnh sửa (66), vận hành (57) |
| Pi | 9 | 51 | 298 | 279 | 210 lượt trong thư mục Herdr Office; thường gặp kiểm tra, Boss, Swarm và hành vi UI |
| Codex | 7 | 15 | 45 | 37 | API và dữ liệu (10), lỗi và chỉnh sửa (10), điều tra (9), review (6) |
| Oh My Pi | 1 | 2 | 14 | 14 | Cả 14 lượt trong Herdr Office; chưa đủ dữ liệu để kết luận về thói quen |
| **Tổng** | **20 ngày riêng biệt** | **428** | **2.280** | **1.960** | **16 ngày có ít nhất hai agent khác loại, 10 ngày có ít nhất ba** |

Các con số cho thấy nhiều công cụ cùng xuất hiện trong ngày. Chúng không chứng minh các agent chạy đồng thời, giao việc cho nhau hay công cụ nào làm tốt hơn. Không nên cố định một CLI làm người viết và một CLI làm người review chỉ từ tần suất này.

### Cách chuyển việc

Claude Code có trường thư mục làm việc nhất quán nên được dùng riêng cho phần này. Sau khi loại các dòng bắt đầu bằng `/` hoặc `!`, còn **1.360 lượt, 261 phiên, 26 thư mục**. Một thư mục không nhất thiết là một repository hay một Space.

| Quan sát | Kết quả | Ý nghĩa với Herdr Office |
|---|---:|---|
| Số thư mục khác nhau mỗi ngày | 2–7; 12/20 ngày có ít nhất 4 | Nên gom các repo liên quan theo sản phẩm thay vì gom theo tên CLI. |
| Hai lượt liên tiếp khác thư mục trong cùng ngày | 231 lần; 183 lần cách nhau tối đa 15 phút | Giảm thao tác tìm lại tab khi có việc xen ngang. |
| Quay lại thư mục đã dùng trước đó trong ngày | 171 lần; 120 lần cùng phiên gần nhất tại đó | Ưu tiên terminal còn sống hơn tạo phiên mới. |
| Quay lại ngay sau một thư mục khác, A → B → A | 136 lần; trung vị 9 phút từ lượt cuối ở A tới lượt trở lại | Một thao tác quay lại có ích hơn danh sách lịch sử dài cho trường hợp phổ biến nhất. |
| Hai thư mục khác nhau có cùng thư mục cha | 95/231 lần chuyển | Dùng Groups cho UI, API, Console, Docker và Infra liên quan; không tự ghép chỉ vì chung thư mục cha. |

**Kiểm tra ảnh hưởng của việc phát triển chính Herdr Office:** khi bỏ các đường dẫn chứa `herdr-office` hoặc có tên thư mục cuối chứa `swarm`, còn 120 lần quay lại, trong đó 91 lần vẫn là A → B → A. Ngược lại, 24 yêu cầu ngắn chỉ mang nghĩa cài lại đều thuộc Herdr Office. Không nên thêm nút chạy installer cho mọi Space.

## 2. Những việc lặp lại và cách làm ngay

Trong 1.960 lượt sau lọc, **1.396 lượt (71%) dài không quá 100 ký tự**. Các yêu cầu ngắn thường cần ngữ cảnh của phiên đang làm. Bấm đúng desk quan trọng hơn gửi thật nhanh một câu chung chung.

| Công việc | Dấu hiệu trong lịch sử | Cách dùng Office hiện tại |
|---|---|---|
| Đối chiếu UI với thiết kế và dữ liệu | 269 lượt về UI, 43 lượt nhắc Figma; 38 phiên có cả UI và API trong mẫu ngoài Office có thư mục xác định | Nhóm các Space cùng sản phẩm. Giữ UI ở terminal chính, mở Peek của agent API để đối chiếu. Dùng Files xem ảnh và Search tìm component. |
| Điều tra lỗi trước khi sửa | 260 lượt có từ khóa kiểm tra hoặc phân tích; 166 lượt có từ khóa giới hạn phạm vi hoặc xác nhận | Gửi yêu cầu chỉ đọc cho agent đang có ngữ cảnh. Yêu cầu bằng chứng `file:line`, cách tái hiện và phần chưa xác minh. Quyết định sửa ở lượt sau. |
| Theo task, backlog và tài liệu | 222 lượt liên quan tài liệu hoặc kế hoạch, trong đó 118 lượt nhắc task, ticket, backlog, issue hoặc phase | Ghim Files vào repo chứa tài liệu, mở Markdown làm đối chứng. Dùng whiteboard khi giao Boss; dùng Swarm khi thực sự cần chia worktree. |
| Kiểm tra môi trường và vận hành | 247 lượt về local, 217 lượt về log, hạ tầng hoặc môi trường triển khai | Tách Space Infra khỏi UI/API. Đọc cấu hình, phân tích log đã che dữ liệu và soạn lệnh để duyệt; không biến yêu cầu phân tích thành lệnh chạy thật. |
| Kiểm thử, review và chốt thay đổi | 105 lượt nhắc test, 57 lượt nhắc review, 91 lượt nhắc commit | Xem Changes theo repo đang focus, chọn đúng phạm vi test trong container. Review bằng bản nháp có thể sửa. Xem **Staged** trước khi quyết định commit. |

### Ví dụ một lượt làm việc

1. **Đang sửa UI:** mở Space Front UI, giữ agent chính và diff tại đây. Mở tài liệu yêu cầu trong Files nếu cần đối chiếu.
2. **Cần xác nhận dữ liệu API:** mở Peek của agent API. Nếu chỉ cần đọc câu trả lời, đóng Peek và tiếp tục tại UI. Nếu phải điều tra sâu, dùng **Go to desk** để chuyển hẳn.
3. **Một agent khác đang chờ:** xem **Needs you → Inspect**, kiểm tra đúng Space, branch và câu hỏi rồi tự trả lời. Không dùng Quick Reply để duyệt quyền.
4. **Quay lại UI:** chọn đúng desk cũ ở sidebar. Trước khi review, kiểm tra repo và branch: cây Files có thể vẫn ghim vào tài liệu, nhưng **Changes và Review theo pane đang focus**.
5. **Kết thúc:** ghi rõ đã sửa gì, test nào đã chạy, kết quả, phần chưa kiểm tra và bước cần quyết định. `Done` của agent không đồng nghĩa test đã pass hay được phép commit.

### Mẫu dùng lại, không cần sửa code

[Quick Replies](../mods/office-agents/replies.json) hiện có cả câu yêu cầu chạy test và commit. Với cách làm việc thường chia từng bước, nên cân nhắc các câu ngắn dưới đây cho cấu hình **cá nhân**, không đổi mặc định của repo:

| Khi cần | Nội dung gợi ý |
|---|---|
| Xác định nguyên nhân | Chỉ phân tích. Nêu nguyên nhân và file:line, chưa sửa. |
| Kiểm soát phạm vi | Liệt kê file cần sửa và test liên quan. Chờ tôi xác nhận. |
| Kiểm tra tiến độ | Đã xong gì, còn vướng gì, cần tôi quyết định gì? |
| Chốt kết quả | Nêu test đã chạy, kết quả và phần chưa kiểm tra. |
| Bàn giao | Tóm tắt việc đang làm và bước tiếp theo. Không sửa thêm. |

Desk nhận tối đa 8 câu, mỗi câu tối đa 80 ký tự. **Bấm là gửi kèm Enter**, không phải điền bản nháp. Chỉ dùng với đúng agent đang nhận hội thoại, không dùng với shell. Với yêu cầu dài hoặc có tham số, soạn bản nháp và đọc lại trước khi gửi.

## 3. Khoảng trống nên xử lý

### Ưu tiên 1 — Back to last desk

`agent.prev` đi theo thứ tự hiển thị trên sidebar. Nếu thứ tự là UI, Console, API và vừa đi từ UI sang API, lệnh này có thể đưa về Console. **Back to last desk** cần quay về UI, kể cả khi cả UI và API dùng cùng một CLI.

- Chỉ nhớ desk agent đang focus và desk agent trước đó trong cửa sổ hiện tại. Không cần lưu transcript, prompt, clipboard hoặc lịch sử lâu dài.
- Chỉ cập nhật khi focus thật sự chuyển sang desk khác. Hover, Peek, mở Files, chuyển bộ lọc và thông báo `Needs you` không được thay đổi đích quay lại.
- Hiển thị Space, tab và agent đích trước khi bấm. Dùng lại `agent.focus` sau khi kiểm tra đúng terminal còn tồn tại. Không đoán theo tên tab, tên CLI hay thư mục.
- Nếu đích đã đóng, đã đổi danh tính hoặc máy mất kết nối, vô hiệu hóa thao tác. Không tự chạy `/resume`, mở CLI, gửi prompt hay bấm Enter.

**Tiêu chí chấp nhận:** từ UI chuyển sang API rồi quay lại đúng pane UI bằng một thao tác; bấm lần nữa trở lại API. Mở Peek của Console ở giữa không làm thay đổi cặp này. Đóng UI rồi bấm quay lại không được đưa người dùng sang một terminal khác.

### Ưu tiên 2 — Bàn giao ngắn cho agent làm trực tiếp

Có 51/171 lượt trở lại thư mục nhưng không dùng cùng phiên gần nhất. Đây là lý do để thử mẫu bàn giao trước, chưa phải bằng chứng cần tự đồng bộ hội thoại giữa các CLI.

Dùng mẫu dưới đây trong phiên cũ, kiểm tra và chỉ chuyển phần cần thiết sang phiên mới. Đây là ví dụ giả lập, không trích lịch sử thật:

> - **Mục tiêu:** giữ bộ lọc khi chuyển trang danh sách.
> - **Đã xác minh:** UI gửi thiếu tham số ở trang thứ hai. Chưa sửa API.
> - **Đã kiểm tra:** đã đọc diff phía UI; chưa chạy test.
> - **Bước tiếp:** đối chiếu contract API. Chỉ đọc, chưa commit.

Nếu mẫu này được dùng thường xuyên, thêm **Copy handoff** cho phần người dùng chọn trong desk hiện có. Cho xem và sửa trước khi sao chép; không đọc toàn bộ terminal, không tự gửi sang agent khác. Không tạo board mới cho việc đã có trong Swarm.

### Chưa cần làm

- Không thêm dashboard thống kê, dịch vụ đọc lịch sử nền hay cơ chế tự phân công theo CLI. Số lượt đầu vào không đo năng suất hoặc thời gian tiết kiệm.
- Không tự động gọi agent để tóm tắt mỗi lần chuyển Space. Việc đó có thể gửi mã nguồn sang provider và tiêu quota cho một lần xem nhanh.
- Không tạo phím tắt tự duyệt, chạy AWS, deploy, cài lại, commit hoặc push. Mẫu yêu cầu chỉ đọc là hướng dẫn cho agent, không phải sandbox.

## 4. Đối chiếu với repository

Mốc tham chiếu: `38a6b4e`. Trong lúc khảo sát, working tree còn có thay đổi về ghim Space, lọc agent ở sidebar, chuyển tới `Needs you`, lịch sử và mẫu lệnh Boss, Quick Replies ở menu, Review presets và số file thay đổi. Đây là thay đổi đang làm, **chưa xác nhận đã cài hoặc chạy được**. Không đề xuất xây lại các chức năng đó.

| Nội dung cần đối chiếu | Tài liệu hoặc mã nguồn |
|---|---|
| Space, tab, pane, Boss và Swarm | [Kiến trúc Office](office-architecture.md), [Spaces](../mods/office-spaces/main.js) |
| Điều hướng agent và Peek | [Hướng dẫn Office](office-guide.md#the-office-panel), [Office Agent](../mods/office-agents/main.js), [Desk](../mods/office-agents/desk.js) |
| Giới hạn Quick Replies và xác nhận | [parseReplies](../mods/office-agents/lib.js), [Needs you](office-guide.md#needs-you) |
| Repo đang focus, diff và review | [Files và Git](office-guide.md#files-and-git), [Review](office-review.md), [Review UI](../mods/office-files/changes/review-ui.js) |

## 5. Cách đọc số liệu và giới hạn

- Nguồn: lịch sử đầu vào Claude Code và Codex; tin nhắn vai trò `user` trong Pi và Oh My Pi; phần yêu cầu người dùng của các bản ghi `USER_INPUT` trong transcript đầy đủ đọc được của Antigravity. Đơn vị phiên theo CLI, với Pi và Oh My Pi dùng file phiên. Không cộng ngày trùng giữa các công cụ.
- Khi phân loại chủ đề, chuẩn hóa chữ, dấu tiếng Việt và khoảng trắng; bỏ dòng trống, lệnh bắt đầu bằng `/` hoặc `!`, một số placeholder, markup và chỉ thị điều phối tự sinh nhận diện được. Vẫn có thể còn nội dung tự sinh. Một lượt có thể khớp nhiều nhóm; không cộng các nhóm thành số task.
- Mẫu ngoài Office có thư mục xác định gồm 1.116 lượt sau lọc trong 194 phiên. Không gán thư mục cho Antigravity nếu không xác định được. Cùng một phiên nhắc UI và API không nhất thiết là cùng một ticket.
- Khi đo chuyển việc, sắp xếp lịch sử Claude Code theo thời gian trong từng ngày và gộp các lượt liền nhau cùng thư mục. A → B → A là ba nhóm liên tiếp. Khoảng cách giữa hai lượt không phải thời gian làm việc hay thời gian mất do đổi ngữ cảnh.
- Không ghi prompt gốc, tên dự án riêng, đường dẫn cá nhân, định danh phiên hoặc nội dung log vào tài liệu. Các đề xuất chưa được triển khai hay đo hiệu quả trên ứng dụng.
