import { Request, Response, Router } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import axios from 'axios';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { requireAuth, requireUser, AuthRequest } from '../middleware/auth';
import { AIService, resolveGemini31ModelChain } from '../services/aiService';
import { QuestService } from '../services/questService';
import { formatUserPet, formatPetType } from '../utils/jsonHelper';
import { getJwtSecret } from '../utils/jwt';

const router = Router();

function tryGetUserId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(authHeader.slice(7), getJwtSecret()) as JwtPayload;
    if (typeof payload === 'object' && typeof payload.sub === 'string') {
      return payload.sub;
    }
    return null;
  } catch {
    return null;
  }
}

function calculateExpBoostPercent(userItems: Array<{ item: { effect: string; effectValue: number } }>) {
  return Math.min(100, userItems.reduce(
    (total, userItem) => total + (userItem.item.effect === 'EXP_BOOST' ? userItem.item.effectValue : 0),
    0
  ));
}

// EXP required per level
function getExpForNextLevel(level: number) {
  return level * 200;
}

export const DAILY_INTERACTIONS_LIMIT = 3;

async function checkAndResetDailyInteractions(pet: any) {
  const now = new Date();
  if (pet.lastInteractionAt) {
    const diffHours = (now.getTime() - pet.lastInteractionAt.getTime()) / (1000 * 60 * 60);
    const isNewCalendarDay = now.toDateString() !== pet.lastInteractionAt.toDateString();
    if (isNewCalendarDay || diffHours >= 24) {
      await prisma.userPet.update({
        where: { id: pet.id },
        data: { dailyInteractionsLeft: DAILY_INTERACTIONS_LIMIT }
      });
      pet.dailyInteractionsLeft = DAILY_INTERACTIONS_LIMIT;
      return;
    }
  }
  if (pet.dailyInteractionsLeft == null || pet.dailyInteractionsLeft > DAILY_INTERACTIONS_LIMIT) {
    const clamped = pet.dailyInteractionsLeft == null
      ? DAILY_INTERACTIONS_LIMIT
      : Math.min(DAILY_INTERACTIONS_LIMIT, Math.max(0, pet.dailyInteractionsLeft));
    await prisma.userPet.update({
      where: { id: pet.id },
      data: { dailyInteractionsLeft: clamped }
    });
    pet.dailyInteractionsLeft = clamped;
  }
}

/**
 * Get active pet of current user (US-U02, US-U07)
 */
router.get('/', requireAuth, requireUser, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        petType: true,
        userItems: {
          where: { isEquipped: true },
          include: { item: true }
        },
        user: {
          select: { fullName: true, email: true, deptId: true }
        }
      }
    });

    if (!pet) {
      return res.status(404).json({ error: 'Bạn chưa tạo thú cưng. Vui lòng chọn một giống thú cưng.' });
    }

    // Reset daily interactions if passed 24h or new calendar day
    await checkAndResetDailyInteractions(pet);
    if (pet.dailyInteractionsLeft == null) {
      await prisma.userPet.update({
        where: { id: pet.id },
        data: { dailyInteractionsLeft: DAILY_INTERACTIONS_LIMIT }
      });
      pet.dailyInteractionsLeft = DAILY_INTERACTIONS_LIMIT;
    }

    const nextLevelExp = getExpForNextLevel(pet.level);
    const formattedPet = formatUserPet(pet);

    res.json({
      ...formattedPet,
      nextLevelExp,
      expProgress: Math.min(100, Math.round((pet.exp / nextLevelExp) * 100))
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải thông tin thú cưng.', details: error.message });
  }
});

/**
 * List available published or purchased PetTypes for selection
 */
router.get('/types', async (req: Request, res: Response) => {
  try {
    const userId = tryGetUserId(req);
    const whereCondition: Prisma.PetTypeWhereInput = userId
      ? {
          OR: [
            { isActive: true },
            { isShopEnabled: true },
            { ownedByUsers: { some: { userId } } }
          ]
        }
      : {
          OR: [
            { isActive: true },
            { isShopEnabled: true }
          ]
        };

    const types = await prisma.petType.findMany({
      where: whereCondition,
      orderBy: { createdAt: 'asc' }
    });
    res.json(types.map(t => formatPetType(t)));
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải danh mục loài thú cưng.', details: error.message });
  }
});

function splitTextForTts(text: string, maxLen = 170): string[] {
  const clean = text.trim();
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[.!?,\n;])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if (!s) continue;
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = (current ? current + ' ' + s : s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        const words = s.split(/\s+/);
        let wordChunk = '';
        for (const w of words) {
          if ((wordChunk + ' ' + w).trim().length <= maxLen) {
            wordChunk = (wordChunk ? wordChunk + ' ' + w : w).trim();
          } else {
            if (wordChunk) chunks.push(wordChunk);
            wordChunk = w;
          }
        }
        current = wordChunk;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 8);
}

/**
 * Vietnamese Text-to-Speech Proxy (Public route for HTML5 Audio playback)
 */
