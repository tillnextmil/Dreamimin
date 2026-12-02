/* ============================================================
   Routes for /api/plans/:id/explanation: turn the request into
   an ExplainService call and the answer into JSON. No SQL, no
   prompt and no API key here; a ServiceError from the service
   becomes its status code and JSON body.
   ============================================================ */

const express = require("express");
const ServiceError = require("../services/serviceError");

function explainRoutes(explainService) {
  const router = express.Router();

  /* asks Claude to explain a saved plan: 200 with { planId, text }; 404, 429, 502 or 503 otherwise */
  router.post("/:id/explanation", async (req, res) => {
    res.json(await explainService.explainPlan(req.params.id));
  });

  /* errors the service expects; anything else goes on to the app's 500 handler */
  router.use((error, req, res, next) => {
    if (!(error instanceof ServiceError)) return next(error);
    res.status(error.status).json(error.body);
  });

  return router;
}

module.exports = explainRoutes;
