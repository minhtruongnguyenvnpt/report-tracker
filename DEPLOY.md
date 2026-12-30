# Hướng dẫn chạy Online (Đồng bộ PC/Điện thoại + Nhắc Telegram tự động mỗi sáng)

Toàn bộ stack dưới đây đều **miễn phí** và **không cần bật máy tính** để nhắc lịch.

---

## Bước 1: Tạo database miễn phí trên Supabase
1. Truy cập https://supabase.com → đăng nhập → **New Project**.
2. Chọn mật khẩu database, chọn region gần Việt Nam (ví dụ `Singapore`) → chờ khoảng 1–2 phút.
3. Vào mục **SQL Editor** → **New query** → dán toàn bộ nội dung file `supabase-schema.sql` → nhấn **Run**.
4. Vào **Project Settings → API** (hoặc nút **Connect**), sao chép 2 thông tin:
   - **Project URL** (dạng `https://xxxxxxxx.supabase.co`)
   - **anon / public key** (key dài bắt đầu bằng `eyJ...`)

---

## Bước 2: Đưa web app lên GitHub Pages (để có link online)
1. Tạo tài khoản/repository mới trên GitHub (ví dụ `report-tracker`).
2. Tải toàn bộ thư mục dự án lên repository, đảm bảo có đủ:
   - `index.html`, `styles.css`, `app.js`
   - `scripts/telegram-reminder.mjs`
   - `.github/workflows/telegram-reminder.yml`
   - `supabase-schema.sql`
3. Trong repository trên GitHub, vào **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` → nhấn **Save**.
4. Chờ 1 phút, bạn sẽ nhận link online dạng `https://<username>.github.io/report-tracker/`.

> **Lưu ý bảo mật:** Không commit file `telegram-config.json` (chứa Bot Token thật) lên repository công khai! Hãy luôn lưu Token trong **GitHub Secrets** (Bước 4).

---

## Bước 3: Kết nối đồng bộ trên máy tính & điện thoại
1. Mở link GitHub Pages (hoặc `index.html`) trên **máy tính**.
2. Nhấn nút **Đồng bộ** ở góc trên bên phải.
3. Dán **Project URL** và **Anon Public Key** từ Bước 1 → nhấn **Lưu & Bật đồng bộ**.
4. Nếu trên máy tính đang có sẵn báo cáo cũ, nhấn **Đẩy dữ liệu hiện có lên Cloud** để đưa hết lên Supabase.
5. Mở cùng đường link đó trên **điện thoại** → nhấn **Đồng bộ** → nhập lại đúng **Project URL** & **Anon Public Key** → dữ liệu sẽ tự tải về và đồng bộ 2 chiều!

---

## Bước 4: Bật nhắc Telegram tự động mỗi 08:00 sáng (không cần bật máy)
1. Trong repository GitHub, vào **Settings → Secrets and variables → Actions**.
2. Nhấn **New repository secret** và thêm lần lượt 4 secret:
   - `SUPABASE_URL` → Project URL ở Bước 1
   - `SUPABASE_ANON_KEY` → Anon Public Key ở Bước 1
   - `TELEGRAM_BOT_TOKEN` → Bot Token lấy từ `@BotFather`
   - `TELEGRAM_CHAT_ID` → Chat ID lấy từ `@userinfobot` hoặc `getUpdates`
3. Vào tab **Actions** trên GitHub → chọn workflow **Telegram Report Reminder** → nhấn **Run workflow** để gửi thử ngay.
4. Từ hôm sau, GitHub Actions sẽ tự chạy lúc **08:00 sáng giờ Việt Nam** (`0 1 * * *` UTC) mỗi ngày.

*(Nếu muốn đổi giờ gửi, sửa dòng `cron: "0 1 * * *"` trong file `.github/workflows/telegram-reminder.yml`. Nhớ giờ GitHub tính theo UTC = giờ Việt Nam trừ 7.)*
