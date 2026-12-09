# Hướng Dẫn Cài Đặt & Cập Nhật **Wenya-Tube** trên TV Samsung UA43U8500H (Tizen OS)

**Wenya-Tube** là ứng dụng xem YouTube trực tuyến qua Wi-Fi với giao diện phong cách Retro (lấy cảm hứng từ `NXT-Retro-Tube`) và cơ chế mở luồng phát siêu tốc. Sau khi cài xong, ứng dụng chạy **độc lập 100% trên Tivi** và hỗ trợ **tự cập nhật trực tiếp ngay trên Tivi**.

---

## Cách 1: Cài siêu nhanh qua **Apps2Samsung** (Khuyên dùng)

File cài đặt `.wgt` đã đóng gói sẵn tại:
* **Trên máy tính**: `release/WenyaTube.wgt`
* **Tải từ GitHub**: `https://github.com/VanNha586/WENYA-TUBE/raw/main/release/WenyaTube.wgt`

### Các bước thực hiện:
1. **Bật Developer Mode trên Tivi Samsung UA43U8500H**:
   * Mở mục **Apps** trên Tivi → di chuyển xuống **App Settings**.
   * Bấm nút **`123`** trên remote và nhập **`12345`**.
   * Bật **Developer Mode** sang **ON**, nhập **IP máy tính (hoặc điện thoại đang chạy Apps2Samsung)** rồi bấm **OK**.
   * **Khởi động lại Tivi** (giữ nút Nguồn 3–5 giây).
2. **Mở Apps2Samsung** (trên Windows, Android hoặc iOS cùng mạng Wi-Fi với Tivi):
   * Chọn kết nối tới IP của Tivi Samsung UA43U8500H.
   * Đăng nhập tài khoản Samsung trong Apps2Samsung để tự động cấp chứng chỉ ký app.
   * Chọn mục cài file tùy chỉnh (**Install custom `.wgt`**) → chọn tệp **`WenyaTube.wgt`** → bấm **Install**.
3. Mở mục **Apps** trên Tivi và thưởng thức **Wenya Tube**!

---

## Cập nhật trực tiếp ngay trên Tivi (OTA)

Sau khi đã cài `WenyaTube.wgt` lần đầu, những lần có bản mới bạn **không cần cắm máy tính hay mở Apps2Samsung nữa**:
1. Vào **Cài đặt** trong app Wenya Tube trên Tivi → chọn **Cập nhật trực tiếp trên TV (OTA)**.
2. App tự kiểm tra phiên bản mới nhất từ `github.com/VanNha586/WENYA-TUBE`, kiểm tra mã bảo mật **SHA-256** và tải về trực tiếp trên Tivi.
3. Bấm **Khởi động lại ứng dụng ngay** để áp dụng bản mới.
4. **Cơ chế an toàn tự quay về bản cũ**: Nếu bản cập nhật gặp sự cố khởi động 2 lần liên tiếp, ứng dụng tự động khôi phục về bản gốc trong `.wgt` để không bao giờ bị treo app.

---

## Cách 2: Cài qua Tizen CLI (Dành cho lập trình viên)

Nếu bạn đã cài Samsung Certificate trên Tizen Studio, có thể chạy script PowerShell:
```powershell
.\install-tv.ps1
```

---

## Bảng Phím Tắt Remote Samsung UA43U8500H

| Phím trên Remote | Khi duyệt danh sách | Khi đang xem Video |
| :--- | :--- | :--- |
| **▲ ▼ ◄ ►** | Di chuyển chọn thẻ / tab / bàn phím | **◄ ►**: Tua 10 giây · **▲ ▼**: Chọn nút điều khiển |
| **OK (Nhấn)** | Mở màn hình Xem video (Phương án B) | Phóng Toàn màn hình / Phát & Tạm dừng |
| **OK (Nhấn giữ)** | Mở Menu nhanh (Xem sau, Playlist, Kênh) | — |
| **Quay lại (Return)** | Về trang trước / Xóa chữ | Thu nhỏ về màn hình Xem → Về danh sách |
| **CH ⌃ / ⌄** | Đổi nhanh Tab Trang chủ | Chuyển Video tiếp theo |
| **Đỏ / Xanh lá / Vàng / Lam** | Tìm kiếm / Làm mới / — / Cài đặt | Chất lượng (tới 4K) / Phụ đề Việt / Toàn màn hình-Lấp đầy / Thông số |
