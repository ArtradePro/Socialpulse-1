import { Request, Response } from 'express';
import { db } from '../config/database';
import { schedulePost } from '../jobs/postPublisher';
import { StorageService } from '../services/storage.service';
import { NotificationService } from '../services/notification.service';
import { getPlan, PlanId } from '../config/plans';
import {
    validateRecurrenceInput,
    computeNextFutureOccurrence,
    RecurrenceFrequency,
} from '../services/recurrence.service';

export const createPost = async (req: Request, res: Response) => {
    try {
        const {
            content,
            platforms,
            scheduledAt,
            hashtags,
            aiGenerated,
            campaignId,
            publishNow: shouldPublishNow,
        } = req.body;

        const userId = req.user!.userId;
        const isImmediate = shouldPublishNow === true || req.body.status === 'published';
        const status = isImmediate ? 'scheduled' : (scheduledAt ? 'scheduled' : 'draft');
        const targetScheduledAt = isImmediate ? new Date() : (scheduledAt ? new Date(scheduledAt) : null);

        if (!content || !String(content).trim()) {
            res.status(400).json({ message: 'Content is required' });
            return;
        }

        const recValidation = validateRecurrenceInput(req.body);
        if (!recValidation.valid || !recValidation.config) {
            res.status(400).json({ message: recValidation.error || 'Invalid recurrence configuration' });
            return;
        }
        const rec = recValidation.config;
        if (rec.isRecurring && !targetScheduledAt) {
            res.status(400).json({ message: 'Recurring posts require a scheduledAt date/time' });
            return;
        }

        // Upload any attached files to cloud storage; fall back to URLs sent in body
        let mediaUrls: string[] = [];
        const rawMedia = req.body.mediaUrls ?? req.body.media_urls;
        if (rawMedia) {
            if (Array.isArray(rawMedia)) {
                mediaUrls = rawMedia.filter((u: unknown): u is string => typeof u === 'string' && u.length > 0 && !u.startsWith('blob:'));
            } else if (typeof rawMedia === 'string') {
                try {
                    const parsed = JSON.parse(rawMedia);
                    if (Array.isArray(parsed)) {
                        mediaUrls = parsed.filter((u: unknown): u is string => typeof u === 'string' && u.length > 0 && !u.startsWith('blob:'));
                    }
                } catch {
                    if (rawMedia.startsWith('http')) mediaUrls = [rawMedia];
                }
            }
        }
        if (req.files && Array.isArray(req.files) && req.files.length > 0) {
            const uploads = await Promise.all(
                (req.files as Express.Multer.File[]).map(f =>
                    StorageService.upload({
                        buffer: f.buffer,
                        originalName: f.originalname,
                        mimeType: f.mimetype,
                        userId,
                        folder: 'posts',
                    }).then(r => r.url)
                )
            );
            mediaUrls = uploads;
        }

        const result = await db.query(
            `INSERT INTO posts
             (user_id, workspace_id, content, platforms, scheduled_at, hashtags, status, ai_generated, campaign_id, media_urls,
              is_recurring, recurrence_frequency, recurrence_interval_days, recurrence_days_of_week,
              recurrence_ends_at, recurrence_max_runs, recurrence_paused)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
             RETURNING *`,
            [
                userId, req.workspaceId || null, content, platforms, targetScheduledAt, hashtags, status, aiGenerated, campaignId, JSON.stringify(mediaUrls),
                rec.isRecurring, rec.frequency, rec.intervalDays, rec.daysOfWeek,
                rec.endsAt, rec.maxRuns, rec.paused,
            ]
        );

        const post = result.rows[0];

        if (!rec.paused) {
            if (isImmediate) {
                await schedulePost(post.id, new Date());
            } else if (scheduledAt) {
                await schedulePost(post.id, new Date(scheduledAt));
            }
        }

        res.status(201).json(post);
    } catch (error) {
        res.status(500).json({ message: 'Failed to create post' });
    }
};

