import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Cpu,
  Flame,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Lock,
  PackagePlus,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Unlock,
  Users,
  Wifi,
  Zap
} from 'lucide-react';
import { api } from '../services/api';
import type { AdminSection } from './AdminConsole';

type AnalyticsDay = {
  date: string;
  activeUsers: number;
  averageFocusMinutes: number;
  newUsers: number;
  totalUsers: number;
};

type OverviewUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  createdAt: string;
};

type Overview = {
  serverTime: string;
  apiLatencyMs: number;
  onlineConnections: number;
  counts: {
    totalUsers: number;
    activeUsers: number;
    lockedUsers: number;
    adminUsers: number;
    totalPets: number;
    totalPetTypes: number;
    totalDepartments: number;
    totalWorkSessions: number;
    sessionsToday: number;
    completedSessionsToday: number;
    newUsersToday: number;
    ornaments: number;
    activeQuests: number;
    shopItems: number;
    backgrounds: number;
  };
  system: {
    platform: string;
    cpuModel?: string;
    cpuCores: number;
    cpuLoadPercent: number;
    memoryTotalMB: number;
    memoryUsedMB: number;
    memoryUsagePercent: number;
    processRssMB: number;
    processHeapMB: number;
    osUptimeSeconds: number;
    processUptimeSeconds: number;
  };
  recentUsers: OverviewUser[];
  recentLogs: Array<{
    id: string;
    action: string;
    targetEntity?: string | null;
    adminName?: string;
    performedAt: string;
  }>;
  topRooms: Array<{
    id: string;
    name: string;
    gardenLevel: number;
    gardenExp: number;
    members: number;
    ornaments: number;
  }>;
};

type LoadTestTier = {
  ccu: number;
  rps: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  successRate: number;
  ramMb: number;
  cpuPercent: number;
};

type LoadTestSummary = {
  peakCcu: number;
  peakRps: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  successRate: number;
  memoryMB: number;
  cpuPercent: number;
  slaPassed: boolean;
};

type Sample = { t: number; online: number; cpu: number; ram: number; ping: number };
type ChartMetric = 'ACTIVITY' | 'FOCUS' | 'GROWTH';

interface AdminAnalyticsProps {
  onNavigateSection?: (section: AdminSection) => void;
}

const POLL_SECONDS = 5;
const HISTORY_SIZE = 36;
const CARD = 'bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a]';

const ACTION_LABELS: Record<string, string> = {
  UPDATE_USER_STATUS: 'Đổi trạng thái tài khoản',
  UPDATE_USER_ROLE: 'Đổi quyền tài khoản',
  CREATE_QUEST: 'Tạo nhiệm vụ mới',
  UPDATE_QUEST: 'Cập nhật nhiệm vụ',
  TOGGLE_QUEST: 'Bật/tắt nhiệm vụ',
  DELETE_QUEST: 'Xóa nhiệm vụ',
  CREATE_SHOP_ITEM: 'Tạo vật phẩm cửa hàng',
  UPDATE_SHOP_ITEM: 'Cập nhật vật phẩm cửa hàng',
  DELETE_SHOP_ITEM: 'Xóa vật phẩm cửa hàng',
  UPDATE_SHOP_PET: 'Cập nhật thú bán Shop',
  CREATE_SPRITE: 'Tạo loài thú mới',
  UPDATE_SPRITE: 'Cập nhật loài thú',
  DELETE_SPRITE: 'Xóa loài thú',
  CREATE_BACKGROUND: 'Thêm bối cảnh mới',
  UPDATE_BACKGROUND: 'Cập nhật bối cảnh',
  DELETE_BACKGROUND: 'Xóa bối cảnh'
};

function formatDuration(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  return `${minutes} phút`;
}

function timeAgo(iso: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diff < 60) return 'Vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  return `${Math.floor(diff / 86400)} ngày trước`;
}

