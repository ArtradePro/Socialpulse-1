import { db } from '../config/database';

export const VALID_RECURRENCE_FREQUENCIES = [
    'daily',
    'weekly',
    'biweekly',
    'monthly',
    'custom',
] as const;

export type RecurrenceFrequency = (typeof VALID_RECURRENCE_FREQUENCIES)[number];

export interface RecurrenceConfig {
    isRecurring: boolean;
    frequency: RecurrenceFrequency | null;
    intervalDays: number | null;
    daysOfWeek: number[] | null;
    endsAt: Date | null;
    maxRuns: number | null;
    paused: boolean;
}

export interface RecurrenceValidationResult {
    valid: boolean;
    error?: string;
    config?: RecurrenceConfig;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Normalizes and validates recurrence fields from an API request body.
 * Accepts both camelCase and snake_case field names.
 */
export function validateRecurrenceInput(body: Record<string, any>): RecurrenceValidationResult {
    const rawIsRecurring = body.isRecurring ?? body.is_recurring;
    const isRecurring =
        rawIsRecurring === true ||
        rawIsRecurring === 'true' ||
        rawIsRecurring === 1;

    const rawPaused = body.recurrencePaused ?? body.recurrence_paused;
    const paused = rawPaused === true || rawPaused === 'true';

    if (!isRecurring) {
        return {
            valid: true,
            config: {
                isRecurring: false,
                frequency: null,
                intervalDays: null,
                daysOfWeek: null,
                endsAt: null,
                maxRuns: null,
                paused: false,
            },
        };
    }

    const rawFreq = (body.recurrenceFrequency ?? body.recurrence_frequency) as string | undefined;
    if (!rawFreq || !VALID_RECURRENCE_FREQUENCIES.includes(rawFreq as RecurrenceFrequency)) {
        return {
            valid: false,
            error: `recurrenceFrequency must be one of: ${VALID_RECURRENCE_FREQUENCIES.join(', ')}`,
        };
    }
    const frequency = rawFreq as RecurrenceFrequency;

    let intervalDays: number | null = null;
    const rawInterval = body.recurrenceIntervalDays ?? body.recurrence_interval_days;
    if (frequency === 'custom') {
        const parsed = Number(rawInterval);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
            return {
                valid: false,
                error: 'recurrenceIntervalDays must be an integer between 1 and 365 for custom frequency',
            };
        }
        intervalDays = parsed;
    } else if (rawInterval !== undefined && rawInterval !== null && rawInterval !== '') {
        const parsed = Number(rawInterval);
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 365) {
            intervalDays = parsed;
        }
    }

    let daysOfWeek: number[] | null = null;
    const rawDays = body.recurrenceDaysOfWeek ?? body.recurrence_days_of_week;
    if (rawDays !== undefined && rawDays !== null) {
        let parsedDays: unknown = rawDays;
        if (typeof rawDays === 'string') {
            try {
                parsedDays = JSON.parse(rawDays);
            } catch {
                return { valid: false, error: 'recurrenceDaysOfWeek must be an array of integers (0-6)' };
            }
        }
        if (!Array.isArray(parsedDays)) {
            return { valid: false, error: 'recurrenceDaysOfWeek must be an array of integers (0-6)' };
        }
        if (parsedDays.length > 0) {
            const cleaned: number[] = [];
            for (const d of parsedDays) {
                const n = Number(d);
                if (!Number.isInteger(n) || n < 0 || n > 6) {
                    return { valid: false, error: 'recurrenceDaysOfWeek values must be integers between 0 (Sun) and 6 (Sat)' };
                }
                if (!cleaned.includes(n)) cleaned.push(n);
            }
            cleaned.sort((a, b) => a - b);
            daysOfWeek = cleaned;
        }
    }

    let endsAt: Date | null = null;
    const rawEndsAt = body.recurrenceEndsAt ?? body.recurrence_ends_at;
    if (rawEndsAt !== undefined && rawEndsAt !== null && rawEndsAt !== '') {
        const d = new Date(rawEndsAt);
        if (Number.isNaN(d.getTime())) {
            return { valid: false, error: 'recurrenceEndsAt must be a valid date' };
        }
        endsAt = d;
    }

    let maxRuns: number | null = null;
    const rawMaxRuns = body.recurrenceMaxRuns ?? body.recurrence_max_runs;
    if (rawMaxRuns !== undefined && rawMaxRuns !== null && rawMaxRuns !== '') {
        const parsed = Number(rawMaxRuns);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
            return { valid: false, error: 'recurrenceMaxRuns must be an integer between 1 and 1000' };
        }
        maxRuns = parsed;
    }

    return {
        valid: true,
        config: {
            isRecurring: true,
            frequency,
            intervalDays,
            daysOfWeek,
            endsAt,
            maxRuns,
            paused,
        },
    };
}

/**
 * Computes the next occurrence date strictly after `fromDate` based on the recurrence config.
 * Preserves UTC time-of-day and safely clamps month-end dates (e.g. Jan 31 -> Feb 28/29).
 */
