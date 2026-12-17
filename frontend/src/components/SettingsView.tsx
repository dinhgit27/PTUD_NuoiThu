import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  Sparkles,
  Bell,
  Monitor,
  Save,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  MessageCircleHeart,
  Clock,
  Brain,
  Music,
  Mic,
  Compass,
  CalendarClock,
  PawPrint
} from 'lucide-react';
import { api } from '../services/api';
import { User, UserPet } from '../types';
import {
  DEFAULT_PET_CALL_NAME,
  DEFAULT_PET_SELF_NAME,
  PetAddressingConfig,
  VoiceDefaultMusicMode,
  capitalizeStart,
  extractAddressingFromUser,
  sanitizeAddressingTerm,
  sanitizeOptionalTtsTerm,
  setActiveAddressing
} from '../utils/petAddressing';
import { playTtsSpeech } from '../utils/tts';

interface SettingsViewProps {
  currentUser: User;
  userPet: UserPet | null;
  onUserUpdated: (updatedUser: User) => void;
}

const CALL_NAME_SUGGESTIONS = ['bạn', 'đại ca', 'Sếp', 'Anh', 'Chị', 'Cậu chủ', 'Boss'];
const SELF_NAME_SUGGESTIONS = ['em', 'mình', 'tớ'];

const PERSONA_OPTIONS = [
  { id: 'Vui vẻ', label: 'Vui vẻ & Năng lượng', desc: 'Nhiệt tình, hay pha trò nhẹ nhàng' },
  { id: 'Dịu dàng', label: 'Dịu dàng & Ấm áp', desc: 'Quan tâm, vỗ về khi làm việc căng thẳng' },
  { id: 'Nghiêm túc', label: 'Chuyên nghiệp & Tận tâm', desc: 'Tập trung hỗ trợ công việc hiệu quả' },
  { id: 'Ngắn gọn', label: 'Súc tích & Nhanh gọn', desc: 'Trả lời thẳng trọng tâm, ít rườm rà' }
];

