import { Router } from 'express';
import {
  generateBill,
  getBill,
  listBills,
  payBill,
  reopenOrder,
  todaySummary,
} from '../controllers/billController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('cashier', 'manager', 'admin'));

// Fixed routes before /:id
router.get('/summary/today', todaySummary);
router.get('/today-summary', todaySummary);

router.get('/', listBills);
router.post('/', generateBill);
router.post('/generate', generateBill);

router.get('/:id', getBill);
router.post('/:id/reopen', reopenOrder);
router.patch('/:id/reopen', reopenOrder);
router.patch('/:id/pay', payBill);
router.post('/:id/pay', payBill);

export default router;
