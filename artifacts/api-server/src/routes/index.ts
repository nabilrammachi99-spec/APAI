import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import candlesRouter from "./candles.js";
import analysisRouter from "./analysis.js";
import signalsRouter from "./signals.js";
import pricesRouter from "./prices.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(pricesRouter);
router.use(candlesRouter);
router.use(analysisRouter);
router.use(signalsRouter);

export default router;