router.get('/tts', async (req: Request, res: Response) => {
  try {
    const rawText = String(req.query.text || 'Em đây ạ').slice(0, 1000);
    const chunks = splitTextForTts(rawText, 170);
    const audioBuffers: Buffer[] = [];

    for (const chunk of chunks) {
      if (!chunk.trim()) continue;
      const ttsUrl = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=vi&q=${encodeURIComponent(chunk.trim())}`;
      const response = await fetch(ttsUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
        }
      });
      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        audioBuffers.push(Buffer.from(arrayBuffer));
      }
    }

    if (audioBuffers.length === 0) {
      return res.status(502).json({ error: 'TTS upstream failed' });
    }

    const mergedBuffer = Buffer.concat(audioBuffers);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(mergedBuffer);
  } catch (error: any) {
    res.status(500).json({ error: 'TTS proxy error', details: error.message });
  }
});

/**
 * Speech-to-Text Proxy powered by Gemini 3.1+ Multimodal Audio Understanding
 * Chuyển giọng nói tiếng Việt (kể cả câu lệnh dài, nhiều mệnh đề, mốc ngày giờ phức tạp & thuật ngữ chuyên môn) thành văn bản chuẩn xác cao.
 */
router.post('/stt', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { audio, mimeType = 'audio/webm' } = req.body || {};
    if (!audio || typeof audio !== 'string') {
      return res.status(400).json({ error: 'Dữ liệu âm thanh (base64) là bắt buộc.' });
    }

    const cleanBase64 = audio.includes(',') ? audio.split(',')[1] : audio;
    const userId = tryGetUserId(req);
    const activeGeminiKey = await AIService.resolveActiveGeminiKey(userId);
    const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

    let rawText = '';
    let sttEngine = '';

    // 1. Ưu tiên số 1: Gemini 3.1+ Multimodal Audio STT (độ chính xác ngữ cảnh cao cho câu lệnh phức tạp tiếng Việt)
    if (activeGeminiKey) {
      const candidateModels = resolveGemini31ModelChain(process.env.GEMINI_STT_MODEL || process.env.GEMINI_MODEL);
      const ai = new GoogleGenAI({ apiKey: activeGeminiKey });
      const rawMime = mimeType.split(';')[0].trim() || 'audio/webm';
      const sttPrompt = `Bạn là hệ thống nhận diện giọng nói tiếng Việt độ chính xác cao (High-Precision Vietnamese Speech-to-Text) cho trợ lý quản lý thời gian & thú cưng ảo OfficePet (tên thú cưng: "Any").
Hãy nghe kỹ toàn bộ tệp âm thanh và phiên âm ĐẦY ĐỦ, CHÍNH XÁC từng mệnh đề người dùng nói, đặc biệt là các câu lệnh dài, câu hỏi tư duy nhiều vế, lịch trình công việc và mốc thời gian.

NGỮ CẢNH TỪ VỰNG & CẤU TRÚC CÂU LỆNH CẦN NHẬN DIỆN CHUẨN:
- Lời gọi / đánh thức: "Hello", "Hello Any", "Hey Any", "Any ơi", "Đại ca", "Em ơi".
- Quản lý thời gian & Lịch làm việc: "lịch làm việc", "ghi vào lịch", "thêm lịch trình", "hôm nay", "ngày mai", "thứ hai..chủ nhật", các mốc giờ 24h hoặc 12h ("12 giờ trưa", "14 giờ 30", "3 giờ chiều", "22 giờ tối", "0 giờ đêm"), "với ghi chú là", "lời nhắc là", "chạy hẹn giờ tới", "đếm ngược tới", "Pomodoro", "chế độ nghiêm túc", "nghỉ giải lao".
- Điều phối đa tác vụ & Tư duy: "phân tích", "lập kế hoạch", "chia thời gian", "tư vấn", "rồi sau đó", "đồng thời", "kết hợp", "bật nhạc Lofi", "playlist yêu thích", "vào phòng chủ đề làm việc/học tập", "cho pet ăn", "uống nước", "vuốt ve", "thăng cấp".

QUY TẮC BẮT BUỘC:
1. Chép lại đầy đủ trọn vẹn câu nói tiếng Việt (không cắt bớt vế sau của câu dài), viết đúng chính tả và dấu câu tự nhiên để giữ rõ quan hệ nhân quả / thứ tự các bước.
2. Tuyệt đối KHÔNG trả lời câu hỏi, KHÔNG giải thích, KHÔNG bọc trong dấu ngoặc kép, chỉ xuất ra văn bản phiên âm.
3. Nếu âm thanh hoàn toàn chỉ là tiếng ồn nền, tiếng thở hoặc khoảng lặng không có tiếng người nói, trả về chuỗi rỗng.`;

      for (const mName of candidateModels) {
        try {
          const isGemini3Series = /^gemini-3/i.test(mName);
          const response = await ai.models.generateContent({
            model: mName,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: rawMime,
                      data: cleanBase64
                    }
                  },
                  { text: sttPrompt }
                ]
              }
            ],
            config: {
              temperature: 0,
              maxOutputTokens: 1024,
              ...(isGemini3Series
                ? {
                    thinkingConfig: {
                      thinkingLevel: ThinkingLevel.LOW
                    }
                  }
                : {})
            }
          });
          rawText = (response.text || '').trim();
          if (rawText) {
            sttEngine = mName;
            break;
          }
        } catch (mErr: any) {
          console.warn(`[Gemini 3.1+ STT] Model ${mName} failed:`, mErr?.message || mErr);
        }
      }
    }

    // 2. Dự phòng Groq Whisper Large v3 khi chưa cấu hình Gemini API Key
    if (!rawText && GROQ_API_KEY) {
      try {
        const audioBuffer = Buffer.from(cleanBase64, 'base64');
        const formData = new FormData();
        const blob = new Blob([audioBuffer], { type: mimeType });
        formData.append('file', blob, 'audio.webm');
        formData.append('model', 'whisper-large-v3');
        formData.append('language', 'vi');
        formData.append(
          'prompt',
          'OfficePet, Hey Any, Hello Any, lịch làm việc, ghi chú lời nhắc, hẹn giờ tới 12 giờ, bật Pomodoro, phân tích kế hoạch làm việc, mở nhạc Lofi, cho pet ăn, uống nước'
        );

        const groqRes = await axios.post('https://api.groq.com/openai/v1/audio/transcriptions', formData, {
          headers: {
            Authorization: `Bearer ${GROQ_API_KEY}`
          },
          timeout: 12000
        });
        rawText = groqRes.data?.text || '';
        if (rawText) sttEngine = 'whisper-large-v3';
      } catch (err: any) {
        console.warn('Groq STT fallback failed:', err?.message || err);
      }
    }

    const transcript = rawText
      .replace(/^(văn bản|lời nói|nội dung|transcript):\s*/i, '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/^["'`]|["'`]$/g, '')
      .trim();

    return res.json({ transcript, sttEngine: sttEngine || 'none' });
  } catch (error: any) {
    console.error('STT proxy error:', error?.message || error);
    return res.status(500).json({ error: 'Nhận diện giọng nói thất bại', details: error?.message });
  }
});

router.use(requireAuth, requireUser);

router.patch('/name', async (req: AuthRequest, res: Response) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 24) {
    return res.status(400).json({ error: 'Tên thú cưng phải có từ 1 đến 24 ký tự.' });
  }

  try {
    const pet = await prisma.userPet.update({
      where: { userId: req.user!.id },
      data: { name },
      include: { petType: true, userItems: { where: { isEquipped: true }, include: { item: true } } }
    });
    res.json({ message: 'Đã đổi tên thú cưng.', pet: formatUserPet(pet) });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025') {
      return res.status(404).json({ error: 'Bạn chưa có thú cưng để đổi tên.' });
    }
    console.error('Could not rename pet:', error);
    res.status(500).json({ error: 'Không thể đổi tên thú cưng.' });
  }
});

