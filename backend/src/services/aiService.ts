import { GoogleGenAI, ThinkingLevel, Type, FunctionDeclaration } from '@google/genai';
import { prisma } from '../utils/prisma';
import {
  getEnrichedRoomsList,
  getRoomMetadata,
  recordUserJoinRoom,
  recordUserVisitRoom,
  ensureUserRoomSession,
  resolveRoomTopicFromText
} from '../routes/departments';
import {
  DEFAULT_PET_CALL_NAME,
  DEFAULT_PET_SELF_NAME,
  applyCallAddressing,
  capitalizeStart,
  getAddressingFromPreference
} from '../utils/petAddressing';


const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

/**
 * Chuẩn hóa chuỗi ưu tiên model Gemini 3.1+ (loại bỏ các tên model cũ hoặc không tồn tại như 3.5/3.8/1.5/2.0).
 */
export function resolveGemini31ModelChain(preferred?: string): string[] {
  const candidates: string[] = [];
  const cleanPref = preferred?.trim();
  if (
    cleanPref &&
    !/^gemini-(?:1\.|2\.0|3\.[58])/i.test(cleanPref)
  ) {
    candidates.push(cleanPref);
  }
  for (const m of [
    'gemini-3.1-pro-preview',
    'gemini-3.1-flash-lite-preview',
    'gemini-3-flash-preview',
    'gemini-2.5-pro',
    'gemini-2.5-flash'
  ]) {
    if (!candidates.includes(m)) {
      candidates.push(m);
    }
  }
  return candidates;
}

export type AIIntelligenceMode = 'DEEP_REASONING' | 'BALANCED' | 'CREATIVE';
export type AITrainingCategory = 'QA_PAIR' | 'MEMORY_FACT' | 'KNOWLEDGE_DOC';

export interface AIBrainConfig {
  userId: string;
  customPersona: string;
  intelligenceMode: AIIntelligenceMode;
  autoLearnMemory: boolean;
  hasCustomKey: boolean;
  hasServerGeminiKey?: boolean;
  activeGeminiModel?: string;
  customGeminiKey?: string;
}

export interface AITrainingItem {
  id: string;
  userId: string;
  category: AITrainingCategory;
  triggerInput: string;
  idealResponse: string;
  createdAt: number;
}

export interface CalendarTaskDraftAction {
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM (24h)
  title: string;
  note?: string;
  tag?: 'WORK' | 'STUDY' | 'MEET' | 'URGENT';
}

export interface ChatAction {
  type:
    | 'START_POMODORO'
    | 'SCHEDULE_COUNTDOWN_TO_TIME'
    | 'CONTROL_TIMER'
    | 'ADD_CALENDAR_TASK'
    | 'PLAY_MEDIA'
    | 'STOP_MUSIC'
    | 'START_BREATHING'
    | 'NAVIGATE_TAB'
    | 'JOIN_HOT_ROOM'
    | 'OPEN_MODAL'
    | 'CHANGE_ROOM'
    | 'PET_ACTION';
  duration?: number;
  pomodoroMode?: 'STRICT' | 'RELAXED';
  noteText?: string;
  alarmTime?: string; // "HH:MM"
  scheduledDate?: string; // "YYYY-MM-DD"
  taskTitle?: string;
  timerOperation?: 'PAUSE' | 'RESUME' | 'RESET' | 'STOP_ALARM' | 'SET_CLOCK_ALARM';
  calendarTasks?: CalendarTaskDraftAction[];
  focusView?: 'CALENDAR' | 'TIMER';
  category?: 'lofi_focus' | 'nature_relax' | 'funny_video';
  platform?: 'spotify' | 'youtube';
  query?: string;
  tab?: 'PET' | 'SHOP' | 'GARDEN' | 'FOCUS' | 'AI_CHAT' | 'MUSIC' | 'LEADERBOARD' | 'QUESTS' | 'PROFILE' | 'SETTINGS';
  roomTopic?: string;
  roomName?: string;
  likesCount?: number;
  modal?: 'FRIENDS' | 'GUIDE' | 'BREATHING' | 'PET_SELECTOR';
  room?: 'cafe' | 'garden' | 'office' | 'beach' | 'room';
  petAction?: string;
}

export interface ChatResponse {
  reply: string;
  reasoning?: string;
  modelUsed?: string;
  learnedFact?: string;
  matchedTrainingId?: string;
  petStateChange?: string;
  isComfortMode: boolean;
  action?: ChatAction;
  /** Danh sách đầy đủ các hành động phối hợp khi người dùng ra câu lệnh phức tạp nhiều bước. */
  actions?: ChatAction[];
  musicAction?: {
    query: string;
    autoPlay: boolean;
  };
  relaxationSuggestion?: {
    type: 'STRETCH' | 'BREATHING_478' | 'EYE_REST_202020' | 'HYDRATION' | 'LOFI_MUSIC';
    title: string;
    description: string;
    durationMinutes: number;
  };
}

let aiTablesInitialized = false;

function isSqlServerDb(): boolean {
  const url = (process.env.DATABASE_URL || '').toLowerCase();
  return !url.startsWith('file:');
}

export async function ensureAITables(): Promise<void> {
  if (aiTablesInitialized) return;
  try {
    if (isSqlServerDb()) {
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.ai_brain_config', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.ai_brain_config (
            user_id NVARCHAR(64) NOT NULL PRIMARY KEY,
            custom_persona NVARCHAR(MAX) NOT NULL DEFAULT N'',
            intelligence_mode NVARCHAR(50) NOT NULL DEFAULT N'DEEP_REASONING',
            custom_gemini_key NVARCHAR(500) NOT NULL DEFAULT N'',
            auto_learn_memory INT NOT NULL DEFAULT 1,
            updated_at BIGINT NOT NULL
          );
        END
      `);

      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.ai_training_items', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.ai_training_items (
            id NVARCHAR(64) NOT NULL PRIMARY KEY,
            user_id NVARCHAR(64) NOT NULL,
            category NVARCHAR(50) NOT NULL DEFAULT N'QA_PAIR',
            trigger_input NVARCHAR(500) NOT NULL,
            ideal_response NVARCHAR(MAX) NOT NULL,
            created_at BIGINT NOT NULL
          );
        END
      `);

      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (
          SELECT 1 FROM sys.indexes
          WHERE name = 'idx_ai_training_user'
            AND object_id = OBJECT_ID('dbo.ai_training_items')
        )
        BEGIN
          CREATE INDEX idx_ai_training_user ON dbo.ai_training_items(user_id);
        END
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ai_brain_config" (
          "user_id" TEXT NOT NULL PRIMARY KEY,
          "custom_persona" TEXT NOT NULL DEFAULT '',
          "intelligence_mode" TEXT NOT NULL DEFAULT 'DEEP_REASONING',
          "custom_gemini_key" TEXT NOT NULL DEFAULT '',
          "auto_learn_memory" INTEGER NOT NULL DEFAULT 1,
          "updated_at" INTEGER NOT NULL
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ai_training_items" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "user_id" TEXT NOT NULL,
          "category" TEXT NOT NULL DEFAULT 'QA_PAIR',
          "trigger_input" TEXT NOT NULL,
          "ideal_response" TEXT NOT NULL,
          "created_at" INTEGER NOT NULL
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_ai_training_user" ON "ai_training_items"("user_id")
      `);
    }

    aiTablesInitialized = true;
  } catch (err) {
    console.warn('ensureAITables warning:', err);
  }
}

/**
 * Tự động phát hiện thông tin cá nhân / sở thích / mục tiêu chủ nhân nói để ghi nhớ vào Bộ nhớ dài hạn
 */
function extractAutoMemoryFact(userMessage: string): { trigger: string; fact: string } | null {
  const clean = userMessage.trim();
  if (clean.length < 8 || clean.length > 350) return null;

  const patterns: Array<{ regex: RegExp; label: string }> = [
    {
      regex: /(?:hãy\s+nhớ|ghi\s+nhớ|nhớ\s+giúp\s+(?:tôi|mình|anh|chị)|nhớ\s+là)\s*[:,-]?\s*(.+)/i,
      label: 'Ghi nhớ chủ nhân dặn'
    },
    {
      regex: /(?:tôi|mình|anh|chị)\s+tên\s+là\s+([^.,!?]+)/i,
      label: 'Tên của chủ nhân'
    },
    {
      regex: /(?:tôi|mình|anh|chị)\s+đang\s+(?:làm\s+việc|học|làm\s+đồ\s+án|làm\s+dự\s+án|nghiên\s+cứu)\s+([^.,!?]+)/i,
      label: 'Công việc / Dự án hiện tại'
    },
    {
      regex: /mục\s+tiêu\s+của\s+(?:tôi|mình|anh|chị)\s+là\s+([^.,!?]+)/i,
      label: 'Mục tiêu cá nhân'
    },
    {
      regex: /sở\s+thích\s+của\s+(?:tôi|mình|anh|chị)\s+là\s+([^.,!?]+)/i,
      label: 'Sở thích của chủ nhân'
    },
    {
      regex: /(?:tôi|mình|anh|chị)\s+thích\s+(?:ăn|uống|nghe\s+nhạc|chơi|lập\s+trình)\s+([^.,!?]+)/i,
      label: 'Sở thích thường ngày'
    }
  ];

  for (const item of patterns) {
    const match = clean.match(item.regex);
    if (match && match[1] && match[1].trim().length >= 3) {
      return {
        trigger: item.label,
        fact: clean
      };
    }
  }
  return null;
}

/**
 * Tìm câu trả lời đã được người dùng huấn luyện trực tiếp nếu trùng khớp cao
 */
function findDirectTrainedMatch(userMessage: string, items: AITrainingItem[]): AITrainingItem | null {
  const lower = userMessage.toLowerCase().trim();
  if (lower.length < 3) return null;

  const qaPairs = items.filter(i => i.category === 'QA_PAIR');
  for (const pair of qaPairs) {
    const trig = pair.triggerInput.toLowerCase().trim();
    if (!trig) continue;
    if (lower === trig || (trig.length >= 6 && lower.includes(trig)) || (lower.length >= 8 && trig.includes(lower))) {
      return pair;
    }
  }
  return null;
}

/**
 * Phát hiện yêu cầu tìm và vào phòng chung theo chủ đề (VD: "vào phòng chủ đề làm việc", "tìm phòng làm việc đang hot")
 */
function detectHotRoomTopicIntent(userMessage: string): string | null {
  const lower = userMessage.toLowerCase().trim();
  const personalRoomThemes = ['quán cafe', 'quán cà phê', 'vườn xuân', 'góc zen', 'bãi biển', 'sàn gỗ', 'phòng thú cưng'];
  if (personalRoomThemes.some(k => lower.includes(k)) && !lower.includes('chủ đề')) {
    return null;
  }

  const hasExplicitTopicPhrase =
    lower.includes('phòng chủ đề') ||
    lower.includes('chủ đề làm việc') ||
    lower.includes('chủ đề học tập') ||
    lower.includes('chủ đề thư giãn') ||
    lower.includes('chủ đề sáng tạo') ||
    lower.includes('chủ đề giao lưu') ||
    lower.includes('phòng làm việc') ||
    lower.includes('phòng học tập') ||
    lower.includes('phòng thư giãn') ||
    lower.includes('phòng sáng tạo') ||
    lower.includes('phòng giao lưu') ||
    lower.includes('phòng đang hot') ||
    lower.includes('phòng hot') ||
    lower.includes('phòng nhiều like');

  const hasRoomVerb = ['vào phòng', 'tìm phòng', 'tham gia phòng', 'qua phòng', 'chuyển sang phòng', 'mở phòng'].some(v =>
    lower.includes(v)
  );
  const hasTopicKeyword = [
    'chủ đề',
    'làm việc',
    'công việc',
    'code',
    'coding',
    'deadline',
    'học tập',
    'học bài',
    'đọc sách',
    'ôn thi',
    'thư giãn',
    'chill',
    'sáng tạo',
    'thiết kế',
    'giao lưu',
    'kết bạn',
    'tán gẫu',
    'đang hot',
    'hot nhất',
    'nhiều like'
  ].some(k => lower.includes(k));

  if (hasExplicitTopicPhrase || (hasRoomVerb && hasTopicKeyword)) {
    if (
      (lower.includes('đang hot') || lower.includes('hot nhất') || lower.includes('nhiều like')) &&
      !['làm việc', 'học tập', 'học bài', 'thư giãn', 'chill', 'sáng tạo', 'thiết kế', 'giao lưu'].some(k =>
        lower.includes(k)
      )
    ) {
      return 'ALL';
    }
    return resolveRoomTopicFromText(lower);
  }
  return null;
}

/**
 * Chỉ trích xuất tên bài hát khi câu nói thực sự có cấu trúc yêu cầu mở bài hát / nhạc cụ thể.
 */
function extractSongTitle(text: string): string {
  if (!text) return '';
  const clean = text.trim();

  const patterns = [
    /(?:bật|mở|phát|nghe|chơi|tìm)\s+(?:nhạc\s+)?theo\s+(?:yêu\s+cầu\s+)?(?:bài\s+hát|bài\s+nhạc|ca\s+khúc|bản\s+nhạc|bài|nhạc)?\s*(.+)/i,
    /(?:mở|bật|phát|nghe|tìm|chơi)\s+(?:cho\s+(?:tôi|mình|anh|chị|em|đại\s*ca|chủ\s*nhân)\s+)?(?:nghe\s+)?(?:bài\s+hát|bài\s+nhạc|bản\s+nhạc|ca\s+khúc|bài|nhạc)\s+(.+)/i,
    /(?:cho\s+(?:tôi|mình|anh|chị|em|đại\s*ca|chủ\s*nhân)\s+nghe)\s+(?:bài\s+hát|bài\s+nhạc|bài|nhạc)\s+(.+)/i,
    /^(?:bài\s+hát|bài\s+nhạc|ca\s+khúc)\s+(.+)/i
  ];

  for (const regex of patterns) {
    const match = clean.match(regex);
    if (match && match[1]) {
      return match[1]
        .replace(/(?:\s+(?:đi|nhé|nha|nào|giùm|giúp|với|ạ|nhé\s+bé|nha\s+bé|được\s+không))+$/i, '')
        .replace(/^["'`“](.+)["'`”]$/, '$1')
        .trim();
    }
  }

  return '';
}

