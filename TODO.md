1. Luồng Xác thực (Authentication Flow)

Plaintext
[Người dùng] -> Nhập thông tin tại (auth.html / Authpage.jsx)
   |
   v
[firebase.js] -> Gửi request tạo User/Login lên Firebase Authentication
   |
   v
[Firebase Auth] -> Trả về Token (Credential) & Lưu trạng thái (Local/Session Storage)
   |
   v
[authGuard.js] -> Lắng nghe trạng thái (onAuthStateChanged). 
                  - Nếu chưa log in: Đá về auth.html
                  - Nếu đã log in: Cho phép truy cập index.html, analytics.html

2. Luồng Xử lý Dữ liệu (Database Flow)

Plaintext
[Giao diện index.html/analytics.html] -> User thao tác (thêm/sửa/xóa)
   |
   v
[components.js] -> Lắng nghe sự kiện (onClick, onSubmit...)
   |
   v
[FirestoreService.js] HOẶC [database.js] -> Đóng gói dữ liệu thành JSON
   |
   v
[Firebase Cloud Firestore / Realtime DB] -> Kiểm tra quyền qua (firestore.rules / database.rules.json)
   |
   v
[Cơ sở dữ liệu] -> Cập nhật dữ liệu thành công -> Trả về callback/Promise
   |
   v
[Giao diện] -> Render lại UI (Hiển thị dữ liệu mới)

3. Luồng Xử lý AI (AI Engine Flow)

Plaintext
[Người dùng] -> Đặt câu hỏi / Yêu cầu phân tích tại giao diện
   |
   v
[ai-engine.js] -> Lấy ngữ cảnh hiện tại (context từ DB hoặc UI)
   |
   v
[API bên thứ 3 (OpenAI/Gemini...)] -> Gửi prompt & Nhận kết quả
   |
   v
[Giao diện] -> Trả lời người dùng hoặc tự động vẽ biểu đồ (analytics.html)

