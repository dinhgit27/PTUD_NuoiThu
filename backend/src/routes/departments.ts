import { Router, Response } from 'express';
import { randomBytes, randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import { prisma } from '../utils/prisma';
import { ensureGardenOrnamentsTable, getGardenTreeConfigSnapshot } from '../utils/gardenOrnaments';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

export type MainRoomType = 'RELAX' | 'FOCUS';
export type CoreRoomTopicId = 'WORK' | 'STUDY' | 'CHILL' | 'CREATIVE' | 'SOCIAL';
export type RoomTopicId = CoreRoomTopicId | 'RELAX' | 'FOCUS';
export type RoomMemberRole = 'OWNER' | 'DEPUTY' | 'MEMBER' | 'VISITOR' | 'NONE';

export interface RoomCategoryDetail {
  id: CoreRoomTopicId;
  roomType: MainRoomType;
  label: string;
  icon: string;
  badgeClass: string;
  description: string;
  workHours: string;
  bgKeyword: string;
  keywords: string[];
}

export const ROOM_CATEGORIES: Record<CoreRoomTopicId, RoomCategoryDetail> = {
  WORK: {
    id: 'WORK',
    roomType: 'FOCUS',
    label: 'Làm việc',
    icon: '💼',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    description: 'Tập trung làm việc, chạy deadline, coding & năng suất công sở',
    workHours: '08:00 - 22:00',
    bgKeyword: 'Cây Xanh',
    keywords: ['làm việc', 'công việc', 'code', 'coding', 'deadline', 'work', 'focus', 'tập trung']
  },
  STUDY: {
    id: 'STUDY',
    roomType: 'FOCUS',
    label: 'Học tập',
    icon: '📚',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    description: 'Tự học, đọc sách, ôn thi & nghiên cứu tài liệu yên tĩnh',
    workHours: '07:00 - 23:00',
    bgKeyword: 'Cafe',
    keywords: ['học tập', 'học bài', 'ôn thi', 'đọc sách', 'study', 'thư viện']
  },
  CHILL: {
    id: 'CHILL',
    roomType: 'RELAX',
    label: 'Thư giãn',
    icon: '☕',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Nghe nhạc Lofi, nghỉ ngơi xả stress & thưởng trà chiều',
    workHours: '24/7 Tự do',
    bgKeyword: 'Hoàng Hôn',
    keywords: ['thư giãn', 'chill', 'lofi', 'nghỉ ngơi', 'trà chiều', 'relax']
  },
  CREATIVE: {
    id: 'CREATIVE',
    roomType: 'RELAX',
    label: 'Sáng tạo',
    icon: '🎨',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Thiết kế, lên ý tưởng, nghệ thuật Pixel & sáng tạo nội dung',
    workHours: '09:00 - 22:00',
    bgKeyword: 'Mùa Xuân',
    keywords: ['sáng tạo', 'thiết kế', 'ý tưởng', 'nghệ thuật', 'art', 'creative', 'design']
  },
  SOCIAL: {
    id: 'SOCIAL',
    roomType: 'RELAX',
    label: 'Giao lưu',
    icon: '💬',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Trò chuyện vui vẻ, kết bạn đồng nghiệp & khoe thú cưng',
    workHours: '24/7 Tự do',
    bgKeyword: 'Mùa Xuân',
    keywords: ['giao lưu', 'kết bạn', 'trò chuyện', 'tán gẫu', 'social', 'cộng đồng']
  }
};

export const ORDERED_ROOM_CATEGORIES: RoomCategoryDetail[] = [
  ROOM_CATEGORIES.WORK,
  ROOM_CATEGORIES.STUDY,
  ROOM_CATEGORIES.CHILL,
  ROOM_CATEGORIES.CREATIVE,
  ROOM_CATEGORIES.SOCIAL
];

/**
 * Đúng 5 phòng hệ thống duy nhất tương ứng 1-1 với 5 chủ đề ở trên.
 * Phòng hệ thống luôn mở công khai (không mật khẩu) và không bao giờ biến mất khi thành viên rời phòng.
 */
export const SYSTEM_ROOMS_SPEC: Array<{
  inviteCode: string;
  name: string;
  topicId: CoreRoomTopicId;
  gardenLevel: number;
  gardenExp: number;
  seedLikes: number;
}> = [
  {
    inviteCode: 'WORK01',
    name: 'Không Gian Làm Việc Deep Focus',
    topicId: 'WORK',
    gardenLevel: 4,
    gardenExp: 2180,
    seedLikes: 39
  },
  {
    inviteCode: 'STUDY01',
    name: 'Thư Viện Tự Học & Ôn Thi Pomodoro',
    topicId: 'STUDY',
    gardenLevel: 3,
    gardenExp: 1720,
    seedLikes: 31
  },
  {
    inviteCode: 'CHILL01',
    name: 'Trạm Dừng Lofi & Trà Chiều Thư Giãn',
    topicId: 'CHILL',
    gardenLevel: 4,
    gardenExp: 2450,
    seedLikes: 48
  },
  {
    inviteCode: 'ART01',
    name: 'Xưởng Sáng Tạo & Nghệ Thuật Pixel',
    topicId: 'CREATIVE',
    gardenLevel: 3,
    gardenExp: 1320,
    seedLikes: 24
  },
  {
    inviteCode: 'SOCIAL01',
    name: 'Quảng Trường Giao Lưu & Kết Bạn Thú Cưng',
    topicId: 'SOCIAL',
    gardenLevel: 3,
    gardenExp: 1560,
    seedLikes: 28
  }
];

const SYSTEM_INVITE_CODES = new Set(SYSTEM_ROOMS_SPEC.map(r => r.inviteCode));
const LEGACY_EXTRA_SYSTEM_CODES = ['RELAX02', 'TECH01'];

export function normalizeRoomTopic(input?: string | null): CoreRoomTopicId {
  if (!input) return 'WORK';
  const upper = input.toUpperCase().trim();
  if (upper === 'WORK' || upper === 'FOCUS') return 'WORK';
  if (upper === 'STUDY') return 'STUDY';
  if (upper === 'CHILL' || upper === 'RELAX') return 'CHILL';
  if (upper === 'CREATIVE' || upper === 'ART') return 'CREATIVE';
  if (upper === 'SOCIAL') return 'SOCIAL';

  const lower = input.toLowerCase();
  for (const cat of ORDERED_ROOM_CATEGORIES) {
    if (cat.keywords.some(kw => lower.includes(kw))) {
      return cat.id;
    }
  }
  return 'WORK';
}

export function normalizeRoomType(input?: string | null): MainRoomType {
  const topic = normalizeRoomTopic(input);
  return ROOM_CATEGORIES[topic].roomType;
}

export function getRoomCategoryInfo(themeId?: string | null): RoomCategoryDetail {
  const topic = normalizeRoomTopic(themeId);
  return ROOM_CATEGORIES[topic];
}

export function getRoomTypeInfo(typeOrTheme?: string | null) {
  const cat = getRoomCategoryInfo(typeOrTheme);
  return {
    type: cat.roomType,
    topicId: cat.id,
    label: cat.label,
    icon: cat.icon,
    badgeClass: cat.badgeClass,
    description: cat.description
  };
}

export function resolveRoomTopicFromText(input?: string | null): CoreRoomTopicId | 'ALL' {
  if (!input) return 'WORK';
  const trimmed = input.trim().toUpperCase();
  if (trimmed === 'ALL') return 'ALL';
  return normalizeRoomTopic(input);
}

function makeInviteCode(): string {
  return randomBytes(3).toString('hex').toUpperCase();
}

const isSqlServer = (): boolean => {
  const url = (process.env.DATABASE_URL || '').toLowerCase();
  return !url.startsWith('file:');
};

export interface RoomMetaRow {
  dept_id: string;
  is_system: number;
  topic_id: string;
  owner_id: string | null;
  password_hash: string | null;
  tree_enabled?: number;
  tree_type_id?: string | null;
  created_at: number | bigint;
}

let tablesInitialized = false;

/**
 * Xóa triệt để một phòng cá nhân (cùng mọi khóa ngoại phụ thuộc) khi Chủ phòng rời đi.
 * Không bao giờ xóa 5 phòng hệ thống.
 */
export async function dissolveDepartmentCompletely(deptId: string): Promise<void> {
  await ensureGardenOrnamentsTable();

  if (isSqlServer()) {
    await prisma.$executeRawUnsafe(`DELETE FROM room_likes WHERE dept_id = @P1`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_member_sessions WHERE dept_id = @P1`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_visitors WHERE dept_id = @P1`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_roles WHERE dept_id = @P1`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_metadata WHERE dept_id = @P1`, deptId);
  } else {
    await prisma.$executeRawUnsafe(`DELETE FROM room_likes WHERE dept_id = ?`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_member_sessions WHERE dept_id = ?`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_visitors WHERE dept_id = ?`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_roles WHERE dept_id = ?`, deptId);
    await prisma.$executeRawUnsafe(`DELETE FROM room_metadata WHERE dept_id = ?`, deptId);
  }

  await prisma.$transaction(async tx => {
    await tx.user.updateMany({
      where: { deptId },
      data: { deptId: null }
    });
    await tx.eXPRecord.updateMany({
      where: { deptId },
      data: { deptId: null }
    });
    await tx.gardenTreeOrnament.deleteMany({ where: { deptId } });
    await tx.message.deleteMany({ where: { deptId } });
    await tx.event.deleteMany({ where: { deptId } });
    await tx.departmentBackground.deleteMany({ where: { departmentId: deptId } });
    await tx.department.deleteMany({ where: { id: deptId } });
  });
}

export async function ensureRoomTablesAndSeed(): Promise<void> {
  if (tablesInitialized) return;
  try {
    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='room_likes' AND xtype='U')
        BEGIN
          CREATE TABLE room_likes (
            id NVARCHAR(100) PRIMARY KEY,
            dept_id NVARCHAR(100) NOT NULL,
            user_id NVARCHAR(100) NOT NULL,
            created_at BIGINT NOT NULL
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name='idx_room_likes_dept' AND object_id = OBJECT_ID('room_likes'))
        BEGIN
          CREATE INDEX idx_room_likes_dept ON room_likes(dept_id);
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='room_member_sessions' AND xtype='U')
        BEGIN
          CREATE TABLE room_member_sessions (
            user_id NVARCHAR(100) NOT NULL,
            dept_id NVARCHAR(100) NOT NULL,
            joined_at BIGINT NOT NULL,
            has_liked INT NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, dept_id)
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='room_metadata' AND xtype='U')
        BEGIN
          CREATE TABLE room_metadata (
            dept_id NVARCHAR(100) PRIMARY KEY,
            is_system INT NOT NULL DEFAULT 0,
            topic_id NVARCHAR(30) NOT NULL DEFAULT 'WORK',
            owner_id NVARCHAR(100) NULL,
            password_hash NVARCHAR(255) NULL,
            tree_enabled INT NOT NULL DEFAULT 1,
            tree_type_id NVARCHAR(100) NULL,
            created_at BIGINT NOT NULL
          );
        END
        IF COL_LENGTH('dbo.room_metadata', 'tree_enabled') IS NULL
          ALTER TABLE dbo.room_metadata ADD tree_enabled INT NOT NULL DEFAULT 1;
        IF COL_LENGTH('dbo.room_metadata', 'tree_type_id') IS NULL
          ALTER TABLE dbo.room_metadata ADD tree_type_id NVARCHAR(100) NULL;
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='room_roles' AND xtype='U')
        BEGIN
          CREATE TABLE room_roles (
            dept_id NVARCHAR(100) NOT NULL,
            user_id NVARCHAR(100) NOT NULL,
            role NVARCHAR(30) NOT NULL,
            assigned_at BIGINT NOT NULL,
            PRIMARY KEY (dept_id, user_id)
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='room_visitors' AND xtype='U')
        BEGIN
          CREATE TABLE room_visitors (
            user_id NVARCHAR(100) NOT NULL,
            dept_id NVARCHAR(100) NOT NULL,
            visited_at BIGINT NOT NULL,
            PRIMARY KEY (user_id, dept_id)
          );
        END
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS room_likes (
          id TEXT PRIMARY KEY,
          dept_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_room_likes_dept ON room_likes(dept_id)
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS room_member_sessions (
          user_id TEXT NOT NULL,
          dept_id TEXT NOT NULL,
          joined_at INTEGER NOT NULL,
          has_liked INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (user_id, dept_id)
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS room_metadata (
          dept_id TEXT PRIMARY KEY,
          is_system INTEGER NOT NULL DEFAULT 0,
          topic_id TEXT NOT NULL DEFAULT 'WORK',
          owner_id TEXT NULL,
          password_hash TEXT NULL,
          tree_enabled INTEGER NOT NULL DEFAULT 1,
          tree_type_id TEXT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      const metaCols = await prisma.$queryRawUnsafe<Array<{ name: string }>>(`PRAGMA table_info(room_metadata)`);
      if (!metaCols.some(c => c.name === 'tree_enabled')) {
        await prisma.$executeRawUnsafe(`ALTER TABLE room_metadata ADD COLUMN tree_enabled INTEGER NOT NULL DEFAULT 1`);
      }
      if (!metaCols.some(c => c.name === 'tree_type_id')) {
        await prisma.$executeRawUnsafe(`ALTER TABLE room_metadata ADD COLUMN tree_type_id TEXT NULL`);
      }
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS room_roles (
          dept_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL,
          assigned_at INTEGER NOT NULL,
          PRIMARY KEY (dept_id, user_id)
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS room_visitors (
          user_id TEXT NOT NULL,
          dept_id TEXT NOT NULL,
          visited_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, dept_id)
        )
      `);
    }

    const org = await prisma.organization.upsert({
      where: { domain: 'techcorp.com' },
      update: {},
      create: {
        name: 'TechCorp Solutions',
        domain: 'techcorp.com',
        packageTier: 'ENTERPRISE',
        status: 'ACTIVE'
      }
    });

    const bgs = await prisma.gardenBackground.findMany({ where: { isActive: true } });
    const bgByName = (keyword: string) =>
      bgs.find(b => b.name.toLowerCase().includes(keyword.toLowerCase()))?.id || bgs[0]?.id || null;

    // 1. Khởi tạo & đồng bộ đúng 5 Phòng Hệ Thống cho 5 chủ đề
    const systemRoomIdsByTopic = new Map<CoreRoomTopicId, string>();
    for (const r of SYSTEM_ROOMS_SPEC) {
      const cat = ROOM_CATEGORIES[r.topicId];
      const bgId = bgByName(cat.bgKeyword);
      const dept = await prisma.department.upsert({
        where: { inviteCode: r.inviteCode },
        update: {
          name: r.name,
          themeId: r.topicId,
          workHours: cat.workHours,
          ...(bgId ? { backgroundId: bgId } : {})
        },
        create: {
          orgId: org.id,
          name: r.name,
          inviteCode: r.inviteCode,
          themeId: r.topicId,
          gardenLevel: r.gardenLevel,
          gardenExp: r.gardenExp,
          workHours: cat.workHours,
          backgroundId: bgId
        }
      });
      systemRoomIdsByTopic.set(r.topicId, dept.id);

      const now = Date.now();
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `IF EXISTS (SELECT 1 FROM room_metadata WHERE dept_id = @P1)
             UPDATE room_metadata SET is_system = 1, topic_id = @P2, owner_id = NULL, password_hash = NULL WHERE dept_id = @P1
           ELSE
             INSERT INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
             VALUES (@P1, 1, @P2, NULL, NULL, @P3)`,
          dept.id,
          r.topicId,
          BigInt(now)
        );
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT OR REPLACE INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
           VALUES (?, 1, ?, NULL, NULL, ?)`,
          dept.id,
          r.topicId,
          now
        );
      }

      // Seed initial likes once if room has 0 likes
      const countRows = isSqlServer()
        ? await prisma.$queryRawUnsafe<Array<{ total: number | bigint }>>(
            `SELECT COUNT(*) as total FROM room_likes WHERE dept_id = @P1`,
            dept.id
          )
        : await prisma.$queryRawUnsafe<Array<{ total: number | bigint }>>(
            `SELECT COUNT(*) as total FROM room_likes WHERE dept_id = ?`,
            dept.id
          );
      const currentLikes = Number(countRows?.[0]?.total || 0);
      if (currentLikes === 0 && r.seedLikes > 0) {
        for (let i = 1; i <= r.seedLikes; i++) {
          const likeId = `seed_${r.inviteCode}_${i}`;
          const botUserId = `seed_bot_${i}`;
          if (isSqlServer()) {
            await prisma.$executeRawUnsafe(
              `IF NOT EXISTS (SELECT 1 FROM room_likes WHERE id = @P1)
               INSERT INTO room_likes (id, dept_id, user_id, created_at) VALUES (@P1, @P2, @P3, @P4)`,
              likeId,
              dept.id,
              botUserId,
              BigInt(now - i * 60000)
            );
          } else {
            await prisma.$executeRawUnsafe(
              `INSERT OR IGNORE INTO room_likes (id, dept_id, user_id, created_at) VALUES (?, ?, ?, ?)`,
              likeId,
              dept.id,
              botUserId,
              now - i * 60000
            );
          }
        }
      }
    }

    // 2. Dọn dẹp các phòng hệ thống thừa cũ (RELAX02, TECH01) & phòng cá nhân mồ côi đã không còn chủ phòng ở trong
    const allDepts = await prisma.department.findMany({
      include: {
        users: {
          select: { id: true },
          orderBy: { createdAt: 'asc' }
        }
      }
    });
    const metaRows = await prisma.$queryRawUnsafe<RoomMetaRow[]>(`SELECT * FROM room_metadata`);
    const metaMap = new Map<string, RoomMetaRow>(metaRows.map(m => [m.dept_id, m]));

    for (const dept of allDepts) {
      if (SYSTEM_INVITE_CODES.has(dept.inviteCode)) continue;

      if (LEGACY_EXTRA_SYSTEM_CODES.includes(dept.inviteCode)) {
        const fallbackSysId =
          dept.inviteCode === 'RELAX02'
            ? systemRoomIdsByTopic.get('CHILL')
            : systemRoomIdsByTopic.get('WORK');
        if (fallbackSysId && dept.users.length > 0) {
          await prisma.user.updateMany({
            where: { deptId: dept.id },
            data: { deptId: fallbackSysId }
          });
        }
        await dissolveDepartmentCompletely(dept.id);
        continue;
      }

      const existingMeta = metaMap.get(dept.id);
      if (!existingMeta) {
        // Phòng cá nhân cũ trước khi có bảng room_metadata: nếu không còn ai trong phòng thì xóa, nếu còn người thì gán chủ phòng
        if (dept.users.length === 0) {
          await dissolveDepartmentCompletely(dept.id);
        } else {
          const inferredOwnerId = dept.users[0].id;
          const topic = normalizeRoomTopic(dept.themeId);
          const now = Date.now();
          if (isSqlServer()) {
            await prisma.$executeRawUnsafe(
              `INSERT INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
               VALUES (@P1, 0, @P2, @P3, NULL, @P4)`,
              dept.id,
              topic,
              inferredOwnerId,
              BigInt(now)
            );
            await prisma.$executeRawUnsafe(
              `IF NOT EXISTS (SELECT 1 FROM room_roles WHERE dept_id = @P1 AND user_id = @P2)
               INSERT INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (@P1, @P2, 'OWNER', @P3)`,
              dept.id,
              inferredOwnerId,
              BigInt(now)
            );
          } else {
            await prisma.$executeRawUnsafe(
              `INSERT OR REPLACE INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
               VALUES (?, 0, ?, ?, NULL, ?)`,
              dept.id,
              topic,
              inferredOwnerId,
              now
            );
            await prisma.$executeRawUnsafe(
              `INSERT OR REPLACE INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (?, ?, 'OWNER', ?)`,
              dept.id,
              inferredOwnerId,
              now
            );
          }
        }
      } else if (!existingMeta.is_system && existingMeta.owner_id) {
        // Nếu chủ phòng cá nhân đã rời khỏi phòng chính (deptId !== dept.id) thì tự động giải tán phòng mồ côi
        const ownerStillMember = dept.users.some(u => u.id === existingMeta.owner_id);
        if (!ownerStillMember) {
          await dissolveDepartmentCompletely(dept.id);
        }
      }
    }

    tablesInitialized = true;
  } catch (err) {
    console.error('Error initializing room tables:', err);
  }
}

export async function getRoomMetadata(deptId: string): Promise<RoomMetaRow | null> {
  await ensureRoomTablesAndSeed();
  const rows = isSqlServer()
    ? await prisma.$queryRawUnsafe<RoomMetaRow[]>(`SELECT * FROM room_metadata WHERE dept_id = @P1`, deptId)
    : await prisma.$queryRawUnsafe<RoomMetaRow[]>(`SELECT * FROM room_metadata WHERE dept_id = ?`, deptId);
  return rows?.[0] || null;
}

export async function getUserRoomAccessInfo(
  userId: string,
  deptId: string
): Promise<{
  canView: boolean;
  canContribute: boolean;
  isSystemRoom: boolean;
  hasPassword: boolean;
  ownerId: string | null;
  myRole: RoomMemberRole;
  isMainRoom: boolean;
  isVisiting: boolean;
}> {
  await ensureRoomTablesAndSeed();
  const [user, meta] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, deptId: true } }),
    getRoomMetadata(deptId)
  ]);

  const isSystemRoom = Boolean(meta?.is_system);
  const hasPassword = !isSystemRoom && Boolean(meta?.password_hash);
  const ownerId = isSystemRoom ? null : meta?.owner_id || null;
  const isMainRoom = Boolean(user?.deptId && user.deptId === deptId);

  const visitRows = isSqlServer()
    ? await prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
        `SELECT dept_id FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
        userId,
        deptId
      )
    : await prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
        `SELECT dept_id FROM room_visitors WHERE user_id = ? AND dept_id = ?`,
        userId,
        deptId
      );
  const isVisiting = !isMainRoom && Boolean(visitRows && visitRows.length > 0);

  let myRole: RoomMemberRole = 'NONE';
  if (isMainRoom) {
    if (!isSystemRoom && ownerId === userId) {
      myRole = 'OWNER';
    } else if (!isSystemRoom) {
      const roleRows = isSqlServer()
        ? await prisma.$queryRawUnsafe<Array<{ role: string }>>(
            `SELECT role FROM room_roles WHERE dept_id = @P1 AND user_id = @P2`,
            deptId,
            userId
          )
        : await prisma.$queryRawUnsafe<Array<{ role: string }>>(
            `SELECT role FROM room_roles WHERE dept_id = ? AND user_id = ?`,
            deptId,
            userId
          );
      myRole = roleRows?.[0]?.role === 'DEPUTY' ? 'DEPUTY' : 'MEMBER';
    } else {
      myRole = 'MEMBER';
    }
  } else if (isVisiting) {
    myRole = 'VISITOR';
  }

  const canView = isMainRoom || isVisiting || !hasPassword || ownerId === userId;
  // Chỉ thành viên chính thức (Phòng chính) mới được cống hiến EXP; Khách thăm chỉ được xem!
  const canContribute = isMainRoom;

  return {
    canView,
    canContribute,
    isSystemRoom,
    hasPassword,
    ownerId,
    myRole,
    isMainRoom,
    isVisiting
  };
}