export const getPosts = async (req: Request, res: Response) => {
    try {
        const { status, platform, page = 1, limit = 20 } = req.query;
        const userId = req.user!.userId;
        const offset = (Number(page) - 1) * Number(limit);

        const params: any[] = [userId];
        let queryStr = `
            SELECT p.*,
                   COALESCE(json_agg(pa.*) FILTER (WHERE pa.id IS NOT NULL), '[]') as analytics
            FROM posts p
            LEFT JOIN post_analytics pa ON p.id = pa.post_id
            WHERE p.user_id = $1
        `;

        if (req.workspaceId) {
            queryStr += ' AND p.workspace_id = $2';
            params.push(req.workspaceId);
        } else {
            queryStr += ' AND p.workspace_id IS NULL';
        }

        let paramIndex = params.length + 1;

        if (status) {
            queryStr += ` AND p.status = $${paramIndex++}`;
            params.push(status);
        }

        if (platform) {
            queryStr += ` AND $${paramIndex++} = ANY(p.platforms)`;
            params.push(platform);
        }

        queryStr += ` GROUP BY p.id ORDER BY p.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
        params.push(limit, offset);

        const result = await db.query(queryStr, params);

        // Count query must mirror the same filters as the main query for correct pagination
        const countParams: any[] = [userId];
        let countQueryStr = `SELECT COUNT(*) FROM posts p WHERE p.user_id = $1`;

        if (req.workspaceId) {
            countQueryStr += ' AND p.workspace_id = $2';
            countParams.push(req.workspaceId);
        } else {
            countQueryStr += ' AND p.workspace_id IS NULL';
        }

        let countParamIdx = countParams.length + 1;
        if (status) {
            countQueryStr += ` AND p.status = $${countParamIdx++}`;
            countParams.push(status);
        }
        if (platform) {
            countQueryStr += ` AND $${countParamIdx++} = ANY(p.platforms)`;
            countParams.push(platform);
        }
        const countResult = await db.query(countQueryStr, countParams);

        res.json({
            posts: result.rows,
            total: parseInt(countResult.rows[0].count),
            page: Number(page),
            totalPages: Math.ceil(parseInt(countResult.rows[0].count) / Number(limit)),
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch posts' });
    }
};

export const getPost = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const userId = req.user!.userId;

        const result = await db.query(
            `SELECT p.*, COALESCE(json_agg(pa.*) FILTER (WHERE pa.id IS NOT NULL), '[]') as analytics
             FROM posts p
             LEFT JOIN post_analytics pa ON p.id = pa.post_id
             WHERE p.id = $1
             GROUP BY p.id`,
            [id]
        );

        const post = result.rows[0];
        if (!post) { res.status(404).json({ message: 'Post not found' }); return; }
        if (post.user_id !== userId) { res.status(403).json({ message: 'Forbidden' }); return; }

        res.json(post);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch post' });
    }
};

export const updatePost = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { content, platforms, scheduledAt, hashtags, mediaUrls, status } = req.body;

        const post = await db.query(
            'SELECT * FROM posts WHERE id = $1 AND user_id = $2',
            [id, req.user!.userId]
        );

        if (!post.rows[0]) {
            res.status(404).json({ message: 'Post not found' });
            return;
        }

        if (post.rows[0].status === 'published') {
            res.status(400).json({ message: 'Cannot edit published posts' });
            return;
        }

        const mediaUrlsJson = mediaUrls !== undefined ? JSON.stringify(mediaUrls) : undefined;
        const allowedStatus = status === 'draft' || status === 'scheduled' ? status : null;

        const params = [
            content ?? null,
            platforms ?? null,
            scheduledAt ?? null,
            hashtags ?? null,
            mediaUrlsJson ?? null,
            allowedStatus,
            id,
            req.user!.userId
        ];

        let queryStr = `
            UPDATE posts
             SET content = COALESCE($1, content),
                 platforms = COALESCE($2, platforms),
                 scheduled_at = COALESCE($3, scheduled_at),
                 hashtags = COALESCE($4, hashtags),
                 media_urls = COALESCE($5, media_urls),
                 status = COALESCE($6, status),
                 updated_at = NOW()
             WHERE id = $7 AND user_id = $8
        `;

        if (req.workspaceId) {
            queryStr += ' AND workspace_id = $9';
            params.push(req.workspaceId);
        } else {
            queryStr += ' AND workspace_id IS NULL';
        }

        queryStr += ' RETURNING *';

        const result = await db.query(queryStr, params);

        if (!result.rows[0]) {
            res.status(404).json({ message: 'Post not found' });
            return;
        }

        const updated = result.rows[0];
        if (updated.status === 'scheduled' && updated.scheduled_at && !updated.recurrence_paused) {
            await schedulePost(updated.id, new Date(updated.scheduled_at));
        }

        res.json(updated);
    } catch (error: any) {
        console.error('[updatePost] Error:', error.message, error.stack);
        res.status(500).json({ message: 'Failed to update post' });
    }
};

export const deletePost = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        const check = await db.query('SELECT user_id FROM posts WHERE id = $1', [id]);
        if (!check.rows[0]) {
            res.status(404).json({ message: 'Post not found' });
            return;
        }
        if (check.rows[0].user_id !== req.user!.userId) {
            res.status(403).json({ message: 'Forbidden' });
            return;
        }

        await db.query('DELETE FROM posts WHERE id = $1', [id]);

        res.json({ message: 'Post deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete post' });
    }
};

export const publishNow = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        const result = await db.query(
            `UPDATE posts SET status = 'scheduled', scheduled_at = NOW() 
             WHERE id = $1 AND user_id = $2 AND ${req.workspaceId ? 'workspace_id = $3' : 'workspace_id IS NULL'}
             RETURNING id`,
            [id, req.user!.userId, req.workspaceId || null]
        );

        if (result.rows.length === 0) {
            res.status(404).json({ message: 'Post not found in this workspace' });
            return;
        }

        await schedulePost(id, new Date());

        res.json({ message: 'Post queued for immediate publishing' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to publish post' });
    }
};

// ─── Bulk schedule ────────────────────────────────────────────────────────────
// POST /posts/bulk
// Body: { posts: Array<{ content, platforms, scheduledAt, hashtags?, campaignId?, mediaUrls? }> }

export const bulkCreatePosts = async (req: Request, res: Response): Promise<void> => {
    const { posts } = req.body as {
        posts?: Array<{
            content:    string;
            platforms:  string[];
            scheduledAt: string;
            hashtags?:  string[];
            campaignId?: string;
            mediaUrls?: string[];
        }>;
    };

    if (!Array.isArray(posts) || posts.length === 0) {
        res.status(400).json({ message: 'posts[] array is required' });
        return;
    }
    if (posts.length > 100) {
        res.status(400).json({ message: 'Maximum 100 posts per bulk request' });
        return;
    }

    const userId = req.user!.userId;

    // Check bulk scheduling feature gate
    const plan = getPlan((req.user!.plan ?? 'free') as PlanId);
    if (!plan.limits.bulkScheduling) {
        res.status(403).json({
            message: 'Bulk scheduling is not available on your current plan.',
            code: 'FEATURE_NOT_AVAILABLE',
            upgrade: true,
        });
        return;
    }

    const created: { id: string; scheduledAt: string }[] = [];
    const errors:  { index: number; error: string }[]   = [];

    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        if (!p.content || !p.platforms?.length || !p.scheduledAt) {
            errors.push({ index: i, error: 'content, platforms, and scheduledAt are required' });
            continue;
        }
        try {
            const { rows } = await db.query(
                `INSERT INTO posts
                 (user_id, workspace_id, content, platforms, scheduled_at, hashtags, status, campaign_id, media_urls)
                 VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', $7, $8) RETURNING id, scheduled_at`,
                [
                    userId, req.workspaceId || null, p.content, p.platforms, p.scheduledAt,
                    p.hashtags ?? [], p.campaignId ?? null,
                    JSON.stringify(p.mediaUrls ?? []),
                ]
            );
            const post = rows[0];
            await schedulePost(post.id, new Date(p.scheduledAt));
            created.push({ id: post.id, scheduledAt: post.scheduled_at });
        } catch (err: any) {
            errors.push({ index: i, error: err.message ?? 'Failed to create post' });
        }
    }

    res.status(207).json({
        created,
        errors,
        message: `${created.length} post(s) scheduled, ${errors.length} failed`,
    });
};

