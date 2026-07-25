import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile
} from 'firebase/auth';
import { auth } from './firebase.js';

// AuthPage là component React cũ cho form đăng nhập/đăng ký bằng Firebase Auth.
export default function AuthPage() {
  const [loginMode, setLoginMode] = useState(true);
  const [error, setError] = useState('');

  // submit gửi form theo chế độ hiện tại rồi điều hướng tới dashboard hoặc onboarding.
  async function submit(event) {
    event.preventDefault();
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      if (loginMode) {
        await signInWithEmailAndPassword(auth, data.get('email'), data.get('password'));
        window.location.assign('index.html');
      } else {
        const credential = await createUserWithEmailAndPassword(auth, data.get('email'), data.get('password'));
        await updateProfile(credential.user, { displayName: data.get('displayName') });
        window.location.assign('onboarding.html');
      }
    } catch (authError) {
      setError(authError.message);
    }
  }

  return (
    <form onSubmit={submit}>
      {!loginMode && <input name="displayName" required placeholder="Tên hiển thị" />}
      <input name="email" type="email" required placeholder="Email" />
      <input name="password" type="password" minLength={6} required placeholder="Mật khẩu" />
      {error && <p role="alert">{error}</p>}
      <button type="submit">{loginMode ? 'Đăng nhập' : 'Đăng ký'}</button>
      <button type="button" onClick={() => setLoginMode((value) => !value)}>
        {loginMode ? 'Đăng ký tài khoản' : 'Quay lại đăng nhập'}
      </button>
    </form>
  );
}