const MUSIC_GENRES = [
  'Lo-fi Hip Hop',
  'Piano Acoustic',
  'Rain & Ambient',
  'Synthwave Focus',
  'Jazz Cafe'
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  userPet,
  onUserUpdated
}) => {
  const initialAddr = extractAddressingFromUser(currentUser);

  // 1. Xưng hô & Cá tính
  const [callName, setCallName] = useState(initialAddr.callName);
  const [ttsCallName, setTtsCallName] = useState(initialAddr.ttsCallName);
  const [selfName, setSelfName] = useState(initialAddr.selfName);
  const [petPersona, setPetPersona] = useState(currentUser.preference?.petPersona || 'Vui vẻ');

  // 2. Âm thanh & Giọng nói
  const [soundEnabled, setSoundEnabled] = useState(currentUser.preference?.soundEnabled ?? true);
  const [voiceVolume, setVoiceVolume] = useState(initialAddr.voiceVolume);
  const [favMusicGenre, setFavMusicGenre] = useState(
    currentUser.preference?.favMusicGenre || 'Lo-fi Hip Hop'
  );

  // 3. Nhắc nhở sức khỏe & Tập trung
  const [hydrationInterval, setHydrationInterval] = useState(
    currentUser.preference?.hydrationInterval || 45
  );
  const [postureInterval, setPostureInterval] = useState(
    currentUser.preference?.postureInterval || 60
  );
  const [quietMode, setQuietMode] = useState(currentUser.preference?.quietMode ?? false);
  const [dndStartTime, setDndStartTime] = useState(currentUser.preference?.dndStartTime || '');
  const [dndEndTime, setDndEndTime] = useState(currentUser.preference?.dndEndTime || '');

  // 4. Desktop & Trí nhớ AI
  const [desktopShowBubble, setDesktopShowBubble] = useState(initialAddr.desktopShowBubble);
  const [desktopAutoRoam, setDesktopAutoRoam] = useState(initialAddr.desktopAutoRoam);
  const [aiEmotionScanEnabled, setAiEmotionScanEnabled] = useState(initialAddr.aiEmotionScanEnabled);
  const [emotionScanInterval, setEmotionScanInterval] = useState(initialAddr.emotionScanInterval);
  const [aiLearningEnabled, setAiLearningEnabled] = useState(
    currentUser.preference?.aiLearningEnabled ?? true
  );

  // 5. Cài đặt xử lý giọng nói theo từng mục (Thứ tự ưu tiên: 1. Mở trang -> 2. Cài lịch/Hẹn lịch -> 3. Bật nhạc & Bài yêu cầu -> 4. Thú cưng)
  const [voiceNavEnabled, setVoiceNavEnabled] = useState(initialAddr.voiceNavEnabled);
  const [voiceScheduleEnabled, setVoiceScheduleEnabled] = useState(initialAddr.voiceScheduleEnabled);
  const [voiceDefaultPomodoroMinutes, setVoiceDefaultPomodoroMinutes] = useState(
    initialAddr.voiceDefaultPomodoroMinutes
  );
  const [voiceAutoCountdownOnSchedule, setVoiceAutoCountdownOnSchedule] = useState(
    initialAddr.voiceAutoCountdownOnSchedule
  );
  const [voiceMusicEnabled, setVoiceMusicEnabled] = useState(initialAddr.voiceMusicEnabled);
  const [voiceDefaultMusicMode, setVoiceDefaultMusicMode] = useState<VoiceDefaultMusicMode>(
    initialAddr.voiceDefaultMusicMode
  );
  const [voiceCustomSongAutoPlay, setVoiceCustomSongAutoPlay] = useState(
    initialAddr.voiceCustomSongAutoPlay
  );
  const [voicePetActionEnabled, setVoicePetActionEnabled] = useState(
    initialAddr.voicePetActionEnabled
  );

  const [saving, setSaving] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const addr = extractAddressingFromUser(currentUser);
    setCallName(addr.callName);
    setTtsCallName(addr.ttsCallName);
    setSelfName(addr.selfName);
    setVoiceVolume(addr.voiceVolume);
    setDesktopShowBubble(addr.desktopShowBubble);
    setDesktopAutoRoam(addr.desktopAutoRoam);
    setAiEmotionScanEnabled(addr.aiEmotionScanEnabled);
    setEmotionScanInterval(addr.emotionScanInterval);
    setVoiceNavEnabled(addr.voiceNavEnabled);
    setVoiceScheduleEnabled(addr.voiceScheduleEnabled);
    setVoiceDefaultPomodoroMinutes(addr.voiceDefaultPomodoroMinutes);
    setVoiceAutoCountdownOnSchedule(addr.voiceAutoCountdownOnSchedule);
    setVoiceMusicEnabled(addr.voiceMusicEnabled);
    setVoiceDefaultMusicMode(addr.voiceDefaultMusicMode);
    setVoiceCustomSongAutoPlay(addr.voiceCustomSongAutoPlay);
    setVoicePetActionEnabled(addr.voicePetActionEnabled);

    setPetPersona(currentUser.preference?.petPersona || 'Vui vẻ');
    setSoundEnabled(currentUser.preference?.soundEnabled ?? true);
    setFavMusicGenre(currentUser.preference?.favMusicGenre || 'Lo-fi Hip Hop');
    setHydrationInterval(currentUser.preference?.hydrationInterval || 45);
    setPostureInterval(currentUser.preference?.postureInterval || 60);
    setQuietMode(currentUser.preference?.quietMode ?? false);
    setDndStartTime(currentUser.preference?.dndStartTime || '');
    setDndEndTime(currentUser.preference?.dndEndTime || '');
    setAiLearningEnabled(currentUser.preference?.aiLearningEnabled ?? true);
  }, [currentUser]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  const previewCall = sanitizeAddressingTerm(callName, DEFAULT_PET_CALL_NAME, 30);
  const previewTts = sanitizeOptionalTtsTerm(ttsCallName, 40);
  const previewSelf = sanitizeAddressingTerm(selfName, DEFAULT_PET_SELF_NAME, 20);

  const buildDraftAddressing = (): PetAddressingConfig => ({
    callName: previewCall,
    ttsCallName: previewTts,
    selfName: previewSelf,
    voiceVolume,
    desktopShowBubble,
    desktopAutoRoam,
    soundEnabled,
    quietMode,
    dndStartTime,
    dndEndTime,
    aiEmotionScanEnabled,
    emotionScanInterval,
    voiceNavEnabled,
    voiceScheduleEnabled,
    voiceDefaultPomodoroMinutes,
    voiceAutoCountdownOnSchedule,
    voiceMusicEnabled,
    voiceDefaultMusicMode,
    voiceCustomSongAutoPlay,
    voiceFavMusicGenre: favMusicGenre,
    voicePetActionEnabled
  });

  // Đồng bộ tức thì cấu hình ưu tiên giọng nói sang thanh Mic trên Web & Desktop khi người dùng bật/tắt từng mục
  useEffect(() => {
    setActiveAddressing({
      voiceNavEnabled,
      voiceScheduleEnabled,
      voiceDefaultPomodoroMinutes,
      voiceAutoCountdownOnSchedule,
      voiceMusicEnabled,
      voiceDefaultMusicMode,
      voiceCustomSongAutoPlay,
      voiceFavMusicGenre: favMusicGenre,
      voicePetActionEnabled
    });
  }, [
    voiceNavEnabled,
    voiceScheduleEnabled,
    voiceDefaultPomodoroMinutes,
    voiceAutoCountdownOnSchedule,
    voiceMusicEnabled,
    voiceDefaultMusicMode,
    voiceCustomSongAutoPlay,
    favMusicGenre,
    voicePetActionEnabled
  ]);

  const handleResetVoiceCategories = () => {
    setVoiceNavEnabled(true);
    setVoiceScheduleEnabled(true);
    setVoiceDefaultPomodoroMinutes(25);
    setVoiceAutoCountdownOnSchedule(true);
    setVoiceMusicEnabled(true);
    setVoiceDefaultMusicMode('LOFI_YOUTUBE');
    setVoiceCustomSongAutoPlay(true);
    setVoicePetActionEnabled(true);
  };

  const handleTestVoice = async () => {
    const draft = buildDraftAddressing();
    const sampleSentence = `Dạ ${draft.callName} ơi, ${draft.selfName} đang sẵn sàng đồng hành cùng ${draft.callName} đây ạ!`;
    try {
      setTestingVoice(true);
      await playTtsSpeech(sampleSentence, undefined, {
        configOverride: draft,
        skipDedupe: true,
        forcePlay: true
      });
    } finally {
      setTestingVoice(false);
    }
  };

  const handleResetAddressing = () => {
    setCallName(DEFAULT_PET_CALL_NAME);
    setTtsCallName('');
    setSelfName(DEFAULT_PET_SELF_NAME);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedAddr = buildDraftAddressing();

    try {
      setSaving(true);
      const res = await api.updateProfile({
        preference: {
          petPersona,
          soundEnabled,
          quietMode,
          dndStartTime: dndStartTime || null,
          dndEndTime: dndEndTime || null,
          favMusicGenre,
          hydrationInterval: Number(hydrationInterval),
          postureInterval: Number(postureInterval),
          aiLearningEnabled,
          petAddressing: normalizedAddr
        }
      });

      const applied = setActiveAddressing(normalizedAddr);
      window.officePet?.updatePet(
        res.data?.user?.userPet || userPet,
        null,
        applied
      );

      if (res.data?.user) {
        onUserUpdated(res.data.user);
      }
      showToast(
        'success',
        `Đã lưu cài đặt! Từ giờ bé thú sẽ gọi bạn là "${applied.callName}" và tự xưng "${applied.selfName}".`
      );
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Không thể lưu cài đặt lúc này.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-6">
      {/* Header */}
      <div className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-black mb-1.5">
            <Sparkles size={12} /> Cá nhân hóa toàn diện
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
            Cài Đặt Xưng Hô, Giọng Nói & Trải Nghiệm
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Thiết lập riêng cho tài khoản <span className="font-bold text-slate-800">{currentUser.fullName}</span> — tự động đồng bộ giữa Web Dashboard, AI Chat, Giọng nói TTS và Cửa sổ nổi Desktop.
          </p>
        </div>
        <button
          type="button"
          onClick={handleTestVoice}
          disabled={testingVoice}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl border-2 border-slate-900 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs shadow-[2px_2px_0px_#0f172a] active:translate-y-[1px] transition disabled:opacity-60"
        >
          <Play size={14} className="fill-current" />
          <span>{testingVoice ? 'Đang phát thử...' : 'Nghe thử giọng thú'}</span>
        </button>
      </div>

      {toast && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border-2 font-bold text-xs shadow-[2px_2px_0px_#0f172a] ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
              : 'bg-rose-50 border-rose-600 text-rose-900'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      <form onSubmit={handleSaveAll} className="space-y-5">
        {/* GROUP 1: XƯNG HÔ & CÁ TÍNH */}
        <section className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-300 border-2 border-slate-900 flex items-center justify-center">
                <MessageCircleHeart size={16} className="text-slate-900" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">1. Xưng Hô & Cá Tính Thú Cưng</h3>
                <p className="text-[11px] text-slate-500">
                  Tự nhập cách gọi bạn yêu thích — cả AI Chat và giọng nói sẽ áp dụng ngay.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetAddressing}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-600 transition"
            >
              <RotateCcw size={12} />
              Mặc định
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Cách thú gọi bạn */}
            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-800">
                Cách thú gọi bạn <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                maxLength={30}
                value={callName}
                onChange={e => setCallName(e.target.value)}
                placeholder="VD: bạn, anh Hùng, chị Linh, sếp, Boss..."
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-900 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <div className="flex flex-wrap gap-1.5">
                {CALL_NAME_SUGGESTIONS.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setCallName(chip)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                      callName.trim().toLowerCase() === chip.toLowerCase()
                        ? 'bg-amber-400 border-slate-900 text-slate-950 shadow-[1px_1px_0px_#0f172a]'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-amber-50'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Mẹo: Nếu là tiếng Việt, hãy gõ <strong>đủ dấu</strong> (VD: <em>anh Hùng</em>, <em>sếp</em>) để giọng đọc tiếng Việt phát âm chuẩn nhất.
              </p>
            </div>

            {/* Cách đọc TTS (Phiên âm tùy chọn) */}
            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-800">
                Cách đọc giọng nói TTS <span className="font-medium text-slate-400">(Tùy chọn nếu dùng tên tiếng Anh/viết tắt)</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={40}
                  value={ttsCallName}
                  onChange={e => setTtsCallName(e.target.value)}
                  placeholder={`Mặc định đọc theo "${previewCall}" — VD: Bót, A-lếch...`}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border-2 border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-emerald-300"
                />
                <button
                  type="button"
                  onClick={handleTestVoice}
                  disabled={testingVoice}
                  title="Nghe thử cách TTS đọc"
                  className="px-3 rounded-xl border-2 border-slate-900 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-black text-xs flex items-center gap-1 shrink-0"
                >
                  <Volume2 size={15} />
                  <span>Thử</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Ví dụ: Bạn đặt tên hiển thị là <strong>Boss</strong> hoặc <strong>JK</strong>, có thể nhập ô này là <strong>Bót</strong> hoặc <strong>Jây Cây</strong> — khung chat vẫn hiện <strong>{previewCall}</strong> nhưng giọng đọc sẽ phát âm đúng theo cách bạn ghi!
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            {/* Cách thú tự xưng */}
            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-800">Cách thú tự xưng</label>
              <input
                type="text"
                maxLength={20}
                value={selfName}
                onChange={e => setSelfName(e.target.value)}
                placeholder="VD: em, mình, tớ..."
                className="w-full px-3.5 py-2 rounded-xl border-2 border-slate-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:border-slate-900"
              />
              <div className="flex flex-wrap gap-1.5">
                {SELF_NAME_SUGGESTIONS.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSelfName(chip)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                      selfName.trim().toLowerCase() === chip.toLowerCase()
                        ? 'bg-amber-400 border-slate-900 text-slate-950'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-amber-50'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Xem trước câu chào */}
            <div className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/70 p-3.5 flex flex-col justify-center">
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-800 mb-1">
                Xem trước câu thoại của {userPet?.name || 'Thú cưng'}
              </div>
              <p className="text-sm font-bold text-slate-900">
                “Dạ {previewCall} ơi, {previewSelf} đã sẵn sàng đồng hành cùng {previewCall} rồi ạ! {capitalizeStart(previewCall)} cần {previewSelf} giúp gì cứ nói nhé!”
              </p>
              {previewTts && (
                <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                  🔊 Giọng đọc TTS sẽ phát âm là: “{previewTts}”
                </p>
              )}
            </div>
          </div>

          {/* Tính cách AI */}
          <div className="pt-2">
            <label className="block text-xs font-black text-slate-800 mb-2">Tính cách phản hồi của AI</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PERSONA_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPetPersona(opt.id)}
                  className={`text-left p-3 rounded-xl border-2 transition ${
                    petPersona === opt.id
                      ? 'bg-amber-100 border-slate-900 shadow-[2px_2px_0px_#0f172a]'
                      : 'bg-white border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="text-xs font-black text-slate-900">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* GROUP 2: XỬ LÝ LỆNH GIỌNG NÓI THEO THỨ TỰ ƯU TIÊN (1 -> 2 -> 3) */}
        <section className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-300 border-2 border-slate-900 flex items-center justify-center">
                <Mic size={16} className="text-slate-900" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  2. Xử Lý Thông Tin Khi Nói — Cài Đặt Từng Mục (Ưu Tiên 1 → 2 → 3)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Hệ thống phân tích câu nói theo đúng thứ tự: <strong>(1) Mở từng trang</strong> →{' '}
                  <strong>(2) Cài lịch & Hẹn lịch</strong> → <strong>(3) Bật nhạc & Bài yêu cầu</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetVoiceCategories}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-600 transition"
              >
                <RotateCcw size={12} />
                Khôi phục mục nói
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-slate-900 bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shadow-[1px_1px_0px_#0f172a] transition disabled:opacity-60"
              >
                <Save size={12} />
                <span>{saving ? 'Đang lưu...' : 'Lưu mục nói'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* MỤC 1: ƯU TIÊN 1 — RA LỆNH MỞ TỪNG TRANG */}
            <div
              className={`rounded-xl border-2 p-4 space-y-3 transition ${
                voiceNavEnabled
                  ? 'border-slate-900 bg-amber-50/60 shadow-[2px_2px_0px_#0f172a]'
                  : 'border-slate-200 bg-slate-50 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400 border border-slate-900 text-[10px] font-black text-slate-950 uppercase">
                    <Compass size={11} /> Ưu tiên 1 • Trước tiên
                  </span>
                  <h4 className="text-xs font-black text-slate-900">Ra lệnh mở từng trang</h4>
                </div>
                <input
                  type="checkbox"
                  checked={voiceNavEnabled}
                  onChange={e => setVoiceNavEnabled(e.target.checked)}
                  aria-label="Bật ra lệnh mở từng trang"
                  className="w-4 h-4 accent-slate-900 cursor-pointer mt-1"
                />
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Nhận diện trước tiên các khẩu lệnh chuyển trang & mở bảng tiện ích, không bị nhầm sang phát nhạc hay AI Chat.
              </p>

              <div className="rounded-lg border border-amber-300/80 bg-white p-2.5 space-y-1.5">
                <div className="text-[10px] font-black uppercase text-amber-800">
                  Các trang hỗ trợ mở bằng giọng nói:
                </div>
                <div className="flex flex-wrap gap-1 text-[10px] font-bold text-slate-700">
                  {[
                    'Phòng Thú Cưng',
                    'Cửa Hàng',
                    'Phòng Chung',
                    'Lịch Làm Việc',
                    'Đồng Hồ Pomodoro',
                    'Trợ Lý AI',
                    'Trang Nhạc',
                    'Xếp Hạng',
                    'Nhiệm Vụ',
                    'Trang Cá Nhân',
                    'Cài Đặt',
                    'Bạn Bè'
                  ].map(page => (
                    <span
                      key={page}
                      className="px-1.5 py-0.5 rounded bg-amber-100/80 border border-amber-300 text-slate-800"
                    >
                      {page}
                    </span>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 pt-0.5">
                  Mẫu nói: <em>“Mở cửa hàng”</em>, <em>“Mở lịch làm việc”</em>, <em>“Mở trang nhạc”</em>, <em>“Mở trang cá nhân”</em>.
                </p>
              </div>
            </div>

            {/* MỤC 2: ƯU TIÊN 2 — CÀI LỊCH, HẸN LỊCH & ĐỒNG HỒ */}
            <div
              className={`rounded-xl border-2 p-4 space-y-3 transition ${
                voiceScheduleEnabled
                  ? 'border-slate-900 bg-emerald-50/60 shadow-[2px_2px_0px_#0f172a]'
                  : 'border-slate-200 bg-slate-50 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400 border border-slate-900 text-[10px] font-black text-slate-950 uppercase">
                    <CalendarClock size={11} /> Ưu tiên 2 • Tiếp theo
                  </span>
                  <h4 className="text-xs font-black text-slate-900">Cài lịch, Hẹn lịch & Hẹn giờ</h4>
                </div>
                <input
                  type="checkbox"
                  checked={voiceScheduleEnabled}
                  onChange={e => setVoiceScheduleEnabled(e.target.checked)}
                  aria-label="Bật cài lịch và hẹn lịch bằng giọng nói"
                  className="w-4 h-4 accent-slate-900 cursor-pointer mt-1"
                />
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Tự bóc tách thứ/ngày/giờ, nội dung & ghi chú để ghi thẳng vào <strong>Lịch Làm Việc</strong> hoặc đặt báo thức, Pomodoro.
              </p>

              <div className="space-y-2 rounded-lg border border-emerald-300/80 bg-white p-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-800">
                    Tự đếm ngược khi hẹn lịch có giờ hôm nay
                  </span>
                  <input
                    type="checkbox"
                    checked={voiceAutoCountdownOnSchedule}
                    disabled={!voiceScheduleEnabled}
                    onChange={e => setVoiceAutoCountdownOnSchedule(e.target.checked)}
                    className="w-3.5 h-3.5 accent-slate-900 cursor-pointer"
                  />
                </label>

                <div className="space-y-1 pt-1 border-t border-slate-100">
                  <label className="block text-[11px] font-bold text-slate-800">
                    Phút mặc định khi nói “Bật Pomodoro / Hẹn giờ”
                  </label>
                  <select
                    value={voiceDefaultPomodoroMinutes}
                    disabled={!voiceScheduleEnabled}
                    onChange={e => setVoiceDefaultPomodoroMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900"
                  >
                    {[15, 25, 30, 45, 60, 90].map(m => (
                      <option key={m} value={m}>
                        {m} phút tập trung
                      </option>
                    ))}
                  </select>
                </div>

                <p className="text-[10px] text-slate-500 pt-0.5">
                  Mẫu nói: <em>“Cài lịch ngày mai 9 giờ sáng họp nhóm với ghi chú gửi slide”</em>, <em>“Hẹn lịch 15 giờ chiều nay nộp báo cáo”</em>.
                </p>
              </div>
            </div>

            {/* MỤC 3: ƯU TIÊN 3 — BẬT NHẠC & BẬT THEO BÀI YÊU CẦU */}
            <div
              className={`rounded-xl border-2 p-4 space-y-3 transition ${
                voiceMusicEnabled
                  ? 'border-slate-900 bg-sky-50/60 shadow-[2px_2px_0px_#0f172a]'
                  : 'border-slate-200 bg-slate-50 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-400 border border-slate-900 text-[10px] font-black text-slate-950 uppercase">
                    <Music size={11} /> Ưu tiên 3 • Sau đó
                  </span>
                  <h4 className="text-xs font-black text-slate-900">Bật nhạc & Bật theo bài yêu cầu</h4>
                </div>
                <input
                  type="checkbox"
                  checked={voiceMusicEnabled}
                  onChange={e => setVoiceMusicEnabled(e.target.checked)}
                  aria-label="Bật điều khiển nhạc và bài hát yêu cầu"
                  className="w-4 h-4 accent-slate-900 cursor-pointer mt-1"
                />
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Ưu tiên bắt chính xác <strong>tên bài hát / ca sĩ yêu cầu</strong> trước, sau đó mới xử lý lệnh bật nhạc mặc định.
              </p>

              <div className="space-y-2 rounded-lg border border-sky-300/80 bg-white p-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-800">
                    Tìm & phát ngay theo tên bài / ca sĩ yêu cầu
                  </span>
                  <input
                    type="checkbox"
                    checked={voiceCustomSongAutoPlay}
                    disabled={!voiceMusicEnabled}
                    onChange={e => setVoiceCustomSongAutoPlay(e.target.checked)}
                    className="w-3.5 h-3.5 accent-slate-900 cursor-pointer"
                  />
                </label>

                <div className="space-y-1 pt-1 border-t border-slate-100">
                  <label className="block text-[11px] font-bold text-slate-800">
                    Khi nói “Bật nhạc / Mở nhạc” chung sẽ phát:
                  </label>
                  <select
                    value={voiceDefaultMusicMode}
                    disabled={!voiceMusicEnabled}
                    onChange={e => setVoiceDefaultMusicMode(e.target.value as VoiceDefaultMusicMode)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900"
                  >
                    <option value="LOFI_YOUTUBE">Nhạc YouTube theo thể loại ({favMusicGenre})</option>
                    <option value="FAVORITES">Playlist Yêu Thích đã lưu</option>
                    <option value="WEB_BGM">Nhạc nền Web nhẹ nhàng</option>
                  </select>
                </div>

                <p className="text-[10px] text-slate-500 pt-0.5">
                  Mẫu nói: <em>“Bật bài Lạc Trôi”</em>, <em>“Bật theo bài Nơi Này Có Anh”</em>, <em>“Mở nhạc Sơn Tùng”</em>, <em>“Bật nhạc”</em>, <em>“Tắt nhạc”</em>.
                </p>
              </div>
            </div>
          </div>

          {/* MỤC 4 PHỤ TRỢ: TƯƠNG TÁC & CHĂM SÓC THÚ CƯNG */}
          <div className="rounded-xl border-2 border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-violet-200 border border-slate-900 flex items-center justify-center shrink-0">
                <PawPrint size={14} className="text-slate-900" />
              </div>
              <div>
                <div className="text-xs font-black text-slate-900">
                  Mục phụ trợ (Sau 3 mục chính): Chăm sóc thú cưng, đổi cảnh phòng & hỏi đáp nhanh
                </div>
                <div className="text-[11px] text-slate-500">
                  Cho ăn, uống nước, vuốt ve, đổi bối cảnh (Quán Cafe, Vườn Xuân, Góc Zen, Bãi Biển), hỏi mấy giờ, kể chuyện vui.
                </div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-black text-slate-800 cursor-pointer">
              <span>{voicePetActionEnabled ? 'Đang bật' : 'Đang tắt'}</span>
              <input
                type="checkbox"
                checked={voicePetActionEnabled}
                onChange={e => setVoicePetActionEnabled(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* GROUP 3: GIỌNG NÓI & ÂM THANH */}
        <section className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <div className="w-8 h-8 rounded-lg bg-sky-300 border-2 border-slate-900 flex items-center justify-center">
              <Volume2 size={16} className="text-slate-900" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">3. Giọng Đọc TTS & Âm Lượng</h3>
              <p className="text-[11px] text-slate-500">Điều chỉnh âm lượng giọng đọc TTS, hiệu ứng và thể loại nhạc mặc định.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-black text-slate-900">Bật âm thanh & giọng nói</div>
                <div className="text-[11px] text-slate-500">Phát giọng TTS và âm báo hiệu</div>
              </div>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={e => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>

            <div className="p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-black text-slate-900">
                <span>Âm lượng giọng đọc TTS</span>
                <span className="text-sky-700">{Math.round(voiceVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={Math.round(voiceVolume * 100)}
                onChange={e => setVoiceVolume(Number(e.target.value) / 100)}
                className="w-full accent-slate-900 cursor-pointer"
              />
            </div>

            <div className="p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Music size={13} />
                <span>Thể loại nhạc yêu thích</span>
              </label>
              <select
                value={favMusicGenre}
                onChange={e => setFavMusicGenre(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
              >
                {MUSIC_GENRES.map(genre => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* GROUP 3: NHẮC NHỞ SỨC KHỎE & KHÔNG LÀM PHIỀN */}
        <section className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-300 border-2 border-slate-900 flex items-center justify-center">
              <Bell size={16} className="text-slate-900" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">4. Nhắc Nhở Sức Khỏe & Không Làm Phiền</h3>
              <p className="text-[11px] text-slate-500">Tùy chỉnh tần suất nhắc uống nước, vận động và khung giờ yên tĩnh.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 space-y-1.5">
              <label className="block text-xs font-black text-slate-900">Nhắc uống nước (phút)</label>
              <input
                type="number"
                min={10}
                max={240}
                step={5}
                value={hydrationInterval}
                onChange={e => setHydrationInterval(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
              />
            </div>

            <div className="p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 space-y-1.5">
              <label className="block text-xs font-black text-slate-900">Nhắc vận động (phút)</label>
              <input
                type="number"
                min={15}
                max={240}
                step={5}
                value={postureInterval}
                onChange={e => setPostureInterval(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
              />
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-black text-slate-900">Chế độ yên tĩnh (DND)</div>
                <div className="text-[11px] text-slate-500">Tắt thông báo làm phiền</div>
              </div>
              <input
                type="checkbox"
                checked={quietMode}
                onChange={e => setQuietMode(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>

            <div className="p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Clock size={13} />
                <span>Khung giờ yên tĩnh</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={dndStartTime}
                  onChange={e => setDndStartTime(e.target.value)}
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                />
                <span className="text-xs font-bold text-slate-400">–</span>
                <input
                  type="time"
                  value={dndEndTime}
                  onChange={e => setDndEndTime(e.target.value)}
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                />
              </div>
            </div>
          </div>
        </section>

        {/* GROUP 4: CỬA SỔ DESKTOP & TRÍ NHỚ AI */}
        <section className="bg-[#fffdfa] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <div className="w-8 h-8 rounded-lg bg-violet-300 border-2 border-slate-900 flex items-center justify-center">
              <Monitor size={16} className="text-slate-900" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">5. Cửa Sổ Nổi Desktop & Trí Nhớ AI</h3>
              <p className="text-[11px] text-slate-500">Quản lý hiển thị thú nổi trên màn hình và khả năng ghi nhớ của AI.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-black text-slate-900">Hiện bong bóng thoại nổi</div>
                <div className="text-[11px] text-slate-500">Hiển thị lời thoại trên nhân vật</div>
              </div>
              <input
                type="checkbox"
                checked={desktopShowBubble}
                onChange={e => setDesktopShowBubble(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-black text-slate-900">Cho thú tự đi dạo Desktop</div>
                <div className="text-[11px] text-slate-500">Cho phép bé di chuyển tự nhiên</div>
              </div>
              <input
                type="checkbox"
                checked={desktopAutoRoam}
                onChange={e => setDesktopAutoRoam(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-slate-200 bg-slate-50/70 cursor-pointer">
              <div className="flex items-start gap-2">
                <Brain size={15} className="text-violet-700 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-black text-slate-900">AI học thói quen cá nhân</div>
                  <div className="text-[11px] text-slate-500">Ghi nhớ sở thích qua trò chuyện</div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={aiLearningEnabled}
                onChange={e => setAiLearningEnabled(e.target.checked)}
                className="w-4 h-4 accent-slate-900 cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Save Bar */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-3 rounded-xl border-2 border-slate-900 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-[3px_3px_0px_#0f172a] active:translate-y-[1px] transition disabled:opacity-60"
          >
            <Save size={16} />
            <span>{saving ? 'Đang lưu cài đặt...' : 'Lưu Tất Cả Cài Đặt'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
