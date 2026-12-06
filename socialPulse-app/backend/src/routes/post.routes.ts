import { Router } from 'express';
import { createPost, getPosts, getPost, updatePost, deletePost, publishNow, bulkCreatePosts } from '../controllers/post.controller';
import { authenticate } from '../middleware/auth.middleware';
import { resolveWorkspace } from '../middleware/workspace.middleware';
import { upload } from '../middleware/upload.middleware';
import { checkPostLimit } from '../middleware/planEnforcement.middleware';

const router = Router();

router.use(authenticate, resolveWorkspace);

router.get('/',              getPosts);
router.post('/bulk',         bulkCreatePosts);
router.post('/',             checkPostLimit, upload.array('media', 10), createPost);
router.get('/:id',           getPost);
router.patch('/:id',         updatePost);
router.delete('/:id',        deletePost);
router.post('/:id/publish',  publishNow);

export default router;
