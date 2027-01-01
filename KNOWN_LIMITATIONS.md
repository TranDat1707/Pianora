# Giới hạn đã biết

**Nội dung**
- Mọi level đã có bài học, nhưng từ Level 7 trở đi nhiều mục dựa vào tự đánh giá: diễn tấu, hòa tấu, sáng tác và sức khỏe không đo được bằng ứng dụng. Cần giáo viên thật.
- Trích đoạn ở level cao là bài gốc ngắn hoặc bản giản lược, chưa phải tác phẩm đầy đủ ở trình độ đó.
- Bài học chỉ có tiếng Việt.
- Thư viện có 31 tác phẩm ngắn. Bản soạn chưa được giáo viên piano duyệt hay đối chiếu với ấn bản.

**Nhận diện**
- Micro chỉ nhận một nốt mỗi lúc; kết quả phụ thuộc phòng, đàn và thiết bị.
- Không nhận biết được tư thế, số ngón hay độ căng.
- MIDI cần Chrome hoặc Edge. iPhone, iPad và Safari không có Web MIDI.
- PDF chỉ để xem, không tự chuyển thành nốt. MP3 chỉ để nghe.
- MusicXML: nhập nốt, nhịp, hóa biểu và tempo; nốt hoa mỹ bị bỏ qua, liên ba được làm tròn và dấu lặp không được chơi lại. Ứng dụng báo khi gặp các trường hợp này.
- Trên phím máy tính và màn hình chạm không có lực nhấn.

**Dữ liệu**
- Không đồng bộ giữa các máy. Trình duyệt có thể xóa dữ liệu khi thiếu bộ nhớ, nên cần sao lưu.
- Tệp cài ngoại tuyến khoảng 8 MB.

**Kỹ thuật**
- Gia sư AI chưa chạy với khóa thật.
- `npm audit` báo 4 cảnh báo mức vừa trong công cụ đóng gói PWA, không nằm trong ứng dụng chạy thật. Chờ bản vá của thư viện.
- Hoa mỹ (trill, mordent, nốt tựa) được viết ra thành nốt thật, chưa có ký hiệu hoa mỹ riêng trên khuông. Swing viết bằng liên ba. Rubato, pedal nửa và pedal trái do người học tự nghe; ứng dụng không chấm.
- Âm thanh có hai cách phát. Cách 1 (Web Audio) là mặc định. Cách 2 (thẻ audio, như trang video) dùng khi Web Audio của trình duyệt bị kẹt: tiếng có thể trễ hơn, âm sắc không đổi theo lực, và không ghi âm được tiếng đàn của ứng dụng. Cả hai đã thử bằng WebKitGTK 2.52 và Chrome trên Linux, chưa thử trên Safari của máy Mac thật.
