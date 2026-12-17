import { Router, Response } from 'express';
import { prisma } from '../utils/prisma';
import { ensureGardenOrnamentsTable, getGardenTreeConfigSnapshot } from '../utils/gardenOrnaments';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { formatPetType } from '../utils/jsonHelper';
import {
  ensureUserRoomSession,
  getRoomCategoryInfo,
  getRoomMetadata,
  getUserRoomAccessInfo,
  recordUserVisitRoom
} from './departments';
import { QuestService } from '../services/questService';
import { io } from '../server';

const router = Router();

// ===================================================================
// Cây Thông Chung: quả cầu treo lên cây (mỗi vị trí/slot chỉ có 1 quả)
// ===================================================================
export const ORNAMENT_STYLES = [
  'red',
  'gold',
  'blue',
  'pink',
  'green_stripe',
  'candy',
  'gold_pattern',
  'snowflake'
] as const;
const MAX_ORNAMENT_SLOTS = 20;
const MAX_ORNAMENTS_PER_USER = 2;
const MAX_WISH_LENGTH = 80;
const ORNAMENT_HANG_EXP = 10;
const ORNAMENT_BLESS_EXP = 5;

function getOrnamentSlotCount(gardenLevel: number) {
  return Math.min(MAX_ORNAMENT_SLOTS, 5 + Math.max(1, gardenLevel) * 3);
}

