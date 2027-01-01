# Pianora

Ứng dụng học piano cá nhân, từ nốt đầu tiên đến trình độ cao. Tiếng Việt là ngôn ngữ chính, giao diện chuyển được sang tiếng Anh. Mọi dữ liệu nằm trên máy của bạn, không cần tài khoản và không cần API trả phí.

**Tình trạng nội dung:** Level 0, 1 và 2 có đủ 47 bài học. Level 3 đến 10 có mục tiêu, học phần, bài kỹ thuật, luyện tai và bài kiểm tra, nhưng **chưa có bài học chi tiết** (273 bài trong kế hoạch). Xem [CONTENT_INVENTORY.md](CONTENT_INVENTORY.md) và [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Cài trên macOS

1. Cài [Node.js](https://nodejs.org) bản 22 trở lên.
2. Mở Terminal:

```bash
git clone https://github.com/TranDat1707/Pianora.git
cd Pianora
npm install
npm run build
npm run serve
```

3. Mở <http://127.0.0.1:8787> bằng Chrome hoặc Edge.
4. Muốn có biểu tượng ứng dụng và dùng ngoại tuyến: bấm nút cài đặt ở thanh địa chỉ. Sau lần mở đầu tiên, ứng dụng chạy được khi mất mạng.

Cập nhật: `git pull && npm install && npm run build`, rồi chạy lại `npm run serve`. Dữ liệu học nằm trong trình duyệt, không bị ảnh hưởng. Hãy luôn mở cùng một địa chỉ: `127.0.0.1`, `localhost` và trang GitHub Pages có kho dữ liệu riêng.

## Dùng trên iPhone, iPad

Micro và chế độ ngoại tuyến cần HTTPS, nên cách gọn nhất là GitHub Pages:

1. Trong kho GitHub: **Settings → Pages → Source → GitHub Actions**.
2. Vào **Actions → CI → Run workflow**. Khi xong, trang nằm ở `https://trandat1707.github.io/Pianora/`.
3. Mở bằng Safari, bấm **Chia sẻ → Thêm vào MH chính**.

Chỉ thử nhanh trong mạng Wi-Fi nhà: `HOST=0.0.0.0 npm run serve` rồi mở `http://<IP của máy Mac>:8787`. Cách này không có micro và ngoại tuyến.

Safari trên iPhone và iPad không hỗ trợ Web MIDI. Hãy dùng đàn ảo hoặc micro. Dữ liệu không tự đồng bộ giữa các máy: dùng sao lưu và khôi phục.

## Nối piano điện

1. Nối cổng USB (USB to Host) của đàn với máy tính, bật đàn.
2. Dùng Chrome hoặc Edge, mở **Đàn MIDI và micro**, bấm **Kết nối** và cho phép.
3. Chơi một nốt; tên nốt hiện ở đầu trang.
4. Nếu nghe tiếng hai lần, tắt **Phát tiếng khi chơi đàn MIDI** trong Cài đặt.
5. Bấm **Đo độ trễ** và chơi theo 16 tiếng tách.

## Hiệu chỉnh micro cho đàn cơ

1. Đặt thiết bị gần đàn, phòng yên tĩnh, đeo tai nghe khi bật đếm nhịp.
2. Mở **Đàn MIDI và micro**, bấm **Đo tiếng ồn phòng** và giữ im lặng.
3. Bấm **Bật micro**, chơi từng nốt từ thấp lên cao và xem tên nốt.
4. Đo độ trễ. Nếu đàn lệch chuẩn, sửa **Chuẩn cao độ A4** trong Cài đặt.

Micro chỉ nhận **từng nốt một**. Nó không chấm hợp âm, hai tay cùng lúc, độ dài hay lực nhấn. Âm nghe không chắc được đánh dấu "chưa chắc", không tính là lỗi. Âm thanh được xử lý trên máy, không gửi đi đâu.

## Gia sư AI (không bắt buộc)

Không cấu hình thì gia sư trả lời bằng quy tắc và số liệu đo được, luôn ghi rõ nguồn. Muốn bật AI:

1. `cp .env.example .env`
2. Điền `ANTHROPIC_API_KEY` ([Claude Console](https://platform.claude.com)), hoặc đặt `AI_PROVIDER=openai` cùng `OPENAI_API_KEY` và `OPENAI_MODEL`.
3. Chạy lại `npm run serve`.

Khóa chỉ nằm ở máy chủ, không tới trình duyệt. Mỗi câu hỏi gửi đi kèm bản tóm tắt số liệu (không có tên và bản ghi), bạn xem được trước khi gửi. Nhà cung cấp tính phí theo lượng dùng. Model mặc định là Claude Opus 5.6, cần chính sách lưu dữ liệu 30 ngày; khi model từ chối, yêu cầu tự chuyển sang model dự phòng. GitHub Pages chỉ phục vụ tệp tĩnh nên ở đó không có AI. Nếu đặt `HOST=0.0.0.0`, người cùng mạng cũng dùng được khóa của bạn.

## Sao lưu và khôi phục

- **Sao lưu dữ liệu → Tải tệp sao lưu**, mỗi tháng một lần, cất ở nơi khác. Chọn thêm bản ghi âm và PDF nếu cần.
- Khôi phục: cùng trang, **Chọn tệp sao lưu**. Tệp được kiểm tra trước; tệp hỏng thì dữ liệu cũ giữ nguyên.
- Bấm **Xin giữ lâu dài** để trình duyệt không tự dọn. Xóa dữ liệu trang web trong trình duyệt là xóa tiến độ.

## Phát triển

`npm run dev`, `npm test`, `npm run build`, `npm run e2e` (đặt `CHROME=/đường/dẫn/chrome` để dùng Chrome có sẵn). Xem [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md), [PROGRESS.md](PROGRESS.md).

## Nguồn và giấy phép

Mã nguồn: MIT. Bài học và bản soạn: CC BY 4.0. Giai điệu truyền thống thuộc phạm vi công cộng. Tiếng đàn: Salamander Grand Piano của Alexander Holm, CC BY 3.0. Pianora không thuộc hệ thống khảo thí nào; Level là thang riêng, không tương đương bậc thi chính thức.