async function verifyRoomPasswordForEntry(
  deptId: string,
  userId: string,
  suppliedPassword?: string
): Promise<{ ok: true } | { ok: false; status: number; error: string; requiresPassword: boolean }> {
  const access = await getUserRoomAccessInfo(userId, deptId);
  if (!access.hasPassword || access.isMainRoom || access.isVisiting || access.ownerId === userId) {
    return { ok: true };
  }
  const meta = await getRoomMetadata(deptId);
  if (!meta?.password_hash) return { ok: true };

  const cleanPass = typeof suppliedPassword === 'string' ? suppliedPassword.trim() : '';
  if (!cleanPass) {
    return {
      ok: false,
      status: 401,
      requiresPassword: true,
      error: 'Phòng này có đặt mật khẩu. Vui lòng nhập mật khẩu để vào phòng.'
    };
  }
  const matched = await bcrypt.compare(cleanPass, meta.password_hash);
  if (!matched) {
    return {
      ok: false,
      status: 403,
      requiresPassword: true,
      error: 'Mật khẩu phòng không chính xác. Vui lòng kiểm tra lại.'
    };
  }
  return { ok: true };
}

export async function recordUserJoinRoom(userId: string, deptId: string): Promise<void> {
  await ensureRoomTablesAndSeed();
  const now = Date.now();
  try {
    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `IF EXISTS (SELECT 1 FROM room_member_sessions WHERE user_id = @P1 AND dept_id = @P2)
           UPDATE room_member_sessions SET joined_at = @P3 WHERE user_id = @P1 AND dept_id = @P2
         ELSE
           INSERT INTO room_member_sessions (user_id, dept_id, joined_at, has_liked) VALUES (@P1, @P2, @P3, 0)`,
        userId,
        deptId,
        BigInt(now)
      );
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
        userId,
        deptId
      );
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO room_member_sessions (user_id, dept_id, joined_at, has_liked) VALUES (?, ?, ?, 0)`,
        userId,
        deptId,
        now
      );
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_visitors WHERE user_id = ? AND dept_id = ?`,
        userId,
        deptId
      );
    }
  } catch {}
}

