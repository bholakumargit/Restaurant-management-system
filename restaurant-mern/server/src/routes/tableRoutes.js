import { Router } from 'express';
import {
  cancelReserve,
  cleaningQueue,
  createTable,
  deleteTable,
  forceStatus,
  listTables,
  markClean,
  reserveTable,
  seatTable,
  startCleaning,
  suggestTables,
  updateTable,
} from '../controllers/tableController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

// Fixed routes before /:id
router.get('/suggest', authorize('admin', 'manager', 'waiter'), suggestTables);
router.get('/cleaning-queue', authorize('admin', 'manager', 'cleaner'), cleaningQueue);

router.get('/', listTables);
router.post('/', authorize('admin', 'manager'), createTable);

router.put('/:id', authorize('admin', 'manager'), updateTable);
router.delete('/:id', authorize('admin'), deleteTable);

router.post('/:id/seat', authorize('admin', 'manager', 'waiter'), seatTable);
router.post('/:id/reserve', authorize('admin', 'manager', 'waiter'), reserveTable);
router.post('/:id/cancel-reserve', authorize('admin', 'manager', 'waiter'), cancelReserve);
router.post('/:id/start-cleaning', authorize('admin', 'manager', 'cleaner'), startCleaning);
router.post('/:id/mark-clean', authorize('admin', 'manager', 'cleaner'), markClean);
router.patch('/:id/status', authorize('admin', 'manager'), forceStatus);

export default router;
