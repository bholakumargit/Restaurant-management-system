import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getMe, login, updatePassword } from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many login attempts from this IP, please try again after 15 minutes',
  },
});

router.post('/login', loginLimiter, login);
router.get('/me', protect, getMe);
router.put('/password', protect, updatePassword);

export default router;
