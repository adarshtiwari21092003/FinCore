
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    customerId: string | null;
    role: string;
  };
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET || "";

  if (secret.length < 32) {
    throw new Error(
      "JWT_SECRET must be configured with at least 32 characters"
    );
  }

  return secret;
}

export function auth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Bearer token required"
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());

    if (
      typeof decoded === "string" ||
      typeof decoded.id !== "string" ||
      typeof decoded.role !== "string"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload"
      });
    }

    req.user = {
      id: decoded.id,
      customerId:
        typeof decoded.customerId === "string"
          ? decoded.customerId
          : null,
      role: decoded.role
    };

    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token"
    });
  }
}

export function admin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (req.user?.role !== "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Admin role required"
    });
  }

  next();
}

export function customerOrAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (
    req.user?.role === "ADMIN" ||
    (
      req.user?.role === "CUSTOMER" &&
      req.user.customerId !== null &&
      req.user.customerId === req.params.id
    )
  ) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: "You can only access your own customer record"
  });
}
