const { PrismaClient } = require('@prisma/client');
require('dotenv').config();
const prisma = new PrismaClient();

async function main() {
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
  console.log('garden_tree_ornaments table is ready.');
}

main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
