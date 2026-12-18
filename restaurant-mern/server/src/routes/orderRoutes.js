import { Router } from 'express';
import { generateBill } from '../controllers/billController.js';
import {
  addItems,
  assignChef,
  cancelOrder,
  createOrder,
  getOrderById,
  getTableOrder,
  kitchenBoard,
  listOrders,
  removeItem,
  updateItemStatus,
} from '../controllers/orderController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

// Fixed routes before /:id
router.get('/kitchen', authorize('chef', 'waiter', 'manager', 'admin'), kitchenBoard);
router.get('/kitchen-board', authorize('chef', 'waiter', 'manager', 'admin'), kitchenBoard);
router.get('/table/:tableId', getTableOrder);

router.get('/', listOrders);
router.post('/', authorize('waiter', 'manager', 'admin'), createOrder);

router.get('/:id', getOrderById);
router.post('/:id/items', authorize('waiter', 'manager', 'admin'), addItems);
router.delete('/:id/items/:itemId', authorize('waiter', 'manager', 'admin'), removeItem);
router.patch(
  '/:id/items/:itemId/assign',
  authorize('admin', 'manager'),
  assignChef
);
router.patch(
  '/:id/items/:itemId/status',
  authorize('chef', 'waiter', 'manager', 'admin'),
  updateItemStatus
);
router.post(
  '/:id/bill',
  authorize('cashier', 'manager', 'admin'),
  (req, res, next) => {
    req.body = { ...req.body, orderId: req.params.id };
    return generateBill(req, res, next);
  }
);
router.patch('/:id/cancel', authorize('waiter', 'manager', 'admin'), cancelOrder);
router.delete('/:id', authorize('waiter', 'manager', 'admin'), cancelOrder);

export default router;
