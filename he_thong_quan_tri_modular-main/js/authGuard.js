import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { auth } from './firebase.js';
import { UserService } from './services/UserService.js';

const CURRENT_USER_KEY = 'ai_pm_currentUser';
let authPromise = null;

function cacheUser(user) {
  if (!user) {
    sessionStorage.removeItem(CURRENT_USER_KEY);
    return;
  }

  sessionStorage.setItem(
    CURRENT_USER_KEY,
    JSON.stringify({
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || ''
    })
  );
}

async function upsertUserProfile(user) {
  if (!user) return;
  const users = UserService();
  await users.createUser({
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    name: user.displayName || '',
    avatar: user.photoURL || ''
  });
}

export function getCachedCurrentUser() {
  try {
    return JSON.parse(sessionStorage.getItem(CURRENT_USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function requireAuth({ redirectTo = 'auth.html' } = {}) {
  if (authPromise) return authPromise;

  authPromise = new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();

      if (!user) {
        cacheUser(null);
        const currentPage = window.location.pathname.split('/').pop() || 'index.html';
        if (currentPage !== redirectTo) {
          window.location.replace(redirectTo);
        }
        resolve(null);
        return;
      }

      cacheUser(user);
      try {
        await upsertUserProfile(user);
      } catch (error) {
        console.error('Unable to sync user profile:', error);
      }
      resolve(user);
    });
  });

  return authPromise;
}

export function redirectAuthenticated({ redirectTo = 'index.html' } = {}) {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      cacheUser(user);
      if (user) window.location.replace(redirectTo);
      resolve(user);
    });
  });
}

export async function logout({ redirectTo = 'auth.html' } = {}) {
  await signOut(auth);
  cacheUser(null);
  window.location.replace(redirectTo);
}

function bindSharedLogout() {
  const button = document.getElementById('shared-logout');
  if (!button || button.dataset.bound === '1') return;
  button.dataset.bound = '1';
  button.addEventListener('click', () => {
    logout().catch((error) => {
      console.error('Logout failed:', error);
      alert('Dang xuat that bai. Vui long thu lai.');
    });
  });
}

const page = window.location.pathname.split('/').pop() || 'index.html';
if (page !== 'auth.html') {
  requireAuth().then(bindSharedLogout);
  document.addEventListener('DOMContentLoaded', bindSharedLogout);
}