function parseBlessedBy(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

type OrnamentRow = {
  id: string;
  userId: string;
  userName: string;
  style: string;
  slot: number;
  wish: string;
  hearts: number;
  blessedBy: string | null;
  createdAt: Date;
};

function formatOrnament(row: OrnamentRow, viewerId: string, ownerCanModerate = false) {
  const blessedBy = parseBlessedBy(row.blessedBy);
  const isMine = row.userId === viewerId;
  return {
    id: row.id,
    userId: row.userId,
    userName: row.userName,
    style: row.style,
    slot: row.slot,
    wish: row.wish,
    hearts: row.hearts,
    createdAt: row.createdAt,
    isMine,
    canRemove: isMine || ownerCanModerate,
    hasBlessed: blessedBy.includes(viewerId)
  };
}

/** Cộng EXP cho Cây Chung của phòng, tự xử lý lên cấp. */
async function addGardenExp(deptId: string, amount: number) {
  const dept = await prisma.department.findUniqueOrThrow({ where: { id: deptId } });
  const expNeeded = dept.gardenLevel * 1000;
  const total = dept.gardenExp + amount;
  const didLevelUp = total >= expNeeded;
  return {
    didLevelUp,
    dept: await prisma.department.update({
      where: { id: deptId },
      data: {
        gardenExp: didLevelUp ? total - expNeeded : total,
        gardenLevel: didLevelUp ? dept.gardenLevel + 1 : dept.gardenLevel
      }
    })
  };
}

function getGardenBuffMultiplier(level: number) {
  if (level >= 5) return 1.8;
  if (level >= 3) return 1.5;
  if (level >= 2) return 1.2;
  return 1.0;
}

async function guardTreeAvailable(deptId: string): Promise<string | null> {
  const [cfg, meta] = await Promise.all([
    getGardenTreeConfigSnapshot(),
    getRoomMetadata(deptId)
  ]);
  if (!cfg.featureEnabled) {
    return 'Tính năng Cây Chung đang được Quản trị viên tạm tắt trên hệ thống.';
  }
  const activeTrees = cfg.treeTypes.filter(t => t.isActive);
  if (activeTrees.length === 0) {
    return 'Hiện chưa có loại cây nào được Quản trị viên bật hiển thị.';
  }
  const roomTreeEnabled = meta?.tree_enabled === undefined ? true : Number(meta.tree_enabled) !== 0;
  if (!roomTreeEnabled) {
    return 'Chủ phòng đã tắt hiển thị Cây Chung trong phòng này.';
  }
  return null;
}

/**
 * Get Shared Virtual Garden info for a room (Main Room or Visited Room via ?deptId=...)
 */
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, deptId: true }
    });

    const requestedDeptId =
      typeof req.query.deptId === 'string' && req.query.deptId.trim()
        ? req.query.deptId.trim()
        : user?.deptId || '';

    if (!user || !requestedDeptId) {
      return res.status(400).json({ error: 'Người dùng chưa chọn phòng nào để xem.' });
    }

    const dept = await prisma.department.findUnique({
      where: { id: requestedDeptId },
      include: { background: true }
    });
    if (!dept) {
      return res.status(404).json({ error: 'Phòng này không tồn tại hoặc đã được Chủ phòng giải tán.' });
    }

    const access = await getUserRoomAccessInfo(userId, dept.id);
    if (!access.canView) {
      return res.status(403).json({
        error: 'Phòng này có mật khẩu bảo vệ. Vui lòng nhập mật khẩu để xem phòng.',
        requiresPassword: true,
        deptId: dept.id,
        roomName: dept.name
      });
    }

    // Nếu người dùng mở xem một phòng công khai không phải Phòng chính, ghi nhận vào danh sách đang ghé thăm
    if (!access.isMainRoom && !access.isVisiting) {
      await recordUserVisitRoom(userId, dept.id);
    }

    const [roomSession, meta, ownerUser] = await Promise.all([
      ensureUserRoomSession(userId, dept.id),
      getRoomMetadata(dept.id),
      access.ownerId
        ? prisma.user.findUnique({ where: { id: access.ownerId }, select: { id: true, fullName: true } })
        : Promise.resolve(null)
    ]);
    const cat = getRoomCategoryInfo(meta?.topic_id || dept.themeId);

    // Fetch all pets of official members in this department
    const memberPets = await prisma.userPet.findMany({
      where: {
        user: { deptId: dept.id }
      },
      include: {
        petType: true,
        user: {
          select: { id: true, fullName: true, avatarUrl: true }
        }
      }
    });

    const expNeededForNextLevel = dept.gardenLevel * 1000;
    const buffMultiplier = getGardenBuffMultiplier(dept.gardenLevel);
    await ensureGardenOrnamentsTable();
    const ornamentRows = await prisma.gardenTreeOrnament.findMany({
      where: { deptId: dept.id },
      orderBy: { createdAt: 'asc' }
    });

    const effectiveRole = access.isMainRoom ? access.myRole : 'VISITOR';
    const ownerCanModerate = !access.isSystemRoom && effectiveRole === 'OWNER';
    const canChangeBackground = access.isSystemRoom
      ? access.isMainRoom
      : effectiveRole === 'OWNER' || effectiveRole === 'DEPUTY';

    const treeCfg = await getGardenTreeConfigSnapshot();
    const activeTreeTypes = treeCfg.treeTypes.filter(t => t.isActive);
    const roomTreeEnabled = meta?.tree_enabled === undefined ? true : Number(meta.tree_enabled) !== 0;
    const preferredTreeId = meta?.tree_type_id || treeCfg.defaultTreeTypeId;
    const activeTreeType =
      activeTreeTypes.find(t => t.id === preferredTreeId) ||
      activeTreeTypes.find(t => t.id === treeCfg.defaultTreeTypeId) ||
      activeTreeTypes[0] ||
      null;
    const treeVisible = treeCfg.featureEnabled && roomTreeEnabled && activeTreeType !== null;
    const activeOrnaments = treeCfg.ornaments.filter(o => o.isActive);

    res.json({
      treeFeatureEnabled: treeCfg.featureEnabled,
      roomTreeEnabled,
      treeVisible,
      activeTreeType,
      availableTreeTypes: activeTreeTypes,
      ornamentCatalog: activeOrnaments,
      allOrnamentCatalog: treeCfg.ornaments,
      ornamentSlots: getOrnamentSlotCount(dept.gardenLevel),
      ornaments: ornamentRows.map(o => formatOrnament(o, userId, ownerCanModerate)),
      departmentId: dept.id,
      departmentName: dept.name,
      inviteCode: dept.inviteCode,
      isSystemRoom: access.isSystemRoom,
      hasPassword: access.hasPassword,
      ownerId: access.ownerId,
      ownerName: ownerUser?.fullName || null,
      myRole: effectiveRole,
      isVisitor: !access.isMainRoom,
      canContribute: access.canContribute,
      canManageRoom: ownerCanModerate,
      canModerateMembers: !access.isSystemRoom && (effectiveRole === 'OWNER' || effectiveRole === 'DEPUTY'),
      canChangeBackground,
      themeId: cat.id,
      themeLabel: cat.label,
      themeIcon: cat.icon,
      likesCount: roomSession.likesCount,
      hasLiked: roomSession.hasLiked,
      joinedAt: roomSession.joinedAt,
      elapsedSeconds: roomSession.elapsedSeconds,
      remainingSeconds: roomSession.remainingSeconds,
      canLike: access.canContribute && roomSession.canLike,
      gardenLevel: dept.gardenLevel,
      gardenExp: dept.gardenExp,
      expNeededForNextLevel,
      expProgress: Math.min(100, Math.round((dept.gardenExp / expNeededForNextLevel) * 100)),
      buffMultiplier,
      background: dept.background || {
        id: 'default_spring',
        name: 'Khu Vườn Mùa Xuân',
        imageUrl: '/backgrounds/garden_spring.png'
      },
      pets: memberPets.map(p => ({
        id: p.id,
        name: p.name,
        level: p.level,
        ownerId: p.userId,
        ownerName: p.user.fullName,
        ownerAvatar: p.user.avatarUrl,
        currentState: p.currentState,
        currentMode: p.currentMode,
        positionX: p.positionX,
        positionY: p.positionY,
        petType: formatPetType(p.petType),
        isCurrentUsersPet: p.userId === userId
      }))
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải Khu vườn ảo phòng ban.', details: error.message });
  }
});