/**
 * Create or Adopt a Pet (US-U01, US-U02)
 */
router.post('/select', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { typeId, name } = req.body;

    if (!typeId) {
      return res.status(400).json({ error: 'Vui lòng chọn loại thú cưng.' });
    }

    const petType = await prisma.petType.findFirst({
      where: {
        id: typeId,
        OR: [
          { isActive: true },
          { isShopEnabled: true },
          { ownedByUsers: { some: { userId } } }
        ]
      }
    });
    if (!petType) {
      return res.status(404).json({ error: 'Loài thú cưng này không tồn tại hoặc chưa xuất bản.' });
    }

    if (petType.isPurchaseRequired) {
      const ownership = await prisma.purchasedPetType.findUnique({
        where: { userId_petTypeId: { userId, petTypeId: typeId } }
      });
      if (!ownership) {
        return res.status(403).json({ error: 'Bạn cần mua thú cưng này trong cửa hàng trước khi sử dụng.' });
      }
    }

    const currentPet = await prisma.userPet.findUnique({
      where: { userId },
      select: { id: true, level: true, name: true }
    });
    const availableLevel = currentPet?.level || 1;
    if (petType.unlockLevel > availableLevel) {
      return res.status(403).json({
        error: `Cần thú cưng đạt cấp ${petType.unlockLevel} để mở khóa loài này.`
      });
    }

    const pet = await prisma.userPet.upsert({
      where: { userId },
      update: {
        typeId,
        ...(name ? { name } : {}),
        currentState: 'IDLE'
      },
      create: {
        userId,
        typeId,
        name: name || petType.name,
        level: 1,
        exp: 0,
        hunger: 80,
        happiness: 100,
        health: 100,
        currentState: 'IDLE',
        currentMode: 'RELAXED',
        dailyInteractionsLeft: DAILY_INTERACTIONS_LIMIT
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    res.json({ message: 'Chào mừng bé cưng mới!', pet: formatUserPet(pet) });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi chọn thú cưng.', details: error.message });
  }
});

/**
 * Feed Pet (US-U06)
 */
router.post('/feed', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (!pet) return res.status(404).json({ error: 'Không tìm thấy thú cưng.' });

    await checkAndResetDailyInteractions(pet);
    const interactionsLeft = Math.min(DAILY_INTERACTIONS_LIMIT, pet.dailyInteractionsLeft ?? DAILY_INTERACTIONS_LIMIT);
    const canGainExp = interactionsLeft > 0;

    const expBoostPercent = calculateExpBoostPercent(pet.userItems);
    const baseExp = canGainExp ? 50 : 0;
    const expGain = Math.round(baseExp * (100 + expBoostPercent) / 100);
    const newExp = pet.exp + expGain;
    const nextLevelExp = getExpForNextLevel(pet.level);

    const newHunger = Math.min(100, pet.hunger + 30);
    const newHappiness = Math.min(100, pet.happiness + 15);
    const nextInteractions = Math.max(0, interactionsLeft - 1);

    // Update Pet (accumulate EXP in tank so user can press Level Up button)
    const updated = await prisma.userPet.update({
      where: { id: pet.id },
      data: {
        hunger: newHunger,
        happiness: newHappiness,
        exp: newExp,
        dailyInteractionsLeft: nextInteractions,
        lastInteractionAt: new Date(),
        currentState: 'EATING'
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (expGain > 0) {
      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: expGain,
          source: 'FEED',
          description: 'Cho thú cưng ăn bữa ngon'
        }
      });

      if (pet.user.deptId) {
        await prisma.department.update({
          where: { id: pet.user.deptId },
          data: { gardenExp: { increment: expGain } }
        });
      }
    }

    // Track quest progress
    await QuestService.recordActionProgress(userId, 'FEED', 1);

    res.json({
      message: canGainExp
        ? `Cho ăn thành công! (+${expGain} EXP vào Bể chứa • Còn ${nextInteractions}/${DAILY_INTERACTIONS_LIMIT} lượt EXP hôm nay)`
        : `Bé cưng đã ăn no nê! (Đã đạt giới hạn ${DAILY_INTERACTIONS_LIMIT}/${DAILY_INTERACTIONS_LIMIT} lượt nhận EXP chăm sóc hôm nay)`,
      pet: {
        ...formatUserPet(updated),
        dailyInteractionsLeft: nextInteractions,
        dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
        nextLevelExp,
        expProgress: Math.min(100, Math.round((newExp / nextLevelExp) * 100))
      },
      didLevelUp: false,
      expGained: expGain,
      expBoostPercent,
      dailyInteractionsLeft: nextInteractions,
      dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
      dailyLimitReached: !canGainExp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi cho thú cưng ăn.', details: error.message });
  }
});

/**
 * Pet / Stroke Pet (Touch Interaction Feedback) (US-U06)
 */
router.post('/pet', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (!pet) return res.status(404).json({ error: 'Không tìm thấy thú cưng.' });

    await checkAndResetDailyInteractions(pet);
    const interactionsLeft = Math.min(DAILY_INTERACTIONS_LIMIT, pet.dailyInteractionsLeft ?? DAILY_INTERACTIONS_LIMIT);
    const canGainExp = interactionsLeft > 0;

    const expBoostPercent = calculateExpBoostPercent(pet.userItems);
    const baseExp = canGainExp ? 30 : 0;
    const expGain = Math.round(baseExp * (100 + expBoostPercent) / 100);
    const newExp = pet.exp + expGain;
    const nextLevelExp = getExpForNextLevel(pet.level);
    const nextInteractions = Math.max(0, interactionsLeft - 1);

    const updated = await prisma.userPet.update({
      where: { id: pet.id },
      data: {
        happiness: Math.min(100, pet.happiness + 25),
        exp: newExp,
        dailyInteractionsLeft: nextInteractions,
        lastInteractionAt: new Date(),
        currentState: 'PETTING'
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (expGain > 0) {
      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: expGain,
          source: 'PET',
          description: 'Vuốt ve âu yếm thú cưng'
        }
      });

      if (pet.user.deptId) {
        await prisma.department.update({
          where: { id: pet.user.deptId },
          data: { gardenExp: { increment: expGain } }
        });
      }
    }

    // Track quest progress
    await QuestService.recordActionProgress(userId, 'STROKE', 1);

    res.json({
      message: canGainExp
        ? `Bé cưng đang rất vui vẻ! (+${expGain} EXP vào Bể chứa • Còn ${nextInteractions}/${DAILY_INTERACTIONS_LIMIT} lượt EXP hôm nay)`
        : `Bé cưng rất thích được vuốt ve! (Đã đạt giới hạn ${DAILY_INTERACTIONS_LIMIT}/${DAILY_INTERACTIONS_LIMIT} lượt nhận EXP chăm sóc hôm nay)`,
      pet: {
        ...formatUserPet(updated),
        dailyInteractionsLeft: nextInteractions,
        dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
        nextLevelExp,
        expProgress: Math.min(100, Math.round((newExp / nextLevelExp) * 100))
      },
      didLevelUp: false,
      expGained: expGain,
      expBoostPercent,
      dailyInteractionsLeft: nextInteractions,
      dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
      dailyLimitReached: !canGainExp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi vuốt ve thú cưng.', details: error.message });
  }
});

/**
 * Manual Level Up from EXP Tank
 */
router.post('/level-up', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (!pet) return res.status(404).json({ error: 'Không tìm thấy thú cưng.' });

    const nextLevelExp = getExpForNextLevel(pet.level);
    if (pet.exp < nextLevelExp) {
      return res.status(400).json({
        error: `Bể chứa hiện có ${pet.exp}/${nextLevelExp} EXP. Cần thêm ${nextLevelExp - pet.exp} EXP nữa để thăng cấp!`
      });
    }

    const newLevel = pet.level + 1;
    const remainingExp = pet.exp - nextLevelExp;
    const newNextLevelExp = getExpForNextLevel(newLevel);

    const updated = await prisma.userPet.update({
      where: { id: pet.id },
      data: {
        level: newLevel,
        exp: remainingExp,
        currentState: 'EVOLVING'
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    res.json({
      message: `Thăng cấp thành công lên Cấp ${newLevel}!`,
      pet: {
        ...formatUserPet(updated),
        nextLevelExp: newNextLevelExp,
        expProgress: Math.min(100, Math.round((remainingExp / newNextLevelExp) * 100))
      },
      didLevelUp: true
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi thăng cấp thú cưng.', details: error.message });
  }
});

/**
 * Drink Water / Hydrate Interaction (US-U06)
 */
router.post('/drink', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (!pet) return res.status(404).json({ error: 'Không tìm thấy thú cưng.' });

    await checkAndResetDailyInteractions(pet);
    const interactionsLeft = Math.min(DAILY_INTERACTIONS_LIMIT, pet.dailyInteractionsLeft ?? DAILY_INTERACTIONS_LIMIT);
    const canGainExp = interactionsLeft > 0;

    const expBoostPercent = calculateExpBoostPercent(pet.userItems);
    const baseExp = canGainExp ? 20 : 0;
    const expGain = Math.round(baseExp * (100 + expBoostPercent) / 100);
    const newExp = pet.exp + expGain;
    const nextLevelExp = getExpForNextLevel(pet.level);
    const nextInteractions = Math.max(0, interactionsLeft - 1);

    const newHealth = Math.min(100, pet.health + 20);
    const newHappiness = Math.min(100, pet.happiness + 15);

    const updated = await prisma.userPet.update({
      where: { id: pet.id },
      data: {
        health: newHealth,
        happiness: newHappiness,
        exp: newExp,
        dailyInteractionsLeft: nextInteractions,
        lastInteractionAt: new Date(),
        currentState: 'DRINKING'
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    if (expGain > 0) {
      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: expGain,
          source: 'DRINK',
          description: 'Cùng uống nước bổ sung năng lượng'
        }
      });

      if (pet.user.deptId) {
        await prisma.department.update({
          where: { id: pet.user.deptId },
          data: { gardenExp: { increment: expGain } }
        });
      }
    }

    // Track quest progress
    await QuestService.recordActionProgress(userId, 'DRINK', 1);

    res.json({
      message: canGainExp
        ? `Đã cùng bé cưng uống nước! Sức khỏe +20 (+${expGain} EXP vào Bể chứa • Còn ${nextInteractions}/${DAILY_INTERACTIONS_LIMIT} lượt EXP hôm nay)`
        : `Đã cùng bé cưng uống nước thanh lọc cơ thể! Sức khỏe +20 (Đã đạt giới hạn ${DAILY_INTERACTIONS_LIMIT}/${DAILY_INTERACTIONS_LIMIT} lượt nhận EXP hôm nay)`,
      pet: {
        ...formatUserPet(updated),
        dailyInteractionsLeft: nextInteractions,
        dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
        nextLevelExp,
        expProgress: Math.min(100, Math.round((updated.exp / nextLevelExp) * 100))
      },
      didLevelUp: false,
      expGained: expGain,
      expBoostPercent,
      dailyInteractionsLeft: nextInteractions,
      dailyInteractionsLimit: DAILY_INTERACTIONS_LIMIT,
      dailyLimitReached: !canGainExp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi ghi nhận uống nước.', details: error.message });
  }
});

/**
 * Update Pet Animation State (11 Core states + legacy fallbacks)
 */
router.post('/state', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { state } = req.body;

    const validStates = [
      'IDLE', 'TYPING', 'SLEEPING', 'WAKING_UP', 'HAPPY', 'SAD', 'YAWNING',
      'HUNGRY', 'EATING', 'PETTING', 'DANCING', 'DRINKING', 'EXERCISING',
      'WAVING', 'THANKING', 'CELEBRATING', 'EVOLVING'
    ];

    if (!validStates.includes(state)) {
      return res.status(400).json({ error: `State không hợp lệ. Phải là một trong: ${validStates.join(', ')}` });
    }

    const stateFallbackMap: Record<string, string> = {
      CELEBRATING: 'HAPPY',
      THANKING: 'HAPPY',
      EVOLVING: 'HAPPY',
      EXERCISING: 'DANCING',
      YAWNING: 'SLEEPING',
      WAKING_UP: 'IDLE',
    };

    const userPet = await prisma.userPet.findUnique({
      where: { userId },
      include: { petType: true }
    });

    let resolvedState = state;
    if (userPet?.petType?.animations) {
      try {
        const anims = typeof userPet.petType.animations === 'string'
          ? JSON.parse(userPet.petType.animations)
          : userPet.petType.animations;
        if (!anims[state]) {
          resolvedState = stateFallbackMap[state] || state;
        }
      } catch {
        resolvedState = stateFallbackMap[state] || state;
      }
    }

    const updated = await prisma.userPet.update({
      where: { userId },
      data: { currentState: resolvedState }
    });

    if (resolvedState === 'DRINKING') {
      await QuestService.recordActionProgress(userId, 'DRINK', 1);
    }

    res.json({ message: 'Cập nhật trạng thái thành công!', currentState: updated.currentState });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi cập nhật trạng thái.', details: error.message });
  }
});

/**
 * Switch Working Mode (Strict / Relaxed) (US-U03)
 */
router.post('/mode', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { mode } = req.body;

    if (!['STRICT', 'RELAXED'].includes(mode)) {
      return res.status(400).json({ error: 'Chế độ phải là STRICT hoặc RELAXED.' });
    }

    const updated = await prisma.userPet.update({
      where: { userId },
      data: {
        currentMode: mode,
        currentState: mode === 'STRICT' ? 'TYPING' : 'IDLE'
      },
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    res.json({ message: `Đã chuyển sang Chế độ ${mode === 'STRICT' ? 'Nghiêm túc' : 'Thư giãn'}!`, pet: formatUserPet(updated) });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi chuyển chế độ.', details: error.message });
  }
});

/**
 * Update Desktop Overlay Transform (US-U02, US-U09)
 * Dimensions: 100px - 150px
 */
router.patch('/transform', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { positionX, positionY, scaleSize, isHidden } = req.body;

    const data: any = {};
    if (positionX !== undefined) data.positionX = Number(positionX);
    if (positionY !== undefined) data.positionY = Number(positionY);
    if (scaleSize !== undefined) data.scaleSize = scaleSize; // SMALL, MEDIUM, LARGE
    if (isHidden !== undefined) data.isHidden = Boolean(isHidden);

    const updated = await prisma.userPet.update({
      where: { userId },
      data,
      include: {
        petType: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    res.json({ message: 'Lưu vị trí thú cưng thành công!', pet: formatUserPet(updated) });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi lưu vị trí.', details: error.message });
  }
});

/**
 * Pomodoro Focus Session End (US-U11, US-U13)
 */
router.post('/session/finish', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { durationMinutes, mode, violationsCount } = req.body;

    const mins = Number(durationMinutes);
    const violations = Number(violationsCount ?? 0);
    if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
      return res.status(400).json({ error: 'Thời lượng phiên tập trung phải từ 1 đến 180 phút.' });
    }
    if (!['STRICT', 'RELAXED'].includes(mode)) {
      return res.status(400).json({ error: 'Chế độ phải là STRICT hoặc RELAXED.' });
    }
    if (!Number.isInteger(violations) || violations < 0) {
      return res.status(400).json({ error: 'Số lần mất tập trung không hợp lệ.' });
    }
    const focusScore = Math.max(0, 100 - violations * 10);

    const session = await prisma.workSession.create({
      data: {
        userId,
        mode,
        durationMinutes: mins,
        focusScore,
        violationsCount: violations,
        isCompleted: true,
        endTime: new Date()
      }
    });

    // Award EXP
    let expAward = Math.round(mins * 2);
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        userItems: { where: { isEquipped: true }, include: { item: true } }
      }
    });

    let expBoostPercent = 0;
    if (pet) {
      expBoostPercent = calculateExpBoostPercent(pet.userItems);
      expAward = Math.round(expAward * (100 + expBoostPercent) / 100);
      const totalExp = pet.exp + expAward;
      const nextLevelExp = getExpForNextLevel(pet.level);
      let newLevel = pet.level;
      let finalExp = totalExp;
      let didLevelUp = false;
      if (totalExp >= nextLevelExp) {
        newLevel += 1;
        finalExp = totalExp - nextLevelExp;
        didLevelUp = true;
      }

      await prisma.userPet.update({
        where: { id: pet.id },
        data: {
          exp: finalExp,
          level: newLevel,
          currentState: didLevelUp ? 'EVOLVING' : 'CELEBRATING'
        }
      });

      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: expAward,
          source: 'POMODORO',
          description: `Hoàn thành phiên làm việc ${mins} phút`
        }
      });

      if (pet.user.deptId) {
        await prisma.department.update({
          where: { id: pet.user.deptId },
          data: { gardenExp: { increment: expAward } }
        });
      }

      // Track quest progress
      await QuestService.recordActionProgress(userId, 'POMODORO', 1);
    }

    // Persist Daily Goal progress
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);

      const sessionHours = Number((mins / 60).toFixed(2));
      const existingGoal = await prisma.dailyGoal.findFirst({
        where: {
          userId,
          targetDate: { gte: todayStart, lte: todayEnd }
        }
      });

      if (existingGoal) {
        const newActual = Number((existingGoal.actualHours + sessionHours).toFixed(2));
        const isCompleted = newActual >= existingGoal.targetHours;
        await prisma.dailyGoal.update({
          where: { id: existingGoal.id },
          data: {
            actualHours: newActual,
            status: isCompleted ? 'COMPLETED' : 'IN_PROGRESS',
            streakCount: isCompleted && existingGoal.status !== 'COMPLETED' ? existingGoal.streakCount + 1 : existingGoal.streakCount
          }
        });
      } else {
        const isCompleted = sessionHours >= 4.0;
        await prisma.dailyGoal.create({
          data: {
            userId,
            targetDate: new Date(),
            targetHours: 4.0,
            actualHours: sessionHours,
            status: isCompleted ? 'COMPLETED' : 'IN_PROGRESS',
            streakCount: isCompleted ? 1 : 0
          }
        });
      }
    } catch (goalErr) {
      console.warn('Failed to update daily goal:', goalErr);
    }

    res.json({
      message: `Tuyệt vời! Bạn đã hoàn thành ${mins} phút tập trung!`,
      session,
      expAward,
      expBoostPercent
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi ghi nhận phiên làm việc.', details: error.message });
  }
});

