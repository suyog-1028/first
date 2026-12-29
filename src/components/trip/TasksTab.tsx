import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AITaskDistributionResponse,
  PublicUser,
  TaskPriority,
  TaskStatus,
  TripDetail,
  TripTask,
} from '../../../shared/types.ts';
import { formatShortDate } from '../../../shared/currency.ts';
import { apiRequest } from '../../lib/api.ts';
import {
  applyAiTaskDistribution,
  createTask,
  deleteTask,
  updateTask,
} from '../../lib/tripService.ts';
import { Avatar } from '../Avatar.tsx';
import { Modal } from '../Modal.tsx';

interface TasksTabProps {
  trip: TripDetail;
  currentUser: PublicUser;
  onTripUpdated: (trip: TripDetail) => void;
}

const PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High'];
const STATUSES: TaskStatus[] = ['To Do', 'In Progress', 'Completed'];

export function TasksTab({ trip, currentUser }: TasksTabProps) {
  const [viewMode, setViewMode] = useState<'all' | 'byMember'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  // Create task form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedToUserId, setAssignedToUserId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // AI distribution modal
  const [aiOpen, setAiOpen] = useState(false);
  const [availabilityNotes, setAvailabilityNotes] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [aiDrafts, setAiDrafts] = useState<
    Array<{ taskId: string; taskTitle: string; suggestedUserId: string; reason: string }>
  >([]);
  const [savingAi, setSavingAi] = useState(false);

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const isAdmin = trip.role === 'admin';
  const openTasksCount = trip.tasks.filter((t) => t.status !== 'Completed').length;

  const memberById = (id: string | null) =>
    trip.members.find((m) => m.userId === id) ?? null;

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 2) {
      setFormError('Please enter a task title.');
      return;
    }
    setSubmitting(true);
    try {
      await createTask(trip.id, currentUser.id, {
        title: title.trim(),
        description: description.trim(),
        assignedToUserId,
        dueDate,
        priority,
      });
      setTitle('');
      setDescription('');
      setAssignedToUserId('');
      setDueDate('');
      setPriority('Medium');
      setCreateOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateTask = async (
    taskId: string,
    patch: Partial<Pick<TripTask, 'status' | 'assignedToUserId'>>
  ) => {
    setBusyTaskId(taskId);
    try {
      await updateTask(trip.id, taskId, patch);
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setBusyTaskId(taskId);
    try {
      await deleteTask(trip.id, taskId);
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleRunAiDistribution = async () => {
    setAiError('');
    setAiLoading(true);
    try {
      const openTasks = trip.tasks.filter((t) => t.status !== 'Completed');
      const data = await apiRequest<AITaskDistributionResponse>('/api/ai/distribute-tasks', {
        method: 'POST',
        body: {
          tripName: trip.name,
          destination: trip.destination,
          members: trip.members,
          openTasks,
          availabilityNotes: availabilityNotes.trim(),
        },
      });
      setAiSummary(data.summary);
      setAiDrafts(
        data.suggestions.map((s) => ({
          taskId: s.taskId,
          taskTitle: s.taskTitle,
          suggestedUserId: s.suggestedUserId,
          reason: s.reason,
        }))
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate AI task suggestions.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApproveAiDistribution = async () => {
    setAiError('');
    setSavingAi(true);
    try {
      await applyAiTaskDistribution(
        trip.id,
        aiDrafts.map((d) => ({
          taskId: d.taskId,
          userId: d.suggestedUserId,
        }))
      );
      setAiOpen(false);
      setAiDrafts([]);
      setAiSummary('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to save assignments.');
    } finally {
      setSavingAi(false);
    }
  };

  const renderTaskRow = (task: TripTask) => {
    const done = task.status === 'Completed';
    return (
      <div
        key={task.id}
        className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() =>
              handleUpdateTask(task.id, { status: done ? 'To Do' : 'Completed' })
            }
            disabled={busyTaskId === task.id}
            aria-label={done ? `Mark ${task.title} incomplete` : `Mark ${task.title} completed`}
            className="mt-0.5 text-[#0F766E] hover:text-[#115E59] shrink-0 cursor-pointer"
          >
            {done ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : (
              <Circle className="w-5 h-5 text-[#9A9186]" />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-semibold ${
                done ? 'line-through text-[#6B645C]' : 'text-[#1C1917]'
              }`}
            >
              {task.title}
            </p>
            {task.description && (
              <p className="text-xs text-[#6B645C] mt-0.5">{task.description}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B645C]">
              <span
                className={
                  task.priority === 'High'
                    ? 'text-[#C2410C] font-medium'
                    : task.priority === 'Medium'
                      ? 'text-[#0E7490] font-medium'
                      : 'text-[#6B645C]'
                }
              >
                {task.priority} priority
              </span>
              {task.dueDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Due {formatShortDate(task.dueDate)}</span>
                </>
              )}
              {task.isDemo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#C2410C]">Demo</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 md:pl-0">
          <select
            aria-label={`Assign ${task.title}`}
            value={task.assignedToUserId ?? ''}
            onChange={(e) =>
              handleUpdateTask(task.id, { assignedToUserId: e.target.value || null })
            }
            disabled={busyTaskId === task.id || !isAdmin}
            title={!isAdmin ? 'Only the trip admin can reassign tasks' : undefined}
            className="h-9 px-2.5 rounded-lg border border-[#DDD6C9] bg-white disabled:opacity-60 text-xs text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
          >
            <option value="">Unassigned</option>
            {trip.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label={`Status for ${task.title}`}
            value={task.status}
            onChange={(e) =>
              handleUpdateTask(task.id, { status: e.target.value as TaskStatus })
            }
            disabled={busyTaskId === task.id}
            className="h-9 px-2.5 rounded-lg border border-[#DDD6C9] bg-white text-xs text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {(isAdmin || task.createdByUserId === currentUser.id) && (
            <button
              type="button"
              onClick={() => handleDeleteTask(task.id)}
              disabled={busyTaskId === task.id}
              aria-label={`Delete ${task.title}`}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#6B645C] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5DFD5] self-start">
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              viewMode === 'all' ? 'bg-[#0F766E] text-white' : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            All Tasks ({trip.tasks.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('byMember')}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              viewMode === 'byMember' ? 'bg-[#0F766E] text-white' : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            By Member
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAiError('');
              setAiOpen(true);
            }}
            disabled={openTasksCount === 0}
            className="h-10 px-4 rounded-xl bg-[#ECF6F4] hover:bg-[#D8EDE9] disabled:opacity-50 text-[#0F766E] text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Distribute Tasks with AI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setCreateOpen(true);
            }}
            className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {viewMode === 'all' ? (
        <div className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden">
          {trip.tasks.length > 0 ? (
            <div className="divide-y divide-[#EFECE6]">{trip.tasks.map(renderTaskRow)}</div>
          ) : (
            <div className="p-10 text-center">
              <h4 className="text-base font-serif font-semibold text-[#1C1917]">No tasks yet</h4>
              <p className="text-sm text-[#6B645C] mt-1">
                Add responsibilities like booking hotels, trains, or planning restaurants.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trip.members.map((m) => {
            const memberTasks = trip.tasks.filter((t) => t.assignedToUserId === m.userId);
            const completedCount = memberTasks.filter((t) => t.status === 'Completed').length;
            return (
              <div key={m.userId} className="bg-white rounded-2xl border border-[#E5DFD5] p-5">
                <div className="flex items-center gap-3 pb-3 mb-3 border-b border-[#EFECE6]">
                  <Avatar name={m.fullName} color={m.avatarColor} size="md" />
                  <div className="min-w-0">
                    <h4 className="text-sm font-serif font-semibold text-[#1C1917] truncate">
                      {m.fullName}
                    </h4>
                    <p className="text-xs text-[#6B645C]">
                      {completedCount} of {memberTasks.length} completed
                    </p>
                  </div>
                </div>
                {memberTasks.length > 0 ? (
                  <div className="space-y-2.5">
                    {memberTasks.map((t) => {
                      const done = t.status === 'Completed';
                      return (
                        <div key={t.id} className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateTask(t.id, { status: done ? 'To Do' : 'Completed' })
                            }
                            className="mt-0.5 shrink-0 cursor-pointer"
                          >
                            {done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Circle className="w-4 h-4 text-[#9A9186]" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <p
                              className={`text-sm ${
                                done ? 'line-through text-[#6B645C]' : 'text-[#1C1917]'
                              }`}
                            >
                              {t.title}
                            </p>
                            <p className="text-xs text-[#6B645C]">
                              {t.status} · {t.priority}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#6B645C]">No tasks assigned yet.</p>
                )}
              </div>
            );
          })}

          {trip.tasks.some((t) => !t.assignedToUserId || !memberById(t.assignedToUserId)) && (
            <div className="bg-white rounded-2xl border border-dashed border-[#CFC7BA] p-5">
              <div className="pb-3 mb-3 border-b border-[#EFECE6]">
                <h4 className="text-sm font-serif font-semibold text-[#1C1917]">Unassigned</h4>
                <p className="text-xs text-[#6B645C]">Use AI or pick a friend to assign these</p>
              </div>
              <div className="space-y-2.5">
                {trip.tasks
                  .filter((t) => !t.assignedToUserId || !memberById(t.assignedToUserId))
                  .map((t) => (
                    <div key={t.id}>
                      <p className="text-sm text-[#1C1917] font-medium">{t.title}</p>
                      <p className="text-xs text-[#6B645C]">{t.priority} priority</p>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE TASK MODAL */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add a group task"
        subtitle="Assign responsibilities so everyone helps plan the trip."
        maxWidth="md"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="task-title" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Task title
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Book train tickets"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-assign" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Assign to
              </label>
              <select
                id="task-assign"
                value={assignedToUserId}
                onChange={(e) => setAssignedToUserId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                <option value="">Unassigned (decide later)</option>
                {trip.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-due" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Due date (optional)
            </label>
            <input
              id="task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-desc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Description (optional)
            </label>
            <textarea
              id="task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Any details or links friends should know."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Task
            </button>
          </div>
        </form>
      </Modal>

      {/* AI TASK DISTRIBUTION MODAL */}
      <Modal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title="Distribute Tasks with AI"
        subtitle="Gemini suggests a fair allocation based on complexity, workload, and preferences. Nothing changes until approved."
        maxWidth="lg"
      >
        <div className="space-y-5">
          {aiError && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {aiError}
            </div>
          )}

          <div>
            <label htmlFor="ai-notes" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Availability & preferences (optional)
            </label>
            <textarea
              id="ai-notes"
              rows={2}
              value={availabilityNotes}
              onChange={(e) => setAvailabilityNotes(e.target.value)}
              placeholder="e.g., Priya prefers food planning, Amit is busy this week, Arjun has a car..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
            <button
              type="button"
              onClick={handleRunAiDistribution}
              disabled={aiLoading}
              className="mt-3 h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{aiDrafts.length > 0 ? 'Regenerate Suggestion' : 'Generate Fair Split'}</span>
            </button>
          </div>

          {aiDrafts.length > 0 && (
            <div className="space-y-4">
              {aiSummary && (
                <div className="rounded-xl bg-[#ECF6F4] px-4 py-3 text-sm text-[#1C1917]">
                  {aiSummary}
                </div>
              )}

              <div className="rounded-xl border border-[#E5DFD5] divide-y divide-[#EFECE6]">
                {aiDrafts.map((draft, idx) => (
                  <div
                    key={draft.taskId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1C1917]">{draft.taskTitle}</p>
                      <p className="text-xs text-[#6B645C] mt-0.5">{draft.reason}</p>
                    </div>
                    <select
                      value={draft.suggestedUserId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setAiDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, suggestedUserId: nextId } : item
                          )
                        );
                      }}
                      disabled={!isAdmin}
                      className="h-9 px-3 rounded-lg border border-[#DDD6C9] bg-white text-xs font-medium text-[#1C1917] shrink-0 focus:border-[#0F766E] focus:outline-none"
                    >
                      {trip.members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                {!isAdmin ? (
                  <p className="text-xs text-[#6B645C]">
                    Only the trip admin can approve and save these suggested assignments.
                  </p>
                ) : (
                  <p className="text-xs text-[#6B645C]">
                    Review or adjust any assignee above before saving.
                  </p>
                )}
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAiOpen(false)}
                    className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] cursor-pointer"
                  >
                    Close
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleApproveAiDistribution}
                      disabled={savingAi}
                      className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      {savingAi && <Loader2 className="w-4 h-4 animate-spin" />}
                      Approve & Save
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
