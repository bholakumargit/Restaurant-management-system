import { Router } from 'express';
import {
  archiveMenuItem,
  clearSeason,
  createMenuItem,
  getGroupedMenu,
  getMenuItemById,
  getSeasonalActive,
  getSeasonalUpcoming,
  listMenuItems,
  restoreMenuItem,
  setSeason,
  updateAvailability,
  updateMenuItem,
} from '../controllers/menuController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

// Fixed routes before /:id
router.get('/grouped', getGroupedMenu);
router.get('/grouped-by-subCategory', getGroupedMenu);
router.get('/seasonal-active', getSeasonalActive);
router.get('/seasonal-upcoming', authorize('admin', 'manager'), getSeasonalUpcoming);
router.get('/seasonal/upcoming', authorize('admin', 'manager'), getSeasonalUpcoming);

router.get('/', listMenuItems);
router.post('/', authorize('admin', 'manager'), createMenuItem);

router.get('/:id', getMenuItemById);
router.put('/:id', authorize('admin', 'manager'), updateMenuItem);
router.patch('/:id', authorize('admin', 'manager'), updateMenuItem);
router.delete('/:id', authorize('admin', 'manager'), archiveMenuItem);
router.patch('/:id/restore', authorize('admin', 'manager'), restoreMenuItem);

router.put('/:id/season', authorize('admin', 'manager'), setSeason);
router.delete('/:id/season', authorize('admin', 'manager'), clearSeason);

router.patch('/:id/availability', authorize('chef', 'manager', 'admin'), updateAvailability);

export default router;