export async function recordUserVisitRoom(userId: string, deptId: string): Promise<void> {
  await ensureRoomTablesAndSeed();
  const now = Date.now();
  if (isSqlServer()) {
    await prisma.$executeRawUnsafe(
      `IF EXISTS (SELECT 1 FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2)
         UPDATE room_visitors SET visited_at = @P3 WHERE user_id = @P1 AND dept_id = @P2
       ELSE
         INSERT INTO room_visitors (user_id, dept_id, visited_at) VALUES (@P1, @P2, @P3)`,
      userId,
      deptId,
      BigInt(now)
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT OR REPLACE INTO room_visitors (user_id, dept_id, visited_at) VALUES (?, ?, ?)`,
      userId,
      deptId,
      now
    );
  }
}

export async function ensureUserRoomSession(userId: string, deptId: string) {
  await ensureRoomTablesAndSeed();
  let hasLiked = false;
  let joinedAt = Date.now() - 300_000;
  try {
    if (isSqlServer()) {
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT 1 as liked FROM room_likes WHERE dept_id = @P1 AND user_id = @P2`,
        deptId,
        userId
      );
      hasLiked = Boolean(rows && rows.length > 0);
      const sessRows = await prisma.$queryRawUnsafe<Array<{ joined_at: number | bigint }>>(
        `SELECT joined_at FROM room_member_sessions WHERE user_id = @P1 AND dept_id = @P2`,
        userId,
        deptId
      );
      if (sessRows?.[0]?.joined_at) {
        joinedAt = Number(sessRows[0].joined_at);
      }
    } else {
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT 1 as liked FROM room_likes WHERE dept_id = ? AND user_id = ?`,
        deptId,
        userId
      );
      hasLiked = Boolean(rows && rows.length > 0);
      const sessRows = await prisma.$queryRawUnsafe<Array<{ joined_at: number | bigint }>>(
        `SELECT joined_at FROM room_member_sessions WHERE user_id = ? AND dept_id = ?`,
        userId,
        deptId
      );
      if (sessRows?.[0]?.joined_at) {
        joinedAt = Number(sessRows[0].joined_at);
      }
    }
  } catch {}

  let likesCount = 0;
  try {
    const countRows = isSqlServer()
      ? await prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*) as total FROM room_likes WHERE dept_id = @P1`, deptId)
      : await prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*) as total FROM room_likes WHERE dept_id = ?`, deptId);
    likesCount = Number(countRows?.[0]?.total || 0);
  } catch {}

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - joinedAt) / 1000));
  const remainingSeconds = Math.max(0, 300 - elapsedSeconds);

  return {
    joinedAt,
    hasLiked,
    likesCount,
    elapsedSeconds,
    remainingSeconds,
    canLike: !hasLiked && remainingSeconds === 0
  };
}

export async function getEnrichedRoomsList(currentUserId?: string, topicFilter?: string, searchQuery?: string) {
  await ensureRoomTablesAndSeed();

  const [departments, metaRows, roleRows, visitorCountRows, likeCountsRaw, currentUser] = await Promise.all([
    prisma.department.findMany({
      include: {
        background: true,
        _count: { select: { users: true } }
      }
    }),
    prisma.$queryRawUnsafe<RoomMetaRow[]>(`SELECT * FROM room_metadata`),
    prisma.$queryRawUnsafe<Array<{ dept_id: string; user_id: string; role: string }>>(`SELECT * FROM room_roles`),
    prisma.$queryRawUnsafe<Array<{ dept_id: string; total: number | bigint }>>(
      `SELECT dept_id, COUNT(*) as total FROM room_visitors GROUP BY dept_id`
    ),
    prisma.$queryRawUnsafe<Array<{ dept_id: string; total: number | bigint }>>(
      `SELECT dept_id, COUNT(*) as total FROM room_likes GROUP BY dept_id`
    ),
    currentUserId
      ? prisma.user.findUnique({ where: { id: currentUserId }, select: { id: true, deptId: true } })
      : Promise.resolve(null)
  ]);

  const metaMap = new Map<string, RoomMetaRow>(metaRows.map(m => [m.dept_id, m]));
  const ownerIds = Array.from(
    new Set(metaRows.map(m => m.owner_id).filter((v): v is string => typeof v === 'string' && v.length > 0))
  );
  const owners =
    ownerIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, fullName: true, avatarUrl: true }
        })
      : [];
  const ownerMap = new Map(owners.map(o => [o.id, o]));

  const likesMap = new Map<string, number>(likeCountsRaw.map(r => [r.dept_id, Number(r.total || 0)]));
  const visitorCountMap = new Map<string, number>(visitorCountRows.map(r => [r.dept_id, Number(r.total || 0)]));
  const deputyMap = new Map<string, Set<string>>();
  for (const r of roleRows) {
    if (r.role === 'DEPUTY') {
      if (!deputyMap.has(r.dept_id)) deputyMap.set(r.dept_id, new Set());
      deputyMap.get(r.dept_id)!.add(r.user_id);
    }
  }

  const userLikedSet = new Set<string>();
  const userVisitedSet = new Set<string>();
  if (currentUserId) {
    const [likedRows, visitedRows] = await Promise.all([
      isSqlServer()
        ? prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
            `SELECT dept_id FROM room_likes WHERE user_id = @P1`,
            currentUserId
          )
        : prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
            `SELECT dept_id FROM room_likes WHERE user_id = ?`,
            currentUserId
          ),
      isSqlServer()
        ? prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
            `SELECT dept_id FROM room_visitors WHERE user_id = @P1`,
            currentUserId
          )
        : prisma.$queryRawUnsafe<Array<{ dept_id: string }>>(
            `SELECT dept_id FROM room_visitors WHERE user_id = ?`,
            currentUserId
          )
    ]);
    for (const row of likedRows) userLikedSet.add(row.dept_id);
    for (const row of visitedRows) userVisitedSet.add(row.dept_id);
  }

  const filterTopic =
    topicFilter && topicFilter.toUpperCase() !== 'ALL' ? normalizeRoomTopic(topicFilter) : 'ALL';
  const searchLower = (searchQuery || '').trim().toLowerCase();

  const enriched = departments
    .map(dept => {
      const meta = metaMap.get(dept.id);
      const isSystemRoom = Boolean(meta?.is_system) || SYSTEM_INVITE_CODES.has(dept.inviteCode);
      const topicId = normalizeRoomTopic(meta?.topic_id || dept.themeId);
      const cat = ROOM_CATEGORIES[topicId];
      const ownerId = isSystemRoom ? null : meta?.owner_id || null;
      const ownerInfo = ownerId ? ownerMap.get(ownerId) : undefined;
      const hasPassword = !isSystemRoom && Boolean(meta?.password_hash);
      const likesCount = likesMap.get(dept.id) || 0;
      const memberCount = dept._count?.users || 0;
      const visitorCount = visitorCountMap.get(dept.id) || 0;
      const isMainRoom = Boolean(currentUser?.deptId && currentUser.deptId === dept.id);
      const isVisiting = !isMainRoom && userVisitedSet.has(dept.id);

      let myRole: RoomMemberRole = 'NONE';
      if (isMainRoom) {
        if (!isSystemRoom && ownerId && ownerId === currentUserId) {
          myRole = 'OWNER';
        } else if (!isSystemRoom && currentUserId && deputyMap.get(dept.id)?.has(currentUserId)) {
          myRole = 'DEPUTY';
        } else {
          myRole = 'MEMBER';
        }
      } else if (isVisiting) {
        myRole = 'VISITOR';
      }

      return {
        id: dept.id,
        name: dept.name,
        inviteCode: dept.inviteCode,
        isSystemRoom,
        hasPassword,
        ownerId,
        ownerName: ownerInfo?.fullName || null,
        ownerAvatar: ownerInfo?.avatarUrl || null,
        myRole,
        isMainRoom,
        isVisiting,
        roomType: cat.roomType,
        themeId: cat.id,
        themeLabel: cat.label,
        themeIcon: cat.icon,
        typeLabel: cat.label,
        typeIcon: cat.icon,
        typeBadgeClass: cat.badgeClass,
        typeDescription: cat.description,
        workHours: dept.workHours || cat.workHours,
        gardenLevel: dept.gardenLevel,
        gardenExp: dept.gardenExp,
        likesCount,
        memberCount,
        visitorCount,
        hasLiked: userLikedSet.has(dept.id),
        background: dept.background || {
          id: 'default_spring',
          name: 'Khu Vườn Mùa Xuân',
          imageUrl: '/backgrounds/garden_spring.png'
        },
        createdAt: dept.createdAt
      };
    })
    .filter(room => {
      if (filterTopic !== 'ALL' && room.themeId !== filterTopic) return false;
      if (searchLower) {
        const matchesName = room.name.toLowerCase().includes(searchLower);
        const matchesCode = room.inviteCode.toLowerCase().includes(searchLower);
        const matchesOwner = (room.ownerName || '').toLowerCase().includes(searchLower);
        if (!matchesName && !matchesCode && !matchesOwner) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
      if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
      return b.gardenExp - a.gardenExp;
    })
    .map((room, index) => ({
      ...room,
      rank: index + 1,
      isHot: index < 3 || room.likesCount >= 20
    }));

  return enriched;
}

async function emitRoomPresenceUpdate(deptId: string) {
  try {
    const { io } = await import('../server');
    io.to(`garden_${deptId}`).emit('room_presence_updated', { deptId });
  } catch {}
}

/**
 * GET /api/departments/public
 * Trả về 5 chủ đề chuẩn, danh sách phòng (5 phòng hệ thống + các phòng cá nhân đang hoạt động),
 * và danh sách các phòng người dùng đang mở cùng lúc (1 Phòng chính + N Phòng đang thăm).
 */
router.get('/public', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const topic =
      typeof req.query.theme === 'string'
        ? req.query.theme
        : typeof req.query.type === 'string'
        ? req.query.type
        : 'ALL';
    const search =
      typeof req.query.search === 'string'
        ? req.query.search
        : typeof req.query.q === 'string'
        ? req.query.q
        : '';

    const [filteredRooms, allRooms] = await Promise.all([
      getEnrichedRoomsList(userId, topic, search),
      topic.toUpperCase() === 'ALL' && !search.trim()
        ? Promise.resolve(null)
        : getEnrichedRoomsList(userId, 'ALL', '')
    ]);

    const fullCatalog = allRooms || filteredRooms;
    const mainRoom = fullCatalog.find(r => r.isMainRoom) || null;
    const visitingRooms = fullCatalog.filter(r => r.isVisiting);

    res.json({
      categories: ORDERED_ROOM_CATEGORIES.map(c => ({
        id: c.id,
        label: c.label,
        icon: c.icon,
        description: c.description,
        keywords: c.keywords
      })),
      rooms: filteredRooms,
      totalAllRooms: fullCatalog.length,
      mainRoom,
      visitingRooms
    });
  } catch (error) {
    console.error('Get public rooms failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách phòng hiện có.' });
  }
});

/**
 * POST /api/departments
 * Tạo phòng cá nhân mới (Chủ phòng toàn quyền, hỗ trợ mật khẩu tùy chọn, tự giải tán khi Chủ phòng rời đi)
 */
router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { department: true }
    });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    // Nếu người dùng đang là Chủ phòng của một phòng cá nhân khác, yêu cầu xác nhận giải tán phòng cũ trước
    if (user.deptId) {
      const curMeta = await getRoomMetadata(user.deptId);
      if (curMeta && !curMeta.is_system && curMeta.owner_id === user.id) {
        if (!req.body.confirmDissolveCurrent) {
          return res.status(409).json({
            requiresDissolveConfirm: true,
            currentRoomId: user.deptId,
            currentRoomName: user.department?.name || 'Phòng cá nhân hiện tại',
            error: `Bạn đang là Chủ phòng của "${user.department?.name || 'phòng cá nhân'}". Khi tạo phòng mới và rời phòng cũ, phòng cá nhân cũ sẽ biến mất.`
          });
        }
        const oldDeptId = user.deptId;
        const oldName = user.department?.name || 'Phòng cá nhân';
        try {
          const { io } = await import('../server');
          io.to(`garden_${oldDeptId}`).emit('room_dissolved', {
            deptId: oldDeptId,
            roomName: oldName,
            ownerId: user.id,
            message: `Chủ phòng ${user.fullName} đã đóng phòng "${oldName}" để mở phòng mới.`
          });
        } catch {}
        await dissolveDepartmentCompletely(oldDeptId);
      }
    }

    const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const topicId = normalizeRoomTopic(req.body.themeId || req.body.roomType);
    const cat = ROOM_CATEGORIES[topicId];
    const rawPassword = typeof req.body.password === 'string' ? req.body.password.trim() : '';

    if (rawPassword && (rawPassword.length < 3 || rawPassword.length > 64)) {
      return res.status(400).json({ error: 'Mật khẩu phòng cần từ 3 đến 64 ký tự (hoặc để trống nếu công khai).' });
    }

    const finalName = rawName || `Phòng ${cat.label} của ${user.fullName}`;
    if (!finalName || finalName.length > 80) {
      return res.status(400).json({ error: 'Tên phòng cần có từ 1 đến 80 ký tự.' });
    }

    const passwordHash = rawPassword ? await bcrypt.hash(rawPassword, 10) : null;
    const domain = user.email.split('@')[1]?.toLowerCase() || 'officepet.local';

    const bgs = await prisma.gardenBackground.findMany({ where: { isActive: true } });
    const chosenBg =
      bgs.find(b => b.name.toLowerCase().includes(cat.bgKeyword.toLowerCase())) ||
      bgs.find(b => b.isRecommended) ||
      bgs[0] ||
      null;

    const department = await prisma.$transaction(async tx => {
      const organization = user.orgId
        ? await tx.organization.findUnique({ where: { id: user.orgId } })
        : await tx.organization.upsert({
            where: { domain },
            update: {},
            create: { name: `Cộng đồng ${domain}`, domain }
          });
      if (!organization) throw new Error('Không tìm thấy tổ chức của tài khoản.');

      let inviteCode = makeInviteCode();
      while (SYSTEM_INVITE_CODES.has(inviteCode)) {
        inviteCode = makeInviteCode();
      }

      const created = await tx.department.create({
        data: {
          name: finalName,
          inviteCode,
          orgId: organization.id,
          themeId: topicId,
          workHours: cat.workHours,
          backgroundId: chosenBg?.id || null,
          gardenLevel: 1,
          gardenExp: 50
        }
      });

      await tx.user.update({
        where: { id: user.id },
        data: { orgId: organization.id, deptId: created.id }
      });

      return created;
    });

    const now = Date.now();
    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
         VALUES (@P1, 0, @P2, @P3, @P4, @P5)`,
        department.id,
        topicId,
        user.id,
        passwordHash,
        BigInt(now)
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (@P1, @P2, 'OWNER', @P3)`,
        department.id,
        user.id,
        BigInt(now)
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO room_likes (id, dept_id, user_id, created_at) VALUES (@P1, @P2, @P3, @P4)`,
        randomUUID(),
        department.id,
        user.id,
        BigInt(now)
      );
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO room_metadata (dept_id, is_system, topic_id, owner_id, password_hash, created_at)
         VALUES (?, 0, ?, ?, ?, ?)`,
        department.id,
        topicId,
        user.id,
        passwordHash,
        now
      );
      await prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (?, ?, 'OWNER', ?)`,
        department.id,
        user.id,
        now
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO room_likes (id, dept_id, user_id, created_at) VALUES (?, ?, ?, ?)`,
        randomUUID(),
        department.id,
        user.id,
        now
      );
    }

    await recordUserJoinRoom(user.id, department.id);

    res.status(201).json({
      department: {
        ...department,
        isSystemRoom: false,
        hasPassword: Boolean(passwordHash),
        ownerId: user.id,
        ownerName: user.fullName,
        myRole: 'OWNER',
        isMainRoom: true,
        themeId: topicId,
        themeLabel: cat.label,
        themeIcon: cat.icon
      }
    });
  } catch (error) {
    console.error('Department creation failed:', error);
    res.status(500).json({ error: 'Không thể tạo phòng cá nhân lúc này.' });
  }
});

/**
 * POST /api/departments/visit
 * Vào ghé thăm một hoặc nhiều phòng cùng lúc (chỉ xem, không rời Phòng chính, không giải tán phòng cá nhân).
 * Phòng có mật khẩu bắt buộc nhập đúng mật khẩu.
 */
router.post('/visit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const userId = req.user!.id;
    const inviteCode = typeof req.body.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    const deptId = typeof req.body.deptId === 'string' ? req.body.deptId.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : undefined;

    if (!inviteCode && !deptId) {
      return res.status(400).json({ error: 'Vui lòng chọn phòng hoặc nhập mã phòng để ghé thăm.' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const department = deptId
      ? await prisma.department.findUnique({ where: { id: deptId } })
      : await prisma.department.findUnique({ where: { inviteCode } });

    if (!department) {
      return res.status(404).json({ error: 'Mã phòng không hợp lệ hoặc phòng đã giải tán.' });
    }

    const passCheck = await verifyRoomPasswordForEntry(department.id, user.id, password);
    if (!passCheck.ok) {
      return res.status(passCheck.status).json({
        error: passCheck.error,
        requiresPassword: passCheck.requiresPassword,
        deptId: department.id,
        roomName: department.name
      });
    }

    if (user.deptId !== department.id) {
      await recordUserVisitRoom(user.id, department.id);
      await emitRoomPresenceUpdate(department.id);
    }

    const rooms = await getEnrichedRoomsList(user.id, 'ALL');
    const enrichedTarget = rooms.find(r => r.id === department.id);

    res.json({
      mode: user.deptId === department.id ? 'MAIN' : 'VISITOR',
      message:
        user.deptId === department.id
          ? `Đang ở trong Phòng chính "${department.name}".`
          : `👀 Đang ghé thăm phòng "${department.name}" (Chế độ Khách thăm: chỉ xem, không cống hiến).`,
      department: enrichedTarget || department
    });
  } catch (error) {
    console.error('Visit department failed:', error);
    res.status(500).json({ error: 'Không thể ghé thăm phòng lúc này.' });
  }
});

/**
 * POST /api/departments/unvisit
 * Đóng một tab phòng đang ghé thăm mà không ảnh hưởng tới Phòng chính.
 */
router.post('/unvisit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const userId = req.user!.id;
    const deptId = typeof req.body.deptId === 'string' ? req.body.deptId.trim() : '';
    if (!deptId) {
      return res.status(400).json({ error: 'Thiếu mã định danh phòng.' });
    }

    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
        userId,
        deptId
      );
    } else {
      await prisma.$executeRawUnsafe(`DELETE FROM room_visitors WHERE user_id = ? AND dept_id = ?`, userId, deptId);
    }
    await emitRoomPresenceUpdate(deptId);

    res.json({ message: 'Đã rời chế độ ghé thăm phòng.', deptId });
  } catch (error) {
    console.error('Unvisit department failed:', error);
    res.status(500).json({ error: 'Không thể đóng phòng đang thăm.' });
  }
});

/**
 * POST /api/departments/join
 * Tham gia chính thức vào một phòng (làm Phòng Chính để được cống hiến EXP & trò chuyện).
 * Hỗ trợ kiểm tra mật khẩu phòng & xác nhận giải tán nếu người dùng đang làm Chủ một phòng cá nhân khác.
 */
router.post('/join', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const inviteCode = typeof req.body.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    const deptId = typeof req.body.deptId === 'string' ? req.body.deptId.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : undefined;
    const confirmDissolveOwned = Boolean(req.body.confirmDissolveOwned);

    if (!inviteCode && !deptId) {
      return res.status(400).json({ error: 'Vui lòng chọn phòng hoặc nhập mã mời phòng.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { department: true }
    });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const department = deptId
      ? await prisma.department.findUnique({ where: { id: deptId } })
      : await prisma.department.findUnique({ where: { inviteCode } });

    if (!department) {
      return res.status(404).json({ error: 'Mã mời không hợp lệ hoặc phòng đã giải tán.' });
    }

    const passCheck = await verifyRoomPasswordForEntry(department.id, user.id, password);
    if (!passCheck.ok) {
      return res.status(passCheck.status).json({
        error: passCheck.error,
        requiresPassword: passCheck.requiresPassword,
        deptId: department.id,
        roomName: department.name
      });
    }

    const previousDeptId = user.deptId;
    if (previousDeptId && previousDeptId !== department.id) {
      const prevMeta = await getRoomMetadata(previousDeptId);
      if (prevMeta && !prevMeta.is_system && prevMeta.owner_id === user.id) {
        if (!confirmDissolveOwned) {
          return res.status(409).json({
            requiresDissolveConfirm: true,
            ownedRoomId: previousDeptId,
            ownedRoomName: user.department?.name || 'Phòng cá nhân của bạn',
            targetDeptId: department.id,
            targetRoomName: department.name,
            error: `Bạn đang là Chủ phòng cá nhân "${user.department?.name}". Nếu chuyển Phòng chính sang phòng mới, phòng cá nhân của bạn sẽ biến mất. (Mẹo: Chọn "Ghé thăm" để xem nhiều phòng cùng lúc mà vẫn giữ phòng của bạn!)`
          });
        }
        const oldName = user.department?.name || 'Phòng cá nhân';
        try {
          const { io } = await import('../server');
          io.to(`garden_${previousDeptId}`).emit('room_dissolved', {
            deptId: previousDeptId,
            roomName: oldName,
            ownerId: user.id,
            message: `Chủ phòng ${user.fullName} đã rời đi nên phòng cá nhân "${oldName}" đã giải tán.`
          });
        } catch {}
        await dissolveDepartmentCompletely(previousDeptId);
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { orgId: department.orgId, deptId: department.id }
    });
    await recordUserJoinRoom(user.id, department.id);

    if (previousDeptId && previousDeptId !== department.id) {
      await emitRoomPresenceUpdate(previousDeptId);
    }
    await emitRoomPresenceUpdate(department.id);

    const rooms = await getEnrichedRoomsList(user.id, 'ALL');
    const enrichedTarget = rooms.find(r => r.id === department.id);

    res.json({
      department: enrichedTarget || department
    });
  } catch (error) {
    console.error('Department join failed:', error);
    res.status(500).json({ error: 'Không thể tham gia phòng lúc này.' });
  }
});

/**
 * POST /api/departments/like
 * Chỉ thành viên chính thức của phòng (không phải khách thăm) mới được Like cống hiến EXP cho phòng.
 */
router.post('/like', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const targetDeptId =
      typeof req.body.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user.deptId;

    if (!targetDeptId) {
      return res.status(400).json({ error: 'Vui lòng tham gia phòng chính trước khi Like cống hiến.' });
    }

    if (user.deptId !== targetDeptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không được Like cống hiến EXP.'
      });
    }

    const dept = await prisma.department.findUnique({ where: { id: targetDeptId } });
    if (!dept) return res.status(404).json({ error: 'Phòng không tồn tại.' });

    const rows = isSqlServer()
      ? await prisma.$queryRawUnsafe<any[]>(
          `SELECT 1 as liked FROM room_likes WHERE dept_id = @P1 AND user_id = @P2`,
          targetDeptId,
          user.id
        )
      : await prisma.$queryRawUnsafe<any[]>(
          `SELECT 1 as liked FROM room_likes WHERE dept_id = ? AND user_id = ?`,
          targetDeptId,
          user.id
        );
    const hasLiked = Boolean(rows && rows.length > 0);

    if (hasLiked) {
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM room_likes WHERE dept_id = @P1 AND user_id = @P2`,
          targetDeptId,
          user.id
        );
      } else {
        await prisma.$executeRawUnsafe(`DELETE FROM room_likes WHERE dept_id = ? AND user_id = ?`, targetDeptId, user.id);
      }
    } else {
      const now = Date.now();
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO room_likes (id, dept_id, user_id, created_at) VALUES (@P1, @P2, @P3, @P4)`,
          randomUUID(),
          targetDeptId,
          user.id,
          BigInt(now)
        );
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT INTO room_likes (id, dept_id, user_id, created_at) VALUES (?, ?, ?, ?)`,
          randomUUID(),
          targetDeptId,
          user.id,
          now
        );
      }
      await prisma.department.update({
        where: { id: targetDeptId },
        data: { gardenExp: { increment: 25 } }
      });
    }

    const countRows = isSqlServer()
      ? await prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*) as total FROM room_likes WHERE dept_id = @P1`, targetDeptId)
      : await prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*) as total FROM room_likes WHERE dept_id = ?`, targetDeptId);
    const newLikesCount = Number(countRows?.[0]?.total || 0);

    try {
      const { io } = await import('../server');
      io.emit('room_liked', {
        deptId: targetDeptId,
        likesCount: newLikesCount,
        hasLiked: !hasLiked,
        userId: user.id,
        userName: user.fullName
      });
    } catch {}

    res.json({
      message: !hasLiked
        ? `❤️ Cảm ơn bạn đã thích phòng "${dept.name}"! Phòng được cộng +25 EXP Khu vườn.`
        : `Đã bỏ thích phòng "${dept.name}".`,
      deptId: targetDeptId,
      likesCount: newLikesCount,
      hasLiked: !hasLiked
    });
  } catch (error) {
    console.error('Like room failed:', error);
    res.status(500).json({ error: 'Không thể thích phòng lúc này.' });
  }
});