// ─── Recurring Posts & Post Recycling ─────────────────────────────────────────

/**
 * GET /api/posts/recurring
 * Lists active and paused recurring posts for the current user/workspace.
 */
export const getRecurringPosts = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.userId;
        const params: any[] = [userId];
        let queryStr = `
            SELECT p.*,
                   COALESCE(json_agg(pa.*) FILTER (WHERE pa.id IS NOT NULL), '[]') as analytics
            FROM posts p
            LEFT JOIN post_analytics pa ON p.id = pa.post_id
            WHERE p.user_id = $1
              AND p.is_recurring = true
              AND p.status IN ('scheduled', 'draft')
        `;

        if (req.workspaceId) {
            queryStr += ' AND p.workspace_id = $2';
            params.push(req.workspaceId);
        } else {
            queryStr += ' AND p.workspace_id IS NULL';
        }

        queryStr += ' GROUP BY p.id ORDER BY p.recurrence_paused ASC, p.scheduled_at ASC NULLS LAST';

        const result = await db.query(queryStr, params);
        res.json({ posts: result.rows, total: result.rows.length });
    } catch (error) {
        console.error('[getRecurringPosts] Error:', error);
        res.status(500).json({ message: 'Failed to fetch recurring posts' });
    }
};

/**
 * PATCH /api/posts/:id/recurrence
 * Enables, updates, pauses/resumes, or disables recurrence on a scheduled/draft post.
 */
