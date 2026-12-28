import { Router } from 'express';
import {
    createPost,
    getPosts,
    getPost,
    updatePost,
    deletePost,
    publishNow,
    bulkCreatePosts,
    getRecurringPosts,
    updateRecurrence,
    recyclePost,
} from '../controllers/post.controller';
import { authenticate } from '../middleware/auth.middleware';
import { resolveWorkspace } from '../middleware/workspace.middleware';
import { upload } from '../middleware/upload.middleware';
import { checkPostLimit } from '../middleware/planEnforcement.middleware';

const router = Router();

router.use(authenticate, resolveWorkspace);

router.get('/',                  getPosts);
router.get('/recurring',         getRecurringPosts);
router.post('/bulk',             bulkCreatePosts);
router.post('/',                 checkPostLimit, upload.array('media', 10), createPost);
router.get('/:id',               getPost);
router.patch('/:id',             updatePost);
router.delete('/:id',            deletePost);
router.post('/:id/publish',      publishNow);
router.patch('/:id/recurrence',  updateRecurrence);
router.post('/:id/recycle',      checkPostLimit, recyclePost);

export default router;
