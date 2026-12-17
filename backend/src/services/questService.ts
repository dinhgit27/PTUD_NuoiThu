import { prisma } from '../utils/prisma';
import { io } from '../server';
import { formatItem, formatUserPet } from '../utils/jsonHelper';


function isSameDay(date1: Date, date2: Date): boolean {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}

function getExpForNextLevel(level: number) {
  return level * 200;
}

function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSqlServerDb(): boolean {
  return !(process.env.DATABASE_URL || '').toLowerCase().startsWith('file:');
}

let milestoneTableInitialized = false;

export async function ensureQuestMilestoneTable(): Promise<void> {
  if (milestoneTableInitialized) return;
  try {
    if (isSqlServerDb()) {
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.quest_milestone_claims', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.quest_milestone_claims (
            id NVARCHAR(64) NOT NULL PRIMARY KEY,
            user_id NVARCHAR(64) NOT NULL,
            claim_date NVARCHAR(16) NOT NULL,
            tier INT NOT NULL,
            reward_exp INT NOT NULL,
            claimed_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            CONSTRAINT UQ_quest_milestone_user_day_tier UNIQUE (user_id, claim_date, tier)
          );
          CREATE INDEX IX_quest_milestone_user_day ON dbo.quest_milestone_claims(user_id, claim_date);
        END
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "quest_milestone_claims" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "user_id" TEXT NOT NULL,
          "claim_date" TEXT NOT NULL,
          "tier" INTEGER NOT NULL,
          "reward_exp" INTEGER NOT NULL,
          "claimed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE("user_id", "claim_date", "tier")
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "IX_quest_milestone_user_day" ON "quest_milestone_claims"("user_id", "claim_date")
      `);
    }
    milestoneTableInitialized = true;
  } catch (err) {
    console.warn('ensureQuestMilestoneTable warning:', err);
  }
}

const MILESTONE_SPECS = [
  { tier: 1, ratio: 0.25, rewardExp: 20, icon: '🎁', title: 'Khởi động' },
  { tier: 2, ratio: 0.5, rewardExp: 50, icon: '🎁', title: 'Tăng tốc' },
  { tier: 3, ratio: 0.75, rewardExp: 100, icon: '💎', title: 'Bứt phá' },
  { tier: 4, ratio: 1.0, rewardExp: 200, icon: '🏆', title: 'Hoàn hảo' }
] as const;

function buildMilestoneDefinitions(totalQuests: number) {
  const safeTotal = Math.max(1, totalQuests);
  let prevCount = 0;
  return MILESTONE_SPECS.map((spec, idx) => {
    const rawCount = idx === MILESTONE_SPECS.length - 1
      ? safeTotal
      : Math.max(1, Math.round(safeTotal * spec.ratio));
    const requiredCount = Math.min(safeTotal, Math.max(prevCount === safeTotal ? safeTotal : prevCount + 1, rawCount));
    prevCount = requiredCount;
    return {
      tier: spec.tier,
      title: spec.title,
      requiredCount,
      percent: Math.min(100, Math.round((requiredCount / safeTotal) * 100)),
      label: `${requiredCount} Mốc`,
      rewardExp: spec.rewardExp,
      icon: spec.icon
    };
  });
}

export class QuestService {
  /**
   * Get all active quests with user's progress and claim status
   */
  static async getQuestsForUser(userId: string) {
    const now = new Date();
    const [quests, userQuests] = await Promise.all([
      prisma.quest.findMany({
        where: { isActive: true },
        include: { rewardItem: true },
        orderBy: [{ category: 'asc' }, { createdAt: 'asc' }]
      }),
      prisma.userQuest.findMany({
        where: { userId }
      })
    ]);

    const userQuestMap = new Map<string, any>(userQuests.map((uq: any) => [uq.questId, uq]));

    // Format and handle daily reset if needed
    const result = await Promise.all(
      quests.map(async (quest: any) => {
        let uq = userQuestMap.get(quest.id);

        if (uq && quest.category === 'DAILY') {
          const lastUpdated = new Date(uq.updatedAt);
          if (!isSameDay(lastUpdated, now)) {
            // Reset daily quest for the new day
            uq = await prisma.userQuest.update({
              where: { id: uq.id },
              data: {
                progress: 0,
                isCompleted: false,
                isClaimed: false,
                claimedAt: null
              }
            });
          }
        }

        const progress = uq?.progress ?? 0;
        const isCompleted = uq ? (uq.isCompleted || progress >= quest.targetCount) : false;
        const isClaimed = uq?.isClaimed ?? false;

        return {
          id: quest.id,
          title: quest.title,
          description: quest.description,
          category: quest.category,
          actionType: quest.actionType,
          targetCount: quest.targetCount,
          rewardExp: quest.rewardExp,
          rewardItemId: quest.rewardItemId,
          rewardItem: quest.rewardItem ? formatItem(quest.rewardItem) : null,
          progress,
          isCompleted,
          isClaimed,
          claimedAt: uq?.claimedAt ?? null
        };
      })
    );

    return result;
  }

  /**
   * Record progress for an action type performed by a user
   */
  static async recordActionProgress(userId: string, actionType: string, count: number = 1) {
    try {
      const now = new Date();
      const activeQuests = await prisma.quest.findMany({
        where: { actionType, isActive: true }
      });

      if (activeQuests.length === 0) return;

      for (const quest of activeQuests) {
        let uq = await prisma.userQuest.findUnique({
          where: { userId_questId: { userId, questId: quest.id } }
        });

        if (uq && quest.category === 'DAILY') {
          const lastUpdated = new Date(uq.updatedAt);
          if (!isSameDay(lastUpdated, now)) {
            uq = await prisma.userQuest.update({
              where: { id: uq.id },
              data: {
                progress: 0,
                isCompleted: false,
                isClaimed: false,
                claimedAt: null
              }
            });
          }
        }

        // If already claimed, don't update progress
        if (uq?.isClaimed) continue;

        const currentProgress = uq?.progress ?? 0;
        const newProgress = Math.min(quest.targetCount, currentProgress + count);
        const isCompleted = newProgress >= quest.targetCount;

        const updatedUq = await prisma.userQuest.upsert({
          where: { userId_questId: { userId, questId: quest.id } },
          update: {
            progress: newProgress,
            isCompleted
          },
          create: {
            userId,
            questId: quest.id,
            progress: newProgress,
            isCompleted,
            isClaimed: false
          }
        });

        // Notify client on every progress update so QuestModal progress bar updates live
        io.to(`user_${userId}`).emit('quest_updated', {
          questId: quest.id,
          actionType,
          progress: updatedUq.progress,
          targetCount: quest.targetCount,
          isCompleted
        });

        // Notify client if newly completed
        if (isCompleted && (!uq || !uq.isCompleted)) {
          io.to(`user_${userId}`).emit('quest_completed', {
            questId: quest.id,
            title: quest.title,
            rewardExp: quest.rewardExp
          });
        }
      }
    } catch (error) {
      console.error('Error tracking quest progress:', error);
    }
  }

  /**
   * Claim reward for a completed quest
   */
  static async claimReward(userId: string, questId: string) {
    const quest = await prisma.quest.findUnique({
      where: { id: questId },
      include: { rewardItem: true }
    });

    if (!quest) {
      return { error: 'Nhiệm vụ không tồn tại.', status: 404 };
    }

    const uq = await prisma.userQuest.findUnique({
      where: { userId_questId: { userId, questId } }
    });

    if (!uq || (!uq.isCompleted && uq.progress < quest.targetCount)) {
      return { error: 'Bạn chưa hoàn thành nhiệm vụ này.', status: 400 };
    }

    if (uq.isClaimed) {
      return { error: 'Bạn đã nhận thưởng nhiệm vụ này rồi.', status: 400 };
    }

    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        userItems: { where: { isEquipped: true }, include: { item: true } },
        petType: true
      }
    });

    if (!pet) {
      return { error: 'Bạn cần nhận nuôi thú cưng để nhận thưởng.', status: 400 };
    }

    const expGain = quest.rewardExp;
    const newExp = pet.exp + expGain;
    const nextLevelExp = getExpForNextLevel(pet.level);

    // Perform updates in transaction — accumulate into EXP tank (matching pet.ts)
    const [updatedPet, updatedUq] = await prisma.$transaction([
      prisma.userPet.update({
        where: { id: pet.id },
        data: {
          exp: newExp,
          currentState: 'CELEBRATING'
        },
        include: {
          petType: true,
          userItems: { where: { isEquipped: true }, include: { item: true } }
        }
      }),
      // Mark quest as claimed
      prisma.userQuest.update({
        where: { id: uq.id },
        data: {
          isCompleted: true,
          isClaimed: true,
          claimedAt: new Date()
        }
      }),
      // Create EXP Record
      prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: expGain,
          source: 'QUEST',
          description: `Phần thưởng nhiệm vụ: ${quest.title}`
        }
      })
    ]);

    // Department Garden Exp
    if (pet.user.deptId) {
      await prisma.department.update({
        where: { id: pet.user.deptId },
        data: { gardenExp: { increment: expGain } }
      });
    }

    // Award Item if configured
    let rewardedItem: any = null;
    if (quest.rewardItemId && quest.rewardItem) {
      const existingUserItem = await prisma.userItem.findFirst({
        where: {
          userId,
          itemId: quest.rewardItemId,
          ...(quest.rewardItem.itemType === 'SKIN' ? {} : { petId: pet.id })
        }
      });

      if (existingUserItem) {
        await prisma.userItem.update({
          where: { id: existingUserItem.id },
          data: { quantity: { increment: 1 } }
        });
      } else {
        await prisma.userItem.create({
          data: {
            userId,
            itemId: quest.rewardItemId,
            petId: quest.rewardItem.itemType === 'SKIN' ? null : pet.id,
            quantity: 1,
            isEquipped: false
          }
        });
      }
      rewardedItem = formatItem(quest.rewardItem);
    }

    const formattedPet = {
      ...formatUserPet(updatedPet),
      nextLevelExp,
      expProgress: Math.min(100, Math.round((newExp / nextLevelExp) * 100))
    };

    return {
      status: 200,
      data: {
        message: `Nhận thành công +${expGain} EXP vào bể chứa thú cưng! ✨`,
        expGained: expGain,
        didLevelUp: false,
        rewardItem: rewardedItem,
        pet: formattedPet,
        quest: {
          id: quest.id,
          title: quest.title,
          isCompleted: true,
          isClaimed: true,
          claimedAt: updatedUq.claimedAt
        }
      }
    };
  }

  /**
   * Lấy trạng thái 4 Mốc Thưởng nhiệm vụ của người dùng trong ngày
   */
  static async getMilestonesForUser(userId: string) {
    await ensureQuestMilestoneTable();
    const todayKey = getLocalDateKey();
    const mssql = isSqlServerDb();

    const [quests, claimedRows, pet] = await Promise.all([
      QuestService.getQuestsForUser(userId),
      prisma.$queryRawUnsafe<Array<{ tier: number; reward_exp: number }>>(
        mssql
          ? `SELECT tier, reward_exp FROM dbo.quest_milestone_claims WHERE user_id = @P1 AND claim_date = @P2`
          : `SELECT "tier", "reward_exp" FROM "quest_milestone_claims" WHERE "user_id" = ? AND "claim_date" = ?`,
        userId,
        todayKey
      ),
      prisma.userPet.findUnique({
        where: { userId },
        select: { exp: true, level: true }
      })
    ]);

    const claimedTierSet = new Set(claimedRows.map(r => Number(r.tier)));
    const milestoneClaimedExp = claimedRows.reduce((sum, r) => sum + Number(r.reward_exp || 0), 0);
    const questClaimedExp = quests
      .filter(q => q.isClaimed)
      .reduce((sum, q) => sum + Number(q.rewardExp || 0), 0);
    const totalQuests = quests.length;
    const completedQuests = quests.filter(q => q.isCompleted).length;

    const milestones = buildMilestoneDefinitions(totalQuests).map(m => ({
      ...m,
      isReached: totalQuests > 0 && completedQuests >= m.requiredCount,
      isClaimed: claimedTierSet.has(m.tier)
    }));

    return {
      claimDate: todayKey,
      totalQuests,
      completedQuests,
      claimedExpTotal: questClaimedExp + milestoneClaimedExp,
      petExp: pet?.exp ?? 0,
      petLevel: pet?.level ?? 1,
      milestones
    };
  }

  /**
   * Nhận thưởng một Mốc Nhiệm Vụ (tier 1..4) trong ngày
   */
  static async claimMilestone(userId: string, tier: number) {
    if (!Number.isInteger(tier) || tier < 1 || tier > 4) {
      return { error: 'Mốc thưởng không hợp lệ.', status: 400 };
    }

    const state = await QuestService.getMilestonesForUser(userId);
    const target = state.milestones.find(m => m.tier === tier);
    if (!target) {
      return { error: 'Không tìm thấy mốc thưởng.', status: 404 };
    }
    if (!target.isReached) {
      return {
        error: `Bạn cần hoàn thành tối thiểu ${target.requiredCount} nhiệm vụ để mở khóa Mốc ${tier} (hiện có ${state.completedQuests}/${state.totalQuests}).`,
        status: 400
      };
    }
    if (target.isClaimed) {
      return { error: `Bạn đã nhận thưởng Mốc ${tier} hôm nay rồi.`, status: 409 };
    }

    const pet = await prisma.userPet.findUnique({
      where: { userId },
      include: {
        user: true,
        userItems: { where: { isEquipped: true }, include: { item: true } },
        petType: true
      }
    });
    if (!pet) {
      return { error: 'Bạn cần nhận nuôi thú cưng để nhận thưởng mốc.', status: 400 };
    }

    const mssql = isSqlServerDb();
    const claimId = `qms_${userId.slice(0, 8)}_${state.claimDate}_${tier}`;

    try {
      await prisma.$executeRawUnsafe(
        mssql
          ? `INSERT INTO dbo.quest_milestone_claims (id, user_id, claim_date, tier, reward_exp) VALUES (@P1, @P2, @P3, @P4, @P5)`
          : `INSERT INTO "quest_milestone_claims" ("id", "user_id", "claim_date", "tier", "reward_exp") VALUES (?, ?, ?, ?, ?)`,
        claimId,
        userId,
        state.claimDate,
        tier,
        target.rewardExp
      );
    } catch {
      return { error: `Bạn đã nhận thưởng Mốc ${tier} hôm nay rồi.`, status: 409 };
    }

    const newExp = pet.exp + target.rewardExp;
    const nextLevelExp = getExpForNextLevel(pet.level);

    const [updatedPet] = await prisma.$transaction([
      prisma.userPet.update({
        where: { id: pet.id },
        data: {
          exp: newExp,
          currentState: 'CELEBRATING'
        },
        include: {
          petType: true,
          userItems: { where: { isEquipped: true }, include: { item: true } }
        }
      }),
      prisma.eXPRecord.create({
        data: {
          userId,
          petId: pet.id,
          deptId: pet.user.deptId,
          amount: target.rewardExp,
          source: 'QUEST_MILESTONE',
          description: `Thưởng Mốc ${tier} (${target.title} - ${target.requiredCount} nhiệm vụ)`
        }
      })
    ]);

    if (pet.user.deptId) {
      await prisma.department.update({
        where: { id: pet.user.deptId },
        data: { gardenExp: { increment: target.rewardExp } }
      });
    }

    const formattedPet = {
      ...formatUserPet(updatedPet),
      nextLevelExp,
      expProgress: Math.min(100, Math.round((newExp / nextLevelExp) * 100))
    };

    return {
      status: 200,
      data: {
        message: `🎉 Nhận thưởng Mốc ${tier} (${target.title}) thành công! +${target.rewardExp} EXP vào bể chứa thú cưng.`,
        expGained: target.rewardExp,
        pet: formattedPet,
        milestone: {
          ...target,
          isClaimed: true
        }
      }
    };
  }
}
