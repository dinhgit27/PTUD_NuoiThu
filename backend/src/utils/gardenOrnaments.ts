import { prisma } from './prisma';

let ornamentsTableInitialized = false;
let treeCatalogTablesInitialized = false;

const isSqlServer = () => !(process.env.DATABASE_URL || '').toLowerCase().startsWith('file:');

export interface GardenTreeTypeRecord {
  id: string;
  name: string;
  description: string;
  spriteSheetUrl: string;
  columns: number;
  rows: number;
  fps: number;
  slotCount: number;
  isActive: boolean;
  isDefault: boolean;
  createdAt: number;
}

export interface GardenOrnamentCatalogRecord {
  id: string;
  label: string;
  imageUrl: string;
  isActive: boolean;
  isDefault: boolean;
  createdAt: number;
}

export interface GardenTreeConfigSnapshot {
  featureEnabled: boolean;
  defaultTreeTypeId: string;
  treeTypes: GardenTreeTypeRecord[];
  ornaments: GardenOrnamentCatalogRecord[];
}

export const DEFAULT_ORNAMENT_CATALOG: Array<{ id: string; label: string; imageUrl: string }> = [
  { id: 'red', label: 'Đỏ', imageUrl: '/sprites/garden/ornaments/red.png' },
  { id: 'gold', label: 'Vàng', imageUrl: '/sprites/garden/ornaments/gold.png' },
  { id: 'blue', label: 'Xanh dương', imageUrl: '/sprites/garden/ornaments/blue.png' },
  { id: 'pink', label: 'Hồng', imageUrl: '/sprites/garden/ornaments/pink.png' },
  { id: 'green_stripe', label: 'Xanh lá sọc vàng', imageUrl: '/sprites/garden/ornaments/green_stripe.png' },
  { id: 'candy', label: 'Kẹo đỏ-trắng', imageUrl: '/sprites/garden/ornaments/candy.png' },
  { id: 'gold_pattern', label: 'Vàng họa tiết', imageUrl: '/sprites/garden/ornaments/gold_pattern.png' },
  { id: 'snowflake', label: 'Bông tuyết', imageUrl: '/sprites/garden/ornaments/snowflake.png' }
];

