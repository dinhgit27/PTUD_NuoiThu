import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AxiosError } from 'axios';
import {
  Award,
  Sparkles,
  CheckCircle,
  X,
  Utensils,
  Coffee,
  Heart,
  Timer,
  MessageSquare,
  Music,
  ChevronRight,
  Gift,
  RefreshCw,
  Clock,
  AlertCircle,
  TreePine,
  Coins,
  Lightbulb,
  type LucideIcon
} from 'lucide-react';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { Quest, UserPet } from '../types';

interface QuestMilestoneItem {
  tier: number;
  title: string;
  requiredCount: number;
  percent: number;
  label: string;
  rewardExp: number;
  icon: string;
  isReached: boolean;
  isClaimed: boolean;
}

interface QuestModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  petExp?: number;
  onPetUpdate?: (pet: UserPet) => void;
  onNavigateToAction?: (actionType: string) => void;
  isEmbeddedTab?: boolean;
}

const actionStyles: Record<string, { icon: LucideIcon; color: string; bg: string }> = {
  FEED: { icon: Utensils, color: 'text-amber-600', bg: 'bg-amber-100/80 border-amber-300' },
  DRINK: { icon: Coffee, color: 'text-sky-600', bg: 'bg-sky-100/80 border-sky-300' },
  STROKE: { icon: Heart, color: 'text-rose-600', bg: 'bg-rose-100/80 border-rose-300' },
  POMODORO: { icon: Timer, color: 'text-amber-500', bg: 'bg-amber-100/80 border-amber-300' },
  GARDEN: { icon: TreePine, color: 'text-emerald-600', bg: 'bg-emerald-100/80 border-emerald-300' },
  CHAT: { icon: MessageSquare, color: 'text-indigo-600', bg: 'bg-indigo-100/80 border-indigo-300' },
  MUSIC: { icon: Music, color: 'text-violet-600', bg: 'bg-violet-100/80 border-violet-300' }
};

function getSecondsUntilMidnight(): number {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
}