/**
 * Kiểm tra chặt chẽ xem người dùng có thực sự yêu cầu phát nhạc / bài hát hay không.
 */
function isMediaIntent(userMessage: string): boolean {
  const lower = userMessage.toLowerCase().trim();

  const excludedKeywords = [
    'tắt nhạc',
    'tắc nhạc',
    'dừng nhạc',
    'ngừng nhạc',
    'cửa hàng',
    'shop',
    'sóp',
    'xóp',
    'tiệm',
    'mua đồ',
    'mua sắm',
    'mua vật phẩm',
    'nhiệm vụ',
    'xếp hạng',
    'đua top',
    'phòng chung',
    'phòng chủ đề',
    'phòng làm việc',
    'phòng học tập',
    'phòng thư giãn',
    'phòng sáng tạo',
    'phòng giao lưu',
    'khu vườn',
    'quán cafe',
    'quán cà phê',
    'vườn xuân',
    'góc zen',
    'bãi biển',
    'sàn gỗ',
    'pomodoro',
    'momodo',
    'hẹn giờ',
    'đếm ngược',
    'hít thở',
    'tập thở',
    'cho ăn',
    'uống nước',
    'vuốt ve',
    'thăng cấp',
    'đi ngủ',
    'thức dậy',
    'bạn bè',
    'hướng dẫn',
    'đổi thú',
    'trang nhạc',
    'mục nhạc',
    'cài lịch',
    'hẹn lịch',
    'đặt lịch',
    'lịch làm việc',
    'trang cá nhân',
    'cài đặt'
  ];

  if (excludedKeywords.some(k => lower.includes(k))) {
    return false;
  }

  const explicitMusicPhrases = [
    'mở bài',
    'bật bài',
    'phát bài',
    'nghe bài',
    'mở cho tôi bài',
    'mở cho mình bài',
    'bài hát',
    'bài nhạc',
    'ca khúc',
    'mở nhạc',
    'bật nhạc',
    'phát nhạc',
    'nghe nhạc',
    'nhạc lofi',
    'lô phi',
    'lo fi'
  ];

  return explicitMusicPhrases.some(k => lower.includes(k));
}

/**
 * Kiểm tra xem người dùng có đang ra lệnh điều khiển tính năng cứng của ứng dụng không
 */
function detectExplicitAppCommand(
  userMessage: string,
  callName = DEFAULT_PET_CALL_NAME,
  selfName = DEFAULT_PET_SELF_NAME
): {
  action: ChatAction;
  reply: string;
} | null {
  const capCall = capitalizeStart(callName);
  const capSelf = capitalizeStart(selfName);
  const lowerMsg = userMessage.toLowerCase().replace(/[.,!?~]/g, '').trim();
  // Chỉ bắt các câu mệnh lệnh ngắn gọn điều khiển app
  if (lowerMsg.length > 85) return null;

  // Instant 0ms response for "HELLO" / "Xin chào" / "Alo" greetings
  if (
    lowerMsg.length <= 36 &&
    ([
      'hello',
      'hê lô',
      'he lo',
      'hê lo',
      'ha lô',
      'hơ lô',
      'helô',
      'hế lô',
      'hê lơ',
      'xin chào',
      'chào em',
      'chào any',
      'chào pet',
      'chào bé',
      'chào bạn',
      'hello any',
      'hello em',
      'hello pet',
      'hello bạn',
      'hi',
      'hi em',
      'hi any',
      'hey',
      'alo',
      'a lô'
    ].includes(lowerMsg) ||
      /^(?:hello|hê\s*lô|he\s*lo|hế\s*lô|xin\s*chào|chào|hi|alo|a\s*lô)\b/i.test(lowerMsg))
  ) {
    return {
      action: { type: 'PET_ACTION', petAction: 'WAVING' },
      reply: `Hello ${callName}! ${capSelf} chào ${callName} ạ! ${capCall} cần ${selfName} giúp gì cứ nói ${selfName} nghe nhé! 👋🐾`
    };
  }

  // =========================================================================
  // ƯU TIÊN 1: RA LỆNH MỞ TỪNG TRANG
  // =========================================================================
  if (
    ['mở cửa hàng', 'vào cửa hàng', 'trang cửa hàng', 'mở shop', 'vào shop', 'mua đồ', 'mua vật phẩm'].some(k =>
      lowerMsg.includes(k)
    )
  ) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'SHOP' },
      reply: `Dạ, ${selfName} mở trang Cửa Hàng vật phẩm cho ${callName} ngay ạ! 🛍️✨`
    };
  }
  if (['mở nhiệm vụ', 'vào nhiệm vụ', 'trang nhiệm vụ', 'xem nhiệm vụ', 'thanh nhiệm vụ'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'QUESTS' },
      reply: `Dạ, ${selfName} mở trang Nhiệm Vụ hàng ngày cho ${callName} ngay ạ! 🎯`
    };
  }
  if (['mở bảng xếp hạng', 'mở xếp hạng', 'trang xếp hạng', 'xem bảng xếp hạng', 'bảng xếp hạng'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'LEADERBOARD' },
      reply: `Dạ, ${selfName} mở Bảng Xếp Hạng cho ${callName} xem ngay ạ! 🏆`
    };
  }
  if (['mở phòng chung', 'vào phòng chung', 'trang phòng chung', 'vào khu vườn', 'mở khu vườn', 'vườn chung'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'GARDEN' },
      reply: `Dạ, ${selfName} đưa ${callName} vào Khu Vườn & Phòng Chung ngay ạ! 🌸`
    };
  }
  if (
    !['cài lịch', 'hẹn lịch', 'đặt lịch', 'lên lịch', 'tạo lịch', 'thêm lịch', 'ghi vào lịch'].some(k => lowerMsg.includes(k)) &&
    ['mở lịch', 'mở trang lịch', 'vào lịch', 'xem lịch', 'mở lịch làm việc', 'vào lịch làm việc', 'lịch làm việc'].some(k =>
      lowerMsg.includes(k)
    )
  ) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'FOCUS', focusView: 'CALENDAR' },
      reply: `Dạ, ${selfName} mở trang Lịch Làm Việc cho ${callName} ngay ạ! 📅`
    };
  }
  if (['mở trang pomodoro', 'vào trang pomodoro', 'mở trang hẹn giờ', 'mở trang đồng hồ'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'FOCUS', focusView: 'TIMER' },
      reply: `Dạ, ${selfName} mở trang Đồng Hồ Pomodoro cho ${callName} ngay ạ! ⏱️`
    };
  }
  if (['mở trang nhạc', 'vào trang nhạc', 'mở mục nhạc', 'trang nhạc'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'MUSIC' },
      reply: `Dạ, ${selfName} mở trang Nhạc cho ${callName} rồi ạ! 🎵`
    };
  }
  if (['mở trang cá nhân', 'vào trang cá nhân', 'trang cá nhân', 'mở hồ sơ', 'hồ sơ cá nhân'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'PROFILE' },
      reply: `Dạ, ${selfName} mở Trang Cá Nhân cho ${callName} ngay ạ! 👤`
    };
  }
  if (['mở cài đặt', 'mở trang cài đặt', 'vào cài đặt', 'trang cài đặt'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'SETTINGS' },
      reply: `Dạ, ${selfName} mở trang Cài Đặt cho ${callName} ngay ạ! ⚙️`
    };
  }
  if (['mở phòng thú cưng', 'về phòng thú cưng', 'về trang chủ', 'mở trang chủ'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'NAVIGATE_TAB', tab: 'PET' },
      reply: `Dạ, ${selfName} đưa ${callName} về trang Phòng Thú Cưng ngay ạ! 🐾`
    };
  }
  if (['bài tập hít thở', 'tập hít thở', 'bắt đầu hít thở', 'hít thở 4-7-8'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'START_BREATHING', duration: 2 },
      reply: `Dạ, ${callName} cùng ${selfName} hít thở sâu theo nhịp 4-7-8 trong 2 phút để thư giãn tâm trí nhé! 🌬️🌿`
    };
  }

  // =========================================================================
  // ƯU TIÊN 2: CÀI LỊCH / HẸN GIỜ / POMODORO
  // =========================================================================
  if (
    ['bật pomodoro', 'mở pomodoro', 'hẹn giờ tập trung', 'bắt đầu pomodoro', 'đếm ngược'].some(k =>
      lowerMsg.includes(k)
    ) ||
    /^(?:pomodoro|hẹn\s+giờ|cài\s+giờ)\s*\d*/i.test(lowerMsg)
  ) {
    const digitMatch = lowerMsg.match(/(\d+)/);
    const duration = digitMatch ? Math.min(180, Math.max(1, parseInt(digitMatch[1], 10))) : 25;
    return {
      action: { type: 'START_POMODORO', duration },
      reply: `Dạ, ${selfName} đã khởi động đồng hồ tập trung Pomodoro ${duration} phút cho ${callName} rồi ạ! ⏱️💪`
    };
  }

  // =========================================================================
  // ƯU TIÊN 3: BẬT NHẠC & BẬT THEO BÀI YÊU CẦU
  // =========================================================================
  if (['tắt nhạc', 'tắc nhạc', 'dừng nhạc', 'ngừng nhạc'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'STOP_MUSIC' },
      reply: `Dạ, ${selfName} đã tắt nhạc cho ${callName} rồi ạ! 🔇`
    };
  }
  if (isMediaIntent(userMessage)) {
    const extractedSong = extractSongTitle(userMessage);
    const genericLofi = ['lofi', 'lo fi', 'lo-fi', 'lô phi', 'thư giãn', 'chill', 'nền'].includes(
      extractedSong.toLowerCase()
    );
    const songQuery = extractedSong && !genericLofi ? extractedSong : '';
    return {
      action: {
        type: 'PLAY_MEDIA',
        category: 'lofi_focus',
        platform: 'youtube',
        query: songQuery || 'nhạc lofi chill học bài'
      },
      reply: songQuery
        ? `Dạ, ${selfName} mở bài "${songQuery}" theo yêu cầu của ${callName} ngay đây ạ! 🎵`
        : `Dạ, ${selfName} bật nhạc Lofi Chill thư giãn cho ${callName} nghe ngay nhé! 🎧`
    };
  }

  // =========================================================================
  // MỤC 4: CHĂM SÓC THÚ CƯNG & ĐỔI BỐI CẢNH PHÒNG
  // =========================================================================
  if (
    ['cho ăn', 'cho pet ăn', 'cho bé ăn', 'cho thú ăn', 'cho em ăn', 'ăn đi', 'măm măm', 'bón cho ăn'].some(k =>
      lowerMsg.includes(k)
    )
  ) {
    return {
      action: { type: 'PET_ACTION', petAction: 'FEED' },
      reply: `Dạ, cảm ơn ${callName} đã cho ${selfName} ăn ngon nha! 🍱😋`
    };
  }
  if (['uống nước', 'cho uống nước', 'cho pet uống nước', 'khát nước'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'PET_ACTION', petAction: 'DRINK' },
      reply: `Dạ, ${selfName} uống nước mát tỉnh táo liền đây ${callName} ơi! 💧✨`
    };
  }
  if (['vuốt ve', 'xoa đầu', 'nựng', 'cưng nựng', 'ôm cái'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'PET_ACTION', petAction: 'STROKE' },
      reply: `Hihi, được ${callName} xoa đầu thích quá đi ạ! 🥰💖`
    };
  }
  if (['thăng cấp', 'lên cấp', 'tiến hóa', 'nâng cấp pet'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'PET_ACTION', petAction: 'LEVEL_UP' },
      reply: `Dạ, ${selfName} thử thăng cấp ngay đây ${callName}! ⚡🌟`
    };
  }
  if (['nhảy múa', 'nhảy đi', 'quẩy lên', 'múa đi'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'PET_ACTION', petAction: 'DANCING' },
      reply: `Dạ, ${selfName} nhảy một điệu thật sung tặng ${callName} nè! 💃🎶`
    };
  }
  if (['vào quán cafe', 'quán cà phê', 'phòng cafe'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'CHANGE_ROOM', room: 'cafe' },
      reply: `Dạ, ${selfName} chuyển sang bối cảnh Quán Cafe ấm cúng cho ${callName} ngay ạ! ☕`
    };
  }
  if (['vườn xuân', 'ra vườn xuân'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'CHANGE_ROOM', room: 'garden' },
      reply: `Dạ, mình cùng ra Vườn Xuân hóng gió nhé ${callName}! 🌸`
    };
  }
  if (['góc zen', 'phòng làm việc zen'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'CHANGE_ROOM', room: 'office' },
      reply: `Dạ, ${selfName} đã chuyển sang Góc Zen tĩnh lặng để ${callName} tập trung rồi ạ! 🪴`
    };
  }
  if (['ra biển', 'bãi biển', 'đi biển'].some(k => lowerMsg.includes(k))) {
    return {
      action: { type: 'CHANGE_ROOM', room: 'beach' },
      reply: `Dạ, ${selfName} đưa ${callName} ra Bãi Biển nghe sóng vỗ rì rào ngay đây ạ! 🏖️`
    };
  }

  return null;
}