/**
 * Get Personal Productivity Dashboard & Pomodoro Session Stats (Module 3 & 4)
 */
router.get('/sessions', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [todaySessions, recentSessions, latestGoal] = await Promise.all([
      prisma.workSession.findMany({
        where: {
          userId,
          isCompleted: true,
          startTime: { gte: startOfToday }
        },
        orderBy: { startTime: 'desc' }
      }),
      prisma.workSession.findMany({
        where: { userId, isCompleted: true },
        orderBy: { startTime: 'desc' },
        take: 10
      }),
      prisma.dailyGoal.findFirst({
        where: { userId },
        orderBy: { targetDate: 'desc' }
      })
    ]);

    const todayTotalMinutes = todaySessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
    const todaySessionCount = todaySessions.length;
    const avgFocusScore =
      todaySessionCount > 0
        ? Math.round(todaySessions.reduce((acc, s) => acc + (s.focusScore || 100), 0) / todaySessionCount)
        : 100;

    const targetHours = latestGoal?.targetHours || 4.0;
    const streakDays = latestGoal?.streakCount || (todaySessionCount > 0 ? 1 : 0);

    res.json({
      todayTotalMinutes,
      todaySessionCount,
      avgFocusScore,
      targetHours,
      streakDays,
      recentSessions
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải thống kê phiên làm việc.', details: error.message });
  }
});

