import { Router } from 'express';
import passport from 'passport';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import {
    register,
    login,
    getProfile,
    forgotPassword,
    resetPassword,
    updateProfile,
    changePassword,
    deleteAccount,
    getNotificationPrefs,
    updateNotificationPrefs,
} from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

const authLimiter = process.env.NODE_ENV === 'test'
    ? (_req: any, _res: any, next: any) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: { message: 'Too many authentication attempts, please try again later.' },
    });

router.post('/register',          authLimiter, register);
router.post('/login',             authLimiter, login);
router.get('/profile',            authenticate, getProfile);
router.post('/forgot-password',   authLimiter, forgotPassword);
router.post('/reset-password',    authLimiter, resetPassword);
router.put('/profile',            authenticate, updateProfile);
router.put('/change-password',    authenticate, changePassword);
router.delete('/account',              authenticate, deleteAccount);
router.get('/notification-prefs',      authenticate, getNotificationPrefs);
router.patch('/notification-prefs',    authenticate, updateNotificationPrefs);

// Google OAuth
router.get('/google', (req, res, next) => {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.redirect(`${process.env.CLIENT_URL || ''}/login?error=google_failed`);
    }
    return passport.authenticate('google', { scope: ['profile', 'email'] })(req, res, next);
});

router.get('/google/callback', 
    passport.authenticate('google', { session: false, failureRedirect: `${process.env.CLIENT_URL}/login?error=google_failed` }),
    (req: any, res) => {
        const token = jwt.sign(
            { userId: req.user.id, email: req.user.email, plan: req.user.plan ?? 'free' },
            process.env.JWT_SECRET!,
            { expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any }
        );
        res.redirect(`${process.env.CLIENT_URL}/login?token=${token}`);
    }
);

export default router;
