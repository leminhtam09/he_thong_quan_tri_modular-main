import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { auth } from './firebase.js';
import { UserService } from './services/UserService.js';
import { hasCompletedProfileOnboarding } from './skillCatalog.js';

const users = UserService();
let contextPromise = null;

function currentPage() {
  return window.location.pathname.split('/').pop() || 'index.html';
}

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

export async function getAuthenticatedContext() {
  return authenticatedContext();
}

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

export async function logout({ redirectTo = 'auth.html' } = {}) {
  await signOut(auth);
  contextPromise = Promise.resolve({ user: null, profile: null });
  window.location.replace(redirectTo);
}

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