/** Tự khởi tạo bảng garden_tree_ornaments nếu môi trường mới chưa chạy script init */
export async function ensureGardenOrnamentsTable(): Promise<void> {
  if (ornamentsTableInitialized) return;
  try {
    if (!isSqlServer()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "garden_tree_ornaments" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "dept_id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "user_name" TEXT NOT NULL,
          "style" TEXT NOT NULL,
          "slot" INTEGER NOT NULL,
          "wish" TEXT NOT NULL,
          "hearts" INTEGER NOT NULL DEFAULT 0,
          "blessed_by" TEXT,
          "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE("dept_id", "slot")
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "IX_garden_tree_ornaments_user" ON "garden_tree_ornaments"("user_id")
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.garden_tree_ornaments', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.garden_tree_ornaments (
            id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
            dept_id NVARCHAR(36) NOT NULL,
            user_id NVARCHAR(36) NOT NULL,
            user_name NVARCHAR(255) NOT NULL,
            style NVARCHAR(50) NOT NULL,
            slot INT NOT NULL,
            wish NVARCHAR(255) NOT NULL,
            hearts INT NOT NULL DEFAULT 0,
            blessed_by NVARCHAR(MAX) NULL,
            created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            CONSTRAINT UQ_garden_tree_ornaments_dept_slot UNIQUE (dept_id, slot)
          );
          CREATE INDEX IX_garden_tree_ornaments_user ON dbo.garden_tree_ornaments(user_id);
        END
      `);
    }
    ornamentsTableInitialized = true;
  } catch (err) {
    console.warn('ensureGardenOrnamentsTable warning:', err);
  }
}

/** Tự khởi tạo & seed bảng cấu hình cây chung (garden_tree_settings, garden_tree_types, garden_ornament_catalog) */
export async function ensureGardenTreeCatalogTables(): Promise<void> {
  if (treeCatalogTablesInitialized) return;
  try {
    if (!isSqlServer()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS garden_tree_settings (
          id TEXT PRIMARY KEY,
          is_enabled INTEGER NOT NULL DEFAULT 1,
          default_tree_type_id TEXT NOT NULL DEFAULT 'christmas_tree'
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS garden_tree_types (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          sprite_sheet_url TEXT NOT NULL,
          columns INTEGER NOT NULL DEFAULT 4,
          rows INTEGER NOT NULL DEFAULT 4,
          fps INTEGER NOT NULL DEFAULT 8,
          slot_count INTEGER NOT NULL DEFAULT 20,
          is_active INTEGER NOT NULL DEFAULT 1,
          is_default INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS garden_ornament_catalog (
          id TEXT PRIMARY KEY,
          label TEXT NOT NULL,
          image_url TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          is_default INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )
      `);
      await prisma.$executeRawUnsafe(
        `INSERT OR IGNORE INTO garden_tree_settings (id, is_enabled, default_tree_type_id) VALUES ('default', 1, 'christmas_tree')`
      );
      await prisma.$executeRawUnsafe(
        `INSERT OR IGNORE INTO garden_tree_types (id, name, description, sprite_sheet_url, columns, rows, fps, slot_count, is_active, is_default, created_at)
         VALUES ('christmas_tree', 'Cây Thông Giáng Sinh', 'Cây thông Noel pixel lung linh mặc định của khu vườn.', '/sprites/garden/christmas_tree_sheet.png', 4, 4, 8, 20, 1, 1, ?)`,
        Date.now()
      );
      for (const item of DEFAULT_ORNAMENT_CATALOG) {
        await prisma.$executeRawUnsafe(
          `INSERT OR IGNORE INTO garden_ornament_catalog (id, label, image_url, is_active, is_default, created_at)
           VALUES (?, ?, ?, 1, 1, ?)`,
          item.id,
          item.label,
          item.imageUrl,
          Date.now()
        );
        await prisma.$executeRawUnsafe(
          `UPDATE garden_ornament_catalog SET image_url = ? WHERE id = ? AND image_url LIKE '/sprites/garden/ornament_%'`,
          item.imageUrl,
          item.id
        );
      }
    } else {
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.garden_tree_settings', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.garden_tree_settings (
            id NVARCHAR(50) NOT NULL PRIMARY KEY,
            is_enabled INT NOT NULL DEFAULT 1,
            default_tree_type_id NVARCHAR(100) NOT NULL DEFAULT 'christmas_tree'
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.garden_tree_types', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.garden_tree_types (
            id NVARCHAR(100) NOT NULL PRIMARY KEY,
            name NVARCHAR(120) NOT NULL,
            description NVARCHAR(500) NOT NULL DEFAULT '',
            sprite_sheet_url NVARCHAR(500) NOT NULL,
            columns INT NOT NULL DEFAULT 4,
            rows INT NOT NULL DEFAULT 4,
            fps INT NOT NULL DEFAULT 8,
            slot_count INT NOT NULL DEFAULT 20,
            is_active INT NOT NULL DEFAULT 1,
            is_default INT NOT NULL DEFAULT 0,
            created_at BIGINT NOT NULL
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF OBJECT_ID('dbo.garden_ornament_catalog', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.garden_ornament_catalog (
            id NVARCHAR(100) NOT NULL PRIMARY KEY,
            label NVARCHAR(120) NOT NULL,
            image_url NVARCHAR(500) NOT NULL,
            is_active INT NOT NULL DEFAULT 1,
            is_default INT NOT NULL DEFAULT 0,
            created_at BIGINT NOT NULL
          );
        END
      `);
      await prisma.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT 1 FROM dbo.garden_tree_settings WHERE id = 'default')
        BEGIN
          INSERT INTO dbo.garden_tree_settings (id, is_enabled, default_tree_type_id)
          VALUES ('default', 1, 'christmas_tree');
        END
      `);
      await prisma.$executeRawUnsafe(
        `IF NOT EXISTS (SELECT 1 FROM dbo.garden_tree_types WHERE id = 'christmas_tree')
         BEGIN
           INSERT INTO dbo.garden_tree_types (id, name, description, sprite_sheet_url, columns, rows, fps, slot_count, is_active, is_default, created_at)
           VALUES ('christmas_tree', N'Cây Thông Giáng Sinh', N'Cây thông Noel pixel lung linh mặc định của khu vườn.', '/sprites/garden/christmas_tree_sheet.png', 4, 4, 8, 20, 1, 1, @P1);
         END`,
        Date.now()
      );
      for (const item of DEFAULT_ORNAMENT_CATALOG) {
        await prisma.$executeRawUnsafe(
          `IF NOT EXISTS (SELECT 1 FROM dbo.garden_ornament_catalog WHERE id = @P1)
           BEGIN
             INSERT INTO dbo.garden_ornament_catalog (id, label, image_url, is_active, is_default, created_at)
             VALUES (@P1, @P2, @P3, 1, 1, @P4);
           END
           ELSE
           BEGIN
             UPDATE dbo.garden_ornament_catalog SET image_url = @P3 WHERE id = @P1 AND image_url LIKE '/sprites/garden/ornament_%';
           END`,
          item.id,
          item.label,
          item.imageUrl,
          Date.now()
        );
      }
    }
    treeCatalogTablesInitialized = true;
  } catch (err) {
    console.warn('ensureGardenTreeCatalogTables warning:', err);
  }
}

