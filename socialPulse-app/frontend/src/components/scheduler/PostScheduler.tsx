import { useState } from 'react';
import { usePosts } from '../../hooks/usePosts';
import api from '../../services/api';
import { RecurrenceFrequency } from '../../store/postsSlice';
import { PlatformIcon } from '../common/BrandIcons';
import { Clock, Calendar, Send, Sparkles, Loader2, Repeat, Check } from 'lucide-react';
import toast from 'react-hot-toast';

const PLATFORMS = [
  'twitter',
  'instagram',
  'linkedin',
  'facebook',
  'tiktok',
  'youtube',
  'pinterest',
] as const;

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const PostScheduler = () => {
  const { posts, fetchPosts } = usePosts();
  const [selectedPost, setSelectedPost] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['instagram', 'facebook']);
  const [scheduledAt, setScheduledAt] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('weekly');
  const [intervalDays, setIntervalDays] = useState(3);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [maxRuns, setMaxRuns] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [loading, setLoading] = useState(false);

  const draftPosts = posts.filter(p => p.status === 'draft');
  const allSelected = selectedPlatforms.length === PLATFORMS.length;

  const handleSelectDraft = (draftId: string) => {
    setSelectedPost(draftId);
    const draft = draftPosts.find((p) => p.id === draftId);
    if (draft?.platforms && draft.platforms.length > 0) {
      const normalized = draft.platforms
        .map((p) => p.toLowerCase())
        .filter((p) => (PLATFORMS as readonly string[]).includes(p));
      if (normalized.length > 0) {
        setSelectedPlatforms(normalized);
      }
    }
  };

  const togglePlatform = (p: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const toggleSelectAll = () => {
    setSelectedPlatforms(allSelected ? [] : [...PLATFORMS]);
  };

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const schedule = async () => {
    if (!selectedPost || !scheduledAt) {
      toast.error('Please select a draft and a date');
      return;
    }
    if (selectedPlatforms.length === 0) {
      toast.error('Please select at least one target platform');
      return;
    }
    setLoading(true);
    try {
      const isoDate = new Date(scheduledAt).toISOString();
      if (isRecurring) {
        const payload: Record<string, unknown> = {
          isRecurring: true,
          scheduledAt: isoDate,
          platforms: selectedPlatforms,
          recurrenceFrequency: frequency,
        };
        if (frequency === 'custom') payload.recurrenceIntervalDays = intervalDays;
        if (frequency === 'weekly' && daysOfWeek.length > 0) payload.recurrenceDaysOfWeek = daysOfWeek;
        if (maxRuns) payload.recurrenceMaxRuns = Number(maxRuns);
        if (endsAt) payload.recurrenceEndsAt = new Date(endsAt).toISOString();

        await api.patch(`/posts/${selectedPost}/recurrence`, payload);
        toast.success(`Recurring post scheduled to ${selectedPlatforms.length} platform(s)`);
      } else {
        await api.patch(`/posts/${selectedPost}`, {
          status: 'scheduled',
          scheduledAt: isoDate,
          platforms: selectedPlatforms,
        });
        toast.success(`Post scheduled to ${selectedPlatforms.length} platform(s)`);
      }
      setSelectedPost('');
      setScheduledAt('');
      setIsRecurring(false);
      setDaysOfWeek([]);
      setMaxRuns('');
      setEndsAt('');
      fetchPosts({ limit: 200 });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to schedule post');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-xl shadow-gray-200/50 p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center">
          <Calendar className="w-5 h-5 text-indigo-600" />
        </div>
        <h3 className="text-lg font-black text-gray-900 tracking-tight">Schedule Draft</h3>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">Select Draft</label>
          <select
            value={selectedPost}
            onChange={(e) => handleSelectDraft(e.target.value)}
            className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
          >
            <option value="">Choose a draft...</option>
            {draftPosts.map((p) => (
              <option key={p.id} value={p.id}>{p.content.slice(0, 50)}...</option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <label className="text-[10px] uppercase font-black tracking-widest text-gray-400">
              Target Platforms ({selectedPlatforms.length})
            </label>
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-[10px] font-black uppercase tracking-wider text-indigo-600 hover:text-indigo-800 transition-colors"
            >
              {allSelected ? 'Clear All' : 'Select All'}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {PLATFORMS.map((p) => {
              const active = selectedPlatforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePlatform(p)}
                  className={`relative flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border-2 transition-all group ${
                    active
                      ? 'border-indigo-300 bg-indigo-50 shadow-sm scale-[1.02]'
                      : 'border-gray-50 bg-gray-50 hover:border-gray-200 opacity-70 hover:opacity-100'
                  }`}
                >
                  {active && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                  <PlatformIcon platform={p} size={22} />
                  <span className={`text-[9px] font-black uppercase transition-colors ${active ? 'text-indigo-700' : 'text-gray-400'}`}>
                    {p}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[10px] uppercase font-black tracking-widest text-gray-400 mb-1.5 ml-1">Date & Time</label>
          <div className="relative">
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full bg-gray-50 border border-gray-100 rounded-2xl px-10 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
            />
            <Clock className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        {/* Recurring / Recycling Toggle */}
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="flex items-center gap-2 text-xs font-black text-indigo-900">
              <Repeat className="w-4 h-4 text-indigo-600" />
              Repeat / Recycle Post
            </span>
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          {isRecurring && (
            <div className="space-y-3 pt-1">
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
                className="w-full bg-white border border-indigo-100 rounded-xl px-3 py-2 text-xs font-bold text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Every 2 Weeks</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom Interval (Days)</option>
              </select>

              {frequency === 'custom' && (
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(Math.max(1, Number(e.target.value)))}
                  placeholder="Every N days"
                  className="w-full bg-white border border-indigo-100 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}

              {frequency === 'weekly' && (
                <div className="grid grid-cols-7 gap-1">
                  {DAY_LABELS.map((lbl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      className={`py-1.5 rounded-lg text-[10px] font-black transition-colors ${
                        daysOfWeek.includes(idx)
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-gray-500 hover:bg-indigo-50 border border-indigo-100'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxRuns}
                  onChange={(e) => setMaxRuns(e.target.value)}
                  placeholder="Max runs"
                  className="w-full bg-white border border-indigo-100 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="date"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full bg-white border border-indigo-100 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <button
        onClick={schedule}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2 py-4 bg-linear-to-r from-indigo-600 to-purple-600 text-white rounded-2xl font-black text-sm uppercase tracking-wider hover:opacity-90 transition-all shadow-lg shadow-indigo-100 disabled:opacity-50"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : isRecurring ? <Repeat className="w-4 h-4" /> : <Send className="w-4 h-4" />}
        {isRecurring ? 'Schedule Recurring Post' : 'Schedule Post'}
      </button>

      <div className="pt-2">
        <div className="flex items-start gap-3 p-3 bg-indigo-50/50 rounded-2xl border border-indigo-100">
          <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <p className="text-[11px] text-indigo-700 font-medium leading-relaxed">
            Need more content? Use the <span className="font-bold">Magic Plan</span> to generate a 7-day strategy in seconds.
          </p>
        </div>
      </div>
    </div>
  );
};
