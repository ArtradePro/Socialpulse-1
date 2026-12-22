import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';

declare global {
    namespace Express {
        interface Request {
            workspaceId?:   string;
            workspaceRole?: string;
        }
    }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ensures the user has at least one workspace membership:
 * 1. Returns their first existing membership if present.
 * 2. Otherwise repairs any orphaned workspace where owner_id = userId.
 * 3. Otherwise creates a default "My Workspace" and owner membership.
 */
export async function ensureDefaultWorkspace(
    userId: string
): Promise<{ workspaceId: string; role: string } | null> {
    // 1. Existing membership
    const { rows: existing } = await db.query(
        `SELECT workspace_id, role FROM workspace_members
         WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [userId]
    );
    if (existing.length > 0) {
        return { workspaceId: existing[0].workspace_id, role: existing[0].role };
    }

    // 2. Repair orphaned workspace owned by this user (e.g. legacy Google OAuth signup)
    const { rows: owned } = await db.query(
        `SELECT id FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [userId]
    );
    if (owned.length > 0) {
        const ownedId = owned[0].id as string;
        await db.query(
            `INSERT INTO workspace_members (workspace_id, user_id, role)
             VALUES ($1, $2, 'owner') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
            [ownedId, userId]
        );
        return { workspaceId: ownedId, role: 'owner' };
    }

    // 3. Auto-provision a default workspace
    const wsSlug = `ws-${userId.slice(0, 8)}-${Date.now().toString(36)}`;
    const { rows: created } = await db.query(
        `INSERT INTO workspaces (name, slug, owner_id)
         VALUES ('My Workspace', $1, $2) RETURNING id`,
        [wsSlug, userId]
    );
    if (created[0]?.id) {
        const newWsId = created[0].id as string;
        await db.query(
            `INSERT INTO workspace_members (workspace_id, user_id, role)
             VALUES ($1, $2, 'owner') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
            [newWsId, userId]
        );
        return { workspaceId: newWsId, role: 'owner' };
    }

    return null;
}

/**
 * Reads the X-Workspace-Id request header, validates that the authenticated
 * user is a member of that workspace, and sets req.workspaceId + req.workspaceRole.
 * If the header is missing or stale (e.g., old ID in localStorage), safely falls
 * back to the caller's own default workspace so workspace-scoped pages never break.
 */
export const resolveWorkspace = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    const rawHeader = req.headers['x-workspace-id'] as string | undefined;
    const workspaceId = rawHeader && UUID_REGEX.test(rawHeader.trim()) ? rawHeader.trim() : undefined;

    if (!req.user) {
        if (rawHeader) {
            res.status(401).json({ message: 'Authentication required' });
            return;
        }
        next();
        return;
    }

    try {
        if (workspaceId) {
            const { rows } = await db.query(
                `SELECT role FROM workspace_members
                 WHERE workspace_id = $1 AND user_id = $2`,
                [workspaceId, req.user.userId]
            );
            if (rows.length > 0) {
                req.workspaceId   = workspaceId;
                req.workspaceRole = rows[0].role;
                next();
                return;
            }
            console.warn(`[Workspace] Stale or unauthorized workspace ${workspaceId} for user ${req.user.userId}; falling back to default workspace.`);
        }

        const fallback = await ensureDefaultWorkspace(req.user.userId);
        if (fallback) {
            req.workspaceId   = fallback.workspaceId;
            req.workspaceRole = fallback.role;
        }
        next();
    } catch (err) {
        console.error('[workspace.middleware] Error resolving workspace:', err);
        next();
    }
};

/**
 * Guard that requires an active workspace. Use after resolveWorkspace.
 */
export const requireWorkspace = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    if (!req.workspaceId) {
        res.status(400).json({ message: 'Active workspace is required for this route' });
        return;
    }
    next();
};
