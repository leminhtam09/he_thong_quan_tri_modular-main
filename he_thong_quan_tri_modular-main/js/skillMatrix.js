import { SKILL_CATALOG, SKILL_LEVELS, normalizeSkills } from './skillCatalog.js';

// escapeHtml làm sạch text trước khi chèn vào template HTML của component.
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

// mountSkillMatrix dựng UI chọn kỹ năng, quản lý state nội bộ và trả API getSkills().
export function mountSkillMatrix(container, initialSkills = []) {
  if (!container) throw new Error('Skill Matrix container is missing.');
  const selected = new Map(normalizeSkills(initialSkills).map((skill) => [skill.skillId, skill.level]));

  // render vẽ lại danh mục skill theo category và danh sách skill đã chọn.
  const render = () => {
    const categories = [...new Set(SKILL_CATALOG.map((skill) => skill.category))];
    container.innerHTML = `
      <div class="space-y-5">
        ${categories.map((category) => `
          <section>
            <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(category)}</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${SKILL_CATALOG.filter((skill) => skill.category === category).map((skill) => {
                const checked = selected.has(skill.skillId);
                return `
                  <div class="rounded-xl border ${checked ? 'border-cyan-500/60 bg-cyan-500/5' : 'border-slate-800 bg-slate-950/50'} p-3">
                    <label class="flex items-center gap-3 cursor-pointer">
                      <input class="skill-checkbox h-4 w-4" type="checkbox" data-skill-id="${skill.skillId}" ${checked ? 'checked' : ''}>
                      <span class="font-semibold text-sm text-slate-200 flex-1">${escapeHtml(skill.name)}</span>
                    </label>
                    ${checked ? `
                      <select class="skill-level mt-3 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm" data-skill-id="${skill.skillId}" aria-label="Trình độ ${escapeHtml(skill.name)}">
                        ${SKILL_LEVELS.map((level) => `<option value="${level}" ${selected.get(skill.skillId) === level ? 'selected' : ''}>${level}</option>`).join('')}
                      </select>` : ''}
                  </div>`;
              }).join('')}
            </div>
          </section>`).join('')}
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-4">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Kỹ năng đã chọn (${selected.size})</p>
          <div class="flex flex-wrap gap-2">
            ${selected.size
              ? [...selected].map(([skillId, level]) => {
                  const skill = SKILL_CATALOG.find((item) => item.skillId === skillId);
                  return `<span class="px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-semibold">${escapeHtml(skill.name)} · ${level}</span>`;
                }).join('')
              : '<span class="text-sm text-slate-500">Chưa chọn kỹ năng nào.</span>'}
          </div>
        </div>
      </div>`;
  };

  // Event delegation cập nhật checkbox/level dù UI được render lại nhiều lần.
  container.addEventListener('change', (event) => {
    const skillId = event.target.dataset.skillId;
    if (!skillId) return;
    if (event.target.classList.contains('skill-checkbox')) {
      if (event.target.checked) selected.set(skillId, 'Junior');
      else selected.delete(skillId);
      render();
      return;
    }
    if (event.target.classList.contains('skill-level')) selected.set(skillId, event.target.value);
  });

  render();
  return {
    // getSkills trả danh sách skill đã chuẩn hóa để lưu vào Firestore.
    getSkills: () => normalizeSkills(
      [...selected].map(([skillId, level]) => ({ skillId, level }))
    )
  };
}
