import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAyJf_oWffY--IEZNNz6dIcGyQ3ehTuuTY',
  authDomain: 'mindx-final-code.firebaseapp.com',
  projectId: 'mindx-final-code',
  storageBucket: 'mindx-final-code.firebasestorage.app',
  messagingSenderId: '640318138693',
  appId: '1:640318138693:web:876243cee42ddda7db762c',
  measurementId: 'G-498L9JRLKF'
};

// Đây là nơi duy nhất trong ứng dụng khởi tạo Firebase.
export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
