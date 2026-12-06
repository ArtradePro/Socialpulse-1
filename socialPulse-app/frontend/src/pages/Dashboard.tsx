import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users, Heart, Eye, PenSquare, Calendar, ArrowUpRight, ArrowDownRight,
    CheckCircle2, Circle, Link2, Sparkles, AlertCircle, RefreshCw
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../services/api';
import { PlatformIcon } from '../components/common/BrandIcons';

interface StatsCardProps {
    title: string;
    value: string;
    change: number;
    icon: React.ReactNode;
    chartData: { value: number }[];
    strokeColor: string;
}

const StatsCard: React.FC<StatsCardProps> = ({ title, value, change, icon, chartData, strokeColor }) => (
    <div className="bg-white rounded-2xl p-5 border border-gray-200 hover:border-purple-300 transition-all flex flex-col justify-between h-[150px] shadow-xs">
        <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-gray-50 border border-gray-100">{icon}</div>
                <div>
                    <p className="text-2xl font-black text-gray-950 tracking-tight leading-none">{value}</p>
                    <p className="text-[11px] font-semibold text-gray-500 mt-1">{title}</p>
                </div>
            </div>
            {change !== 0 && (
                <div className={`flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${change >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                    {change >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                    {Math.abs(change)}%
                </div>
            )}
        </div>

        <div className="h-12 w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData && chartData.length > 0 ? chartData : [{ value: 0 }, { value: 0 }]}>
                    <Line
                        type="monotone"
                        dataKey="value"
                        stroke={strokeColor}
                        strokeWidth={2}
                        dot={false}
                    />
                </LineChart>
            </ResponsiveContainer>
        </div>
    </div>
);

function getTimeGreeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
}

export const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    interface Post {
        id: string;
        content: string;
        platforms?: string[];
        status?: string;
    }
    const [recentPosts, setRecentPosts] = useState<Post[]>([]);
    const [stats, setStats] = useState({
        totalFollowers: '0',
        totalEngagement: '0',
        totalImpressions: '0',
        postsPublished: 0,
        scheduledCount: 0,
        followerChange: 0,
        engagementChange: 0,
        impressionsChange: 0,
    });
    const [dailyData, setDailyData] = useState<any[]>([]);
    const [platformData, setPlatformData] = useState<any[]>([]);
    const [rawDailyEngagement, setRawDailyEngagement] = useState<any[]>([]);
    const [audienceData, setAudienceData] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchDashboardData = async () => {
        try {
            setLoading(true);
            setError(null);
            const { data } = await api.get('/analytics/dashboard?range=30d');

            const allPosts: Post[] = data.allPosts || [];
            const scheduledCount = allPosts.filter(p => p.status === 'scheduled').length;

            setStats({
                totalFollowers: formatNumber(data.overview?.totalFollowers ?? 0),
                totalEngagement: formatNumber(data.overview?.totalEngagements ?? 0),
                totalImpressions: formatNumber(data.overview?.totalImpressions ?? 0),
                postsPublished: data.overview?.postsPublished ?? 0,
                scheduledCount,
                followerChange: data.overview?.followerGrowthPct ?? 0,
                engagementChange: data.overview?.engagementsDelta ?? 0,
                impressionsChange: data.overview?.impressionsDelta ?? 0,
            });

            setDailyData((data.dailyEngagement || []).map((d: any) => ({
                day: new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
                likes: d.likes,
                comments: d.comments,
                shares: d.shares,
            })));

            setPlatformData((data.platformBreakdown || []).map((p: any) => ({
                platform: p.platform,
                followers: formatNumber(p.followers ?? 0),
                growth: `${(p.followerDelta ?? 0) > 0 ? '+' : ''}${p.followerDelta ?? 0}`,
                color: getPlatformColor(p.platform),
            })));

            setRawDailyEngagement(data.dailyEngagement || []);
            setAudienceData(data.audienceGrowth || []);
            setRecentPosts(allPosts.slice(0, 5));
        } catch (err) {
            console.error('Failed to fetch dashboard data', err);
            setError('We could not load your dashboard stats right now. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchDashboardData(); }, []);

    const formatNumber = (num: number) => {
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
        return num.toString();
    };

    const getPlatformColor = (platform: string) => {
        const colors: Record<string, string> = {
            instagram: 'bg-pink-500',
            twitter: 'bg-black',
            x: 'bg-black',
            linkedin: 'bg-blue-600',
            facebook: 'bg-indigo-600',
            tiktok: 'bg-black',
        };
        return colors[platform.toLowerCase()] || 'bg-gray-500';
    };

    const hasConnectedAccounts = platformData.length > 0;
    const hasPosts = recentPosts.length > 0 || stats.postsPublished > 0;
    const showGettingStarted = !hasConnectedAccounts || !hasPosts;

    const subtitle = stats.scheduledCount > 0
        ? `You have ${stats.scheduledCount} ${stats.scheduledCount === 1 ? 'post' : 'posts'} scheduled and ready to go.`
        : hasPosts
            ? 'Ready to create and schedule your next post?'
            : 'Follow the quick steps below to launch your first campaign.';

    const statsCards = [
        {
            title: 'Total Followers',
            value: stats.totalFollowers,
            change: stats.followerChange,
            icon: <Users className="w-4 h-4 text-purple-600" />,
            strokeColor: '#8B5CF6',
            chartData: audienceData.map(d => ({ value: d.total })),
        },
        {
            title: 'Total Engagement',
            value: stats.totalEngagement,
            change: stats.engagementChange,
            icon: <Heart className="w-4 h-4 text-pink-600" />,
            strokeColor: '#EC4899',
            chartData: rawDailyEngagement.map(d => ({ value: (d.likes || 0) + (d.comments || 0) + (d.shares || 0) })),
        },
        {
            title: 'Impressions',
            value: stats.totalImpressions,
            change: stats.impressionsChange,
            icon: <Eye className="w-4 h-4 text-blue-600" />,
            strokeColor: '#3B82F6',
            chartData: rawDailyEngagement.map(d => ({ value: d.impressions || 0 })),
        },
        {
            title: 'Posts Published',
            value: stats.postsPublished.toString(),
            change: 0,
            icon: <Calendar className="w-4 h-4 text-orange-600" />,
            strokeColor: '#F59E0B',
            chartData: rawDailyEngagement.map(d => ({ value: d.posts ?? 0 })),
        },
    ];

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {error && (
                <div className="flex items-center justify-between gap-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        onClick={fetchDashboardData}
                        className="flex items-center gap-1.5 px-3 py-1 bg-white border border-red-200 rounded-lg text-xs font-semibold hover:bg-red-50 transition-colors shrink-0"
                    >
                        <RefreshCw className="w-3.5 h-3.5" /> Retry
                    </button>
                </div>
            )}

            {/* Welcome Hero */}
            <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 rounded-2xl p-6 sm:p-8 text-white shadow-lg">
                <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
                <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{getTimeGreeting()}!</h2>
                        <p className="text-purple-100 mt-1.5 text-sm sm:text-base font-medium">{subtitle}</p>
                    </div>
                    <button
                        onClick={() => navigate('/studio')}
                        className="flex items-center justify-center gap-2 px-5 py-3 bg-white text-purple-700 rounded-xl font-bold shadow-md hover:shadow-lg hover:bg-purple-50 transition-all shrink-0"
                    >
                        <PenSquare className="w-4 h-4" /> Create Post
                    </button>
                </div>
            </div>

            {/* Getting Started Checklist (shown until user connects an account and creates a post) */}
            {showGettingStarted && (
                <div className="bg-white rounded-2xl p-6 border border-purple-200 shadow-xs">
                    <div className="flex items-center gap-2 mb-4">
                        <Sparkles className="w-4 h-4 text-purple-600" />
                        <h3 className="text-sm font-bold text-gray-900">Quick Setup — 3 Easy Steps</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <button
                            onClick={() => navigate('/workspaces')}
                            className="flex items-start gap-3 p-4 rounded-xl border border-gray-200 hover:border-purple-400 hover:bg-purple-50/30 text-left transition-all"
                        >
                            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-sm font-bold text-gray-900">1. Brand & Workspace</p>
                                <p className="text-xs text-gray-500 mt-0.5">Add your logo, brand color, and AI voice guidelines.</p>
                            </div>
                        </button>
                        <button
                            onClick={() => navigate('/settings')}
                            className="flex items-start gap-3 p-4 rounded-xl border border-gray-200 hover:border-purple-400 hover:bg-purple-50/30 text-left transition-all"
                        >
                            {hasConnectedAccounts ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                            ) : (
                                <Circle className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
                            )}
                            <div>
                                <p className="text-sm font-bold text-gray-900">2. Connect Social Accounts</p>
                                <p className="text-xs text-gray-500 mt-0.5">Link Facebook, Instagram, LinkedIn, X, or TikTok.</p>
                            </div>
                        </button>
                        <button
                            onClick={() => navigate('/studio')}
                            className="flex items-start gap-3 p-4 rounded-xl border border-gray-200 hover:border-purple-400 hover:bg-purple-50/30 text-left transition-all"
                        >
                            {hasPosts ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                            ) : (
                                <Circle className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
                            )}
                            <div>
                                <p className="text-sm font-bold text-gray-900">3. Create Your First Post</p>
                                <p className="text-xs text-gray-500 mt-0.5">Use AI to write a caption and schedule it in seconds.</p>
                            </div>
                        </button>
                    </div>
                </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {statsCards.map(card => <StatsCard key={card.title} {...card} />)}
            </div>

            {/* Charts + Connected Accounts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-gray-200 shadow-xs h-[320px] flex flex-col justify-between">
                    <div>
                        <h3 className="text-sm font-bold text-gray-900 mb-4">Weekly Engagement Trend</h3>
                        <ResponsiveContainer width="100%" height={200}>
                            <LineChart data={dailyData.length > 0 ? dailyData : [{ day: '', likes: 0, comments: 0, shares: 0 }]}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Line type="monotone" dataKey="likes" stroke="#7C3AED" strokeWidth={2.25} dot={false} />
                                <Line type="monotone" dataKey="comments" stroke="#2563EB" strokeWidth={2.25} dot={false} />
                                <Line type="monotone" dataKey="shares" stroke="#EC4899" strokeWidth={2.25} dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="flex gap-4 mt-2">
                        {[{ label: 'Likes', color: 'bg-purple-600' }, { label: 'Comments', color: 'bg-blue-600' }, { label: 'Shares', color: 'bg-pink-500' }].map(l => (
                            <div key={l.label} className="flex items-center gap-2">
                                <div className={`w-2.5 h-2.5 rounded-full ${l.color}`} />
                                <span className="text-xs font-medium text-gray-500">{l.label}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="bg-white rounded-2xl p-6 border border-gray-200 shadow-xs h-[320px] flex flex-col">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-gray-900">Connected Accounts</h3>
                        <button
                            onClick={() => navigate('/settings')}
                            className="text-xs text-purple-600 font-semibold hover:underline"
                        >
                            Manage
                        </button>
                    </div>
                    <div className="space-y-3 overflow-y-auto flex-1">
                        {platformData.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-full text-center py-6">
                                <Link2 className="w-8 h-8 text-gray-300 mb-2" />
                                <p className="text-xs text-gray-500 mb-3">No social accounts connected yet.</p>
                                <button
                                    onClick={() => navigate('/settings')}
                                    className="px-3.5 py-2 bg-purple-600 text-white rounded-lg text-xs font-semibold hover:bg-purple-700 transition-colors"
                                >
                                    Connect Account
                                </button>
                            </div>
                        ) : platformData.map(item => (
                            <div key={item.platform} className="flex items-center gap-3.5 p-2.5 rounded-xl border border-gray-100 hover:border-gray-200 transition-colors bg-gray-50/50">
                                <div className={`p-2 rounded-lg ${item.color} bg-opacity-10 shrink-0`}>
                                    <PlatformIcon platform={item.platform} size={16} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-gray-900 capitalize">{item.platform}</span>
                                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${parseFloat(item.growth) >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                                            {item.growth}%
                                        </span>
                                    </div>
                                    <span className="text-[11px] text-gray-500">{item.followers} followers</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Recent Posts */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="flex items-center justify-between p-5 border-b border-gray-100">
                    <h3 className="text-sm font-bold text-gray-900">Recent Posts</h3>
                    <button onClick={() => navigate('/scheduler')} className="text-xs text-purple-600 font-semibold hover:underline">
                        View calendar →
                    </button>
                </div>
                <div className="divide-y divide-gray-50">
                    {recentPosts.length === 0 ? (
                        <div className="p-10 text-center">
                            <PenSquare className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                            <p className="text-sm text-gray-500">No posts yet. Create your first post in seconds!</p>
                            <button onClick={() => navigate('/studio')} className="mt-3 px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700">
                                Create Post
                            </button>
                        </div>
                    ) : (
                        recentPosts.map(post => (
                            <div key={post.id} className="flex items-start gap-4 p-4 hover:bg-gray-50 transition-colors">
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm text-gray-800 line-clamp-2 leading-relaxed">{post.content}</p>
                                    <div className="flex items-center flex-wrap gap-2 mt-2">
                                        {(post.platforms || []).map((p: string) => (
                                            <div key={p} className="flex items-center gap-1 bg-gray-50 px-2 py-1 rounded-lg border border-gray-200">
                                                <PlatformIcon platform={p} size={12} />
                                                <span className="text-[10px] font-semibold text-gray-600 uppercase">{p}</span>
                                            </div>
                                        ))}
                                        <span className="text-[10px] px-2 py-1 rounded-lg font-semibold uppercase border border-indigo-100 bg-indigo-50 text-indigo-700">
                                            {post.status}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
};

export default Dashboard;