/**
 * POST /api/departments/join-hot
 * Vào nhanh phòng công khai (không khóa mật khẩu) đang HOT nhất theo 5 chủ đề.
 * Nếu người dùng đang làm Chủ một phòng cá nhân, tự động mở ở chế độ Ghé thăm để không làm mất phòng cá nhân!
 */
router.post('/join-hot', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const rawTopic = req.body.theme || req.body.topic || req.body.roomType || 'ALL';
    const resolvedTopic =
      typeof rawTopic === 'string' && rawTopic.toUpperCase() === 'ALL' ? 'ALL' : normalizeRoomTopic(rawTopic);

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    let candidates = (await getEnrichedRoomsList(user.id, resolvedTopic)).filter(
      r => !r.hasPassword || r.isMainRoom || r.ownerId === user.id
    );
    if (candidates.length === 0) {
      candidates = (await getEnrichedRoomsList(user.id, 'ALL')).filter(
        r => !r.hasPassword || r.isMainRoom || r.ownerId === user.id
      );
    }
    if (candidates.length === 0) {
      return res.status(404).json({ error: 'Hiện chưa có phòng công khai nào đang hoạt động.' });
    }

    const hottestRoom = candidates[0];
    const deptRecord = await prisma.department.findUnique({ where: { id: hottestRoom.id } });
    if (!deptRecord) {
      return res.status(404).json({ error: 'Không tìm thấy phòng phù hợp.' });
    }

    // Kiểm tra nếu user đang làm Chủ phòng cá nhân khác -> mở chế độ Ghé thăm để giữ nguyên phòng của user
    let ownsAnotherPersonalRoom = false;
    if (user.deptId && user.deptId !== deptRecord.id) {
      const curMeta = await getRoomMetadata(user.deptId);
      if (curMeta && !curMeta.is_system && curMeta.owner_id === user.id) {
        ownsAnotherPersonalRoom = true;
      }
    }

    if (ownsAnotherPersonalRoom) {
      await recordUserVisitRoom(user.id, deptRecord.id);
      await emitRoomPresenceUpdate(deptRecord.id);
      return res.json({
        mode: 'VISITOR',
        message: `👀 Đã mở ghé thăm phòng HOT "${hottestRoom.name}" (${hottestRoom.themeLabel}) — Phòng cá nhân của bạn vẫn được giữ nguyên!`,
        department: { ...hottestRoom, isVisiting: true, myRole: 'VISITOR' },
        room: hottestRoom
      });
    }

    const prevDeptId = user.deptId;
    await prisma.user.update({
      where: { id: user.id },
      data: { orgId: deptRecord.orgId, deptId: deptRecord.id }
    });
    await recordUserJoinRoom(user.id, deptRecord.id);
    if (prevDeptId && prevDeptId !== deptRecord.id) {
      await emitRoomPresenceUpdate(prevDeptId);
    }
    await emitRoomPresenceUpdate(deptRecord.id);

    res.json({
      mode: 'MAIN',
      message: `🔥 Đã vào phòng HOT "${hottestRoom.name}" (${hottestRoom.themeLabel}) với ${hottestRoom.likesCount} lượt Like!`,
      department: { ...hottestRoom, isMainRoom: true },
      room: hottestRoom
    });
  } catch (error) {
    console.error('Join hot room failed:', error);
    res.status(500).json({ error: 'Không thể tìm và vào phòng đang hot lúc này.' });
  }
});

