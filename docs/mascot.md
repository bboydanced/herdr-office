# Herdr Office — Mascot sống trong văn phòng

> Khi bạn làm việc, các bạn nhỏ có cuộc sống riêng. Khi bạn ghé chơi, chúng nhận ra bạn. Khi bạn quay lại, bạn tò mò không biết cả nhóm đang làm gì.

Đây là tài liệu thiết kế và danh sách việc cần làm, **không phải cấu hình chạy của mod**. Xem [hướng dẫn sử dụng](office-guide.md#mascots) để biết tính năng đang có. Đổi thứ tự ưu tiên ở đây trước khi sửa code. Chỉ đánh dấu `[x]` sau khi đã triển khai và kiểm tra. Giữ nguyên mã hành vi khi chuyển mục giữa các phiên bản.

## Điểm xuất phát

Hiện có 10 mascot pixel art, mỗi bạn có trò riêng và một số phản ứng theo cặp. Có thể chọc, giữ để vuốt, nhấc, thả và xếp tháp. Các bạn biết đi dạo, ngủ, cáu khi bị đánh thức, đuổi bắt, đấu phép, che chắn cho nhau, ăn nấm và di chuyển qua ống giữa các khu vực.

Hướng tiếp theo: ưu tiên cử chỉ nhỏ và quan hệ giữa các bạn thay vì thêm phép. Không bắt người dùng cho ăn, điểm danh hay chăm sóc hằng ngày. Không phạt khi vắng mặt. Kể chuyện bằng tư thế, ánh mắt và đạo cụ nhỏ thay vì hộp thoại.

## Lộ trình đề xuất

| Đợt | Ưu tiên | Mục tiêu | Dấu hiệu đạt |
|---|---|---|---|
| V1 · Feel Alive | P0 | Phản ứng với con trỏ và thao tác tay | Người dùng nhận ra mascot đang chú ý đến mình mà không cần bấm |
| V2 · Little Friends | P0 | Sinh hoạt cùng nhau | Nhìn một cảnh ngắn có thể hiểu ai khởi xướng và ai đáp lại |
| V3 · Personality | P1 | Tính cách, cảm xúc và trí nhớ ngắn hạn | Cùng một tác động nhưng mỗi bạn có cách đáp lại riêng |
| V4 · Office Life | P1 | Nhịp sống văn phòng | Hoạt cảnh phù hợp với công việc, không gây nhầm lẫn với trạng thái thật |

## 10 tương tác ưu tiên — checklist chính

Các khoảng thời gian dưới đây là gợi ý để tinh chỉnh, không phải hằng số hiện có. V2 có thể chọn bạn rảnh gần nhất trước khi V3 có quan hệ thân thiết.

V1: M01 và M02 đã có code, WebP riêng cho cả 10 bạn và kiểm thử tự động. Còn kiểm tra trực quan trong Herdr. Các mục trong “Kho ý tưởng mở rộng” chưa nằm trong đợt này.

- [x] **M01 · V1 · Nhìn theo chuột.** Khi chuột tiến gần, bạn đang rảnh gần nhất liếc theo trái/phải. Đổi hướng khi chuột qua khỏi vùng giữa mặt để tránh rung. Chuột rời đi thì trở về tư thế nghỉ. Không xoay cả nhóm cùng lúc.
- [x] **M02 · V1 · Dụi đầu.** Chuột nghỉ gần đầu khoảng 1,5 giây → nghiêng đầu dụi nhẹ → nhắm mắt, thả tim. Chỉ một lần mỗi lượt ghé. Không di chuyển vùng bấm dưới con trỏ. Bấm hoặc kéo thì nhường ngay cho thao tác tay.
- [ ] **M03 · V2 · Ôm nhau.** Hai bạn rảnh gặp nhau, một bạn dang tay, bạn kia tiến lại ôm rồi cả hai tách ra. Bỏ qua khi thiếu chỗ.
- [ ] **M04 · V2 · Ngủ tựa.** Một bạn buồn ngủ thấy bạn bên cạnh đang ngủ thì ngồi xuống tựa lưng. Không tự đánh thức bạn kia khi đứng dậy.
- [ ] **M05 · V2 · Ngáp lây.** Một bạn ngáp, sau một nhịp bạn bên cạnh ngáp theo. Tối đa ba bạn, mỗi bạn chỉ tham gia một lần trong chuỗi.
- [ ] **M06 · V2 · An ủi.** Khi một bạn phụng phịu vì bị chọc, bạn gần đó bước tới xoa đầu. Chờ biểu cảm giận hiện đủ lâu để người dùng thấy nguyên nhân.
- [ ] **M07 · V2 · Ghen nhẹ.** Khi bạn được vuốt, một bạn đứng cạnh liếc sang, phồng má rồi tự hết. Không cướp vị trí hay đòi người dùng bù đắp.
- [ ] **M08 · V2 · Nối đuôi.** Một bạn dẫn hai hoặc ba bạn đi thành hàng. Nếu hết đường hoặc bị nhấc, cả nhóm giải tán an toàn, không chồng hình.
- [ ] **M09 · V2 · Đắp chăn.** Một bạn mang chăn nhỏ đến đắp cho bạn đang ngủ rồi rón rén đi. Dọn chăn khi thức, bị nhấc hoặc chuyển khu vực.
- [ ] **M10 · V2 · Tặng hoa làm hòa.** Sau màn đuổi đánh, hai bạn quay lưng một nhịp. Một bạn chìa hoa, bạn kia nhận rồi cười. Chỉ diễn nếu cả hai vẫn rảnh và ở cùng khu vực.

## Kho ý tưởng mở rộng

### V1 — Cử chỉ và cảm giác vật lý

| Tác động | Phản ứng gợi ý |
|---|---|
| Chuột dừng trên đầu / vuốt qua lại không nhấn | Ngẩng đầu, chớp mắt / nhắm mắt nghiêng đầu, lăn ngửa nếu thích |
| Đang vuốt thì dừng | Hé mắt, ngước lên với dấu `?` nhỏ |
| Chuột đến bất ngờ / lắc trước mặt | Giật mình / mắt tròn xoe rồi xoay vòng |
| Chuột chậm rãi rời đi | Tò mò bước theo vài bước, không đuổi ra khỏi sân |
| Chuột ghé lúc đang ngủ | Hé một mắt rồi ngủ tiếp, khác với bấm để đánh thức |
| Nhấc lên / giữ trên không lâu | Đạp chân / khoanh tay phụng phịu |
| Kéo nhanh / đổi hướng | Nghiêng theo quán tính, co giãn nhẹ như mochi, không đổi hitbox |
| Lắc nhẹ / lắc nhiều | Cười / chóng mặt có sao nhỏ quanh đầu |
| Thả thấp / thả cao | Nhún chân / nảy nhẹ rồi ngồi bệt, giữ nguyên quy tắc xếp tháp |
| Nhấc khi đang ngủ hoặc chơi | Ôm theo gối hoặc để bạn chơi ngước nhìn theo |
| Thả cạnh bạn thân | Chạy lại ôm nếu không phải thao tác xếp tháp |

### V2 — Chuyện giữa các bạn

- Chia đôi đồ ăn, tặng quà, trốn sau lưng bạn rồi ló đầu, lén hù và chạy trốn.
- Bắt chước điệu nhảy, ôm nhóm, đứng ra bảo vệ bạn, ngồi cạnh hoặc lấy bụng bạn làm gối.
- Cảnh mẫu: Gemini ngủ → Claude chọc nhẹ → Gemini đuổi Claude → Claude nấp sau Llama → Llama ngơ ngác → Claude mang cá xin lỗi → cả hai ngủ cạnh nhau. Mỗi đoạn có thể kết thúc độc lập nếu bị ngắt.

### V3 — Hồ sơ tính cách đề xuất

`kind` là khóa trong code, không đổi theo tên hiển thị. Tính cách điều chỉnh xác suất chọn hành vi, không ép lặp một trò.

| Mascot | `kind` | Tính cách và thói quen | Khi được vuốt |
|---|---|---|---|
| Claude | `crab` | Tinh nghịch, chọc bạn rồi trốn | Vẫy hai càng |
| Gemini | `cat` | Kiêu kỳ, tự liếm lông, giả vờ thờ ơ | Nhắm mắt cong lưng |
| Codex | `dragon` | Chăm chỉ, mang laptop, sửa đồ | Màn hình hiện tim |
| DeepSeek | `whale` | Hiền, hậu đậu, thổi bong bóng | Phun bong bóng trái tim |
| Llama | `llama` | Điềm tĩnh, ngủ đứng, can ngăn cãi nhau | Cúi đầu, lim dim |
| MiniMax | `minimax` | Tăng động, ôm nhiều bạn cùng lúc | Cuộn xúc tu thành tim |
| Jolly | `muse` | Tình cảm, tặng hoa, hay an ủi | Ôm con trỏ |
| Kiro | `kiro` | Nhút nhát nhưng thích hù | Đỏ mặt, biến mất rồi ló ra |
| OpenClaw | `openclaw` | Hiếu thắng, khoe sức, thích thi với Claude | Giả vờ khó chịu nhưng đứng yên |
| Copilot | `copilot` | Trung thành, hay mang đồ giúp Codex | Giơ chân chạm tay |

**Trí nhớ đề xuất:** bắt đầu với trạng thái tạm trong phiên; chưa cần lưu đĩa. Chỉ thêm trường khi có hành vi dùng đến.

```js
// Ví dụ minh họa, chưa phải schema của mod.
{
  mood: 'happy', energy: 75, affection: 80, curiosity: 60,
  lastPettedAt: 0, favoriteFriend: 'cat', recentInteraction: 'hug'
}
```

- Vui → nhảy chân sáo; buồn ngủ → dụi mắt; cô đơn → nhìn quanh; tò mò → nghiêng đầu; chán → nằm chống cằm.
- Ghen → phồng má; ngại → trốn sau bạn; cáu → khoanh tay; hào hứng → chạy vòng; trìu mến → dụi đầu.
- Ví dụ: Gemini được vuốt nhiều thì hay đến gần; Claude và OpenClaw hay thi đấu trở thành đối thủ thân thiết; Kiro thích đứng gần Jolly vì hay được an ủi. Vuốt có thể làm dịu cơn giận. Cảm xúc tạm thời tự trở về bình thường.

### V4 — Nhịp làm việc

Chỉ ánh xạ khi Herdr có tín hiệu đáng tin cậy. Không suy đoán test thành công từ việc agent ngừng chạy. Nếu không có tín hiệu thì bỏ qua.

| Sự kiện | Phản ứng đề xuất |
|---|---|
| Đầu ngày / người dùng quay lại | Vươn vai / vẫy chào một lần |
| Đang viết code / suy nghĩ | Gõ laptop mini / chống cằm, bóng đèn sáng |
| Chạy test / thành công / thất bại | Hồi hộp / đập tay / ôm đầu, được vỗ vai |
| Chờ phê duyệt | Giơ tay; không thay thế `Needs you`, không trả lời thay người dùng |
| Hoàn thành việc / nhiều agent cùng chạy | Đóng laptop thở phào / ngồi làm theo nhóm |
| Trưa / khuya / nghỉ lâu | Ăn cơm hộp, uống trà sữa / quấn chăn uống cà phê / chơi hoặc ngủ |

### Thư viện hoạt cảnh ngắn

| Tên | Kịch bản |
|---|---|
| Coffee Break | Hai bạn uống cà phê, cụng ly |
| Rainy Day | Một đám mây nhỏ đổ mưa, hai bạn chung ô |
| Sleep Pile | Từng bạn kéo đến ngủ thành đống, mở rộng M04 |
| Office Meeting | Codex thuyết trình, một bạn ngủ gật |
| Little Train | Cả nhóm nối đuôi nhau đi, xem M08 |
| Bubble Party | DeepSeek thổi bong bóng, cả nhóm đuổi bắt |
| Birthday Cake | Mang bánh ra, cùng thổi nến |
| Tug of War | Hai đội kéo co rồi cùng ngã ngửa |
| Fishing | Ngồi câu cá, câu nhầm bạn |
| Photo Booth | Cả nhóm tạo dáng, máy ảnh pixel lóe nhẹ; không chụp màn hình |
| Blanket Time | Mang chăn đắp cho bạn, xem M09 |
| Secret Crush | Lén tặng hoa, đỏ mặt bỏ chạy |

## Ghi chú khi triển khai

| Muốn chỉnh | Nơi bắt đầu |
|---|---|
| Loài, thời gian, điều kiện rảnh, trạng thái, gián đoạn | [lib.js](../mods/office-mascots/lib.js) — `KINDS`, `makeMascot`, `sceneReady`, `sceneFree`, `interruptScene` |
| Con trỏ, lịch chạy, hiển thị | [main.js](../mods/office-mascots/main.js) — `mascot`, `down`, `move`, `release`, `tickStage`, `schedule` |
| Vẽ và tạo clip WebP | [mascot-art.mjs](../tools/mascot-art.mjs), [build-mascots.mjs](../tools/build-mascots.mjs) |
| Di chuyển giữa các sân | [pipes.js](../mods/office-mascots/pipes.js), [spots.js](../mods/office-mascots/spots.js) |
| Kiểm thử | [Hành vi](../test/mascots.test.mjs), [vườn](../test/mascot-garden.test.mjs), [hiệu ứng](../test/mascots-effects.test.mjs), [tải trước](../test/mascots-preload.test.mjs) |

### Tinh chỉnh V1

- `lib.js` → `pointerTarget`: bán kính chú ý bằng nửa bề rộng thân cộng 26 điểm; vùng giữa ±4 điểm giúp tránh đảo hướng liên tục. `NUZZLE_WAIT` = 1.500 ms.
- `main.js` → `watchPointer`, `waitForNuzzle`: di chuyển quá 3 điểm sẽ tính lại thời gian nghỉ. Trạng thái nhìn chỉ ở cửa sổ hiện tại, không lưu vào dữ liệu dùng chung.
- `main.js` → `pointerBusy`, `POINTER_GRACE`: hoãn hoạt động tự động mới trên **sân đang tương tác** khi di chuột gần, chờ dụi đầu, đang dụi hoặc đang nhấn. Chờ thêm 600 ms sau khi dụi; để chuột đứng yên không khóa sân mãi. `nextAt` không liên tục hẹn lại các lượt đi đã quá hạn.
- `lib.js` → `stopForPress`: bấm khi bạn nhỏ đang đi trên mặt đất thì dừng tại vị trí đang hiển thị ngay lúc nhấn, không đợi đủ 380 ms. Không ngắt pha bay hoặc chui ống bằng cơ chế này.
- `tools/mascot-art.mjs` → `CLIPS.look` và `CLIPS.nuzzle`. Sau khi sửa hai clip này, chạy `node tools/build-mascots.mjs --pointer-only`. Nếu đổi clip khác, dùng bản build đầy đủ.

### Quy tắc và kiểm tra trước khi đánh dấu hoàn thành

- Giữ click để biểu diễn, giữ yên để vuốt (`HOLD` hiện là 380 ms), rê khi nhấn để kéo (`DRAG` hiện là 4 điểm). Tương tác trực tiếp luôn ưu tiên hơn hoạt cảnh. Không giành focus, che tooltip hay mở rộng vùng bắt chuột.
- Một cảnh lớn mỗi sân. Kiểm tra đủ chỗ và đủ bạn rảnh; hủy sạch đạo cụ, bộ hẹn giờ và trạng thái của cả nhóm khi bị ngắt. Không làm hỏng tháp, dịch chuyển qua ống hoặc phép đang chạy.
- Tôn trọng `Pixel effects: off`, terminal đang focus và cửa sổ ẩn. Không phát bù cảnh khi hiện lại. Không gắn logic trang trí vào luồng phê duyệt.
- Ưu tiên clip WebP có sẵn, cập nhật khi đổi trạng thái, không vẽ lại liên tục theo từng pixel chuột. Không cần LLM, mạng, đọc nội dung gõ hay theo dõi chuột toàn hệ thống.
- Kiểm tra một bạn, nhiều bạn, sân hẹp, mép sân, kéo giữa cảnh, bật/tắt hiệu ứng, ẩn/hiện lại, Glass và non-Glass. Khi triển khai, cập nhật hướng dẫn sử dụng và ghi rõ phần chưa kiểm tra.

## Tham khảo

Nguồn cảm hứng về cơ chế, không phải thống kê mức độ phổ biến hoặc nguồn sao chép hình ảnh:

- [PixelPets](https://pixelcat-jet.vercel.app/) — nhìn theo chuột, vuốt, co giãn khi kéo.
- [Desktop Cat](https://303420.itch.io/desktop-cat) — sinh hoạt tự nhiên khi không có người tương tác.
- [KuroCat](https://kurocat.cc/en/) — phản ứng khi gõ và lắc chuột.
- [Deskritter](https://shadybug.itch.io/deskritter) — tâm trạng ẩn, nhấc và lắc.
- [DeskPop Pet](https://dabel121234.itch.io/deskpop-pet) — vuốt mặt, đồ ăn, phụ kiện, chăn gối.
- [Code Pet](https://github.com/Xiaooolong/code-pet) và [VS Code Blobby](https://code.visualstudio.com/docs/agents/reference/chat-pet) — phản ứng theo hoạt động của agent.