/**
 * Update Daily Focus Goal (Module 3 - Daily Focus Goal Setting)
 */
router.post('/daily-goal', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const targetHours = Math.max(0.5, Math.min(16, Number(req.body.targetHours) || 4.0));

    const existingGoal = await prisma.dailyGoal.findFirst({
      where: { userId },
      orderBy: { targetDate: 'desc' }
    });

    const updatedGoal = existingGoal
      ? await prisma.dailyGoal.update({
          where: { id: existingGoal.id },
          data: { targetHours }
        })
      : await prisma.dailyGoal.create({
          data: {
            userId,
            targetHours,
            actualHours: 0,
            streakCount: 1,
            status: 'IN_PROGRESS'
          }
        });

    res.json({
      message: `Đã cập nhật mục tiêu tập trung hàng ngày: ${targetHours} giờ!`,
      goal: updatedGoal
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi cập nhật mục tiêu tập trung.', details: error.message });
  }
});

/**
 * AI Companion Chat (US-U23, US-U21)
 */
router.post('/chat', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    const fastVoice = Boolean(req.body.fastVoice);
    const voiceReasoning = Boolean(req.body.voiceReasoning);
    const clientLocalNow = typeof req.body.clientLocalNow === 'string' ? req.body.clientLocalNow.trim().slice(0, 120) : undefined;

    if (!message || message.length > 2000) {
      return res.status(400).json({ error: 'Vui lòng nhập tin nhắn.' });
    }
    const pet = await prisma.userPet.findUnique({
      where: { userId },
      select: { id: true }
    });
    if (!pet) {
      return res.status(409).json({ error: 'Hãy chọn thú cưng trước khi bắt đầu trò chuyện.' });
    }

    const aiResult = await AIService.chatWithPet(userId, message, fastVoice, {
      voiceReasoning,
      clientLocalNow
    });

    // If petStateChange specified, update pet
    if (aiResult.petStateChange) {
      await prisma.userPet.update({
        where: { userId },
        data: { currentState: aiResult.petStateChange }
      });
    }

    // Track quest progress
    await QuestService.recordActionProgress(userId, 'CHAT', 1);

    res.json(aiResult);
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi trò chuyện cùng AI.', details: error.message });
  }
});

