import { loadDatabase, saveDatabase } from './database.js';

export function runAIEngineForTask(task, state) {
    const currentLogs = [];
    currentLogs.push(`[PHÂN TÍCH] Bắt đầu gán việc AI cho: "${task.name}" (Yêu cầu kỹ năng: ${task.skill})`);

    // Enforce Project Membership: only allow candidates that are present in task's project.projectMembers
    const proj = (state.projects || []).find(p => p.id === task.projectId);
    const allowedMemberIds = new Set(Array.isArray(proj?.projectMembers) ? proj.projectMembers : []);

    let candidates = (state.members || []).filter(m => {
        const skillOk = m.skills?.some(skill => String(skill).toLowerCase() === String(task.skill).toLowerCase());
        const memberOk = allowedMemberIds.has(m.id);
        return skillOk && memberOk;
    });


    if (candidates.length === 0) {
        currentLogs.push(`[CẢNH BÁO] Không tìm thấy thành viên nào có kỹ năng: "${task.skill}". Phân việc thất bại.`);
        return { bestMemberId: null, logs: currentLogs };
    }

    let scoredCandidates = candidates.map(member => {
        const activeTasksCount = state.tasks.filter(t => t.assignedTo === member.id && t.status !== "Done").length;
        
        if (activeTasksCount >= member.maxWorkload) {
            currentLogs.push(`[BỎ QUA] ${member.name} bị loại do chạm giới hạn tải (${activeTasksCount}/${member.maxWorkload}).`);
            return { member, score: -1 };
        }

        const availabilityRatio = (member.maxWorkload - activeTasksCount) / member.maxWorkload;
        const score = availabilityRatio * 100;

        currentLogs.push(`[ỨNG VIÊN] ${member.name} -> Điểm rảnh rỗi: ${score.toFixed(1)} (Đang gánh: ${activeTasksCount}/${member.maxWorkload} tasks)`);
        return { member, score, activeTasksCount };
    });

    scoredCandidates = scoredCandidates.filter(c => c.score >= 0);

    if (scoredCandidates.length === 0) {
        currentLogs.push(`[CẢNH BÁO] Toàn bộ ứng viên đều đã vượt ngưỡng chịu tải. Tự động giữ trạng thái Chưa Giao.`);
        return { bestMemberId: null, logs: currentLogs };
    }

    scoredCandidates.sort((a, b) => {
        if (b.score === a.score) {
            return a.activeTasksCount - b.activeTasksCount;
        }
        return b.score - a.score;
    });

    const winner = scoredCandidates[0].member;
    currentLogs.push(`[KẾT LUẬN] Đã gán công việc cho ứng viên xuất sắc nhất: ${winner.name}`);
    return { bestMemberId: winner.id, logs: currentLogs };
}

export function triggerAutoAssignAll(onLogCallback) {
    let state = loadDatabase();
    let unassignedTasks = state.tasks.filter(t => t.assignedTo === "None" || !t.assignedTo);
    
    if (unassignedTasks.length === 0) {
        return { success: false, message: "Tất cả các công việc hiện tại đã được phân chia chủ sở hữu!" };
    }

    let allLogs = [];
    unassignedTasks.forEach(task => {
        const result = runAIEngineForTask(task, state);
        allLogs.push(...result.logs);
        if (onLogCallback) {
            result.logs.forEach(log => onLogCallback(log));
        }
        if (result.bestMemberId) {
            task.assignedTo = result.bestMemberId;
            task.status = "In Progress";
        }
    });

    saveDatabase(state);
    return { success: true, logs: allLogs };
}
