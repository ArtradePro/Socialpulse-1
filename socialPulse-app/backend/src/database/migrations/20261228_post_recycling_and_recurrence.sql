-- Post Recycling & Recurring Scheduling Support
-- Adds recurrence rule columns and parent lineage tracking to posts

ALTER TABLE posts
    ADD COLUMN IF NOT EXISTS is_recurring             BOOLEAN     NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS recurrence_frequency     VARCHAR(20),
    ADD COLUMN IF NOT EXISTS recurrence_interval_days INTEGER,
    ADD COLUMN IF NOT EXISTS recurrence_days_of_week  INTEGER[],
    ADD COLUMN IF NOT EXISTS recurrence_ends_at       TIMESTAMP,
    ADD COLUMN IF NOT EXISTS recurrence_max_runs      INTEGER,
    ADD COLUMN IF NOT EXISTS recurrence_run_count     INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS recurrence_paused        BOOLEAN     NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS parent_post_id           UUID        REFERENCES posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_posts_recurring
    ON posts(user_id, is_recurring, recurrence_paused)
    WHERE is_recurring = true;

CREATE INDEX IF NOT EXISTS idx_posts_parent_post_id
    ON posts(parent_post_id)
    WHERE parent_post_id IS NOT NULL;
