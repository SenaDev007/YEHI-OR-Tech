import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { healthRouter } from "./routes/health";
import { authRouter } from "./routes/auth";
import { leadsRouter } from "./routes/leads";
import { servicesRouter } from "./routes/services";
import { pricingRouter } from "./routes/pricing";
import { managerRouter } from "./routes/manager";
import { contentRouter } from "./routes/content";
import { projectsRouter } from "./routes/projects";
import { documentsRouter, decisionsRouter } from "./routes/documents";
import { priceItemsRouter, quotesRouter, paymentsRouter, fedapayWebhookRouter } from "./routes/billing";
import { tasksRouter, testCasesRouter, issuesRouter, checklistRouter, commentsRouter } from "./routes/delivery";
import { clientPortalRouter } from "./routes/client-portal";
import { aiRouter } from "./routes/ai";
import { publicRouter } from "./routes/public";
import { errorHandler } from "./middleware/errorHandler";
import { startOutboxLoop } from "./lib/outbox";
import { sweepPendingAiRuns } from "./lib/ai";

const app = express();
const PORT = process.env.PORT || 3000; // Port cible du domaine Railway (backend.yehiortech.com → :3000)

// ============================================================
// MIDDLEWARES GLOBAUX
// ============================================================
app.use(helmet());

// Corps brut conservé pour la vérification de signature webhook FedaPay
app.use(
  express.json({
    limit: "10mb",
    verify: (req: unknown, _res: unknown, buf: Buffer) => {
      (req as { rawBody?: string }).rawBody = buf.toString("utf8");
    },
  })
);

const allowedOrigins = [
  process.env.FRONTEND_URL || "https://yehiortech.com",
  "https://www.yehiortech.com",
  "https://manager.yehiortech.com",
  "https://admin.yehiortech.com",
  "http://localhost:3000",
  ...(process.env.EXTRA_CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
].filter(Boolean) as string[];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) callback(null, true);
      else callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Morgan sans secrets ni données personnelles : on ne journalise que la méthode,
// l'URL et le statut (aucun body n'est journalisé).
app.use(morgan(":method :url :status :response-time ms - :res[content-length]"));

// ============================================================
// ROUTES
// ============================================================
app.get("/", (req, res) => {
  res.json({
    name: "YEHI OR Tech API",
    version: "2.0.0",
    status: "operational",
    docs: "/api/health",
  });
});

app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/leads", leadsRouter);
app.use("/api/services", servicesRouter);
app.use("/api/pricing", pricingRouter);
app.use("/api/manager", managerRouter);
app.use("/api/content", contentRouter);

// ============================================================
// MODULE PROJETS (spec v2.0)
// ============================================================
app.use("/api/public", publicRouter);
app.use("/api/projects", projectsRouter);
app.use("/api", documentsRouter);
app.use("/api/price-items", priceItemsRouter);
app.use("/api", quotesRouter);
app.use("/api", paymentsRouter);
app.use("/api", tasksRouter);
app.use("/api", testCasesRouter);
app.use("/api", issuesRouter);
app.use("/api", checklistRouter);
app.use("/api", commentsRouter);
app.use("/api/client", clientPortalRouter);
app.use("/api", aiRouter);
app.use("/api/webhooks/fedapay", fedapayWebhookRouter);

app.use(errorHandler);

// ============================================================
// START — ÉCOUTE IMMÉDIATE, DB warm en arrière-plan (non-bloquant)
// ⭐ CRITIQUE : ne PAS attendre warmDatabase() avant app.listen()
// Si on attend, le serveur ne démarre pas pendant 25s (Prisma timeout
// Neon cold start) → Railway healthcheck échoue → 502 crash loop.
// ============================================================
app.listen(PORT, () => {
  console.log(`🚀 YEHI OR Tech Backend démarré sur le port ${PORT}`);
  console.log(`📡 Frontend autorisé : ${allowedOrigins.join(", ")}`);
  console.log(`💾 Base de données : ${process.env.DATABASE_URL ? "OK" : "MANQUANTE"}`);

  // Warm DB en arrière-plan — non bloquant
  import("./lib/prisma")
    .then(({ warmDatabase }) => warmDatabase())
    .catch(() => {});

  // Relais outbox → n8n (inerte sans N8N_WEBHOOK_URL)
  startOutboxLoop();

  // Reprise des générations IA en attente (file durable en base)
  sweepPendingAiRuns().catch(() => {});
});

export default app;
