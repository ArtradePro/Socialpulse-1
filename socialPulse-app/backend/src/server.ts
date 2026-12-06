// import geminiTestRoute from "./routes/geminiTest";
import 'dotenv/config';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { app, allowedOrigins } from './app';
import { connectDB } from './config/database';
import { connectRedis } from './config/redis';
import { initScheduler } from './jobs/postPublisher';
import { initMediaCleanup } from './jobs/mediaCleanup.job';
import { initAnalyticsSync } from './jobs/analyticsSync';
import { initRssJob } from './jobs/rssJob';
import { initListeningJob } from './jobs/listeningJob';
import { initInboxJob } from './jobs/inboxJob';
import { initAdPerformanceJob } from './jobs/adPerformance.job';
import { initMarketingWorkers } from './jobs/marketing/workers';
import { processQueue, processPendingScrapeTasks, checkScheduledTasks } from './services/automationService';

import { EnvironmentConfig } from './config/environment';
import { LifecycleManager } from './lifecycle';

const PORT = process.env.PORT || 5000;

const startAutomationSafetyNet = () => {
    console.log('🤖 Starting Automation Safety-Net Ticking loop (every 60s)...');
    const interval = setInterval(async () => {
        try {
            await checkScheduledTasks();
            await processPendingScrapeTasks();
            await processQueue();
        } catch (err) {
            console.error('❌ Error in background automation safety-net tick:', err);
        }
    }, 60 * 1000);
    LifecycleManager.registerInterval(interval);
};

const start = async (): Promise<void> => {
    // 1. Startup environment validation
    const envCheck = EnvironmentConfig.validateStartup();
    if (!envCheck.valid) {
        console.error('❌ Startup configuration validation failed:');
        envCheck.errors.forEach(err => console.error(` - ${err}`));
        process.exit(1);
    }

    await connectDB();
    try {
        await connectRedis();
        initScheduler();
        initMediaCleanup();
        initAnalyticsSync();
        initRssJob();
        initListeningJob();
        initInboxJob();
        initAdPerformanceJob();
        initMarketingWorkers();
    } catch (err) {
        console.warn('Redis unavailable — continuing startup without queue features:', err);
    }

    if (process.env.NODE_ENV !== 'test') {
        startAutomationSafetyNet();
    }

    const server = createServer(app);
    LifecycleManager.registerServer(server);
    LifecycleManager.initProcessSignals();

    const io = new Server(server, {
        cors: {
            origin: allowedOrigins,
            credentials: true
        }
    });

    const jwt = require('jsonwebtoken');
    const { db } = require('./config/database');

    io.use((socket, next) => {
        const token = socket.handshake.auth?.token as string | undefined;
        if (!token || !process.env.JWT_SECRET) {
            return next(new Error('Unauthorized'));
        }
        try {
            const payload = jwt.verify(token, process.env.JWT_SECRET) as { userId?: string };
            if (!payload?.userId) return next(new Error('Unauthorized'));
            (socket as any).userId = payload.userId;
            return next();
        } catch {
            return next(new Error('Unauthorized'));
        }
    });

    io.on('connection', (socket) => {
        const userId = (socket as any).userId as string;

        socket.on('join-workspace', async (workspaceId: string) => {
            if (!workspaceId || typeof workspaceId !== 'string') return;
            try {
                const { rows } = await db.query(
                    'SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 LIMIT 1',
                    [workspaceId, userId]
                );
                if (rows.length > 0) {
                    socket.join(`workspace:${workspaceId}`);
                }
            } catch {
                // Ignore invalid workspace IDs
            }
        });

        socket.on('mouse-move', (data: { workspaceId: string; x: number; y: number; fullName: string; color: string; avatar?: string }) => {
            if (!data?.workspaceId || !socket.rooms.has(`workspace:${data.workspaceId}`)) return;
            socket.to(`workspace:${data.workspaceId}`).emit('cursor-update', {
                socketId: socket.id,
                x: data.x,
                y: data.y,
                fullName: data.fullName,
                color: data.color,
                avatar: data.avatar
            });
        });

        socket.on('disconnect', () => {
            io.emit('cursor-remove', socket.id);
        });
    });

    server.listen(PORT, () => console.log(`SocialPulse API running on http://localhost:${PORT}`));
};

start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
});
