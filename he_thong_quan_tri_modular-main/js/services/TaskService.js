import FirestoreService from './FirestoreService.js';
import { AIService } from './AIService.js';

const firestore = new FirestoreService();
const ai = AIService();

// createTaskWithAI tạo task trước, sau đó phân tích skill và lưu đề xuất AI nếu thành công.
async function createTaskWithAI(taskData) {
  const task = await firestore.createTask(taskData);

  try {
    const requiredSkills = ai.analyzeTask(taskData);
    const [members, projectTasks] = await Promise.all([
      firestore.getMembersByProject(task.projectId),
      firestore.getTasks({ projectId: task.projectId })
    ]);
    const enrichedTask = { ...task, requiredSkills };
    const suggestions = ai.recommendTop3({
      task: enrichedTask,
      members,
      users: members.map((member) => member.profile).filter(Boolean),
      tasks: projectTasks
    });
    const noEligibleCandidateReason = ai.explainNoEligibleCandidate(requiredSkills, members);
    return await firestore.updateTaskAIAnalysis(task.id, {
      requiredSkills,
      aiSuggestions: suggestions,
      noEligibleCandidateReason
    });
  } catch (error) {
    console.error('AI analysis failed; task remains pending approval:', error);
    try {
      await firestore.markTaskAIAnalysisFailed(
        task.id,
        `AI không thể phân tích: ${error?.message || 'Lỗi không xác định'}. Task vẫn được giữ để Leader xử lý.`
      );
    } catch (statusError) {
      console.error('Unable to record AI failure status; initial task is still preserved:', statusError);
    }
    return (await firestore.getTask(task.id)) || task;
  }
}

// TaskService gom API tạo task, theo dõi task và duyệt/override đề xuất AI.
export function TaskService() {
  return {
    createTask: createTaskWithAI,
    getTask: (taskId) => firestore.getTask(taskId),
    getTasks: (options) => firestore.getTasks(options),
    subscribeTasks: (callback, options, onError) => firestore.subscribeTasks(callback, options, onError),
    updateTask: (...args) => firestore.updateTask(...args),
    deleteTask: (...args) => firestore.deleteTask(...args),
    approveTask: (taskId, userId) => firestore.approveTask(taskId, userId),
    overrideTask: (taskId, userId, reason) => firestore.overrideTask(taskId, userId, reason),
    getAssignmentDecisions: (taskId) => firestore.getAssignmentDecisions(taskId)
  };
}
