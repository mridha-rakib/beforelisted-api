// file: src/app.ts
import type { Application, NextFunction, Request, Response } from "express";

import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";

import {
  swaggerSpec,
  swaggerUi,
  swaggerUiOptions,
} from "@/config/swagger.config";
import { errorHandler } from "@/middlewares/error-handler.middleware";
import { notFound } from "@/middlewares/not-found.middleware";
import rootRouter from "@/routes/index.route.js";

import { createCorsOriginPolicy } from "./config/cors-policy.js";
import { env } from "./env.js";
import { pinoLogger } from "./middlewares/pino-logger.js";
import { marketingOneClickRouter } from "./modules/renter/marketing-one-click.route.js";
import {
  installMongooseQueryObserver,
  performanceObserverMiddleware,
} from "./utils/performance-observer.utils.js";

const app: Application = express();

// The production API is reached through one reverse proxy. Without this,
// rate limiting would see the proxy as every client's IP address.
app.set("trust proxy", env.TRUST_PROXY_HOPS);
// Token-bearing RFC8058 requests bypass URL/body logging and observability.
app.use(`${env.BASE_URL}/renter/marketing/one-click`, marketingOneClickRouter);

installMongooseQueryObserver();

const isAllowedOrigin = createCorsOriginPolicy(env.CLIENT_URL, env.CORS_ORIGINS, env.NODE_ENV);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (isAllowedOrigin(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "Origin",
      "ngrok-skip-browser-warning",
    ],
    optionsSuccessStatus: 204,
  }),
);

app.use(cookieParser());
app.use(performanceObserverMiddleware);
app.use(express.json());
app.use(pinoLogger());
app.use(express.urlencoded({ extended: true }));
if (env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}
app.use(
  helmet({
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
  }),
);

app.use((req, res, next) => {
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

app.get<object>("/", (req, res) => {
  res.json({
    message: "BeforeListed - API",
  });
});

app.use(
  "/api-docs",
  swaggerUi.serve,
  (req: Request, res: Response, next: NextFunction) => {
    swaggerUi.setup(swaggerSpec, swaggerUiOptions)(req, res, next);
  },
);

app.use(env.BASE_URL, rootRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
