import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Trash2,
  X
} from 'lucide-react';

type TagId = 'WORK' | 'STUDY' | 'MEET' | 'URGENT';

export interface CalendarTask {
  id: string;
  /** Ngày dạng YYYY-MM-DD (giờ địa phương). */
  date: string;
  /** Giờ dạng HH:MM (24h, ví dụ "12:00"), rỗng nếu không đặt giờ cố định. */
  time: string;
  title: string;
  note: string;
  tag: TagId;
  done: boolean;
}

interface WorkCalendarProps {
  /** Định danh người dùng để tách dữ liệu lịch theo tài khoản. */
  storageScope: string;
  petName?: string;
  /** ID công việc đang được bật hẹn giờ đếm ngược (nếu có). */
  activeRunningTaskId?: string | null;
  /** Chạy bộ hẹn giờ tới đúng mốc thời gian cài nhắc và lời nhắc viết theo ghi chú. */
  onStartTaskTimer?: (task: CalendarTask) => void;
}

const TAGS: Record<TagId, { label: string; chip: string; dot: string; active: string }> = {
  WORK: {
    label: 'Công việc',
    chip: 'bg-amber-200 border-amber-500 text-amber-950',
    dot: 'bg-amber-400',
    active: 'bg-amber-300 text-slate-950'
  },
  STUDY: {
    label: 'Học tập',
    chip: 'bg-emerald-200 border-emerald-500 text-emerald-950',
    dot: 'bg-emerald-500',
    active: 'bg-emerald-300 text-slate-950'
  },
  MEET: {
    label: 'Họp / Hẹn',
    chip: 'bg-sky-200 border-sky-500 text-sky-950',
    dot: 'bg-sky-500',
    active: 'bg-sky-300 text-slate-950'
  },
  URGENT: {
    label: 'Quan trọng',
    chip: 'bg-rose-200 border-rose-500 text-rose-950',
    dot: 'bg-rose-500',
    active: 'bg-rose-300 text-slate-950'
  }
};

const TAG_IDS = Object.keys(TAGS) as TagId[];

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/** Các ngày lễ dương lịch cố định tại Việt Nam (MM-DD). */
const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Tết Dương lịch',
  '02-14': 'Valentine',
  '03-08': 'Quốc tế Phụ nữ',
  '04-30': 'Giải phóng miền Nam',
  '05-01': 'Quốc tế Lao động',
  '06-01': 'Quốc tế Thiếu nhi',
  '09-02': 'Quốc khánh',
  '10-20': 'Phụ nữ Việt Nam',
  '11-20': 'Nhà giáo Việt Nam',
  '12-25': 'Giáng sinh'
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const toKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const parseKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Mô tả buổi trong ngày bằng tiếng Việt rõ ràng để không nhầm 12:00 trưa với 00:00 đêm. */
export function describeVietnamesePeriod(time24: string): string {
  if (!/^\d{2}:\d{2}$/.test(time24)) return '';
  const [hh, mm] = time24.split(':').map(Number);
  const minPart = mm > 0 ? `${mm}p` : '';
  if (hh === 0) return `0h${minPart} đêm`;
  if (hh < 11) return `${hh}h${minPart} sáng`;
  if (hh <= 13) return `${hh}h${minPart} trưa`;
  if (hh < 18) return `${hh}h${minPart} chiều`;
  return `${hh}h${minPart} tối`;
}

