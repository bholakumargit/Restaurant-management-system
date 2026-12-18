import { Router } from 'express';
import { attendanceReport, workload } from '../controllers/staffController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin', 'manager'));

router.get('/attendance-report', attendanceReport);
router.get('/attendance', attendanceReport);
router.get('/workload', workload);

export default router;
