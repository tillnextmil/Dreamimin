/* ============================================================
   Routes for /api/retirement: turn HTTP requests into
   RetirementService calls and the results into JSON responses.
   No SQL and no business rules here; a ServiceError from the
   service becomes its status code and JSON body.
   ============================================================ */

const express = require("express");
const ServiceError = require("../services/serviceError");

function retirementRoutes(retirementService) {
  const router = express.Router();

  router.get("/", (req, res) => {
    res.json(retirementService.getRetirement());
  });

  router.put("/", (req, res) => {
    res.json(retirementService.saveRetirement(req.body));
  });

  router.delete("/", (req, res) => {
    retirementService.clearRetirement();
    res.status(204).end();
  });

  /* errors the service expects (400); anything else goes on to the app's 500 handler */
  router.use((error, req, res, next) => {
    if (!(error instanceof ServiceError)) return next(error);
    res.status(error.status).json(error.body);
  });

  return router;
}

module.exports = retirementRoutes;
