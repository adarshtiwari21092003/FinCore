
import { pool } from "../../config/database.js";

// CUSTOMER INPUT TYPE
export interface CreateCustomerInput {
  full_name: string;
  email: string;
  phone?: string;
}

// CREATE CUSTOMER
export async function createCustomer(data: CreateCustomerInput) {
  const query = `
    INSERT INTO customers (full_name, email, phone)
    VALUES ($1, $2, $3)
    RETURNING id, full_name, email, phone, status, created_at
  `;

  const values = [
    data.full_name,
    data.email,
    data.phone || null
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

// GET ALL CUSTOMERS
export async function getAllCustomers() {
  const query = `
    SELECT id, full_name, email, phone, status, created_at
    FROM customers
    ORDER BY created_at DESC
  `;

  const result = await pool.query(query);
  return result.rows;
}

// GET CUSTOMER BY ID
export async function getCustomerById(id: string) {
  const query = `
    SELECT id, full_name, email, phone, status, created_at
    FROM customers
    WHERE id = $1
  `;

  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

// UPDATE CUSTOMER
export async function updateCustomer(
  id: string,
  data: CreateCustomerInput
) {
  const query = `
    UPDATE customers
    SET
      full_name = $1,
      email = $2,
      phone = $3,
      updated_at = NOW()
    WHERE id = $4
      AND status = 'ACTIVE'
    RETURNING id, full_name, email, phone, status, created_at, updated_at
  `;

  const values = [
    data.full_name,
    data.email,
    data.phone || null,
    id
  ];

  const result = await pool.query(query, values);
  return result.rows[0] || null;
}

// DELETE CUSTOMER (SOFT DELETE)
export async function deleteCustomer(id: string) {
  const query = `
    UPDATE customers
    SET
      status = 'CLOSED',
      updated_at = NOW()
    WHERE id = $1
      AND status = 'ACTIVE'
    RETURNING id, full_name, email, phone, status, updated_at
  `;

  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}
