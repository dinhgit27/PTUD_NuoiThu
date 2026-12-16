import React, { useEffect, useState } from 'react';
import { BellRing, Clock } from 'lucide-react';

interface PomodoroClockProps {
  /** Số giây còn lại của phiên hẹn giờ hiện tại. */
  secondsLeft: number;
  /** Tổng số giây của phiên hẹn giờ hiện tại (để vẽ vòng tiến độ). */
  totalSeconds: number;
  isRunning: boolean;
  mode: 'STRICT' | 'RELAXED';
  /** Tên hiển thị của thú cưng. */
  petName?: string;
  /** Mốc giờ hẹn mục tiêu dạng "HH:MM" (ví dụ "12:00") để vẽ kim báo thức vàng trên mặt đồng hồ. */
  targetAlarmTime?: string | null;
  /** Tiêu đề công việc đang hẹn từ lịch. */
  scheduledTaskTitle?: string | null;
  /** Lời nhắc ghi chú đang cài đặt. */
  reminderNote?: string;
}

const CX = 110;
const CY = 122;
const DIAL_R = 78;
const PROGRESS_R = 71;
const PROGRESS_CIRC = 2 * Math.PI * PROGRESS_R;

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Tọa độ điểm trên mặt đồng hồ, 0° ở hướng 12 giờ, quay thuận chiều kim đồng hồ. */
function polar(radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: CX + radius * Math.cos(rad), y: CY + radius * Math.sin(rad) };
}

const TICKS = Array.from({ length: 60 }, (_, i) => {
  const isMajorQuarter = i % 15 === 0;
  const isHour = i % 5 === 0;
  const outer = polar(66, i * 6);
  const inner = polar(isMajorQuarter ? 57 : isHour ? 59 : 62.5, i * 6);
  return { i, isMajorQuarter, isHour, x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y };
});

const NUMERALS = Array.from({ length: 12 }, (_, i) => {
  const hour = i + 1;
  const isQuarter = hour % 3 === 0;
  const p = polar(46.5, hour * 30);
  return { hour, isQuarter, x: p.x, y: p.y };
});

function parseAlarmAngle(time24?: string | null): number | null {
  if (!time24 || !/^\d{2}:\d{2}$/.test(time24)) return null;
  const [hh, mm] = time24.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return ((hh % 12) * 60 + mm) * 0.5;
}

/**
 * Đồng hồ để bàn hai chuông chạy theo thời gian thực, đồng bộ bảng màu Kem – Navy – Vàng hổ phách của OfficePet.
 * Có kim chỉ mốc báo thức, vòng tiến độ đếm ngược mượt và linh vật mèo ngồi canh giờ bên cạnh.
 */
