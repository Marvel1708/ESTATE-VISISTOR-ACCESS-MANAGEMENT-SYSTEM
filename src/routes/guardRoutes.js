import express from 'express';
import {
  getGuardDashboard,
  verifyPass,
  requestEntryPermission,
  confirmEntry,
  verifyExitPass,
  confirmSignOut,
  getVisitorsInside,
  logWalkInVisitor,
  getGuardVisitorHistory,
  getGuardProfile,
} from '../controllers/guardController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorize('GUARD', 'ADMIN'));

router.get('/dashboard', getGuardDashboard);
router.get('/profile', getGuardProfile);
router.post('/verify-pass', verifyPass);
router.post('/request-permission/:passId', requestEntryPermission);
router.post('/confirm-entry', confirmEntry);
router.post('/verify-exit', verifyExitPass);
router.post('/confirm-signout', confirmSignOut);
router.post('/checkout/:passId', confirmSignOut);
router.get('/visitors-inside', getVisitorsInside);
router.post('/walk-ins', logWalkInVisitor);
router.get('/visitor-history', getGuardVisitorHistory);

export default router;
