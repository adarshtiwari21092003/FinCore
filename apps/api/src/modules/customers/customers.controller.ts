
import { Request, Response, NextFunction } from "express";
import { z } from "zod";

import {
  createCustomer,
  getAllCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer
} from "./customers.service.js";

// CUSTOMER VALIDATION
const createCustomerSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(20).optional()
});

// CREATE CUSTOMER
export async function createCustomerController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const validatedData = createCustomerSchema.parse(req.body);
    const customer = await createCustomer(validatedData);

    res.status(201).json({
      success: true,
      message: "Customer created successfully",
      data: customer
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.issues
      });
      return;
    }

    next(error);
  }
}

// GET ALL CUSTOMERS
export async function getAllCustomersController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const customers = await getAllCustomers();

    res.status(200).json({
      success: true,
      count: customers.length,
      data: customers
    });
  } catch (error) {
    next(error);
  }
}

// GET CUSTOMER BY ID
export async function getCustomerByIdController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const idValidation = z.string().uuid().safeParse(req.params.id);

    if (!idValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid customer ID"
      });
      return;
    }

    const customer = await getCustomerById(idValidation.data);

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found"
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: customer
    });
  } catch (error) {
    next(error);
  }
}

// UPDATE CUSTOMER
export async function updateCustomerController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const idValidation = z.string().uuid().safeParse(req.params.id);

    if (!idValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid customer ID"
      });
      return;
    }

    const validatedData = createCustomerSchema.parse(req.body);

    const customer = await updateCustomer(
      idValidation.data,
      validatedData
    );

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found or not active"
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Customer updated successfully",
      data: customer
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.issues
      });
      return;
    }

    next(error);
  }
}

// DELETE CUSTOMER (SOFT DELETE)
export async function deleteCustomerController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const idValidation = z.string().uuid().safeParse(req.params.id);

    if (!idValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid customer ID"
      });
      return;
    }

    const customer = await deleteCustomer(idValidation.data);

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found or already closed"
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Customer closed successfully",
      data: customer
    });
  } catch (error) {
    next(error);
  }
}