/**
 * Get AI Chat History (US-U23)
 */
router.get('/chat/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const history = await prisma.aIChatHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      take: 50
    });

    res.json(history.map(item => ({
      id: item.id,
      sender: item.role === 'assistant' ? 'pet' : 'user',
      text: item.message,
      timestamp: new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: item.createdAt
    })));
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải lịch sử chat.', details: error.message });
  }
});

/**
 * Clear AI Chat History
 */
router.delete('/chat/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    await prisma.aIChatHistory.deleteMany({ where: { userId } });
    res.json({ message: 'Đã làm mới lịch sử trò chuyện.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi xóa lịch sử chat.', details: error.message });
  }
});

/**
 * Get AI Brain Configuration, Training Knowledge & Long-Term Memory
 */
router.get('/ai-brain', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const data = await AIService.getBrainConfigAndTraining(userId);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải dữ liệu não bộ AI.', details: error.message });
  }
});

/**
 * Update AI Brain Configuration (Persona, Intelligence Mode, Auto-Memory, Custom Gemini Key)
 */
router.post('/ai-brain/config', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { customPersona, intelligenceMode, autoLearnMemory, customGeminiKey } = req.body;
    const updated = await AIService.updateBrainConfig(userId, {
      customPersona,
      intelligenceMode,
      autoLearnMemory,
      customGeminiKey
    });
    res.json({
      message: 'Đã lưu cấu hình não bộ AI thành công!',
      ...updated
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi cập nhật cấu hình AI.', details: error.message });
  }
});

