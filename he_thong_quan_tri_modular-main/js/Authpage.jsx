import React, { useState } from 'react';
import { 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    updateProfile 
} from "firebase/auth";
import { auth } from './firebase'; // Import file firebase vừa tạo ở trên

export default function AuthPage() {
    const [isLogin, setIsLogin] = useState(true);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setIsLoading(true);

        try {
            if (isLogin) {
                // LOGIC ĐĂNG NHẬP
                await signInWithEmailAndPassword(auth, email, password);
                alert("Đăng nhập thành công!");
                // Chuyển hướng về trang index.html
                window.location.href = "/index.html"; 
            } else {
                // LOGIC ĐĂNG KÝ
                const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                // Cập nhật tên hiển thị
                await updateProfile(userCredential.user, {
                    displayName: displayName
                });
                alert("Đăng ký thành công!");
                // Chuyển hướng về trang index.html
                window.location.href = "/index.html";
            }
        } catch (error) {
            console.error(error);
            // Bắt lỗi tiếng Việt cơ bản
            if (error.code === 'auth/email-already-in-use') setErrorMsg('Email này đã được sử dụng!');
            else if (error.code === 'auth/wrong-password') setErrorMsg('Sai mật khẩu!');
            else if (error.code === 'auth/user-not-found') setErrorMsg('Không tìm thấy tài khoản này!');
            else setErrorMsg('Có lỗi xảy ra: ' + error.message);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 font-['Plus_Jakarta_Sans'] relative overflow-hidden">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-cyan-500/20 rounded-full blur-[120px] pointer-events-none"></div>
            
            <div className="relative w-full max-w-md bg-slate-900/80 backdrop-blur-xl border border-slate-700/50 p-8 rounded-3xl shadow-[0_0_40px_rgba(0,0,0,0.8)] z-10">
                <div className="text-center mb-8">
                    <div className="inline-block p-4 rounded-full bg-slate-950 border border-slate-800 mb-4 shadow-[0_0_20px_rgba(34,211,238,0.2)]">
                        <i className="fa-solid fa-layer-group text-3xl text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.9)]"></i>
                    </div>
                    <h2 className="text-3xl font-extrabold tracking-tight text-white">
                        {isLogin ? 'Mừng trở lại!' : 'Tạo tài khoản'}
                    </h2>
                </div>

                {errorMsg && (
                    <div className="bg-rose-500/10 border border-rose-500 text-rose-400 p-3 rounded-lg text-sm mb-4 text-center">
                        {errorMsg}
                    </div>
                )}

                <form className="space-y-5" onSubmit={handleSubmit}>
                    {!isLogin && (
                        <div className="space-y-2">
                            <label className="text-sm font-semibold text-slate-300">Tên hiển thị</label>
                            <div className="relative group">
                                <i className="fa-solid fa-user absolute left-4 top-3.5 text-slate-500 group-focus-within:text-cyan-400 transition-colors"></i>
                                <input required type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tên của bạn" className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-3 pl-11 pr-4 text-white focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all" />
                            </div>
                        </div>
                    )}
                    
                    <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-300">Email</label>
                        <div className="relative group">
                            <i className="fa-solid fa-envelope absolute left-4 top-3.5 text-slate-500 group-focus-within:text-cyan-400 transition-colors"></i>
                            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@aipm.vn" className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-3 pl-11 pr-4 text-white focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all" />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-300">Mật khẩu</label>
                        <div className="relative group">
                            <i className="fa-solid fa-lock absolute left-4 top-3.5 text-slate-500 group-focus-within:text-cyan-400 transition-colors"></i>
                            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" minLength="6" className="w-full bg-slate-950/50 border border-slate-800 rounded-xl py-3 pl-11 pr-4 text-white focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all" />
                        </div>
                    </div>

                    <button disabled={isLoading} className="w-full mt-6 bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-slate-950 font-extrabold py-3.5 px-4 rounded-xl text-sm shadow-[0_0_20px_rgba(34,211,238,0.5)] transition-all">
                        {isLoading ? 'ĐANG XỬ LÝ...' : (isLogin ? 'ĐĂNG NHẬP' : 'ĐĂNG KÝ')}
                    </button>
                </form>

                <div className="mt-8 text-center">
                    <button onClick={() => { setIsLogin(!isLogin); setErrorMsg(''); }} className="text-sm text-slate-400 hover:text-cyan-400 transition-colors">
                        {isLogin ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Đăng nhập'}
                    </button>
                </div>
            </div>
        </div>
    );
}