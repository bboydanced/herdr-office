# Herdr Office — Mascot sống trong văn phòng

> Khi bạn làm việc, các bạn nhỏ có cuộc sống riêng. Khi bạn ghé chơi, chúng nhận ra bạn. Khi bạn quay lại, bạn tò mò không biết cả nhóm đang làm gì.

Đây là tài liệu thiết kế và danh sách việc cần làm, **không phải cấu hình chạy của mod**. Xem [hướng dẫn sử dụng](office-guide.md#mascots) để biết tính năng đang có. Đổi thứ tự ưu tiên ở đây trước khi sửa code. Chỉ đánh dấu `[x]` sau khi đã triển khai và kiểm tra. Giữ nguyên mã hành vi khi chuyển mục giữa các phiên bản.

## Điểm xuất phát

Hiện có 11 mascot pixel art: 10 bạn đầy đủ có trò riêng và một số phản ứng theo cặp, cùng AI-chan (`aichan`, sprite Gemini-chan từ pixel-ai-chan — đi/đứng, vẫy tay, vui, vuốt, ngủ bằng sheet riêng và phản ứng nhẹ khi bấm/giữ/kéo thả, không tham gia cảnh, tháp, kỹ năng hay hồ sơ tính cách). Có thể chọc, giữ để vuốt, nhấc, thả và xếp tháp. Các bạn biết đi dạo, ngủ, cáu khi bị đánh thức, đuổi bắt, đấu phép, che chắn cho nhau, ăn nấm và di chuyển qua ống giữa các khu vực.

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

V1: M01 và M02 đã có code, dùng chung ảnh nền và có kiểm thử tự động. Hover và thao tác tay áp dụng cho cả bạn đang đi, nhảy, tham gia hoạt cảnh hoặc đang ở trong tháp; cả tháp nhìn theo, dụi đầu, chọc, vuốt cùng nhau. Còn kiểm tra trực quan trong Herdr. Các mục trong “Kho ý tưởng mở rộng” chưa nằm trong đợt này.

- [x] **M01 · V1 · Nhìn theo chuột.** Khi chuột tiến gần, bạn gần nhất nhìn theo trái/phải; nếu trúng thân một bạn khác thì ưu tiên bạn đó. Đổi hướng khi chuột qua khỏi vùng giữa mặt để tránh rung. Chuột rời đi thì trở về tư thế nghỉ. Áp dụng cả với bạn đang di chuyển nhờ theo vị trí vẽ thực tế.
- [x] **M02 · V1 · Dụi đầu.** Chuột nghỉ gần đầu khoảng 1,5 giây → nghiêng đầu dụi nhẹ → nhắm mắt, thả tim. Chỉ một lần mỗi lượt ghé. Vùng bấm không đổi; bạn đang đi thì dừng lại tại chỗ được vẽ, đang nhảy thì giữ độ cao đó trong lúc chờ. Bấm hoặc kéo thì nhường ngay cho thao tác tay, cả nhóm phản ứng cùng lúc.
V2: M03–M10 đã có code và kiểm thử mô phỏng. Cần xem trực tiếp trong Herdr để tinh chỉnh nhịp, khoảng cách và đạo cụ trên từng loại sân.

- [x] **M03 · V2 · Ôm nhau.** Hai bạn rảnh gặp nhau, một bạn dang tay, bạn kia tiến lại ôm rồi cả hai tách ra. Bỏ qua khi thiếu chỗ.
- [x] **M04 · V2 · Ngủ tựa.** Một bạn buồn ngủ thấy bạn bên cạnh đang ngủ thì ngồi xuống tựa lưng. Không tự đánh thức bạn kia khi đứng dậy.
- [x] **M05 · V2 · Ngáp lây.** Một bạn ngáp, sau một nhịp bạn bên cạnh ngáp theo. Tối đa ba bạn, mỗi bạn chỉ tham gia một lần trong chuỗi.
- [x] **M06 · V2 · An ủi.** Khi một bạn phụng phịu vì bị chọc, bạn gần đó bước tới xoa đầu. Chờ biểu cảm giận hiện đủ lâu để người dùng thấy nguyên nhân.
- [x] **M07 · V2 · Ghen nhẹ.** Khi bạn được vuốt, một bạn đứng cạnh liếc sang, phồng má rồi tự hết. Không cướp vị trí hay đòi người dùng bù đắp.
- [x] **M08 · V2 · Nối đuôi.** Một bạn dẫn hai bạn đi thành hàng. Nếu hết đường hoặc bị nhấc, cả nhóm giải tán an toàn, không chồng hình.
- [x] **M09 · V2 · Đắp chăn.** Một bạn mang chăn nhỏ đến đắp cho bạn đang ngủ rồi rón rén đi. Dọn chăn khi thức, bị nhấc hoặc chuyển khu vực.
- [x] **M10 · V2 · Tặng hoa làm hòa.** Sau màn đuổi đánh, hai bạn quay lưng một nhịp. Một bạn chìa hoa, bạn kia nhận rồi cười. Chỉ diễn nếu cả hai vẫn rảnh và ở cùng khu vực.

## Kho ý tưởng mở rộng

### V1 — Cử chỉ và cảm giác vật lý

| Tác động | Phản ứng gợi ý |
|---|---|
| Chuột dừng trên đầu / vuốt qua lại không nhấn | Ngẩng đầu, chớp mắt / nhắm mắt nghiêng đầu, lăn ngửa nếu thích |
| Đang vuốt thì dừng | `[x]` Rời vùng đầu giữa lúc dụi đầu → hiện phản ứng `?` ngắn (`GESTURES.puzzled`) |
| Chuột đến bất ngờ / lắc trước mặt | Giật mình / mắt tròn xoe rồi xoay vòng |
| Chuột chậm rãi rời đi | Tò mò bước theo vài bước, không đuổi ra khỏi sân |
| Chuột ghé lúc đang ngủ | `[x]` Hé một mắt (`GESTURES.peek`) rồi ngủ tiếp, khác với bấm để đánh thức |
| Nhấc lên / giữ trên không lâu | `[x]` Giữ trên không quá 2,4 giây → vùng vẫy/phụng phịu (`GESTURES.restless`) |
| Kéo nhanh / đổi hướng | Nghiêng theo quán tính, co giãn nhẹ như mochi, không đổi hitbox |
| Lắc nhẹ / lắc nhiều | Cười / chóng mặt có sao nhỏ quanh đầu |
| Thả thấp / thả cao | `[x]` Nhún nhẹ hoặc nảy mạnh hơn theo độ cao thả (`hopLand`/`bounce`), giữ nguyên quy tắc xếp tháp |
| Nhấc khi đang ngủ hoặc chơi | Ôm theo gối hoặc để bạn chơi ngước nhìn theo |
| Thả cạnh bạn thân | `[x]` Sau khi đáp đất cạnh bạn thân (không xếp tháp) thì chạy lại ôm (`M03`) |

### V2 — Chuyện giữa các bạn

- `[x]` Lén hù rồi chạy (`boo`) và lén tặng hoa rồi đỏ mặt chạy về (`crush`, tái sử dụng `item-flower.png` và `GESTURES.blush`).
- Chưa làm: chia đôi đồ ăn, tặng quà khác, trốn sau lưng bạn rồi ló đầu, bắt chước điệu nhảy, ôm nhóm, đứng ra bảo vệ bạn, lấy bụng bạn làm gối.
- Cảnh mẫu dài nhiều hồi (Gemini/Claude/Llama): giữ ở mức ý tưởng dài hạn để tránh nặng state machine khi bị người dùng ngắt.

### V3 — Personality · Tính cách và ký ức trong phiên

- [x] M11 — 10 hồ sơ tính cách và 10 cách đáp lại khi được vuốt, không tạo WebP mới.
- [x] M12 — Cảm xúc tạm thời, vuốt để làm hòa, quen tay thì dụi đầu nhanh hơn.
- [x] M13 — Nhớ bạn thân, chọn bạn chơi theo trọng số, mang ký ức qua ống.
- [x] M14 — Hover để xem tính cách, tâm trạng và `Best friend` khi đã đủ thân.

Đã kiểm tra bằng mô phỏng. Chưa kiểm tra hình ảnh trong Herdr. Bảng dưới là hướng tính cách và ý tưởng dài hạn, không phải mọi đạo cụ và thói quen đều đã có.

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

AI-chan (`aichan`) không có hồ sơ tính cách hay bảng cử chỉ vuốt riêng như các bạn khác; nó đi/đứng, ngủ, phản ứng khi bấm/giữ/kéo thả/thả xuống bằng `PLAIN_ACTIONS` (các clip có sheet riêng `special`/`happy`/`pet`/`sleep` vẽ trên sheet đó kèm chuyển động/icon; các clip ảo còn lại vẽ từ ảnh idle), và thường dẫn theo một đoàn tối đa 6 mascot đi phía sau bằng dây xích khi đi dạo. Các sheet gốc và sheet hành động nằm trong `mods/office-mascots/art/aichan`.

**Cách chỉnh V3**

- [actions.js](../mods/office-mascots/actions.js) → `PET_ACTIONS`: mỗi dòng là `gesture(clip, chuyển động, ...biểu tượng)`. Dùng clip gốc như `special` hoặc `pet`, hoặc tham chiếu trực tiếp công thức `GESTURES.hug`, `GESTURES.nuzzle`, `GESTURES.look`. `bob` nhún dọc, `sway` lắc ngang, `heart` dùng chung `icons/pet.svg`. Ví dụ `gesture("pet", sway(2, 600), heart(10, 24))`. Chỉ thay phần hình, không di chuyển vùng bấm. Không cần build lại asset khi đổi công thức.
- [personality.js](../mods/office-mascots/personality.js) → `PROFILES`: `trait` hiện trên tooltip, `likes` là cảnh ưu tiên, `pal` là bạn hợp tính ban đầu, không phải bạn thân cố định. `preference` chỉ tác động đến ứng viên hợp lệ trong [friends.js](../mods/office-mascots/friends.js). Khoảng cách, chỗ trống và trạng thái bận vẫn được kiểm tra trước.
- `m.social` đi theo dữ liệu sân và gói di chuyển qua ống sẵn có. `mood` hết hiệu lực sau 24 giây. `trust` và từng mục `bonds` có tối đa 6 điểm, giảm một điểm mỗi 5 phút không tương tác. Tính lại khi cần, không thêm timer, tệp lưu hoặc API.
- Một lần giữ để vuốt tăng 1 điểm quen tay, giảm 125 ms chờ dụi đầu đến tối thiểu 1 giây. Đang giận thì chờ thêm 300 ms; vuốt sẽ làm dịu ngay. Tim do phép thuật không tính là vuốt.
- Cảnh hoàn tất tăng 1 điểm thân thiết cho từng cặp, an ủi tăng 2 điểm. Từ 2 điểm, bạn có điểm cao nhất hiện trong tooltip. Cảnh bị ngắt không cộng điểm; ghen không trừ điểm. Kiểm tra tại [mascot-personality.test.mjs](../test/mascot-personality.test.mjs).

**Đã bổ sung từ đợt mở rộng V3 (chưa kiểm tra trực quan trong Herdr):**

- [x] `MOOD_ACTIONS` trong [actions.js](../mods/office-mascots/actions.js): biểu hiện nhẹ khi đứng nghỉ theo `mood` (`happy`/`playful` nhún chân, `affectionate`/`relieved` nghiêng nhẹ kèm tim nhỏ, `curious` liếc tò mò, `grumpy`/`jealous` phụng phịu, `shy` má hồng, `sleepy` mí nặng).
- [x] Đối thủ thân thiết (`crab` ↔ `openclaw`): ưu tiên bắt cặp đấu tập và tăng độ thân thiết sau trận (`Personality.sparred`), hiển thị `Friendly rival` trên tooltip.

**Ý tưởng mở rộng chưa triển khai đầy đủ:**

- Cô đơn → nhìn quanh; chán → nằm chống cằm; ngại → trốn sau bạn; hào hứng → chạy vòng.
- Gemini được vuốt nhiều tự tiến lại gần; Kiro thích đứng gần Jolly vì hay được an ủi.

### V4 — Office Life · Nhịp làm việc

Chỉ diễn ở **Mascot Garden** dưới danh sách agent để một sự kiện không lặp ở cả ba sân. Dùng chung lịch, điều kiện rảnh và thao tác ngắt cảnh của V2. Không tạo thêm WebP, timer riêng hoặc điểm tình bạn. Đã kiểm tra bằng mô phỏng; còn kiểm tra trực quan trong Herdr.

| Mã | Cảnh | Điều kiện và phản ứng |
|---|---|---|
| M15 | `hello` | Vẫy tay một lần vào buổi sáng (06:00–10:59) hoặc khi trở lại sau ít nhất một phút ẩn cửa sổ |
| M16 | `work` | Có agent `working`: gõ laptop, con trỏ nhấp nháy trên màn hình nhỏ |
| M17 | `idea` | Luân phiên với `work`: ngẩng lên và bật bóng đèn. Không khẳng định agent đang suy nghĩ |
| M18 | `team` | Nhiều agent làm việc: hai bạn ngồi cạnh nhau gõ laptop; không đủ chỗ thì một bạn làm việc |
| M19 | `waiting` | Có agent `blocked`: giơ tay một lần, hạ xuống khi hết chờ. Xem `Needs you` để biết lý do; tuyệt đối không tự trả lời |
| M20 | `finish` | Cùng địa chỉ agent chuyển `working` → `done`: đóng laptop rồi vui mừng. Không suy từ `idle`, mất kết nối hay `done` có sẵn khi mở cửa sổ |
| M21 | `lunch` | 11:00–13:59, ăn cơm hộp một lần trong ngày |
| M22 | `coffee` | 21:00–05:59, ngáp rồi uống cà phê có hơi nóng, cách nhau ít nhất 15 phút |
| M23 | `break` | Không có agent `working` hay `blocked` ít nhất 2 phút: luân phiên ngủ ngắn có chăn, Coffee Break, Rainy Day, Office Meeting; cách nhau ít nhất 2 phút |

**Chưa ánh xạ:** chạy test, test pass/fail, viết code hay suy nghĩ thực tế. `AgentInfo.status` chỉ có `working`, `blocked`, `done`, `idle`. Không đọc lệnh, tiêu đề, nội dung terminal hay phím bấm để đoán thêm.

### Thư viện hoạt cảnh ngắn

| Tên | Kịch bản |
|---|---|
| Coffee Break | `[x]` Hai bạn uống cà phê, cụng ly (luân phiên trong `OfficeLife` khi rảnh) |
| Rainy Day | `[x]` Một đám mây nhỏ đổ mưa, hai bạn che ô (luân phiên trong `OfficeLife` khi rảnh) |
| Sleep Pile | Từng bạn kéo đến ngủ thành đống, mở rộng M04 |
| Office Meeting | `[x]` Codex thuyết trình với bảng nhỏ, một bạn ngủ gật (luân phiên trong `OfficeLife` khi rảnh) |
| Little Train | Cả nhóm nối đuôi nhau đi, xem M08 |
| Bubble Party | DeepSeek thổi bong bóng, cả nhóm đuổi bắt |
| Birthday Cake | Mang bánh ra, cùng thổi nến |
| Tug of War | Hai đội kéo co rồi cùng ngã ngửa |
| Fishing | Ngồi câu cá, câu nhầm bạn |
| Photo Booth | Cả nhóm tạo dáng, máy ảnh pixel lóe nhẹ; không chụp màn hình |
| Blanket Time | Mang chăn đắp cho bạn, xem M09 |
| Secret Crush | `[x]` Lén tặng hoa, đỏ mặt bỏ chạy (`crush` trong `friends.js`) |

## Ghi chú khi triển khai

| Muốn chỉnh | Nơi bắt đầu |
|---|---|
| Loài, thời gian, điều kiện rảnh, trạng thái, gián đoạn | [lib.js](../mods/office-mascots/lib.js) — `KINDS`, `makeMascot`, `sceneReady`, `sceneFree`, `interruptScene` |
| Con trỏ, lịch chạy, hiển thị | [main.js](../mods/office-mascots/main.js) — `mascot`, `down`, `move`, `release`, `tickStage`, `schedule` |
| Vẽ và tạo clip WebP | [mascot-art.mjs](../tools/mascot-art.mjs), [build-mascots.mjs](../tools/build-mascots.mjs) |
| AI-chan: sheet hành động, clip ảo, cử chỉ | [actions.js](../mods/office-mascots/actions.js) — `PLAIN_ACTIONS`; `EXTERNAL` trong [mascot-art.mjs](../tools/mascot-art.mjs); ref và prompt trong `mods/office-mascots/art/aichan` |
| Di chuyển giữa các sân | [pipes.js](../mods/office-mascots/pipes.js), [spots.js](../mods/office-mascots/spots.js) |
| Kiểm thử | [Hành vi](../test/mascots.test.mjs), [vườn](../test/mascot-garden.test.mjs), [hiệu ứng](../test/mascots-effects.test.mjs), [tải trước](../test/mascots-preload.test.mjs) |

### Nguyên tắc chung V1–V4: không tạo WebP riêng cho tương tác

`look`, `nuzzle`, `hug`, `yawn` là **tên hành động**, không phải tên tệp. `GESTURES` trong [actions.js](../mods/office-mascots/actions.js) ánh xạ hành động sang clip nền, chuyển động và lớp vẽ. V1, V2 và V3 dùng chung các công thức này. Tùy chỉnh hành động không cần chạy FFmpeg. Chỉ thêm clip gốc nếu không thể diễn tả bằng cách kết hợp tài nguyên hiện có.

### AI-chan mở rộng

`EXTERNAL` trong [mascot-art.mjs](../tools/mascot-art.mjs) dùng sheet riêng cho `special` (vẫy tay), `happy`, `pet` và `sleep`; các clip còn lại (`jiggle`, `ask`, `wow`, `sulk`, `dangle`, `land`) vẫn là clip ảo trỏ về `base: "idle"`. `PLAIN_ACTIONS` trong [actions.js](../mods/office-mascots/actions.js) vẽ chuyển động/icon lên cả hai loại. [main.js](../mods/office-mascots/main.js) vẽ clip có sheet bằng WebP của nó, còn clip ảo dùng ảnh idle. Muốn thêm sheet mới, sinh ảnh NB3 16:9 2K với ref nhân vật và pose card side2 của nb3, rồi extract/assemble bằng công cụ side2 của nb3 thành sheet 256x128 (R/L × 4 frame) và thêm `file`, `frames`, `ms` trong `EXTERNAL.aichan.clips` (bỏ `base`), sau đó chạy build.

### Tinh chỉnh V1

- `lib.js` → `pointerTarget`: bán kính chú ý bằng nửa bề rộng thân cộng 26 điểm; vùng giữa ±4 điểm giúp tránh đảo hướng liên tục. Trúng trong thân được ưu tiên hơn ở gần; khi đang di chuyển hoặc giữa hoạt cảnh phải trúng trong thân. `xAt` và `liftAt` cho vị trí đang vẽ; `offsetAt` cộng thêm độ lệch của hoạt cảnh. `NUZZLE_WAIT` mặc định 1.500 ms, V3 điều chỉnh theo `dwell`.
- `main.js` → `watchPointer`, `waitForNuzzle`: di chuyển quá 3 điểm sẽ tính lại thời gian nghỉ. Trạng thái nhìn chỉ ở cửa sổ hiện tại, không lưu vào dữ liệu dùng chung.
- `main.js` → `pointerBusy`, `POINTER_GRACE`: hoãn hoạt động tự động mới trên **sân đang tương tác** khi di chuột gần, chờ dụi đầu, đang dụi hoặc đang nhấn. Chờ thêm 600 ms sau khi dụi; để chuột đứng yên không khóa sân mãi. `nextAt` không liên tục hẹn lại các lượt đi đã quá hạn.
- `lib.js` → `stopForPress`: dừng đúng bạn nhỏ đang đi hoặc nhảy tại vị trí đang hiển thị ngay khi trúng chuột, không đợi đủ 380 ms và không làm rơi các bạn khác. Khi trúng lúc đang nhảy, `main.js` giữ độ cao tạm `caughtLift` cho tới khi thả tay; dữ liệu sân không nhận tọa độ tạm này. Không ngắt pha bay hoặc chui ống bằng cơ chế này.
- `GESTURES.look`: dùng lại PNG `idle` theo hướng trái/phải, dịch riêng vùng mắt một ô pixel. `GESTURES.nuzzle`: dùng clip `pet` và lắc ngang. `main.js` → `gestureLayer`, `drawGesture` chỉ vẽ lên thân, không đổi vùng bấm.
- Nếu sửa tọa độ mắt trong mẫu vẽ, `node tools/build-mascots.mjs --metadata-only` tính lại vùng cắt `gaze` trong `art/assets.js` mà không ghi ảnh. Lệnh này không thay thế bước tạo lại ảnh nếu thay đổi thiết kế gốc.

### Tinh chỉnh V2 — Little Friends

- [friends.js](../mods/office-mascots/friends.js) → `ROTATION`: ôm, ngáp, ngủ tựa, nối đuôi, đắp chăn. `cast` chọn các bạn rảnh đứng cạnh nhau. Đoàn tàu cần ba bạn và ít nhất 26 điểm đường trống sau khi trừ lề. Các cảnh đôi cho phép khoảng trống tối đa 104 điểm giữa hai thân.
- `start` → mỗi `beat` gồm thời lượng (ms) và tư thế từng bạn: `[clip, độ lệch ngang, hướng, đạo cụ]`. Dùng `null` để giữ biểu cảm thật. `pose` dịch cả hình lẫn vùng bấm. `catchAt` tính vị trí khi bấm giữa chuyển động. Lịch cảnh không lưu vào trạng thái dùng chung.
- Tương tác nhóm: `lib.js` → `groupOf` lấy cả tháp từ dưới lên. `M.poke`, `M.pet` lan phản ứng lên mọi thành viên; đếm chọc, chiêu và ký ức được tạo riêng cho từng bạn. `Friends.stackWelcome` tạo chuỗi nhún chào khi thả trúng lên đầu. Gaze dùng cùng `group` của bạn đang trúng chuột. Kéo bắt đầu từ giữa tháp chỉ nhấc bạn đó và những bạn phía trên.
- `main.js` → `tryAmbientSignature`: luân phiên với trò riêng, dùng chung `SOCIAL_GAP` (15 giây). Nếu không đủ bạn thì quay lại trò riêng. `startFriends` kiểm tra trạng thái chờ, focus và hiệu ứng.
- M06 bắt đầu sau khi chọc đến giận, M07 khi giữ để vuốt. M10 chỉ sau pha đấu tay đôi kết thúc tự nhiên, giới hạn một lần mỗi 45 giây trên mỗi sân. Không kích hoạt khi người dùng ngắt trận.
- M04/M09 ưu tiên bạn đang ngủ thật. Nếu không có, hai bạn diễn một giấc ngủ ngắn mà không thay đổi giờ ngủ. Chăn trên bạn ngủ thật được giữ đến khi thức hoặc đổi trạng thái.
- `GESTURES.hug` dùng clip `pet`, tay vẽ bằng code và chuyển động nghiêng sát bạn. `GESTURES.yawn` dùng đoạn đầu clip `sleep`, miệng tròn và nhún nhẹ. Chăn và cử chỉ xoa đầu được vẽ tại `main.js` → `friendProp`; hoa dùng `art/item-flower.png`.
- Kiểm tra: [kịch bản](../test/mascot-friends.test.mjs), [tương tác và bộ hẹn giờ](../test/mascots-preload.test.mjs). Khi thử trong Herdr, chú ý bấm khi đang ôm, kéo giữa đoàn tàu, tắt hiệu ứng khi đắp chăn, và chuyển focus sang terminal.

### Tinh chỉnh V4

- [office-life.js](../mods/office-mascots/office-life.js) → `scripts`: mỗi đoạn là `beat(thời_lượng_ms, hành_động, đạo_cụ)`. `observe` chỉ dùng địa chỉ và trạng thái agent. `start` chọn cảnh theo giờ địa phương hoặc sự kiện và đặt thời gian nghỉ. Nhịp thường tối đa một lần/phút, ngoại lệ là `waiting` và `finish`. Không phát bù các lượt hoàn thành trong lúc ẩn.
- [office-props.js](../mods/office-mascots/office-props.js) → `officeProp`: đạo cụ bằng khối màu, không có vùng bấm riêng. [actions.js](../mods/office-mascots/actions.js) → `type`, `sip` dùng ảnh idle và chuyển động nhẹ. `friends.js` → `stationaryScene`: mượn sân khấu V2 nhưng không di chuyển vị trí thật của các bạn.
- [Kiểm thử V4](../test/mascot-office-life.test.mjs) và [tích hợp](../test/mascots-preload.test.mjs). Khi mở Herdr: xem Garden lúc một/hai agent chạy, chuyển `blocked` về `working`, bấm vào mascot lúc giơ tay và tắt hiệu ứng khi đang diễn.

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
