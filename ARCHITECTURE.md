# Kiến trúc

React 19, TypeScript, Vite, Tailwind 4, Dexie (IndexedDB), zustand, VexFlow, Web Audio, Web MIDI. Không có máy chủ bắt buộc.

```
content/*.yaml ──(scripts/build-content.ts: kiểm tra + sinh JSON)──> src/content/generated
src/core   thuần logic, không DOM: nhạc lý, bản nhạc, sinh bài, chấm điểm, thích nghi, cao độ, nhập tệp, gia sư
src/audio  tiếng đàn, đầu vào (MIDI, micro, phím, chạm), ghi âm
src/db     lược đồ Dexie (db.ts) và nghiệp vụ trên dữ liệu (learn.ts)
src/ui     thành phần dùng chung: Practice, Piano, Sheet, Falling, Activity, Report
src/pages  29 màn hình
server/    tùy chọn: phục vụ dist và chuyển tiếp gia sư AI
```

## Luồng chấm điểm
Đầu vào phát sự kiện `{midi, t, vel, source, confidence}` → `Practice` trừ độ trễ từng nguồn → `analyzeTimed` hoặc `analyzeWait` → `recordAttempt` cập nhật năng lực, ảnh chụp ngày và dấu mốc trong một giao dịch.

## Quyết định
- **HashRouter và `base: './'`**: chạy được ở mọi đường dẫn tĩnh, gồm GitHub Pages.
- **Nội dung là YAML có kiểm tra**: sai nhịp, tay giãn quá mức, đáp án sai chỉ số hay thiếu điều kiện đều làm build thất bại.
- **Bài tập sinh từ seed**: lưu seed là dựng lại đúng bài cũ.
- **Khóa AI chỉ ở máy chủ**: có kiểm tra origin, giới hạn 20 yêu cầu mỗi phút và 64 KB. `server/providers.mjs` là nơi thêm nhà cung cấp.
- **Service worker kiểu `prompt`**: người học chọn lúc cập nhật, không bị tải lại giữa bài.
