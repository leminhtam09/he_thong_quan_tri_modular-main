import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { auth } from './firebase.js';
import { UserService } from './services/UserService.js';
import { hasCompletedProfileOnboarding } from './skillCatalog.js';

const users = UserService();
let contextPromise = null;

// currentPage trả tên file HTML hiện tại để tránh redirect lặp.
function currentPage() {
  return window.location.pathname.split('/').pop() || 'index.html';
}

// authenticatedContext lấy user Firebase, tạo hồ sơ nếu cần và cache kết quả trong phiên trang.
function authenticatedContext() {
  if (contextPromise) return contextPromise;
  contextPromise = new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        unsubscribe();
        if (!user) {
          resolve({ user: null, profile: null });
          return;
        }
        try {
          await users.createUser(user);
          const profile = await users.getCurrentUserProfile(user.uid);
          resolve({ user, profile });
        } catch (error) {
          reject(error);
        }
      },
      reject
    );
  });
  return contextPromise;
}

// getAuthenticatedContext trả cả user và profile cho page cần đọc hồ sơ hiện tại.
export async function getAuthenticatedContext() {
  return authenticatedContext();
}

// requireAuth chặn trang khi chưa đăng nhập hoặc chưa hoàn tất onboarding.
export async function requireAuth({
  redirectTo = 'auth.html',
  onboardingPage = 'onboarding.html',
  allowIncompleteOnboarding = false
} = {}) {
  const { user, profile } = await authenticatedContext();
  if (!user) {
    if (currentPage() !== redirectTo) window.location.replace(redirectTo);
    return null;
  }
  if (!allowIncompleteOnboarding && !hasCompletedProfileOnboarding(profile)) {
    if (currentPage() !== onboardingPage) window.location.replace(onboardingPage);
    return null;
  }
  return user;
}

// redirectAuthenticated đẩy user đã đăng nhập khỏi trang auth tới dashboard hoặc onboarding.
export async function redirectAuthenticated({
  completedRedirectTo = 'index.html',
  onboardingRedirectTo = 'onboarding.html'
} = {}) {
  const { user, profile } = await authenticatedContext();
  if (!user) return null;
  window.location.replace(
    hasCompletedProfileOnboarding(profile) ? completedRedirectTo : onboardingRedirectTo
  );
  return user;
}

// logout đăng xuất Firebase, reset cache xác thực và chuyển về trang đăng nhập.
export async function logout({ redirectTo = 'auth.html' } = {}) {
  await signOut(auth);
  contextPromise = Promise.resolve({ user: null, profile: null });
  window.location.replace(redirectTo);
}

// bindSharedLogout gắn handler cho nút đăng xuất có trong layout dùng chung.
function bindSharedLogout() {
  const button = document.getElementById('shared-logout') || document.getElementById('btn-logout');
  if (!button || button.dataset.authBound === 'true') return;
  button.dataset.authBound = 'true';
  button.addEventListener('click', () => {
    logout().catch((error) => {
      console.error('Logout failed:', error);
      alert('Đăng xuất thất bại. Vui lòng thử lại.');
    });
  });
}

if (!['auth.html'].includes(currentPage())) {
  document.addEventListener('DOMContentLoaded', bindSharedLogout);
}