/** Tính thời gian còn lại từ thời điểm hiện tại tới mốc ngày + giờ đã cài. */
function getCountdownPreview(dateKey: string, time24: string, nowMs: number): string {
  if (!/^\d{2}:\d{2}$/.test(time24)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = time24.split(':').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1, hh, mm, 0, 0);
  let diffSec = Math.round((target.getTime() - nowMs) / 1000);

  if (diffSec <= 0) {
    // Nếu mốc giờ hôm nay đã qua, khi bấm Play hệ thống sẽ tự hẹn sang lần kế tiếp
    const nextTarget = new Date(nowMs);
    nextTarget.setHours(hh, mm, 0, 0);
    if (nextTarget.getTime() <= nowMs) {
      nextTarget.setDate(nextTarget.getDate() + 1);
    }
    diffSec = Math.max(1, Math.round((nextTarget.getTime() - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.ceil((diffSec % 3600) / 60);
    return hrs > 0 ? `Lần tới: ${hrs}h ${mins}p` : `Lần tới: ${mins}p`;
  }

  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) return `Còn ${days} ngày ${hrs}h`;
  if (hrs > 0) return `Còn ${hrs}h ${mins}p`;
  if (mins > 0) return `Còn ${mins}p`;
  return `Còn ${secs}s`;
}

const storageKeyFor = (scope: string) => `officepet_work_calendar_${scope}`;
const ACTIVE_CALENDAR_SCOPE_KEY = 'officepet_active_calendar_scope';
export const CALENDAR_UPDATED_EVENT = 'officepet:calendar-updated';

const isTagId = (value: unknown): value is TagId => typeof value === 'string' && value in TAGS;

function loadTasks(scope: string): CalendarTask[] {
  try {
    const raw = localStorage.getItem(storageKeyFor(scope));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: CalendarTask[] = [];
    for (const item of parsed as Array<Partial<CalendarTask>>) {
      if (!item || typeof item.id !== 'string' || typeof item.date !== 'string' || typeof item.title !== 'string') {
        continue;
      }
      result.push({
        id: item.id,
        date: item.date,
        time: typeof item.time === 'string' ? item.time : '',
        title: item.title,
        note: typeof item.note === 'string' ? item.note : '',
        tag: isTagId(item.tag) ? item.tag : 'WORK',
        done: Boolean(item.done)
      });
    }
    return result;
  } catch {
    return [];
  }
}

const newTaskId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Ghi thêm một hoặc nhiều công việc vào cuốn Lịch làm việc từ câu lệnh giọng nói / Trợ lý AI Gemini 3.1,
 * đồng thời phát sự kiện đồng bộ trực tiếp cho cả Web Dashboard và Electron Desktop Pet.
 */
export function appendCalendarTasksFromVoiceOrAI(
  drafts: Array<{
    date: string;
    time?: string;
    title: string;
    note?: string;
    tag?: string;
  }>,
  explicitScope?: string
): CalendarTask[] {
  if (!Array.isArray(drafts) || drafts.length === 0) return [];
  try {
    const resolvedScope =
      explicitScope ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_CALENDAR_SCOPE_KEY) : null) ||
      'default';
    const existing = loadTasks(resolvedScope);
    const created: CalendarTask[] = [];
    const fallbackDate = toKey(new Date());

    for (const d of drafts) {
      const cleanTitle = typeof d.title === 'string' ? d.title.trim() : '';
      if (!cleanTitle) continue;
      const cleanDate = typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : fallbackDate;
      const cleanTime = typeof d.time === 'string' && /^\d{2}:\d{2}$/.test(d.time) ? d.time : '';
      const cleanNote = typeof d.note === 'string' ? d.note.trim() : '';
      const cleanTag: TagId = isTagId(d.tag) ? d.tag : 'WORK';

      created.push({
        id: newTaskId(),
        date: cleanDate,
        time: cleanTime,
        title: cleanTitle,
        note: cleanNote,
        tag: cleanTag,
        done: false
      });
    }

    if (created.length === 0) return [];
    const merged = [...existing, ...created];
    localStorage.setItem(storageKeyFor(resolvedScope), JSON.stringify(merged));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(CALENDAR_UPDATED_EVENT, {
          detail: { scope: resolvedScope, focusDate: created[0].date }
        })
      );
    }
    return created;
  } catch {
    return [];
  }
}

const compareTasks = (a: CalendarTask, b: CalendarTask) => {
  if (a.time && b.time) return a.time.localeCompare(b.time);
  if (a.time) return -1;
  if (b.time) return 1;
  return a.id.localeCompare(b.id);
};

/**
 * Lịch làm việc dạng lịch để bàn (gáy lò xo, giấy kem, điểm nhấn vàng) –
 * bấm vào từng ô ngày để ghi chú công việc / lịch trình và chạy hẹn giờ tới đúng mốc giờ cài nhắc.
 */