export async function getGardenTreeConfigSnapshot(): Promise<GardenTreeConfigSnapshot> {
  await ensureGardenTreeCatalogTables();
  const [settingsRows, treeRows, ornamentRows] = await Promise.all([
    prisma.$queryRawUnsafe<Array<{ is_enabled: number; default_tree_type_id: string }>>(
      `SELECT is_enabled, default_tree_type_id FROM garden_tree_settings WHERE id = 'default'`
    ),
    prisma.$queryRawUnsafe<Array<{
      id: string;
      name: string;
      description: string;
      sprite_sheet_url: string;
      columns: number;
      rows: number;
      fps: number;
      slot_count: number;
      is_active: number;
      is_default: number;
      created_at: number | bigint;
    }>>(`SELECT * FROM garden_tree_types ORDER BY is_default DESC, created_at ASC`),
    prisma.$queryRawUnsafe<Array<{
      id: string;
      label: string;
      image_url: string;
      is_active: number;
      is_default: number;
      created_at: number | bigint;
    }>>(`SELECT * FROM garden_ornament_catalog ORDER BY is_default DESC, created_at ASC`)
  ]);

  const setting = settingsRows[0];
  return {
    featureEnabled: setting ? Number(setting.is_enabled) !== 0 : true,
    defaultTreeTypeId: setting?.default_tree_type_id || 'christmas_tree',
    treeTypes: treeRows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      spriteSheetUrl: r.sprite_sheet_url,
      columns: Number(r.columns) || 4,
      rows: Number(r.rows) || 4,
      fps: Number(r.fps) || 8,
      slotCount: Number(r.slot_count) || 20,
      isActive: Number(r.is_active) !== 0,
      isDefault: Number(r.is_default) !== 0,
      createdAt: Number(r.created_at) || 0
    })),
    ornaments: ornamentRows.map(r => ({
      id: r.id,
      label: r.label,
      imageUrl: r.image_url,
      isActive: Number(r.is_active) !== 0,
      isDefault: Number(r.is_default) !== 0,
      createdAt: Number(r.created_at) || 0
    }))
  };
}
