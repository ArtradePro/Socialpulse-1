-- Ensure tables queried by active backend services exist on fresh deployments
CREATE TABLE IF NOT EXISTS short_links (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_code   VARCHAR(32) UNIQUE NOT NULL,
    long_url     TEXT NOT NULL,
    user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
    workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    clicks       INTEGER DEFAULT 0,
    created_at   TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_short_links_code ON short_links(short_code);

CREATE TABLE IF NOT EXISTS brand_voices (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id      UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id           UUID REFERENCES users(id) ON DELETE CASCADE,
    name              VARCHAR(255) NOT NULL,
    tone              VARCHAR(100),
    sample_text       TEXT,
    guidelines        TEXT,
    voice_id          VARCHAR(255),
    is_default        BOOLEAN DEFAULT false,
    created_at        TIMESTAMP DEFAULT NOW(),
    updated_at        TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_brand_voices_workspace ON brand_voices(workspace_id);

CREATE TABLE IF NOT EXISTS schedules (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID REFERENCES users(id) ON DELETE CASCADE,
    workspace_id  UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    platform      VARCHAR(50) NOT NULL,
    day_of_week   INTEGER,
    time_of_day   VARCHAR(16),
    timezone      VARCHAR(64) DEFAULT 'UTC',
    is_active     BOOLEAN DEFAULT true,
    created_at    TIMESTAMP DEFAULT NOW(),
    updated_at    TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_schedules_user ON schedules(user_id);
