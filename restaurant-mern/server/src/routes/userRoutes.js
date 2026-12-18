import { Router } from 'express';
import {
  createUser,
  deactivateUser,
  getUserById,
  listUsers,
  resetPassword,
  updateUser,
} from '../controllers/userController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin', 'manager'));

router.get('/', listUsers);
router.post('/', createUser);
router.get('/:id', getUserById);
router.put('/:id', updateUser);
router.patch('/:id', updateUser);
router.put('/:id/password', authorize('admin'), resetPassword);
router.patch('/:id/deactivate', deactivateUser);
router.delete('/:id', deactivateUser);

export default router;
