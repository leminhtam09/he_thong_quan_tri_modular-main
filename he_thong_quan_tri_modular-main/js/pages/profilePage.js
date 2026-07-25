import { requireAuth } from '../authGuard.js';
import { UserService } from '../services/UserService.js';
import { mountSkillMatrix } from '../skillMatrix.js';

const users = UserService();

// init tải hồ sơ hiện tại, mount Skill Matrix và lưu thay đổi profile.
async function init() {
  const user = await requireAuth();
  if (!user) return;
  const profile = await users.getCurrentUserProfile(user.uid);
  document.getElementById('profile-display-name').value = profile?.displayName || '';
  document.getElementById('profile-avatar').value = profile?.avatar || '';
  document.getElementById('profile-email').textContent = profile?.email || user.email || '';
  const matrix = mountSkillMatrix(document.getElementById('profile-skill-matrix'), profile?.skills);

  document.getElementById('profile-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('profile-message');
    const skills = matrix.getSkills();
    if (!skills.length) {
      message.textContent = 'Vui lòng chọn ít nhất một kỹ năng.';
      message.className = 'text-sm text-rose-300';
      return;
    }
    try {
      event.submitter.disabled = true;
      await users.updateUserProfile(user.uid, {
        displayName: document.getElementById('profile-display-name').value,
        avatar: document.getElementById('profile-avatar').value,
        skills
      });
      message.textContent = 'Đã cập nhật hồ sơ và kỹ năng.';
      message.className = 'text-sm text-emerald-300';
    } catch (error) {
      message.textContent = error.message || 'Không thể cập nhật hồ sơ.';
      message.className = 'text-sm text-rose-300';
    } finally {
      event.submitter.disabled = false;
    }
  });
}

init().catch(console.error);
