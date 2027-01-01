# Mô hình dữ liệu

IndexedDB `pianora`, lược đồ 1, định nghĩa trong `src/db/db.ts`. Phiên bản đã phát hành thì không sửa; thêm `version(2).upgrade()`.

| Bảng | Khóa | Nội dung |
|---|---|---|
| profile | `me` | tên, level, mục tiêu, phút mỗi ngày, nhạc cụ, tuần bận |
| settings | `settings` | ngôn ngữ, giao diện, độ trễ từng nguồn, ngưỡng đạt |
| skills | năng lực | `SkillState`: ability, lần thử gần đây, ngày, nửa đời ghi nhớ |
| snaps | ngày + năng lực | ảnh chụp để vẽ xu hướng |
| attempts | tự tăng | mọi lần chơi: điểm, báo cáo, chế độ, tempo, cặp nhầm |
| lessons / reviews | bài | tiến độ bài; lịch ôn |
| time / sessions / plans | ngày | thời gian theo loại, buổi tập, kế hoạch |
| songs / songState | bài | bài nhập; trạng thái, yêu thích, tốc độ tốt nhất |
| recordings | tự tăng | âm thanh hoặc sự kiện MIDI |
| journal / tutor / achievements / custom | | nhật ký, hội thoại, dấu mốc, bài tự viết và điểm kiểm tra |

`localStorage` chỉ giữ buổi tập đang chạy (`pianora-session`).

Tệp sao lưu: `{app:'pianora', schema, exportedAt, tables}`. Nhập: kiểm tra toàn bộ trước, rồi thay trong một giao dịch. Bản từ lược đồ mới hơn bị từ chối.