/**
 * List pixel-art backgrounds available for users to select
 */
router.get('/backgrounds', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { deptId: true }
    });
    if (!user?.deptId) return res.json([]);

    const backgrounds = await prisma.gardenBackground.findMany({
      where: {
        isActive: true,
        OR: [
          { ownedByDepartments: { some: { departmentId: user.deptId } } },
          { departments: { some: { id: user.deptId } } }
        ]
      },
      orderBy: [{ isRecommended: 'desc' }, { createdAt: 'desc' }]
    });
    res.json(backgrounds);
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tải danh sách bối cảnh.', details: error.message });
  }
});

/**
 * Set the Shared Garden background for user's department
 */
router.post('/background', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { backgroundId } = req.body;

    if (!backgroundId) {
      return res.status(400).json({ error: 'Vui lòng chọn bối cảnh.' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    const targetDeptId = typeof req.body.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user?.deptId;
    if (!user?.deptId || targetDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Khách ghé thăm phòng chỉ được xem, không được đổi bối cảnh phòng.'
      });
    }
    const access = await getUserRoomAccessInfo(userId, user.deptId);
    if (!access.isSystemRoom && access.myRole !== 'OWNER' && access.myRole !== 'DEPUTY') {
      return res.status(403).json({
        error: 'Trong phòng cá nhân, chỉ Chủ phòng hoặc Phó phòng mới có quyền đổi bối cảnh khu vườn.'
      });
    }

    const bg = await prisma.gardenBackground.findUnique({ where: { id: backgroundId, isActive: true } });
    if (!bg) {
      return res.status(404).json({ error: 'Không tìm thấy bối cảnh này.' });
    }

    const owned = await prisma.departmentBackground.findUnique({
      where: {
        departmentId_backgroundId: {
          departmentId: user.deptId,
          backgroundId
        }
      }
    });
    const department = await prisma.department.findUnique({
      where: { id: user.deptId },
      select: { backgroundId: true }
    });
    if (!owned && department?.backgroundId !== backgroundId) {
      return res.status(403).json({ error: 'Phòng chung chưa sở hữu bối cảnh này. Hãy mua tại Cửa hàng.' });
    }

    const updatedDept = await prisma.department.update({
      where: { id: user.deptId },
      data: { backgroundId },
      include: { background: true }
    });

    res.json({
      message: `Đã đổi không gian Khu vườn chung sang "${bg.name}"!`,
      department: updatedDept
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi đổi bối cảnh khu vườn.', details: error.message });
  }
});

/**
 * Send Gift to a Colleague's Pet (US-U12)
 */
router.post('/gift', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const senderId = req.user!.id;
    const { receiverId, itemId, message } = req.body;

    if (!receiverId || !itemId) {
      return res.status(400).json({ error: 'Vui lòng chọn đồng nghiệp và quà tặng.' });
    }

    if (senderId === receiverId) {
      return res.status(400).json({ error: 'Bạn không thể tự gửi quà cho chính mình.' });
    }

    const sender = await prisma.user.findUnique({ where: { id: senderId } });
    const targetDeptId = typeof req.body.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : sender?.deptId;
    if (!sender?.deptId || targetDeptId !== sender.deptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không được tặng quà cống hiến EXP cho phòng này.'
      });
    }

    const gift = await prisma.gift.create({
      data: {
        senderId,
        receiverId,
        itemId,
        message
      },
      include: {
        item: true,
        receiver: {
          select: { fullName: true }
        }
      }
    });

    // Add EXP to Department Garden
    if (sender?.deptId) {
      const updatedDept = await prisma.department.update({
        where: { id: sender.deptId },
        data: { gardenExp: { increment: 20 } }
      });
      io.to(`garden_${sender.deptId}`).emit('garden_tree_interaction', {
        type: 'GIFT',
        userId: senderId,
        userName: sender.fullName,
        gardenExp: updatedDept.gardenExp,
        gardenLevel: updatedDept.gardenLevel
      });
    }

    await QuestService.recordActionProgress(senderId, 'GARDEN', 1);

    res.status(201).json({
      message: `Đã gửi ${gift.item.name} tặng bé cưng của bạn ${gift.receiver.fullName}!`,
      gift
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi gửi quà.', details: error.message });
  }
});

