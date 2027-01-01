# Cách chấm điểm

Nguồn: `src/core/scoring.ts`.

1. Mỗi nốt đã chơi được ghép với nốt cùng cao độ gần nhất trong cửa sổ 0,5 phách (từ 180 đến 400 ms).
2. Lệch trong 10% phách (50 đến 90 ms) là đúng nhịp. Xa hơn thì giảm dần đến 0 ở mép cửa sổ.
3. Nốt thừa nằm gần nốt bị thiếu được coi là nhấn nhầm nốt đó.

| Chỉ số | Trọng số | Cách tính |
|---|---|---|
| Nốt | 45 | nốt khớp / (khớp + thiếu + thừa) |
| Tiết tấu | 30 | trung bình điểm thời điểm của nốt khớp |
| Nhịp độ | 10 | độ đều của khoảng cách giữa các nốt |
| Hợp âm | 10 | các nốt vang cùng lúc |
| Độ dài | 5 | giữ 70 đến 120% trường độ, staccato tối đa 60% |
| Độ đều lực | 0 | chỉ hiển thị, không tính điểm |

Chỉ số mà thiết bị không đo được thì bỏ trống và không tính vào điểm chung. Phím máy tính và màn hình chạm không có lực nhấn. Micro không có độ dài, lực và hợp âm.

**Micro:** âm có độ tin dưới 0,85 là "chưa chắc". Nốt không nghe thấy cũng là "chưa chắc", vì micro không chứng minh được sự im lặng. Cả hai không tính lỗi.

**Chờ nốt và Hướng dẫn:** chỉ tính tỉ lệ bước đúng ngay lần đầu, không có điểm nhịp.
