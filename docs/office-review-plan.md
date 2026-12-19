# Review: chỉ giữ Agent analysis

> Đây là kế hoạch cũ. Xem [Review Center](office-review.md) để theo dõi phát hiện, giao sửa và xác minh kết quả trong **Findings**.

**Mục tiêu:** dùng AI soạn prompt theo thay đổi Git, cho người dùng đọc và
sửa, rồi chuyển cho agent được chọn để review. [Hướng dẫn](office-review.md)

```text
Changes  |  Review  |  Files

Agent analysis
project · feature/export

[ Focus (không bắt buộc)           ]
[ Writer: Pi ▾ ] [ Generate prompt ]

Full prompt
┌──────────────────────────────────┐
│ Prompt do AI tạo, sửa trực tiếp  │
└──────────────────────────────────┘
[ Reviewer: Codex ▾ ]
[        Send to new agent         ]
```

1. **Generate prompt** gọi Writer một lần để soạn prompt từ Focus, danh sách
   file và trích đoạn diff staged/unstaged đã lọc, có giới hạn. File untracked
   chỉ gửi tên. Không đọc lịch sử chat. Chưa mở tab review ở bước này.
2. **Full prompt** là toàn bộ nội dung sẽ gửi. Có thể tự nhập thay vì gọi AI.
   Generate lại dùng Focus và Git hiện tại, không gửi bản nháp cho Writer.
3. **Send to new agent** mở tab Reviewer trong Space hiện tại, tại gốc repo
   local theo Changes. Reviewer tự đọc repo và trả lời trong terminal, không
   có checklist, báo cáo, duyệt hay tự sửa trong panel.

Hai dropdown có icon và ghi nhớ lựa chọn riêng. Writer hỗ trợ Antigravity,
Claude Code, Pi và Codex. Với AGY, Writer dùng `stream-json` qua stdin,
Reviewer nhận prompt qua `agy -i`. Reviewer dùng danh sách agent đã cài trong Herdr. Cả hai dùng
quota CLI; Reviewer có quyền thông thường của agent. Phải đọc prompt trước
khi gửi, nhất là khi review thay đổi từ nguồn khác.

## Tiêu chí kiểm tra

- Mở tab không gọi AI. Generate không tự chạy review, Send không tự Generate.
- Không ghi đè nội dung người dùng sửa khi đang tạo prompt. Đổi tab không
  mất bản nháp, đổi worktree không mang prompt sang repo khác.
- Không gửi nếu prompt trống, thiếu reviewer, repo không hợp lệ hoặc đích đã
  đổi. Nhấn đúp chỉ mở một tab. Giữ nguyên xuống dòng và ký tự đặc biệt.
- Kiểm tra giao diện hẹp/rộng, Glass và không Glass. Xem diff, Staged, commit,
  Search và History vẫn hoạt động độc lập.