/**
 * Water Shared Virtual Garden (US-U17)
 */
router.post('/water', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        department: true,
        userPet: true
      }
    });

    const requestedDeptId = typeof req.body?.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user?.deptId;
    if (!user || !user.deptId || !user.department || requestedDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không thể tưới cây cống hiến EXP!'
      });
    }

    const dept = user.department;
    const treeBlockedMsg = await guardTreeAvailable(dept.id);
    if (treeBlockedMsg) {
      return res.status(403).json({ error: treeBlockedMsg });
    }
    const gardenExpGain = 25;
    const petExpGain = 15;
    const newGardenExp = dept.gardenExp + gardenExpGain;
    const expNeeded = dept.gardenLevel * 1000;
    let newGardenLevel = dept.gardenLevel;
    let didLevelUp = false;

    if (newGardenExp >= expNeeded) {
      newGardenLevel += 1;
      didLevelUp = true;
    }

    const updatedDept = await prisma.department.update({
      where: { id: dept.id },
      data: {
        gardenExp: didLevelUp ? newGardenExp - expNeeded : newGardenExp,
        gardenLevel: newGardenLevel
      }
    });

    // Award pet exp & happiness if user has pet
    if (user.userPet) {
      await prisma.userPet.update({
        where: { id: user.userPet.id },
        data: {
          happiness: Math.min(100, user.userPet.happiness + 10),
          exp: user.userPet.exp + petExpGain,
          currentState: 'HAPPY'
        }
      });

      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: user.userPet.id,
          deptId: dept.id,
          amount: petExpGain,
          source: 'GARDEN_WATER',
          description: 'Tưới nước chăm sóc Cây Thần khu vườn chung phòng ban'
        }
      });
    }

    await QuestService.recordActionProgress(userId, 'GARDEN', 1);

    io.to(`garden_${dept.id}`).emit('garden_tree_interaction', {
      type: 'WATER',
      userId,
      userName: user.fullName,
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });

    res.json({
      message: didLevelUp
        ? `🌸 Tuyệt vời! Cây Thần Khu vườn chung "${dept.name}" đã tiến hóa lên Cấp ${newGardenLevel}!`
        : `💧 Bạn đã tưới nước cho Cây Thần khu vườn! Nhận thêm +${gardenExpGain} EXP Khu Vườn và +${petExpGain} EXP vào Bể chứa Bé cưng.`,
      gardenLevel: updatedDept.gardenLevel,
      gardenExp: updatedDept.gardenExp,
      petExpGain,
      didLevelUp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi tưới cây khu vườn.', details: error.message });
  }
});

/**
 * Send Hearts to Shared Garden & Member Pets (US-U17)
 */
