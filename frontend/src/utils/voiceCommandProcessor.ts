import { PetAddressingConfig } from './petAddressing';

export type VoiceNavTab =
  | 'PET'
  | 'SHOP'
  | 'GARDEN'
  | 'FOCUS'
  | 'AI_CHAT'
  | 'MUSIC'
  | 'LEADERBOARD'
  | 'QUESTS'
  | 'PROFILE'
  | 'SETTINGS'
  | 'ADMIN';

export type VoiceModalTarget = 'FRIENDS' | 'GUIDE' | 'BREATHING' | 'PET_SELECTOR';

export type ParsedPageNavIntent =
  | { kind: 'TAB'; tab: VoiceNavTab; focusView?: 'CALENDAR' | 'TIMER'; label: string; speech: string; bubble: string }
  | { kind: 'MODAL'; modal: VoiceModalTarget; label: string; speech: string; bubble: string }
  | { kind: 'HOT_ROOM'; topic: string; topicLabel: string }
  | { kind: 'WINDOW'; action: 'SHOW_DASHBOARD' | 'HIDE_PET' | 'OPEN_MENU' | 'CLOSE_PANEL' };

export interface ParsedCalendarTask {
  date: string; // YYYY-MM-DD
  dateLabel: string;
  time: string; // HH:MM or ''
  title: string;
  note: string;
  tag: 'WORK' | 'STUDY' | 'MEET' | 'URGENT';
  wantsCountdown: boolean;
  targetTimestamp?: number;
  exactSeconds?: number;
}

export type ParsedScheduleIntent =
  | { kind: 'CALENDAR_ADD'; task: ParsedCalendarTask }
  | { kind: 'CLOCK_ALARM'; time24: string; hour24: number; minute: number; label: string }
  | { kind: 'TIMER_CONTROL'; operation: 'PAUSE' | 'RESUME' | 'RESET' | 'STOP_ALARM' }
  | { kind: 'POMODORO_START'; minutes: number; mode?: 'STRICT' | 'RELAXED'; note?: string };

export type ParsedMusicIntent =
  | { kind: 'STOP_MUSIC' }
  | { kind: 'RESUME_BGM' }
  | { kind: 'ADD_FAVORITE' }
  | { kind: 'PLAY_FAVORITES' }
  | { kind: 'PLAY_HISTORY' }
  | { kind: 'NEXT_TRACK' }
  | { kind: 'PREV_TRACK' }
  | { kind: 'PLAY_SONG'; songQuery: string }
  | { kind: 'PLAY_DEFAULT'; query: string; label: string };

