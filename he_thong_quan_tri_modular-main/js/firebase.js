// file: js/firebase.js
// Dùng Firebase ESM từ CDN để chạy trực tiếp trong trình duyệt (không cần bundler)
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js"; // Chuẩn bị sẵn cho việc lưu Data sau này

// BẠN SẼ DÁN API CỦA BẠN VÀO ĐÂY SAU:
const firebaseConfig = {
  apiKey: "AIzaSyAyJf_oWffY--IEZNNz6dIcGyQ3ehTuuTY",
  authDomain: "mindx-final-code.firebaseapp.com",
  projectId: "mindx-final-code",
  storageBucket: "mindx-final-code.firebasestorage.app",
  messagingSenderId: "640318138693",
  appId: "1:640318138693:web:876243cee42ddda7db762c",
  measurementId: "G-498L9JRLKF"
};

// Tránh lỗi duplicate-app khi cùng lúc load nhiều module/pages
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

// Xuất các dịch vụ ra để dùng
export const auth = getAuth(app);
export const db = getFirestore(app);
