# Cách ứng dụng thích nghi

Nguồn: `src/core/adaptive.ts`. Không dùng AI; mọi công thức ở đây.

- Mỗi trong 18 năng lực có `ability` 0 đến 100, khoảng 10 điểm một level.
- Sau mỗi bài: `ability += k × tin cậy × (điểm/100 − kỳ vọng)`. Kỳ vọng là 75% khi bài vừa sức. `k` giảm từ 12 xuống 3 khi có nhiều dữ liệu.
- Trợ giúp trên màn hình giảm độ tin cậy tới 70%. Tự đánh giá tính một nửa. Bài quá dễ không làm tăng điểm.
- **Vững** = ít nhất 3 trong 6 lần gần nhất đạt ngưỡng, gần như không trợ giúp, trên ít nhất 2 ngày. Khi ước tính ghi nhớ dưới 60% thì chuyển thành "cần ôn lại".
- Ưu tiên = khoảng cách tới level × 0,4 + phần thiếu so với ngưỡng × 1,2 + phần quên × 0,35, nhân 1,25 nếu thuộc mục tiêu.
- Ôn bài sau 1, 3, 7, 16, 35, 75 ngày. Từ 80 điểm thì giãn ra, dưới 60 lùi hai bậc.
- Nhầm cùng một cặp từ 3 lần trong 30 ngày thì kế hoạch thêm bài tập riêng cho cặp đó.
- Kế hoạch: Tối thiểu tới 10 phút, Chuyên sâu 1,6 lần. Tuần bận còn 40% và không có bài mới. Nghỉ từ 4 ngày thì bắt đầu bằng kiểm tra nhanh, giảm còn 70%, không bắt học bù.
