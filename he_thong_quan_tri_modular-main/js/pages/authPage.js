import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { auth } from '../firebase.js';
import { redirectAuthenticated } from '../authGuard.js';

let loginMode = true;
const form = document.getElementById('auth-form');
const errorBox = document.getElementById('auth-error');

// renderMode đổi nhãn, field bắt buộc và trạng thái form giữa đăng nhập/đăng ký.
function renderMode() {
  document.getElementById('display-name-wrap').classList.toggle('hidden', loginMode);
  document.getElementById('display-name').required = !loginMode;
  document.getElementById('auth-title').textContent = loginMode ? 'Mừng bạn trở lại' : 'Tạo tài khoản';
  document.getElementById('auth-submit').textContent = loginMode ? 'Đăng nhập' : 'Đăng ký';
  document.getElementById('auth-toggle').textContent = loginMode
    ? 'Chưa có tài khoản? Đăng ký'
    : 'Đã có tài khoản? Đăng nhập';
  errorBox.classList.add('hidden');
}

// Nút toggle chuyển qua lại giữa chế độ login và register.
document.getElementById('auth-toggle').addEventListener('click', () => {
  loginMode = !loginMode;
  renderMode();
});

// Submit form gọi Firebase Auth rồi điều hướng theo luồng đăng nhập hoặc onboarding.
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.getElementById('auth-submit');
  button.disabled = true;
  errorBox.classList.add('hidden');
  try {
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (loginMode) {
      await signInWithEmailAndPassword(auth, email, password);
      window.location.replace('index.html');
    } else {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, {
        displayName: document.getElementById('display-name').value.trim()
      });
      window.location.replace('onboarding.html');
    }
  } catch (error) {
    console.error(error);
    errorBox.textContent = error.code === 'auth/email-already-in-use'
      ? 'Email này đã được sử dụng.'
      : error.code === 'auth/invalid-credential'
        ? 'Email hoặc mật khẩu không chính xác.'
        : `Không thể xác thực: ${error.message}`;
    errorBox.classList.remove('hidden');
    button.disabled = false;
  }
});

// Nếu user đã đăng nhập sẵn thì không ở lại trang auth.
redirectAuthenticated().catch(console.error);