const matchesAny = (text: string, phrases: string[]): boolean => phrases.some(p => text.includes(p));

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function capitalizeFirst(s: string): string {
  const t = s.trim();
  if (!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Chỉ chuyển sang AI suy luận sâu khi thực sự là câu đa mệnh đề (2+ hành động nối nhau)
 * hoặc câu hỏi kiến thức/phân tích mở. Không bao giờ chặn câu lệnh đơn 1 mục tiêu dù dài > 9 từ!
 */
export function shouldDeferToAIReasoning(rawCmd: string): boolean {
  const clean = rawCmd.toLowerCase().trim();
  if (!clean) return false;

  // Câu ghép nối nhiều hành động liên hoàn
  if (
    /\b(rồi\s+sau\s+đó|sau\s+đó|xong\s+rồi|đồng\s+thời|kết\s+hợp\s+với|kết\s+hợp|tiếp\s+theo\s+hãy|rồi\s+(?:mở|bật|phát|cài|chạy|vào|cho))\b/i.test(
      clean
    )
  ) {
    return true;
  }

  // Câu hỏi tư duy / phân tích / chia nhiều mốc kế hoạch
  if (
    /\b(phân\s+tích|giải\s+thích|tại\s+sao|vì\s+sao|so\s+sánh|chiến\s+lược|lập\s+kế\s+hoạch|chia\s+thời\s+gian|chia\s+lịch)\b/i.test(
      clean
    )
  ) {
    return true;
  }

  return false;
}

/** Chuẩn hóa số đếm tiếng Việt sang chữ số để dễ bắt giờ & phút */
function normalizeSpokenVietnameseNumbers(input: string): string {
  let s = input.toLowerCase();
  const map: Array<[RegExp, string]> = [
    [/\bhai\s+mươi\s+bốn\b/g, '24'],
    [/\bhai\s+mươi\s+ba\b/g, '23'],
    [/\bhai\s+mươi\s+hai\b/g, '22'],
    [/\bhai\s+mươi\s+mốt\b/g, '21'],
    [/\bhai\s+mươi\s+lăm\b/g, '25'],
    [/\bhai\s+lăm\b/g, '25'],
    [/\bhai\s+mươi\b/g, '20'],
    [/\bba\s+mươi\s+lăm\b/g, '35'],
    [/\bba\s+lăm\b/g, '35'],
    [/\bba\s+mươi\b/g, '30'],
    [/\bbốn\s+mươi\s+lăm\b/g, '45'],
    [/\bbốn\s+lăm\b/g, '45'],
    [/\bbốn\s+mươi\b/g, '40'],
    [/\bnăm\s+mươi\s+lăm\b/g, '55'],
    [/\bnăm\s+mươi\b/g, '50'],
    [/\bsáu\s+mươi\b/g, '60'],
    [/\bchín\s+mươi\b/g, '90'],
    [/\bmười\s+chín\b/g, '19'],
    [/\bmười\s+tám\b/g, '18'],
    [/\bmười\s+bảy\b/g, '17'],
    [/\bmười\s+sáu\b/g, '16'],
    [/\bmười\s+lăm\b/g, '15'],
    [/\bmười\s+bốn\b/g, '14'],
    [/\bmười\s+ba\b/g, '13'],
    [/\bmười\s+hai\b/g, '12'],
    [/\bmười\s+một\b/g, '11'],
    [/\bmười\b/g, '10'],
    [/\bchín\b/g, '9'],
    [/\btám\b/g, '8'],
    [/\bbảy\b/g, '7'],
    [/\bsáu\b/g, '6'],
    [/\bnăm\b/g, '5'],
    [/\bbốn\b/g, '4'],
    [/\bba\b/g, '3'],
    [/\bhai\b/g, '2'],
    [/\bmột\b/g, '1']
  ];
  for (const [re, rep] of map) {
    s = s.replace(re, rep);
  }
  return s;
}

export function detectHotRoomTopicFromVoice(cmd: string): { topic: string; label: string } | null {
  const personalRooms = ['quán cafe', 'quán cà phê', 'vườn xuân', 'góc zen', 'bãi biển', 'sàn gỗ', 'phòng thú cưng'];
  if (personalRooms.some(r => cmd.includes(r)) && !cmd.includes('chủ đề')) {
    return null;
  }

  const hasExplicitPhrase = matchesAny(cmd, [
    'phòng chủ đề',
    'chủ đề làm việc',
    'chủ đề học tập',
    'chủ đề thư giãn',
    'chủ đề sáng tạo',
    'chủ đề giao lưu',
    'phòng làm việc',
    'phòng học tập',
    'phòng thư giãn',
    'phòng sáng tạo',
    'phòng giao lưu',
    'phòng đang hot',
    'phòng hot nhất',
    'phòng nhiều like'
  ]);
  const hasRoomVerb = matchesAny(cmd, ['vào phòng', 'tìm phòng', 'tham gia phòng', 'qua phòng', 'chuyển sang phòng']);
  const hasTopicWord = matchesAny(cmd, [
    'chủ đề',
    'làm việc',
    'học tập',
    'học bài',
    'thư giãn',
    'chill',
    'sáng tạo',
    'giao lưu',
    'hot',
    'nhiều like'
  ]);

  if (!hasExplicitPhrase && !(hasRoomVerb && hasTopicWord)) return null;

  if (matchesAny(cmd, ['học tập', 'học bài', 'ôn thi', 'đọc sách'])) return { topic: 'STUDY', label: 'Học tập' };
  if (matchesAny(cmd, ['thư giãn', 'chill', 'nghỉ ngơi', 'trà chiều'])) return { topic: 'CHILL', label: 'Thư giãn' };
  if (matchesAny(cmd, ['sáng tạo', 'thiết kế', 'ý tưởng'])) return { topic: 'CREATIVE', label: 'Sáng tạo' };
  if (matchesAny(cmd, ['giao lưu', 'kết bạn', 'trò chuyện'])) return { topic: 'SOCIAL', label: 'Giao lưu' };
  if (matchesAny(cmd, ['làm việc', 'công việc', 'deadline', 'code', 'tập trung'])) {
    return { topic: 'WORK', label: 'Làm việc' };
  }
  return { topic: 'ALL', label: 'Đang HOT nhất' };
}

/** Kiểm tra xem câu nói có phải là lệnh CÀI / HẸN / THÊM LỊCH hoặc HẸN GIỜ cụ thể hay không (để không bắt nhầm thành "Mở trang") */
function looksLikeScheduleOrTimerCreation(cmd: string): boolean {
  const norm = normalizeSpokenVietnameseNumbers(cmd);
  if (
    /\b(cài\s+lịch|hẹn\s+lịch|đặt\s+lịch|lên\s+lịch|tạo\s+lịch|thêm\s+lịch|thêm\s+vào\s+lịch|ghi\s+lịch|ghi\s+vào\s+lịch|lưu\s+vào\s+lịch|nhắc\s+lịch|cài\s+báo\s+thức|đặt\s+báo\s+thức|hẹn\s+báo\s+thức|đếm\s+ngược)\b/i.test(
      norm
    )
  ) {
    return true;
  }
  // Có con số giờ hoặc phút kèm động từ cài/hẹn/đặt/nhắc/bật pomodoro
  if (
    /\b(\d{1,2})\s*(?:giờ|h|:|phút|p\b|tiếng)/i.test(norm) &&
    /\b(cài|hẹn|đặt|nhắc|báo|lịch|pomodoro|pomo|đếm\s+ngược|bắt\s+đầu|chạy)\b/i.test(norm)
  ) {
    return true;
  }
  return false;
}

/** Kiểm tra xem câu nói có phải đang yêu cầu PHÁT BÀI HÁT / BẬT NHẠC (thay vì chỉ "mở trang nhạc") */
function looksLikeMusicPlaybackRequest(cmd: string): boolean {
  // Nếu nói rõ "mở trang nhạc", "vào trang nhạc", "chuyển sang mục nhạc" -> là mở trang (Mục 1)!
  if (/\b(trang|mục|tab)\s+(nhạc|âm\s+nhạc|lofi|lo\s*fi|lô\s*phi)\b/i.test(cmd)) {
    return false;
  }
  return /\b(bật|mở|phát|nghe|chơi|tìm|tắt|dừng|ngừng|đổi|chuyển|qua|quay\s+lại|lùi|thêm\s+vào|lưu\s+vào)\s+(?:theo\s+|lại\s+|cho\s+\S+\s+)?(?:bài\s+hát|bài\s+nhạc|ca\s+khúc|bản\s+nhạc|bài|nhạc|playlist|play\s*list|danh\s+sách\s+yêu\s+thích|yêu\s+thích)/i.test(
    cmd
  );
}

// ============================================================================
// ƯU TIÊN SỐ 1: RA LỆNH MỞ TỪNG TRANG & CỬA SỔ ĐIỀU HƯỚNG
// ============================================================================
export function parsePageNavigationIntent(rawCmd: string): ParsedPageNavIntent | null {
  const cmd = rawCmd.toLowerCase().replace(/[.,!?~]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cmd) return null;

  // Nếu câu có mục đích cài lịch/hẹn giờ cụ thể hoặc phát bài hát, nhường cho Mục 2 & Mục 3
  const isScheduleCreation = looksLikeScheduleOrTimerCreation(cmd);
  const isMusicPlayback = looksLikeMusicPlaybackRequest(cmd);

  // 1.1 Điều khiển cửa sổ Desktop / Dashboard
  if (
    matchesAny(cmd, [
      'mở web',
      'mở trang web',
      'mở dashboard',
      'mở bảng điều khiển',
      'hiện web',
      'hiện dashboard',
      'hiện bảng điều khiển'
    ])
  ) {
    return { kind: 'WINDOW', action: 'SHOW_DASHBOARD' };
  }
  if (matchesAny(cmd, ['ẩn pet', 'tạm ẩn', 'thu pet lại', 'ẩn khỏi màn hình', 'tắt desktop pet', 'ẩn thú cưng'])) {
    return { kind: 'WINDOW', action: 'HIDE_PET' };
  }
  if (matchesAny(cmd, ['mở menu nhanh', 'bật menu nhanh', 'thanh điều khiển', 'bảng chức năng'])) {
    return { kind: 'WINDOW', action: 'OPEN_MENU' };
  }
  if (matchesAny(cmd, ['đóng bảng', 'đóng cửa sổ', 'tắt bảng'])) {
    return { kind: 'WINDOW', action: 'CLOSE_PANEL' };
  }

  // 1.2 Trang Cửa Hàng (SHOP)
  if (
    matchesAny(cmd, [
      'mở cửa hàng',
      'vào cửa hàng',
      'trang cửa hàng',
      'qua cửa hàng',
      'cửa hàng',
      'mở shop',
      'vào shop',
      'trang shop',
      'qua shop',
      'mở sóp',
      'vào sóp',
      'mua đồ',
      'mua sắm',
      'mua vật phẩm',
      'mua phụ kiện'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'SHOP',
      label: 'Mở trang Cửa Hàng',
      bubble: '🛍️ Em đã mở trang Cửa Hàng cho {call} rồi ạ!',
      speech: 'Dạ, {self} mở trang cửa hàng cho {call} ngay ạ!'
    };
  }

  // 1.3 Trang Nhiệm Vụ (QUESTS)
  if (
    matchesAny(cmd, [
      'mở nhiệm vụ',
      'vào nhiệm vụ',
      'trang nhiệm vụ',
      'xem nhiệm vụ',
      'bảng nhiệm vụ',
      'thanh nhiệm vụ',
      'nhiệm vụ'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'QUESTS',
      label: 'Mở trang Nhiệm Vụ',
      bubble: '🏆 Em đã mở trang Nhiệm Vụ & Phần Thưởng cho {call}!',
      speech: 'Dạ, {self} mở trang nhiệm vụ cho {call} xem ngay ạ!'
    };
  }

  // 1.4 Trang Xếp Hạng (LEADERBOARD)
  if (
    matchesAny(cmd, [
      'mở xếp hạng',
      'mở bảng xếp hạng',
      'trang xếp hạng',
      'vào bảng xếp hạng',
      'bảng xếp hạng',
      'xem xếp hạng',
      'xếp hạng',
      'đua top',
      'bảng vinh danh'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'LEADERBOARD',
      label: 'Mở trang Xếp Hạng',
      bubble: '👑 Em đã mở Bảng Xếp Hạng cho {call}!',
      speech: 'Dạ, {self} mở trang bảng xếp hạng cho {call} ạ!'
    };
  }

  // 1.5 Vào Phòng HOT theo chủ đề & Trang Phòng Chung (GARDEN)
  const hotRoom = detectHotRoomTopicFromVoice(cmd);
  if (hotRoom) {
    return { kind: 'HOT_ROOM', topic: hotRoom.topic, topicLabel: hotRoom.label };
  }
  if (
    matchesAny(cmd, [
      'mở phòng chung',
      'vào phòng chung',
      'trang phòng chung',
      'qua phòng chung',
      'phòng chung',
      'không gian chung',
      'vườn chung',
      'khu vườn chung',
      'mở khu vườn',
      'vào khu vườn',
      'mở vườn chung'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'GARDEN',
      label: 'Mở trang Phòng Chung',
      bubble: '🎄 Em đã đưa {call} vào Phòng Chung & Khu Vườn rồi ạ!',
      speech: 'Dạ, {self} mở trang phòng chung và khu vườn cho {call} ạ!'
    };
  }

  // 1.6 Trang Lịch Làm Việc (FOCUS -> CALENDAR) — chỉ mở trang khi KHÔNG phải câu cài/thêm lịch mới
  if (
    !isScheduleCreation &&
    !cmd.includes('lịch sử') &&
    matchesAny(cmd, [
      'mở lịch',
      'mở trang lịch',
      'vào trang lịch',
      'vào lịch',
      'xem lịch',
      'trang lịch',
      'mở lịch làm việc',
      'vào lịch làm việc',
      'xem lịch làm việc',
      'lịch làm việc',
      'mở cuốn lịch',
      'vào cuốn lịch'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'FOCUS',
      focusView: 'CALENDAR',
      label: 'Mở trang Lịch Làm Việc',
      bubble: '📅 Em đã mở trang Lịch Làm Việc cho {call} rồi ạ!',
      speech: 'Dạ, {self} mở trang lịch làm việc cho {call} ngay ạ!'
    };
  }

  // 1.7 Trang Pomodoro / Đồng Hồ Hẹn Giờ (FOCUS -> TIMER) — chỉ mở trang khi không kèm lệnh cài phút/giờ
  if (
    !isScheduleCreation &&
    (matchesAny(cmd, [
      'mở trang pomodoro',
      'vào trang pomodoro',
      'mở mục pomodoro',
      'trang pomodoro',
      'mở pomodoro',
      'vào pomodoro',
      'mở trang hẹn giờ',
      'vào trang hẹn giờ',
      'mở đồng hồ',
      'mở trang đồng hồ',
      'mở bộ hẹn giờ'
    ]) ||
      cmd === 'pomodoro')
  ) {
    return {
      kind: 'TAB',
      tab: 'FOCUS',
      focusView: 'TIMER',
      label: 'Mở trang Đồng Hồ Pomodoro',
      bubble: '⏱️ Em đã mở trang Đồng Hồ Pomodoro cho {call}!',
      speech: 'Dạ, {self} mở trang đồng hồ Pomodoro cho {call} ạ!'
    };
  }

  // 1.8 Trang Trợ Lý AI (AI_CHAT)
  if (
    matchesAny(cmd, [
      'mở trợ lý ai',
      'vào trợ lý ai',
      'trang trợ lý ai',
      'trợ lý ai',
      'mở trang ai',
      'mở chat ai',
      'phòng chat ai',
      'trò chuyện ai',
      'mở trợ lý'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'AI_CHAT',
      label: 'Mở trang Trợ Lý AI',
      bubble: '🤖 Em đã mở trang Trợ Lý AI cho {call}!',
      speech: 'Dạ, {self} mở trang trợ lý AI cho {call} ạ!'
    };
  }

  // 1.9 Trang Nhạc Lofi (chỉ mở trang khi nói "trang nhạc / mục nhạc", còn "bật nhạc / bật bài..." để Mục 3 xử lý)
  if (
    !isMusicPlayback &&
    matchesAny(cmd, [
      'mở trang nhạc',
      'vào trang nhạc',
      'qua trang nhạc',
      'chuyển sang trang nhạc',
      'trang nhạc',
      'mục nhạc',
      'mở mục nhạc',
      'vào mục nhạc',
      'trang nhạc lofi'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'MUSIC',
      label: 'Mở trang Nhạc Lofi',
      bubble: '🎵 Em đã mở trang Nhạc Lofi cho {call}!',
      speech: 'Dạ, {self} mở trang nhạc cho {call} rồi ạ!'
    };
  }

  // 1.10 Trang Cá Nhân (PROFILE)
  if (
    matchesAny(cmd, [
      'mở trang cá nhân',
      'vào trang cá nhân',
      'qua trang cá nhân',
      'trang cá nhân',
      'mở hồ sơ',
      'hồ sơ cá nhân',
      'xem hồ sơ',
      'thông tin tài khoản'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'PROFILE',
      label: 'Mở Trang Cá Nhân',
      bubble: '👤 Em đã mở Trang Cá Nhân & Hồ sơ cho {call}!',
      speech: 'Dạ, {self} mở trang cá nhân cho {call} ngay ạ!'
    };
  }

  // 1.11 Trang Cài Đặt (SETTINGS)
  if (
    matchesAny(cmd, [
      'mở cài đặt',
      'mở trang cài đặt',
      'vào cài đặt',
      'vào trang cài đặt',
      'qua trang cài đặt',
      'trang cài đặt',
      'cài đặt giọng nói',
      'cài đặt xưng hô'
    ]) ||
    cmd === 'cài đặt'
  ) {
    return {
      kind: 'TAB',
      tab: 'SETTINGS',
      label: 'Mở trang Cài Đặt',
      bubble: '⚙️ Em đã mở trang Cài Đặt cho {call}!',
      speech: 'Dạ, {self} mở trang cài đặt cho {call} ngay ạ!'
    };
  }

  // 1.12 Trang Phòng Thú Cưng / Trang Chủ (PET)
  if (
    matchesAny(cmd, [
      'mở phòng thú cưng',
      'vào phòng thú cưng',
      'trang phòng thú cưng',
      'phòng thú cưng',
      'trang thú cưng',
      'mở trang chủ',
      'về trang chủ',
      'trang chủ',
      'về phòng pet',
      'về phòng',
      'về nhà'
    ])
  ) {
    return {
      kind: 'TAB',
      tab: 'PET',
      label: 'Mở Phòng Thú Cưng',
      bubble: '🐾 Em đưa {call} về trang Phòng Thú Cưng rồi ạ!',
      speech: 'Dạ, {self} đưa {call} về trang phòng thú cưng ạ!'
    };
  }

  // 1.13 Các Cửa Sổ Tiện Ích (Bạn Bè, Hướng Dẫn, Hít Thở, Chọn Thú)
  if (matchesAny(cmd, ['mở bạn bè', 'vào bạn bè', 'bạn bè', 'tin nhắn bạn bè', 'danh sách bạn bè', 'kết bạn'])) {
    return {
      kind: 'MODAL',
      modal: 'FRIENDS',
      label: 'Mở Bạn Bè & Tin Nhắn',
      bubble: '💬 Em đã mở cửa sổ Bạn Bè & Tin Nhắn cho {call}!',
      speech: 'Dạ, {self} mở danh sách bạn bè và tin nhắn cho {call} ạ!'
    };
  }
  if (matchesAny(cmd, ['mở hướng dẫn', 'xem hướng dẫn', 'bảng hướng dẫn', 'hướng dẫn sử dụng', 'trợ giúp', 'cách dùng'])) {
    return {
      kind: 'MODAL',
      modal: 'GUIDE',
      label: 'Mở Hướng Dẫn',
      bubble: '📖 Em đã mở bảng Hướng Dẫn cho {call}!',
      speech: 'Dạ, đây là bảng hướng dẫn sử dụng ạ!'
    };
  }
  if (matchesAny(cmd, ['mở hít thở', 'bài tập hít thở', 'hít thở sâu', 'tập thở', 'thiền thư giãn'])) {
    return {
      kind: 'MODAL',
      modal: 'BREATHING',
      label: 'Mở Bài Tập Hít Thở',
      bubble: '🧘 Cùng hít thở sâu và thư giãn với {self} nhé {call}!',
      speech: 'Dạ, {call} cùng hít thở sâu và thư giãn với {self} nhé!'
    };
  }
  if (matchesAny(cmd, ['đổi thú cưng', 'chọn thú cưng', 'đổi thú', 'chọn thú', 'đổi pet'])) {
    return {
      kind: 'MODAL',
      modal: 'PET_SELECTOR',
      label: 'Mở Chọn Thú Cưng',
      bubble: '🐾 {Call} muốn chọn bé thú cưng nào đồng hành ạ?',
      speech: 'Dạ, {call} muốn chọn bé thú cưng nào ạ?'
    };
  }

  return null;
}

// ============================================================================
// ƯU TIÊN SỐ 2: CÀI LỊCH, HẸN LỊCH & HẸN GIỜ ĐỒNG HỒ
// ============================================================================

/** Trích xuất ngày (YYYY-MM-DD) từ câu nói tiếng Việt */
function extractVietnameseDate(normCmd: string, now = new Date()): {
  dateKey: string;
  dateLabel: string;
  matchedPhrase: string;
} {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // 1. Cụ thể ngày/tháng: "ngày 20/12", "20/12/2026", "ngày 20 tháng 12"
  const dmSlash = normCmd.match(/(?:ngày\s+)?(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*(\d{4}))?/);
  if (dmSlash) {
    const d = parseInt(dmSlash[1], 10);
    const m = parseInt(dmSlash[2], 10);
    const y = dmSlash[3] ? parseInt(dmSlash[3], 10) : base.getFullYear();
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const target = new Date(y, m - 1, d);
      return {
        dateKey: toDateKey(target),
        dateLabel: `ngày ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
        matchedPhrase: dmSlash[0]
      };
    }
  }

  const dmWords = normCmd.match(/ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})(?:\s+năm\s+(\d{4}))?/);
  if (dmWords) {
    const d = parseInt(dmWords[1], 10);
    const m = parseInt(dmWords[2], 10);
    const y = dmWords[3] ? parseInt(dmWords[3], 10) : base.getFullYear();
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const target = new Date(y, m - 1, d);
      return {
        dateKey: toDateKey(target),
        dateLabel: `ngày ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
        matchedPhrase: dmWords[0]
      };
    }
  }

  // 2. Ngày mốt / ngày kia (+2)
  const dayAfterMatch = normCmd.match(/\b(ngày\s+mốt|ngày\s+kia|sáng\s+mốt|chiều\s+mốt|tối\s+mốt)\b/);
  if (dayAfterMatch) {
    const t = new Date(base);
    t.setDate(t.getDate() + 2);
    return { dateKey: toDateKey(t), dateLabel: 'ngày mốt', matchedPhrase: dayAfterMatch[0] };
  }

  // 3. Ngày mai (+1)
  const tomorrowMatch = normCmd.match(/\b(ngày\s+mai|sáng\s+mai|trưa\s+mai|chiều\s+mai|tối\s+mai|đêm\s+mai|hôm\s+sau|mai)\b/);
  if (tomorrowMatch) {
    const t = new Date(base);
    t.setDate(t.getDate() + 1);
    return { dateKey: toDateKey(t), dateLabel: 'ngày mai', matchedPhrase: tomorrowMatch[0] };
  }

  // 4. Thứ trong tuần: thứ 2..7, chủ nhật (hỗ trợ "tuần sau / tuần tới")
  const weekdayMap: Array<{ re: RegExp; dow: number; label: string }> = [
    { re: /\bthứ\s*(?:2|hai)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 1, label: 'Thứ Hai' },
    { re: /\bthứ\s*(?:3|ba)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 2, label: 'Thứ Ba' },
    { re: /\bthứ\s*(?:4|tư|bốn)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 3, label: 'Thứ Tư' },
    { re: /\bthứ\s*(?:5|năm)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 4, label: 'Thứ Năm' },
    { re: /\bthứ\s*(?:6|sáu)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 5, label: 'Thứ Sáu' },
    { re: /\bthứ\s*(?:7|bảy)(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 6, label: 'Thứ Bảy' },
    { re: /\bchủ\s*nhật(?:\s+tuần\s+(?:sau|tới|này))?\b/, dow: 0, label: 'Chủ Nhật' }
  ];
  for (const item of weekdayMap) {
    const m = normCmd.match(item.re);
    if (m) {
      const curDow = base.getDay();
      let diff = (item.dow - curDow + 7) % 7;
      const isNextWeek = /tuần\s+(?:sau|tới)/.test(m[0]);
      if (isNextWeek) {
        diff = diff === 0 ? 7 : diff + (item.dow <= curDow ? 0 : 7);
      } else if (diff === 0) {
        diff = 0; // cùng thứ trong tuần hiện tại -> hôm nay
      }
      const t = new Date(base);
      t.setDate(t.getDate() + diff);
      return {
        dateKey: toDateKey(t),
        dateLabel: `${item.label} (${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')})`,
        matchedPhrase: m[0]
      };
    }
  }

  // 5. Hôm nay (mặc định)
  const todayMatch = normCmd.match(/\b(hôm\s+nay|sáng\s+nay|trưa\s+nay|chiều\s+nay|tối\s+nay|đêm\s+nay)\b/);
  return {
    dateKey: toDateKey(base),
    dateLabel: 'hôm nay',
    matchedPhrase: todayMatch ? todayMatch[0] : ''
  };
}

/** Trích xuất giờ đồng hồ (HH:MM 24h) từ câu nói tiếng Việt */
export function extractClockTimeFromVoice(rawCmd: string): {
  time24: string;
  hour24: number;
  minute: number;
  matchedPhrase: string;
  label: string;
} | null {
  if (/\d+\s*tiếng/.test(rawCmd) && !/\b(lúc|vào)\b/.test(rawCmd)) return null;

  let norm = normalizeSpokenVietnameseNumbers(rawCmd);
  norm = norm
    .replace(/\bhẹn\s+giờ\b/g, 'hẹn')
    .replace(/\bcài\s+giờ\b/g, 'cài')
    .replace(/\bđặt\s+giờ\b/g, 'đặt')
    .replace(/\bbấm\s+giờ\b/g, 'bấm');

  const match = norm.match(
    /(?:lúc\s+|vào\s+)?\b(\d{1,2})\s*(?:giờ|h|:)\s*(?:(rưỡi)|(\d{1,2})\s*(?:phút|p)?)?(?:\s*(sáng|trưa|chiều|tối|đêm|khuya))?/i
  );
  if (!match) return null;

  let hour = parseInt(match[1], 10);
  const minute = match[2] ? 30 : match[3] ? parseInt(match[3], 10) : 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const period = (match[4] || '').toLowerCase();
  const hasAfternoonEvening = period === 'chiều' || period === 'tối' || (period === '' && /\b(chiều|tối)\b/.test(norm));
  const hasMidnight = period === 'đêm' || period === 'khuya';
  const hasMorning = period === 'sáng' || /\bsáng\b/.test(norm);
  const hasNoon = period === 'trưa' || /\btrưa\b/.test(norm);

  if (hasMidnight && hour === 12) {
    hour = 0;
  } else if (hasMidnight && hour >= 7 && hour <= 11) {
    hour += 12;
  } else if (hasAfternoonEvening && hour >= 1 && hour <= 11) {
    hour += 12;
  } else if (hasNoon && hour >= 1 && hour <= 2) {
    hour += 12;
  } else if (!hasMorning && !hasNoon && hour >= 1 && hour <= 5 && /\b(chiều|tối|báo\s+tôi|nhắc\s+tôi)\b/.test(norm)) {
    hour += 12;
  }

  const time24 = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    time24,
    hour24: hour,
    minute,
    matchedPhrase: match[0].trim(),
    label: `Báo thức ${time24}`
  };
}

export function extractDurationMinutesFromVoice(rawCmd: string): number | null {
  const norm = normalizeSpokenVietnameseNumbers(rawCmd);
  if (norm.includes('1 tiếng rưỡi') || norm.includes('một tiếng rưỡi')) return 90;
  if (norm.includes('nửa tiếng')) return 30;

  const hourDur = norm.match(/(\d+)\s*tiếng/);
  if (hourDur) {
    return Math.min(240, Math.max(1, parseInt(hourDur[1], 10) * 60));
  }
  const minDur = norm.match(/(\d+)\s*(?:phút|p\b)/);
  if (minDur) {
    const val = parseInt(minDur[1], 10);
    if (val >= 1 && val <= 240) return val;
  }
  return null;
}

function inferCalendarTag(text: string): 'WORK' | 'STUDY' | 'MEET' | 'URGENT' {
  const low = text.toLowerCase();
  if (/\b(gấp|khẩn|deadline|quan\s+trọng|nộp\s+gấp|bảo\s+vệ)\b/.test(low)) return 'URGENT';
  if (/\b(họp|gặp|phỏng\s+vấn|meeting|call|trao\s+đổi|hẹn\s+gặp)\b/.test(low)) return 'MEET';
  if (/\b(học|ôn|thi|đọc\s+sách|bài\s+tập|tiếng\s+anh|nghiên\s+cứu)\b/.test(low)) return 'STUDY';
  return 'WORK';
}

export function parseScheduleAndTimerIntent(
  rawCmd: string,
  config: PetAddressingConfig
): ParsedScheduleIntent | null {
  const cmd = rawCmd.toLowerCase().trim();
  if (!cmd) return null;

  // 2.0 Điều khiển đồng hồ đang chạy (Tắt chuông / Tạm dừng / Tiếp tục / Đặt lại)
  if (matchesAny(cmd, ['tắt chuông', 'dừng chuông', 'tắt báo thức', 'ngừng chuông'])) {
    return { kind: 'TIMER_CONTROL', operation: 'STOP_ALARM' };
  }
  if (
    matchesAny(cmd, [
      'tạm dừng hẹn giờ',
      'tạm dừng đồng hồ',
      'tạm dừng pomodoro',
      'dừng hẹn giờ',
      'dừng đồng hồ'
    ])
  ) {
    return { kind: 'TIMER_CONTROL', operation: 'PAUSE' };
  }
  if (matchesAny(cmd, ['tiếp tục hẹn giờ', 'tiếp tục đồng hồ', 'chạy tiếp đồng hồ', 'tiếp tục pomodoro'])) {
    return { kind: 'TIMER_CONTROL', operation: 'RESUME' };
  }
  if (matchesAny(cmd, ['đặt lại hẹn giờ', 'đặt lại đồng hồ', 'hủy hẹn giờ', 'reset đồng hồ', 'reset pomodoro'])) {
    return { kind: 'TIMER_CONTROL', operation: 'RESET' };
  }

  // 2.1 CÀI LỊCH / HẸN LỊCH LÀM VIỆC (WorkCalendar)
  const norm = normalizeSpokenVietnameseNumbers(cmd);
  const hasExplicitCalendarTrigger =
    /\b(cài\s+lịch|hẹn\s+lịch|đặt\s+lịch|lên\s+lịch|tạo\s+lịch|thêm\s+lịch|thêm\s+vào\s+lịch|ghi\s+lịch|ghi\s+vào\s+lịch|lưu\s+vào\s+lịch|nhắc\s+lịch|lịch\s+hẹn)\b/i.test(
      norm
    );
  const hasAppointmentTrigger =
    /\b(hẹn|nhắc\s+tôi|nhắc\s+mình|nhắc\s+anh|nhắc\s+đại\s+ca)\b/i.test(norm) &&
    (/\b(ngày\s+mai|ngày\s+mốt|thứ\s*\d|thứ\s+(?:hai|ba|tư|năm|sáu|bảy)|chủ\s*nhật|ngày\s+\d{1,2})\b/i.test(norm) ||
      (/\b(\d{1,2})\s*(?:giờ|h|:)/.test(norm) && !/\bbáo\s+thức\b/.test(norm)));

  if (hasExplicitCalendarTrigger || hasAppointmentTrigger) {
    const now = new Date();
    const dateInfo = extractVietnameseDate(norm, now);
    const timeInfo = extractClockTimeFromVoice(cmd);

    // Tách phần ghi chú (nếu có): "với ghi chú ...", "ghi chú là ...", "lời nhắc ..."
    let mainPart = rawCmd.trim();
    let noteText = '';
    const noteMatch = mainPart.match(
      /\s+(?:với\s+)?(?:ghi\s+chú|lời\s+nhắc|lưu\s+ý)(?:\s+là)?\s*[:,-]?\s*(.+)$/i
    );
    if (noteMatch && noteMatch[1]) {
      noteText = capitalizeFirst(
        noteMatch[1].replace(/\s+(?:nha|nhé|ạ|đi|giúp\s+\S+|cho\s+\S+)$/i, '')
      );
      mainPart = mainPart.slice(0, noteMatch.index).trim();
    }

    // Dọn sạch phần đầu câu lệnh, cụm ngày & cụm giờ để lấy Tiêu đề lịch hẹn gọn đẹp
    let titleDraft = normalizeSpokenVietnameseNumbers(mainPart)
      .replace(
        /^(?:hãy\s+|nhờ\s+\S+\s+|giúp\s+\S+\s+)?(?:cài\s+lịch|hẹn\s+lịch|đặt\s+lịch|lên\s+lịch|tạo\s+lịch|thêm\s+vào\s+lịch|thêm\s+lịch|ghi\s+vào\s+lịch|ghi\s+lịch|lưu\s+vào\s+lịch|nhắc\s+lịch|lịch\s+hẹn|nhắc\s+(?:tôi|mình|anh|chị|đại\s+ca)|hẹn)(?:\s+(?:cho\s+(?:tôi|mình|anh|chị|đại\s+ca)|giúp\s+(?:tôi|mình|anh|đại\s+ca)))?\s*/i,
        ''
      )
      .trim();

    if (dateInfo.matchedPhrase) {
      titleDraft = titleDraft.replace(dateInfo.matchedPhrase, ' ');
    }
    titleDraft = titleDraft
      .replace(/\b(?:vào\s+|lúc\s+)?\d{1,2}\s*(?:giờ|h|:)\s*(?:rưỡi|\d{1,2}\s*(?:phút|p)?)?(?:\s*(?:sáng|trưa|chiều|tối|đêm|khuya))?(?:\s+nay|\s+mai)?\b/gi, ' ')
      .replace(/\b(?:hôm\s+nay|ngày\s+mai|ngày\s+mốt|sáng\s+nay|trưa\s+nay|chiều\s+nay|tối\s+nay|sáng\s+mai|chiều\s+mai|tối\s+mai)\b/gi, ' ')
      .replace(/^(?:là|vào|lúc|đi|việc|công\s+việc|nội\s+dung)\s+/i, '')
      .replace(/\s+(?:nha|nhé|ạ|luôn|đi)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    const finalTitle = capitalizeFirst(
      titleDraft || (timeInfo ? `Lịch hẹn lúc ${timeInfo.time24}` : 'Công việc mới trên lịch')
    );
    const tag = inferCalendarTag(`${finalTitle} ${noteText}`);

    // Tính thời gian đếm ngược nếu lịch hẹn rơi vào tương lai trong cùng ngày hôm nay
    let targetTimestamp: number | undefined;
    let exactSeconds: number | undefined;
    const explicitCountdownWords = /\b(đếm\s+ngược|chạy\s+hẹn\s+giờ|báo\s+thức|báo\s+đúng\s+giờ)\b/i.test(cmd);
    let wantsCountdown = false;

    if (timeInfo) {
      const [y, m, d] = dateInfo.dateKey.split('-').map(Number);
      const target = new Date(y, (m || 1) - 1, d || 1, timeInfo.hour24, timeInfo.minute, 0, 0);
      const diffMs = target.getTime() - now.getTime();
      const isToday = dateInfo.dateKey === toDateKey(now);
      if (diffMs > 0 && diffMs <= 24 * 3600 * 1000 && (explicitCountdownWords || (isToday && config.voiceAutoCountdownOnSchedule))) {
        wantsCountdown = true;
        targetTimestamp = target.getTime();
        exactSeconds = Math.max(1, Math.round(diffMs / 1000));
      }
    }

    return {
      kind: 'CALENDAR_ADD',
      task: {
        date: dateInfo.dateKey,
        dateLabel: dateInfo.dateLabel,
        time: timeInfo ? timeInfo.time24 : '',
        title: finalTitle,
        note: noteText,
        tag,
        wantsCountdown,
        targetTimestamp,
        exactSeconds
      }
    };
  }

  // 2.2 CÀI BÁO THỨC ĐỒNG HỒ (VD: "cài báo thức 6h30 sáng", "3 giờ chiều báo tôi")
  const clockAlarm = extractClockTimeFromVoice(cmd);
  if (
    clockAlarm &&
    matchesAny(cmd, ['báo thức', 'báo tôi', 'nhắc tôi', 'cài giờ', 'đặt báo thức', 'hẹn báo thức', 'đánh thức'])
  ) {
    return {
      kind: 'CLOCK_ALARM',
      time24: clockAlarm.time24,
      hour24: clockAlarm.hour24,
      minute: clockAlarm.minute,
      label: clockAlarm.label
    };
  }

  // 2.3 HẸN GIỜ ĐẾM NGƯỢC / POMODORO (VD: "hẹn giờ 25 phút", "đếm ngược 15 phút", "bật pomodoro")
  const durationMins = extractDurationMinutesFromVoice(cmd);
  const hasTimerKeyword = matchesAny(cmd, [
    'hẹn giờ',
    'cài giờ',
    'cài thời gian',
    'đếm ngược',
    'đặt giờ',
    'bấm giờ',
    'pomodoro',
    'momodo',
    'pô mô đô',
    'pomo',
    'phiên tập trung',
    'bắt đầu tập trung'
  ]);

  if (hasTimerKeyword || (durationMins !== null && matchesAny(cmd, ['cài', 'hẹn', 'đặt', 'chạy', 'bật', 'tập trung', 'nghỉ giải lao']))) {
    const minutes = durationMins ?? config.voiceDefaultPomodoroMinutes ?? 25;
    const mode: 'STRICT' | 'RELAXED' | undefined = matchesAny(cmd, ['nghiêm túc', 'strict', 'kỷ luật'])
      ? 'STRICT'
      : matchesAny(cmd, ['thư giãn', 'thoải mái'])
      ? 'RELAXED'
      : undefined;
    return { kind: 'POMODORO_START', minutes, mode };
  }

  return null;
}

// ============================================================================
// ƯU TIÊN SỐ 3: BẬT NHẠC & BẬT THEO BÀI YÊU CẦU
// ============================================================================

/** Trích xuất tên bài hát / ca sĩ / chủ đề nhạc cụ thể khi đại ca yêu cầu "bật bài ...", "bật theo bài ...", "mở nhạc ..." */
export function extractRequestedSongFromVoice(rawCmd: string): string | null {
  const clean = rawCmd.trim();
  const lower = clean.toLowerCase();

  // Không coi là tên bài hát nếu chỉ đang nói tới trang/lịch/pomodoro/cửa hàng
  if (
    matchesAny(lower, [
      'trang nhạc',
      'mục nhạc',
      'cửa hàng',
      'nhiệm vụ',
      'xếp hạng',
      'phòng chung',
      'khu vườn',
      'cài lịch',
      'hẹn lịch',
      'đặt lịch',
      'lịch làm việc',
      'pomodoro',
      'hẹn giờ',
      'báo thức'
    ])
  ) {
    return null;
  }

  const patterns: RegExp[] = [
    // "bật theo bài Lạc Trôi", "mở theo bài hát Nơi Này Có Anh", "phát theo yêu cầu bài ..."
    /(?:bật|mở|phát|nghe|chơi|tìm)\s+(?:nhạc\s+)?theo\s+(?:yêu\s+cầu\s+)?(?:bài\s+hát|bài\s+nhạc|ca\s+khúc|bản\s+nhạc|bài|nhạc)?\s*(.+)/i,
    // "bật bài Lạc Trôi", "mở bài hát ...", "phát ca khúc ...", "cho tôi nghe bài ..."
    /(?:bật|mở|phát|nghe|tìm|chơi|đổi\s+sang|chuyển\s+sang)\s+(?:cho\s+(?:tôi|mình|anh|chị|em|bạn|đại\s*ca|chủ\s*nhân)\s+)?(?:nghe\s+)?(?:bài\s+hát|bài\s+nhạc|bản\s+nhạc|ca\s+khúc|bài)\s+(.+)/i,
    // "bật nhạc Sơn Tùng", "mở nhạc Đen Vâu", "phát nhạc piano mưa"
    /(?:bật|mở|phát|nghe|tìm|chơi)\s+(?:cho\s+(?:tôi|mình|anh|chị|em|bạn|đại\s*ca|chủ\s*nhân)\s+)?(?:nghe\s+)?nhạc\s+(?:của\s+)?(.+)/i,
    // "bài hát Lạc Trôi", "ca khúc Nơi Này Có Anh"
    /^(?:bài\s+hát|bài\s+nhạc|ca\s+khúc)\s+(.+)/i
  ];

  const genericWords = new Set([
    'nền',
    'nhạc nền',
    'web',
    'lại',
    'tiếp',
    'tiếp đi',
    'khác',
    'khác đi',
    'mới',
    'tiếp theo',
    'kế tiếp',
    'sau',
    'trước',
    'cũ',
    'lofi',
    'lo fi',
    'lo-fi',
    'lô phi',
    'lô fi',
    'lâu phai',
    'thư giãn',
    'chill',
    'yêu thích',
    'playlist',
    'play list',
    'lịch sử',
    'đi',
    'lên',
    'lên đi',
    'cho tôi',
    'cho mình',
    'cho đại ca',
    'cho anh'
  ]);

  for (const regex of patterns) {
    const m = clean.match(regex);
    if (m && m[1]) {
      const candidate = m[1]
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
        .replace(
          /\s+(?:nha|nhé|đi|với|ạ|nào|luôn|lên|giúp\s+\S+|giùm\s+\S+|cho\s+(?:tôi|mình|anh|chị|đại\s*ca))$/i,
          ''
        )
        .replace(/[.,!?~]+$/g, '')
        .trim();
      const candLow = candidate.toLowerCase();
      if (candidate.length >= 2 && !genericWords.has(candLow)) {
        return candidate;
      }
    }
  }

  return null;
}

function buildGenreSearchQuery(favGenre?: string): string {
  const g = (favGenre || '').toLowerCase();
  if (g.includes('piano')) return 'nhạc piano acoustic thư giãn học bài';
  if (g.includes('rain') || g.includes('ambient')) return 'tiếng mưa rơi lofi ambient thư giãn';
  if (g.includes('synthwave')) return 'synthwave chill focus music';
  if (g.includes('jazz')) return 'jazz cafe cozy relax music';
  return 'nhạc lofi chill học bài';
}

export function parseMusicVoiceIntent(
  rawCmd: string,
  config: PetAddressingConfig
): ParsedMusicIntent | null {
  const cmd = rawCmd.toLowerCase().replace(/[.,!?~]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cmd) return null;

  // 3.1 Tắt nhạc / Dừng phát
  if (
    matchesAny(cmd, [
      'tắt nhạc',
      'tắc nhạc',
      'dừng nhạc',
      'ngừng nhạc',
      'ngưng nhạc',
      'tắt bài',
      'dừng bài',
      'tắt bài hát',
      'dừng bài hát',
      'dừng phát',
      'ngừng phát',
      'tắt youtube',
      'dẹp nhạc',
      'kêu tắt nhạc',
      'bảo tắt nhạc'
    ]) ||
    /\b(?:tắt|dừng|ngừng|ngưng|hủy)\s+(?:phát\s+)?(?:nhạc|bài\s+hát|bài|loa|youtube)\b/i.test(cmd)
  ) {
    return { kind: 'STOP_MUSIC' };
  }

  // 3.2 Lưu yêu thích / Mở Playlist Yêu Thích / Lịch sử nghe / Bài trước / Bài tiếp
  if (
    matchesAny(cmd, [
      'thêm vào yêu thích',
      'lưu vào yêu thích',
      'thêm vào playlist',
      'lưu vào playlist',
      'thả tim bài',
      'yêu thích bài này',
      'thích bài này'
    ])
  ) {
    return { kind: 'ADD_FAVORITE' };
  }

  if (
    matchesAny(cmd, [
      'playlist yêu thích',
      'play list yêu thích',
      'danh sách yêu thích',
      'nhạc yêu thích',
      'bài yêu thích',
      'bài hát yêu thích',
      'phát yêu thích',
      'mở yêu thích',
      'bật yêu thích',
      'phát playlist',
      'mở playlist',
      'bật playlist'
    ])
  ) {
    return { kind: 'PLAY_FAVORITES' };
  }

  if (
    matchesAny(cmd, [
      'lịch sử xem',
      'lịch sử nghe',
      'lịch sử nhạc',
      'phát lịch sử',
      'mở lịch sử nhạc',
      'bài vừa nghe',
      'bài đã xem'
    ])
  ) {
    return { kind: 'PLAY_HISTORY' };
  }

  if (matchesAny(cmd, ['bài trước', 'quay lại bài trước', 'lùi bài', 'nghe lại bài trước'])) {
    return { kind: 'PREV_TRACK' };
  }

  if (
    matchesAny(cmd, [
      'đổi bài khác',
      'đổi bài',
      'mở bài khác',
      'bật bài khác',
      'phát bài khác',
      'nghe bài khác',
      'chuyển bài',
      'qua bài',
      'bài tiếp theo',
      'bài kế tiếp',
      'next bài',
      'đổi nhạc khác'
    ])
  ) {
    return { kind: 'NEXT_TRACK' };
  }

  // 3.3 BẬT THEO BÀI YÊU CẦU (Kiểm tra TRƯỚC lệnh bật nhạc chung để không bao giờ bị nuốt mất tên bài!)
  if (config.voiceCustomSongAutoPlay) {
    const requestedSong = extractRequestedSongFromVoice(rawCmd);
    if (requestedSong) {
      return { kind: 'PLAY_SONG', songQuery: requestedSong };
    }
  }

  // 3.4 Bật nhạc nền Web tường minh
  if (matchesAny(cmd, ['bật nhạc nền', 'mở nhạc nền', 'phát nhạc nền', 'bật lại nhạc nền'])) {
    return { kind: 'RESUME_BGM' };
  }

  // 3.5 Bật nhạc Lofi tường minh
  if (matchesAny(cmd, ['bật nhạc lofi', 'mở nhạc lofi', 'phát nhạc lofi', 'nghe nhạc lofi', 'nhạc lofi', 'lô phi', 'lo fi'])) {
    return {
      kind: 'PLAY_DEFAULT',
      query: buildGenreSearchQuery(config.voiceFavMusicGenre),
      label: `Nhạc ${config.voiceFavMusicGenre || 'Lofi'}`
    };
  }

  // 3.6 Bật nhạc chung ("bật nhạc", "mở nhạc", "phát nhạc", "nghe nhạc", "tiếp tục nhạc") -> chạy theo Setting Mục 3
  if (
    matchesAny(cmd, [
      'bật nhạc',
      'mở nhạc',
      'phát nhạc',
      'nghe nhạc',
      'bật lại nhạc',
      'mở lại nhạc',
      'tiếp tục nhạc',
      'tiếp tục phát',
      'kêu bật nhạc',
      'bảo bật nhạc'
    ])
  ) {
    if (config.voiceDefaultMusicMode === 'WEB_BGM') {
      return { kind: 'RESUME_BGM' };
    }
    if (config.voiceDefaultMusicMode === 'FAVORITES') {
      return { kind: 'PLAY_FAVORITES' };
    }
    return {
      kind: 'PLAY_DEFAULT',
      query: buildGenreSearchQuery(config.voiceFavMusicGenre),
      label: `Nhạc ${config.voiceFavMusicGenre || 'Lofi'}`
    };
  }

  return null;
}