const Sparkline: React.FC<{ values: number[]; color: string; max?: number }> = ({ values, color, max }) => {
  if (values.length < 2) {
    return <div className="flex h-8 items-center text-[10px] font-semibold text-slate-400">Đang đo...</div>;
  }
  const top = Math.max(max ?? 0, ...values, 1);
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (v / top) * 26}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 w-full">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const Gauge: React.FC<{ label: string; percent: number; detail: string; icon: React.ReactNode; color: string }> = ({
  label,
  percent,
  detail,
  icon,
  color
}) => {
  const safe = Math.max(0, Math.min(100, percent));
  const bar = safe >= 85 ? '#e11d48' : safe >= 65 ? '#f59e0b' : color;
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-black text-slate-900">
        <span className="flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        <span className="font-mono">{safe}%</span>
      </div>
      <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full border-2 border-slate-900 bg-slate-100">
        <div className="h-full transition-all duration-700" style={{ width: `${safe}%`, background: bar }} />
      </div>
      <div className="mt-1 text-[10px] font-semibold text-slate-500">{detail}</div>
    </div>
  );
};

export const AdminAnalytics: React.FC<AdminAnalyticsProps> = ({ onNavigateSection }) => {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [days, setDays] = useState<AnalyticsDay[]>([]);
  const [history, setHistory] = useState<Sample[]>([]);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(POLL_SECONDS);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Interactive chart states
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('ACTIVITY');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);

  // Interactive quick-user moderation & audit filter
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'USER' | 'CONTENT'>('ALL');

  // Interactive 1000 CCU stress test
  const [isRunningLoadTest, setIsRunningLoadTest] = useState(false);
  const [loadStepCcu, setLoadStepCcu] = useState(0);
  const [loadTiers, setLoadTiers] = useState<LoadTestTier[]>([]);
  const [loadSummary, setLoadSummary] = useState<LoadTestSummary | null>(null);
  const [loadTestedAt, setLoadTestedAt] = useState('');
  const [loadError, setLoadError] = useState('');

  const mountedRef = useRef(true);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setStatusNotice('');
    }, 4000);
  }, []);

  const loadOverview = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await api.getAdminOverview();
      if (!mountedRef.current) return;
      const data: Overview = res.data;
      setOverview(data);
      setError('');
      setLastUpdated(new Date());
      setNowMs(Date.now());
      setCountdown(POLL_SECONDS);
      setHistory(prev =>
        [
          ...prev,
          {
            t: Date.now(),
            online: data.onlineConnections,
            cpu: data.system.cpuLoadPercent,
            ram: data.system.memoryUsagePercent,
            ping: data.apiLatencyMs ?? 1
          }
        ].slice(-HISTORY_SIZE)
      );
    } catch (err: any) {
      if (mountedRef.current) {
        setError(err?.response?.data?.error || 'Không thể kết nối máy chủ để cập nhật số liệu.');
      }
    } finally {
      if (mountedRef.current) setIsRefreshing(false);
    }
  }, []);

  const loadDays = useCallback(async () => {
    try {
      const res = await api.getAdminAnalytics();
      if (mountedRef.current && Array.isArray(res.data?.days)) setDays(res.data.days);
    } catch {
      /* biểu đồ lịch sử là phụ, tránh ghi đè lỗi chính */
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadOverview();
    void loadDays();
    return () => {
      mountedRef.current = false;
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [loadOverview, loadDays]);

  // 1-second live tick for countdown + periodic live polling
  useEffect(() => {
    if (!autoRefresh) return;
    let dayTicks = 0;
    const ticker = window.setInterval(() => {
      if (document.hidden) return;
      setNowMs(Date.now());
      setCountdown(prev => {
        if (prev <= 1) {
          void loadOverview();
          dayTicks += 1;
          if (dayTicks % 12 === 0) void loadDays();
          return POLL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(ticker);
  }, [autoRefresh, loadOverview, loadDays]);

  const handleQuickToggleUserLock = async (user: OverviewUser) => {
    if (busyUserId) return;
    const nextStatus = user.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    const actionLabel = nextStatus === 'LOCKED' ? 'khóa' : 'mở khóa';
    if (!window.confirm(`Xác nhận ${actionLabel} tài khoản ${user.fullName} (${user.email})?`)) return;

    setBusyUserId(user.id);
    try {
      const res = await api.toggleUserStatus(user.id, nextStatus);
      showNotice(res.data?.message || `Đã ${actionLabel} tài khoản ${user.fullName}.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.response?.data?.error || `Không thể ${actionLabel} tài khoản.`);
    } finally {
      if (mountedRef.current) setBusyUserId(null);
    }
  };

  const handleRunLoadTest = async () => {
    if (isRunningLoadTest) return;
    setIsRunningLoadTest(true);
    setLoadError('');
    setLoadStepCcu(100);

    const steps = [100, 250, 500, 750, 1000];
    let stepIdx = 0;
    const stepTimer = window.setInterval(() => {
      stepIdx = Math.min(steps.length - 1, stepIdx + 1);
      if (mountedRef.current) setLoadStepCcu(steps[stepIdx]);
    }, 320);

    try {
      const res = await api.runLoadTest1000();
      if (!mountedRef.current) return;
      if (Array.isArray(res.data?.tiers)) {
        setLoadTiers(res.data.tiers);
        setLoadSummary(res.data.summary ?? null);
        setLoadTestedAt(new Date(res.data.testedAt || Date.now()).toLocaleTimeString('vi-VN'));
        setLoadStepCcu(1000);
      }
      void loadOverview();
    } catch (err: any) {
      if (mountedRef.current) {
        setLoadError(err?.response?.data?.error || 'Không chạy được kiểm thử chịu tải.');
      }
    } finally {
      window.clearInterval(stepTimer);
      if (mountedRef.current) setIsRunningLoadTest(false);
    }
  };

  const shownDays = days.slice(-rangeDays);
  const activeDayIdx = hoverIdx ?? pinnedIdx ?? (shownDays.length > 0 ? shownDays.length - 1 : null);
  const inspectedDay = activeDayIdx !== null ? shownDays[activeDayIdx] : undefined;

  const chartW = 620;
  const chartH = 175;
  const step = shownDays.length > 0 ? chartW / shownDays.length : chartW;

  const chartMax = (() => {
    if (shownDays.length === 0) return 1;
    if (chartMetric === 'FOCUS') return Math.max(10, ...shownDays.map(d => d.averageFocusMinutes));
    if (chartMetric === 'GROWTH') return Math.max(1, ...shownDays.map(d => d.totalUsers));
    return Math.max(1, ...shownDays.map(d => Math.max(d.activeUsers, d.newUsers)));
  })();

  const c = overview?.counts;
  const s = overview?.system;

  const filteredLogs = (overview?.recentLogs ?? []).filter(log => {
    if (logFilter === 'ALL') return true;
    const isUserAction = log.action.includes('USER');
    return logFilter === 'USER' ? isUserAction : !isUserAction;
  });

  const maxLoadRps = Math.max(1, ...loadTiers.map(t => t.rps));

  const kpis = c
    ? [
        {
          id: 'online',
          label: 'Đang online',
          value: overview!.onlineConnections,
          sub: `Ping DB ${overview!.apiLatencyMs ?? 1} ms • Socket trực tiếp`,
          icon: <Wifi size={16} />,
          tone: 'bg-emerald-300',
          actionLabel: 'Đo ngay',
          onClick: () => void loadOverview()
        },
        {
          id: 'users',
          label: 'Người dùng',
          value: c.totalUsers,
          sub: `+${c.newUsersToday} hôm nay • ${c.lockedUsers} khóa`,
          icon: <Users size={16} />,
          tone: 'bg-amber-300',
          actionLabel: 'Quản lý',
          onClick: () => onNavigateSection?.('ACCESS')
        },
        {
          id: 'pets',
          label: 'Thú cưng',
          value: c.totalPets,
          sub: `${c.totalPetTypes} loài đang có`,
          icon: <Flame size={16} />,
          tone: 'bg-rose-300',
          actionLabel: 'Loài thú',
          onClick: () => onNavigateSection?.('CONFIG')
        },
        {
          id: 'sessions',
          label: 'Phiên tập trung',
          value: c.totalWorkSessions,
          sub: `${c.sessionsToday} hôm nay (${c.completedSessionsToday} xong)`,
          icon: <Activity size={16} />,
          tone: 'bg-sky-300',
          actionLabel: 'Xem biểu đồ',
          onClick: () => setChartMetric('FOCUS')
        },
        {
          id: 'garden',
          label: 'Vườn & Cây Thông',
          value: c.ornaments,
          sub: `${c.totalDepartments} phòng chung • quả cầu`,
          icon: <span className="text-sm leading-none">🎄</span>,
          tone: 'bg-lime-300',
          actionLabel: 'Bối cảnh',
          onClick: () => onNavigateSection?.('BACKGROUNDS')
        }
      ]
    : [];

  return (
    <section className="space-y-4 font-sans">
      {/* 1. LIVE TELEMETRY HEADER */}
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 px-5 py-4`}>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-900 bg-amber-400 shadow-[2px_2px_0px_#0f172a]">
            <Activity size={22} className="text-slate-950" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black tracking-tight text-slate-900">Tổng Quan Hệ Thống</h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border border-slate-900 px-2.5 py-0.5 text-[10px] font-black ${
                  error
                    ? 'bg-rose-200 text-rose-900'
                    : autoRefresh
                    ? 'bg-emerald-200 text-emerald-900'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    error ? 'bg-rose-600' : autoRefresh ? 'animate-pulse bg-emerald-600' : 'bg-slate-500'
                  }`}
                />
                {error ? 'MẤT KẾT NỐI' : autoRefresh ? `TRỰC TIẾP • ${countdown}s` : 'ĐÃ TẠM DỪNG'}
              </span>
              {overview && (
                <span className="rounded-full border border-slate-900/20 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-black text-slate-800">
                  API {overview.apiLatencyMs ?? 1} ms
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {lastUpdated
                ? `Cập nhật lúc ${lastUpdated.toLocaleTimeString('vi-VN')} • Bấm vào từng thẻ KPI hoặc phím tắt để thao tác trực tiếp`
                : 'Đang đồng bộ số liệu thời gian thực từ máy chủ...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAutoRefresh(prev => {
                const next = !prev;
                if (next) setCountdown(POLL_SECONDS);
                return next;
              });
            }}
            className="flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-white px-3 py-2 text-xs font-black text-slate-800 shadow-[0_2px_0_#0f172a] transition hover:bg-amber-50 active:translate-y-[2px] active:shadow-none cursor-pointer"
          >
            {autoRefresh ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
            {autoRefresh ? 'Tạm dừng' : 'Bật trực tiếp'}
          </button>
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              void loadDays();
            }}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 shadow-[0_2px_0_#0f172a] transition hover:bg-amber-300 active:translate-y-[2px] active:shadow-none disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            Làm mới
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-rose-500 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
          {error}
        </div>
      )}
      {statusNotice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border-2 border-emerald-600 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          <CheckCircle2 size={15} />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* 2. CLICKABLE KPI CARDS */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.length === 0
          ? Array.from({ length: 5 }, (_, i) => (
              <div key={i} className={`${CARD} h-28 animate-pulse bg-amber-50/70`} />
            ))
          : kpis.map(kpi => (
              <button
                key={kpi.id}
                type="button"
                onClick={kpi.onClick}
                className={`${CARD} group p-4 text-left transition hover:-translate-y-0.5 hover:bg-amber-50/50 active:translate-y-0 cursor-pointer`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wide text-slate-500">{kpi.label}</span>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-slate-900 text-slate-950 ${kpi.tone}`}
                  >
                    {kpi.icon}
                  </span>
                </div>
                <div className="mt-1.5 text-3xl font-black tracking-tight text-slate-900">
                  {kpi.value.toLocaleString('vi-VN')}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1">
                  <span className="truncate text-[10px] font-semibold text-slate-500">{kpi.sub}</span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-black text-[#2d364c] opacity-70 transition group-hover:opacity-100">
                    {kpi.actionLabel}
                    <ArrowUpRight size={11} />
                  </span>
                </div>
              </button>
            ))}
      </div>

      {/* 3. QUICK ADMIN SHORTCUTS */}
      {onNavigateSection && (
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-2 px-4 py-3`}>
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
            ⚡ Thao tác nhanh:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { section: 'ACCESS', label: 'Người dùng', badge: c ? `${c.totalUsers}` : '', icon: <ShieldCheck size={13} /> },
                { section: 'QUESTS', label: 'Nhiệm vụ', badge: c ? `${c.activeQuests} bật` : '', icon: <Award size={13} /> },
                { section: 'SHOP', label: 'Cửa hàng', badge: c ? `${c.shopItems} món` : '', icon: <ShoppingBag size={13} /> },
                { section: 'BACKGROUNDS', label: 'Bối cảnh', badge: c ? `${c.backgrounds}` : '', icon: <ImageIcon size={13} /> },
                { section: 'FORGE', label: 'Tạo thú', badge: '', icon: <Sparkles size={13} /> },
                { section: 'CREATE_SKIN', label: 'Tạo skin', badge: '', icon: <Layers size={13} /> },
                { section: 'CREATE_ITEM', label: 'Tạo vật phẩm', badge: '', icon: <PackagePlus size={13} /> }
              ] as Array<{ section: AdminSection; label: string; badge: string; icon: React.ReactNode }>
            ).map(item => (
              <button
                key={item.section}
                type="button"
                onClick={() => onNavigateSection(item.section)}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-white px-2.5 py-1.5 text-[11px] font-black text-slate-900 shadow-[0_2px_0_#0f172a] transition hover:bg-amber-300 active:translate-y-[2px] active:shadow-none cursor-pointer"
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded-md bg-[#2d364c] px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. INTERACTIVE CHART + REAL-TIME SERVER MONITOR */}
      <div className="grid gap-4 xl:grid-cols-12">
        <div className={`${CARD} p-4 sm:p-5 xl:col-span-7 flex flex-col justify-between`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900">Biểu đồ hoạt động trực quan</h3>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                Di chuột hoặc bấm vào một ngày để cố định chi tiết
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Metric Switcher */}
              <div className="flex gap-1 rounded-xl border-2 border-slate-900 bg-[#f6eee3] p-0.5">
                {(
                  [
                    { id: 'ACTIVITY', label: 'Hoạt động' },
                    { id: 'FOCUS', label: 'Phút tập trung' },
                    { id: 'GROWTH', label: 'Tổng user' }
                  ] as Array<{ id: ChartMetric; label: string }>
                ).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChartMetric(m.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-black transition cursor-pointer ${
                      chartMetric === m.id ? 'bg-amber-400 text-slate-950' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Range Switcher */}
              <div className="flex gap-1 rounded-xl border-2 border-slate-900 bg-[#f6eee3] p-0.5">
                {([7, 14, 30] as const).map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRangeDays(r);
                      setHoverIdx(null);
                      setPinnedIdx(null);
                    }}
                    className={`rounded-lg px-2 py-1 text-[10px] font-black transition cursor-pointer ${
                      rangeDays === r ? 'bg-[#2d364c] text-amber-300' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {r}N
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Selected Day Readout Bar */}
          {inspectedDay && (
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-slate-900/20 bg-[#f9f3ea] px-3 py-2 text-[11px]">
              <div>
                <div className="text-[10px] font-bold text-slate-500">Ngày chọn</div>
                <div className="font-black text-slate-900">
                  {new Date(inspectedDay.date).toLocaleDateString('vi-VN')}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-500">Hoạt động / Mới</div>
                <div className="font-black text-slate-900">
                  {inspectedDay.activeUsers} / <span className="text-amber-700">+{inspectedDay.newUsers}</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-500">Tập trung TB</div>
                <div className="font-black text-sky-700">{inspectedDay.averageFocusMinutes} phút</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-500">Tổng tích lũy</div>
                <div className="font-black text-emerald-700">{inspectedDay.totalUsers} tài khoản</div>
              </div>
            </div>
          )}

          <div className="mt-3">
            <svg
              viewBox={`0 0 ${chartW} ${chartH + 22}`}
              className="h-52 w-full"
              onMouseLeave={() => setHoverIdx(null)}
            >
              {[0.25, 0.5, 0.75, 1].map(f => (
                <line
                  key={f}
                  x1="0"
                  x2={chartW}
                  y1={chartH - f * (chartH - 12)}
                  y2={chartH - f * (chartH - 12)}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              ))}

              {shownDays.map((d, i) => {
                const x = i * step;
                const isSelected = activeDayIdx === i;
                const barVal = chartMetric === 'FOCUS' ? d.averageFocusMinutes : chartMetric === 'ACTIVITY' ? d.newUsers : 0;
                const barH = (barVal / chartMax) * (chartH - 14);
                return (
                  <g
                    key={d.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(i)}
                    onClick={() => setPinnedIdx(prev => (prev === i ? null : i))}
                  >
                    <rect
                      x={x}
                      y={0}
                      width={step}
                      height={chartH + 22}
                      fill={isSelected ? 'rgba(251,191,36,0.22)' : 'transparent'}
                    />
                    {chartMetric !== 'GROWTH' && (
                      <rect
                        x={x + step * 0.22}
                        y={chartH - barH}
                        width={step * 0.56}
                        height={barH}
                        rx="3"
                        fill={chartMetric === 'FOCUS' ? '#38bdf8' : '#fbbf24'}
                        stroke="#0f172a"
                        strokeWidth={barH > 0 ? 1.5 : 0}
                      />
                    )}
                    {(shownDays.length <= 14 || i % 3 === 0) && (
                      <text
                        x={x + step / 2}
                        y={chartH + 15}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={isSelected ? '800' : '600'}
                        fill={isSelected ? '#0f172a' : '#64748b'}
                      >
                        {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
                      </text>
                    )}
                  </g>
                );
              })}

              {chartMetric !== 'FOCUS' && shownDays.length > 1 && (
                <polyline
                  fill="none"
                  stroke={chartMetric === 'GROWTH' ? '#059669' : '#2d364c'}
                  strokeWidth="3"
                  strokeLinejoin="round"
                  points={shownDays
                    .map((d, i) => {
                      const val = chartMetric === 'GROWTH' ? d.totalUsers : d.activeUsers;
                      return `${i * step + step / 2},${chartH - (val / chartMax) * (chartH - 14)}`;
                    })
                    .join(' ')}
                />
              )}

              {chartMetric !== 'FOCUS' &&
                shownDays.map((d, i) => {
                  const val = chartMetric === 'GROWTH' ? d.totalUsers : d.activeUsers;
                  const isSelected = activeDayIdx === i;
                  return (
                    <circle
                      key={`dot-${d.date}`}
                      cx={i * step + step / 2}
                      cy={chartH - (val / chartMax) * (chartH - 14)}
                      r={isSelected ? 5.5 : 3.2}
                      fill={chartMetric === 'GROWTH' ? '#059669' : '#2d364c'}
                      stroke="#fff"
                      strokeWidth="1.8"
                      className="pointer-events-none"
                    />
                  );
                })}
            </svg>

            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-slate-500">
              <div className="flex items-center gap-4">
                {chartMetric === 'ACTIVITY' && (
                  <>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2d364c]" /> Người hoạt động
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm border border-slate-900 bg-amber-400" /> Đăng ký mới
                    </span>
                  </>
                )}
                {chartMetric === 'FOCUS' && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border border-slate-900 bg-sky-400" /> Thời lượng Pomodoro trung bình (phút)
                  </span>
                )}
                {chartMetric === 'GROWTH' && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Tổng tài khoản tích lũy
                  </span>
                )}
              </div>
              {pinnedIdx !== null && (
                <button
                  type="button"
                  onClick={() => setPinnedIdx(null)}
                  className="text-amber-700 underline cursor-pointer"
                >
                  Bỏ ghim ngày
                </button>
              )}
            </div>
          </div>
        </div>

        {/* REAL-TIME SERVER PANEL */}
        <div className={`${CARD} space-y-4 p-4 sm:p-5 xl:col-span-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900">Máy chủ thời gian thực</h3>
              <p className="text-[10px] font-semibold text-slate-500">
                Đo trực tiếp từ tiến trình Backend ({s?.platform || '...'})
              </p>
            </div>
            {s && (
              <span className="rounded-lg border border-slate-900/20 bg-[#f9f3ea] px-2 py-1 font-mono text-[10px] font-black text-slate-700">
                Uptime: {formatDuration(s.processUptimeSeconds)}
              </span>
            )}
          </div>

          {s ? (
            <>
              <Gauge
                label="CPU Hệ Thống"
                percent={s.cpuLoadPercent}
                detail={`${s.cpuCores} nhân • ${s.cpuModel ?? s.platform}`}
                icon={<Cpu size={13} />}
                color="#0ea5e9"
              />
              <Gauge
                label="RAM Hệ Thống"
                percent={s.memoryUsagePercent}
                detail={`${s.memoryUsedMB.toLocaleString('vi-VN')} / ${s.memoryTotalMB.toLocaleString('vi-VN')} MB • API RSS: ${s.processRssMB} MB (Heap ${s.processHeapMB} MB)`}
                icon={<HardDrive size={13} />}
                color="#10b981"
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 border-t-2 border-slate-900/10 pt-3">
                <div className="rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                    <span>ONLINE</span>
                    <span className="font-mono text-emerald-700">{overview?.onlineConnections ?? 0}</span>
                  </div>
                  <Sparkline values={history.map(h => h.online)} color="#059669" />
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                    <span>CPU</span>
                    <span className="font-mono text-sky-700">{s.cpuLoadPercent}%</span>
                  </div>
                  <Sparkline values={history.map(h => h.cpu)} color="#0284c7" max={100} />
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                    <span>RAM</span>
                    <span className="font-mono text-amber-700">{s.memoryUsagePercent}%</span>
                  </div>
                  <Sparkline values={history.map(h => h.ram)} color="#d97706" max={100} />
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                    <span>PING DB</span>
                    <span className="font-mono text-violet-700">{overview?.apiLatencyMs ?? 1}ms</span>
                  </div>
                  <Sparkline values={history.map(h => h.ping)} color="#7c3aed" />
                </div>
              </div>
            </>
          ) : (
            <div className="h-48 animate-pulse rounded-xl bg-amber-50/70" />
          )}
        </div>
      </div>

      {/* 5. INTERACTIVE LIVE FEEDS (ROOMS, USERS WITH QUICK LOCK, AUDIT LOGS WITH FILTER) */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Top Rooms */}
        <div className={`${CARD} p-4 flex flex-col justify-between`}>
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">🏆 Phòng chung nổi bật</h3>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('BACKGROUNDS')}
                  className="text-[11px] font-black text-[#2d364c] hover:text-amber-700 cursor-pointer"
                >
                  Bối cảnh →
                </button>
              )}
            </div>
            <ul className="space-y-2">
              {(overview?.topRooms ?? []).map((room, idx) => (
                <li
                  key={room.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 border-slate-900 bg-amber-300 text-[11px] font-black">
                      {idx + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-slate-900">{room.name}</span>
                      <span className="block text-[10px] font-semibold text-slate-500">
                        {room.gardenExp.toLocaleString('vi-VN')} EXP • 🎄 {room.ornaments} quả cầu
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-lg bg-[#f9f3ea] px-2 py-0.5 font-mono text-[11px] font-black text-slate-800 border border-slate-200">
                    Lv.{room.gardenLevel} • {room.members} 👤
                  </span>
                </li>
              ))}
              {overview && overview.topRooms.length === 0 && (
                <li className="py-6 text-center text-xs text-slate-400">Chưa có phòng nào.</li>
              )}
            </ul>
          </div>
        </div>

        {/* Newest Users with Inline Lock/Unlock */}
        <div className={`${CARD} p-4 flex flex-col justify-between`}>
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">🆕 Người dùng mới nhất</h3>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('ACCESS')}
                  className="text-[11px] font-black text-[#2d364c] hover:text-amber-700 cursor-pointer"
                >
                  Xem tất cả →
                </button>
              )}
            </div>
            <ul className="space-y-2">
              {(overview?.recentUsers ?? []).map(u => {
                const isLocked = u.status === 'LOCKED';
                return (
                  <li
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-slate-900 bg-amber-400 text-xs font-black text-slate-950">
                        {u.fullName.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-bold text-slate-900">{u.fullName}</span>
                          <span
                            className={`shrink-0 rounded px-1 text-[9px] font-black ${
                              u.role === 'ADMIN' ? 'bg-[#2d364c] text-amber-300' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {u.role}
                          </span>
                        </span>
                        <span className="block truncate text-[10px] text-slate-500">
                          {u.email} • {timeAgo(u.createdAt, nowMs)}
                        </span>
                      </span>
                    </span>
                    {u.role !== 'ADMIN' && (
                      <button
                        type="button"
                        disabled={busyUserId === u.id}
                        onClick={() => void handleQuickToggleUserLock(u)}
                        title={isLocked ? 'Mở khóa tài khoản' : 'Khóa nhanh tài khoản'}
                        className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-black transition disabled:opacity-50 cursor-pointer ${
                          isLocked
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {isLocked ? <Unlock size={11} /> : <Lock size={11} />}
                        {isLocked ? 'Mở' : 'Khóa'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Audit Logs with Filter */}
        <div className={`${CARD} p-4 flex flex-col justify-between`}>
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">📜 Nhật ký quản trị</h3>
              <div className="flex gap-1 rounded-lg border border-slate-900/20 bg-[#f6eee3] p-0.5 text-[10px] font-black">
                {(
                  [
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'USER', label: 'Tài khoản' },
                    { id: 'CONTENT', label: 'Nội dung' }
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLogFilter(tab.id)}
                    className={`rounded px-1.5 py-0.5 cursor-pointer transition ${
                      logFilter === tab.id ? 'bg-[#2d364c] text-amber-300' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <ul className="space-y-2 max-h-[268px] overflow-y-auto pr-0.5">
              {filteredLogs.map(log => (
                <li
                  key={log.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900">
                      {ACTION_LABELS[log.action] ?? log.action}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500">
                      {log.adminName ?? 'Hệ thống'}
                      {log.targetEntity ? ` • ${log.targetEntity}` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    {timeAgo(log.performedAt, nowMs)}
                  </span>
                </li>
              ))}
              {overview && filteredLogs.length === 0 && (
                <li className="py-6 text-center text-xs text-slate-400">
                  Chưa có thao tác nào thuộc bộ lọc này.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* 6. LIVE 1,000 CCU STRESS TEST */}
      <div className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-slate-900">
                ⚡ Kiểm thử chịu tải thực tế (tới 1.000 người dùng đồng thời)
              </h3>
              {loadSummary && (
                <span
                  className={`rounded-full border border-slate-900 px-2.5 py-0.5 text-[10px] font-black ${
                    loadSummary.slaPassed ? 'bg-emerald-300 text-slate-950' : 'bg-rose-300 text-slate-950'
                  }`}
                >
                  {loadSummary.slaPassed ? 'ĐẠT CHUẨN SLA (< 200ms)' : 'CẦN TỐI ƯU SLA'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {isRunningLoadTest
                ? `Đang bắn tải thật lên API & SQL Server (${loadStepCcu} / 1.000 CCU)...`
                : loadTestedAt
                ? `Kết quả đo thật lúc ${loadTestedAt} • Đỉnh ${loadSummary?.peakRps ?? 0} Req/s • P95 ${loadSummary?.p95LatencyMs ?? 0} ms`
                : 'Bấm nút để chạy bài kiểm thử chịu tải trực tiếp qua cụm API + Prisma + SQL Server.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRunLoadTest()}
            disabled={isRunningLoadTest}
            className="flex items-center gap-2 rounded-xl border-2 border-slate-900 bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow-[0_2px_0_#0f172a] transition hover:bg-amber-300 active:translate-y-[2px] active:shadow-none disabled:opacity-60 cursor-pointer"
          >
            {isRunningLoadTest ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Zap size={14} className="fill-slate-950" />
            )}
            {isRunningLoadTest ? `Đang test ${loadStepCcu} CCU...` : 'Chạy kiểm thử 1.000 CCU'}
          </button>
        </div>

        {isRunningLoadTest && (
          <div className="mt-3">
            <div className="h-3 w-full overflow-hidden rounded-full border-2 border-slate-900 bg-slate-100">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((loadStepCcu / 1000) * 100))}%` }}
              />
            </div>
          </div>
        )}

        {loadError && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
            {loadError}
          </p>
        )}

        {loadTiers.length > 0 && (
          <div className="mt-4 space-y-4">
            {/* Visual throughput bars */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              {loadTiers.map(t => (
                <div key={t.ccu} className="rounded-xl border border-slate-900/20 bg-white p-2.5 text-xs">
                  <div className="flex items-center justify-between font-black text-slate-900">
                    <span>{t.ccu} CCU</span>
                    <span className="font-mono text-[10px] text-emerald-700">{t.successRate}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-300">
                    <div
                      className="h-full bg-[#2d364c]"
                      style={{ width: `${Math.max(12, Math.round((t.rps / maxLoadRps) * 100))}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-600">
                    <span>{t.rps} r/s</span>
                    <span>P95 {t.p95Ms}ms</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-900 text-[10px] font-black uppercase text-slate-500">
                    <th className="py-2">CCU</th>
                    <th>Req/s</th>
                    <th>TB (ms)</th>
                    <th>P50 (ms)</th>
                    <th>P95 (ms)</th>
                    <th>P99 (ms)</th>
                    <th>Thành công</th>
                    <th>RAM (MB)</th>
                    <th>CPU</th>
                  </tr>
                </thead>
                <tbody>
                  {loadTiers.map(t => (
                    <tr key={t.ccu} className="border-b border-slate-200 font-mono font-semibold text-slate-700">
                      <td className="py-1.5 font-black text-slate-900">{t.ccu}</td>
                      <td>{t.rps}</td>
                      <td>{t.avgMs}</td>
                      <td>{t.p50Ms}</td>
                      <td>{t.p95Ms}</td>
                      <td>{t.p99Ms}</td>
                      <td className={t.successRate >= 99.9 ? 'text-emerald-700 font-black' : 'text-rose-600 font-black'}>
                        {t.successRate}%
                      </td>
                      <td>{t.ramMb}</td>
                      <td>{t.cpuPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
