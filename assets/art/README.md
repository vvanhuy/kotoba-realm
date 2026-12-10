# Battle Stage Art Assets (`assets/art/`)

Thư mục này chứa hình ảnh cho màn hình trận đánh JRPG trong [js/battle/battle-ui.js](../../js/battle/battle-ui.js).
Khi các file ảnh chưa được thêm vào (hoặc nạp lỗi), giao diện sẽ tự động chuyển sang hình giữ chỗ (placeholder) bằng CSS kèm hình SVG chibi/quái hiện có — game vẫn chạy bình thường và không vỡ bố cục.

## Danh sách file ảnh cấu hình

| File | Vai trò | Monster ID (`data/monsters.js`) | Định dạng & hướng khuyến nghị |
|---|---|---|---|
| `hero.png` | Nhân vật người chơi (bên trái sân khấu) | — | PNG nền trong suốt, vuông ~`512×512`, nhân vật **quay sang phải** |
| `slime.png` | 詞彙史萊姆 (Word Slime) | `slime` | PNG nền trong suốt, vuông ~`512×512`, quái **quay sang trái** |
| `golem.png` | 亂序石像 (Order Golem) | `golem` | PNG nền trong suốt, vuông ~`512×512`, quái **quay sang trái** |
| `boss.png` | 沉默魔王的使徒 (Apostle of Silence) | `boss1` | PNG nền trong suốt, vuông ~`512×512`, quái **quay sang trái** |
| `bg-town.jpg` | Nền sân khấu khu vực làng (dùng cho `slime`) | `slime` | JPG tỉ lệ **16:9** (khuyến nghị `1280×720` hoặc `1600×900`, tối ưu < 300 KB) |
| `bg-forest.jpg` | Nền sân khấu khu vực rừng / tháp (dùng cho `golem`, `boss1`) | `golem`, `boss1` | JPG tỉ lệ **16:9** (khuyến nghị `1280×720` hoặc `1600×900`, tối ưu < 300 KB) |

## Ánh xạ trong code

Bản đồ quái → ảnh được khai báo tại `MONSTER_ART_MAP` ở đầu `js/battle/battle-ui.js`. Khi thêm quái mới vào `data/monsters.js`, bổ sung khóa tương ứng trong `MONSTER_ART_MAP`.

## Quy tắc bản quyền

- Chỉ sử dụng tài nguyên tự vẽ hoặc có giấy phép mở hợp lệ (CC0 / tự tạo); **không** sử dụng nhân vật hoặc hình ảnh từ anime/game có bản quyền.
- Ghi rõ nguồn và giấy phép vào `CREDITS.md` ở thư mục gốc mỗi khi thêm ảnh thật vào thư mục này.