router.post('/heart', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        department: true,
        userPet: true
      }
    });

    const requestedHeartDeptId = typeof req.body?.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user?.deptId;
    if (!user || !user.deptId || !user.department || requestedHeartDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không thể thả tim cống hiến EXP!'
      });
    }

    const dept = user.department;
    const treeBlockedMsg = await guardTreeAvailable(dept.id);
    if (treeBlockedMsg) {
      return res.status(403).json({ error: treeBlockedMsg });
    }
    const gardenExpGain = 15;
    const newGardenExp = dept.gardenExp + gardenExpGain;
    const expNeeded = dept.gardenLevel * 1000;
    let newGardenLevel = dept.gardenLevel;
    let didLevelUp = false;

    if (newGardenExp >= expNeeded) {
      newGardenLevel += 1;
      didLevelUp = true;
    }

    const updatedDept = await prisma.department.update({
      where: { id: dept.id },
      data: {
        gardenExp: didLevelUp ? newGardenExp - expNeeded : newGardenExp,
        gardenLevel: newGardenLevel
      }
    });

    // Spread happiness to all pets in the department
    await prisma.userPet.updateMany({
      where: { user: { deptId: dept.id } },
      data: {
        happiness: 100
      }
    });

    if (user.userPet) {
      await prisma.eXPRecord.create({
        data: {
          userId,
          petId: user.userPet.id,
          deptId: dept.id,
          amount: gardenExpGain,
          source: 'GARDEN_HEART',
          description: 'Thả tim chúc phúc Cây Thần lan tỏa năng lượng tích cực cho cả phòng ban'
        }
      });
    }

    await QuestService.recordActionProgress(userId, 'GARDEN', 1);

    io.to(`garden_${dept.id}`).emit('garden_tree_interaction', {
      type: 'HEART',
      userId,
      userName: user.fullName,
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });

    res.json({
      message: '💖 Bạn đã thả tim chúc phúc Cây Thần! Tất cả thú cưng trong phòng đã hồi phục 100% Hạnh phúc (+15 EXP Khu vườn)!',
      gardenLevel: updatedDept.gardenLevel,
      gardenExp: updatedDept.gardenExp,
      didLevelUp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi thả tim khu vườn.', details: error.message });
  }
});

/**
 * Treo quả cầu lên Cây Thông Chung kèm lời chúc
 */
router.post('/ornaments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureGardenOrnamentsTable();
    const userId = req.user!.id;
    const style = String(req.body?.style ?? '');
    const slot = Number(req.body?.slot);
    const wish = String(req.body?.wish ?? '').trim();

    const treeCfg = await getGardenTreeConfigSnapshot();
    const validOrnament = treeCfg.ornaments.find(o => o.id === style && o.isActive);
    if (!validOrnament) {
      return res.status(400).json({ error: 'Mẫu đồ treo này không tồn tại hoặc đang bị tạm tắt.' });
    }
    if (!wish || wish.length > MAX_WISH_LENGTH) {
      return res.status(400).json({ error: `Lời chúc phải từ 1 đến ${MAX_WISH_LENGTH} ký tự.` });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { department: true }
    });
    const requestedOrnDeptId = typeof req.body?.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user?.deptId;
    if (!user?.deptId || !user.department || requestedOrnDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không thể treo quả cầu cống hiến!'
      });
    }
    const dept = user.department;
    const treeBlockedMsg = await guardTreeAvailable(dept.id);
    if (treeBlockedMsg) {
      return res.status(403).json({ error: treeBlockedMsg });
    }
    const slotCount = getOrnamentSlotCount(dept.gardenLevel);
    if (!Number.isInteger(slot) || slot < 0 || slot >= slotCount) {
      return res.status(400).json({ error: 'Nhánh cây này chưa mở khóa. Hãy nâng cấp Cây lên!' });
    }

    const mineCount = await prisma.gardenTreeOrnament.count({ where: { deptId: dept.id, userId } });
    if (mineCount >= MAX_ORNAMENTS_PER_USER) {
      return res.status(400).json({
        error: `Mỗi người chỉ được treo tối đa ${MAX_ORNAMENTS_PER_USER} quả cầu. Hãy gỡ bớt một quả để treo quả mới.`
      });
    }

    let created: OrnamentRow;
    try {
      created = await prisma.gardenTreeOrnament.create({
        data: { deptId: dept.id, userId, userName: user.fullName, style, slot, wish }
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return res.status(409).json({ error: 'Nhánh này vừa có người treo quả khác, hãy chọn nhánh trống nhé.' });
      }
      throw err;
    }

    const { dept: updatedDept, didLevelUp } = await addGardenExp(dept.id, ORNAMENT_HANG_EXP);
    await QuestService.recordActionProgress(userId, 'GARDEN', 1);

    io.to(`garden_${dept.id}`).emit('garden_tree_ornaments_updated', {
      action: 'ADDED',
      actorId: userId,
      actorName: user.fullName,
      ornamentId: created.id,
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });

    res.status(201).json({
      message: `🎄 Đã treo quả cầu lên Cây Thông Chung! +${ORNAMENT_HANG_EXP} EXP Khu vườn.`,
      ornament: formatOrnament(created, userId),
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi treo quả cầu.', details: error.message });
  }
});