export function computeNextOccurrence(
    fromDate: Date,
    config: Pick<RecurrenceConfig, 'frequency' | 'intervalDays' | 'daysOfWeek'>
): Date | null {
    if (!config.frequency) return null;
    const base = new Date(fromDate.getTime());

    switch (config.frequency) {
        case 'daily':
            return new Date(base.getTime() + MS_PER_DAY);

        case 'weekly': {
            if (config.daysOfWeek && config.daysOfWeek.length > 0) {
                const sorted = [...new Set(config.daysOfWeek)].sort((a, b) => a - b);
                const currentDay = base.getUTCDay();
                // Find the next weekday strictly after currentDay in the same week
                const nextInWeek = sorted.find((d) => d > currentDay);
                const daysToAdd =
                    nextInWeek !== undefined
                        ? nextInWeek - currentDay
                        : 7 - currentDay + sorted[0];
                return new Date(base.getTime() + daysToAdd * MS_PER_DAY);
            }
            return new Date(base.getTime() + 7 * MS_PER_DAY);
        }

        case 'biweekly':
            return new Date(base.getTime() + 14 * MS_PER_DAY);

        case 'monthly': {
            const year = base.getUTCFullYear();
            const month = base.getUTCMonth();
            const day = base.getUTCDate();
            const targetMonthIndex = month + 1;
            const targetYear = year + Math.floor(targetMonthIndex / 12);
            const normalizedMonth = targetMonthIndex % 12;
            // Day 0 of the following month gives the last day of targetMonth
            const lastDayOfTargetMonth = new Date(
                Date.UTC(targetYear, normalizedMonth + 1, 0)
            ).getUTCDate();
            const clampedDay = Math.min(day, lastDayOfTargetMonth);

            return new Date(
                Date.UTC(
                    targetYear,
                    normalizedMonth,
                    clampedDay,
                    base.getUTCHours(),
                    base.getUTCMinutes(),
                    base.getUTCSeconds(),
                    base.getUTCMilliseconds()
                )
            );
        }

        case 'custom': {
            const days = config.intervalDays && config.intervalDays >= 1 ? config.intervalDays : 1;
            return new Date(base.getTime() + days * MS_PER_DAY);
        }

        default:
            return null;
    }
}

/**
 * Advances a date forward by recurrence intervals until it is strictly after `now`.
 */
export function computeNextFutureOccurrence(
    fromDate: Date,
    config: Pick<RecurrenceConfig, 'frequency' | 'intervalDays' | 'daysOfWeek'>,
    now: Date = new Date()
): Date | null {
    let candidate = computeNextOccurrence(fromDate, config);
    let guard = 0;
    while (candidate && candidate.getTime() <= now.getTime() && guard < 1000) {
        candidate = computeNextOccurrence(candidate, config);
        guard++;
    }
    return candidate;
}

/**
 * Checks whether a recurring series should continue for the computed next run.
 */
export function shouldContinueRecurrence(
    nextRunAt: Date | null,
    completedRunCount: number,
    config: Pick<RecurrenceConfig, 'endsAt' | 'maxRuns' | 'paused'>
): boolean {
    if (config.paused) return false;
    if (!nextRunAt) return false;
    if (config.maxRuns !== null && config.maxRuns !== undefined && completedRunCount >= config.maxRuns) {
        return false;
    }
    if (config.endsAt && nextRunAt.getTime() > config.endsAt.getTime()) {
        return false;
    }
    return true;
}

/**
 * Called by the post publisher after a recurring post finishes publishing.
 * Increments `recurrence_run_count` on the published post and, if the series
 * should continue, clones and schedules the next occurrence.
 */
export async function spawnNextRecurringPost(
    postData: any,
    scheduleFn: (postId: string, scheduledAt: Date) => Promise<void>
): Promise<any | null> {
    if (!postData?.is_recurring || postData?.recurrence_paused) {
        return null;
    }

    const completedRunCount = (Number(postData.recurrence_run_count) || 0) + 1;

    // Record the updated run count on the just-published occurrence
    await db.query(
        `UPDATE posts SET recurrence_run_count = $1, updated_at = NOW() WHERE id = $2`,
        [completedRunCount, postData.id]
    );

    const config: RecurrenceConfig = {
        isRecurring: true,
        frequency: postData.recurrence_frequency as RecurrenceFrequency,
        intervalDays: postData.recurrence_interval_days ?? null,
        daysOfWeek: postData.recurrence_days_of_week ?? null,
        endsAt: postData.recurrence_ends_at ? new Date(postData.recurrence_ends_at) : null,
        maxRuns: postData.recurrence_max_runs ?? null,
        paused: Boolean(postData.recurrence_paused),
    };

    const baseDate = postData.scheduled_at ? new Date(postData.scheduled_at) : new Date();
    const nextRunAt = computeNextOccurrence(baseDate, config);

    if (!shouldContinueRecurrence(nextRunAt, completedRunCount, config) || !nextRunAt) {
        return null;
    }

    const rootParentId = postData.parent_post_id || postData.id;

    // Idempotency guard: do not spawn duplicate scheduled child for the same series & timestamp
    const existing = await db.query(
        `SELECT id FROM posts
         WHERE parent_post_id = $1
           AND status = 'scheduled'
           AND scheduled_at = $2
         LIMIT 1`,
        [rootParentId, nextRunAt]
    );
    if (existing.rows.length > 0) {
        return null;
    }

    const mediaUrlsJson =
        typeof postData.media_urls === 'string'
            ? postData.media_urls
            : JSON.stringify(postData.media_urls ?? []);

    const inserted = await db.query(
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
            true, $10, $11,
            $12, $13, $14,
            $15, false, $16
         )
         RETURNING *`,
        [
            postData.user_id,
            postData.workspace_id ?? null,
            postData.content,
            mediaUrlsJson,
            postData.hashtags ?? [],
            postData.platforms,
            nextRunAt,
            Boolean(postData.ai_generated),
            postData.campaign_id ?? null,
            config.frequency,
            config.intervalDays,
            config.daysOfWeek,
            config.endsAt,
            config.maxRuns,
            completedRunCount,
            rootParentId,
        ]
    );

    const nextPost = inserted.rows[0];
    await scheduleFn(nextPost.id, nextRunAt);
    return nextPost;
}