/**
 * POST /api/departments/leave
 * Rời phòng:
 * - Nếu là Khách đang thăm (deptId !== user.deptId): chỉ đóng phiên thăm.
 * - Nếu là Chủ phòng cá nhân (không phải phòng hệ thống và không phải khách): yêu cầu confirmDissolve, sau đó xóa sổ hoàn toàn phòng cá nhân!
 * - Nếu là thành viên thường hoặc rời 1 trong 5 phòng hệ thống: chỉ đưa user ra ngoài, giữ nguyên phòng.
 */
router.post('/leave', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { department: true }
    });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const requestedDeptId = typeof req.body?.deptId === 'string' ? req.body.deptId.trim() : '';
    const confirmDissolve = Boolean(req.body?.confirmDissolve);

    // Trường hợp 1: Khách rời khỏi phòng đang ghé thăm
    if (requestedDeptId && requestedDeptId !== user.deptId) {
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
          user.id,
          requestedDeptId
        );
      } else {
        await prisma.$executeRawUnsafe(
          `DELETE FROM room_visitors WHERE user_id = ? AND dept_id = ?`,
          user.id,
          requestedDeptId
        );
      }
      await emitRoomPresenceUpdate(requestedDeptId);
      return res.json({
        dissolved: false,
        leftVisitOnly: true,
        deptId: requestedDeptId,
        message: 'Bạn đã đóng chế độ ghé thăm phòng.'
      });
    }

    if (!user.deptId) {
      return res.status(409).json({ error: 'Bạn chưa tham gia phòng chính nào.' });
    }

    const activeDeptId = user.deptId;
    const roomName = user.department?.name || 'Phòng cá nhân';
    const meta = await getRoomMetadata(activeDeptId);
    const isSystemRoom = Boolean(meta?.is_system) || (user.department ? SYSTEM_INVITE_CODES.has(user.department.inviteCode) : false);
    const isCreator = !isSystemRoom && meta?.owner_id === user.id;

    // Trường hợp 2: Người tạo phòng cá nhân rời phòng -> xác nhận & xóa phòng vĩnh viễn
    if (isCreator) {
      if (!confirmDissolve) {
        return res.status(409).json({
          requiresDissolveConfirm: true,
          deptId: activeDeptId,
          roomName,
          error: `Xác nhận: Bạn là người tạo phòng cá nhân "${roomName}". Khi bạn thoát khỏi phòng này, phòng sẽ giải tán và biến mất vĩnh viễn.`
        });
      }

      try {
        const { io } = await import('../server');
        io.to(`garden_${activeDeptId}`).emit('room_dissolved', {
          deptId: activeDeptId,
          roomName,
          ownerId: user.id,
          message: `Chủ phòng ${user.fullName} đã rời phòng nên phòng cá nhân "${roomName}" đã biến mất.`
        });
      } catch {}

      await dissolveDepartmentCompletely(activeDeptId);

      return res.json({
        dissolved: true,
        deptId: activeDeptId,
        message: `Đã thoát và giải tán phòng cá nhân "${roomName}".`
      });
    }

    // Trường hợp 3: Thành viên rời phòng hệ thống hoặc thành viên/phó phòng rời phòng cá nhân của người khác
    await prisma.user.update({
      where: { id: user.id },
      data: { deptId: null }
    });
    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_roles WHERE dept_id = @P1 AND user_id = @P2`,
        activeDeptId,
        user.id
      );
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
        user.id,
        activeDeptId
      );
    } else {
      await prisma.$executeRawUnsafe(`DELETE FROM room_roles WHERE dept_id = ? AND user_id = ?`, activeDeptId, user.id);
      await prisma.$executeRawUnsafe(`DELETE FROM room_visitors WHERE user_id = ? AND dept_id = ?`, user.id, activeDeptId);
    }
    await emitRoomPresenceUpdate(activeDeptId);

    res.json({
      dissolved: false,
      deptId: activeDeptId,
      message: 'Bạn đã rời phòng chung. Thú cưng và cấp độ vẫn được giữ nguyên.'
    });
  } catch (error) {
    console.error('Department leave failed:', error);
    res.status(500).json({ error: 'Không thể rời phòng lúc này.' });
  }
});

/**
 * POST /api/departments/:deptId/role
 * Chủ phòng cá nhân bổ nhiệm hoặc bãi nhiệm Phó phòng (DEPUTY / MEMBER).
 */
router.post('/:deptId/role', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const callerId = req.user!.id;
    const deptId = req.params.deptId;
    const targetUserId = typeof req.body.targetUserId === 'string' ? req.body.targetUserId.trim() : '';
    const nextRole = req.body.role === 'DEPUTY' ? 'DEPUTY' : 'MEMBER';

    if (!targetUserId) {
      return res.status(400).json({ error: 'Vui lòng chọn thành viên cần phân quyền.' });
    }
    if (targetUserId === callerId) {
      return res.status(400).json({ error: 'Bạn đang là Chủ phòng cao nhất của phòng này.' });
    }

    const [dept, meta] = await Promise.all([
      prisma.department.findUnique({ where: { id: deptId } }),
      getRoomMetadata(deptId)
    ]);
    if (!dept || !meta) {
      return res.status(404).json({ error: 'Phòng không tồn tại.' });
    }
    if (meta.is_system || SYSTEM_INVITE_CODES.has(dept.inviteCode)) {
      return res.status(403).json({ error: 'Phòng hệ thống không áp dụng quyền bổ nhiệm cá nhân.' });
    }
    if (meta.owner_id !== callerId) {
      return res.status(403).json({ error: 'Chỉ Chủ phòng (người tạo phòng) mới có quyền bổ nhiệm hoặc gỡ Phó phòng.' });
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser || targetUser.deptId !== deptId) {
      return res.status(400).json({
        error: 'Chỉ có thể bổ nhiệm Phó phòng cho thành viên chính thức trong phòng (không áp dụng cho Khách thăm).'
      });
    }

    const now = Date.now();
    if (nextRole === 'DEPUTY') {
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `IF EXISTS (SELECT 1 FROM room_roles WHERE dept_id = @P1 AND user_id = @P2)
             UPDATE room_roles SET role = 'DEPUTY', assigned_at = @P3 WHERE dept_id = @P1 AND user_id = @P2
           ELSE
             INSERT INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (@P1, @P2, 'DEPUTY', @P3)`,
          deptId,
          targetUserId,
          BigInt(now)
        );
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT OR REPLACE INTO room_roles (dept_id, user_id, role, assigned_at) VALUES (?, ?, 'DEPUTY', ?)`,
          deptId,
          targetUserId,
          now
        );
      }
    } else {
      if (isSqlServer()) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM room_roles WHERE dept_id = @P1 AND user_id = @P2 AND role = 'DEPUTY'`,
          deptId,
          targetUserId
        );
      } else {
        await prisma.$executeRawUnsafe(
          `DELETE FROM room_roles WHERE dept_id = ? AND user_id = ? AND role = 'DEPUTY'`,
          deptId,
          targetUserId
        );
      }
    }

    try {
      const { io } = await import('../server');
      const payload = {
        deptId,
        roomName: dept.name,
        targetUserId,
        targetName: targetUser.fullName,
        role: nextRole
      };
      io.to(`garden_${deptId}`).emit('room_role_updated', payload);
      io.to(`user_${targetUserId}`).emit('room_role_updated', payload);
    } catch {}
    await emitRoomPresenceUpdate(deptId);

    res.json({
      message:
        nextRole === 'DEPUTY'
          ? `🛡️ Đã bổ nhiệm ${targetUser.fullName} làm Phó phòng!`
          : `Đã chuyển ${targetUser.fullName} về vai trò Thành viên.`,
      targetUserId,
      role: nextRole
    });
  } catch (error) {
    console.error('Assign deputy role failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật chức vụ trong phòng.' });
  }
});

/**
 * POST /api/departments/:deptId/kick
 * Đuổi thành viên hoặc khách thăm ra khỏi phòng cá nhân:
 * - Chủ phòng (OWNER): toàn quyền đuổi bất kỳ ai (Phó phòng, Thành viên, Khách thăm).
 * - Phó phòng (DEPUTY): được đuổi Thành viên thường và Khách thăm (không được đuổi Chủ phòng hoặc Phó phòng khác).
 */
router.post('/:deptId/kick', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const callerId = req.user!.id;
    const deptId = req.params.deptId;
    const targetUserId = typeof req.body.targetUserId === 'string' ? req.body.targetUserId.trim() : '';

    if (!targetUserId || targetUserId === callerId) {
      return res.status(400).json({ error: 'Yêu cầu đuổi thành viên không hợp lệ.' });
    }

    const [dept, meta, caller, targetUser] = await Promise.all([
      prisma.department.findUnique({ where: { id: deptId } }),
      getRoomMetadata(deptId),
      prisma.user.findUnique({ where: { id: callerId } }),
      prisma.user.findUnique({ where: { id: targetUserId } })
    ]);

    if (!dept || !meta || !caller || !targetUser) {
      return res.status(404).json({ error: 'Không tìm thấy thông tin phòng hoặc người dùng.' });
    }
    if (meta.is_system || SYSTEM_INVITE_CODES.has(dept.inviteCode)) {
      return res.status(403).json({ error: 'Không thể đuổi người dùng khỏi 5 phòng hệ thống chung.' });
    }

    const callerAccess = await getUserRoomAccessInfo(callerId, deptId);
    const targetAccess = await getUserRoomAccessInfo(targetUserId, deptId);

    if (callerAccess.myRole !== 'OWNER' && callerAccess.myRole !== 'DEPUTY') {
      return res.status(403).json({ error: 'Chỉ Chủ phòng hoặc Phó phòng mới có quyền mời người khác rời phòng.' });
    }
    if (targetAccess.myRole === 'OWNER') {
      return res.status(403).json({ error: 'Không thể đuổi Chủ phòng!' });
    }
    if (callerAccess.myRole === 'DEPUTY' && targetAccess.myRole === 'DEPUTY') {
      return res.status(403).json({ error: 'Phó phòng không thể đuổi Phó phòng khác (chỉ Chủ phòng mới có quyền này).' });
    }

    if (targetUser.deptId === deptId) {
      await prisma.user.update({
        where: { id: targetUserId },
        data: { deptId: null }
      });
    }

    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_roles WHERE dept_id = @P1 AND user_id = @P2`,
        deptId,
        targetUserId
      );
      await prisma.$executeRawUnsafe(
        `DELETE FROM room_visitors WHERE user_id = @P1 AND dept_id = @P2`,
        targetUserId,
        deptId
      );
    } else {
      await prisma.$executeRawUnsafe(`DELETE FROM room_roles WHERE dept_id = ? AND user_id = ?`, deptId, targetUserId);
      await prisma.$executeRawUnsafe(`DELETE FROM room_visitors WHERE user_id = ? AND dept_id = ?`, targetUserId, deptId);
    }

    try {
      const { io } = await import('../server');
      const kickPayload = {
        deptId,
        roomName: dept.name,
        targetUserId,
        targetName: targetUser.fullName,
        byName: caller.fullName
      };
      io.to(`user_${targetUserId}`).emit('room_member_kicked', kickPayload);
      io.to(`garden_${deptId}`).emit('room_member_kicked', kickPayload);
    } catch {}
    await emitRoomPresenceUpdate(deptId);

    res.json({
      message: `Đã mời ${targetUser.fullName} ra khỏi phòng "${dept.name}".`,
      targetUserId
    });
  } catch (error) {
    console.error('Kick member failed:', error);
    res.status(500).json({ error: 'Không thể đuổi người dùng lúc này.' });
  }
});

