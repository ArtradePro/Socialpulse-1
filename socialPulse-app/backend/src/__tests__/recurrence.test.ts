import {
    validateRecurrenceInput,
    computeNextOccurrence,
    computeNextFutureOccurrence,
    shouldContinueRecurrence,
    spawnNextRecurringPost,
} from '../services/recurrence.service';
import { db } from '../config/database';

jest.mock('../config/database', () => ({
    db: {
        query: jest.fn(),
    },
}));

const mockQuery = db.query as jest.Mock;

describe('Recurrence Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('validateRecurrenceInput', () => {
        it('returns disabled config when isRecurring is falsy', () => {
            const res = validateRecurrenceInput({});
            expect(res.valid).toBe(true);
            expect(res.config).toEqual({
                isRecurring: false,
                frequency: null,
                intervalDays: null,
                daysOfWeek: null,
                endsAt: null,
                maxRuns: null,
                paused: false,
            });
        });

        it('validates daily, weekly with daysOfWeek, and custom intervals', () => {
            const weekly = validateRecurrenceInput({
                isRecurring: true,
                recurrenceFrequency: 'weekly',
                recurrenceDaysOfWeek: [5, 1, 3, 1],
                recurrenceMaxRuns: 10,
                recurrenceEndsAt: '2027-01-01T00:00:00.000Z',
            });
            expect(weekly.valid).toBe(true);
            expect(weekly.config?.daysOfWeek).toEqual([1, 3, 5]);
            expect(weekly.config?.maxRuns).toBe(10);
            expect(weekly.config?.endsAt).toBeInstanceOf(Date);

            const custom = validateRecurrenceInput({
                is_recurring: true,
                recurrence_frequency: 'custom',
                recurrence_interval_days: 4,
            });
            expect(custom.valid).toBe(true);
            expect(custom.config?.intervalDays).toBe(4);
        });

        it('rejects invalid frequency, custom interval, daysOfWeek, maxRuns, and endsAt', () => {
            expect(validateRecurrenceInput({ isRecurring: true, recurrenceFrequency: 'hourly' }).valid).toBe(false);
            expect(validateRecurrenceInput({ isRecurring: true, recurrenceFrequency: 'custom', recurrenceIntervalDays: 0 }).valid).toBe(false);
            expect(validateRecurrenceInput({ isRecurring: true, recurrenceFrequency: 'weekly', recurrenceDaysOfWeek: [7] }).valid).toBe(false);
            expect(validateRecurrenceInput({ isRecurring: true, recurrenceFrequency: 'daily', recurrenceMaxRuns: 0 }).valid).toBe(false);
            expect(validateRecurrenceInput({ isRecurring: true, recurrenceFrequency: 'daily', recurrenceEndsAt: 'not-a-date' }).valid).toBe(false);
        });
    });

    describe('computeNextOccurrence', () => {
        it('computes daily, biweekly, and custom occurrences', () => {
            const start = new Date('2026-06-01T14:30:00.000Z');
            expect(computeNextOccurrence(start, { frequency: 'daily', intervalDays: null, daysOfWeek: null })?.toISOString())
                .toBe('2026-06-02T14:30:00.000Z');
            expect(computeNextOccurrence(start, { frequency: 'biweekly', intervalDays: null, daysOfWeek: null })?.toISOString())
                .toBe('2026-06-15T14:30:00.000Z');
            expect(computeNextOccurrence(start, { frequency: 'custom', intervalDays: 5, daysOfWeek: null })?.toISOString())
                .toBe('2026-06-06T14:30:00.000Z');
        });

        it('computes weekly with specific days of week', () => {
            // 2026-06-01 is a Monday (1)
            const monday = new Date('2026-06-01T09:00:00.000Z');
            const nextWed = computeNextOccurrence(monday, { frequency: 'weekly', intervalDays: null, daysOfWeek: [1, 3, 5] });
            expect(nextWed?.toISOString()).toBe('2026-06-03T09:00:00.000Z');

            // 2026-06-05 is a Friday (5) -> wraps to Monday 2026-06-08
            const friday = new Date('2026-06-05T09:00:00.000Z');
            const nextMon = computeNextOccurrence(friday, { frequency: 'weekly', intervalDays: null, daysOfWeek: [1, 3, 5] });
            expect(nextMon?.toISOString()).toBe('2026-06-08T09:00:00.000Z');
        });

        it('clamps monthly rollover on short months (Jan 31 -> Feb 28 / Feb 29)', () => {
            const jan31NonLeap = new Date('2027-01-31T10:00:00.000Z');
            expect(computeNextOccurrence(jan31NonLeap, { frequency: 'monthly', intervalDays: null, daysOfWeek: null })?.toISOString())
                .toBe('2027-02-28T10:00:00.000Z');

            const jan31Leap = new Date('2028-01-31T10:00:00.000Z');
            expect(computeNextOccurrence(jan31Leap, { frequency: 'monthly', intervalDays: null, daysOfWeek: null })?.toISOString())
                .toBe('2028-02-29T10:00:00.000Z');
        });
    });

    describe('computeNextFutureOccurrence', () => {
        it('advances past dates until strictly after now', () => {
            const past = new Date('2026-06-01T10:00:00.000Z');
            const now = new Date('2026-06-10T12:00:00.000Z');
            const next = computeNextFutureOccurrence(past, { frequency: 'weekly', intervalDays: null, daysOfWeek: null }, now);
            expect(next?.toISOString()).toBe('2026-06-15T10:00:00.000Z');
        });
    });

    describe('shouldContinueRecurrence', () => {
        it('enforces paused, maxRuns, and endsAt cutoffs', () => {
            const next = new Date('2026-07-01T10:00:00.000Z');
            expect(shouldContinueRecurrence(next, 1, { paused: true, maxRuns: null, endsAt: null })).toBe(false);
            expect(shouldContinueRecurrence(next, 5, { paused: false, maxRuns: 5, endsAt: null })).toBe(false);
            expect(shouldContinueRecurrence(next, 1, { paused: false, maxRuns: null, endsAt: new Date('2026-06-30T23:59:59.000Z') })).toBe(false);
            expect(shouldContinueRecurrence(next, 4, { paused: false, maxRuns: 5, endsAt: new Date('2026-07-02T00:00:00.000Z') })).toBe(true);
        });
    });

    describe('spawnNextRecurringPost', () => {
        it('skips non-recurring or paused posts', async () => {
            const scheduleFn = jest.fn();
            expect(await spawnNextRecurringPost({ id: 'p1', is_recurring: false }, scheduleFn)).toBeNull();
            expect(await spawnNextRecurringPost({ id: 'p1', is_recurring: true, recurrence_paused: true }, scheduleFn)).toBeNull();
            expect(mockQuery).not.toHaveBeenCalled();
            expect(scheduleFn).not.toHaveBeenCalled();
        });

        it('clones and queues the next occurrence with root parent_post_id', async () => {
            const scheduleFn = jest.fn().mockResolvedValue(undefined);
            mockQuery
                .mockResolvedValueOnce({ rows: [] }) // UPDATE recurrence_run_count
                .mockResolvedValueOnce({ rows: [] }) // Idempotency check
                .mockResolvedValueOnce({ rows: [{ id: 'p2', scheduled_at: new Date('2026-06-08T10:00:00.000Z') }] }); // INSERT

            const next = await spawnNextRecurringPost({
                id: 'p1',
                user_id: 'u1',
                workspace_id: 'w1',
                content: 'Evergreen tip',
                media_urls: [],
                hashtags: ['#tips'],
                platforms: ['twitter'],
                scheduled_at: '2026-06-01T10:00:00.000Z',
                is_recurring: true,
                recurrence_frequency: 'weekly',
                recurrence_run_count: 0,
                recurrence_max_runs: 5,
                recurrence_paused: false,
                parent_post_id: null,
            }, scheduleFn);

            expect(next).toBeTruthy();
            expect(next.id).toBe('p2');
            expect(scheduleFn).toHaveBeenCalledWith('p2', new Date('2026-06-08T10:00:00.000Z'));
        });

        it('does not spawn a new post once maxRuns is reached', async () => {
            const scheduleFn = jest.fn();
            mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE recurrence_run_count

            const next = await spawnNextRecurringPost({
                id: 'p3',
                user_id: 'u1',
                content: 'Final run',
                platforms: ['twitter'],
                scheduled_at: '2026-06-01T10:00:00.000Z',
                is_recurring: true,
                recurrence_frequency: 'daily',
                recurrence_run_count: 2,
                recurrence_max_runs: 3,
                recurrence_paused: false,
            }, scheduleFn);

            expect(next).toBeNull();
            expect(scheduleFn).not.toHaveBeenCalled();
        });
    });
});
