
import { Router } from "express";

import {
  createCustomerController,
  getAllCustomersController,
  getCustomerByIdController,
  updateCustomerController,
  deleteCustomerController
} from "./customers.controller.js";

const router = Router();

router.post("/", createCustomerController);
router.get("/", getAllCustomersController);
router.get("/:id", getCustomerByIdController);
router.put("/:id", updateCustomerController);
router.delete("/:id", deleteCustomerController);

export default router;
