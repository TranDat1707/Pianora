# Tiến độ

## 2027-01-01, phiên 1
- Xong 29 màn hình, lõi nhạc, chấm điểm, thích nghi, dữ liệu, gia sư trên máy, máy chủ tùy chọn.
- Soạn 47 bài Level 0 đến 2, 23 chủ đề nhạc lý, 76 thuật ngữ, 10 tác phẩm, 762 bài kỹ thuật.
- Kiểm thử: xem TESTING.md.

## 2027-01-02, phiên 1 (tiếp)
- Soạn đủ 41 bài Level 3, gồm nhập môn hướng A và B. Thêm 4 tác phẩm: Minuet sân nhà, Minuet Sol trưởng của Petzold (giản lược), Trăng cuối sông, Thành phố lên đèn.
- GitHub Pages đã chạy: https://trandat1707.github.io/Pianora/.
- Soạn đủ 43 bài Level 4, gồm nhập môn hướng C, F, G. Thêm tác phẩm Andante trong vườn.
- Soạn đủ 42 bài Level 5, gồm nhập môn hướng E và H. Thêm 3 tác phẩm gốc: Tiếng vọng hai bên, Ngày trở lại, Đường về nhà.
- Soạn đủ 38 bài Level 6, gồm nhập môn hướng D và phần hai hướng B. Thêm 3 tác phẩm gốc: Sinfonia nhỏ, Bên cửa sổ, Quán nhỏ góc phố. Bộ kiểm nội dung giờ chặn mã và tên tác phẩm trùng nhau.
- Soạn đủ 40 bài Level 7, gồm phần hai các hướng A, C và F. Thêm 4 tác phẩm gốc: Sonata nhỏ chương một, Rondo nhỏ, Fugue nhỏ, Hai dòng nước.
- Sửa lỗi mất tiếng phím: âm thanh bị trình duyệt tạm dừng, đóng hoặc đứng đồng hồ giờ tự bật lại khi bấm phím, chạm hoặc quay lại trang. Có bài kiểm thử e2e.
- Mất tiếng trên Safari: thêm cách phát dự phòng (`src/audio/backup.ts`), nút "Không nghe thấy tiếng?" và bản mới tự thay bản cũ ở lần tải lại. Nguyên nhân theo lời người dùng: sang ứng dụng khác rồi quay lại thì Safari im. Giờ trên WebKit, lần bấm đầu tiên sau khi quay lại mở AudioContext mới (`tired` trong `engine.ts`). Chờ người dùng xác nhận.
- Soạn đủ 35 bài Level 8, gồm phần hai các hướng D, E và G. Thêm 3 tác phẩm gốc: Sarabande nhỏ, Waltz nhỏ La thứ, Thư chưa gửi.
- Soạn đủ 21 bài Level 9. Thêm Ballade nhỏ và Amazing Grace bản phối ba lớp. Sửa câu 3 của bản Amazing Grace dễ cho đúng giai điệu.

## Làm tiếp từ đâu
1. Đọc KNOWN_LIMITATIONS.md và IMPLEMENTATION_PLAN.md.
2. Việc lớn nhất: soạn Level 10 trong `content/lessons/L10.yaml`, theo tên bài ở mục `planned` của `content/curriculum.yaml`.
