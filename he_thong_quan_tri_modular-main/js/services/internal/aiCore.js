export function runAIForTaskWithMembers({ task, members, users }) {
  const currentLogs = [];

  const requiredSkill = String(task?.requiredSkills?.[0] ?? task?.requiredSkill ?? task?.skill ?? '').toLowerCase();
  const allowedMemberIds = new Set(Array.isArray(members) ? members.map(m => m.userId) : []);

  currentLogs.push(`[PHÂN TÍCH] Task: "${task?.title || task?.name || ''}" (skill: ${requiredSkill || 'N/A'})`);

  const candidateUsers = (Array.isArray(users) ? users : []).filter(u => {
    const skillOk = requiredSkill
      ? (u.skills || []).some(s => String(s).toLowerCase() === requiredSkill)
      : true;
    const memberOk = allowedMemberIds.has(u.id);
    return skillOk && memberOk;
  });

  if (candidateUsers.length === 0) {
    currentLogs.push(`[CẢNH BÁO] Không tìm thấy ứng viên phù hợp.`);
    return { top3: [], logs: currentLogs };
  }

  // workload model: members collection currently does not include maxWorkload in schema.
  // To keep behavior close to old demo, we derive maxWorkload from user doc if present.
  // Otherwise default to 5.
  const memberByUserId = new Map((Array.isArray(members) ? members : []).map(m => [m.userId, m]));

  const scored = candidateUsers.map(u => {
    const m = memberByUserId.get(u.id) || {};
    const maxWorkload = Number.isFinite(Number(u.maxWorkload)) ? Number(u.maxWorkload) : Number.isFinite(Number(m.maxWorkload)) ? Number(m.maxWorkload) : 5;

    // Without tasks here, we only compute base score.
    // Caller can re-score using current tasks if needed; for now follow the requested Top3 UX.
    const matchSkills = (u.skills || []).filter(s => requiredSkill ? String(s).toLowerCase() === requiredSkill : true);
    const matchFactor = requiredSkill && matchSkills.length ? 1 : 0.4;

    // fake availability based on role if provided
    const roleFactor = u.role ? 1 : 0.8;

    const score = matchFactor * roleFactor * 100;

    return { user: u, score, maxWorkload };
  });

  scored.sort((a, b) => b.score - a.score);

  const top3 = scored.slice(0, 3).map((x, idx) => {
    currentLogs.push(`[TOP${idx + 1}] ${x.user.name || x.user.email || x.user.id} score=${x.score.toFixed(1)}`);
    return {
      userId: x.user.id,
      name: x.user.name,
      email: x.user.email,
      score: x.score
    };
  });

  currentLogs.push(`[KẾT LUẬN] Top ${top3.length} gợi ý sẵn sàng cho manager xác nhận.`);
  return { top3, logs: currentLogs };
}

