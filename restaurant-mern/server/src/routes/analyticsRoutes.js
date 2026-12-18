import { Router } from 'express';
import {
  forecast,
  forecastAccuracy,
  heatmap,
  live,
  overview,
  peakHours,
  revenueTrend,
  seasonal,
  topDishes,
} from '../controllers/analyticsController.js';
import { authorize, protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

router.get('/live', authorize('admin', 'manager', 'cashier'), live);

router.use(authorize('admin', 'manager'));
router.get('/overview', overview);
router.get('/revenue-trend', revenueTrend);
router.get('/heatmap', heatmap);
router.get('/peak-hours', peakHours);
router.get('/top-dishes', topDishes);
router.get('/seasonal', seasonal);
router.get('/forecast', forecast);
router.get('/forecast/accuracy', forecastAccuracy);

export default router;
