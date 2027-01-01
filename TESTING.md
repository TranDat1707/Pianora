# Kiểm thử

| Lệnh | Phạm vi |
|---|---|
| `npm test` | 104 kiểm thử: nhạc lý, sinh bài, chấm điểm, thích nghi, nhận cao độ, nhập tệp, dữ liệu, gia sư, máy chủ |
| `npm run e2e` | 14 kịch bản Chromium: mọi màn hình ở cỡ máy tính và điện thoại, học trọn một bài, chơi bằng phím và MIDI mô phỏng, buổi tập, xếp lớp, sao lưu, ngoại tuyến, từ chối micro, trình duyệt không có MIDI, nhập sai |
| `npm run build` | kiểm tra nội dung, kiểu và đóng gói |

## Lỗi kiểm thử đã tìm ra (đã sửa)
- Tiếng đàn tạm, dùng khi mẫu âm chưa tải xong, gọi `stop` trước `start` nên im lặng.
- Phím đầu tiên sau khi mở trang không phát tiếng.
- Thân nốt màu đen trên nền tối.
- Máy chủ dừng khi nhận đường dẫn hoặc origin sai định dạng.

## Chưa kiểm thử
- Piano điện thật, đàn cơ với micro thật, iPhone, iPad, Safari, Firefox. MIDI và micro mới chạy với tín hiệu mô phỏng.
- Gia sư AI với khóa thật. Kiểm thử dùng nhà cung cấp giả.
- Trình đọc màn hình.

## Danh sách thử tay trên thiết bị thật
1. Kết nối đàn, chơi đủ 88 phím, pedal, rút cáp giữa bài rồi cắm lại.
2. Đo độ trễ ba lần, kết quả lệch nhau dưới 15 ms.
3. Micro: chơi C2 đến C6 từng nốt, ghi lại nốt nhận sai.
4. iPhone: thêm vào màn hình chính, bật chế độ máy bay, mở lại.
