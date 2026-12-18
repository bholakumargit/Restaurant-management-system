import { Router } from 'express';
import {
  bulkCreate,
  checkIn,
  checkOut,
  correctAttendance,
  createShift,
  listShifts,
  mine,
  mineToday,
  onDuty,
  removeShift,
  setStatus,
  updateShift,
} from '../controllers/shiftController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

// Fixed routes before /:id
router.get('/on-duty', authorize('admin', 'manager'), onDuty);
router.get('/mine', mine);
router.get('/mine/today', mineToday);
router.post('/bulk', authorize('admin', 'manager'), bulkCreate);

router.get('/', authorize('admin', 'manager'), listShifts);
router.post('/', authorize('admin', 'manager'), createShift);

router.patch('/:id/check-in', checkIn);
router.post('/:id/check-in', checkIn);
router.patch('/:id/check-out', checkOut);
router.post('/:id/check-out', checkOut);

router.patch('/:id/status', authorize('admin', 'manager'), setStatus);
router.patch('/:id/correct', authorize('admin', 'manager'), correctAttendance);
router.put('/:id/attendance', authorize('admin', 'manager'), correctAttendance);
router.put('/:id', authorize('admin', 'manager'), updateShift);
router.patch('/:id', authorize('admin', 'manager'), updateShift);
router.delete('/:id', authorize('admin', 'manager'), removeShift);

export default router;