function formatHms(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildFallbackMilestones(totalQuests: number, completedQuests: number): QuestMilestoneItem[] {
  const safeTotal = Math.max(1, totalQuests);
  const specs = [
    { tier: 1, ratio: 0.25, rewardExp: 20, icon: '🎁', title: 'Khởi động' },
    { tier: 2, ratio: 0.5, rewardExp: 50, icon: '🎁', title: 'Tăng tốc' },
    { tier: 3, ratio: 0.75, rewardExp: 100, icon: '💎', title: 'Bứt phá' },
    { tier: 4, ratio: 1.0, rewardExp: 200, icon: '🏆', title: 'Hoàn hảo' }
  ];
  let prev = 0;
  return specs.map((spec, idx) => {
    const raw = idx === specs.length - 1 ? safeTotal : Math.max(1, Math.round(safeTotal * spec.ratio));
    const requiredCount = Math.min(safeTotal, Math.max(prev === safeTotal ? safeTotal : prev + 1, raw));
    prev = requiredCount;
    return {
      tier: spec.tier,
      title: spec.title,
      requiredCount,
      percent: Math.min(100, Math.round((requiredCount / safeTotal) * 100)),
      label: `${requiredCount} Mốc`,
      rewardExp: spec.rewardExp,
      icon: spec.icon,
      isReached: totalQuests > 0 && completedQuests >= requiredCount,
      isClaimed: false
    };
  });
}

export const QuestModal: React.FC<QuestModalProps> = ({
  isOpen = true,
  onClose,
  petExp,
  onPetUpdate,
  onNavigateToAction,
  isEmbeddedTab = false
}) => {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [milestones, setMilestones] = useState<QuestMilestoneItem[]>([]);
  const [claimedExpTotal, setClaimedExpTotal] = useState<number>(0);
  const [serverPetExp, setServerPetExp] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'DAILY' | 'WEEKLY' | 'SPECIAL' | 'COMPLETED'>('ALL');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingTier, setClaimingTier] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetCountdownSec, setResetCountdownSec] = useState<number>(() => getSecondsUntilMidnight());

  const toastTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setToastMessage(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  const loadQuests = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [questsRes, milestonesRes] = await Promise.all([
        api.getQuests(),
        api.getQuestMilestones().catch(() => null)
      ]);
      if (!mountedRef.current) return;

      const realQuests: Quest[] = Array.isArray(questsRes.data) ? questsRes.data : [];
      setQuests(realQuests);

      if (milestonesRes?.data) {
        setMilestones(Array.isArray(milestonesRes.data.milestones) ? milestonesRes.data.milestones : []);
        setClaimedExpTotal(Number(milestonesRes.data.claimedExpTotal || 0));
        if (typeof milestonesRes.data.petExp === 'number') {
          setServerPetExp(milestonesRes.data.petExp);
        }
      } else {
        const done = realQuests.filter(q => q.isCompleted || (q.progress ?? 0) >= q.targetCount).length;
        setMilestones(buildFallbackMilestones(realQuests.length, done));
        setClaimedExpTotal(
          realQuests.filter(q => q.isClaimed).reduce((sum, q) => sum + (q.rewardExp || 0), 0)
        );
      }
    } catch (err: any) {
      if (mountedRef.current) {
        const msg = err instanceof AxiosError ? err.response?.data?.error : null;
        setError(msg || 'Không thể tải danh sách nhiệm vụ từ máy chủ.');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isOpen || isEmbeddedTab) {
      void loadQuests(false);
    }
  }, [isOpen, isEmbeddedTab, loadQuests]);

  // Real-time countdown to 00:00 daily quest reset
  useEffect(() => {
    if (!isOpen && !isEmbeddedTab) return;
    let lastDay = new Date().getDate();
    const timer = window.setInterval(() => {
      const now = new Date();
      setResetCountdownSec(getSecondsUntilMidnight());
      if (now.getDate() !== lastDay) {
        lastDay = now.getDate();
        void loadQuests(true);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, isEmbeddedTab, loadQuests]);

  // Real-time Socket.IO sync (silent refresh so UI never flashes spinner)
  useEffect(() => {
    const socket = getSocket();
    const handleQuestUpdate = (payload?: { questId?: string; progress?: number; isCompleted?: boolean }) => {
      if (payload?.questId && typeof payload.progress === 'number') {
        setQuests(prev =>
          prev.map(q =>
            q.id === payload.questId
              ? {
                  ...q,
                  progress: Math.max(q.progress || 0, payload.progress!),
                  isCompleted: Boolean(payload.isCompleted || q.isCompleted)
                }
              : q
          )
        );
      }
      void loadQuests(true);
    };

    socket.on('quest_updated', handleQuestUpdate);
    socket.on('quest_completed', handleQuestUpdate);
    return () => {
      socket.off('quest_updated', handleQuestUpdate);
      socket.off('quest_completed', handleQuestUpdate);
    };
  }, [loadQuests]);

  const handleClaim = async (quest: Quest) => {
    if (claimingId) return;
    setClaimingId(quest.id);
    setError(null);
    try {
      const res = await api.claimQuest(quest.id);
      const data = res.data;
      if (data.pet) {
        if (onPetUpdate) onPetUpdate(data.pet);
        if (typeof data.pet.exp === 'number') setServerPetExp(data.pet.exp);
      }

      setQuests(prev =>
        prev.map(q =>
          q.id === quest.id
            ? { ...q, isClaimed: true, isCompleted: true, claimedAt: new Date().toISOString() }
            : q
        )
      );
      showToast(data.message || `Nhận thành công +${quest.rewardExp} EXP vào bể thú cưng! ✨`);
      void loadQuests(true);
    } catch (err: any) {
      const msg = err instanceof AxiosError ? err.response?.data?.error : 'Không thể nhận thưởng.';
      setError(msg || 'Lỗi nhận thưởng.');
    } finally {
      if (mountedRef.current) setClaimingId(null);
    }
  };

  const handleClaimMilestone = async (milestone: QuestMilestoneItem) => {
    if (claimingTier !== null || !milestone.isReached || milestone.isClaimed) return;
    setClaimingTier(milestone.tier);
    setError(null);
    try {
      const res = await api.claimQuestMilestone(milestone.tier);
      const data = res.data;
      if (data.pet) {
        if (onPetUpdate) onPetUpdate(data.pet);
        if (typeof data.pet.exp === 'number') setServerPetExp(data.pet.exp);
      }
      setMilestones(prev =>
        prev.map(m => (m.tier === milestone.tier ? { ...m, isClaimed: true } : m))
      );
      setClaimedExpTotal(prev => prev + milestone.rewardExp);
      showToast(data.message || `🎉 Nhận thưởng Mốc ${milestone.tier} (+${milestone.rewardExp} EXP)!`);
      void loadQuests(true);
    } catch (err: any) {
      const msg = err instanceof AxiosError ? err.response?.data?.error : 'Không thể nhận thưởng mốc.';
      setError(msg || 'Lỗi nhận thưởng mốc.');
    } finally {
      if (mountedRef.current) setClaimingTier(null);
    }
  };

  if (!isOpen && !isEmbeddedTab) return null;

  const dailyQuests = quests.filter(q => q.category === 'DAILY');
  const weeklyQuests = quests.filter(q => q.category === 'WEEKLY');
  const specialQuests = quests.filter(q => q.category === 'SPECIAL');
  const completedQuests = quests.filter(q => q.isCompleted || (q.progress ?? 0) >= Math.max(1, q.targetCount));
  const readyToClaimCount = completedQuests.filter(q => !q.isClaimed).length;

  const totalQuestCount = quests.length;
  const completedCount = completedQuests.length;
  const totalTargetUnits = quests.reduce((sum, q) => sum + Math.max(1, q.targetCount || 1), 0);
  const currentEarnedUnits = quests.reduce(
    (sum, q) =>
      sum + Math.min(Math.max(1, q.targetCount || 1), q.isCompleted ? (q.targetCount || 1) : (q.progress || 0)),
    0
  );

  // Thanh tiến độ đồng bộ CHÍNH XÁC 1:1 với số nhiệm vụ hoàn thành & 4 mốc thưởng
  const completionPercent =
    totalQuestCount > 0 ? Math.min(100, Math.round((completedCount / totalQuestCount) * 100)) : 0;

  const activeMilestones: QuestMilestoneItem[] =
    milestones.length > 0 ? milestones : buildFallbackMilestones(totalQuestCount, completedCount);
  const displayPetExp = petExp ?? serverPetExp;

  const filteredQuests = quests.filter(q => {
    if (activeFilter === 'DAILY') return q.category === 'DAILY';
    if (activeFilter === 'WEEKLY') return q.category === 'WEEKLY';
    if (activeFilter === 'SPECIAL') return q.category === 'SPECIAL';
    if (activeFilter === 'COMPLETED') return q.isCompleted || (q.progress ?? 0) >= Math.max(1, q.targetCount);
    return true;
  });

  const content = (
    <div className="space-y-4">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-3 text-xs font-bold text-emerald-900 shadow-xs"
        >
          <Sparkles className="shrink-0 text-emerald-600" size={18} />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-auto text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border-2 border-rose-500 bg-rose-50 p-3 text-xs font-bold text-rose-800 shadow-xs"
        >
          <AlertCircle className="shrink-0 text-rose-600" size={18} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-auto text-rose-600 hover:text-rose-900 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Daily Quest Milestone Progress Banner (Aligned 1:1 with Bar + Claimable Milestones) */}
      <div className="rounded-2xl border-2 border-slate-900 bg-[#fffcf7] shadow-[3px_3px_0px_#0f172a] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Clock size={16} className="text-amber-500 shrink-0" />
            <span className="font-black text-xs text-slate-900 uppercase tracking-wider">
              Tiến độ nhiệm vụ: {completedCount} / {totalQuestCount} hoàn thành ({completionPercent}%)
            </span>
            <span className="rounded-full bg-[#f6eee3] border border-slate-900/20 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              {currentEarnedUnits}/{totalTargetUnits} lượt thao tác
            </span>
            {readyToClaimCount > 0 && (
              <span className="rounded-full bg-emerald-200 border border-slate-900 px-2 py-0.5 text-[10px] font-black text-emerald-950">
                {readyToClaimCount} chờ nhận
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 font-semibold">
            Đồng bộ thời gian thực • Làm mới sau <span className="font-mono font-black text-slate-800">{formatHms(resetCountdownSec)}</span>
          </div>
        </div>

        {/* Exact-Aligned Milestone Progress Track */}
        <div className="relative pt-3 pb-2">
          <div className="relative h-3.5 w-full bg-slate-200 rounded-full overflow-hidden border-2 border-slate-900">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${completionPercent}%` }}
            />
          </div>

          {/* Exact Position Dots Directly On The Progress Bar */}
          {totalQuestCount > 0 &&
            activeMilestones.map(m => {
              const clampedLeft = Math.min(98, Math.max(4, m.percent));
              return (
                <span
                  key={`dot-${m.tier}`}
                  style={{ left: `${clampedLeft}%` }}
                  title={`Mốc ${m.tier}: ${m.requiredCount}/${totalQuestCount} nhiệm vụ (+${m.rewardExp} EXP)`}
                  className={`pointer-events-none absolute top-[11px] -translate-x-1/2 h-4 w-4 rounded-full border-2 border-slate-900 transition-all ${
                    m.isClaimed
                      ? 'bg-emerald-500'
                      : m.isReached
                      ? 'bg-amber-400 scale-110'
                      : 'bg-white'
                  }`}
                />
              );
            })}

          {/* 4 Interactive Claimable Milestone Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
            {activeMilestones.map(m => {
              const canClaim = m.isReached && !m.isClaimed;
              const remaining = Math.max(0, m.requiredCount - completedCount);
              return (
                <div
                  key={m.tier}
                  className={`rounded-xl border-2 p-2.5 text-center transition flex flex-col items-center justify-between gap-1.5 ${
                    m.isClaimed
                      ? 'border-emerald-600 bg-emerald-50/80'
                      : canClaim
                      ? 'border-slate-900 bg-amber-100/90 shadow-[2px_2px_0px_#0f172a]'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black border-2 border-slate-900 ${
                        m.isClaimed
                          ? 'bg-emerald-500 text-white'
                          : canClaim
                          ? 'bg-amber-400 text-slate-950 animate-bounce'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {m.isClaimed ? '✓' : m.icon}
                    </span>
                    <div className="text-left">
                      <div className="text-[11px] font-black text-slate-900 leading-tight">
                        {m.requiredCount} NV
                      </div>
                      <div className="text-[10px] font-bold text-amber-700 leading-tight">
                        +{m.rewardExp} EXP
                      </div>
                    </div>
                  </div>

                  {m.isClaimed ? (
                    <span className="w-full rounded-lg bg-emerald-100 border border-emerald-300 py-1 text-[10px] font-black text-emerald-800">
                      Đã nhận ✓
                    </span>
                  ) : canClaim ? (
                    <button
                      type="button"
                      disabled={claimingTier === m.tier}
                      onClick={() => void handleClaimMilestone(m)}
                      className="w-full rounded-lg border-2 border-slate-900 bg-amber-400 hover:bg-amber-300 py-1 text-[10px] font-black text-slate-950 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition cursor-pointer disabled:opacity-60"
                    >
                      {claimingTier === m.tier ? 'Đang nhận...' : `Nhận +${m.rewardExp} EXP`}
                    </button>
                  ) : (
                    <span className="w-full rounded-lg bg-slate-100 py-1 text-[10px] font-bold text-slate-500">
                      Còn {remaining} NV ({m.percent}%)
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filter Tabs & Live Countdown Refresh Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-900/10 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: `Tất cả (${quests.length})` },
            { id: 'DAILY', label: `Hàng ngày (${dailyQuests.length})` },
            { id: 'WEEKLY', label: `Hàng tuần (${weeklyQuests.length})` },
            ...(specialQuests.length > 0 ? [{ id: 'SPECIAL', label: `Đặc biệt (${specialQuests.length})` }] : []),
            { id: 'COMPLETED', label: `Đã xong (${completedQuests.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id as typeof activeFilter)}
              className={`rounded-xl px-3.5 py-1.5 text-xs transition cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-amber-400 text-slate-950 font-black border-2 border-slate-900 shadow-[0_2px_0_#0f172a]'
                  : 'bg-white text-slate-800 font-bold border-2 border-slate-900 hover:bg-amber-50 shadow-[0_2px_0_#0f172a]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadQuests(true)}
          disabled={loading || refreshing}
          className="flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-amber-50 disabled:opacity-50 transition cursor-pointer shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none"
          title="Tải lại tiến độ nhiệm vụ ngay"
        >
          <RefreshCw size={13} className={loading || refreshing ? 'animate-spin text-amber-600' : 'text-slate-600'} />
          <span className="font-mono text-[11px]">Làm mới ({formatHms(resetCountdownSec)})</span>
        </button>
      </div>

      {/* Quest Cards List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#2d364c] border-t-transparent" />
          <p className="mt-3 text-xs font-bold">Đang tải nhiệm vụ...</p>
        </div>
      ) : filteredQuests.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-[#fffcf7] p-8 text-center text-slate-400">
          <Award size={36} className="mx-auto mb-2 opacity-40 text-amber-500" />
          <p className="text-xs font-semibold">Không có nhiệm vụ nào trong mục này.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuests.map(quest => {
            const style = actionStyles[quest.actionType] || actionStyles.FEED;
            const ActionIcon = style.icon;
            const target = Math.max(1, quest.targetCount || 1);
            const progress = Math.min(target, quest.isCompleted ? target : quest.progress ?? 0);
            const progressPercent = Math.min(100, Math.round((progress / target) * 100));
            const isCompleted = quest.isCompleted || progress >= target;
            const isClaimed = quest.isClaimed;

            const categoryMeta =
              quest.category === 'DAILY'
                ? { label: 'HÀNG NGÀY', cls: 'bg-blue-50 text-blue-800 border border-blue-200' }
                : quest.category === 'SPECIAL'
                ? { label: 'ĐẶC BIỆT', cls: 'bg-amber-100 text-amber-900 border border-amber-300' }
                : { label: 'HÀNG TUẦN', cls: 'bg-purple-50 text-purple-800 border border-purple-200' };

            return (
              <div
                key={quest.id}
                className={`relative overflow-hidden rounded-2xl border-2 p-4 transition-all ${
                  isClaimed
                    ? 'bg-slate-50/80 border-slate-200 opacity-75'
                    : isCompleted
                    ? 'bg-amber-50/70 border-slate-900 shadow-[3px_3px_0px_#0f172a]'
                    : 'bg-[#fffcf7] border-slate-900/20 hover:border-slate-900/50 shadow-xs'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left Column: Icon + Details */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 shadow-xs ${style.bg} ${style.color}`}
                    >
                      <ActionIcon size={22} />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${categoryMeta.cls}`}>
                          {categoryMeta.label}
                        </span>

                        {isCompleted && !isClaimed && (
                          <span className="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            SẴN SÀNG NHẬN
                          </span>
                        )}

                        <h4 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                          {quest.title}
                        </h4>
                      </div>

                      <p className="text-xs text-slate-500 leading-relaxed">{quest.description}</p>

                      {/* Reward Pills */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 border border-amber-200">
                          <Sparkles size={11} className="text-amber-500" /> +{quest.rewardExp} EXP
                        </span>

                        {quest.rewardCoins && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-900 border border-blue-200">
                            <Coins size={11} className="text-amber-500" /> +{quest.rewardCoins} Coin
                          </span>
                        )}

                        {quest.rewardItem && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-900 border border-purple-200">
                            <Gift size={11} className="text-purple-600" /> {quest.rewardItem.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Progress Bar & Action Button */}
                  <div className="flex flex-col sm:items-end gap-2 shrink-0 sm:min-w-[170px]">
                    <div className="w-full sm:w-36">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 mb-1">
                        <span>Tiến độ</span>
                        <span className="font-mono">
                          {progress} / {target} ({progressPercent}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 border border-slate-900/30">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isCompleted ? 'bg-emerald-500' : 'bg-[#2d364c]'
                          }`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="w-full sm:w-auto">
                      {isClaimed ? (
                        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                          <CheckCircle size={14} className="text-emerald-600" />
                          <span>Đã nhận thưởng</span>
                        </div>
                      ) : isCompleted ? (
                        <button
                          type="button"
                          disabled={claimingId === quest.id}
                          onClick={() => void handleClaim(quest)}
                          className="w-full px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[2px] active:shadow-none font-extrabold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles size={14} />
                          <span>{claimingId === quest.id ? 'Đang nhận...' : 'Nhận Thưởng ✨'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (onNavigateToAction) {
                              onNavigateToAction(quest.actionType);
                              if (onClose) onClose();
                            }
                          }}
                          className="w-full px-3.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 text-slate-800 font-bold text-xs flex items-center justify-center gap-1 transition border-2 border-slate-900/30 hover:border-slate-900 cursor-pointer"
                        >
                          <span>Làm ngay</span>
                          <ChevronRight size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Productivity Tip Banner */}
      <div className="p-4 rounded-2xl bg-[#fffcf7] border-2 border-slate-900 shadow-[3px_3px_0px_#0f172a] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Lightbulb size={18} className="text-amber-500 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong className="text-slate-900">Mẹo nhận tối đa EXP:</strong> Hoàn thành đủ{' '}
            <strong className="text-slate-900">{totalQuestCount} nhiệm vụ</strong> để mở khóa cả 4 mốc thưởng cộng thêm tới{' '}
            <strong className="text-amber-700">+370 EXP</strong> vào bể chứa thú cưng!
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (onNavigateToAction) {
              onNavigateToAction('POMODORO');
              if (onClose) onClose();
            }
          }}
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[2px] active:shadow-none font-extrabold text-xs whitespace-nowrap transition shrink-0 cursor-pointer"
        >
          Bắt đầu phiên học ngay &rarr;
        </button>
      </div>
    </div>
  );

  // If embedded in App tab directly
  if (isEmbeddedTab) {
    return (
      <div className="rounded-3xl border-2 border-slate-900 bg-[#fffcf7] p-5 sm:p-6 shadow-[4px_4px_0px_#0f172a] text-slate-800">
        <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-slate-900/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-400 border-2 border-slate-900 text-slate-950 rounded-2xl shadow-[2px_2px_0px_#0f172a]">
              <Award size={24} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  HỆ THỐNG NHIỆM VỤ & PHẦN THƯỞNG
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#2d364c] text-amber-300 font-black text-[10px] border border-slate-900">
                  HẰNG NGÀY & HẰNG TUẦN
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Hoàn thành nhiệm vụ công sở và tương tác để nhận EXP và quà độc quyền cho thú cưng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 border-2 border-slate-900 text-slate-900 font-black text-xs shadow-[2px_2px_0px_#0f172a]">
              <Sparkles size={14} className="text-amber-600" />
              <span>+{claimedExpTotal.toLocaleString('vi-VN')} EXP đã nhận</span>
            </div>
            {displayPetExp !== null && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2d364c] border-2 border-slate-900 text-amber-300 font-black text-xs shadow-[2px_2px_0px_#0f172a]">
                <span>Bể: {displayPetExp.toLocaleString('vi-VN')} EXP</span>
              </div>
            )}
          </div>
        </div>
        {content}
      </div>
    );
  }

  // If opened as a popup Modal
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border-2 border-slate-900 bg-[#fffcf7] p-6 shadow-[5px_5px_0px_#0f172a] text-slate-800">
        <div className="flex items-center justify-between border-b-2 border-slate-900/10 pb-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-400 border-2 border-slate-900 text-slate-950 rounded-2xl shadow-[2px_2px_0px_#0f172a]">
              <Award size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900 tracking-tight">
                  HỆ THỐNG NHIỆM VỤ & PHẦN THƯỞNG
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#2d364c] text-amber-300 font-black text-[10px] border border-slate-900">
                  OFFICEPET
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Hoàn thành nhiệm vụ để nhận EXP và phần thưởng độc quyền
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:text-slate-900 hover:bg-amber-100 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>
        {content}
      </div>
    </div>
  );
};
