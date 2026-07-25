import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

// Cấu hình project Firebase mà toàn bộ app dùng để xác thực và lưu dữ liệu.
const firebaseConfig = {
  apiKey: 'AIzaSyAyJf_oWffY--IEZNNz6dIcGyQ3ehTuuTY',
  authDomain: 'mindx-final-code.firebaseapp.com',
  projectId: 'mindx-final-code',
  storageBucket: 'mindx-final-code.firebasestorage.app',
  messagingSenderId: '640318138693',
  appId: '1:640318138693:web:876243cee42ddda7db762c',
  measurementId: 'G-498L9JRLKF'
};

// app tái sử dụng Firebase app đã có hoặc khởi tạo mới nếu chạy lần đầu.
export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
// auth là instance Firebase Authentication dùng chung cho các module đăng nhập.
export const auth = getAuth(app);
// db là instance Firestore dùng chung cho toàn bộ service dữ liệu.
export const db = getFirestore(app);