export const PomodoroClock: React.FC<PomodoroClockProps> = ({
  secondsLeft,
  totalSeconds,
  isRunning,
  mode,
  petName,
  targetAlarmTime,
  scheduledTaskTitle,
  reminderNote
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const secondAngle = secOfDay * 6;
  const minuteAngle = (now.getMinutes() * 60 + now.getSeconds()) * 0.1;
  const hourAngle = ((now.getHours() % 12) * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 120;
  const alarmAngle = parseAlarmAngle(targetAlarmTime);

  const remainFraction = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const accentColor = mode === 'STRICT' ? '#f59e0b' : '#10b981';
  const cleanNote = reminderNote?.trim() || '';

  const catBubble =
    isRunning && targetAlarmTime
      ? cleanNote
        ? `Canh đúng ${targetAlarmTime} nhắc "${cleanNote}" nhé!`
        : `Đang canh tới ${targetAlarmTime} cho bạn nè!`
      : isRunning
      ? cleanNote
        ? `Hết giờ mình nhắc "${cleanNote}" nha!`
        : mode === 'STRICT'
        ? 'Tập trung hết mình nào! 🐾'
        : 'Thư giãn nạp lại năng lượng nhé~'
      : targetAlarmTime
      ? `Đã gài mốc ${targetAlarmTime}, bấm chạy để canh giờ nhé!`
      : 'Sẵn sàng canh giờ & báo thức cho bạn!';

  const rotateAtCenter = (angle: number, animate = true): React.CSSProperties => ({
    transform: `rotate(${angle}deg)`,
    transformOrigin: `${CX}px ${CY}px`,
    transition: animate && secOfDay > 1 ? 'transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none'
  });

  return (
    <div className="max-w-lg mx-auto my-3 rounded-2xl bg-[#fffcf7] border-2 border-slate-900 shadow-[3px_3px_0_#0f172a] p-3.5 sm:p-4 text-left select-none">
      <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4">
        {/* ================= TRÁI: ĐỒNG HỒ BÁO THỨC ĐỂ BÀN 2 CHUÔNG ================= */}
        <div className="shrink-0 relative flex items-center justify-center">
          <svg
            viewBox="0 0 220 226"
            className="w-40 sm:w-44 h-auto"
            role="img"
            aria-label={`Đồng hồ thời gian thực ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`}
          >
            <defs>
              <radialGradient id="officepetDialFace" cx="50%" cy="42%" r="60%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="82%" stopColor="#fffaf0" />
                <stop offset="100%" stopColor="#f5ead8" />
              </radialGradient>
              <linearGradient id="officepetNavyCase" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#333d54" />
                <stop offset="55%" stopColor="#23293a" />
                <stop offset="100%" stopColor="#171c28" />
              </linearGradient>
              <linearGradient id="officepetGoldBell" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="45%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
            </defs>

            {/* Bóng mặt bàn */}
            <ellipse cx={CX} cy={214} rx={64} ry={6.5} fill="#0f172a" opacity="0.14" />

            {/* Quai cầm phía trên & trục búa gõ chuông */}
            <path
              d="M 80 34 A 32 24 0 0 1 140 34"
              fill="none"
              stroke="#23293a"
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            <line x1={CX} y1={22} x2={CX} y2={42} stroke="#0f172a" strokeWidth={4} strokeLinecap="round" />
            <circle cx={CX} cy={20} r={5.5} fill="url(#officepetGoldBell)" stroke="#0f172a" strokeWidth={2.5} />

            {/* Chuông báo thức trái */}
            <g transform={`translate(54, 42) rotate(-33)`}>
              <line x1={0} y1={4} x2={0} y2={16} stroke="#0f172a" strokeWidth={4} />
              <path
                d="M -23 6 A 23 21 0 0 1 23 6 Z"
                fill="url(#officepetGoldBell)"
                stroke="#0f172a"
                strokeWidth={2.8}
                strokeLinejoin="round"
              />
              <path
                d="M -14 -3 A 15 13 0 0 1 4 -9"
                fill="none"
                stroke="#fef9c3"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </g>

            {/* Chuông báo thức phải */}
            <g transform={`translate(166, 42) rotate(33)`}>
              <line x1={0} y1={4} x2={0} y2={16} stroke="#0f172a" strokeWidth={4} />
              <path
                d="M -23 6 A 23 21 0 0 1 23 6 Z"
                fill="url(#officepetGoldBell)"
                stroke="#0f172a"
                strokeWidth={2.8}
                strokeLinejoin="round"
              />
              <path
                d="M -14 -3 A 15 13 0 0 1 4 -9"
                fill="none"
                stroke="#fef9c3"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </g>

            {/* Hai chân đế đồng hồ */}
            <g stroke="#0f172a" strokeWidth={2.8} strokeLinecap="round">
              <path d="M 66 184 L 52 208" stroke="#0f172a" strokeWidth={8} />
              <path d="M 66 184 L 52 208" stroke="#fbbf24" strokeWidth={4} />
              <path d="M 154 184 L 168 208" stroke="#0f172a" strokeWidth={8} />
              <path d="M 154 184 L 168 208" stroke="#fbbf24" strokeWidth={4} />
            </g>

            {/* Bóng cứng Neo-brutalist của thân đồng hồ */}
            <circle cx={CX + 3.5} cy={CY + 4} r={88} fill="#0f172a" />

            {/* Vỏ thân đồng hồ Navy */}
            <circle cx={CX} cy={CY} r={88} fill="url(#officepetNavyCase)" stroke="#0f172a" strokeWidth={3.2} />
            {/* Viền chỉ vàng kim loại bên trong vỏ */}
            <circle cx={CX} cy={CY} r={81.5} fill="none" stroke="#fbbf24" strokeWidth={2.2} opacity="0.92" />

            {/* Mặt đồng hồ kem sáng */}
            <circle cx={CX} cy={CY} r={DIAL_R} fill="url(#officepetDialFace)" stroke="#0f172a" strokeWidth={2.5} />

            {/* Rãnh & vòng tiến độ đếm ngược */}
            <circle cx={CX} cy={CY} r={PROGRESS_R} fill="none" stroke="#efe4d2" strokeWidth={5} />
            {remainFraction > 0 && (
              <circle
                cx={CX}
                cy={CY}
                r={PROGRESS_R}
                fill="none"
                stroke={accentColor}
                strokeWidth={5}
                strokeLinecap="round"
                strokeDasharray={`${PROGRESS_CIRC * remainFraction} ${PROGRESS_CIRC}`}
                transform={`rotate(-90 ${CX} ${CY})`}
                style={{ transition: 'stroke-dasharray 0.35s linear, stroke 0.3s ease' }}
              />
            )}

            {/* Nhãn thương hiệu tinh tế trên mặt số */}
            <text
              x={CX}
              y={CY - 22}
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="900"
              letterSpacing="1.4"
              fill="#64748b"
              fontFamily="'Inter', 'Segoe UI', sans-serif"
            >
              OFFICEPET
            </text>
            {targetAlarmTime && (
              <g transform={`translate(${CX}, ${CY + 24})`}>
                <rect x={-23} y={-6.5} width={46} height={13} rx={6.5} fill="#fef3c7" stroke="#f59e0b" strokeWidth={1.1} />
                <text
                  x={0}
                  y={0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="7.2"
                  fontWeight="900"
                  fill="#92400e"
                  fontFamily="ui-monospace, SFMono-Regular, Consolas, monospace"
                >
                  ⏰ {targetAlarmTime}
                </text>
              </g>
            )}

            {/* Vạch chia 60 phút */}
            {TICKS.map(t => (
              <line
                key={t.i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.isMajorQuarter ? '#0f172a' : t.isHour ? '#334155' : '#cbd5e1'}
                strokeWidth={t.isMajorQuarter ? 2.6 : t.isHour ? 1.8 : 1}
                strokeLinecap="round"
              />
            ))}

            {/* 12 chữ số rõ nét, cân đối */}
            {NUMERALS.map(n => (
              <text
                key={n.hour}
                x={n.x}
                y={n.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={n.isQuarter ? '13.5' : '11'}
                fontWeight={n.isQuarter ? '900' : '800'}
                fill={n.isQuarter ? '#0f172a' : '#475569'}
                fontFamily="'Inter', 'Be Vietnam Pro', 'Segoe UI', sans-serif"
              >
                {n.hour}
              </text>
            ))}

            {/* Kim báo thức màu vàng cam (chỉ vào mốc giờ cài nhắc, VD: 12:00) */}
            {alarmAngle !== null && (
              <g
                style={{
                  transform: `rotate(${alarmAngle}deg)`,
                  transformOrigin: `${CX}px ${CY}px`,
                  transition: 'transform 0.3s ease'
                }}
              >
                <line
                  x1={CX}
                  y1={CY}
                  x2={CX}
                  y2={CY - 52}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                />
                <polygon points={`${CX},${CY - 58} ${CX - 3.5},${CY - 50} ${CX + 3.5},${CY - 50}`} fill="#f59e0b" />
              </g>
            )}

            {/* Kim giờ (tapered baton có rãnh dạ quang kem) */}
            <g style={{ transform: `rotate(${hourAngle}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
              <line x1={CX} y1={CY + 7} x2={CX} y2={CY - 34} stroke="#0f172a" strokeWidth={6.5} strokeLinecap="round" />
              <line x1={CX} y1={CY - 8} x2={CX} y2={CY - 31} stroke="#fde68a" strokeWidth={2} strokeLinecap="round" />
            </g>

            {/* Kim phút */}
            <g style={{ transform: `rotate(${minuteAngle}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
              <line x1={CX} y1={CY + 9} x2={CX} y2={CY - 51} stroke="#1e293b" strokeWidth={4.6} strokeLinecap="round" />
              <line x1={CX} y1={CY - 10} x2={CX} y2={CY - 47} stroke="#bae6fd" strokeWidth={1.5} strokeLinecap="round" />
            </g>

            {/* Kim giây đỏ san hô nhảy nhịp chuẩn */}
            <g style={rotateAtCenter(secondAngle)}>
              <line x1={CX} y1={CY + 14} x2={CX} y2={CY - 58} stroke="#e11d48" strokeWidth={1.8} strokeLinecap="round" />
              <circle cx={CX} cy={CY + 10} r={2.6} fill="#e11d48" />
            </g>

            {/* Chốt trục đồng thau trung tâm */}
            <circle cx={CX} cy={CY} r={5.5} fill="url(#officepetGoldBell)" stroke="#0f172a" strokeWidth={2} />
            <circle cx={CX} cy={CY} r={1.8} fill="#0f172a" />
          </svg>
        </div>

        {/* ================= PHẢI: BẢNG GIỜ SỐ THỰC TẾ + MỐC HẸN + LINH VẬT MÈO ================= */}
        <div className="flex-1 w-full min-w-0 space-y-2.5">
          {/* Bảng LED Giờ thực tế */}
          <div className="rounded-xl bg-[#23293a] border-2 border-slate-900 px-3.5 py-2.5 shadow-[2px_2px_0_#0f172a] text-white">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Đồng hồ thời gian thực
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
                24H
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-[26px] font-black tracking-widest leading-none text-white flex items-baseline gap-1">
              <span>{pad2(now.getHours())}</span>
              <span className="text-amber-400 animate-pulse">:</span>
              <span>{pad2(now.getMinutes())}</span>
              <span className="text-amber-400">:</span>
              <span className="text-lg sm:text-xl text-emerald-300">{pad2(now.getSeconds())}</span>
            </div>
            <div className="text-[11px] font-bold text-slate-300 mt-1 flex items-center gap-1.5">
              <Clock size={11} className="text-amber-300 shrink-0" />
              <span>
                {WEEKDAYS[now.getDay()]}, {pad2(now.getDate())}/{pad2(now.getMonth() + 1)}/{now.getFullYear()}
              </span>
            </div>
          </div>

          {/* Thẻ hiển thị mốc giờ cài nhắc (nếu có) */}
          {targetAlarmTime && (
            <div className="rounded-xl bg-amber-50 border-2 border-slate-900 px-3 py-2 shadow-[2px_2px_0_#0f172a]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-950">
                  <BellRing size={12} className="text-amber-600 shrink-0" />
                  Mốc giờ cài nhắc:
                </span>
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 border border-slate-900">
                  {targetAlarmTime}
                </span>
              </div>
              {scheduledTaskTitle && (
                <div className="text-xs font-black text-slate-900 mt-1 truncate">
                  📋 {scheduledTaskTitle}
                </div>
              )}
              {cleanNote && (
                <div className="text-[11px] font-semibold text-slate-700 mt-0.5 line-clamp-2">
                  📝 Lời nhắc: <span className="font-bold text-amber-900">"{cleanNote}"</span>
                </div>
              )}
            </div>
          )}

          {/* Linh vật mèo + Bong bóng thoại đồng hành */}
          <div className="flex items-center gap-2.5 pt-0.5">
            <div className="relative flex-1 rounded-xl bg-[#f9f3ea] border-2 border-slate-900 px-2.5 py-1.5 shadow-[2px_2px_0_#0f172a]">
              <p className="text-[11px] font-bold text-slate-800 leading-snug line-clamp-2">{catBubble}</p>
              <span
                aria-hidden="true"
                className="hidden sm:block absolute top-1/2 -right-[7px] -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-[#f9f3ea] border-t-2 border-r-2 border-slate-900"
              />
            </div>
            <div className="shrink-0 w-14 h-14 rounded-xl bg-gradient-to-b from-amber-100 to-[#eed6be] border-2 border-slate-900 shadow-[2px_2px_0_#0f172a] flex items-end justify-center overflow-hidden p-1">
              <img
                src="/brand/officepet_cat_logo.png"
                alt={petName ? `Linh vật ${petName}` : 'Linh vật mèo OfficePet'}
                className={`pixel-art w-12 h-12 object-contain ${isRunning ? 'animate-cat-bob' : 'animate-cat-idle'}`}
                draggable={false}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
