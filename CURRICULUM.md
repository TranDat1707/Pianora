# Giáo trình

Nguồn: `content/curriculum.yaml`, `content/lessons/L*.yaml`, `content/paths.yaml`. Số liệu thật: [CONTENT_INVENTORY.md](CONTENT_INVENTORY.md).

- **Level** là thang nội bộ 0 đến 10, mỗi level khoảng 10 điểm năng lực. Không tương đương chính thức với ABRSM, Trinity hay hệ nào khác.
- **Qua level** bằng bài kiểm tra cuối level, không phải bằng việc mở hết bài. Kết quả từng phần được giữ.
- **Điều kiện trước**: mỗi bài ghi `pre`. Xếp lớp chỉ bỏ qua level thấp hơn điểm bắt đầu.
- **Tám hướng** A Piano cổ điển, B Pop và ballad, C Đệm hát, D Jazz và ngẫu hứng, E Sáng tác và phối khí, F Nhạc lý và cảm âm, G Luyện thi, H Toàn diện. Nội dung chuyên sâu bắt đầu từ Level 3. Đổi hướng chỉ đổi thứ tự ưu tiên.

## Cấu trúc một bài
Mục tiêu, lý do, kiến thức cần có, nhớ lại, ý chính, nhạc lý, hình minh họa, nghe mẫu, làm có hướng dẫn, tự làm, lỗi hay gặp, câu hỏi, thử thách, tóm tắt, lịch ôn. Lược đồ `zLesson` trong `src/content/schema.ts` bắt buộc đủ phần.

## Thêm bài
1. Viết bài vào `content/lessons/L<n>.yaml` với id `<module>-<số>`.
2. Xóa tên bài khỏi `planned` của module.
3. `npm run content`, sửa mọi lỗi báo ra, rồi `npm test`.
4. Chơi thử bài trong ứng dụng.

Không chép giáo trình có bản quyền. Giai điệu phải thuộc phạm vi công cộng hoặc tự sáng tác và ghi nguồn.