export const updateRecurrence = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const userId = req.user!.userId;

        const existingRes = await db.query(
            'SELECT * FROM posts WHERE id = $1 AND user_id = $2',
            [id, userId]
        );
        const existing = existingRes.rows[0];
        if (!existing) {
            res.status(404).json({ message: 'Post not found' });
            return;
        }
        if (existing.status === 'published') {
            res.status(400).json({ message: 'Cannot modify recurrence on an already published post; recycle it instead' });
            return;
        }

        // Merge incoming fields with existing values so callers can send just { recurrencePaused: true }
        const merged = {
            isRecurring: req.body.isRecurring ?? req.body.is_recurring ?? existing.is_recurring,
            recurrenceFrequency: req.body.recurrenceFrequency ?? req.body.recurrence_frequency ?? existing.recurrence_frequency,
            recurrenceIntervalDays: req.body.recurrenceIntervalDays ?? req.body.recurrence_interval_days ?? existing.recurrence_interval_days,
            recurrenceDaysOfWeek: req.body.recurrenceDaysOfWeek ?? req.body.recurrence_days_of_week ?? existing.recurrence_days_of_week,
            recurrenceEndsAt: req.body.recurrenceEndsAt !== undefined
                ? req.body.recurrenceEndsAt
                : (req.body.recurrence_ends_at !== undefined ? req.body.recurrence_ends_at : existing.recurrence_ends_at),
            recurrenceMaxRuns: req.body.recurrenceMaxRuns !== undefined
                ? req.body.recurrenceMaxRuns
                : (req.body.recurrence_max_runs !== undefined ? req.body.recurrence_max_runs : existing.recurrence_max_runs),
            recurrencePaused: req.body.recurrencePaused ?? req.body.recurrence_paused ?? existing.recurrence_paused,
        };

        const validation = validateRecurrenceInput(merged);
        if (!validation.valid || !validation.config) {
            res.status(400).json({ message: validation.error || 'Invalid recurrence configuration' });
            return;
        }
        const rec = validation.config;

        let nextScheduledAt: Date | null = req.body.scheduledAt
            ? new Date(req.body.scheduledAt)
            : (existing.scheduled_at ? new Date(existing.scheduled_at) : null);

        if (rec.isRecurring && !nextScheduledAt) {
            res.status(400).json({ message: 'Recurring posts require a scheduledAt date/time' });
            return;
        }

        // If resuming a paused recurring post whose scheduled_at is in the past, advance to the next future slot
        const isResuming = existing.recurrence_paused && !rec.paused && rec.isRecurring;
        if (isResuming && nextScheduledAt && nextScheduledAt.getTime() <= Date.now()) {
            const advanced = computeNextFutureOccurrence(nextScheduledAt, {
                frequency: rec.frequency as RecurrenceFrequency,
                intervalDays: rec.intervalDays,
                daysOfWeek: rec.daysOfWeek,
            });
            if (advanced) {
                nextScheduledAt = advanced;
            }
        }

        const nextStatus = rec.isRecurring && existing.status === 'draft' && nextScheduledAt
            ? 'scheduled'
            : existing.status;

        const nextPlatforms = (Array.isArray(req.body.platforms) && req.body.platforms.length > 0)
            ? req.body.platforms
            : existing.platforms;

        const updatedRes = await db.query(
            `UPDATE posts
             SET is_recurring             = $1,
                 recurrence_frequency     = $2,
                 recurrence_interval_days = $3,
                 recurrence_days_of_week  = $4,
                 recurrence_ends_at       = $5,
                 recurrence_max_runs      = $6,
                 recurrence_paused        = $7,
                 scheduled_at             = $8,
                 status                   = $9,
                 platforms                = $10,
                 updated_at               = NOW()
             WHERE id = $11 AND user_id = $12
             RETURNING *`,
            [
                rec.isRecurring,
                rec.frequency,
                rec.intervalDays,
                rec.daysOfWeek,
                rec.endsAt,
                rec.maxRuns,
                rec.paused,
                nextScheduledAt,
                nextStatus,
                nextPlatforms,
                id,
                userId,
            ]
        );

        const updated = updatedRes.rows[0];
        if (updated.status === 'scheduled' && updated.scheduled_at && !updated.recurrence_paused) {
            await schedulePost(updated.id, new Date(updated.scheduled_at));
        }

        res.json(updated);
    } catch (error) {
        console.error('[updateRecurrence] Error:', error);
        res.status(500).json({ message: 'Failed to update recurrence settings' });
    }
};

