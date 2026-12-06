
import { Request, Response, NextFunction } from "express";

type DatabaseError = {
  code?: string;
  constraint?: string;
};

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  const dbError = error as DatabaseError;

  console.error("API ERROR:", error);

  // PostgreSQL unique constraint violation
  if (dbError?.code === "23505") {
    if (
      dbError.constraint ===
      "uq_beneficiaries_customer_account_currency"
    ) {
      return res.status(409).json({
        success: false,
        message: "This beneficiary already exists."
      });
    }

    return res.status(409).json({
      success: false,
      message: "A wallet or record with these details already exists."
    });
  }

  return res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}