/**
 * Train AI with a new Q&A Pair, Long-Term Memory Fact, or Knowledge Document (+15 EXP)
 */
router.post('/ai-brain/train', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { category, triggerInput, idealResponse } = req.body;

    if (!triggerInput?.trim() || !idealResponse?.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ câu hỏi/chủ đề và nội dung huấn luyện.' });
    }

    const item = await AIService.addTrainingItem(
      userId,
      category || 'QA_PAIR',
      triggerInput,
      idealResponse
    );

    // Reward +15 EXP to user's pet for training its brain
    const pet = await prisma.userPet.findUnique({ where: { userId } });
    if (pet) {
      await prisma.userPet.update({
        where: { id: pet.id },
        data: {
          exp: { increment: 15 },
          happiness: Math.min(100, pet.happiness + 5)
        }
      });
    }

    const brainData = await AIService.getBrainConfigAndTraining(userId);
    res.json({
      message: 'Đã nạp kiến thức mới vào não bộ AI (+15 EXP)! 🧠✨',
      item,
      ...brainData
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi huấn luyện AI.', details: error.message });
  }
});

/**
 * Delete an AI Training / Memory Item
 */
router.delete('/ai-brain/train/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    await AIService.deleteTrainingItem(userId, req.params.id);
    const brainData = await AIService.getBrainConfigAndTraining(userId);
    res.json({
      message: 'Đã xóa mục huấn luyện khỏi bộ nhớ AI.',
      ...brainData
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi xóa mục huấn luyện AI.', details: error.message });
  }
});