/**
 * POST /api/posts/:id/recycle
 * Clones an existing post (typically published/evergreen) into a new scheduled post,
 * optionally turning it into a recurring schedule.
 */
export const recyclePost = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const userId = req.user!.userId;

        const origRes = await db.query(
            'SELECT * FROM posts WHERE id = $1 AND user_id = $2',
            [id, userId]
        );
        const orig = origRes.rows[0];
        if (!orig) {
            res.status(404).json({ message: 'Post not found' });
            return;
        }

        const recValidation = validateRecurrenceInput(req.body || {});
        if (!recValidation.valid || !recValidation.config) {
            res.status(400).json({ message: recValidation.error || 'Invalid recurrence configuration' });
            return;
        }
        const rec = recValidation.config;

        // Default recycle time: 24 hours from now if not specified
        const scheduledAt = req.body?.scheduledAt
            ? new Date(req.body.scheduledAt)
            : new Date(Date.now() + 24 * 60 * 60 * 1000);

        if (Number.isNaN(scheduledAt.getTime())) {
            res.status(400).json({ message: 'Invalid scheduledAt date' });
            return;
        }

        const content = (typeof req.body?.content === 'string' && req.body.content.trim())
            ? req.body.content
            : orig.content;

        const platforms = (Array.isArray(req.body?.platforms) && req.body.platforms.length > 0)
            ? req.body.platforms
            : orig.platforms;

        const mediaUrlsJson = typeof orig.media_urls === 'string'
            ? orig.media_urls
            : JSON.stringify(orig.media_urls ?? []);

        const rootParentId = orig.parent_post_id || orig.id;

        const insertedRes = await db.query(
            `INSERT INTO posts (
                user_id, workspace_id, content, media_urls, hashtags, platforms,
                status, scheduled_at, ai_generated, campaign_id,
                is_recurring, recurrence_frequency, recurrence_interval_days,
                recurrence_days_of_week, recurrence_ends_at, recurrence_max_runs,
                recurrence_run_count, recurrence_paused, parent_post_id
             )
             VALUES (
                $1, $2, $3, $4, $5, $6,
                'scheduled', $7, $8, $9,
                $10, $11, $12,
                $13, $14, $15,
                0, $16, $17
             )
             RETURNING *`,
            [
                userId,
                req.workspaceId || orig.workspace_id || null,
                content,
                mediaUrlsJson,
                orig.hashtags ?? [],
                platforms,
                scheduledAt,
                Boolean(orig.ai_generated),
                orig.campaign_id ?? null,
                rec.isRecurring,
                rec.frequency,
                rec.intervalDays,
                rec.daysOfWeek,
                rec.endsAt,
                rec.maxRuns,
                rec.paused,
                rootParentId,
            ]
        );

        const recycled = insertedRes.rows[0];
        if (!rec.paused) {
            await schedulePost(recycled.id, scheduledAt);
        }

        res.status(201).json(recycled);
    } catch (error) {
        console.error('[recyclePost] Error:', error);
        res.status(500).json({ message: 'Failed to recycle post' });
    }
};