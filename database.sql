-- ==============================================================================
-- OfficePet 2D Pixel Art - Master Database Initialization & Setup Script
-- Hệ thống Nuôi Thú Cưng Ảo Văn Phòng & Đồng Hành Năng Suất (OfficePet)
-- Microsoft SQL Server 2016 / 2019 / 2022 / SQL Server Express / Azure SQL
-- File này được lưu tại thư mục gốc repository để mọi thành viên trên Git dễ dàng
-- mở bằng SSMS / Azure Data Studio / DBeaver và chạy trực tiếp (F5).
-- ==============================================================================

-- 0. TẠO CƠ SỞ DỮ LIỆU (DATABASE) NẾU CHƯA TỒN TẠI
IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = N'officepet')
BEGIN
    CREATE DATABASE [officepet];
    PRINT N'-> Đã tạo mới cơ sở dữ liệu [officepet] thành công.';
END
ELSE
BEGIN
    PRINT N'-> Cơ sở dữ liệu [officepet] đã sẵn sàng.';
END
GO

USE [officepet];
GO

-- ==============================================================================
-- PHẦN 1: TẠO CẤU TRÚC 26 BẢNG DỮ LIỆU (TABLE DDL - IDEMPOTENT)
-- ==============================================================================

-- 1. Bảng organizations (Công ty / Tổ chức)
IF OBJECT_ID('dbo.organizations', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.organizations (
        org_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(255) NOT NULL,
        domain NVARCHAR(255) NOT NULL UNIQUE,
        package_tier NVARCHAR(50) NOT NULL DEFAULT 'STANDARD',
        status NVARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
        expires_at DATETIME2 NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- 2. Bảng garden_backgrounds (Bối cảnh khu vườn pixel art)
IF OBJECT_ID('dbo.garden_backgrounds', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.garden_backgrounds (
        background_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(255) NOT NULL UNIQUE,
        image_url NVARCHAR(1000) NOT NULL,
        animation_frames INT NOT NULL DEFAULT 1,
        animation_fps INT NOT NULL DEFAULT 0,
        animation_columns INT NOT NULL DEFAULT 1,
        animation_rows INT NOT NULL DEFAULT 1,
        thumbnail_url NVARCHAR(1000) NULL,
        description NVARCHAR(1000) NULL,
        exp_price INT NOT NULL DEFAULT 0,
        is_recommended BIT NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- 3. Bảng departments (Phòng ban & Khu vườn ảo chung)
IF OBJECT_ID('dbo.departments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.departments (
        dept_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        org_id NVARCHAR(36) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        invite_code NVARCHAR(100) NOT NULL UNIQUE,
        work_hours NVARCHAR(100) NULL,
        garden_level INT NOT NULL DEFAULT 1,
        garden_exp INT NOT NULL DEFAULT 0,
        theme_id NVARCHAR(100) NULL,
        background_id NVARCHAR(36) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_departments_org FOREIGN KEY (org_id) REFERENCES dbo.organizations(org_id) ON DELETE CASCADE,
        CONSTRAINT FK_departments_background FOREIGN KEY (background_id) REFERENCES dbo.garden_backgrounds(background_id) ON DELETE SET NULL
    );
END
GO

-- 4. Bảng users (Tài khoản người dùng & quản trị viên)
IF OBJECT_ID('dbo.users', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.users (
        user_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        org_id NVARCHAR(36) NULL,
        dept_id NVARCHAR(36) NULL,
        email NVARCHAR(255) NOT NULL UNIQUE,
        password_hash NVARCHAR(255) NOT NULL,
        full_name NVARCHAR(255) NOT NULL,
        avatar_url NVARCHAR(1000) NULL,
        role NVARCHAR(50) NOT NULL DEFAULT 'USER',
        status NVARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
        two_factor_secret NVARCHAR(255) NULL,
        two_factor_enabled BIT NOT NULL DEFAULT 0,
        last_login DATETIME2 NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_users_org FOREIGN KEY (org_id) REFERENCES dbo.organizations(org_id) ON DELETE SET NULL,
        CONSTRAINT FK_users_dept FOREIGN KEY (dept_id) REFERENCES dbo.departments(dept_id) ON DELETE NO ACTION
    );
    CREATE INDEX IX_users_email ON dbo.users(email);
    CREATE INDEX IX_users_deptId ON dbo.users(dept_id);
END
GO

-- 5. Bảng user_preferences (Cài đặt cá nhân, nhạc Lo-fi & chu kỳ nhắc nhở)
IF OBJECT_ID('dbo.user_preferences', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_preferences (
        pref_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL UNIQUE,
        fav_music_genre NVARCHAR(100) NULL DEFAULT N'Lo-fi Hip Hop',
        selected_music_track NVARCHAR(MAX) NULL,
        pet_persona NVARCHAR(100) NULL DEFAULT N'Vui vẻ',
        quiet_mode BIT NOT NULL DEFAULT 0,
        dnd_start_time NVARCHAR(50) NULL,
        dnd_end_time NVARCHAR(50) NULL,
        sound_enabled BIT NOT NULL DEFAULT 1,
        ai_learning_enabled BIT NOT NULL DEFAULT 1,
        hydration_interval INT NOT NULL DEFAULT 45,
        posture_interval INT NOT NULL DEFAULT 90,
        ai_context_memory NVARCHAR(MAX) NULL,
        settings NVARCHAR(MAX) NULL,
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_user_preferences_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
END
GO

-- 6. Bảng pet_types (Danh mục loài thú cưng & Sprite Sheet 17 trạng thái)
IF OBJECT_ID('dbo.pet_types', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.pet_types (
        type_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(255) NOT NULL UNIQUE,
        description NVARCHAR(1000) NULL,
        unlock_level INT NOT NULL DEFAULT 1,
        is_active BIT NOT NULL DEFAULT 1,
        is_shop_enabled BIT NOT NULL DEFAULT 0,
        is_purchase_required BIT NOT NULL DEFAULT 0,
        exp_price INT NOT NULL DEFAULT 0,
        sprite_sheet_url NVARCHAR(1000) NOT NULL,
        preview_url NVARCHAR(1000) NULL,
        natural_aspect_ratio FLOAT NOT NULL DEFAULT 1.0,
        frame_config NVARCHAR(MAX) NOT NULL,
        animations NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- 7. Bảng user_pets (Thú cưng người dùng đang nuôi)
IF OBJECT_ID('dbo.user_pets', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_pets (
        pet_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL UNIQUE,
        type_id NVARCHAR(36) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        level INT NOT NULL DEFAULT 1,
        exp INT NOT NULL DEFAULT 0,
        hunger INT NOT NULL DEFAULT 80,
        happiness INT NOT NULL DEFAULT 100,
        health INT NOT NULL DEFAULT 100,
        currentState NVARCHAR(50) NOT NULL DEFAULT 'IDLE',
        currentMode NVARCHAR(50) NOT NULL DEFAULT 'RELAXED',
        daily_interactions_left INT NOT NULL DEFAULT 3,
        last_interaction_at DATETIME2 NULL,
        position_x FLOAT NULL DEFAULT 85.0,
        position_y FLOAT NULL DEFAULT 80.0,
        scale_size NVARCHAR(50) NOT NULL DEFAULT 'MEDIUM',
        is_hidden BIT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_user_pets_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_user_pets_type FOREIGN KEY (type_id) REFERENCES dbo.pet_types(type_id)
    );
END
GO

-- 8. Bảng items (Vật phẩm, thức ăn, phụ kiện trong cửa hàng)
IF OBJECT_ID('dbo.items', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.items (
        item_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(1000) NULL,
        item_type NVARCHAR(50) NOT NULL,
        image_url NVARCHAR(1000) NOT NULL,
        rarity NVARCHAR(50) NOT NULL DEFAULT 'COMMON',
        exp_price INT NOT NULL DEFAULT 0,
        equip_slot NVARCHAR(50) NOT NULL DEFAULT 'AUTO',
        effect NVARCHAR(50) NOT NULL DEFAULT 'NONE',
        effect_value INT NOT NULL DEFAULT 0,
        sprite_sheet_url NVARCHAR(1000) NULL,
        frame_config NVARCHAR(MAX) NULL,
        animations NVARCHAR(MAX) NULL,
        pet_type_id NVARCHAR(36) NULL,
        is_available BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- 9. Bảng user_items (Túi đồ người dùng & vật phẩm trang bị)
IF OBJECT_ID('dbo.user_items', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_items (
        user_item_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        item_id NVARCHAR(36) NOT NULL,
        pet_id NVARCHAR(36) NULL,
        quantity INT NOT NULL DEFAULT 1,
        is_equipped BIT NOT NULL DEFAULT 0,
        acquired_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_user_items_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_user_items_item FOREIGN KEY (item_id) REFERENCES dbo.items(item_id) ON DELETE NO ACTION,
        CONSTRAINT FK_user_items_pet FOREIGN KEY (pet_id) REFERENCES dbo.user_pets(pet_id) ON DELETE NO ACTION
    );
    CREATE INDEX IX_user_items_userId ON dbo.user_items(user_id);
END
GO

-- 10. Bảng purchased_pet_types (Các loài thú đã mua trong cửa hàng)
IF OBJECT_ID('dbo.purchased_pet_types', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.purchased_pet_types (
        purchased_pet_type_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        type_id NVARCHAR(36) NOT NULL,
        acquired_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_purchased_pet_user_type UNIQUE (user_id, type_id),
        CONSTRAINT FK_purchased_pet_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_purchased_pet_type FOREIGN KEY (type_id) REFERENCES dbo.pet_types(type_id) ON DELETE NO ACTION
    );
END
GO

-- 11. Bảng exp_records (Nhật ký tích lũy EXP)
IF OBJECT_ID('dbo.exp_records', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.exp_records (
        exp_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        pet_id NVARCHAR(36) NULL,
        dept_id NVARCHAR(36) NULL,
        amount INT NOT NULL,
        source NVARCHAR(100) NOT NULL,
        description NVARCHAR(500) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_exp_records_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_exp_records_pet FOREIGN KEY (pet_id) REFERENCES dbo.user_pets(pet_id) ON DELETE NO ACTION,
        CONSTRAINT FK_exp_records_dept FOREIGN KEY (dept_id) REFERENCES dbo.departments(dept_id) ON DELETE NO ACTION
    );
    CREATE INDEX IX_exp_records_userId ON dbo.exp_records(user_id);
    CREATE INDEX IX_exp_records_deptId ON dbo.exp_records(dept_id);
END
GO

-- 12. Bảng work_sessions (Phiên làm việc Pomodoro)
IF OBJECT_ID('dbo.work_sessions', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.work_sessions (
        session_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        mode NVARCHAR(50) NOT NULL DEFAULT 'RELAXED',
        start_time DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        end_time DATETIME2 NULL,
        duration_minutes INT NOT NULL DEFAULT 0,
        focus_score INT NOT NULL DEFAULT 100,
        violations_count INT NOT NULL DEFAULT 0,
        is_completed BIT NOT NULL DEFAULT 0,
        CONSTRAINT FK_work_sessions_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
    CREATE INDEX IX_work_sessions_userId ON dbo.work_sessions(user_id);
END
GO

-- 13. Bảng daily_goals (Mục tiêu hàng ngày & chuỗi ngày chuyên cần)
IF OBJECT_ID('dbo.daily_goals', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.daily_goals (
        goal_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        target_date DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        target_hours FLOAT NOT NULL DEFAULT 4.0,
        actual_hours FLOAT NOT NULL DEFAULT 0.0,
        streak_count INT NOT NULL DEFAULT 0,
        status NVARCHAR(50) NOT NULL DEFAULT 'IN_PROGRESS',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_daily_goals_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
    CREATE INDEX IX_daily_goals_userId ON dbo.daily_goals(user_id);
END
GO

-- 14. Bảng gifts (Tặng quà giữa các đồng nghiệp)
IF OBJECT_ID('dbo.gifts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.gifts (
        gift_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        sender_id NVARCHAR(36) NOT NULL,
        receiver_id NVARCHAR(36) NOT NULL,
        item_id NVARCHAR(36) NOT NULL,
        message NVARCHAR(500) NULL,
        sent_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        is_opened BIT NOT NULL DEFAULT 0,
        CONSTRAINT FK_gifts_sender FOREIGN KEY (sender_id) REFERENCES dbo.users(user_id) ON DELETE NO ACTION,
        CONSTRAINT FK_gifts_receiver FOREIGN KEY (receiver_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_gifts_item FOREIGN KEY (item_id) REFERENCES dbo.items(item_id) ON DELETE NO ACTION
    );
    CREATE INDEX IX_gifts_receiverId ON dbo.gifts(receiver_id);
END
GO

-- 15. Bảng events & event_participants (Thử thách & sự kiện phòng ban)
IF OBJECT_ID('dbo.events', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.events (
        event_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        dept_id NVARCHAR(36) NULL,
        title NVARCHAR(255) NOT NULL,
        description NVARCHAR(1000) NOT NULL,
        start_time DATETIME2 NOT NULL,
        end_time DATETIME2 NOT NULL,
        target_exp INT NOT NULL DEFAULT 1000,
        current_exp INT NOT NULL DEFAULT 0,
        reward_item_id NVARCHAR(36) NULL,
        reward_exp INT NOT NULL DEFAULT 100,
        status NVARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_events_dept FOREIGN KEY (dept_id) REFERENCES dbo.departments(dept_id) ON DELETE CASCADE,
        CONSTRAINT FK_events_reward FOREIGN KEY (reward_item_id) REFERENCES dbo.items(item_id) ON DELETE SET NULL
    );
END
GO

IF OBJECT_ID('dbo.event_participants', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.event_participants (
        ep_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        event_id NVARCHAR(36) NOT NULL,
        user_id NVARCHAR(36) NOT NULL,
        contributed_exp INT NOT NULL DEFAULT 0,
        is_completed BIT NOT NULL DEFAULT 0,
        joined_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_event_user UNIQUE (event_id, user_id),
        CONSTRAINT FK_ep_event FOREIGN KEY (event_id) REFERENCES dbo.events(event_id) ON DELETE CASCADE,
        CONSTRAINT FK_ep_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE NO ACTION
    );
END
GO

-- 16. Bảng messages & mood_logs (Bong bóng lời thoại & cảm xúc)
IF OBJECT_ID('dbo.messages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.messages (
        msg_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        dept_id NVARCHAR(36) NULL,
        sender_id NVARCHAR(36) NULL,
        title NVARCHAR(255) NULL,
        content NVARCHAR(1000) NOT NULL,
        message_type NVARCHAR(50) NOT NULL DEFAULT 'SPEECH_BUBBLE',
        urgency NVARCHAR(50) NOT NULL DEFAULT 'NORMAL',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_messages_dept FOREIGN KEY (dept_id) REFERENCES dbo.departments(dept_id) ON DELETE CASCADE
    );
END
GO

IF OBJECT_ID('dbo.mood_logs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.mood_logs (
        mood_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        score INT NOT NULL,
        note NVARCHAR(500) NULL,
        ai_recommendation NVARCHAR(1000) NULL,
        logged_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_mood_logs_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
    CREATE INDEX IX_mood_logs_userId ON dbo.mood_logs(user_id);
END
GO

-- 17. Bảng department_backgrounds (Bối cảnh phòng ban đã mua)
IF OBJECT_ID('dbo.department_backgrounds', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.department_backgrounds (
        department_background_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        department_id NVARCHAR(36) NOT NULL,
        background_id NVARCHAR(36) NOT NULL,
        acquired_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_dept_bg UNIQUE (department_id, background_id),
        CONSTRAINT FK_dept_bg_dept FOREIGN KEY (department_id) REFERENCES dbo.departments(dept_id) ON DELETE CASCADE,
        CONSTRAINT FK_dept_bg_bg FOREIGN KEY (background_id) REFERENCES dbo.garden_backgrounds(background_id) ON DELETE NO ACTION
    );
END
GO

-- 18. Bảng audit_logs (Nhật ký bảo mật hệ thống)
IF OBJECT_ID('dbo.audit_logs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.audit_logs (
        log_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        admin_id NVARCHAR(36) NULL,
        action NVARCHAR(255) NOT NULL,
        target_entity NVARCHAR(100) NULL,
        target_id NVARCHAR(100) NULL,
        old_value NVARCHAR(MAX) NULL,
        new_value NVARCHAR(MAX) NULL,
        ip_address NVARCHAR(100) NULL,
        performed_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_audit_logs_admin FOREIGN KEY (admin_id) REFERENCES dbo.users(user_id) ON DELETE SET NULL
    );
    CREATE INDEX IX_audit_logs_adminId ON dbo.audit_logs(admin_id);
END
GO

-- 19. Bảng password_reset_tokens
IF OBJECT_ID('dbo.password_reset_tokens', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.password_reset_tokens (
        reset_token_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        token_hash NVARCHAR(255) NOT NULL UNIQUE,
        expires_at DATETIME2 NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_password_reset_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
    CREATE INDEX IX_pwd_tokens_user ON dbo.password_reset_tokens(user_id, created_at);
END
GO

-- 20. Bảng ai_chat_histories (Bộ nhớ đối thoại AI Companion)
IF OBJECT_ID('dbo.ai_chat_histories', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ai_chat_histories (
        chat_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        role NVARCHAR(50) NOT NULL,
        message NVARCHAR(MAX) NOT NULL,
        mood_context NVARCHAR(500) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ai_chat_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
    CREATE INDEX IX_ai_chat_userId ON dbo.ai_chat_histories(user_id);
END
GO

-- 21. Bảng quests (Nhiệm vụ hàng ngày, tuần, đặc biệt)
IF OBJECT_ID('dbo.quests', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.quests (
        quest_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        title NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX) NOT NULL,
        category NVARCHAR(50) NOT NULL DEFAULT 'DAILY',
        action_type NVARCHAR(50) NOT NULL,
        target_count INT NOT NULL DEFAULT 1,
        reward_exp INT NOT NULL DEFAULT 50,
        reward_item_id NVARCHAR(36) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_quests_reward_item FOREIGN KEY (reward_item_id) REFERENCES dbo.items(item_id) ON DELETE SET NULL
    );
END
GO

-- 22. Bảng user_quests (Tiến độ & nhận thưởng nhiệm vụ của người dùng)
IF OBJECT_ID('dbo.user_quests', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_quests (
        user_quest_id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        quest_id NVARCHAR(36) NOT NULL,
        progress INT NOT NULL DEFAULT 0,
        is_completed BIT NOT NULL DEFAULT 0,
        is_claimed BIT NOT NULL DEFAULT 0,
        claimed_at DATETIME2 NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_user_quest UNIQUE (user_id, quest_id),
        CONSTRAINT FK_user_quests_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE,
        CONSTRAINT FK_user_quests_quest FOREIGN KEY (quest_id) REFERENCES dbo.quests(quest_id) ON DELETE NO ACTION
    );
    CREATE INDEX IX_user_quests_user ON dbo.user_quests(user_id);
    CREATE INDEX IX_user_quests_quest ON dbo.user_quests(quest_id);
END
GO

-- 23. Bảng friendships (Quan hệ bạn bè giữa người dùng)
IF OBJECT_ID('dbo.friendships', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.friendships (
        id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(36) NOT NULL,
        friend_id NVARCHAR(36) NOT NULL,
        status NVARCHAR(50) NOT NULL DEFAULT 'ACCEPTED',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_friendship_pair UNIQUE (user_id, friend_id),
        CONSTRAINT FK_friendships_user FOREIGN KEY (user_id) REFERENCES dbo.users(user_id) ON DELETE CASCADE
    );
END
GO

-- 24. Bảng direct_messages (Tin nhắn trò chuyện riêng 1-1 giữa bạn bè)
IF OBJECT_ID('dbo.direct_messages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.direct_messages (
        id NVARCHAR(36) NOT NULL PRIMARY KEY DEFAULT NEWID(),
        sender_id NVARCHAR(36) NOT NULL,
        receiver_id NVARCHAR(36) NOT NULL,
        content NVARCHAR(1000) NOT NULL,
        is_read BIT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_direct_messages_pair ON dbo.direct_messages(sender_id, receiver_id);
END
GO

-- ==============================================================================
-- PHẦN 2: DỮ LIỆU MẪU BAN ĐẦU (SEED DATA - ĐẦY ĐỦ CHO PHÁT TRIỂN & CHẠY THẬT)
-- ==============================================================================

-- 1. Tổ chức công ty
IF NOT EXISTS (SELECT 1 FROM dbo.organizations WHERE domain = 'techcorp.com')
BEGIN
    INSERT INTO dbo.organizations (org_id, name, domain, package_tier, status)
    VALUES ('org-default-01', N'TechCorp Solutions', 'techcorp.com', 'ENTERPRISE', 'ACTIVE');
END
GO

-- 2. Bối cảnh khu vườn pixel
IF NOT EXISTS (SELECT 1 FROM dbo.garden_backgrounds WHERE name = N'Khu Vườn Mùa Xuân')
BEGIN
    INSERT INTO dbo.garden_backgrounds (background_id, name, image_url, description, exp_price, is_recommended, is_active, animation_frames, animation_fps, animation_columns, animation_rows)
    VALUES ('bg-spring-01', N'Khu Vườn Mùa Xuân', '/backgrounds/garden_spring.png', N'Đồng cỏ xanh tươi, hoa anh đào nở rộ và những đóa hoa pixel đa sắc.', 0, 1, 1, 1, 0, 1, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.garden_backgrounds WHERE name = N'Quán Cafe Pixel Ban Đêm')
BEGIN
    INSERT INTO dbo.garden_backgrounds (background_id, name, image_url, description, exp_price, is_recommended, is_active, animation_frames, animation_fps, animation_columns, animation_rows)
    VALUES ('bg-cafe-01', N'Quán Cafe Pixel Ban Đêm', '/backgrounds/cafe_cozy.png', N'Không gian ấm cúng với ánh đèn vàng, kệ sách và bầu trời đêm ngập sao.', 80, 1, 1, 1, 0, 1, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.garden_backgrounds WHERE name = N'Phòng Làm Việc Cây Xanh')
BEGIN
    INSERT INTO dbo.garden_backgrounds (background_id, name, image_url, description, exp_price, is_recommended, is_active, animation_frames, animation_fps, animation_columns, animation_rows)
    VALUES ('bg-zen-01', N'Phòng Làm Việc Cây Xanh', '/backgrounds/office_zen.png', N'Góc làm việc hiện đại tràn ngập ánh sáng tự nhiên và cây cảnh lọc không khí.', 100, 0, 1, 1, 0, 1, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.garden_backgrounds WHERE name = N'Bãi Biển Hoàng Hôn Pixel')
BEGIN
    INSERT INTO dbo.garden_backgrounds (background_id, name, image_url, description, exp_price, is_recommended, is_active, animation_frames, animation_fps, animation_columns, animation_rows)
    

IF NOT EXISTS (SELECT 1 FROM dbo.garden_backgrounds WHERE name = N'Phòng Trong Nhà Ấm Cúng')
BEGIN
    INSERT INTO dbo.garden_backgrounds (background_id, name, image_url, description, exp_price, is_recommended, is_active, animation_frames, animation_fps, animation_columns, animation_rows)
    VALUES ('bg-indoor-01', N'Phòng Trong Nhà Ấm Cúng', '/backgrounds/room_indoor.png', N'Không gian phòng ngủ và phòng khách ấm cúng với sàn gỗ, giường ngủ và góc đọc sách thư giãn.', 0, 1, 1, 1, 0, 1, 1);
END
GO

-- 3. Phòng ban & Khu vườn làm việc chung
IF NOT EXISTS (SELECT 1 FROM dbo.departments WHERE invite_code = 'TECH01')
BEGIN
    INSERT INTO dbo.departments (dept_id, org_id, name, invite_code, work_hours, garden_level, garden_exp, background_id)
    VALUES ('dept-tech-01', 'org-default-01', N'Phòng Kỹ Thuật & Phần Mềm', 'TECH01', '08:30 - 17:30', 2, 450, 'bg-spring-01');
END
GO

-- 4. Tài khoản người dùng mẫu
-- Mật khẩu Admin: Admin@123
-- Mật khẩu User:  User@123
IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'admin@techcorp.com')
BEGIN
    INSERT INTO dbo.users (user_id, email, password_hash, full_name, role, status, org_id, dept_id)
    VALUES ('user-admin-01', 'admin@techcorp.com', '$2b$10$rMhZseAkijg2K9/nhsup.OztQgYALjacbbnF/cNGnLhu4Gprir4fC', N'OfficePet Admin', 'ADMIN', 'ACTIVE', 'org-default-01', 'dept-tech-01');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'hung@techcorp.com')
BEGIN
    INSERT INTO dbo.users (user_id, email, password_hash, full_name, role, status, org_id, dept_id)
    VALUES ('user-hung-01', 'hung@techcorp.com', '$2b$10$4O/Ppd/X4/ULAQbu2udgYO/tDuVcAjODtd92TpNk2.CZHR70iB0Qe', N'Phi Hùng', 'USER', 'ACTIVE', 'org-default-01', 'dept-tech-01');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'minh@techcorp.com')
BEGIN
    INSERT INTO dbo.users (user_id, email, password_hash, full_name, role, status, org_id, dept_id)
    VALUES ('user-minh-01', 'minh@techcorp.com', '$2b$10$4O/Ppd/X4/ULAQbu2udgYO/tDuVcAjODtd92TpNk2.CZHR70iB0Qe', N'Trần Minh Anh', 'USER', 'ACTIVE', 'org-default-01', 'dept-tech-01');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'ha@techcorp.com')
BEGIN
    INSERT INTO dbo.users (user_id, email, password_hash, full_name, role, status, org_id, dept_id)
    VALUES ('user-ha-01', 'ha@techcorp.com', '$2b$10$4O/Ppd/X4/ULAQbu2udgYO/tDuVcAjODtd92TpNk2.CZHR70iB0Qe', N'Lê Thu Hà', 'USER', 'ACTIVE', 'org-default-01', 'dept-tech-01');
END
GO

-- 5. Cài đặt người dùng (User Preferences)
IF NOT EXISTS (SELECT 1 FROM dbo.user_preferences WHERE user_id = 'user-hung-01')
BEGIN
    INSERT INTO dbo.user_preferences (pref_id, user_id, fav_music_genre, pet_persona, sound_enabled, ai_learning_enabled, hydration_interval, posture_interval)
    VALUES ('pref-hung-01', 'user-hung-01', N'Lo-fi Hip Hop', N'Vui vẻ', 1, 1, 45, 90);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.user_preferences WHERE user_id = 'user-minh-01')
BEGIN
    INSERT INTO dbo.user_preferences (pref_id, user_id, fav_music_genre, pet_persona, sound_enabled, ai_learning_enabled, hydration_interval, posture_interval)
    VALUES ('pref-minh-01', 'user-minh-01', N'Piano Chill', N'Nghiêm túc', 1, 1, 50, 60);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.user_preferences WHERE user_id = 'user-ha-01')
BEGIN
    INSERT INTO dbo.user_preferences (pref_id, user_id, fav_music_genre, pet_persona, sound_enabled, ai_learning_enabled, hydration_interval, posture_interval)
    VALUES ('pref-ha-01', 'user-ha-01', N'Jazz Lo-fi', N'Ngọt ngào', 1, 1, 40, 90);
END
GO

-- 6. Danh mục loài thú cưng (Pet Types với 17 trạng thái hoạt ảnh)

-- Loài thú: Mèo Pixel Shiro
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Mèo Pixel Shiro')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-001', N'Mèo Pixel Shiro', N'Bé mèo mướp màu cam lanh lợi, thích ngủ gật và gõ phím cùng chủ nhân.', 1, 1, 0, 0, 0, '/sprites/cat_default_spritesheet.png', '/sprites/cat_default_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"cat"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false}}');
END
GO

-- Loài thú: Corgi Pixel Bento
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Corgi Pixel Bento')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-002', N'Corgi Pixel Bento', N'Chú cún Corgi chân ngắn vui nhộn, luôn lắc lư theo điệu nhạc Lofi.', 1, 1, 0, 0, 0, '/sprites/corgi_default_spritesheet.png', '/sprites/corgi_default_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"corgi"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false}}');
END
GO

-- Loài thú: Thỏ Pixel Mochi
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Thỏ Pixel Mochi')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-003', N'Thỏ Pixel Mochi', N'Bé thỏ trắng tai dài dịu dàng, luôn chăm chú nhắc bạn uống nước đúng giờ.', 1, 1, 0, 0, 0, '/sprites/rabbit_default_spritesheet.png', '/sprites/rabbit_default_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"rabbit"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false}}');
END
GO

-- Loài thú: 6d49b21dd4bc767826bf5c676790e5da
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'6d49b21dd4bc767826bf5c676790e5da')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-004', N'6d49b21dd4bc767826bf5c676790e5da', N'Thú cưng nhập từ sprite sheet 17 trạng thái', 1, 1, 0, 0, 0, '/sprites/import_1792377980896_dnfyab_spritesheet.png', '/sprites/import_1792377980896_dnfyab_preview.png', 0.9104477611940298, N'{"frameWidth":61,"frameHeight":67,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":0.9104477611940298,"palette":"imported_sprite_sheet","sourceRowCount":17,"alignmentWarning":null,"backgroundRemoved":true}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3],"fps":8,"loop":true}}');
END
GO

-- Loài thú: fou
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'fou')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-005', N'fou', N'Thú cưng nhập từ sprite sheet 17 trạng thái', 1, 1, 0, 0, 100, '/sprites/import_1792377998658_22go8p_spritesheet.png', '/sprites/import_1792377998658_22go8p_preview.png', 0.9104477611940298, N'{"frameWidth":61,"frameHeight":67,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":0.9104477611940298,"palette":"imported_sprite_sheet","sourceRowCount":17,"alignmentWarning":null,"backgroundRemoved":true}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Lucario
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Lucario')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-006', N'Lucario', N'Thú cưng nhập từ sprite sheet 17 trạng thái', 1, 1, 1, 0, 6, '/sprites/import_1792378329233_bbwwdn_spritesheet.png', '/sprites/import_1792378329233_bbwwdn_preview.png', 0.89198606271777, N'{"frameWidth":256,"frameHeight":287,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":0.89198606271777,"palette":"imported_sprite_sheet","sourceRowCount":17,"alignmentWarning":null,"backgroundRemoved":true}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Lmy
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Lmy')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-007', N'Lmy', N'Thú cưng nhập từ sprite sheet 17 trạng thái', 1, 1, 1, 0, 0, '/sprites/import_1792486209648_jgbfm5_spritesheet.png', '/sprites/import_1792486209648_jgbfm5_preview.png', 0.9558823529411765, N'{"frameWidth":65,"frameHeight":68,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":0.9558823529411765,"palette":"imported_sprite_sheet","sourceRowCount":17,"alignmentWarning":null,"backgroundRemoved":true}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Lmym
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Lmym')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-008', N'Lmym', N'Thú cưng nhập từ sprite sheet 17 trạng thái', 1, 1, 1, 0, 0, '/sprites/import_1792556979821_sarocq_spritesheet.png', '/sprites/import_1792556979821_sarocq_preview.png', 0.8181818181818182, N'{"frameWidth":72,"frameHeight":88,"totalColumns":4,"totalRows":17,"totalFrames":68,"framesPerState":4,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":0.8181818181818182,"palette":"imported_sprite_sheet","sourceRowCount":17,"alignmentWarning":null,"backgroundRemoved":true}', N'{"IDLE":{"row":0,"frames":[0,1,2,3],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[4,5,6,7],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[8,9,10,11],"fps":3,"loop":true},"WAKING_UP":{"row":3,"frames":[12,13,14,15],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[16,17,18,19],"fps":8,"loop":true},"SAD":{"row":5,"frames":[20,21,22,23],"fps":4,"loop":true},"YAWNING":{"row":6,"frames":[24,25,26,27],"fps":4,"loop":true},"HUNGRY":{"row":7,"frames":[28,29,30,31],"fps":5,"loop":true},"EATING":{"row":8,"frames":[32,33,34,35],"fps":7,"loop":true},"PETTING":{"row":9,"frames":[36,37,38,39],"fps":8,"loop":true},"DANCING":{"row":10,"frames":[40,41,42,43],"fps":10,"loop":true},"DRINKING":{"row":11,"frames":[44,45,46,47],"fps":6,"loop":true},"EXERCISING":{"row":12,"frames":[48,49,50,51],"fps":9,"loop":true},"WAVING":{"row":13,"frames":[52,53,54,55],"fps":7,"loop":true},"THANKING":{"row":14,"frames":[56,57,58,59],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[60,61,62,63],"fps":10,"loop":false},"EVOLVING":{"row":16,"frames":[64,65,66,67],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Saber
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Saber')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-009', N'Saber', N'Nhân vật hiệp sĩ Saber đồ họa 2D Pixel Art', 1, 1, 0, 0, 0, '/sprites/saber_spritesheet.png', '/sprites/saber_preview.png', 1, N'{"frameWidth":128,"frameHeight":128,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":204,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"custom","actionUpload":true,"tileResolution":128}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15,16,17,18,19,20,21,22,23],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27,28,29,30,31,32,33,34,35],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41,42,43,44,45,46,47],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52,53,54,55,56,57,58,59],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65,66,67,68,69,70,71],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75,76,77,78,79,80,81,82,83],"fps":8,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91,92,93,94,95],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99,100,101,102,103,104,105,106,107],"fps":4,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112,113,114,115,116,117,118,119],"fps":5,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123,124,125,126,127,128,129,130,131],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139,140,141,142,143],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147,148,149,150,151,152,153,154,155],"fps":6,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159,160,161,162,163,164,165,166,167],"fps":8,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172,173,174,175,176,177,178,179],"fps":4,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185,186,187,188,189,190,191],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Mèo Bóng Đêm
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Mèo Bóng Đêm')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-010', N'Mèo Bóng Đêm', N'mèo đen thân thon có đốm tím đeo kính', 1, 1, 0, 0, 0, '/sprites/m_o_b_ng___m_spritesheet.png', '/sprites/m_o_b_ng___m_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"cat"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: chim cánh cụt
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'chim cánh cụt')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-011', N'chim cánh cụt', N'chim cánh cụt', 1, 1, 0, 0, 0, '/sprites/chim_canh_cut_spritesheet.png', '/sprites/chim_canh_cut_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"penguin"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Chim Cánh Cụt Khăn Đỏ
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Chim Cánh Cụt Khăn Đỏ')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-012', N'Chim Cánh Cụt Khăn Đỏ', N'chim cánh cụt quàng khăn đỏ', 1, 1, 0, 0, 0, '/sprites/chim_canh_cut_khan_do_spritesheet.png', '/sprites/chim_canh_cut_khan_do_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"penguin"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Pingu Cute
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Pingu Cute')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-013', N'Pingu Cute', N'bé chim cánh cụt mập quàng khăn len đỏ', 1, 1, 0, 0, 0, '/sprites/pingu_cute_spritesheet.png', '/sprites/pingu_cute_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"penguin"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: husky
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'husky')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-014', N'husky', N'husky', 1, 1, 0, 0, 0, '/sprites/husky_spritesheet.png', '/sprites/husky_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"husky"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Bồ Câu Phù Thủy
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Bồ Câu Phù Thủy')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-015', N'Bồ Câu Phù Thủy', N'chim bồ câu đội nón phù thủy', 1, 1, 0, 0, 0, '/sprites/bo_cau_phu_thuy_spritesheet.png', '/sprites/bo_cau_phu_thuy_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"pigeon"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Chim Cánh Cụt Pingu
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Chim Cánh Cụt Pingu')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-016', N'Chim Cánh Cụt Pingu', N'Chú chim cánh cụt Chibi ngộ nghĩnh, luôn nhảy nhót và động viên bạn tập trung.', 1, 1, 0, 0, 0, '/sprites/chim_canh_cut_spritesheet.png', '/sprites/chim_canh_cut_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"penguin"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Cún Husky Tuyết
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Cún Husky Tuyết')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-017', N'Cún Husky Tuyết', N'Chú chó Husky mắt xanh ngáo ngơ nhưng cực kỳ trung thành và tràn đầy năng lượng.', 1, 1, 0, 0, 0, '/sprites/husky_spritesheet.png', '/sprites/husky_preview.png', 1, N'{"frameWidth":64,"frameHeight":64,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":95,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"husky"}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75],"fps":6,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":5,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":6,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":5,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":6,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":5,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5],"fps":8,"loop":true}}');
END
GO

-- Loài thú: Saber Arthuria
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'Saber Arthuria')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-018', N'Saber Arthuria', N'Hiệp Sĩ Saber Chibi Pixel Art với đầy đủ hoạt ảnh thở và gõ phím', 1, 1, 1, 0, 5, '/sprites/saber_official_spritesheet.png', '/sprites/saber_official_preview.png', 1, N'{"frameWidth":128,"frameHeight":128,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":101,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"custom","actionUpload":true,"tileResolution":128}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41],"fps":6,"loop":true},"YAWNING":{"row":4,"frames":[48,49,50,51,52],"fps":5,"loop":false},"WAKING_UP":{"row":5,"frames":[60,61,62,63,64,65],"fps":6,"loop":false},"TYPING":{"row":6,"frames":[72,73,74,75,76,77,78,79,80,81,82,83],"fps":8,"loop":true},"EXERCISING":{"row":7,"frames":[84,85,86,87,88,89,90,91],"fps":8,"loop":true},"DRINKING":{"row":8,"frames":[96,97,98,99],"fps":4,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112],"fps":5,"loop":false},"WAVING":{"row":10,"frames":[120,121,122,123],"fps":6,"loop":true},"DANCING":{"row":11,"frames":[132,133,134,135,136,137,138,139],"fps":8,"loop":true},"THANKING":{"row":12,"frames":[144,145,146,147],"fps":6,"loop":false},"HAPPY":{"row":13,"frames":[156,157,158,159],"fps":8,"loop":true},"SAD":{"row":14,"frames":[168,169,170,171,172],"fps":4,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185],"fps":8,"loop":false},"EVOLVING":{"row":16,"frames":[192,193,194,195],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":8,"loop":true}}');
END
GO

-- Loài thú: chuột
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'chuột')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-019', N'chuột', N'Bé chuột Pixel lanh lợi và đáng yêu', 1, 1, 1, 0, 50, '/sprites/chuot_spritesheet.png', '/sprites/chuot_preview.png', 1, N'{"frameWidth":128,"frameHeight":128,"totalColumns":12,"totalRows":11,"totalFrames":132,"framesPerState":6,"activeFramesCount":132,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"custom","actionUpload":true,"tileResolution":128}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":6,"loop":true},"SLEEPING":{"row":1,"frames":[12,13,14,15,16,17,18,19,20,21,22,23],"fps":4,"loop":true},"HUNGRY":{"row":2,"frames":[24,25,26,27,28,29,30,31,32,33,34,35],"fps":4,"loop":true},"EATING":{"row":3,"frames":[36,37,38,39,40,41,42,43,44,45,46,47],"fps":6,"loop":true},"DRINKING":{"row":4,"frames":[48,49,50,51,52,53,54,55,56,57,58,59],"fps":4,"loop":true},"TYPING":{"row":5,"frames":[60,61,62,63,64,65,66,67,68,69,70,71],"fps":8,"loop":true},"PETTING":{"row":6,"frames":[72,73,74,75,76,77,78,79,80,81,82,83],"fps":5,"loop":false},"HAPPY":{"row":7,"frames":[84,85,86,87,88,89,90,91,92,93,94,95],"fps":8,"loop":true},"SAD":{"row":8,"frames":[96,97,98,99,100,101,102,103,104,105,106,107],"fps":4,"loop":false},"DANCING":{"row":9,"frames":[108,109,110,111,112,113,114,115,116,117,118,119],"fps":8,"loop":true},"WAVING":{"row":10,"frames":[120,121,122,123,124,125,126,127,128,129,130,131],"fps":6,"loop":true},"WALKING":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":8,"loop":true}}');
END
GO

-- Loài thú: LUO HONG
IF NOT EXISTS (SELECT 1 FROM dbo.pet_types WHERE name = N'LUO HONG')
BEGIN
    INSERT INTO dbo.pet_types (type_id, name, description, unlock_level, is_active, is_shop_enabled, is_purchase_required, exp_price, sprite_sheet_url, preview_url, natural_aspect_ratio, frame_config, animations)
    VALUES ('pet-type-master-020', N'LUO HONG', N'Nhân vật đại diện LUO HONG với 17 trạng thái hoạt ảnh', 1, 1, 1, 0, 50, '/sprites/luo_hong_spritesheet.png', '/sprites/luo_hong_preview.png', 1, N'{"frameWidth":128,"frameHeight":128,"totalColumns":12,"totalRows":17,"totalFrames":204,"framesPerState":6,"activeFramesCount":204,"renderScale":{"minWidth":100,"maxWidth":150,"minHeight":100,"maxHeight":150,"defaultWidth":120,"defaultHeight":120},"naturalAspectRatio":1,"palette":"custom","actionUpload":true,"tileResolution":128}', N'{"IDLE":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":6,"loop":true},"TYPING":{"row":1,"frames":[12,13,14,15,16,17,18,19,20,21,22,23],"fps":8,"loop":true},"SLEEPING":{"row":2,"frames":[24,25,26,27,28,29,30,31,32,33,34,35],"fps":4,"loop":true},"WAKING_UP":{"row":3,"frames":[36,37,38,39,40,41,42,43,44,45,46,47],"fps":6,"loop":false},"HAPPY":{"row":4,"frames":[48,49,50,51,52,53,54,55,56,57,58,59],"fps":8,"loop":true},"SAD":{"row":5,"frames":[60,61,62,63,64,65,66,67,68,69,70,71],"fps":4,"loop":false},"YAWNING":{"row":6,"frames":[72,73,74,75,76,77,78,79,80,81,82,83],"fps":5,"loop":false},"HUNGRY":{"row":7,"frames":[84,85,86,87,88,89,90,91,92,93,94,95],"fps":4,"loop":true},"EATING":{"row":8,"frames":[96,97,98,99,100,101,102,103,104,105,106,107],"fps":6,"loop":true},"PETTING":{"row":9,"frames":[108,109,110,111,112,113,114,115,116,117,118,119],"fps":5,"loop":false},"DANCING":{"row":10,"frames":[120,121,122,123,124,125,126,127,128,129,130,131],"fps":8,"loop":true},"DRINKING":{"row":11,"frames":[132,133,134,135,136,137,138,139,140,141,142,143],"fps":4,"loop":true},"EXERCISING":{"row":12,"frames":[144,145,146,147,148,149,150,151,152,153,154,155],"fps":8,"loop":true},"WAVING":{"row":13,"frames":[156,157,158,159,160,161,162,163,164,165,166,167],"fps":6,"loop":true},"THANKING":{"row":14,"frames":[168,169,170,171,172,173,174,175,176,177,178,179],"fps":6,"loop":false},"CELEBRATING":{"row":15,"frames":[180,181,182,183,184,185,186,187,188,189,190,191],"fps":8,"loop":true},"EVOLVING":{"row":16,"frames":[192,193,194,195,196,197,198,199,200,201,202,203],"fps":10,"loop":false},"WALKING":{"row":0,"frames":[0,1,2,3,4,5,6,7,8,9,10,11],"fps":8,"loop":true}}');
END
GO


-- 7. Thú cưng người dùng nuôi (User Pets)
IF NOT EXISTS (SELECT 1 FROM dbo.user_pets WHERE user_id = 'user-hung-01')
BEGIN
    INSERT INTO dbo.user_pets (pet_id, user_id, type_id, name, level, exp, hunger, happiness, health, currentState, currentMode, scale_size, position_x, position_y, daily_interactions_left)
    VALUES ('pet-hung-01', 'user-hung-01', 'pet-type-cat-01', N'Mochi Neko', 2, 120, 85, 100, 100, 'IDLE', 'RELAXED', 'MEDIUM', 82.0, 75.0, 3);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.user_pets WHERE user_id = 'user-minh-01')
BEGIN
    INSERT INTO dbo.user_pets (pet_id, user_id, type_id, name, level, exp, hunger, happiness, health, currentState, currentMode, scale_size, position_x, position_y, daily_interactions_left)
    VALUES ('pet-minh-01', 'user-minh-01', 'pet-type-corgi-01', N'Bento Boy', 3, 340, 70, 90, 100, 'TYPING', 'STRICT', 'MEDIUM', 30.0, 72.0, 3);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.user_pets WHERE user_id = 'user-ha-01')
BEGIN
    INSERT INTO dbo.user_pets (pet_id, user_id, type_id, name, level, exp, hunger, happiness, health, currentState, currentMode, scale_size, position_x, position_y, daily_interactions_left)
    VALUES ('pet-ha-01', 'user-ha-01', 'pet-type-rabbit-01', N'Thỏ Bông', 1, 80, 95, 100, 100, 'DANCING', 'RELAXED', 'SMALL', 55.0, 70.0, 3);
END
GO

-- 8. Cửa hàng vật phẩm (Shop Items)
IF NOT EXISTS (SELECT 1 FROM dbo.items WHERE item_id = 'item_fish_01')
BEGIN
    INSERT INTO dbo.items (item_id, name, description, item_type, image_url, rarity, exp_price, effect, effect_value)
    VALUES ('item_fish_01', N'Cá Hồi Pixel Thượng Hạng', N'Thức ăn hồi phục 40 điểm no bụng và 10 điểm sức khỏe cho thú cưng.', 'FOOD', '/sprites/shop_fish.svg', 'COMMON', 50, 'RESTORE_HUNGER', 40);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.items WHERE item_id = 'item_milk_01')
BEGIN
    INSERT INTO dbo.items (item_id, name, description, item_type, image_url, rarity, exp_price, effect, effect_value)
    VALUES ('item_milk_01', N'Sữa Bò Tươi Pixel', N'Thức uống thơm ngon giúp thú cưng vui vẻ và giải khát tức thì.', 'FOOD', '/sprites/shop_milk.svg', 'COMMON', 30, 'RESTORE_HUNGER', 25);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.items WHERE item_id = 'item_hat_01')
BEGIN
    INSERT INTO dbo.items (item_id, name, description, item_type, image_url, rarity, exp_price, equip_slot)
    VALUES ('item_hat_01', N'Mũ Rơm Pixel Nghỉ Dưỡng', N'Phụ kiện mũ nón xinh xắn cho thú cưng khi đi dạo quanh khu vườn văn phòng.', 'HAT', '/sprites/shop_hat.svg', 'RARE', 150, 'HEAD');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.items WHERE item_id = 'item_glasses_01')
BEGIN
    INSERT INTO dbo.items (item_id, name, description, item_type, image_url, rarity, exp_price, equip_slot)
    VALUES ('item_glasses_01', N'Kính Mát Pixel Sành Điệu', N'Cặp kính mát siêu ngầu bảo vệ mắt thú cưng khỏi ánh sáng màn hình máy tính.', 'ACCESSORY', '/sprites/shop_glasses.svg', 'UNCOMMON', 120, 'FACE');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.items WHERE item_id = 'item_potion_01')
BEGIN
    INSERT INTO dbo.items (item_id, name, description, item_type, image_url, rarity, exp_price, effect, effect_value)
    VALUES ('item_potion_01', N'Bình Năng Lượng Pixel Siêu Cấp', N'Nước tăng lực hồi phục 100% chỉ số đói, vui vẻ và sức khỏe.', 'POTION', '/sprites/shop_potion.svg', 'EPIC', 250, 'FULL_RESTORE', 100);
END
GO

-- 9. Danh mục nhiệm vụ mẫu (Quests)
IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-feed-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-feed-01', N'Bữa ăn ấm bụng', N'Cho thú cưng ăn 2 lần trong ngày để giữ năng lượng dồi dào.', 'DAILY', 'FEED', 2, 30, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-water-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-water-01', N'Tiếp nước đầy đủ', N'Uống một ngụm nước và nhắc nhở thú cưng uống cùng bạn.', 'DAILY', 'DRINK', 4, 40, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-pomo-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-pomo-01', N'Chiến thần tập trung', N'Hoàn thành 2 phiên làm việc Pomodoro không gián đoạn.', 'DAILY', 'POMODORO', 2, 60, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-stroke-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-stroke-01', N'Cưng chiều bé cưng', N'Tương tác vuốt ve thú cưng 3 lần để gia tăng chỉ số hạnh phúc.', 'DAILY', 'STROKE', 3, 20, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-chat-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-chat-01', N'Tâm sự giờ giải lao', N'Trò chuyện cùng AI Companion để giải tỏa áp lực công việc.', 'DAILY', 'CHAT', 1, 25, 1);
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.quests WHERE quest_id = 'quest-music-01')
BEGIN
    INSERT INTO dbo.quests (quest_id, title, description, category, action_type, target_count, reward_exp, is_active)
    VALUES ('quest-music-01', N'Giai điệu thư giãn', N'Bật nhạc Lo-fi làm việc cùng thú cưng trong ít nhất 15 phút.', 'DAILY', 'MUSIC', 1, 25, 1);
END
GO

-- 10. Tiến độ nhiệm vụ người dùng (User Quests)
IF NOT EXISTS (SELECT 1 FROM dbo.user_quests WHERE user_id = 'user-hung-01' AND quest_id = 'quest-feed-01')
BEGIN
    INSERT INTO dbo.user_quests (user_quest_id, user_id, quest_id, progress, is_completed, is_claimed)
    VALUES ('uq-hung-feed-01', 'user-hung-01', 'quest-feed-01', 1, 0, 0);
END
GO

-- ==============================================================================
-- PHẦN 3: TỐI ƯU HÓA TRUY VẤN VỚI CHỈ MỤC PHỨC HỢP, VIEW, STORED PROCEDURE & TRIGGER (TC3 - CLO3)
-- ==============================================================================

-- 11. Bổ sung các Composite Non-Clustered Indexes tối ưu truy vấn thống kê & bảng xếp hạng
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_work_sessions_user_completed_time' AND object_id = OBJECT_ID('dbo.work_sessions'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_work_sessions_user_completed_time
    ON dbo.work_sessions (user_id, is_completed, start_time DESC)
    INCLUDE (duration_minutes, focus_score, mode);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_exp_records_dept_created' AND object_id = OBJECT_ID('dbo.exp_records'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_exp_records_dept_created
    ON dbo.exp_records (dept_id, created_at DESC)
    INCLUDE (user_id, amount, source);
END
GO

-- 12. View tổng hợp năng suất & cống hiến EXP theo phòng ban (vw_DepartmentProductivitySummary)
IF OBJECT_ID('dbo.vw_DepartmentProductivitySummary', 'V') IS NOT NULL
    DROP VIEW dbo.vw_DepartmentProductivitySummary;
GO

CREATE VIEW dbo.vw_DepartmentProductivitySummary
AS
SELECT
    d.dept_id,
    d.name AS department_name,
    d.garden_level,
    d.garden_exp,
    COUNT(DISTINCT u.user_id) AS total_members,
    ISNULL(SUM(ws.duration_minutes), 0) AS total_focus_minutes,
    ISNULL(SUM(p.exp), 0) AS total_pet_exp,
    ROUND(ISNULL(AVG(CAST(p.happiness AS FLOAT)), 100.0), 1) AS avg_pet_happiness
FROM dbo.departments d
LEFT JOIN dbo.users u ON u.dept_id = d.dept_id AND u.status = 'ACTIVE'
LEFT JOIN dbo.user_pets p ON p.user_id = u.user_id
LEFT JOIN dbo.work_sessions ws ON ws.user_id = u.user_id AND ws.is_completed = 1
GROUP BY d.dept_id, d.name, d.garden_level, d.garden_exp;
GO

-- 13. Stored Procedure 1: Ghi nhận chăm sóc thú cưng an toàn giao dịch ACID & giới hạn Bể chứa EXP 3 lượt/ngày
IF OBJECT_ID('dbo.sp_RecordPetCareAndExp', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_RecordPetCareAndExp;
GO

CREATE PROCEDURE dbo.sp_RecordPetCareAndExp
    @UserId NVARCHAR(36),
    @ActionType NVARCHAR(30), -- 'FEED', 'DRINK', 'STROKE'
    @BaseExp INT = 30,
    @HungerGain INT = 20,
    @HappinessGain INT = 15
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @PetId NVARCHAR(36);
    DECLARE @DeptId NVARCHAR(36);
    DECLARE @DailyLeft INT;
    DECLARE @CurrentExp INT;
    DECLARE @CurrentLevel INT;
    DECLARE @AwardedExp INT = 0;

    BEGIN TRANSACTION;

    SELECT @DeptId = dept_id FROM dbo.users WHERE user_id = @UserId;
    SELECT
        @PetId = pet_id,
        @DailyLeft = daily_interactions_left,
        @CurrentExp = exp,
        @CurrentLevel = level
    FROM dbo.user_pets WITH (UPDLOCK, ROWLOCK)
    WHERE user_id = @UserId;

    IF @PetId IS NULL
    BEGIN
        ROLLBACK TRANSACTION;
        RAISERROR(N'Không tìm thấy thú cưng của người dùng.', 16, 1);
        RETURN;
    END

    -- Kiểm tra giới hạn 3 lượt nhận EXP chăm sóc/ngày (Bể chứa EXP)
    IF @DailyLeft > 0
    BEGIN
        SET @AwardedExp = @BaseExp;
        SET @DailyLeft = @DailyLeft - 1;
    END

    DECLARE @NewExp INT = @CurrentExp + @AwardedExp;
    DECLARE @NewLevel INT = 1 + (@NewExp / 100);

    UPDATE dbo.user_pets
    SET
        hunger = CASE WHEN hunger + @HungerGain > 100 THEN 100 ELSE hunger + @HungerGain END,
        happiness = CASE WHEN happiness + @HappinessGain > 100 THEN 100 ELSE happiness + @HappinessGain END,
        exp = @NewExp,
        level = CASE WHEN @NewLevel > @CurrentLevel THEN @NewLevel ELSE @CurrentLevel END,
        daily_interactions_left = @DailyLeft,
        last_interaction_at = SYSUTCDATETIME(),
        updated_at = SYSUTCDATETIME()
    WHERE pet_id = @PetId;

    IF @AwardedExp > 0
    BEGIN
        INSERT INTO dbo.exp_records (exp_id, user_id, pet_id, dept_id, amount, source, description, created_at)
        VALUES (NEWID(), @UserId, @PetId, @DeptId, @AwardedExp, @ActionType, N'Tương tác chăm sóc thú cưng nạp Bể chứa EXP', SYSUTCDATETIME());
    END

    COMMIT TRANSACTION;

    SELECT
        pet_id,
        level,
        exp,
        hunger,
        happiness,
        daily_interactions_left,
        @AwardedExp AS awarded_exp
    FROM dbo.user_pets
    WHERE pet_id = @PetId;
END
GO

-- 14. Stored Procedure 2: Truy vấn Bảng xếp hạng cống hiến Phòng ban (Leaderboard tối ưu với Window Function)
IF OBJECT_ID('dbo.sp_GetDepartmentLeaderboard', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_GetDepartmentLeaderboard;
GO

CREATE PROCEDURE dbo.sp_GetDepartmentLeaderboard
    @DeptId NVARCHAR(36),
    @TopN INT = 10
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP (@TopN)
        ROW_NUMBER() OVER (ORDER BY ISNULL(p.exp, 0) DESC, ISNULL(p.level, 1) DESC) AS rank_position,
        u.user_id,
        u.full_name,
        u.email,
        p.name AS pet_name,
        ISNULL(p.level, 1) AS pet_level,
        ISNULL(p.exp, 0) AS total_exp,
        ISNULL(p.happiness, 100) AS pet_happiness,
        (SELECT ISNULL(SUM(ws.duration_minutes), 0) FROM dbo.work_sessions ws WHERE ws.user_id = u.user_id AND ws.is_completed = 1) AS focus_minutes
    FROM dbo.users u
    INNER JOIN dbo.user_pets p ON p.user_id = u.user_id
    WHERE u.dept_id = @DeptId AND u.status = 'ACTIVE'
    ORDER BY total_exp DESC, pet_level DESC;
END
GO

-- 15. Stored Procedure 3: Tưới Cây Thần Khu vườn chung & tự động tiến hóa 5 cấp
IF OBJECT_ID('dbo.sp_WaterDepartmentGardenTree', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_WaterDepartmentGardenTree;
GO

CREATE PROCEDURE dbo.sp_WaterDepartmentGardenTree
    @UserId NVARCHAR(36),
    @DeptId NVARCHAR(36),
    @GardenExpAdd INT = 25,
    @PetExpAdd INT = 15
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;

    UPDATE dbo.departments
    SET
        garden_exp = garden_exp + @GardenExpAdd,
        garden_level = CASE
            WHEN (garden_exp + @GardenExpAdd) >= 2000 THEN 5
            WHEN (garden_exp + @GardenExpAdd) >= 1200 THEN 4
            WHEN (garden_exp + @GardenExpAdd) >= 600 THEN 3
            WHEN (garden_exp + @GardenExpAdd) >= 250 THEN 2
            ELSE 1
        END,
        updated_at = SYSUTCDATETIME()
    WHERE dept_id = @DeptId;

    UPDATE dbo.user_pets
    SET
        exp = exp + @PetExpAdd,
        happiness = CASE WHEN happiness + 10 > 100 THEN 100 ELSE happiness + 10 END,
        updated_at = SYSUTCDATETIME()
    WHERE user_id = @UserId;

    INSERT INTO dbo.exp_records (exp_id, user_id, dept_id, amount, source, description, created_at)
    VALUES (NEWID(), @UserId, @DeptId, @GardenExpAdd, 'GARDEN_WATER', N'Tưới Cây Thần khu vườn phòng ban', SYSUTCDATETIME());

    COMMIT TRANSACTION;

    SELECT dept_id, name, garden_level, garden_exp FROM dbo.departments WHERE dept_id = @DeptId;
END
GO

-- 16. Trigger tự động ghi nhận Audit Log bất biến khi thay đổi trạng thái hoặc quyền hạn tài khoản
IF OBJECT_ID('dbo.trg_AuditUserStatusChange', 'TR') IS NOT NULL
    DROP TRIGGER dbo.trg_AuditUserStatusChange;
GO

CREATE TRIGGER dbo.trg_AuditUserStatusChange
ON dbo.users
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF UPDATE(status) OR UPDATE(role)
    BEGIN
        INSERT INTO dbo.audit_logs (log_id, admin_id, action, target_entity, target_id, old_value, new_value, performed_at)
        SELECT
            NEWID(),
            NULL,
            'USER_SECURITY_STATE_CHANGE',
            'User',
            i.user_id,
            CONCAT(N'{"role":"', d.role, N'","status":"', d.status, N'"}'),
            CONCAT(N'{"role":"', i.role, N'","status":"', i.status, N'"}'),
            SYSUTCDATETIME()
        FROM inserted i
        INNER JOIN deleted d ON i.user_id = d.user_id
        WHERE i.status <> d.status OR i.role <> d.role;
    END
END
GO

PRINT N'==============================================================================';
PRINT N'✅ HOÀN TẤT KHỞI TẠO CƠ SỞ DỮ LIỆU SQL SERVER CHO OFFICEPET!';
PRINT N'   - 28 bảng vật lý (26 bảng ứng dụng + bảng hệ thống), 38 khóa ngoại chuẩn 3NF.';
PRINT N'   - 17 Non-Clustered Indexes, 1 View, 3 Stored Procedures & 1 Security Trigger.';
PRINT N'   - 5 loài thú cưng mặc định (Mèo Shiro, Corgi Bento, Thỏ Mochi, Chim Cánh Cụt, Husky).';
PRINT N'   - Tài khoản Admin: admin@techcorp.com / Admin@123';
PRINT N'   - Tài khoản User:  hung@techcorp.com / User@123';
PRINT N'==============================================================================';
GO
