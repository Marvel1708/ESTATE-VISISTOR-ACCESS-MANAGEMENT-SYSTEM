import { Router } from "express";
import * as residentController from "../controllers/residentController.js";
import { protect, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.use(protect, requireRole("RESIDENT"));

router.get("/dashboard", residentController.getDashboard);

router.get("/passes", residentController.listPasses);
router.post("/passes", residentController.createPass);
router.get("/passes/:id", residentController.getPass);
router.patch("/passes/:id", residentController.updatePassWindow);
router.patch("/passes/:id/cancel", residentController.cancelPass);

router.get("/walk-in-requests", residentController.listWalkInRequests);
router.post("/walk-in-requests/:id/approve", residentController.approveWalkIn);
router.post("/walk-in-requests/:id/reject", residentController.rejectWalkIn);

router.get("/notifications", residentController.listNotifications);
router.patch("/notifications/:id/read", residentController.markNotificationRead);

router.post("/visitors/block", residentController.blockVisitor);
router.delete("/visitors/block/:id", residentController.unblockVisitor);

export default router;
