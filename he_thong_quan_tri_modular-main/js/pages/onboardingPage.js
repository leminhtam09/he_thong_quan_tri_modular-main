import { requireAuth, getAuthenticatedContext } from '../authGuard.js';
import { UserService } from '../services/UserService.js';
import { mountSkillMatrix } from '../skillMatrix.js';

const users = UserService();

// init bắt buộc user khai báo displayName/Skill Matrix lần đầu rồi lưu hồ sơ.
async function init() {
  const user = await requireAuth({ allowIncompleteOnboarding: true });
  if (!user) return;
  const { profile } = await getAuthenticatedContext();
  const displayName = document.getElementById('onboarding-display-name');
  if (displayName) displayName.value = profile?.displayName || user.displayName || '';
  const matrix = mountSkillMatrix(document.getElementById('onboarding-skill-matrix'), profile?.skills);

  document.getElementById('onboarding-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = document.getElementById('onboarding-error');
    const submit = event.submitter;
    const skills = matrix.getSkills();
    if (!skills.length) {
      errorBox.textContent = 'Vui lòng chọn ít nhất một kỹ năng.';
      errorBox.classList.remove('hidden');
      return;
    }

    try {
      if (submit) submit.disabled = true;
      errorBox.classList.add('hidden');
      const name = displayName?.value.trim();
      if (name && name !== profile?.displayName) await users.updateUserProfile(user.uid, { displayName: name });
      await users.saveUserSkills(user.uid, skills);
      window.location.replace('index.html');
    } catch (error) {
      console.error('Save onboarding failed:', error);
      errorBox.textContent = error.message || 'Không thể lưu hồ sơ kỹ năng.';
      errorBox.classList.remove('hidden');
      if (submit) submit.disabled = false;
    }
  });
}

init().catch((error) => {
  console.error('Onboarding init failed:', error);
  const errorBox = document.getElementById('onboarding-error');
  if (errorBox) {
    errorBox.textContent = 'Không thể tải Onboarding. Vui lòng tải lại trang.';
    errorBox.classList.remove('hidden');
  }
});