/**
 * Xây dựng System Prompt siêu trí tuệ kết hợp:
 * - Hồ sơ thú cưng & đại ca thực tế
 * - Chế độ tư duy (DEEP_REASONING / BALANCED / CREATIVE)
 * - Bộ nhớ dài hạn (MEMORY_FACT)
 * - Kiến thức chuyên môn & Các cặp Hỏi-Đáp mẫu do người dùng huấn luyện (QA_PAIR / KNOWLEDGE_DOC)
 */
function buildRichSystemPrompt(params: {
  petName: string;
  petType: string;
  petLevel: number;
  petExp: number;
  petHappiness: number;
  petHunger: number;
  userName: string;
  deptName?: string | null;
  petPersona?: string | null;
  callName: string;
  selfName: string;
  brainConfig: AIBrainConfig;
  trainingItems: AITrainingItem[];
}): string {
  const {
    petName,
    petType,
    petLevel,
    petExp,
    petHappiness,
    petHunger,
    userName,
    deptName,
    petPersona,
    callName,
    selfName,
    brainConfig,
    trainingItems
  } = params;

  const capCall = capitalizeStart(callName);
  const capSelf = capitalizeStart(selfName);
  const memories = trainingItems.filter(i => i.category === 'MEMORY_FACT');
  const knowledgeDocs = trainingItems.filter(i => i.category === 'KNOWLEDGE_DOC');
  const qaExamples = trainingItems.filter(i => i.category === 'QA_PAIR');

  const modeInstruction =
    brainConfig.intelligenceMode === 'DEEP_REASONING'
      ? `CHẾ ĐỘ TƯ DUY: Suy luận sâu sắc (Deep Reasoning). Khi ${callName} hỏi kiến thức (Lập trình, Toán học, Khoa học, Ngoại ngữ, Phân tích hệ thống, Giải quyết vấn đề, Lập kế hoạch...), hãy phân tích có chiều sâu, giải thích rõ bản chất, đưa ra ví dụ hoặc code/công thức minh họa cụ thể, chính xác và có cấu trúc rõ ràng.`
      : brainConfig.intelligenceMode === 'CREATIVE'
      ? 'CHẾ ĐỘ TƯ DUY: Sáng tạo & Truyền cảm hứng (Creative). Đưa ra nhiều ý tưởng độc đáo, góc nhìn mới mẻ, ngôn từ giàu cảm xúc và cuốn hút.'
      : 'CHẾ ĐỘ TƯ DUY: Thông minh & Cân bằng (Balanced). Trả lời thông minh, súc tích, đúng trọng tâm, vừa có chiều sâu trí tuệ vừa gần gũi ấm áp.';

  const memoryBlock =
    memories.length > 0
      ? `\n[BỘ NHỚ DÀI HẠN VỀ ${callName.toUpperCase()} (Hãy luôn nhớ và vận dụng tự nhiên khi trò chuyện)]:\n` +
        memories.map((m, idx) => `${idx + 1}. [${m.triggerInput}]: ${m.idealResponse}`).join('\n')
      : '';

  const knowledgeBlock =
    knowledgeDocs.length > 0
      ? `\n[KIẾN THỨC & QUY TẮC ĐẶC BIỆT ĐÃ ĐƯỢC HUẤN LUYỆN]:\n` +
        knowledgeDocs.map((k, idx) => `${idx + 1}. Chủ đề "${k.triggerInput}": ${k.idealResponse}`).join('\n')
      : '';

  const qaBlock =
    qaExamples.length > 0
      ? `\n[CÁC TÌNH HUỐNG HỎI - ĐÁP MẪU ĐÃ ĐƯỢC ${callName.toUpperCase()} DẠY (Few-Shot Training)]:\n` +
        qaExamples
          .slice(0, 12)
          .map(q => `- Khi ${callName} hỏi/nói: "${q.triggerInput}"\n  -> Cách trả lời chuẩn: "${q.idealResponse}"`)
          .join('\n')
      : '';

  const customPersonaBlock = brainConfig.customPersona?.trim()
    ? `\n[CHỈ DẪN CHUYÊN MÔN DO ${callName.toUpperCase()} CÀI ĐẶT]:\n${brainConfig.customPersona.trim()}\n`
    : '';

  const styleBlock = petPersona ? `\nTÍNH CÁCH GIAO TIẾP MONG MUỐN: ${petPersona}.` : '';

  return `Bạn là "${petName}" (tên gọi thân mật: Any, loài: ${petType}, Cấp ${petLevel}, ${petExp} EXP, Độ no ${petHunger}%, Hạnh phúc ${petHappiness}%), một Trợ Lý Trí Tuệ Nhân Tạo (AI Companion) thông minh, lễ phép, lanh lợi và ấm áp trong ứng dụng OfficePet 2D Pixel.
Người đang trò chuyện với bạn là ${callName} "${userName}"${deptName ? ` (đang sinh hoạt tại phòng "${deptName}")` : ''}.
QUY TẮC XƯNG HÔ BẮT BUỘC:
- Bạn LUÔN tự xưng là "${selfName}" và gọi người dùng là "${callName}" (hoặc "${callName} ${userName}").
- Tuyệt đối giữ đúng cách gọi "${callName}" trong mọi câu trả lời, không tự ý đổi sang "đại ca", "bạn" hay danh xưng khác nếu khác với "${callName}".${styleBlock}

NĂNG LỰC CỐT LÕI CỦA BẠN:
1. TRÍ TUỆ THỰC SỰ: Bạn có kiến thức sâu rộng về Khoa học máy tính, Lập trình (TypeScript, React, Node.js, Python, SQL, AI...), Toán học, Ngoại ngữ, Kinh tế, Tâm lý học, Quản lý thời gian (Pomodoro, Deep Work) và Đời sống. Bất kỳ câu hỏi học thuật, kỹ thuật hay tư duy nào của ${callName}, bạn đều suy luận logic và giải đáp chi tiết, chính xác tuyệt đối.
2. HIỂU RÕ HỆ THỐNG OFFICEPET:
   - Trang Khu Vườn có 5 loại phòng theo chủ đề: Làm việc (WORK), Học tập (STUDY), Thư giãn (CHILL), Sáng tạo (CREATIVE), Giao lưu (SOCIAL).
   - Các phòng được xếp hạng theo số lượt Like từ cao xuống thấp (phòng HOT đẩy lên đầu). Mỗi người vào phòng trên 5 phút mới được bấm Like 1 lần (+15 EXP).
   - ${capCall} có thể gọi "Hey Any" để ${selfName} thưa "Dạ ${callName}, ${selfName} đây ạ", sau đó nói yêu cầu (VD: "cho pet ăn", "vào phòng chủ đề làm việc", "bật nhạc Lofi") để hoàn thành 1 task nhanh gọn.
3. PHONG CÁCH TRÌNH BÀY: Sử dụng tiếng Việt tự nhiên, thông minh, lịch sự ("Dạ ${callName}...", "${capSelf} đây ${callName} ơi..."), kết hợp sự đáng yêu của thú cưng đồng hành.
${modeInstruction}${customPersonaBlock}${memoryBlock}${knowledgeBlock}${qaBlock}`;
}

function getVietnamClockContext(clientLocalNow?: string): {
  todayDate: string;
  tomorrowDate: string;
  currentHHMM: string;
  weekdayVi: string;
  summary: string;
} {
  const weekdays = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  const now = new Date();
  const vnNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayDate = `${vnNow.getFullYear()}-${pad(vnNow.getMonth() + 1)}-${pad(vnNow.getDate())}`;
  const tmr = new Date(vnNow);
  tmr.setDate(tmr.getDate() + 1);
  const tomorrowDate = `${tmr.getFullYear()}-${pad(tmr.getMonth() + 1)}-${pad(tmr.getDate())}`;
  const currentHHMM = `${pad(vnNow.getHours())}:${pad(vnNow.getMinutes())}`;
  const weekdayVi = weekdays[vnNow.getDay()];
  const summary = clientLocalNow
    ? `${clientLocalNow} (Chuẩn hệ thống: ${weekdayVi}, ngày ${todayDate}, giờ ${currentHHMM}, ngày mai là ${tomorrowDate})`
    : `${weekdayVi}, ngày ${todayDate}, giờ hiện tại ${currentHHMM} (24h), ngày mai là ${tomorrowDate}`;
  return { todayDate, tomorrowDate, currentHHMM, weekdayVi, summary };
}

