import React, { useState, useEffect, useMemo } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { logout, setUser } from '../../store/authSlice';
import api from '../../services/api';
import {
    LayoutDashboard, PenSquare, Calendar, BarChart3, Settings,
    LogOut, Menu, X, HardDrive, CreditCard, Megaphone, Hash, FileText,
    Sparkles, Paintbrush, Rss, Radio, Inbox, Gift, Key, Building2,
    ShoppingBag, Store, Target, Mail, Zap, Search, ChevronDown, ChevronRight,
    Wand2, Image as ImageIcon, Plus
} from 'lucide-react';
import { NotificationBell } from '../notifications/NotificationBell';
import { WorkspaceSwitcher } from '../common/WorkspaceSwitcher';
import { useBrand } from '../../contexts/BrandContext';
import { usePlan } from '../../hooks/usePlan';

interface NavItem {
    path: string;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
}

interface NavSection {
    id: string;
    label: string;
    collapsible?: boolean;
    defaultOpen?: boolean;
    items: NavItem[];
}

const navSections: NavSection[] = [
    {
        id: 'essentials',
        label: 'Essentials',
        collapsible: false,
        defaultOpen: true,
        items: [
            { path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
            { path: '/studio',    icon: PenSquare,       label: 'Create Post' },
            { path: '/scheduler', icon: Calendar,        label: 'Calendar' },
            { path: '/media',     icon: HardDrive,       label: 'Media Library' },
            { path: '/inbox',     icon: Inbox,           label: 'Inbox' },
            { path: '/analytics', icon: BarChart3,       label: 'Analytics' },
        ],
    },
    {
        id: 'creative',
        label: 'AI & Creative',
        collapsible: true,
        defaultOpen: false,
        items: [
            { path: '/magic-plan',   icon: Wand2,      label: 'Magic Plan' },
            { path: '/media-studio', icon: Sparkles,   label: 'AI Media Studio' },
            { path: '/image-gen',    icon: ImageIcon,  label: 'Image Generator' },
            { path: '/image-editor', icon: Paintbrush, label: 'Image Editor' },
            { path: '/templates',    icon: FileText,   label: 'Templates' },
            { path: '/hashtag-sets', icon: Hash,       label: 'Hashtag Sets' },
        ],
    },
    {
        id: 'growth',
        label: 'Growth & Ads',
        collapsible: true,
        defaultOpen: false,
        items: [
            { path: '/campaigns',             icon: Megaphone, label: 'Campaigns' },
            { path: '/ads',                   icon: Target,    label: 'Paid Ads' },
            { path: '/marketing',             icon: Mail,      label: 'Email & SMS' },
            { path: '/marketing/automations', icon: Zap,       label: 'Automations' },
            { path: '/marketing/scraper',     icon: Search,    label: 'Lead Scraper' },
            { path: '/listening',             icon: Radio,     label: 'Social Listening' },
            { path: '/rss',                   icon: Rss,       label: 'RSS Feeds' },
        ],
    },
    {
        id: 'shop',
        label: 'Shop',
        collapsible: true,
        defaultOpen: false,
        items: [
            { path: '/storefront', icon: Store,       label: 'Mini-Shop' },
            { path: '/ecommerce',  icon: ShoppingBag, label: 'Connect Store' },
        ],
    },
    {
        id: 'account',
        label: 'Account',
        collapsible: true,
        defaultOpen: true,
        items: [
            { path: '/workspaces', icon: Building2,  label: 'Workspaces' },
            { path: '/billing',    icon: CreditCard, label: 'Plans & Billing' },
            { path: '/settings',   icon: Settings,   label: 'Settings' },
            { path: '/referrals',  icon: Gift,       label: 'Referrals' },
            { path: '/api-keys',   icon: Key,        label: 'API Keys' },
        ],
    },
];

// Flat list sorted by path length descending for accurate longest-prefix matching
const allNavItems = navSections
    .flatMap(s => s.items)
    .sort((a, b) => b.path.length - a.path.length);

const AppLayout: React.FC = () => {
    const [sidebarOpen, setSidebarOpen] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
    );
    const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
        const initial: Record<string, boolean> = {};
        navSections.forEach(s => {
            initial[s.id] = s.defaultOpen ?? true;
        });
        return initial;
    });

    const { user } = useAppSelector(state => state.auth);
    const { activeId } = useAppSelector(state => state.workspace);
    const brand = useBrand();
    const { usage } = usePlan();
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const location = useLocation();

    // Auto-expand the section containing the current route
    useEffect(() => {
        const activeSection = navSections.find(section =>
            section.items.some(item =>
                location.pathname === item.path ||
                (item.path !== '/marketing' && location.pathname.startsWith(item.path + '/'))
            )
        );
        if (activeSection && activeSection.collapsible) {
            setOpenSections(prev =>
                prev[activeSection.id] ? prev : { ...prev, [activeSection.id]: true }
            );
        }
    }, [location.pathname]);

    const currentPageLabel = useMemo(() => {
        const exact = allNavItems.find(item => location.pathname === item.path);
        if (exact) return exact.label;
        const prefix = allNavItems.find(item => location.pathname.startsWith(item.path + '/'));
        return prefix?.label || 'Dashboard';
    }, [location.pathname]);

    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const { data } = await api.get('/auth/profile');
                const raw = data?.user || data;
                if (raw?.id) {
                    dispatch(setUser({
                        id: raw.id,
                        email: raw.email,
                        fullName: raw.fullName || raw.full_name || 'User',
                        avatar: raw.avatar || raw.avatar_url,
                        plan: raw.plan || 'free',
                        aiCredits: raw.aiCredits ?? raw.ai_credits ?? 10,
                    }));
                }
            } catch (err) {
                console.error('Failed to sync profile:', err);
            }
        };
        fetchProfile();
    }, [dispatch]);

    const toggleSection = (id: string) => {
        setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const handleNavClick = () => {
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setSidebarOpen(false);
        }
    };

    const handleLogout = () => {
        dispatch(logout());
        navigate('/login');
    };

    return (
        <div className="flex h-screen bg-[#F3F3F3] text-gray-800 relative overflow-hidden">
            {/* Mobile Backdrop */}
            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-20 lg:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Sidebar */}
            <aside
                className={`${
                    sidebarOpen ? 'w-64 translate-x-0' : 'w-20 -translate-x-full lg:translate-x-0'
                } fixed lg:static inset-y-0 left-0 bg-[#1E1E1E] border-r border-[#2C2C2C] flex flex-col transition-all duration-300 ease-in-out z-30 shrink-0`}
            >
                {/* Logo */}
                <div className="flex items-center justify-between p-4 border-b border-[#2C2C2C] h-[57px] shrink-0">
                    <div
                        className="flex items-center gap-2 overflow-hidden cursor-pointer"
                        onClick={() => navigate('/dashboard')}
                    >
                        <img
                            src={brand.brandLogoUrl ?? '/logo.png'}
                            alt={brand.brandName || 'SocialPulse'}
                            className="h-7 w-7 object-cover aspect-square shrink-0 rounded-lg border border-purple-500/20"
                        />
                        {sidebarOpen && (
                            <span className="text-sm font-extrabold tracking-wider text-white uppercase truncate">
                                {brand.brandName ? (
                                    brand.brandName
                                ) : (
                                    <>
                                        SOCIAL<span className="text-[#0C8CE9]">PULSE</span>
                                    </>
                                )}
                            </span>
                        )}
                    </div>
                    {sidebarOpen && (
                        <button
                            onClick={() => setSidebarOpen(false)}
                            className="p-1 rounded-lg hover:bg-[#2C2C2C] text-gray-400 hover:text-white lg:hidden"
                            aria-label="Close sidebar"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                {/* AI Credits Badge */}
                {sidebarOpen && usage && (() => {
                    const used  = usage.aiCredits?.used  ?? 0;
                    const limit = usage.aiCredits?.limit;
                    const isUnlimited = limit === 'unlimited';
                    const limitNum = isUnlimited ? null : (typeof limit === 'number' ? limit : 0);
                    const pct = limitNum ? Math.min((used / limitNum) * 100, 100) : 0;
                    const isLow      = !isUnlimited && pct >= 80;
                    const isCritical = !isUnlimited && pct >= 95;
                    const resetDate  = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)
                        .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                    return (
                        <div className={`mx-4 mt-4 p-3 rounded-xl text-gray-200 border ${
                            isCritical ? 'bg-red-900/30 border-red-500/40' :
                            isLow      ? 'bg-amber-900/20 border-amber-500/30' :
                                         'bg-[#2C2C2C] border-[#3C3C3C]'
                        }`}>
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-gray-400">AI Credits</span>
                                <span className={`text-xs font-black ${
                                    isCritical ? 'text-red-400' :
                                    isLow      ? 'text-amber-400' :
                                                 'text-[#0C8CE9]'
                                }`}>
                                    {isUnlimited ? '∞' : `${used} / ${limitNum}`}
                                </span>
                            </div>
                            {!isUnlimited && (
                                <div className="mt-2 bg-[#1E1E1E] rounded-full h-1.5">
                                    <div
                                        className={`h-1.5 rounded-full transition-all ${
                                            isCritical ? 'bg-red-500' :
                                            isLow      ? 'bg-amber-400' :
                                                         'bg-gradient-to-r from-[#0C8CE9] to-[#8B5CF6]'
                                        }`}
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                            )}
                            {isCritical && (
                                <p className="mt-1.5 text-[10px] text-red-400 font-semibold">
                                    Resets {resetDate} — upgrade for more
                                </p>
                            )}
                            {isLow && !isCritical && (
                                <p className="mt-1.5 text-[10px] text-amber-400">
                                    Running low — resets {resetDate}
                                </p>
                            )}
                            <button
                                onClick={() => navigate('/billing')}
                                className="mt-2 text-[10px] text-gray-400 font-bold hover:text-white transition-colors"
                            >
                                {isUnlimited ? 'View plan →' : 'Upgrade for more →'}
                            </button>
                        </div>
                    );
                })()}

                {/* Navigation */}
                <nav className="flex-1 px-3 py-4 space-y-3 overflow-y-auto figma-scrollbar">
                    {navSections.map(section => {
                        const isOpen = !section.collapsible || !sidebarOpen || openSections[section.id];
                        return (
                            <div key={section.id} className="space-y-1">
                                {sidebarOpen && (
                                    section.collapsible ? (
                                        <button
                                            type="button"
                                            onClick={() => toggleSection(section.id)}
                                            className="w-full flex items-center justify-between px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-gray-500 hover:text-gray-300 transition-colors"
                                        >
                                            <span>{section.label}</span>
                                            {isOpen ? (
                                                <ChevronDown className="w-3 h-3" />
                                            ) : (
                                                <ChevronRight className="w-3 h-3" />
                                            )}
                                        </button>
                                    ) : (
                                        <p className="px-3 mb-1 text-[10px] font-bold uppercase tracking-widest text-gray-500">
                                            {section.label}
                                        </p>
                                    )
                                )}
                                {isOpen && (
                                    <div className="space-y-0.5">
                                        {section.items.map(({ path, icon: Icon, label }) => (
                                            <NavLink
                                                key={path}
                                                to={path}
                                                end={path === '/marketing'}
                                                onClick={handleNavClick}
                                                title={!sidebarOpen ? label : undefined}
                                                className={({ isActive }) =>
                                                    `flex items-center gap-2.5 px-3 py-1.5 rounded-lg transition-all duration-150 group ${
                                                        isActive
                                                            ? 'bg-[#0C8CE9] text-white shadow-sm font-semibold'
                                                            : 'text-gray-400 hover:bg-[#2C2C2C] hover:text-white'
                                                    }`
                                                }
                                            >
                                                <Icon className="w-4 h-4 shrink-0" />
                                                {sidebarOpen && <span className="text-xs font-medium truncate">{label}</span>}
                                            </NavLink>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>

                {/* User Profile */}
                <div className="p-4 border-t border-[#2C2C2C] shrink-0 bg-[#161616]">
                    <div className="flex items-center gap-3">
                        <img
                            src={user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.fullName || 'U')}&background=0C8CE9&color=fff`}
                            alt={user?.fullName || 'User'}
                            className="w-8 h-8 rounded-full border border-gray-600/40 shrink-0"
                        />
                        {sidebarOpen && (
                            <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-gray-200 truncate">
                                    {user?.fullName || 'User'}
                                </p>
                                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wide truncate">
                                    {user?.plan || 'free'} Plan
                                </p>
                            </div>
                        )}
                        {sidebarOpen && (
                            <button
                                onClick={handleLogout}
                                className="p-1.5 hover:bg-[#2C2C2C] rounded text-gray-400 hover:text-red-400 transition-colors"
                                title="Logout"
                            >
                                <LogOut className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>
            </aside>

            {/* Main Content */}
            <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                {/* Clean Top Navbar */}
                <header className="bg-[#2C2C2C] border-b border-[#1E1E1E] px-4 py-2 flex items-center justify-between h-[57px] shrink-0 text-white z-10">
                    <div className="flex items-center gap-3 min-w-0">
                        <button
                            onClick={() => setSidebarOpen(!sidebarOpen)}
                            className="p-1.5 rounded-lg hover:bg-[#3C3C3C] text-gray-300 transition-colors"
                            aria-label="Toggle navigation"
                        >
                            <Menu className="w-4 h-4" />
                        </button>

                        <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                            <span className="text-gray-400 hidden sm:inline">
                                {brand.brandName || 'SocialPulse'}
                            </span>
                            <span className="text-gray-600 font-normal hidden sm:inline">/</span>
                            <span className="text-gray-100 truncate">{currentPageLabel}</span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                        <WorkspaceSwitcher />
                        <NotificationBell />
                        <button
                            onClick={() => navigate('/studio')}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#8B5CF6] text-white rounded-lg text-xs font-bold hover:bg-[#7C3AED] shadow-sm transition-all active:scale-[0.98]"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">New Post</span>
                        </button>
                    </div>
                </header>

                {/* Page Content — keyed by activeId so switching workspaces refreshes data */}
                <main className="flex-1 overflow-y-auto p-4 sm:p-6 relative">
                    <Outlet key={activeId ?? 'default'} />
                </main>
            </div>
        </div>
    );
};

export default AppLayout;
