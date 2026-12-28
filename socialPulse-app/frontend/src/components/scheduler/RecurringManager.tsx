import React, { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { Post, RecurrenceFrequency } from '../../store/postsSlice';
import { PlatformIcon } from '../common/BrandIcons';
import {
  Repeat,
  RefreshCw,
  Pause,
  Play,
  Square,
  Trash2,
  Calendar,
  Clock,
  CheckCircle2,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FREQUENCIES: { value: RecurrenceFrequency; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 Weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom (Days)' },
];

function formatRecurrenceSummary(post: Post): string {
  switch (post.recurrence_frequency) {
    case 'daily':
      return 'Every day';
    case 'weekly':
      if (post.recurrence_days_of_week && post.recurrence_days_of_week.length > 0) {
        return `Weekly · ${post.recurrence_days_of_week.map((d) => DAY_LABELS[d]).join(', ')}`;
      }
      return 'Every week';
    case 'biweekly':
      return 'Every 2 weeks';
    case 'monthly':
      return 'Every month';
    case 'custom':
      return `Every ${post.recurrence_interval_days || 1} day(s)`;
    default:
      return 'Recurring';
  }
}

function defaultTomorrowLocal(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const RecurringManager: React.FC = () => {
  const [recurringPosts, setRecurringPosts] = useState<Post[]>([]);
  const [publishedPosts, setPublishedPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Recycle modal state
  const [recycleTarget, setRecycleTarget] = useState<Post | null>(null);
  const [recycleDate, setRecycleDate] = useState(defaultTomorrowLocal());
  const [makeRecurring, setMakeRecurring] = useState(false);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('weekly');
  const [intervalDays, setIntervalDays] = useState(3);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [maxRuns, setMaxRuns] = useState<string>('');
  const [endsAt, setEndsAt] = useState<string>('');
  const [submittingRecycle, setSubmittingRecycle] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, pubRes] = await Promise.all([
        api.get('/posts/recurring'),
        api.get('/posts', { params: { status: 'published', limit: 30 } }),
      ]);
      setRecurringPosts(recRes.data.posts ?? []);
      setPublishedPosts(pubRes.data.posts ?? []);
    } catch {
      toast.error('Failed to load recurring schedules');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const togglePause = async (post: Post) => {
    setBusyId(post.id);
    try {
      await api.patch(`/posts/${post.id}/recurrence`, {
        recurrencePaused: !post.recurrence_paused,
      });
      toast.success(post.recurrence_paused ? 'Recurring schedule resumed' : 'Recurring schedule paused');
      await loadData();
    } catch {
      toast.error('Failed to update recurring schedule');
    } finally {
      setBusyId(null);
    }
  };

  const stopRecurrence = async (post: Post) => {
    if (!confirm('Stop repeating this post? The current scheduled occurrence will remain as a one-time post.')) return;
    setBusyId(post.id);
    try {
      await api.patch(`/posts/${post.id}/recurrence`, { isRecurring: false });
      toast.success('Recurrence disabled');
      await loadData();
    } catch {
      toast.error('Failed to stop recurrence');
    } finally {
      setBusyId(null);
    }
  };

  const deletePost = async (id: string) => {
    if (!confirm('Delete this recurring post?')) return;
    setBusyId(id);
    try {
      await api.delete(`/posts/${id}`);
      toast.success('Recurring post deleted');
      await loadData();
    } catch {
      toast.error('Failed to delete post');
    } finally {
      setBusyId(null);
    }
  };

  const openRecycleModal = (post: Post) => {
    setRecycleTarget(post);
    setRecycleDate(defaultTomorrowLocal());
    setMakeRecurring(false);
    setFrequency('weekly');
    setIntervalDays(3);
    setDaysOfWeek([]);
    setMaxRuns('');
    setEndsAt('');
  };

  const toggleDayOfWeek = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const submitRecycle = async () => {
    if (!recycleTarget) return;
    if (!recycleDate) {
      toast.error('Please pick a date and time');
      return;
    }
    setSubmittingRecycle(true);
    try {
      const payload: Record<string, unknown> = {
        scheduledAt: new Date(recycleDate).toISOString(),
        isRecurring: makeRecurring,
      };
      if (makeRecurring) {
        payload.recurrenceFrequency = frequency;
        if (frequency === 'custom') payload.recurrenceIntervalDays = intervalDays;
        if (frequency === 'weekly' && daysOfWeek.length > 0) payload.recurrenceDaysOfWeek = daysOfWeek;
        if (maxRuns) payload.recurrenceMaxRuns = Number(maxRuns);
        if (endsAt) payload.recurrenceEndsAt = new Date(endsAt).toISOString();
      }
      await api.post(`/posts/${recycleTarget.id}/recycle`, payload);
      toast.success(makeRecurring ? 'Post recycled into a recurring schedule!' : 'Post recycled to queue!');
      setRecycleTarget(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to recycle post');
    } finally {
      setSubmittingRecycle(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse h-48 rounded-3xl bg-gray-100" />
        <div className="animate-pulse h-48 rounded-3xl bg-gray-100" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Section 1: Active & Paused Recurring Schedules */}
      <div className="bg-white rounded-[2rem] border border-gray-100 shadow-xl shadow-gray-200/50 overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center">
              <Repeat className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">Recurring Schedules</h3>
              <p className="text-xs text-gray-500 font-medium">
                Posts that automatically re-queue after each publish.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black">
            {recurringPosts.length} Active
          </span>
        </div>

        {recurringPosts.length === 0 ? (
          <div className="p-12 text-center">
            <Repeat className="w-10 h-10 text-gray-200 mx-auto mb-3" />
            <p className="text-sm font-bold text-gray-500">No recurring posts yet</p>
            <p className="text-xs text-gray-400 mt-1">
              Enable "Repeat / Recycle" when scheduling a draft, or recycle a published post below.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recurringPosts.map((post) => (
              <li key={post.id} className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="flex -space-x-1 shrink-0 pt-0.5">
                    {(post.platforms ?? []).slice(0, 3).map((pl) => (
                      <div key={pl} className="p-2 bg-gray-50 rounded-xl border border-gray-100">
                        <PlatformIcon platform={pl} size={18} />
                      </div>
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700">
                        <Repeat className="w-3 h-3" />
                        {formatRecurrenceSummary(post)}
                      </span>
                      {post.recurrence_paused ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                          Paused
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700">
                          Active
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-gray-400">
                        {post.recurrence_max_runs
                          ? `Run ${post.recurrence_run_count || 0} / ${post.recurrence_max_runs}`
                          : `${post.recurrence_run_count || 0} published`}
                      </span>
                    </div>
                    <p className="text-sm text-gray-800 font-medium line-clamp-2">{post.content}</p>
                    <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-gray-400 font-medium">
                      {post.scheduled_at && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Next: {new Date(post.scheduled_at).toLocaleString()}
                        </span>
                      )}
                      {post.recurrence_ends_at && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Ends: {new Date(post.recurrence_ends_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => togglePause(post)}
                    disabled={busyId === post.id}
                    title={post.recurrence_paused ? 'Resume recurrence' : 'Pause recurrence'}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                      post.recurrence_paused
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                    }`}
                  >
                    {post.recurrence_paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {post.recurrence_paused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    onClick={() => stopRecurrence(post)}
                    disabled={busyId === post.id}
                    title="Stop repeating"
                    className="p-2 rounded-xl text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                  >
                    <Square className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => deletePost(post.id)}
                    disabled={busyId === post.id}
                    title="Delete post"
                    className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Section 2: Evergreen Post Recycling */}
      <div className="bg-white rounded-[2rem] border border-gray-100 shadow-xl shadow-gray-200/50 overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-50 rounded-xl flex items-center justify-center">
              <RefreshCw className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">Recycle Published Posts</h3>
              <p className="text-xs text-gray-500 font-medium">
                Re-queue your evergreen posts for another run or convert them into a recurring schedule.
              </p>
            </div>
          </div>
        </div>

        {publishedPosts.length === 0 ? (
          <div className="p-12 text-center">
            <Sparkles className="w-10 h-10 text-gray-200 mx-auto mb-3" />
            <p className="text-sm font-bold text-gray-500">No published posts available to recycle yet</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {publishedPosts.map((post) => (
              <li key={post.id} className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="p-2 bg-gray-50 rounded-xl border border-gray-100 shrink-0">
                    <PlatformIcon platform={post.platforms?.[0] || 'twitter'} size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-800 font-medium line-clamp-2">{post.content}</p>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-400 font-medium">
                      <span className="inline-flex items-center gap-1 text-emerald-600">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Published {post.published_at ? new Date(post.published_at).toLocaleDateString() : ''}
                      </span>
                      <span className="uppercase text-[10px] font-bold">{(post.platforms ?? []).join(', ')}</span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => openRecycleModal(post)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-black uppercase tracking-wider transition-colors shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recycle
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Recycle Modal */}
      {recycleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-black text-gray-900">Recycle Post</h3>
              </div>
              <button
                onClick={() => setRecycleTarget(null)}
                className="p-1.5 hover:bg-gray-100 rounded-full text-gray-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-100 text-xs text-gray-700 line-clamp-3">
                {recycleTarget.content}
              </div>

              <div>
                <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                  Next Publish Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={recycleDate}
                  onChange={(e) => setRecycleDate(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <label className="flex items-center justify-between p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-100 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Repeat className="w-4 h-4 text-indigo-600" />
                  <div>
                    <p className="text-xs font-black text-indigo-900">Make Recurring</p>
                    <p className="text-[11px] text-indigo-600">Automatically repeat on a schedule</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={makeRecurring}
                  onChange={(e) => setMakeRecurring(e.target.checked)}
                  className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              {makeRecurring && (
                <div className="space-y-4 pt-1">
                  <div>
                    <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                      Frequency
                    </label>
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
                      className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {FREQUENCIES.map((f) => (
                        <option key={f.value} value={f.value}>{f.label}</option>
                      ))}
                    </select>
                  </div>

                  {frequency === 'custom' && (
                    <div>
                      <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                        Repeat Every (Days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={intervalDays}
                        onChange={(e) => setIntervalDays(Math.max(1, Number(e.target.value)))}
                        className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}

                  {frequency === 'weekly' && (
                    <div>
                      <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                        Days of Week (Optional)
                      </label>
                      <div className="grid grid-cols-7 gap-1">
                        {DAY_LABELS.map((label, idx) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => toggleDayOfWeek(idx)}
                            className={`py-2 rounded-xl text-[11px] font-black transition-colors ${
                              daysOfWeek.includes(idx)
                                ? 'bg-indigo-600 text-white'
                                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                            }`}
                          >
                            {label[0]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                        Max Runs (Optional)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        placeholder="Unlimited"
                        value={maxRuns}
                        onChange={(e) => setMaxRuns(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">
                        End Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={endsAt}
                        onChange={(e) => setEndsAt(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-gray-50 flex justify-end gap-3">
              <button
                onClick={() => setRecycleTarget(null)}
                className="px-5 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-700"
              >
                Cancel
              </button>
              <button
                onClick={submitRecycle}
                disabled={submittingRecycle}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"
              >
                {submittingRecycle ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Recycle Post
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
