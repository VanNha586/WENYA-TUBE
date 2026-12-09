# Hướng Dẫn Cài Đặt & Sử Dụng **Wenya-Tube** trên Tivi Samsung UA43U8500H (43" 4K Tizen)

**Wenya-Tube** là ứng dụng xem YouTube trực tuyến qua Wi-Fi với giao diện phong cách Retro (lấy cảm hứng từ `NXT-Retro-Tube`) và cơ chế mở luồng phát siêu tốc. Sau khi cài xong, ứng dụng chạy **độc lập 100% trên Tivi**, không cần bật máy tính.

---

## Phần 1: Bật Chế Độ Nhà Phát Triển (Developer Mode) trên TV Samsung U8500H

1. Bật Tivi Samsung và kết nối **cùng mạng Wi-Fi** với máy tính Windows của bạn.
2. Bấm nút **Home** (hình ngôi nhà) trên remote → mở mục **Apps** (Ứng dụng).
3. Di chuyển xuống dưới cùng vào mục **App Settings** (Cài đặt ứng dụng).
4. Trên remote, bấm nút **123** để hiện bàn phím số (hoặc nhập trực tiếp) và gõ mã **`12345`**.
5. Hộp thoại **Developer Mode** hiện ra:
   * Gạt **Developer Mode** sang **ON**.
   * Nhập **địa chỉ IP của máy tính** (mở PowerShell trên máy tính gõ `ipconfig` để xem IPv4, ví dụ `192.168.1.10`).
   * Bấm **OK**.
6. **Khởi động lại Tivi** (giữ nút Nguồn trên remote 3–5 giây đến khi logo Samsung hiện lại, hoặc rút phích cắm rồi cắm lại).
7. Mở lại mục **Apps**, bạn sẽ thấy dòng chữ đỏ **`Develop Mode`** ở góc trên màn hình.

---

## Phần 2: Tạo Chứng Chỉ Samsung (Chỉ cần làm 1 lần duy nhất)

Trên các dòng Tivi Samsung Tizen đời mới (Tizen 7 / 8 / 9), mọi file `.wgt` bắt buộc phải ký bằng **Samsung Certificate** gắn với mã DUID của chính chiếc Tivi đó:

1. Mở **Tizen Studio** (hoặc extension Tizen trong VS Code trên máy tính của bạn).
2. Mở **Certificate Manager** → chọn dấu **+** → chọn **Samsung** → **TV** → tạo Profile mới.
3. Ở bước **Distributor Certificate**, kết nối tới IP của Tivi để tự động lấy **DUID** của Tivi, đăng nhập tài khoản Samsung miễn phí để cấp chứng chỉ.

---

## Phần 3: Đẩy Ứng Dụng `Wenya-Tube` Lên Tivi

Mở PowerShell tại thư mục `f:\App Samsung Tizen\Wenya-Tube` và chạy script tự động:

```powershell
.\install-tv.ps1
```

Script sẽ tự động:
1. Kết nối tới IP Tivi Samsung UA43U8500H qua `sdb.exe`.
2. Build mã nguồn tối ưu cho Tizen Web Engine (`tizen build-web`).
3. Ký file `.wgt` bằng Samsung Certificate Profile của bạn.
4. Cài đặt thẳng **Wenya Tube** vào màn hình **Apps** của Tivi!

> **Lưu ý:** Sau khi cài xong, bạn có thể tắt **Developer Mode** trên Tivi nếu muốn, hoặc để nguyên để sau này cập nhật bản mới dễ dàng.

---

## Phần 4: Thử Nhanh Giao Diện Trên Máy Tính (Không cần Tivi)

Bạn có thể mở xem thử và chạy ứng dụng ngay trên trình duyệt máy tính bằng lệnh:

```powershell
npm.cmd run dev
```
Sau đó mở trình duyệt vào địa chỉ `http://127.0.0.1:8500` (dùng các phím mũi tên `▲ ▼ ◄ ►`, `Enter`, `Esc`/`Backspace`, `R`/`G`/`Y`/`B`).

---

## Phần 5: Bảng Phím Tắt Remote Samsung UA43U8500H

| Phím trên Remote | Khi duyệt danh sách | Khi đang xem Video |
| :--- | :--- | :--- |
| **▲ ▼ ◄ ►** | Di chuyển chọn thẻ / tab / bàn phím | **◄ ►**: Tua 10 giây · **▲ ▼**: Chọn nút điều khiển |
| **OK (Nhấn)** | Mở màn hình Xem video (Phương án B) | Phóng Toàn màn hình / Phát & Tạm dừng |
| **OK (Nhấn giữ)** | Mở Menu nhanh (Xem sau, Playlist, Kênh) | — |
| **Quay lại (Return)** | Về trang trước / Xóa chữ | Thu nhỏ về màn hình Xem → Về danh sách |
| **CH ⌃ / ⌄** | Đổi nhanh Tab Trang chủ | Chuyển Video tiếp theo |
| **Đỏ / Xanh lá / Vàng / Lam** | Tìm kiếm / Làm mới / — / Cài đặt | Chất lượng (tới 4K) / Phụ đề Việt / Toàn màn hình-Lấp đầy / Thông số |