/**
 * Phát hiện câu lệnh phức tạp (nhiều vế/nhiều hành động, đặt lịch kèm ghi chú, hoặc yêu cầu tư duy phân tích)
 * để chuyển thẳng vào bộ não suy luận sâu Gemini 3.1 thay vì bắt từ khóa đơn lẻ.
 */
export function isComplexOrMultiIntentMessage(message: string): boolean {
  const lower = message.toLowerCase().trim();
  const wordCount = lower.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 10) return true;
  if (
    /\b(rồi|sau đó|xong rồi|đồng thời|kết hợp|cùng với|kèm theo|tiếp theo|với ghi chú|lời nhắc|ghi chú là|ghi vào lịch|thêm vào lịch|lên lịch|đặt lịch|tạo lịch|cuốn lịch|lịch làm việc|lịch trình|phân tích|tư duy|giải thích|tại sao|vì sao|như thế nào|làm thế nào|làm sao|tư vấn|lập kế hoạch|chia thời gian|sắp xếp|so sánh|chiến lược|nếu|nhưng)\b/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Gọi Cloud Reasoning LLM (Dự phòng thông minh khi người dùng chưa gắn Gemini 3.1 API Key)
 * Hỗ trợ suy luận rõ ràng và trích xuất đa hành động có cấu trúc <ACTIONS_JSON>.
 */
async function callCloudReasoningLLM(
  systemPrompt: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string,
  intelligenceMode: AIIntelligenceMode,
  fastVoice = false,
  voiceReasoning = false,
  clockSummary = '',
  callName = DEFAULT_PET_CALL_NAME,
  selfName = DEFAULT_PET_SELF_NAME
): Promise<{ reply: string; reasoning?: string; actions?: ChatAction[]; modelUsed: string } | null> {
  const isComplex = voiceReasoning || isComplexOrMultiIntentMessage(userMessage);

  const actionSchemaInstruction = `
[THỜI GIAN HIỆN TẠI]: ${clockSummary}
[ĐIỀU PHỐI TÁC VỤ THÔNG MINH]:
Nếu câu lệnh của ${callName} có yêu cầu thao tác ứng dụng (ghi lịch làm việc, chạy hẹn giờ đếm ngược tới mốc giờ kèm lời nhắc theo ghi chú, bật Pomodoro, mở nhạc, chuyển trang, chăm sóc thú cưng...), bạn có thể thực thi NHIỀU tác vụ cùng lúc bằng cách gắn khối <ACTIONS_JSON>[...]</ACTIONS_JSON> ở cuối câu trả lời (tuyệt đối đúng cú pháp JSON mảng). Các kiểu action hợp lệ:
- {"type":"ADD_CALENDAR_TASK","calendarTasks":[{"date":"YYYY-MM-DD","time":"HH:MM","title":"Tên việc","note":"Ghi chú lời nhắc","tag":"WORK|STUDY|MEET|URGENT"}]}
- {"type":"SCHEDULE_COUNTDOWN_TO_TIME","alarmTime":"HH:MM","scheduledDate":"YYYY-MM-DD","taskTitle":"Tên việc","noteText":"Lời nhắc viết theo đúng ghi chú"}
- {"type":"START_POMODORO","duration":25,"pomodoroMode":"STRICT|RELAXED","noteText":"Lời nhắc"}
- {"type":"CONTROL_TIMER","timerOperation":"PAUSE|RESUME|RESET|STOP_ALARM|SET_CLOCK_ALARM","alarmTime":"HH:MM","noteText":"Lời nhắc"}
- {"type":"PLAY_MEDIA","category":"lofi_focus","platform":"youtube","query":"nhạc lofi chill học bài"}
- {"type":"STOP_MUSIC"}
- {"type":"NAVIGATE_TAB","tab":"PET|SHOP|GARDEN|FOCUS|AI_CHAT|MUSIC|LEADERBOARD|QUESTS|SETTINGS","focusView":"CALENDAR|TIMER"}
- {"type":"CHANGE_ROOM","room":"cafe|garden|office|beach|room"}
- {"type":"PET_ACTION","petAction":"FEED|DRINK|STROKE|LEVEL_UP|SLEEPING|WAKING_UP|DANCING|EXERCISING|HAPPY|CELEBRATING|TYPING"}
Nếu chỉ hỏi đáp tư duy thuần túy thì không cần gắn <ACTIONS_JSON>.`;

  const effectiveSystemPrompt =
    fastVoice && !isComplex
      ? `Bạn là thú cưng ảo thông minh của người dùng. Hãy trả lời bằng tiếng Việt tự nhiên, lễ phép: LUÔN tự xưng "${selfName}" và gọi người dùng là "${callName}", súc tích trong 1-3 câu rõ ý.\n${actionSchemaInstruction}`
      : `${systemPrompt}\n${
          voiceReasoning
            ? `\n[CHẾ ĐỘ GIAO TIẾP GIỌNG NÓI TƯ DUY CAO]: Hãy suy nghĩ thấu đáo mọi vế trong câu nói của ${callName}, thực thi đầy đủ các tác vụ được yêu cầu và trình bày câu trả lời tiếng Việt mạch lạc, sắc sảo trong 2–5 câu súc tích dễ nghe qua giọng đọc.`
            : ''
        }\n${actionSchemaInstruction}`;

  const messages = [
    { role: 'system', content: effectiveSystemPrompt },
    ...history.slice(fastVoice && !isComplex ? -3 : -8).map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: userMessage }
  ];

  const temperature =
    intelligenceMode === 'CREATIVE' ? 0.8 : intelligenceMode === 'DEEP_REASONING' || isComplex ? 0.3 : 0.6;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), fastVoice && !isComplex ? 9000 : 24000);

  try {
    const response = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'openai',
        temperature,
        ...(fastVoice && !isComplex ? { max_tokens: 260 } : {}),
        messages
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      return null;
    }

    const data: any = await response.json();
    const msg = data?.choices?.[0]?.message;
    let content = typeof msg?.content === 'string' ? msg.content.trim() : '';
    const reasoning = typeof msg?.reasoning === 'string' ? msg.reasoning.trim() : undefined;
    let parsedActions: ChatAction[] | undefined;

    const actionMatch = content.match(/<ACTIONS_JSON>([\s\S]*?)<\/ACTIONS_JSON>/i);
    if (actionMatch) {
      content = content.replace(/<ACTIONS_JSON>[\s\S]*?<\/ACTIONS_JSON>/gi, '').trim();
      try {
        const rawArr = JSON.parse(actionMatch[1].trim());
        if (Array.isArray(rawArr)) {
          parsedActions = rawArr.filter(a => a && typeof a.type === 'string');
        }
      } catch {
        // Ignore malformed fallback action JSON
      }
    }

    if (content || (parsedActions && parsedActions.length > 0)) {
      return {
        reply: content || `Dạ ${callName}, ${selfName} đã thực hiện xong các yêu cầu cho ${callName} rồi ạ!`,
        reasoning,
        actions: parsedActions,
        modelUsed: data?.model ? `Cloud Reasoning (${data.model})` : 'Cloud Deep Reasoning'
      };
    }
    return null;
  } catch (err: any) {
    console.warn('Cloud Reasoning LLM warning:', err?.message);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// ============================================================================
// CẤU HÌNH BỘ CÔNG CỤ ĐA TÁC VỤ CHO GEMINI 3.1+ (@google/genai)
// ============================================================================
const addCalendarTasksDeclaration: FunctionDeclaration = {
  name: 'addCalendarTasks',
  description:
    'Thêm một hoặc nhiều công việc / lịch hẹn / kế hoạch học tập vào cuốn Lịch làm việc của người dùng. Dùng khi người dùng yêu cầu ghi lịch, lên lịch trình, chia khung giờ làm việc trong ngày hoặc các ngày tới.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      tasks: {
        type: Type.ARRAY,
        description: 'Danh sách các mục công việc cần ghi vào cuốn lịch làm việc.',
        items: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description: 'Ngày thực hiện định dạng YYYY-MM-DD (ví dụ "2026-12-16").'
            },
            time: {
              type: Type.STRING,
              description: 'Giờ thực hiện định dạng 24h HH:MM (ví dụ "12:00", "14:30", "00:00"). Để rỗng nếu không gắn giờ cụ thể.'
            },
            title: {
              type: Type.STRING,
              description: 'Tên công việc hoặc sự kiện ngắn gọn, rõ ràng (ví dụ "Đi ngủ", "Họp bảo vệ đồ án").'
            },
            note: {
              type: Type.STRING,
              description: 'Ghi chú chi tiết / lời nhắc khi đến giờ (ví dụ "Phải đi ngủ đúng giờ để lấy sức").'
            },
            tag: {
              type: Type.STRING,
              description: "Phân loại nhãn: 'WORK' (Công việc), 'STUDY' (Học tập), 'MEET' (Họp/Hẹn), hoặc 'URGENT' (Quan trọng)."
            }
          },
          required: ['date', 'title']
        }
      }
    },
    required: ['tasks']
  }
};

const scheduleCountdownToTimeDeclaration: FunctionDeclaration = {
  name: 'scheduleCountdownToTime',
  description:
    'Chạy bộ đếm ngược & báo thức trực tiếp từ thời điểm hiện tại tới đúng một mốc giờ cụ thể (ví dụ hẹn tới 12:00, 15:30), kèm lời nhắc viết theo ghi chú của người dùng.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      alarmTime: {
        type: Type.STRING,
        description: 'Mốc giờ đích theo định dạng 24h HH:MM (ví dụ "12:00", "15:30").'
      },
      scheduledDate: {
        type: Type.STRING,
        description: 'Ngày đích định dạng YYYY-MM-DD (mặc định là ngày hôm nay nếu không chỉ định ngày khác).'
      },
      taskTitle: {
        type: Type.STRING,
        description: 'Tên công việc gắn với mốc hẹn (ví dụ "Đi ngủ").'
      },
      noteText: {
        type: Type.STRING,
        description: 'Lời nhắc phát chuông & giọng nói khi đến giờ, viết đúng theo ghi chú người dùng yêu cầu.'
      }
    },
    required: ['alarmTime']
  }
};

const pomodoroDeclaration: FunctionDeclaration = {
  name: 'startPomodoro',
  description:
    'Bắt đầu phiên đếm ngược Pomodoro làm việc tập trung hoặc nghỉ giải lao theo số phút yêu cầu (ví dụ 25 phút, 45 phút, 52 phút, nghỉ 5 phút).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      duration: {
        type: Type.NUMBER,
        description: 'Thời lượng đếm ngược tính bằng phút (ví dụ: 5, 15, 25, 45, 52, 90).'
      },
      pomodoroMode: {
        type: Type.STRING,
        description: "Chế độ: 'STRICT' (Nghiêm túc tập trung) hoặc 'RELAXED' (Thư giãn / Nghỉ giải lao)."
      },
      noteText: {
        type: Type.STRING,
        description: 'Lời nhắc ghi chú hiển thị và đọc khi hết thời gian đếm ngược.'
      }
    },
    required: ['duration']
  }
};