/**
 * PATCH /api/departments/:deptId/settings
 * Chủ phòng cá nhân chỉnh sửa tên phòng, chủ đề, hoặc đặt / đổi / gỡ mật khẩu phòng.
 */
router.patch('/:deptId/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const callerId = req.user!.id;
    const deptId = req.params.deptId;
    const [dept, meta] = await Promise.all([
      prisma.department.findUnique({ where: { id: deptId } }),
      getRoomMetadata(deptId)
    ]);

    if (!dept || !meta) {
      return res.status(404).json({ error: 'Phòng không tồn tại.' });
    }
    if (meta.is_system || SYSTEM_INVITE_CODES.has(dept.inviteCode)) {
      return res.status(403).json({ error: 'Không thể thay đổi cấu hình gốc của 5 phòng hệ thống.' });
    }
    if (meta.owner_id !== callerId) {
      return res.status(403).json({ error: 'Chỉ Chủ phòng mới có toàn quyền thay đổi tên và mật khẩu phòng.' });
    }

    const nextName = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim() : dept.name;
    if (nextName.length > 80) {
      return res.status(400).json({ error: 'Tên phòng tối đa 80 ký tự.' });
    }

    const nextTopic = req.body.themeId ? normalizeRoomTopic(req.body.themeId) : normalizeRoomTopic(meta.topic_id);
    const cat = ROOM_CATEGORIES[nextTopic];

    let nextPasswordHash = meta.password_hash;
    if (req.body.removePassword === true || req.body.password === null) {
      nextPasswordHash = null;
    } else if (typeof req.body.password === 'string' && req.body.password.trim().length > 0) {
      const cleanPass = req.body.password.trim();
      if (cleanPass.length < 3 || cleanPass.length > 64) {
        return res.status(400).json({ error: 'Mật khẩu mới cần từ 3 đến 64 ký tự.' });
      }
      nextPasswordHash = await bcrypt.hash(cleanPass, 10);
    }

    let nextTreeEnabled = meta.tree_enabled === undefined ? true : Number(meta.tree_enabled) !== 0;
    if (typeof req.body.treeEnabled === 'boolean') {
      nextTreeEnabled = req.body.treeEnabled;
    }

    let nextTreeTypeId = meta.tree_type_id ?? null;
    if (req.body.treeTypeId === null || req.body.treeTypeId === '') {
      nextTreeTypeId = null;
    } else if (typeof req.body.treeTypeId === 'string' && req.body.treeTypeId.trim()) {
      const cfg = await getGardenTreeConfigSnapshot();
      const foundTree = cfg.treeTypes.find(t => t.id === req.body.treeTypeId.trim() && t.isActive);
      if (!foundTree) {
        return res.status(400).json({ error: 'Loại cây được chọn không tồn tại hoặc đang bị Quản trị viên tắt.' });
      }
      nextTreeTypeId = foundTree.id;
    }

    await prisma.department.update({
      where: { id: deptId },
      data: {
        name: nextName,
        themeId: nextTopic,
        workHours: cat.workHours
      }
    });

    const treeEnabledInt = nextTreeEnabled ? 1 : 0;
    if (isSqlServer()) {
      await prisma.$executeRawUnsafe(
        `UPDATE room_metadata SET topic_id = @P1, password_hash = @P2, tree_enabled = @P3, tree_type_id = @P4 WHERE dept_id = @P5`,
        nextTopic,
        nextPasswordHash,
        treeEnabledInt,
        nextTreeTypeId,
        deptId
      );
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE room_metadata SET topic_id = ?, password_hash = ?, tree_enabled = ?, tree_type_id = ? WHERE dept_id = ?`,
        nextTopic,
        nextPasswordHash,
        treeEnabledInt,
        nextTreeTypeId,
        deptId
      );
    }

    try {
      const { io } = await import('../server');
      io.to(`garden_${deptId}`).emit('room_settings_updated', {
        deptId,
        name: nextName,
        themeId: nextTopic,
        themeLabel: cat.label,
        themeIcon: cat.icon,
        hasPassword: Boolean(nextPasswordHash),
        treeEnabled: nextTreeEnabled,
        treeTypeId: nextTreeTypeId
      });
    } catch {}

    res.json({
      message: 'Đã lưu cài đặt phòng cá nhân thành công!',
      name: nextName,
      themeId: nextTopic,
      themeLabel: cat.label,
      themeIcon: cat.icon,
      hasPassword: Boolean(nextPasswordHash),
      treeEnabled: nextTreeEnabled,
      treeTypeId: nextTreeTypeId
    });
  } catch (error) {
    console.error('Update room settings failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật cài đặt phòng.' });
  }
});

/**
 * GET /api/departments/members?deptId=...
 * Lấy danh sách Thành viên chính thức (kèm chức vụ OWNER / DEPUTY / MEMBER) và danh sách Khách đang ghé thăm (VISITOR).
 */
router.get('/members', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const targetDeptId =
      typeof req.query.deptId === 'string' && req.query.deptId.trim() ? req.query.deptId.trim() : user.deptId;
    if (!targetDeptId) {
      return res.status(404).json({ error: 'Bạn chưa chọn phòng nào.' });
    }

    const access = await getUserRoomAccessInfo(userId, targetDeptId);
    if (!access.canView) {
      return res.status(403).json({ error: 'Phòng này có mật khẩu bảo vệ.', requiresPassword: true });
    }

    const [rawMembers, roleRows, visitorRows] = await Promise.all([
      prisma.user.findMany({
        where: { deptId: targetDeptId, status: 'ACTIVE' },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          avatarUrl: true,
          userPet: {
            select: {
              name: true,
              level: true,
              currentState: true,
              petType: { select: { name: true, previewUrl: true } }
            }
          }
        }
      }),
      isSqlServer()
        ? prisma.$queryRawUnsafe<Array<{ user_id: string; role: string }>>(
            `SELECT user_id, role FROM room_roles WHERE dept_id = @P1`,
            targetDeptId
          )
        : prisma.$queryRawUnsafe<Array<{ user_id: string; role: string }>>(
            `SELECT user_id, role FROM room_roles WHERE dept_id = ?`,
            targetDeptId
          ),
      isSqlServer()
        ? prisma.$queryRawUnsafe<Array<{ user_id: string }>>(
            `SELECT user_id FROM room_visitors WHERE dept_id = @P1`,
            targetDeptId
          )
        : prisma.$queryRawUnsafe<Array<{ user_id: string }>>(
            `SELECT user_id FROM room_visitors WHERE dept_id = ?`,
            targetDeptId
          )
    ]);

    const deputySet = new Set(roleRows.filter(r => r.role === 'DEPUTY').map(r => r.user_id));
    const memberIdSet = new Set(rawMembers.map(m => m.id));

    const roleOrder: Record<string, number> = { OWNER: 0, DEPUTY: 1, MEMBER: 2 };
    const members = rawMembers
      .map(m => {
        const roomRole: 'OWNER' | 'DEPUTY' | 'MEMBER' =
          !access.isSystemRoom && access.ownerId === m.id
            ? 'OWNER'
            : !access.isSystemRoom && deputySet.has(m.id)
            ? 'DEPUTY'
            : 'MEMBER';
        return { ...m, roomRole };
      })
      .sort((a, b) => (roleOrder[a.roomRole] ?? 9) - (roleOrder[b.roomRole] ?? 9));

    const pureVisitorIds = visitorRows.map(v => v.user_id).filter(id => !memberIdSet.has(id));
    const rawVisitors =
      pureVisitorIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: pureVisitorIds }, status: 'ACTIVE' },
            select: {
              id: true,
              email: true,
              fullName: true,
              role: true,
              avatarUrl: true,
              userPet: {
                select: {
                  name: true,
                  level: true,
                  currentState: true,
                  petType: { select: { name: true, previewUrl: true } }
                }
              }
            }
          })
        : [];
    const visitors = rawVisitors.map(v => ({ ...v, roomRole: 'VISITOR' as const }));

    res.json({
      deptId: targetDeptId,
      isSystemRoom: access.isSystemRoom,
      ownerId: access.ownerId,
      myRoomRole: access.myRole,
      totalMembers: members.length,
      totalVisitors: visitors.length,
      members,
      visitors
    });
  } catch (error) {
    console.error('Get department members failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách thành viên.' });
  }
});

/**
 * GET /api/departments/messages?deptId=...
 * Lấy tin nhắn phòng gần nhất (cả Thành viên chính thức lẫn Khách thăm đã mở khóa phòng đều xem được).
 */
router.get('/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRoomTablesAndSeed();
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const targetDeptId =
      typeof req.query.deptId === 'string' && req.query.deptId.trim() ? req.query.deptId.trim() : user.deptId;
    if (!targetDeptId) {
      return res.status(404).json({ error: 'Bạn chưa chọn phòng nào.' });
    }

    const access = await getUserRoomAccessInfo(userId, targetDeptId);
    if (!access.canView) {
      return res.status(403).json({ error: 'Phòng này có mật khẩu bảo vệ.', requiresPassword: true });
    }

    const messages = await prisma.message.findMany({
      where: { deptId: targetDeptId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    const senderIds = Array.from(new Set(messages.map(m => m.senderId).filter(Boolean))) as string[];
    const senders = await prisma.user.findMany({
      where: { id: { in: senderIds } },
      select: { id: true, fullName: true, avatarUrl: true, userPet: { select: { name: true } } }
    });
    const senderMap = new Map(senders.map(s => [s.id, s]));

    const enriched = messages.reverse().map(m => ({
      ...m,
      senderName: m.title || (m.senderId ? senderMap.get(m.senderId)?.fullName : 'Thành viên'),
      senderAvatar: m.senderId ? senderMap.get(m.senderId)?.avatarUrl : undefined,
      petName: m.senderId ? senderMap.get(m.senderId)?.userPet?.name : undefined
    }));

    res.json(enriched);
  } catch (error) {
    console.error('Get department messages failed:', error);
    res.status(500).json({ error: 'Không thể tải tin nhắn phòng.' });
  }
});

/**
 * POST /api/departments/messages
 * Gửi tin nhắn vào phòng (Khách thăm chỉ được xem, Thành viên chính thức mới được tương tác).
 */
router.post('/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { userPet: true }
    });
    if (!user || !user.deptId) {
      return res.status(403).json({
        error: 'Bạn đang ở chế độ Khách thăm nên chỉ được xem. Hãy tham gia làm Phòng chính để trò chuyện nhé!'
      });
    }

    const targetDeptId =
      typeof req.body.deptId === 'string' && req.body.deptId.trim() ? req.body.deptId.trim() : user.deptId;
    if (targetDeptId !== user.deptId) {
      return res.status(403).json({
        error: 'Khách ghé thăm phòng chỉ được xem, không được gửi tin hay cống hiến trong phòng này.'
      });
    }

    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 500) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không được quá 500 ký tự.' });
    }

    const message = await prisma.message.create({
      data: {
        deptId: targetDeptId,
        senderId: user.id,
        title: user.fullName,
        content,
        messageType: 'ROOM_CHAT',
        urgency: 'NORMAL'
      }
    });

    const payload = {
      ...message,
      senderName: user.fullName,
      petName: user.userPet?.name || 'Thú cưng'
    };

    const { io } = await import('../server');
    io.to(`garden_${targetDeptId}`).emit('room_chat_message', payload);

    const { QuestService } = await import('../services/questService');
    await QuestService.recordActionProgress(user.id, 'CHAT', 1);

    res.status(201).json(payload);
  } catch (error) {
    console.error('Post department message failed:', error);
    res.status(500).json({ error: 'Không thể gửi tin nhắn vào phòng.' });
  }
});

export default router;
