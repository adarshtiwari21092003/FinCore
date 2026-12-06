
import { Router } from "express";

import {
  createCustomerController,
  getAllCustomersController,
  getCustomerByIdController,
  updateCustomerController,
  deleteCustomerController
} from "./customers.controller.js";

import {
  auth,
  admin,
  customerOrAdmin
} from "../../middleware/auth.js";

const router = Router();

// Only ADMIN can create customers
router.post("/", auth, admin, createCustomerController);

// Only ADMIN can view all customers
router.get("/", auth, admin, getAllCustomersController);

// ADMIN or the customer themselves can view a customer record
router.get("/:id", auth, customerOrAdmin, getCustomerByIdController);

// Only ADMIN can update customers
router.put("/:id", auth, admin, updateCustomerController);

// Only ADMIN can delete customers
router.delete("/:id", auth, admin, deleteCustomerController);

export default router;