export const WorkCalendar: React.FC<WorkCalendarProps> = ({
  storageScope,
  petName,
  activeRunningTaskId,
  onStartTaskTimer
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [todayKey, setTodayKey] = useState(() => toKey(new Date()));
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedKey, setSelectedKey] = useState(() => toKey(new Date()));
  const [tasks, setTasks] = useState<CalendarTask[]>(() => loadTasks(storageScope));

  const [draftTitle, setDraftTitle] = useState('');
  const [draftHour, setDraftHour] = useState('');
  const [draftMinute, setDraftMinute] = useState('00');
  const [draftNote, setDraftNote] = useState('');
  const [draftTag, setDraftTag] = useState<TagId>('WORK');
  const [editingId, setEditingId] = useState<string | null>(null);

  const draftTime = draftHour !== '' ? `${draftHour}:${draftMinute || '00'}` : '';

  // Cập nhật đồng hồ đếm thời gian còn lại mỗi 15 giây và ngày hiện tại khi qua nửa đêm
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      setTodayKey(toKey(new Date()));
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Lưu scope hiện tại và đồng bộ lịch theo tài khoản (bao gồm cập nhật tức thì từ Trợ lý Giọng nói / cửa sổ Desktop)
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_CALENDAR_SCOPE_KEY, storageScope);
    } catch {}

    const handleCalendarSync = (ev: Event) => {
      const customEv = ev as CustomEvent<{ scope?: string; focusDate?: string }>;
      if (customEv.detail?.scope && customEv.detail.scope !== storageScope) return;
      setTasks(loadTasks(storageScope));
      if (customEv.detail?.focusDate && /^\d{4}-\d{2}-\d{2}$/.test(customEv.detail.focusDate)) {
        const d = parseKey(customEv.detail.focusDate);
        setSelectedKey(customEv.detail.focusDate);
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    };

    const handleCrossWindowStorage = (ev: StorageEvent) => {
      if (ev.key === storageKeyFor(storageScope)) {
        setTasks(loadTasks(storageScope));
      }
    };

    window.addEventListener(CALENDAR_UPDATED_EVENT, handleCalendarSync);
    window.addEventListener('storage', handleCrossWindowStorage);
    return () => {
      window.removeEventListener(CALENDAR_UPDATED_EVENT, handleCalendarSync);
      window.removeEventListener('storage', handleCrossWindowStorage);
    };
  }, [storageScope]);

  // Lưu lịch theo tài khoản
  useEffect(() => {
    try {
      localStorage.setItem(storageKeyFor(storageScope), JSON.stringify(tasks));
    } catch {
      // Bộ nhớ đầy hoặc bị chặn: bỏ qua, dữ liệu vẫn còn trong phiên hiện tại
    }
  }, [tasks, storageScope]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, CalendarTask[]>();
    for (const task of tasks) {
      const list = map.get(task.date);
      if (list) list.push(task);
      else map.set(task.date, [task]);
    }
    map.forEach(list => list.sort(compareTasks));
    return map;
  }, [tasks]);

  const cells = useMemo(() => {
    const offset = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7; // Thứ hai là cột đầu
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const date = new Date(viewYear, viewMonth, 1 - offset + i);
      return { date, key: toKey(date), inMonth: date.getMonth() === viewMonth };
    });
  }, [viewYear, viewMonth]);

  const monthStats = useMemo(() => {
    const prefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
    let total = 0;
    let done = 0;
    for (const task of tasks) {
      if (task.date.startsWith(prefix)) {
        total += 1;
        if (task.done) done += 1;
      }
    }
    return { total, done };
  }, [tasks, viewYear, viewMonth]);

  const selectedDate = parseKey(selectedKey);
  const selectedTasks = tasksByDate.get(selectedKey) ?? [];
  const pendingCount = selectedTasks.filter(t => !t.done).length;
  const holiday = FIXED_HOLIDAYS[`${pad2(selectedDate.getMonth() + 1)}-${pad2(selectedDate.getDate())}`];

  const resetForm = () => {
    setDraftTitle('');
    setDraftHour('');
    setDraftMinute('00');
    setDraftNote('');
    setDraftTag('WORK');
    setEditingId(null);
  };

  const setQuickDraftTime = (time24: string) => {
    const [hh, mm] = time24.split(':');
    setDraftHour(hh);
    setDraftMinute(mm || '00');
  };

  const goToMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const selectDate = (key: string) => {
    const d = parseKey(key);
    setSelectedKey(key);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    resetForm();
  };

  const goToday = () => selectDate(toKey(new Date()));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = draftTitle.trim();
    if (!title) return;
    if (editingId) {
      setTasks(prev =>
        prev.map(t =>
          t.id === editingId ? { ...t, title, time: draftTime, note: draftNote.trim(), tag: draftTag } : t
        )
      );
    } else {
      setTasks(prev => [
        ...prev,
        { id: newTaskId(), date: selectedKey, time: draftTime, title, note: draftNote.trim(), tag: draftTag, done: false }
      ]);
    }
    resetForm();
  };

  const startEdit = (task: CalendarTask) => {
    setEditingId(task.id);
    setDraftTitle(task.title);
    if (task.time && /^\d{2}:\d{2}$/.test(task.time)) {
      const [hh, mm] = task.time.split(':');
      setDraftHour(hh);
      setDraftMinute(mm);
    } else {
      setDraftHour('');
      setDraftMinute('00');
    }
    setDraftNote(task.note);
    setDraftTag(task.tag);
  };

  const toggleDone = (id: string) =>
    setTasks(prev => prev.map(t => (t.id === id ? { ...t, done: !t.done } : t)));

  const deleteTask = (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
    if (editingId === id) resetForm();
  };

  const catMessage =
    selectedTasks.length === 0
      ? 'Ngày trống! Ghi việc vào đi nào 🐾'
      : pendingCount > 0
      ? `Còn ${pendingCount} việc cần làm nè!`
      : 'Xong hết rồi, giỏi quá! 🎉';

  return (
    <div className="max-w-6xl mx-auto">
      <div className="relative pt-4 isolate">
        {/* Tờ lịch phía sau (chân đế lịch để bàn) */}
        <div className="absolute inset-x-3 top-6 -bottom-2 -z-10 rounded-2xl bg-[#e2cfb6] border-2 border-slate-900" />

        {/* Gáy lò xo */}
        <div className="absolute top-0 inset-x-6 z-20 flex justify-between pointer-events-none" aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => (
            <span
              key={i}
              className="w-2 sm:w-2.5 h-6 rounded-full bg-gradient-to-b from-slate-600 to-slate-950 border border-slate-950 shadow-[1px_1px_0_rgba(15,23,42,0.35)]"
            />
          ))}
        </div>

        <div className="relative overflow-hidden rounded-2xl border-2 border-slate-900 bg-[#fffcf7] shadow-[5px_5px_0_#0f172a]">
          {/* Góc vàng trang trí giống lịch bàn mẫu */}
          <svg
            className="absolute top-0 left-0 w-28 h-28 sm:w-36 sm:h-36 pointer-events-none"
            viewBox="0 0 100 100"
            aria-hidden="true"
          >
            <polygon points="0,0 100,0 0,100" fill="#fbbf24" />
            <polygon points="0,0 62,0 0,62" fill="#f59e0b" />
            <polygon points="100,0 100,14 14,100 0,100 0,86 86,0" fill="#e2cfb6" opacity="0.7" />
          </svg>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* ================= TRÁI: LƯỚI LỊCH THÁNG ================= */}
            <div className="lg:col-span-7 p-4 sm:p-6 pt-10 relative">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-4 pl-12 sm:pl-16">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-[#23293a] border-2 border-slate-900 shadow-[3px_3px_0_#f59e0b] flex flex-col items-center justify-center text-amber-300 leading-none">
                    <span className="text-[9px] font-black tracking-widest">THÁNG</span>
                    <span className="text-2xl font-black mt-0.5">{pad2(viewMonth + 1)}</span>
                  </div>
                  <div>
                    <div className="text-3xl sm:text-4xl font-black text-[#23293a] tracking-tight leading-none">{viewYear}</div>
                    <div className="text-[11px] font-bold text-slate-500 mt-1">
                      {monthStats.total > 0
                        ? `${monthStats.done}/${monthStats.total} việc đã hoàn thành`
                        : 'Chưa có công việc trong tháng'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => goToMonth(-1)}
                    aria-label="Tháng trước"
                    className="w-8 h-8 rounded-lg bg-white border-2 border-slate-900 shadow-[0_2px_0_#0f172a] hover:bg-amber-100 active:translate-y-[1px] active:shadow-none transition flex items-center justify-center"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={goToday}
                    className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none text-xs font-black text-slate-950 transition"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    onClick={() => goToMonth(1)}
                    aria-label="Tháng sau"
                    className="w-8 h-8 rounded-lg bg-white border-2 border-slate-900 shadow-[0_2px_0_#0f172a] hover:bg-amber-100 active:translate-y-[1px] active:shadow-none transition flex items-center justify-center"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-1">
                {WEEKDAY_HEADERS.map((label, i) => (
                  <div
                    key={label}
                    className={`text-center text-[11px] font-black py-1 border-b-2 ${
                      i >= 5 ? 'text-amber-600 border-amber-400' : 'text-slate-600 border-slate-300'
                    }`}
                  >
                    {label}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell, idx) => {
                  const dayTasks = tasksByDate.get(cell.key) ?? [];
                  const isToday = cell.key === todayKey;
                  const isSelected = cell.key === selectedKey;
                  const isWeekend = idx % 7 >= 5;
                  const dayHoliday = FIXED_HOLIDAYS[`${pad2(cell.date.getMonth() + 1)}-${pad2(cell.date.getDate())}`];
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => selectDate(cell.key)}
                      aria-pressed={isSelected}
                      aria-label={`${cell.date.getDate()}/${cell.date.getMonth() + 1}/${cell.date.getFullYear()}${
                        dayTasks.length ? `, ${dayTasks.length} công việc` : ''
                      }`}
                      title={dayHoliday}
                      className={`relative min-h-[60px] sm:min-h-[80px] rounded-lg p-1 text-left flex flex-col transition border-2 ${
                        isSelected
                          ? 'bg-amber-100 border-slate-900 shadow-[2px_2px_0_#0f172a] -translate-y-[1px]'
                          : cell.inMonth
                          ? 'bg-white border-slate-200 hover:border-amber-400 hover:bg-amber-50'
                          : 'bg-slate-50/60 border-transparent hover:bg-amber-50/60'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <span
                          className={`text-xs sm:text-sm font-black leading-none ${
                            isToday
                              ? 'inline-flex items-center justify-center w-6 h-6 -m-0.5 rounded-full bg-[#23293a] text-amber-300'
                              : !cell.inMonth
                              ? 'text-slate-300'
                              : isWeekend
                              ? 'text-amber-600'
                              : 'text-slate-800'
                          }`}
                        >
                          {cell.date.getDate()}
                        </span>
                        {dayHoliday && cell.inMonth && (
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-0.5" aria-hidden="true" />
                        )}
                      </div>

                      {/* Chip công việc kèm giờ cài đặt rõ nét (màn hình rộng) */}
                      <div className="hidden sm:flex flex-col gap-0.5 mt-1 min-w-0">
                        {dayTasks.slice(0, 2).map(t => (
                          <span
                            key={t.id}
                            title={`${t.time ? `[${t.time}] ` : ''}${t.title}${t.note ? ` — Ghi chú: ${t.note}` : ''}`}
                            className={`truncate rounded px-1 py-0.5 text-[9px] leading-tight font-bold border ${TAGS[t.tag].chip} ${
                              t.done ? 'opacity-50 line-through' : ''
                            }`}
                          >
                            {t.time ? <strong className="font-mono font-black">{t.time} </strong> : null}
                            {t.title}
                          </span>
                        ))}
                        {dayTasks.length > 2 && (
                          <span className="text-[9px] font-black text-slate-500">+{dayTasks.length - 2} việc nữa</span>
                        )}
                      </div>

                      {/* Chấm màu (màn hình nhỏ) */}
                      {dayTasks.length > 0 && (
                        <div className="sm:hidden flex flex-wrap gap-0.5 mt-1">
                          {dayTasks.slice(0, 4).map(t => (
                            <span key={t.id} className={`w-1.5 h-1.5 rounded-full ${TAGS[t.tag].dot}`} />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-[10px] font-bold text-slate-500">
                {TAG_IDS.map(id => (
                  <span key={id} className="inline-flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${TAGS[id].dot}`} />
                    {TAGS[id].label}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Ngày lễ
                </span>
              </div>
            </div>

            {/* ================= PHẢI: CHI TIẾT NGÀY ĐƯỢC CHỌN ================= */}
            <div className="lg:col-span-5 border-t-2 lg:border-t-0 lg:border-l-2 border-slate-900 bg-[#fbf5ec] flex flex-col">
              {/* Ảnh bìa hoàng hôn + linh vật mèo */}
              <div className="relative h-40 overflow-hidden border-b-2 border-slate-900">
                <svg
                  className="absolute inset-0 w-full h-full"
                  viewBox="0 0 400 160"
                  preserveAspectRatio="xMidYMax slice"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="workCalendarSky" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5a9bd5" />
                      <stop offset="55%" stopColor="#f7d9a8" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <rect width="400" height="160" fill="url(#workCalendarSky)" />
                  <circle cx="300" cy="86" r="26" fill="#fff3c4" />
                  <polygon points="0,160 0,112 60,84 120,116 190,76 260,118 330,92 400,120 400,160" fill="#2b5b96" opacity="0.75" />
                  <polygon points="0,160 0,134 70,112 140,136 230,108 320,138 400,122 400,160" fill="#355e43" />
                </svg>

                <div className="absolute left-4 top-4 flex items-center gap-2.5">
                  <div className="w-14 h-14 rounded-xl bg-[#fbbf24] border-2 border-slate-900 shadow-[3px_3px_0_#0f172a] flex items-center justify-center text-3xl font-black text-slate-950">
                    {selectedDate.getDate()}
                  </div>
                  <div className="leading-tight">
                    <div className="text-sm font-black text-slate-950 bg-white/85 px-2 py-0.5 rounded border border-slate-900 inline-block">
                      {WEEKDAY_NAMES[selectedDate.getDay()]}
                    </div>
                    <div className="text-[11px] font-bold text-white mt-1 drop-shadow-[1px_1px_0_#0f172a]">
                      Tháng {selectedDate.getMonth() + 1}, {selectedDate.getFullYear()}
                    </div>
                    {holiday && (
                      <div className="text-[10px] font-black text-rose-100 drop-shadow-[1px_1px_0_#0f172a]">🎌 {holiday}</div>
                    )}
                  </div>
                </div>

                {/* Linh vật */}
                <div className="absolute right-3 bottom-0 w-24 flex flex-col items-end">
                  <div className="relative mb-2 mr-1 px-2 py-1 rounded-lg bg-[#fffcf7] border-2 border-slate-900 shadow-[2px_2px_0_#0f172a] text-[10px] font-black text-slate-800 max-w-[150px] text-right leading-tight">
                    {catMessage}
                    <span className="absolute -bottom-[7px] right-6 w-2.5 h-2.5 rotate-45 bg-[#fffcf7] border-r-2 border-b-2 border-slate-900" />
                  </div>
                  <img
                    src="/brand/officepet_cat_logo.png"
                    alt={petName ? `Linh vật ${petName}` : 'Linh vật mèo OfficePet'}
                    className="pixel-art w-20 h-auto animate-cat-idle drop-shadow-[2px_2px_0_rgba(15,23,42,0.35)]"
                    draggable={false}
                  />
                </div>
              </div>

              {/* Danh sách công việc + form */}
              <div className="p-4 sm:p-5 space-y-3 flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <ListChecks size={16} className="text-amber-600" />
                    Lịch trình ngày {selectedDate.getDate()}/{selectedDate.getMonth() + 1}
                  </h3>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-600">
                    {selectedTasks.length} việc
                  </span>
                </div>

                {selectedTasks.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white/60 p-4 text-center text-xs font-semibold text-slate-500">
                    <CalendarDays size={22} className="mx-auto mb-1 text-slate-400" />
                    Chưa có ghi chú nào. Thêm công việc và giờ hẹn nhắc bên dưới nhé!
                  </div>
                ) : (
                  <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {selectedTasks.map(task => {
                      const isTaskActive = activeRunningTaskId === task.id;
                      const periodDesc = task.time ? describeVietnamesePeriod(task.time) : '';
                      const countdownText = task.time ? getCountdownPreview(task.date, task.time, nowMs) : '';
                      const reminderText = task.note.trim() || task.title.trim();

                      return (
                        <li
                          key={task.id}
                          className={`rounded-xl border-2 p-2.5 bg-white transition ${
                            editingId === task.id
                              ? 'border-amber-500 ring-2 ring-amber-200'
                              : isTaskActive
                              ? 'border-emerald-600 ring-2 ring-emerald-200 bg-emerald-50/40'
                              : 'border-slate-900 shadow-[2px_2px_0_#0f172a]'
                          } ${task.done ? 'opacity-65' : ''}`}
                        >
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => toggleDone(task.id)}
                              aria-label={task.done ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}
                              className={`mt-0.5 w-5 h-5 shrink-0 rounded border-2 border-slate-900 flex items-center justify-center transition ${
                                task.done ? 'bg-emerald-400' : 'bg-white hover:bg-amber-100'
                              }`}
                            >
                              {task.done && <Check size={13} strokeWidth={4} />}
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              {/* Hàng nhãn + Thời gian cài đặt nổi bật */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${TAGS[task.tag].chip}`}>
                                  {TAGS[task.tag].label}
                                </span>

                                {task.time ? (
                                  <>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#23293a] text-amber-300 border border-slate-900 text-[11px] font-mono font-black">
                                      <Clock size={11} className="text-amber-400 shrink-0" />
                                      <span>{task.time}</span>
                                      {periodDesc && (
                                        <span className="font-sans text-[10px] font-bold text-slate-200">
                                          ({periodDesc})
                                        </span>
                                      )}
                                    </span>
                                    {!task.done && countdownText && (
                                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900">
                                        {countdownText}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-[10px] font-semibold text-slate-400">Chưa gài mốc giờ</span>
                                )}

                                {isTaskActive && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-400 text-slate-950 border border-slate-900">
                                    <BellRing size={10} /> Đang hẹn nhắc
                                  </span>
                                )}
                              </div>

                              {/* Tên công việc */}
                              <div className={`text-xs font-black text-slate-900 break-words ${task.done ? 'line-through' : ''}`}>
                                {task.title}
                              </div>

                              {/* Ghi chú = Lời nhắc khi đến giờ */}
                              {task.note ? (
                                <div className="text-[11px] font-semibold text-slate-700 bg-amber-50/80 border border-amber-200 rounded-md px-2 py-1 break-words">
                                  📝 Lời nhắc: <span className="font-bold text-slate-900">{task.note}</span>
                                </div>
                              ) : null}
                            </div>

                            {/* Nút Sửa / Xóa */}
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEdit(task)}
                                title="Sửa công việc & giờ hẹn"
                                aria-label="Sửa công việc"
                                className="p-1.5 rounded-md text-slate-600 hover:bg-amber-100 transition"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTask(task.id)}
                                title="Xóa công việc"
                                aria-label="Xóa công việc"
                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-100 transition"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {/* Thanh nút Play chạy hẹn tới mốc giờ cài nhắc */}
                          {onStartTaskTimer && !task.done && (
                            <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between gap-2 pl-7">
                              <span className="text-[10px] font-semibold text-slate-500 truncate">
                                🔔 Nhắc: <strong className="text-slate-700">"{reminderText}"</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => onStartTaskTimer(task)}
                                title={
                                  task.time
                                    ? `Chạy hẹn giờ đếm ngược tới ${task.time} — Lời nhắc: "${reminderText}"`
                                    : `Chạy Pomodoro 25 phút — Lời nhắc: "${reminderText}"`
                                }
                                className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-[11px] border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition inline-flex items-center gap-1"
                              >
                                <Play size={11} className="fill-slate-950" />
                                <span>{task.time ? `Hẹn tới ${task.time}` : 'Chạy 25p'}</span>
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Form tạo / chỉnh sửa công việc + Bộ chọn giờ 24H chuẩn xác */}
                <form onSubmit={handleSubmit} className="rounded-xl border-2 border-slate-900 bg-white p-3 space-y-2.5 shadow-[2px_2px_0_#0f172a]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-wide">
                      {editingId ? '✏️ Chỉnh sửa công việc & giờ nhắc' : '➕ Ghi chú công việc mới'}
                    </span>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetForm}
                        className="text-[10px] font-black text-slate-500 hover:text-slate-900 inline-flex items-center gap-0.5"
                      >
                        <X size={11} /> Hủy sửa
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={draftTitle}
                    onChange={e => setDraftTitle(e.target.value)}
                    maxLength={120}
                    placeholder="Tên công việc / lịch hẹn (VD: Đi ngủ, Họp nhóm...)"
                    aria-label="Tiêu đề công việc"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border-2 border-slate-900 rounded-lg bg-slate-50 focus:bg-white"
                  />

                  {/* Bộ chọn giờ 24h trực quan (không bị lỗi AM/PM biến 12h thành 00:00) */}
                  <div className="rounded-lg bg-amber-50/70 border border-amber-300 p-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-black text-slate-800 inline-flex items-center gap-1">
                        <Clock size={12} className="text-amber-600" />
                        Giờ cài nhắc (24h):
                      </span>
                      {draftTime ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded bg-[#23293a] text-amber-300">
                          ⏰ {draftTime} ({describeVietnamesePeriod(draftTime)})
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-500">Không bắt buộc</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Chọn giờ (00 đến 23)"
                        value={draftHour}
                        onChange={e => {
                          const nextHour = e.target.value;
                          setDraftHour(nextHour);
                          if (nextHour !== '' && !draftMinute) setDraftMinute('00');
                        }}
                        className="px-2 py-1 text-xs font-black border-2 border-slate-900 rounded-lg bg-white text-slate-900"
                      >
                        <option value="">-- Giờ --</option>
                        {HOURS_24.map(h => (
                          <option key={h} value={h}>
                            {h} giờ ({describeVietnamesePeriod(`${h}:00`)})
                          </option>
                        ))}
                      </select>

                      <span className="font-black text-slate-700">:</span>

                      <select
                        aria-label="Chọn phút (00 đến 59)"
                        value={draftMinute}
                        disabled={draftHour === ''}
                        onChange={e => setDraftMinute(e.target.value)}
                        className="px-2 py-1 text-xs font-black border-2 border-slate-900 rounded-lg bg-white text-slate-900 disabled:opacity-50"
                      >
                        {MINUTES_60.map(m => (
                          <option key={m} value={m}>
                            {m} phút
                          </option>
                        ))}
                      </select>

                      {draftHour !== '' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftHour('');
                            setDraftMinute('00');
                          }}
                          className="px-2 py-1 rounded-lg text-[10px] font-black bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 transition"
                        >
                          Bỏ giờ
                        </button>
                      )}
                    </div>

                    {/* Chọn nhanh các mốc giờ phổ biến */}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[10px] font-bold text-slate-500 mr-0.5">Chọn nhanh:</span>
                      {['08:00', '12:00', '13:30', '17:00', '22:00', '00:00'].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setQuickDraftTime(preset)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black border transition ${
                            draftTime === preset
                              ? 'bg-[#23293a] text-amber-300 border-slate-900'
                              : 'bg-white hover:bg-amber-100 text-slate-700 border-slate-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <input
                    type="text"
                    value={draftNote}
                    onChange={e => setDraftNote(e.target.value)}
                    maxLength={240}
                    placeholder="Ghi chú lời nhắc khi đến giờ (VD: Phải đi ngủ, Nghỉ mắt 5 phút...)"
                    aria-label="Ghi chú lời nhắc"
                    className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:border-slate-900"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {TAG_IDS.map(id => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDraftTag(id)}
                          aria-pressed={draftTag === id}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border-2 transition ${
                            draftTag === id
                              ? `${TAGS[id].active} border-slate-900 shadow-[0_1px_0_#0f172a]`
                              : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {TAGS[id].label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="submit"
                      disabled={!draftTitle.trim()}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-black text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition inline-flex items-center gap-1"
                    >
                      {editingId ? <Check size={13} /> : <Plus size={13} />}
                      {editingId ? 'Lưu' : 'Thêm'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
