import { Router, urlencoded } from "express";
import multer from "multer";

import { unsubscribeFromMarketing } from "./marketing-unsubscribe.js";

/** Mounted before request loggers: the encrypted URI token is a bearer secret. */
export const marketingOneClickRouter = Router();
marketingOneClickRouter.use((_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
});
marketingOneClickRouter.post("/", (req, res) => {
  const multipart = multer({ limits: { fields: 1, fieldSize: 64, files: 0, parts: 2 } }).none();
  const parser = req.is("application/x-www-form-urlencoded")
    ? urlencoded({ extended: false, limit: "1kb", parameterLimit: 1 })
    : req.is("multipart/form-data") ? multipart : null;
  if (!parser) {
    res.sendStatus(415);
    return; 
  }
  parser(req, res, (error?: unknown) => {
    if (error || req.body?.["List-Unsubscribe"] !== "One-Click"
      || Object.keys(req.body ?? {}).length !== 1
      || typeof req.query.token !== "string" || req.query.token.length > 128) {
      res.status(400).send("Invalid unsubscribe request");
      return;
    }
    void unsubscribeFromMarketing(req.query.token).then(() => {
      res.sendStatus(200);
    }).catch((failure: unknown) => {
      // No bearer URL, payload or provider details enter application error logs.
      const status = (failure as { statusCode?: number })?.statusCode;
      res.status(status === 400 ? 400 : 503).send("Unsubscribe request could not be processed");
    });
  });
});
// GET/HEAD, link previews and scanners must never change marketing preferences.
marketingOneClickRouter.all("/", (_req, res) => {
  res.set("Allow", "POST").sendStatus(405);
});
marketingOneClickRouter.use((_req, res) => {
  res.sendStatus(404);
});
