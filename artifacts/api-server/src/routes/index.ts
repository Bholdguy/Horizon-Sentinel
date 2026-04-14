import { Router, type IRouter } from "express";
import healthRouter from "./health";
import hashkeyRouter from "./hashkey";

const router: IRouter = Router();

router.use(healthRouter);
router.use(hashkeyRouter);

export default router;
