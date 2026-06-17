import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import candlesRouter from "./candles.js";
import analysisRouter from "./analysis.js";
import signalsRouter from "./signals.js";
import pricesRouter from "./prices.js";
import aiRouter from "./ai.js";
import allSignalsRouter from "./allsignals.js";
import deepAnalysisRouter from "./deep-analysis.js";
import authRouter from "./auth.js";
import agentRouter from "./agent.js";
import chartAgentRouter from "./chart-agent.js";
import stripeRouter from "./stripe.js";

const router: IRouter = Router();
router.use(healthRouter);
router.use(pricesRouter);
router.use(candlesRouter);
router.use(analysisRouter);
router.use(signalsRouter);
router.use(aiRouter);
router.use(allSignalsRouter);
router.use(deepAnalysisRouter);
router.use(authRouter);
router.use("/agent", agentRouter);
router.use(chartAgentRouter);
router.use(stripeRouter);

export default router;