/**
 * Morning Mood Check-in (US-U28)
 */
router.post('/mood', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { score, note } = req.body;

    if (!score || score < 1 || score > 5) {
      return res.status(400).json({ error: 'Điểm tâm trạng từ 1 đến 5.' });
    }

    const aiRec = await AIService.getMoodRecommendation(userId, score, note);

    const moodLog = await prisma.moodLog.create({
      data: {
        userId,
        score,
        note,
        aiRecommendation: aiRec
      }
    });

    res.json({
      message: 'Ghi nhận tâm trạng thành công!',
      moodLog,
      aiRecommendation: aiRec
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi lưu tâm trạng.', details: error.message });
  }
});

/**
 * Department EXP Leaderboard (US-U08)
 */
router.get('/leaderboard', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.deptId) {
      return res.status(400).json({ error: 'Người dùng chưa thuộc phòng ban nào.' });
    }

    // Aggregate EXP by user in this department
    const records = await prisma.eXPRecord.groupBy({
      by: ['userId'],
      where: { deptId: user.deptId, source: { not: 'SHOP_PURCHASE' } },
      _sum: { amount: true },
      orderBy: {
        _sum: { amount: 'desc' }
      }
    });

    // Populate user details
    const userIds = records.map(r => r.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      include: {
        userPet: { include: { petType: true } }
      }
    });

    const userMap = new Map(users.map(u => [u.id, u]));

    const leaderboard = records.map((r, index) => {
      const u = userMap.get(r.userId);
      return {
        rank: index + 1,
        userId: r.userId,
        fullName: u?.fullName || 'Đồng nghiệp',
        avatarUrl: u?.avatarUrl,
        petName: u?.userPet?.name || 'Pet',
        petType: u?.userPet?.petType?.name || 'Pixel Pet',
        totalExp: r._sum.amount || 0,
        isCurrentUser: r.userId === userId
      };
    });

    const top10 = leaderboard.slice(0, 10);
    const currentUserRank = leaderboard.find(l => l.isCurrentUser);

    res.json({
      top10,
      currentUserRank,
      totalParticipants: leaderboard.length
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải bảng xếp hạng.', details: error.message });
  }
});

export default router;