/**
 * Gỡ quả cầu của chính mình khỏi Cây Thông Chung
 */
router.delete('/ornaments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureGardenOrnamentsTable();
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user?.deptId) {
      return res.status(400).json({ error: 'Người dùng chưa được phân vào phòng nào.' });
    }

    const ornament = await prisma.gardenTreeOrnament.findUnique({ where: { id: req.params.id } });
    if (!ornament || ornament.deptId !== user.deptId) {
      return res.status(404).json({ error: 'Không tìm thấy quả cầu này trong phòng chính của bạn.' });
    }
    const access = await getUserRoomAccessInfo(userId, user.deptId);
    const isRoomOwner = !access.isSystemRoom && access.myRole === 'OWNER';
    if (ornament.userId !== userId && !isRoomOwner) {
      return res.status(403).json({ error: 'Chỉ người treo quả cầu hoặc Chủ phòng cá nhân mới được gỡ quả cầu này.' });
    }

    await prisma.gardenTreeOrnament.delete({ where: { id: ornament.id } });
    io.to(`garden_${user.deptId}`).emit('garden_tree_ornaments_updated', {
      action: 'REMOVED',
      actorId: userId,
      actorName: user.fullName,
      ornamentId: ornament.id
    });

    res.json({ message: 'Đã gỡ quả cầu khỏi cây.', ornamentId: ornament.id });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi gỡ quả cầu.', details: error.message });
  }
});

/**
 * Thả tim chúc phúc cho lời chúc trên một quả cầu (mỗi người 1 lần / quả)
 */
router.post('/ornaments/:id/bless', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureGardenOrnamentsTable();
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const requestedBlessDeptId = typeof req.body?.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user?.deptId;
    if (!user?.deptId || requestedBlessDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Khách ghé thăm phòng chỉ được xem lời chúc, không được thả tim cống hiến EXP!'
      });
    }

    const ornament = await prisma.gardenTreeOrnament.findUnique({ where: { id: req.params.id } });
    if (!ornament || ornament.deptId !== user.deptId) {
      return res.status(404).json({ error: 'Không tìm thấy quả cầu này.' });
    }
    if (ornament.userId === userId) {
      return res.status(400).json({ error: 'Bạn không thể tự thả tim cho quả cầu của mình.' });
    }
    const blessedBy = parseBlessedBy(ornament.blessedBy);
    if (blessedBy.includes(userId)) {
      return res.status(409).json({ error: 'Bạn đã thả tim cho quả cầu này rồi.' });
    }

    const updated = await prisma.gardenTreeOrnament.update({
      where: { id: ornament.id },
      data: { hearts: { increment: 1 }, blessedBy: JSON.stringify([...blessedBy, userId]) }
    });
    const { dept: updatedDept, didLevelUp } = await addGardenExp(user.deptId, ORNAMENT_BLESS_EXP);
    await QuestService.recordActionProgress(userId, 'GARDEN', 1);

    io.to(`garden_${user.deptId}`).emit('garden_tree_ornaments_updated', {
      action: 'BLESSED',
      actorId: userId,
      actorName: user.fullName,
      ornamentId: ornament.id,
      hearts: updated.hearts,
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });

    res.json({
      message: `💖 Đã gửi tim chúc phúc tới ${ornament.userName}! +${ORNAMENT_BLESS_EXP} EXP Khu vườn.`,
      ornament: formatOrnament(updated, userId),
      gardenExp: updatedDept.gardenExp,
      gardenLevel: updatedDept.gardenLevel,
      didLevelUp
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Lỗi thả tim quả cầu.', details: error.message });
  }
});

export default router;
