# Pianora: ghi chú cho lần làm việc sau

- Giao diện và bài học tiếng Việt là chính; mọi chuỗi giao diện đi qua `t(vi, en)`.
- Đừng bịa: không dữ liệu giả, không nút giả, không tuyên bố đã thử thiết bị thật. Giới hạn mới phải ghi vào KNOWN_LIMITATIONS.md.
- Lệnh: `npm test`, `npm run build`, `npm run e2e` (cần build trước). Chrome có sẵn: `CHROME=/usr/bin/google-chrome`.
- `src/content/generated` và CONTENT_INVENTORY.md do `npm run content` sinh ra; sửa `content/*.yaml`.
- `src/core` không được dùng DOM. Chỉ dùng cú pháp TypeScript xóa được và import có đuôi `.ts`, vì Node chạy thẳng.
- Đổi công thức điểm hay thích nghi thì sửa `docs/SCORING.md` và `docs/ADAPTIVE.md`.
- Tailwind 4 không `@apply` được lớp tự định nghĩa; gộp bộ chọn thay thế.
- Khóa API chỉ ở `server/`. Không thêm khóa vào mã giao diện.
- Cuối phiên: cập nhật PROGRESS.md.