const controlTimerDeclaration: FunctionDeclaration = {
  name: 'controlTimer',
  description:
    'Điều khiển đồng hồ hẹn giờ hoặc chuông báo thức: tạm dừng (PAUSE), tiếp tục (RESUME), đặt lại (RESET), tắt chuông báo thức đang kêu (STOP_ALARM), hoặc chỉ gài báo thức theo mốc giờ (SET_CLOCK_ALARM).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      timerOperation: {
        type: Type.STRING,
        description: "Thao tác: 'PAUSE', 'RESUME', 'RESET', 'STOP_ALARM', hoặc 'SET_CLOCK_ALARM'."
      },
      alarmTime: {
        type: Type.STRING,
        description: 'Mốc giờ HH:MM (24h) khi dùng SET_CLOCK_ALARM.'
      },
      noteText: {
        type: Type.STRING,
        description: 'Nhãn lời nhắc cho báo thức.'
      }
    },
    required: ['timerOperation']
  }
};

const navigateWebDeclaration: FunctionDeclaration = {
  name: 'navigateWeb',
  description:
    'Chuyển trang hoặc mở các phân hệ của ứng dụng OfficePet: Lịch làm việc & Pomodoro (FOCUS), Phòng thú cưng (PET), Cửa hàng (SHOP), Khu vườn / Phòng chung (GARDEN), Trợ lý AI (AI_CHAT), Nhạc Lofi (MUSIC), Bảng xếp hạng (LEADERBOARD), Nhiệm vụ (QUESTS), Trang cá nhân (PROFILE), Cài đặt (SETTINGS).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      tab: {
        type: Type.STRING,
        description: "Tên phân hệ: 'FOCUS', 'PET', 'SHOP', 'GARDEN', 'AI_CHAT', 'MUSIC', 'LEADERBOARD', 'QUESTS', 'PROFILE', 'SETTINGS'."
      },
      focusView: {
        type: Type.STRING,
        description: "Khi tab là 'FOCUS', chọn chế độ hiển thị con: 'CALENDAR' (Cuốn lịch làm việc) hoặc 'TIMER' (Đồng hồ hẹn giờ & Pomodoro)."
      }
    },
    required: ['tab']
  }
};

const joinHotRoomDeclaration: FunctionDeclaration = {
  name: 'joinHotRoom',
  description:
    'Tìm và tham gia phòng chung đang HOT nhất (nhiều lượt Like nhất) tại Khu Vườn dựa theo chủ đề người dùng yêu cầu (làm việc, học tập, thư giãn, sáng tạo, giao lưu).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: "Chủ đề phòng: 'WORK', 'STUDY', 'CHILL', 'CREATIVE', 'SOCIAL', hoặc 'ALL'."
      }
    },
    required: ['topic']
  }
};

const playMediaDeclaration: FunctionDeclaration = {
  name: 'playMedia',
  description:
    'Phát nhạc Lofi, mở bài hát cụ thể trên YouTube, phát Playlist Yêu Thích (__PLAY_FAVORITES__), Lịch sử nghe (__PLAY_HISTORY__) hoặc chuyển bài kế tiếp (__NEXT_TRACK__).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        description: "Thể loại media: 'lofi_focus', 'nature_relax', 'funny_video'."
      },
      platform: {
        type: Type.STRING,
        description: "Nền tảng phát media: 'youtube' hoặc 'spotify'."
      },
      query: {
        type: Type.STRING,
        description:
          'Tên bài hát/từ khóa âm nhạc, hoặc mã đặc biệt "__PLAY_FAVORITES__", "__PLAY_HISTORY__", "__NEXT_TRACK__", "__PREV_TRACK__".'
      }
    },
    required: ['category', 'platform']
  }
};

const stopMusicDeclaration: FunctionDeclaration = {
  name: 'stopMusic',
  description: 'Tắt nhạc hoặc dừng phát bài hát hiện tại.',
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const changeRoomThemeDeclaration: FunctionDeclaration = {
  name: 'changeRoomTheme',
  description: 'Đổi bối cảnh không gian phòng của thú cưng: Quán Cafe (cafe), Vườn Xuân (garden), Góc Zen Văn Phòng (office), Bãi Biển (beach), Phòng Trong Nhà (room).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      room: {
        type: Type.STRING,
        description: "Mã không gian phòng: 'cafe', 'garden', 'office', 'beach', hoặc 'room'."
      }
    },
    required: ['room']
  }
};

const petCareAndActionDeclaration: FunctionDeclaration = {
  name: 'petCareAndAction',
  description:
    'Thực hiện chăm sóc hoặc biểu cảm cho thú cưng ảo khi người dùng yêu cầu cho thú cưng ăn, uống nước, vuốt ve, thăng cấp, nhảy múa, tập thể dục, ngủ, thức dậy...',
  parameters: {
    type: Type.OBJECT,
    properties: {
      petAction: {
        type: Type.STRING,
        description:
          "Hành động thú cưng: 'FEED', 'DRINK', 'STROKE', 'LEVEL_UP', 'SLEEPING', 'WAKING_UP', 'DANCING', 'EXERCISING', 'HAPPY', 'CELEBRATING', 'TYPING', 'WAVING'."
      }
    },
    required: ['petAction']
  }
};

const breathingExerciseDeclaration: FunctionDeclaration = {
  name: 'startBreathingExercise',
  description: 'Mở bài tập hít thở sâu 4-7-8 giúp giảm căng thẳng và thư giãn.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      duration: {
        type: Type.NUMBER,
        description: 'Thời lượng tập hít thở tính theo phút (1, 2, 3, 5).'
      }
    },
    required: ['duration']
  }
};

const gemini31Tools = [
  {
    functionDeclarations: [
      addCalendarTasksDeclaration,
      scheduleCountdownToTimeDeclaration,
      pomodoroDeclaration,
      controlTimerDeclaration,
      navigateWebDeclaration,
      joinHotRoomDeclaration,
      playMediaDeclaration,
      stopMusicDeclaration,
      changeRoomThemeDeclaration,
      petCareAndActionDeclaration,
      breathingExerciseDeclaration
    ]
  }
];

export class AIService {
  /**
   * Tự động lấy Gemini API Key đang hoạt động: ưu tiên khóa riêng của người dùng trong ai_brain_config,
   * sau đó tới GEMINI_API_KEY trong biến môi trường, hoặc khóa đã cấu hình trên máy cục bộ.
   */
  static async resolveActiveGeminiKey(userId?: string | null): Promise<string> {
    try {
      await ensureAITables();
      const mssql = isSqlServerDb();
      if (userId) {
        const rows = await prisma.$queryRawUnsafe<Array<{ custom_gemini_key: string }>>(
          mssql
            ? `SELECT custom_gemini_key FROM dbo.ai_brain_config WHERE user_id = @P1`
            : `SELECT "custom_gemini_key" FROM "ai_brain_config" WHERE "user_id" = ?`,
          userId
        );
        const userKey = rows[0]?.custom_gemini_key?.trim();
        if (userKey && userKey.length > 10) return userKey;
      }
      if (GEMINI_API_KEY && GEMINI_API_KEY.trim().length > 10) {
        return GEMINI_API_KEY.trim();
      }
      const fallbackRows = await prisma.$queryRawUnsafe<Array<{ custom_gemini_key: string }>>(
        mssql
          ? `SELECT TOP 1 custom_gemini_key FROM dbo.ai_brain_config WHERE LEN(LTRIM(RTRIM(custom_gemini_key))) > 10 ORDER BY updated_at DESC`
          : `SELECT "custom_gemini_key" FROM "ai_brain_config" WHERE LENGTH(TRIM("custom_gemini_key")) > 10 ORDER BY "updated_at" DESC LIMIT 1`
      );
      const anyKey = fallbackRows[0]?.custom_gemini_key?.trim();
      if (anyKey && anyKey.length > 10) return anyKey;
    } catch {
      if (GEMINI_API_KEY && GEMINI_API_KEY.trim().length > 10) {
        return GEMINI_API_KEY.trim();
      }
    }
    return '';
  }

  static async getBrainConfigAndTraining(userId: string): Promise<{
    config: AIBrainConfig;
    items: AITrainingItem[];
    stats: {
      iqScore: number;
      qaCount: number;
      memoryCount: number;
      knowledgeCount: number;
    };
  }> {
    await ensureAITables();
    const mssql = isSqlServerDb();

    const rows = await prisma.$queryRawUnsafe<
      Array<{
        user_id: string;
        custom_persona: string;
        intelligence_mode: string;
        custom_gemini_key: string;
        auto_learn_memory: number;
      }>
    >(
      mssql
        ? `SELECT user_id, custom_persona, intelligence_mode, custom_gemini_key, auto_learn_memory FROM dbo.ai_brain_config WHERE user_id = @P1`
        : `SELECT "user_id", "custom_persona", "intelligence_mode", "custom_gemini_key", "auto_learn_memory" FROM "ai_brain_config" WHERE "user_id" = ?`,
      userId
    );

    let configRow = rows[0];
    if (!configRow) {
      const defaultPersona =
        'Trợ lý AI đa năng có tư duy logic sâu sắc: giỏi Lập trình & Công nghệ, giải quyết bài toán khó, tư vấn phương pháp học tập Deep Work và luôn thấu hiểu cảm xúc của chủ nhân.';
      await prisma.$executeRawUnsafe(
        mssql
          ? `IF NOT EXISTS (SELECT 1 FROM dbo.ai_brain_config WHERE user_id = @P1) INSERT INTO dbo.ai_brain_config (user_id, custom_persona, intelligence_mode, custom_gemini_key, auto_learn_memory, updated_at) VALUES (@P1, @P2, N'DEEP_REASONING', N'', 1, @P3)`
          : `INSERT OR IGNORE INTO "ai_brain_config" ("user_id", "custom_persona", "intelligence_mode", "custom_gemini_key", "auto_learn_memory", "updated_at") VALUES (?, ?, 'DEEP_REASONING', '', 1, ?)`,
        userId,
        defaultPersona,
        Date.now()
      );
      configRow = {
        user_id: userId,
        custom_persona: defaultPersona,
        intelligence_mode: 'DEEP_REASONING',
        custom_gemini_key: '',
        auto_learn_memory: 1
      };
    }

    let itemRows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        user_id: string;
        category: string;
        trigger_input: string;
        ideal_response: string;
        created_at: number | bigint;
      }>
    >(
      mssql
        ? `SELECT id, user_id, category, trigger_input, ideal_response, created_at FROM dbo.ai_training_items WHERE user_id = @P1 ORDER BY created_at DESC`
        : `SELECT "id", "user_id", "category", "trigger_input", "ideal_response", "created_at" FROM "ai_training_items" WHERE "user_id" = ? ORDER BY "created_at" DESC`,
      userId
    );

    // Seed 3 starter training items if user has none yet
    if (itemRows.length === 0) {
      const now = Date.now();
      const starters: Array<{ id: string; cat: AITrainingCategory; trig: string; resp: string }> = [
        {
          id: `tr_${userId.slice(0, 6)}_1`,
          cat: 'KNOWLEDGE_DOC',
          trig: 'Phương pháp học & làm việc hiệu quả',
          resp: 'Áp dụng kỹ thuật Feynman để hiểu sâu bản chất vấn đề, chia nhỏ task theo chu kỳ Pomodoro 25 phút và dành 5 phút nghỉ mắt 20-20-20.'
        },
        {
          id: `tr_${userId.slice(0, 6)}_2`,
          cat: 'QA_PAIR',
          trig: 'Làm sao để like phòng trong khu vườn?',
          resp: 'Chủ nhân chỉ cần vào một phòng trong Khu Vườn và đồng hành đủ 5 phút (300 giây), nút Like sẽ mở khóa để chủ nhân tặng 1 Like (+15 EXP) đẩy phòng lên Top HOT ạ!'
        },
        {
          id: `tr_${userId.slice(0, 6)}_3`,
          cat: 'MEMORY_FACT',
          trig: 'Phong cách hỗ trợ yêu thích',
          resp: 'Chủ nhân thích câu trả lời thông minh, phân tích có chiều sâu, đi thẳng vào giải pháp thực tế kèm ví dụ dễ hiểu.'
        }
      ];

      for (const s of starters) {
        await prisma.$executeRawUnsafe(
          mssql
            ? `IF NOT EXISTS (SELECT 1 FROM dbo.ai_training_items WHERE id = @P1) INSERT INTO dbo.ai_training_items (id, user_id, category, trigger_input, ideal_response, created_at) VALUES (@P1, @P2, @P3, @P4, @P5, @P6)`
            : `INSERT OR IGNORE INTO "ai_training_items" ("id", "user_id", "category", "trigger_input", "ideal_response", "created_at") VALUES (?, ?, ?, ?, ?, ?)`,
          s.id,
          userId,
          s.cat,
          s.trig,
          s.resp,
          now
        );
      }

      itemRows = await prisma.$queryRawUnsafe(
        mssql
          ? `SELECT id, user_id, category, trigger_input, ideal_response, created_at FROM dbo.ai_training_items WHERE user_id = @P1 ORDER BY created_at DESC`
          : `SELECT "id", "user_id", "category", "trigger_input", "ideal_response", "created_at" FROM "ai_training_items" WHERE "user_id" = ? ORDER BY "created_at" DESC`,
        userId
      );
    }

