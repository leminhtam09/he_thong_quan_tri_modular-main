// Mock Cơ sở dữ liệu (Khởi tạo ban đầu)
const INITIAL_DATA = {
    projects: [
        { id: "p1", code: "PROJ01", name: "Xây Dựng Website Core", status: "Đang làm", projectMembers: ["m1","m2","m3"] },
        { id: "p2", code: "PROJ02", name: "Tích Hợp API Ví Điện Tử", status: "Planning", projectMembers: ["m1","m4"] }
    ],
    members: [
        { id: "m1", name: "Nguyễn Văn A", role: "Lead Developer", skills: ["JS", "Backend", "HTML"], maxWorkload: 5 },
        { id: "m2", name: "Trần Thị B", role: "UI/UX Designer", skills: ["Design", "CSS"], maxWorkload: 3 },
        { id: "m3", name: "Phạm Minh C", role: "Fullstack Dev", skills: ["JS", "CSS", "Frontend", "Backend"], maxWorkload: 4 },
        { id: "m4", name: "Lê Hoàng D", role: "QA Engineer", skills: ["Testing"], maxWorkload: 5 }
    ],
    tasks: [
        { id: "t1", name: "Thiết kế wireframe Dashboard", projectId: "p1", priority: "Cao", skill: "Design", assignedTo: "m2", status: "Done" },
        { id: "t2", name: "Viết logic CRUD Dự Án", projectId: "p1", priority: "Trung Bình", skill: "JS", assignedTo: "m1", status: "In Progress" },
        { id: "t3", name: "Cấu hình API webhook ngân hàng", projectId: "p2", priority: "Cao", skill: "Backend", assignedTo: "None", status: "To-Do" },
        { id: "t4", name: "Viết testcases logic phân việc", projectId: "p1", priority: "Thấp", skill: "Testing", assignedTo: "None", status: "To-Do" }
    ]
};

//  ===========================================================
// CẤU HÌNH FIREBASE SETUP:
// Khi bạn muốn chuyển sang dùng Firebase thực tế, hãy bỏ comment dưới đây 
// và thay thế logic load/save tương ứng từ Firestore SDK nhé!
// ===========================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAyJf_oWffY--IEZNNz6dIcGyQ3ehTuuTY",
  authDomain: "mindx-final-code.firebaseapp.com",
  projectId: "mindx-final-code",
  storageBucket: "mindx-final-code.firebasestorage.app",
  messagingSenderId: "640318138693",
  appId: "1:640318138693:web:876243cee42ddda7db762c",
  measurementId: "G-498L9JRLKF"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);


export function loadDatabase() {
    let data = localStorage.getItem("task_ai_db");
    if (!data) {
        localStorage.setItem("task_ai_db", JSON.stringify(INITIAL_DATA));
        return INITIAL_DATA;
    }
    return JSON.parse(data);
}

export function saveDatabase(data) {
    localStorage.setItem("task_ai_db", JSON.stringify(data));
}
