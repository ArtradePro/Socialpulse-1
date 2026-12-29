import axios from 'axios';
import { db } from '../config/database';

const REDDIT_USER_AGENT = process.env.REDDIT_USER_AGENT || 'web:usesocialpulse:v1.0.0 (by /u/socialpulse)';

interface RedditAccountRow {
    id?: string;
    access_token: string;
    refresh_token?: string | null;
    token_expires_at?: string | Date | null;
    username?: string;
}

export class RedditService {
    private static async getValidAccessToken(account: RedditAccountRow): Promise<string> {
        const expiresAt = account.token_expires_at ? new Date(account.token_expires_at).getTime() : 0;
        const isExpired = expiresAt > 0 && expiresAt - Date.now() < 60 * 1000;

        if (!isExpired || !account.refresh_token) {
            return account.access_token;
        }

        const clientId = process.env.REDDIT_CLIENT_ID || '';
        const clientSecret = process.env.REDDIT_CLIENT_SECRET || '';
        if (!clientId || !clientSecret) {
            return account.access_token;
        }

        const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const res = await axios.post(
            'https://www.reddit.com/api/v1/access_token',
            new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: account.refresh_token,
            }),
            {
                headers: {
                    Authorization: `Basic ${basicAuth}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'User-Agent': REDDIT_USER_AGENT,
                },
            }
        );

        const newToken = res.data?.access_token as string | undefined;
        const expiresIn = Number(res.data?.expires_in || 3600);
        if (newToken && account.id) {
            const nextExpiry = new Date(Date.now() + expiresIn * 1000);
            await db.query(
                `UPDATE social_accounts SET access_token = $1, token_expires_at = $2 WHERE id = $3`,
                [newToken, nextExpiry, account.id]
            );
            return newToken;
        }

        return newToken || account.access_token;
    }

    static async publishPost(
        account: RedditAccountRow,
        content: string,
        mediaUrls: string[]
    ): Promise<string> {
        const accessToken = await RedditService.getValidAccessToken(account);
        const cleanUsername = (account.username || '').replace(/^u\//i, '').trim();

        // Allow optional leading "r/subreddit" line to target a specific subreddit;
        // otherwise use REDDIT_DEFAULT_SUBREDDIT or the user's own Reddit profile (u_<username>).
        let targetSubreddit = process.env.REDDIT_DEFAULT_SUBREDDIT || (cleanUsername ? `u_${cleanUsername}` : '');
        let bodyText = (content || '').trim();

        const subMatch = bodyText.match(/^r\/([A-Za-z0-9_]{2,21})\s*\n?/i);
        if (subMatch) {
            targetSubreddit = subMatch[1];
            bodyText = bodyText.slice(subMatch[0].length).trim();
        }

        if (!targetSubreddit) {
            throw new Error('Reddit target subreddit or profile username is missing.');
        }

        const firstLine = bodyText.split(/\r?\n/)[0] || 'New Post';
        const title = firstLine.replace(/\*\*/g, '').slice(0, 290).trim() || 'New Post';
        const mediaUrl = mediaUrls && mediaUrls.length > 0 ? mediaUrls[0] : null;

        const payload = new URLSearchParams({
            api_type: 'json',
            sr: targetSubreddit,
            title,
            resubmit: 'true',
        });

        if (mediaUrl) {
            payload.set('kind', 'link');
            payload.set('url', mediaUrl);
        } else {
            payload.set('kind', 'self');
            payload.set('text', bodyText);
        }

        const res = await axios.post('https://oauth.reddit.com/api/submit', payload, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': REDDIT_USER_AGENT,
            },
        });

        const errors = res.data?.json?.errors;
        if (Array.isArray(errors) && errors.length > 0) {
            const firstErr = errors[0];
            throw new Error(`Reddit API error: ${Array.isArray(firstErr) ? firstErr.join(' - ') : String(firstErr)}`);
        }

        return (res.data?.json?.data?.id || res.data?.json?.data?.name || 'reddit_post') as string;
    }
}