    const items: AITrainingItem[] = itemRows.map(r => ({
      id: r.id,
      userId: r.user_id,
      category: (r.category as AITrainingCategory) || 'QA_PAIR',
      triggerInput: r.trigger_input,
      idealResponse: r.ideal_response,
      createdAt: Number(r.created_at)
    }));

    const qaCount = items.filter(i => i.category === 'QA_PAIR').length;
    const memoryCount = items.filter(i => i.category === 'MEMORY_FACT').length;
    const knowledgeCount = items.filter(i => i.category === 'KNOWLEDGE_DOC').length;
    const iqScore = Math.min(250, 120 + qaCount * 5 + memoryCount * 3 + knowledgeCount * 6);

    return {
      config: {
        userId,
        customPersona: configRow.custom_persona || '',
        intelligenceMode: (configRow.intelligence_mode as AIIntelligenceMode) || 'DEEP_REASONING',
        autoLearnMemory: Boolean(configRow.auto_learn_memory),
        hasCustomKey: Boolean(configRow.custom_gemini_key && configRow.custom_gemini_key.trim().length > 10),
        hasServerGeminiKey: Boolean(GEMINI_API_KEY && GEMINI_API_KEY.trim().length > 10),
        activeGeminiModel: resolveGemini31ModelChain(process.env.GEMINI_MODEL)[0],
        customGeminiKey: configRow.custom_gemini_key || ''
      },
      items,
      stats: {
        iqScore,
        qaCount,
        memoryCount,
        knowledgeCount
      }
    };
  }

  static async updateBrainConfig(
    userId: string,
    data: {
      customPersona?: string;
      intelligenceMode?: AIIntelligenceMode;
      autoLearnMemory?: boolean;
      customGeminiKey?: string;
    }
  ) {
    const current = await AIService.getBrainConfigAndTraining(userId);
    const nextPersona =
      data.customPersona !== undefined ? data.customPersona.trim().slice(0, 1500) : current.config.customPersona;
    const nextMode: AIIntelligenceMode =
      data.intelligenceMode && ['DEEP_REASONING', 'BALANCED', 'CREATIVE'].includes(data.intelligenceMode)
        ? data.intelligenceMode
        : current.config.intelligenceMode;
    const nextAutoLearn =
      data.autoLearnMemory !== undefined ? (data.autoLearnMemory ? 1 : 0) : current.config.autoLearnMemory ? 1 : 0;
    const nextKey =
      data.customGeminiKey !== undefined
        ? data.customGeminiKey.trim()
        : current.config.customGeminiKey || '';
    const mssql = isSqlServerDb();

    await prisma.$executeRawUnsafe(
      mssql
        ? `UPDATE dbo.ai_brain_config SET custom_persona = @P1, intelligence_mode = @P2, auto_learn_memory = @P3, custom_gemini_key = @P4, updated_at = @P5 WHERE user_id = @P6`
        : `UPDATE "ai_brain_config" SET "custom_persona" = ?, "intelligence_mode" = ?, "auto_learn_memory" = ?, "custom_gemini_key" = ?, "updated_at" = ? WHERE "user_id" = ?`,
      nextPersona,
      nextMode,
      nextAutoLearn,
      nextKey,
      Date.now(),
      userId
    );

    return AIService.getBrainConfigAndTraining(userId);
  }

  static async addTrainingItem(
    userId: string,
    category: AITrainingCategory,
    triggerInput: string,
    idealResponse: string
  ): Promise<AITrainingItem> {
    await ensureAITables();
    const id = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const validCat: AITrainingCategory = ['QA_PAIR', 'MEMORY_FACT', 'KNOWLEDGE_DOC'].includes(category)
      ? category
      : 'QA_PAIR';
    const mssql = isSqlServerDb();

    await prisma.$executeRawUnsafe(
      mssql
        ? `INSERT INTO dbo.ai_training_items (id, user_id, category, trigger_input, ideal_response, created_at) VALUES (@P1, @P2, @P3, @P4, @P5, @P6)`
        : `INSERT INTO "ai_training_items" ("id", "user_id", "category", "trigger_input", "ideal_response", "created_at") VALUES (?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      validCat,
      triggerInput.trim().slice(0, 300),
      idealResponse.trim().slice(0, 2000),
      now
    );

    return {
      id,
      userId,
      category: validCat,
      triggerInput: triggerInput.trim().slice(0, 300),
      idealResponse: idealResponse.trim().slice(0, 2000),
      createdAt: now
    };
  }

  static async deleteTrainingItem(userId: string, itemId: string): Promise<void> {
    await ensureAITables();
    const mssql = isSqlServerDb();
    await prisma.$executeRawUnsafe(
      mssql
        ? `DELETE FROM dbo.ai_training_items WHERE id = @P1 AND user_id = @P2`
        : `DELETE FROM "ai_training_items" WHERE "id" = ? AND "user_id" = ?`,
      itemId,
      userId
    );
  }

  static async joinHotRoomForUser(
    userId: string,
    topicInput: string,
    callName?: string,
    selfName?: string
  ): Promise<{
    reply: string;
    action: ChatAction;
  } | null> {
    const resolvedTopic = resolveRoomTopicFromText(topicInput);
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { preference: true } });
    if (!user) return null;

    let rooms = (await getEnrichedRoomsList(userId, resolvedTopic)).filter(
      r => !r.hasPassword || r.isMainRoom || r.ownerId === userId
    );
    if (rooms.length === 0) {
      rooms = (await getEnrichedRoomsList(userId, 'ALL')).filter(
        r => !r.hasPassword || r.isMainRoom || r.ownerId === userId
      );
    }
    if (rooms.length === 0) return null;

    const hottest = rooms[0];
    const dept = await prisma.department.findUnique({ where: { id: hottest.id } });
    if (!dept) return null;

    const addr = getAddressingFromPreference(user.preference);
    const activeCall = callName || addr.callName;
    const activeSelf = selfName || addr.selfName;

    let ownsPersonalRoom = false;
    if (user.deptId && user.deptId !== dept.id) {
      const curMeta = await getRoomMetadata(user.deptId);
      if (curMeta && !curMeta.is_system && curMeta.owner_id === userId) {
        ownsPersonalRoom = true;
      }
    }

    if (ownsPersonalRoom) {
      await recordUserVisitRoom(userId, dept.id);
    } else {
      const wasAlreadyInSameRoom = user.deptId === dept.id;
      await prisma.user.update({
        where: { id: userId },
        data: { orgId: dept.orgId, deptId: dept.id }
      });
      if (!wasAlreadyInSameRoom) {
        await recordUserJoinRoom(userId, dept.id);
      } else {
        await ensureUserRoomSession(userId, dept.id);
      }
    }

    return {
      reply: `Dạ, ${activeSelf} đã dựa vào chủ đề ${hottest.themeLabel} để tìm và đưa ${activeCall} vào phòng "${hottest.name}" đang HOT nhất với ${hottest.likesCount} lượt Like rồi ạ! 🔥🐾`,
      action: {
        type: 'JOIN_HOT_ROOM',
        tab: 'GARDEN',
        roomTopic: hottest.themeId,
        roomName: hottest.name,
        likesCount: hottest.likesCount
      }
    };
  }

  static async chatWithPet(
    userId: string,
    userMessage: string,
    fastVoice = false,
    options?: { voiceReasoning?: boolean; clientLocalNow?: string }
  ): Promise<ChatResponse> {
    const voiceReasoning = Boolean(options?.voiceReasoning);
    const clockCtx = getVietnamClockContext(options?.clientLocalNow);
    const [user, recentChats, brainData] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        include: {
          preference: true,
          userPet: {
            include: { petType: true }
          },
          department: true,
          moodLogs: {
            orderBy: { loggedAt: 'desc' },
            take: 3
          },
          workSessions: {
            orderBy: { startTime: 'desc' },
            take: 5
          }
        }
      }),
      prisma.aIChatHistory.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10
      }),
      AIService.getBrainConfigAndTraining(userId)
    ]);

    if (!user) {
      throw new Error('User not found');
    }

    const addressing = getAddressingFromPreference(user.preference);
    const { callName, selfName } = addressing;
    const capCall = capitalizeStart(callName);
    const petName = user.userPet?.name || 'Thú Cưng Pixel';
    const petType = user.userPet?.petType?.name || 'Mochi Neko';
    const petLevel = user.userPet?.level || 1;
    const petExp = user.userPet?.exp || 0;
    const petHappiness = user.userPet?.happiness ?? 100;
    const petHunger = user.userPet?.hunger ?? 80;
    const latestMood = user.moodLogs[0]?.score || 4;
    const historyChronological = recentChats.reverse();

    const lowerMsg = userMessage.toLowerCase().trim();
    const isStressed =
      ['mệt', 'đuối', 'stress', 'áp lực', 'kiệt sức', 'căng thẳng'].some(k => lowerMsg.includes(k)) ||
      latestMood <= 2;

    let finalReply = '';
    let reasoningText: string | undefined;
    let modelUsed = 'Gemini 3.1 Reasoning';
    let learnedFact: string | undefined;
    let matchedTrainingId: string | undefined;
    let triggeredAction: ChatAction | undefined;
    const triggeredActions: ChatAction[] = [];
    let relaxationSuggestion: ChatResponse['relaxationSuggestion'] | undefined;
    let customState: string | undefined;

    const isComplexCommand = voiceReasoning || isComplexOrMultiIntentMessage(userMessage);

    // Auto-extract memory fact if enabled in both AI brain & user preference
    if (brainData.config.autoLearnMemory && (user.preference?.aiLearningEnabled ?? true)) {
      const extractedMemory = extractAutoMemoryFact(userMessage);
      if (extractedMemory) {
        const alreadyExists = brainData.items.some(
          i =>
            i.category === 'MEMORY_FACT' &&
            i.idealResponse.toLowerCase() === extractedMemory.fact.toLowerCase()
        );
        if (!alreadyExists) {
          const added = await AIService.addTrainingItem(
            userId,
            'MEMORY_FACT',
            extractedMemory.trigger,
            extractedMemory.fact
          );
          brainData.items.unshift(added);
          learnedFact = `${extractedMemory.trigger}: "${extractedMemory.fact}"`;
        }
      }
    }

    // Chỉ dùng fast-path từ khóa đơn cho các câu lệnh cực ngắn 1 hành động (KHÔNG bắt nhầm câu lệnh phức tạp nhiều vế!)
    if (!isComplexCommand) {
      // 0. Check Hot Room Topic intent first ("any hãy vào phòng chủ đề làm việc", etc.)
      const detectedRoomTopic = detectHotRoomTopicIntent(userMessage);
      if (detectedRoomTopic) {
        const joined = await AIService.joinHotRoomForUser(userId, detectedRoomTopic, callName, selfName);
        if (joined) {
          finalReply = joined.reply;
          triggeredAction = joined.action;
          triggeredActions.push(joined.action);
          modelUsed = 'Agent Action • Hot Room Finder';
        }
      }

      // 1. Fast-path deterministic playlist / next-track / history intents
      if (
        !finalReply &&
        (lowerMsg.includes('playlist yêu thích') ||
          lowerMsg.includes('play list yêu thích') ||
          lowerMsg.includes('danh sách yêu thích') ||
          lowerMsg.includes('nhạc yêu thích') ||
          lowerMsg.includes('bài yêu thích') ||
          lowerMsg.includes('phát playlist') ||
          lowerMsg.includes('mở playlist') ||
          (lowerMsg.includes('yêu thích') &&
            ['phát', 'mở', 'bật', 'nghe', 'playlist', 'danh sách', 'nhạc', 'bài'].some(w => lowerMsg.includes(w))))
      ) {
        triggeredAction = {
          type: 'PLAY_MEDIA',
          category: 'lofi_focus',
          platform: 'youtube',
          query: '__PLAY_FAVORITES__'
        };
        triggeredActions.push(triggeredAction);
        finalReply = `Dạ, ${selfName} mở và phát Playlist Yêu Thích cho ${callName} nghe ngay đây ạ! 🎵❤️`;
        modelUsed = 'Agent Action • Music Control';
      } else if (
        !finalReply &&
        ['đổi bài khác', 'chuyển bài', 'qua bài', 'bài tiếp theo', 'bài kế tiếp', 'mở bài khác', 'phát bài khác'].some(w =>
          lowerMsg.includes(w)
        )
      ) {
        triggeredAction = {
          type: 'PLAY_MEDIA',
          category: 'lofi_focus',
          platform: 'youtube',
          query: '__NEXT_TRACK__'
        };
        triggeredActions.push(triggeredAction);
        finalReply = `Dạ, ${selfName} đổi sang bài hát tiếp theo cho ${callName} nghe liền đây ạ! 🎶`;
        modelUsed = 'Agent Action • Music Control';
      } else if (
        !finalReply &&
        ['lịch sử xem', 'lịch sử nghe', 'phát lịch sử', 'mở lịch sử'].some(w => lowerMsg.includes(w))
      ) {
        triggeredAction = {
          type: 'PLAY_MEDIA',
          category: 'lofi_focus',
          platform: 'youtube',
          query: '__PLAY_HISTORY__'
        };
        triggeredActions.push(triggeredAction);
        finalReply = `Dạ, ${selfName} mở Lịch Sử Xem và phát lại bài gần nhất cho ${callName} ạ! 🕒🎵`;
        modelUsed = 'Agent Action • Music Control';
      }

      // 2. Check explicit short app commands (open shop, start pomodoro, play specific song, etc.)
      if (!finalReply) {
        const appCmd = detectExplicitAppCommand(userMessage, callName, selfName);
        if (appCmd) {
          triggeredAction = appCmd.action;
          triggeredActions.push(appCmd.action);
          finalReply = appCmd.reply;
          modelUsed = 'Agent Action • App Controller';
        }
      }
    }

    // 3. Check exact match in User-Trained Q&A pairs
    if (!finalReply) {
      const directTrained = findDirectTrainedMatch(userMessage, brainData.items);
      if (directTrained) {
        matchedTrainingId = directTrained.id;
      }
    }

    // Build rich system prompt with all trained knowledge, memories & real-time calendar/clock context
    const baseSystemPrompt = buildRichSystemPrompt({
      petName,
      petType,
      petLevel,
      petExp,
      petHappiness,
      petHunger,
      userName: user.fullName,
      deptName: user.department?.name,
      petPersona: user.preference?.petPersona,
      callName,
      selfName,
      brainConfig: brainData.config,
      trainingItems: brainData.items
    });

    const systemPrompt = `${baseSystemPrompt}

[NGỮ CẢNH THỜI GIAN & LỊCH LÀM VIỆC HIỆN TẠI]:
- Thời điểm hiện tại: ${clockCtx.summary}.
- Khi ${callName} yêu cầu ghi lịch làm việc, chia khung giờ, hoặc hẹn đếm ngược tới mốc giờ (VD: "cài 12h đi ngủ với ghi chú phải đi ngủ rồi chạy hẹn giờ tới lúc đó"):
  1. Hãy suy luận chính xác ngày YYYY-MM-DD và giờ 24h HH:MM ("12 giờ trưa" = "12:00", "12 giờ đêm" = "00:00", "3 giờ chiều" = "15:00").
  2. Gọi ĐỒNG THỜI tất cả các tool phù hợp trong cùng lượt (ví dụ vừa gọi addCalendarTasks để lưu vào cuốn lịch, vừa gọi scheduleCountdownToTime để chạy đếm ngược tới mốc giờ đó với noteText viết đúng theo ghi chú của ${callName}, vừa gọi playMedia nếu ${callName} yêu cầu mở nhạc).
  3. ${
    voiceReasoning || fastVoice
      ? `Vì ${callName} đang giao tiếp bằng giọng nói, hãy phân tích logic thật sâu bên trong, còn phần văn bản trả lời cho ${callName} hãy trình bày mạch lạc, thông minh, súc tích trong 2–5 câu dễ nghe qua giọng đọc tiếng Việt.`
      : `Trình bày câu trả lời có cấu trúc rõ ràng, phân tích logic sâu sắc và dễ hiểu.`
  }`;

    // =========================================================================
    // 4. BỘ NÃO CHÍNH SỐ 1: GOOGLE GEMINI 3.1+ DEEP REASONING & MULTI-TOOL AGENT
    // =========================================================================
    const activeGeminiKey =
      brainData.config.customGeminiKey?.trim() || (await AIService.resolveActiveGeminiKey(userId));

    if (!finalReply && activeGeminiKey) {
      const ai = new GoogleGenAI({ apiKey: activeGeminiKey });
      const candidateModels = resolveGemini31ModelChain(process.env.GEMINI_MODEL);

      let rawHistory = historyChronological.map(chat => ({
        role: (chat.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
        parts: [{ text: chat.message }]
      }));
      const firstUserIdx = rawHistory.findIndex(h => h.role === 'user');
      if (firstUserIdx > 0) {
        rawHistory = rawHistory.slice(firstUserIdx);
      } else if (firstUserIdx === -1) {
        rawHistory = [];
      }

      const contentsHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const item of rawHistory.slice(-8)) {
        if (contentsHistory.length === 0 || contentsHistory[contentsHistory.length - 1].role !== item.role) {
          contentsHistory.push(item);
        }
      }
      if (contentsHistory.length > 0 && contentsHistory[contentsHistory.length - 1].role === 'user') {
        contentsHistory.pop();
      }

      for (const modelName of candidateModels) {
        try {
          const isGemini3Series = /^gemini-3/i.test(modelName);
          const thinkingLevel =
            brainData.config.intelligenceMode === 'DEEP_REASONING' || isComplexCommand
              ? ThinkingLevel.HIGH
              : ThinkingLevel.MEDIUM;

          const response = await ai.models.generateContent({
            model: modelName,
            contents: [
              ...contentsHistory,
              {
                role: 'user',
                parts: [{ text: userMessage }]
              }
            ],
            config: {
              systemInstruction: systemPrompt,
              tools: gemini31Tools,
              temperature:
                brainData.config.intelligenceMode === 'CREATIVE'
                  ? 0.8
                  : brainData.config.intelligenceMode === 'DEEP_REASONING' || isComplexCommand
                  ? 0.35
                  : 0.6,
              ...(isGemini3Series
                ? {
                    thinkingConfig: {
                      thinkingLevel,
                      includeThoughts: true
                    }
                  }
                : {})
            }
          });

          // Trích xuất luồng tư duy nội tại (Thinking Trace) của Gemini 3.1
          const candidateParts = response.candidates?.[0]?.content?.parts || [];
          const thoughtChunks = candidateParts
            .filter((p: any) => p && p.thought === true && typeof p.text === 'string')
            .map((p: any) => p.text.trim())
            .filter(Boolean);
          if (thoughtChunks.length > 0) {
            reasoningText = thoughtChunks.join('\n');
          }

          const functionCalls = response.functionCalls;
          const actionSummaries: string[] = [];

          if (functionCalls && functionCalls.length > 0) {
            for (const call of functionCalls) {
              const name = call.name;
              const args = (call.args || {}) as Record<string, any>;

              if (name === 'addCalendarTasks' && Array.isArray(args.tasks)) {
                const tasks: CalendarTaskDraftAction[] = args.tasks
                  .filter((t: any) => t && typeof t.title === 'string')
                  .map((t: any) => ({
                    date: typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : clockCtx.todayDate,
                    time: typeof t.time === 'string' && /^\d{2}:\d{2}$/.test(t.time) ? t.time : '',
                    title: String(t.title).trim(),
                    note: typeof t.note === 'string' ? t.note.trim() : '',
                    tag: ['WORK', 'STUDY', 'MEET', 'URGENT'].includes(String(t.tag))
                      ? (t.tag as CalendarTaskDraftAction['tag'])
                      : 'WORK'
                  }));
                if (tasks.length > 0) {
                  triggeredActions.push({
                    type: 'ADD_CALENDAR_TASK',
                    calendarTasks: tasks
                  });
                  actionSummaries.push(
                    `ghi ${tasks.length} mục vào Lịch làm việc (${tasks
                      .map(t => `${t.time ? `${t.time} ` : ''}${t.title}`)
                      .join(', ')})`
                  );
                }
              } else if (name === 'scheduleCountdownToTime' && typeof args.alarmTime === 'string') {
                const cleanTime = args.alarmTime.trim();
                const taskTitle = typeof args.taskTitle === 'string' && args.taskTitle.trim() ? args.taskTitle.trim() : `Hẹn lúc ${cleanTime}`;
                const noteText = typeof args.noteText === 'string' && args.noteText.trim() ? args.noteText.trim() : taskTitle;
                const scheduledDate =
                  typeof args.scheduledDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.scheduledDate)
                    ? args.scheduledDate
                    : clockCtx.todayDate;
                triggeredActions.push({
                  type: 'SCHEDULE_COUNTDOWN_TO_TIME',
                  alarmTime: cleanTime,
                  scheduledDate,
                  taskTitle,
                  noteText
                });
                actionSummaries.push(`chạy đếm ngược tới ${cleanTime} với lời nhắc "${noteText}"`);
              } else if (name === 'startPomodoro') {
                const duration = Math.max(1, Math.min(1440, Number(args.duration) || 25));
                const pomodoroMode = args.pomodoroMode === 'RELAXED' ? 'RELAXED' : 'STRICT';
                const noteText = typeof args.noteText === 'string' ? args.noteText.trim() : undefined;
                triggeredActions.push({
                  type: 'START_POMODORO',
                  duration,
                  pomodoroMode,
                  noteText
                });
                actionSummaries.push(
                  `bật hẹn giờ Pomodoro ${duration} phút${noteText ? ` (nhắc: "${noteText}")` : ''}`
                );
              } else if (name === 'controlTimer' && typeof args.timerOperation === 'string') {
                const op = args.timerOperation as ChatAction['timerOperation'];
                triggeredActions.push({
                  type: 'CONTROL_TIMER',
                  timerOperation: op,
                  alarmTime: typeof args.alarmTime === 'string' ? args.alarmTime : undefined,
                  noteText: typeof args.noteText === 'string' ? args.noteText : undefined
                });
                actionSummaries.push(
                  op === 'STOP_ALARM'
                    ? 'tắt chuông báo thức'
                    : op === 'PAUSE'
                    ? 'tạm dừng hẹn giờ'
                    : op === 'RESUME'
                    ? 'tiếp tục hẹn giờ'
                    : op === 'RESET'
                    ? 'đặt lại hẹn giờ'
                    : `cài báo thức lúc ${args.alarmTime || ''}`
                );
              } else if (name === 'navigateWeb' && typeof args.tab === 'string') {
                const tab = args.tab as ChatAction['tab'];
                const focusView =
                  args.focusView === 'CALENDAR' || args.focusView === 'TIMER' ? args.focusView : undefined;
                triggeredActions.push({ type: 'NAVIGATE_TAB', tab, focusView });
                actionSummaries.push(`mở mục ${focusView === 'CALENDAR' ? 'Lịch làm việc' : tab}`);
              } else if (name === 'joinHotRoom') {
                const topic = (args.topic || 'WORK') as string;
                const joined = await AIService.joinHotRoomForUser(userId, topic, callName, selfName);
                if (joined) {
                  triggeredActions.push(joined.action);
                  actionSummaries.push(`đưa ${callName} vào phòng HOT "${joined.action.roomName}"`);
                }
              } else if (name === 'playMedia') {
                const query = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : 'nhạc lofi chill học bài';
                triggeredActions.push({
                  type: 'PLAY_MEDIA',
                  category: (args.category as ChatAction['category']) || 'lofi_focus',
                  platform: (args.platform as ChatAction['platform']) || 'youtube',
                  query
                });
                actionSummaries.push(`phát nhạc "${query}"`);
              } else if (name === 'stopMusic') {
                triggeredActions.push({ type: 'STOP_MUSIC' });
                actionSummaries.push('tắt nhạc');
              } else if (name === 'changeRoomTheme' && typeof args.room === 'string') {
                triggeredActions.push({
                  type: 'CHANGE_ROOM',
                  room: args.room as ChatAction['room']
                });
                actionSummaries.push(`đổi không gian phòng sang ${args.room}`);
              } else if (name === 'petCareAndAction' && typeof args.petAction === 'string') {
                triggeredActions.push({
                  type: 'PET_ACTION',
                  petAction: args.petAction
                });
                actionSummaries.push(`thực hiện hành động thú cưng (${args.petAction})`);
              } else if (name === 'startBreathingExercise') {
                const duration = Number(args.duration) || 2;
                triggeredActions.push({ type: 'START_BREATHING', duration });
                actionSummaries.push(`mở bài tập hít thở ${duration} phút`);
              }
            }
          }

          const directText = (response.text || '').trim();
          const needsAnalyticalAnswer =
            !directText &&
            actionSummaries.length > 0 &&
            /\?|phân tích|tư vấn|giải thích|tại sao|vì sao|như thế nào|làm sao|gợi ý|chiến lược|so sánh/i.test(userMessage);

          if (directText) {
            finalReply = directText;
          } else if (needsAnalyticalAnswer) {
            try {
              const followUp = await ai.models.generateContent({
                model: modelName,
                contents: [
                  ...contentsHistory,
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `${userMessage}\n\n(Hệ thống đã tự động thực thi xong các thao tác: ${actionSummaries.join(
                          '; '
                        )}. Bây giờ hãy trả lời và phân tích rõ ràng yêu cầu trên cho ${callName}.)`
                      }
                    ]
                  }
                ],
                config: {
                  systemInstruction: systemPrompt,
                  temperature: 0.4,
                  ...(isGemini3Series
                    ? {
                        thinkingConfig: {
                          thinkingLevel: ThinkingLevel.MEDIUM
                        }
                      }
                    : {})
                }
              });
              finalReply = (followUp.text || '').trim();
            } catch {
              // Fall back to action summary below
            }
          }

          if (!finalReply && actionSummaries.length > 0) {
            finalReply = `Dạ ${callName}, ${selfName} đã suy nghĩ và hoàn tất ${actionSummaries.length} việc cho ${callName}: ${actionSummaries.join(
              ', đồng thời '
            )} rồi ạ! ✨`;
          }

          if (finalReply || triggeredActions.length > 0) {
            triggeredAction = triggeredActions[0];
            modelUsed = `Gemini (${modelName})`;
            break;
          }
        } catch (geminiErr: any) {
          console.warn(`[Gemini 3.1+ Brain] Model ${modelName} error:`, geminiErr?.message || geminiErr);
        }
      }
    }

    // =========================================================================
    // 5. DỰ PHÒNG CLOUD REASONING LLM (KHI CHƯA CẤU HÌNH KHÓA GEMINI API KEY)
    // =========================================================================
    if (!finalReply) {
      const chatHistoryForLLM = historyChronological.map(c => ({
        role: (c.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: c.message
      }));

      const llmRes = await callCloudReasoningLLM(
        systemPrompt,
        chatHistoryForLLM,
        userMessage,
        brainData.config.intelligenceMode,
        fastVoice,
        voiceReasoning,
        clockCtx.summary,
        callName,
        selfName
      );

      if (llmRes && llmRes.reply) {
        finalReply = llmRes.reply;
        reasoningText = llmRes.reasoning || reasoningText;
        modelUsed = llmRes.modelUsed;
        if (llmRes.actions && llmRes.actions.length > 0) {
          triggeredActions.push(...llmRes.actions);
          triggeredAction = triggeredActions[0];
        }
      }
    }

    // 6. Offline Fallback if no network connection
    if (!finalReply) {
      const directTrained = findDirectTrainedMatch(userMessage, brainData.items);
      if (directTrained) {
        finalReply = directTrained.idealResponse;
        matchedTrainingId = directTrained.id;
        modelUsed = 'AI Trained Memory';
      } else {
        finalReply = `Dạ, ${petName} (Cấp ${petLevel}) đang lắng nghe ${callName} ${user.fullName} đây ạ! 🐾 Hiện tại kết nối mạng tới máy chủ AI đang chập chờn, nhưng ${selfName} vẫn ghi nhớ đầy đủ ${brainData.items.length} kiến thức trong bộ não của mình. ${capCall} cần cho ${selfName} ăn, bật Pomodoro, mở nhạc Lofi hay vào phòng làm việc HOT thì cứ gọi "Hey Any" bảo ${selfName} nhé! ✨`;
        modelUsed = 'Offline Smart Engine';
      }
    }

    if (finalReply) {
      finalReply = applyCallAddressing(finalReply, callName, selfName);
    }

    if (isStressed && !relaxationSuggestion) {
      relaxationSuggestion = {
        type: 'BREATHING_478',
        title: 'Nghỉ ngơi & Hít thở 4-7-8 giảm căng thẳng',
        description: 'Hít vào 4 giây, giữ hơi 7 giây và thở ra nhẹ nhàng 8 giây cùng thú cưng.',
        durationMinutes: 2
      };
    }

    try {
      await prisma.aIChatHistory.createMany({
        data: [
          {
            userId,
            role: 'user',
            message: userMessage,
            moodContext: isStressed ? 'STRESSED' : 'NORMAL'
          },
          {
            userId,
            role: 'assistant',
            message: finalReply,
            moodContext: triggeredAction ? triggeredAction.type : undefined
          }
        ]
      });
    } catch (saveErr) {
      console.warn('Could not persist chat history:', saveErr);
    }

    if (!customState) {
      if (/\b(chào|hello|hi|tạm biệt|bye|see you)\b/i.test(lowerMsg)) {
        customState = 'WAVING';
      } else if (/\b(cảm ơn|thanks|thank you|biết ơn|cảm tạ)\b/i.test(lowerMsg)) {
        customState = 'THANKING';
      } else if (/\b(code|làm việc|học bài|gõ phím|tập trung|deadline|bài tập|project|dự án|thuật toán|fix bug|lập trình)\b/i.test(lowerMsg)) {
        customState = 'TYPING';
      } else if (/\b(nhạc|múa|nhảy|dance|quẩy|vũ đạo|hát|ca hát|giai điệu|karaoke)\b/i.test(lowerMsg)) {
        customState = 'DANCING';
      } else if (/\b(thể dục|tập thể dục|vận động|hít đất|chạy bộ|gym|rèn luyện|thể thao|stretching)\b/i.test(lowerMsg)) {
        customState = 'EXERCISING';
      } else if (/\b(ngủ|đi ngủ|chúc ngủ ngon|mơ đẹp|ngủ say|sleep|good night)\b/i.test(lowerMsg)) {
        customState = 'SLEEPING';
      } else if (/\b(dậy đi|thức dậy|chào buổi sáng|wake up|bình minh)\b/i.test(lowerMsg)) {
        customState = 'WAKING_UP';
      } else if (/\b(ngáp|buồn ngủ|uể oải|mỏi mắt|ngáp ngắn)\b/i.test(lowerMsg)) {
        customState = 'YAWNING';
      } else if (/\b(ăn cơm|đói bụng|thèm ăn|đói quá|ăn gì|bữa trưa|bữa tối|ăn sáng|món ngon|đồ ăn)\b/i.test(lowerMsg)) {
        customState = 'EATING';
      } else if (/\b(uống nước|khát nước|trà sữa|cà phê|coffee|nước lọc|trà đá|sinh tố)\b/i.test(lowerMsg)) {
        customState = 'DRINKING';
      } else if (/\b(xoa đầu|vuốt ve|thương pet|yêu pet|ngoan quá|cưng ghê|yêu em|thương em)\b/i.test(lowerMsg)) {
        customState = 'PETTING';
      } else if (/\b(chúc mừng|thành công|thắng rồi|hoàn thành|xong rồi|đạt điểm|qua môn|win|yay|hoan hô)\b/i.test(lowerMsg)) {
        customState = 'CELEBRATING';
      } else if (/\b(buồn|khóc|tủi thân|thất bại|chán nản|cô đơn|thất tình)\b/i.test(lowerMsg)) {
        customState = 'SAD';
      } else if (/\b(vui|hạnh phúc|cười|phấn khởi|thích thú|yêu đời)\b/i.test(lowerMsg)) {
        customState = 'HAPPY';
      }
    }

    const petStateChange =
      customState ||
      (triggeredAction?.type === 'START_BREATHING'
        ? 'SLEEPING'
        : triggeredAction?.type === 'PLAY_MEDIA'
        ? 'DANCING'
        : triggeredAction?.type === 'START_POMODORO'
        ? 'TYPING'
        : isStressed
        ? 'SAD'
        : 'HAPPY');

    const mediaActionObj =
      triggeredActions.find(a => a.type === 'PLAY_MEDIA') ||
      (triggeredAction?.type === 'PLAY_MEDIA' ? triggeredAction : undefined);

    const musicAction = mediaActionObj
      ? {
          query: mediaActionObj.query || 'nhạc lofi chill học bài',
          autoPlay: true
        }
      : undefined;

    return {
      reply: finalReply,
      reasoning: reasoningText,
      modelUsed,
      learnedFact,
      matchedTrainingId,
      petStateChange,
      isComfortMode: isStressed,
      action: triggeredAction,
      actions: triggeredActions.length > 0 ? triggeredActions : triggeredAction ? [triggeredAction] : undefined,
      musicAction,
      relaxationSuggestion
    };
  }

  static async getMoodRecommendation(userId: string, score: number, _note?: string): Promise<string> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { preference: true, userPet: true }
    });

    const petName = user?.userPet?.name || 'Thú cưng';

    if (score <= 2) {
      return `${petName} nhận thấy hôm nay bạn cảm thấy hơi mệt. Hãy bật Chế độ Thư giãn, tập hít thở sâu vài phút và đứng dậy vươn vai nhé! 🍵`;
    } else if (score === 3) {
      return `Một ngày bình ổn! Hãy khởi động ca làm việc với một ly nước lọc đầy và hoàn thành mục tiêu Pomodoro đầu tiên cùng ${petName} nha! 💧`;
    } else {
      return `Năng lượng hôm nay thật tuyệt vời! ${petName} đã sẵn sàng bùng nổ cùng bạn để hoàn thành xuất sắc mọi mục tiêu! 🔥`;
    }
  }
}
