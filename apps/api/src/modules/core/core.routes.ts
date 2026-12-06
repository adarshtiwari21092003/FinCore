
import { Router, Request, Response, NextFunction } from 'express';
import { PoolClient } from 'pg';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { pool } from '../../config/database.js';

const router = Router();

const isProduction = process.env.NODE_ENV === 'production';

const secret = process.env.JWT_SECRET || '';

if (secret.length < 32) {
  throw new Error(
    'JWT_SECRET must be configured with at least 32 characters before the API starts'
  );
}

type AuthedRequest = Request & {
  user?: {
    id: string;
    customerId: string | null;
    role: string;
  };
};

function auth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Bearer token required'
    });
  }

  try {
    req.user = jwt.verify(token, secret) as AuthedRequest['user'];
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token'
    });
  }
}

function admin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'Admin role required'
    });
  }

  next();
}

function fail(res: Response, status: number, message: string) {
  return res.status(status).json({
    success: false,
    message
  });
}

function money(v: unknown): string {
  const s = String(v ?? '');

  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) {
    throw new Error(
      'Amount must be a positive decimal with at most 2 places'
    );
  }

  const [whole, fraction = ''] = s.split('.');

  return `${whole}.${fraction.padEnd(2, '0')}`;
}

async function audit(
  client: PoolClient,
  actor: string | undefined,
  action: string,
  type: string,
  id: string | undefined,
  details: object = {}
) {
  await client.query(
    'INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5)',
    [
      actor ?? null,
      action,
      type,
      id ?? null,
      JSON.stringify(details)
    ]
  );
}

// Demo authentication helpers.
// MFA codes and password reset tokens are never exposed in production.
const sha256 = (value: string) =>
  crypto.createHash('sha256').update(value).digest('hex');

function issueAccessToken(user: {
  id: string;
  customer_id: string | null;
  role: string;
}) {
  return jwt.sign(
    {
      id: user.id,
      customerId: user.customer_id,
      role: user.role
    },
    secret,
    { expiresIn: '15m' }
  );
}

async function issueRefreshToken(client: PoolClient, userId: string) {
  const raw = crypto.randomBytes(48).toString('base64url');
  const hash = sha256(raw);

  await client.query(
    'INSERT INTO refresh_tokens(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL \'7 days\')',
    [userId, hash]
  );

  return raw;
}

// REGISTER
router.post('/auth/register', async (req, res, next) => {
  const c = await pool.connect();

  try {
    const full_name = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.password;

    if (
      full_name.length < 2 ||
      full_name.length > 120 ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      return fail(
        res,
        400,
        'Valid full_name, email and password (8+ characters) required'
      );
    }

    await c.query('BEGIN');

    const cr = await c.query(
      'INSERT INTO customers(full_name,email,phone) VALUES($1,$2,$3) RETURNING id,full_name,email',
      [full_name, email, req.body.phone || null]
    );

    const hash = await bcrypt.hash(password, 12);

    const ur = await c.query(
      'INSERT INTO app_users(customer_id,email,password_hash) VALUES($1,$2,$3) RETURNING id,email,role,customer_id',
      [cr.rows[0].id, email, hash]
    );

    const refreshToken = await issueRefreshToken(c, ur.rows[0].id);

    await c.query('COMMIT');

    const token = issueAccessToken(ur.rows[0]);

    res.status(201).json({
      success: true,
      data: {
        customer: cr.rows[0],
        user: {
          id: ur.rows[0].id,
          email: ur.rows[0].email,
          role: ur.rows[0].role
        },
        token,
        refreshToken
      }
    });
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

// LOGIN
router.post('/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const r = await pool.query(
      'SELECT id,customer_id,email,password_hash,role,mfa_enabled,mfa_code_hash,mfa_code_expires_at FROM app_users WHERE email=$1',
      [email]
    );

    if (
      !r.rowCount ||
      !(await bcrypt.compare(password, r.rows[0].password_hash))
    ) {
      return fail(res, 401, 'Invalid email or password');
    }

    const u = r.rows[0];

    // Do not allow MFA login without a real delivery provider.
    if (isProduction && u.mfa_enabled) {
      return fail(
        res,
        503,
        'MFA delivery is not configured for production'
      );
    }

    if (u.mfa_enabled) {
      const code = String(req.body.mfa_code || '');

      if (!code) {
        const challenge = String(
          crypto.randomInt(0, 1000000)
        ).padStart(6, '0');

        await pool.query(
          'UPDATE app_users SET mfa_code_hash=$1,mfa_code_expires_at=NOW()+INTERVAL \'10 minutes\' WHERE id=$2',
          [sha256(challenge), u.id]
        );

        return res.json({
          success: true,
          data: {
            mfaRequired: true,
            demo_code: challenge,
            note: 'Simulation only: enter this one-time code to finish sign-in.'
          }
        });
      }

      if (
        !u.mfa_code_hash ||
        !u.mfa_code_expires_at ||
        new Date(u.mfa_code_expires_at) < new Date() ||
        sha256(code) !== u.mfa_code_hash
      ) {
        return fail(res, 401, 'Valid MFA code required');
      }

      await pool.query(
        'UPDATE app_users SET mfa_code_hash=NULL,mfa_code_expires_at=NULL WHERE id=$1',
        [u.id]
      );
    }

    const c = await pool.connect();
    let refreshToken;

    try {
      await c.query('BEGIN');

      refreshToken = await issueRefreshToken(c, u.id);

      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }

    res.json({
      success: true,
      data: {
        token: issueAccessToken(u),
        refreshToken,
        user: {
          id: u.id,
          email: u.email,
          role: u.role
        },
        mfaRequired: false
      }
    });
  } catch (e) {
    next(e);
  }
});

// REFRESH TOKEN
router.post('/auth/refresh', async (req, res, next) => {
  const c = await pool.connect();

  try {
    const raw = String(req.body.refreshToken || '');

    if (raw.length < 40) {
      return fail(res, 401, 'Refresh token required');
    }

    const hash = sha256(raw);

    await c.query('BEGIN');

    const r = await c.query(
      'SELECT rt.*,u.id user_id,u.customer_id,u.role,u.email FROM refresh_tokens rt JOIN app_users u ON u.id=rt.user_id WHERE rt.token_hash=$1 FOR UPDATE OF rt',
      [hash]
    );

    if (
      !r.rowCount ||
      r.rows[0].revoked_at ||
      new Date(r.rows[0].expires_at) < new Date()
    ) {
      await c.query('ROLLBACK');
      return fail(res, 401, 'Refresh token expired or revoked');
    }

    const user = r.rows[0];
    const nextRaw = crypto.randomBytes(48).toString('base64url');
    const nextHash = sha256(nextRaw);

    await c.query(
      'UPDATE refresh_tokens SET revoked_at=NOW(),replaced_by_hash=$2 WHERE id=$1',
      [r.rows[0].id, nextHash]
    );

    await c.query(
      'INSERT INTO refresh_tokens(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL \'7 days\')',
      [user.user_id, nextHash]
    );

    await c.query('COMMIT');

    res.json({
      success: true,
      data: {
        token: issueAccessToken({
          id: user.user_id,
          customer_id: user.customer_id,
          role: user.role
        }),
        refreshToken: nextRaw
      }
    });
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

// LOGOUT
router.post('/auth/logout', auth, async (req: AuthedRequest, res, next) => {
  try {
    const raw = String(req.body.refreshToken || '');

    if (raw) {
      await pool.query(
        'UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1 AND token_hash=$2',
        [req.user?.id, sha256(raw)]
      );
    }

    res.json({
      success: true,
      message: 'Session revoked'
    });
  } catch (e) {
    next(e);
  }
});

// MFA SETUP
router.post('/auth/mfa/setup', auth, async (req: AuthedRequest, res, next) => {
  try {
    if (isProduction) {
      return fail(res, 503, 'MFA setup is unavailable in production');
    }

    const code = String(
      crypto.randomInt(0, 1000000)
    ).padStart(6, '0');

    await pool.query(
      'UPDATE app_users SET mfa_code_hash=$1,mfa_code_expires_at=NOW()+INTERVAL \'10 minutes\' WHERE id=$2',
      [sha256(code), req.user?.id]
    );

    res.json({
      success: true,
      data: {
        demo_code: code,
        expires_in_seconds: 600,
        note: 'Simulation only: in a real system this code is delivered through a verified channel.'
      }
    });
  } catch (e) {
    next(e);
  }
});

// MFA VERIFY
router.post('/auth/mfa/verify', auth, async (req: AuthedRequest, res, next) => {
  try {
    if (isProduction) {
      return fail(res, 503, 'MFA verification is unavailable in production');
    }

    const code = String(req.body.code || '');

    const r = await pool.query(
      'UPDATE app_users SET mfa_enabled=TRUE,mfa_code_hash=NULL,mfa_code_expires_at=NULL WHERE id=$1 AND mfa_code_hash=$2 AND mfa_code_expires_at>NOW() RETURNING id',
      [req.user?.id, sha256(code)]
    );

    if (!r.rowCount) {
      return fail(res, 400, 'Invalid or expired MFA code');
    }

    res.json({
      success: true,
      message: 'MFA enabled for this demo account'
    });
  } catch (e) {
    next(e);
  }
});

// MFA DISABLE
router.post('/auth/mfa/disable', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      'SELECT password_hash FROM app_users WHERE id=$1',
      [req.user?.id]
    );

    if (
      !r.rowCount ||
      !(await bcrypt.compare(
        String(req.body.password || ''),
        r.rows[0].password_hash
      ))
    ) {
      return fail(res, 401, 'Current password required');
    }

    await pool.query(
      'UPDATE app_users SET mfa_enabled=FALSE,mfa_code_hash=NULL,mfa_code_expires_at=NULL WHERE id=$1',
      [req.user?.id]
    );

    res.json({
      success: true,
      message: 'MFA disabled'
    });
  } catch (e) {
    next(e);
  }
});

// PASSWORD RESET REQUEST
router.post('/auth/password-reset/request', async (req, res, next) => {
  try {
    if (isProduction) {
      return fail(
        res,
        503,
        'Password reset delivery is not configured'
      );
    }

    const email = String(req.body.email || '').trim().toLowerCase();

    const r = await pool.query(
      'SELECT id FROM app_users WHERE email=$1',
      [email]
    );

    if (!r.rowCount) {
      return res.json({
        success: true,
        message: 'If the account exists, a reset code was created'
      });
    }

    const raw = crypto.randomBytes(32).toString('base64url');

    await pool.query(
      'INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL \'15 minutes\')',
      [r.rows[0].id, sha256(raw)]
    );

    res.json({
      success: true,
      data: {
        demo_reset_token: raw,
        expires_in_seconds: 900,
        note: 'Simulation only: never return reset tokens from a production API.'
      }
    });
  } catch (e) {
    next(e);
  }
});

// PASSWORD RESET CONFIRM
router.post('/auth/password-reset/confirm', async (req, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Password reset is unavailable in production');
  }

  const c = await pool.connect();

  try {
    const raw = String(req.body.token || '');
    const password = req.body.new_password;

    if (
      raw.length < 30 ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      return fail(
        res,
        400,
        'Valid reset token and new_password (8+ characters) required'
      );
    }

    await c.query('BEGIN');

    const r = await c.query(
      'SELECT id,user_id FROM password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE',
      [sha256(raw)]
    );

    if (!r.rowCount) {
      await c.query('ROLLBACK');
      return fail(res, 400, 'Reset token invalid or expired');
    }

    const hash = await bcrypt.hash(password, 12);

    await c.query(
      'UPDATE app_users SET password_hash=$1,mfa_code_hash=NULL,mfa_code_expires_at=NULL WHERE id=$2',
      [hash, r.rows[0].user_id]
    );

    await c.query(
      'UPDATE password_reset_tokens SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL',
      [r.rows[0].user_id]
    );

    await c.query(
      'UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1',
      [r.rows[0].user_id]
    );

    await c.query('COMMIT');

    res.json({
      success: true,
      message: 'Password reset complete; sign in again'
    });
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

// CURRENT USER
router.get('/auth/me', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      'SELECT id,email,role,mfa_enabled FROM app_users WHERE id=$1',
      [req.user?.id]
    );

    if (!r.rowCount) {
      return fail(res, 404, 'User not found');
    }

    res.json({
      success: true,
      data: r.rows[0]
    });
  } catch (e) {
    next(e);
  }
});

// CREATE WALLET
router.post('/wallets', auth, async (req: AuthedRequest, res, next) => {
  const c = await pool.connect();

  try {
    if (!req.user?.customerId) {
      return fail(res, 400, 'Customer account required');
    }

    await c.query('BEGIN');

    const w = await c.query(
      "INSERT INTO wallets(customer_id,currency) VALUES($1,$2) RETURNING *",
      [
        req.user.customerId,
        (req.body.currency || 'INR').toUpperCase()
      ]
    );

    await c.query(
      "INSERT INTO ledger_accounts(wallet_id,currency,account_type) VALUES($1,$2,'CUSTOMER_WALLET'),($1,$2,'PLATFORM_CLEARING')",
      [w.rows[0].id, w.rows[0].currency]
    );

    await audit(
      c,
      req.user.id,
      'WALLET_CREATED',
      'wallet',
      w.rows[0].id
    );

    await c.query('COMMIT');

    res.status(201).json({
      success: true,
      data: {
        ...w.rows[0],
        balance: '0.00'
      }
    });
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

// DEMO CREDIT - DISABLED IN PRODUCTION
router.post('/wallets/:id/demo-credit', auth, async (req: AuthedRequest, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Demo credit is disabled in production');
  }

  const c = await pool.connect();

  try {
    const amt = money(req.body.amount);

    if (Number(amt) > 10000) {
      return fail(res, 400, 'Demo credit is capped at 10000 per request');
    }

    const key = String(req.headers['idempotency-key'] || '');

    if (!key || key.length > 120) {
      return fail(res, 400, 'Idempotency-Key header (max 120 chars) required');
    }

    const scopedKey = sha256(`${req.user?.customerId}:${key}`);

    await c.query('BEGIN');

    await c.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [scopedKey]
    );

    const w = await c.query(
      "SELECT * FROM wallets WHERE id=$1 AND customer_id=$2 AND status='ACTIVE' FOR UPDATE",
      [req.params.id, req.user?.customerId]
    );

    if (!w.rowCount) {
      await c.query('ROLLBACK');
      return fail(res, 404, 'Active wallet not found');
    }

    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify({
        wallet_id: req.params.id,
        amount: amt
      }))
      .digest('hex');

    const old = await c.query(
      'SELECT request_hash,response_json FROM idempotency_keys WHERE key=$1 FOR UPDATE',
      [scopedKey]
    );

    if (old.rowCount) {
      if (old.rows[0].request_hash !== hash) {
        await c.query('ROLLBACK');
        return fail(res, 409, 'Idempotency key reused with different request');
      }

      await c.query('COMMIT');

      return res.json({
        success: true,
        replayed: true,
        data: old.rows[0].response_json
      });
    }

    const ac = await c.query(
      'SELECT id,account_type FROM ledger_accounts WHERE wallet_id=$1',
      [w.rows[0].id]
    );

    const customer = ac.rows.find(
      (x) => x.account_type === 'CUSTOMER_WALLET'
    );

    const clearing = ac.rows.find(
      (x) => x.account_type === 'PLATFORM_CLEARING'
    );

    if (!customer || !clearing) {
      throw new Error('Wallet ledger accounts missing');
    }

    const tx = await c.query(
      "INSERT INTO ledger_transactions(reference,transaction_type,status,currency) VALUES($1,'DEMO_CREDIT','PENDING',$2) RETURNING id,reference",
      [
        `DEMO-${crypto.randomUUID()}`,
        w.rows[0].currency
      ]
    );

    await c.query(
      "INSERT INTO ledger_entries(transaction_id,account_id,entry_type,amount,currency) VALUES($1,$2,'CREDIT',$3,$4),($1,$5,'DEBIT',$3,$4)",
      [
        tx.rows[0].id,
        customer.id,
        amt,
        w.rows[0].currency,
        clearing.id
      ]
    );

    await c.query(
      "UPDATE ledger_transactions SET status='POSTED' WHERE id=$1",
      [tx.rows[0].id]
    );

    const response = {
      transaction_id: tx.rows[0].id,
      reference: tx.rows[0].reference,
      amount: amt,
      currency: w.rows[0].currency,
      status: 'POSTED',
      simulation: true
    };

    await c.query(
      'INSERT INTO idempotency_keys(key,request_hash,response_json) VALUES($1,$2,$3)',
      [scopedKey, hash, JSON.stringify(response)]
    );

    await audit(
      c,
      req.user?.id,
      'DEMO_CREDIT_POSTED',
      'ledger_transaction',
      tx.rows[0].id,
      {
        amount: amt,
        currency: w.rows[0].currency
      }
    );

    await c.query('COMMIT');

    res.status(201).json({
      success: true,
      data: response
    });
  } catch (e) {
    await c.query('ROLLBACK');

    if (e instanceof Error && e.message.startsWith('Amount')) {
      return fail(res, 400, e.message);
    }

    next(e);
  } finally {
    c.release();
  }
});

// GET WALLETS
router.get('/wallets', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      `SELECT w.*, COALESCE(SUM(CASE WHEN e.entry_type='CREDIT' THEN e.amount ELSE -e.amount END),0)::text balance
       FROM wallets w
       LEFT JOIN ledger_accounts a ON a.wallet_id=w.id AND a.account_type='CUSTOMER_WALLET'
       LEFT JOIN ledger_entries e ON e.account_id=a.id
       WHERE w.customer_id=$1
       GROUP BY w.id
       ORDER BY w.created_at DESC`,
      [req.user?.customerId]
    );

    res.json({
      success: true,
      data: r.rows
    });
  } catch (e) {
    next(e);
  }
});

// WALLET STATEMENT
router.get('/wallets/:id/statement', auth, async (req: AuthedRequest, res, next) => {
  try {
    const w = await pool.query(
      'SELECT id FROM wallets WHERE id=$1 AND customer_id=$2',
      [req.params.id, req.user?.customerId]
    );

    if (!w.rowCount) {
      return fail(res, 404, 'Wallet not found');
    }

    const r = await pool.query(
      `SELECT t.id transaction_id,t.reference,t.transaction_type,t.status,t.created_at,e.entry_type,e.amount::text,e.currency
       FROM ledger_accounts a
       JOIN ledger_entries e ON e.account_id=a.id
       JOIN ledger_transactions t ON t.id=e.transaction_id
       WHERE a.wallet_id=$1 AND a.account_type='CUSTOMER_WALLET'
       ORDER BY t.created_at DESC`,
      [req.params.id]
    );

    res.json({
      success: true,
      data: r.rows
    });
  } catch (e) {
    next(e);
  }
});

// BENEFICIARIES
router.post('/beneficiaries', auth, async (req: AuthedRequest, res, next) => {
  try {
    const {
      display_name,
      account_reference,
      currency = 'INR'
    } = req.body;

    if (!display_name || !account_reference) {
      return fail(res, 400, 'display_name and account_reference required');
    }

    const r = await pool.query(
      'INSERT INTO beneficiaries(customer_id,display_name,account_reference,currency) VALUES($1,$2,$3,$4) RETURNING *',
      [
        req.user?.customerId,
        display_name,
        account_reference,
        currency
      ]
    );

    res.status(201).json({
      success: true,
      data: r.rows[0]
    });
  } catch (e) {
    next(e);
  }
});

router.get('/beneficiaries', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      'SELECT * FROM beneficiaries WHERE customer_id=$1 ORDER BY created_at DESC',
      [req.user?.customerId]
    );

    res.json({
      success: true,
      data: r.rows
    });
  } catch (e) {
    next(e);
  }
});

router.delete('/beneficiaries/:id', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      'DELETE FROM beneficiaries WHERE id=$1 AND customer_id=$2 RETURNING id',
      [req.params.id, req.user?.customerId]
    );

    if (!r.rowCount) {
      return fail(res, 404, 'Beneficiary not found');
    }

    res.json({
      success: true,
      message: 'Beneficiary deleted'
    });
  } catch (e) {
    next(e);
  }
});

router.patch('/beneficiaries/:id', auth, async (req: AuthedRequest, res, next) => {
  try {
    const {
      display_name,
      account_reference
    } = req.body;

    const r = await pool.query(
      'UPDATE beneficiaries SET display_name=COALESCE($1,display_name),account_reference=COALESCE($2,account_reference) WHERE id=$3 AND customer_id=$4 RETURNING *',
      [
        display_name,
        account_reference,
        req.params.id,
        req.user?.customerId
      ]
    );

    if (!r.rowCount) {
      return fail(res, 404, 'Beneficiary not found');
    }

    res.json({
      success: true,
      data: r.rows[0]
    });
  } catch (e) {
    next(e);
  }
});

// SIMULATED TRANSFERS - DISABLED IN PRODUCTION
router.post('/transfers', auth, async (req: AuthedRequest, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Simulated transfers are disabled in production');
  }

  const c = await pool.connect();

  try {
    const {
      from_wallet_id,
      to_wallet_id,
      amount,
      description = 'Wallet transfer'
    } = req.body;

    const amt = money(amount);
    const key = String(req.headers['idempotency-key'] || '');

    if (!key || key.length > 120) {
      return fail(res, 400, 'Idempotency-Key header (max 120 chars) required');
    }

    const scopedKey = sha256(`${req.user?.customerId}:${key}`);

    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify({
        from_wallet_id,
        to_wallet_id,
        amount: amt,
        description
      }))
      .digest('hex');

    await c.query('BEGIN');

    await c.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [scopedKey]
    );

    const prior = await c.query(
      'SELECT request_hash,response_json FROM idempotency_keys WHERE key=$1 FOR UPDATE',
      [scopedKey]
    );

    if (prior.rowCount) {
      if (prior.rows[0].request_hash !== hash) {
        await c.query('ROLLBACK');
        return fail(res, 409, 'Idempotency key reused with different request');
      }

      await c.query('COMMIT');

      return res.json({
        success: true,
        replayed: true,
        data: prior.rows[0].response_json
      });
    }

    const wallets = await c.query(
      "SELECT * FROM wallets WHERE id=ANY($1::uuid[]) AND status='ACTIVE' ORDER BY id FOR UPDATE",
      [[from_wallet_id, to_wallet_id]]
    );

    if (wallets.rowCount !== 2) {
      await c.query('ROLLBACK');
      return fail(res, 404, 'Both active wallets must exist');
    }

    const from = wallets.rows.find(
      (x) => x.id === from_wallet_id
    );

    const to = wallets.rows.find(
      (x) => x.id === to_wallet_id
    );

    if (from.customer_id !== req.user?.customerId) {
      await c.query('ROLLBACK');
      return fail(res, 403, 'You do not own the source wallet');
    }

    if (
      from.id === to.id ||
      from.currency !== to.currency
    ) {
      await c.query('ROLLBACK');
      return fail(
        res,
        400,
        'Source and destination must be different wallets with same currency'
      );
    }

    const funds = await c.query(
      `SELECT COALESCE(SUM(CASE WHEN e.entry_type='CREDIT' THEN e.amount ELSE -e.amount END),0) >= $2::numeric AS sufficient
       FROM ledger_entries e
       JOIN ledger_accounts a ON a.id=e.account_id
       WHERE a.wallet_id=$1 AND a.account_type='CUSTOMER_WALLET'`,
      [from_wallet_id, amt]
    );

    if (!funds.rows[0].sufficient) {
      await c.query('ROLLBACK');
      return fail(res, 409, 'Insufficient wallet balance');
    }

    const accounts = await c.query(
      "SELECT id,wallet_id,account_type FROM ledger_accounts WHERE wallet_id=ANY($1::uuid[]) AND account_type='CUSTOMER_WALLET'",
      [[from_wallet_id, to_wallet_id]]
    );

    const fa = accounts.rows.find(
      (x) => x.wallet_id === from_wallet_id
    );

    const ta = accounts.rows.find(
      (x) => x.wallet_id === to_wallet_id
    );

    const tx = await c.query(
      "INSERT INTO ledger_transactions(reference,transaction_type,status,currency) VALUES($1,'TRANSFER','PENDING',$2) RETURNING id,reference",
      [
        `TR-${crypto.randomUUID()}`,
        from.currency
      ]
    );

    await c.query(
      "INSERT INTO ledger_entries(transaction_id,account_id,entry_type,amount,currency) VALUES($1,$2,'DEBIT',$3,$4),($1,$5,'CREDIT',$3,$4)",
      [
        tx.rows[0].id,
        fa.id,
        amt,
        from.currency,
        ta.id
      ]
    );

    await c.query(
      "UPDATE ledger_transactions SET status='POSTED' WHERE id=$1",
      [tx.rows[0].id]
    );

    const response = {
      transaction_id: tx.rows[0].id,
      reference: tx.rows[0].reference,
      amount: amt,
      currency: from.currency,
      status: 'POSTED',
      description
    };

    await c.query(
      'INSERT INTO idempotency_keys(key,request_hash,response_json) VALUES($1,$2,$3)',
      [
        scopedKey,
        hash,
        JSON.stringify(response)
      ]
    );

    await audit(
      c,
      req.user?.id,
      'TRANSFER_POSTED',
      'ledger_transaction',
      tx.rows[0].id,
      {
        amount: amt,
        currency: from.currency
      }
    );

    await c.query('COMMIT');

    res.status(201).json({
      success: true,
      data: response
    });
  } catch (e) {
    await c.query('ROLLBACK');

    if (e instanceof Error && e.message.startsWith('Amount')) {
      return fail(res, 400, e.message);
    }

    next(e);
  } finally {
    c.release();
  }
});

// TRANSACTIONS
router.get('/transactions', auth, async (req: AuthedRequest, res, next) => {
  try {
    const r = await pool.query(
      `SELECT DISTINCT t.*
       FROM ledger_transactions t
       JOIN ledger_entries e ON e.transaction_id=t.id
       JOIN ledger_accounts a ON a.id=e.account_id
       JOIN wallets w ON w.id=a.wallet_id
       WHERE w.customer_id=$1
       ORDER BY t.created_at DESC
       LIMIT 100`,
      [req.user?.customerId]
    );

    res.json({
      success: true,
      data: r.rows
    });
  } catch (e) {
    next(e);
  }
});

// TRANSACTION REVERSAL - DISABLED IN PRODUCTION
router.post('/transactions/:id/reverse', auth, async (req: AuthedRequest, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Simulated transaction reversals are disabled in production');
  }

  const c = await pool.connect();

  try {
    await c.query('BEGIN');

    const tx = await c.query(
      "SELECT t.* FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id JOIN ledger_accounts a ON a.id=e.account_id JOIN wallets w ON w.id=a.wallet_id WHERE t.id=$1 AND w.customer_id=$2 LIMIT 1 FOR UPDATE OF t",
      [
        String(req.params.id),
        req.user?.customerId
      ]
    );

    if (!tx.rowCount) {
      await c.query('ROLLBACK');
      return fail(res, 404, 'Transaction not found');
    }

    if (tx.rows[0].status !== 'POSTED') {
      await c.query('ROLLBACK');
      return fail(res, 409, 'Only posted transactions can be reversed');
    }

    const exists = await c.query(
      'SELECT id FROM ledger_transactions WHERE reference=$1',
      [`REV-${req.params.id}`]
    );

    if (exists.rowCount) {
      await c.query('ROLLBACK');
      return fail(res, 409, 'Already reversed');
    }

    const entries = await c.query(
      'SELECT account_id,entry_type,amount,currency FROM ledger_entries WHERE transaction_id=$1',
      [String(req.params.id)]
    );

    const rev = await c.query(
      "INSERT INTO ledger_transactions(reference,transaction_type,status,currency) VALUES($1,'REVERSAL','PENDING',$2) RETURNING id",
      [
        `REV-${String(req.params.id)}`,
        tx.rows[0].currency
      ]
    );

    for (const e of entries.rows) {
      await c.query(
        'INSERT INTO ledger_entries(transaction_id,account_id,entry_type,amount,currency) VALUES($1,$2,$3,$4,$5)',
        [
          rev.rows[0].id,
          e.account_id,
          e.entry_type === 'DEBIT' ? 'CREDIT' : 'DEBIT',
          e.amount,
          e.currency
        ]
      );
    }

    await c.query(
      "UPDATE ledger_transactions SET status='REVERSED' WHERE id=$1",
      [String(req.params.id)]
    );

    await c.query(
      "UPDATE ledger_transactions SET status='POSTED' WHERE id=$1",
      [rev.rows[0].id]
    );

    await audit(
      c,
      req.user?.id,
      'TRANSACTION_REVERSED',
      'ledger_transaction',
      String(req.params.id)
    );

    await c.query('COMMIT');

    res.json({
      success: true,
      data: {
        reversal_id: rev.rows[0].id,
        status: 'REVERSED'
      }
    });
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

// PAYMENT INTENTS - DISABLED IN PRODUCTION
router.post('/payment-intents', auth, async (req: AuthedRequest, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Demo payment intents are disabled in production');
  }

  try {
    const amt = money(req.body.amount);

    const key = String(
      req.headers['idempotency-key'] || crypto.randomUUID()
    );

    const r = await pool.query(
      'INSERT INTO payment_intents(customer_id,amount,currency,idempotency_key) VALUES($1,$2,$3,$4) ON CONFLICT(idempotency_key) DO NOTHING RETURNING *',
      [
        req.user?.customerId,
        amt,
        (req.body.currency || 'INR').toUpperCase(),
        key
      ]
    );

    if (!r.rowCount) {
      return fail(res, 409, 'Payment intent already exists for this idempotency key');
    }

    res.status(201).json({
      success: true,
      data: r.rows[0]
    });
  } catch (e) {
    next(e);
  }
});

// DEMO WEBHOOK - DISABLED IN PRODUCTION
router.post('/webhooks/demo', async (req, res, next) => {
  if (isProduction) {
    return fail(res, 503, 'Demo webhooks are disabled in production');
  }

  try {
    const secretKey = process.env.WEBHOOK_SECRET;

    if (!secretKey || secretKey.length < 32) {
      return fail(res, 503, 'Webhook signing secret is not configured');
    }

    const supplied = String(
      req.headers['x-demo-signature'] || ''
    );

    const expected = crypto
      .createHmac('sha256', secretKey)
      .update(JSON.stringify(req.body))
      .digest('hex');

    const valid =
      supplied.length === expected.length &&
      crypto.timingSafeEqual(
        Buffer.from(supplied),
        Buffer.from(expected)
      );

    if (!valid) {
      return fail(res, 401, 'Webhook signature invalid');
    }

    const {
      event_id,
      event_type
    } = req.body;

    if (!event_id || !event_type) {
      return fail(res, 400, 'event_id and event_type required');
    }

    const r = await pool.query(
      'INSERT INTO webhook_events(provider_event_id,event_type,payload,signature_valid,processed_at) VALUES($1,$2,$3,true,NOW()) ON CONFLICT(provider_event_id) DO NOTHING RETURNING id',
      [
        event_id,
        event_type,
        JSON.stringify(req.body)
      ]
    );

    res.status(r.rowCount ? 202 : 200).json({
      success: true,
      duplicate: !r.rowCount,
      message: r.rowCount
        ? 'Webhook accepted'
        : 'Duplicate event ignored'
    });
  } catch (e) {
    next(e);
  }
});

// DASHBOARD
router.get('/dashboard', auth, async (req: AuthedRequest, res, next) => {
  try {
    const [w, t, b] = await Promise.all([
      pool.query(
        "SELECT COUNT(*)::int count,COALESCE(SUM((SELECT COALESCE(SUM(CASE WHEN e.entry_type='CREDIT' THEN e.amount ELSE -e.amount END),0) FROM ledger_accounts a LEFT JOIN ledger_entries e ON e.account_id=a.id WHERE a.wallet_id=w.id AND a.account_type='CUSTOMER_WALLET')),0)::text total_balance FROM wallets w WHERE customer_id=$1",
        [req.user?.customerId]
      ),

      pool.query(
        `SELECT COUNT(DISTINCT t.id)::int count
         FROM ledger_transactions t
         JOIN ledger_entries e ON e.transaction_id=t.id
         JOIN ledger_accounts a ON a.id=e.account_id
         JOIN wallets w ON w.id=a.wallet_id
         WHERE w.customer_id=$1`,
        [req.user?.customerId]
      ),

      pool.query(
        'SELECT COUNT(*)::int count FROM beneficiaries WHERE customer_id=$1',
        [req.user?.customerId]
      )
    ]);

    res.json({
      success: true,
      data: {
        wallets: w.rows[0],
        transactions: t.rows[0].count,
        beneficiaries: b.rows[0].count
      }
    });
  } catch (e) {
    next(e);
  }
});

// ADMIN AUDIT
router.get('/admin/audit', auth, admin, async (_req, res, next) => {
  try {
    const r = await pool.query(
      'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200'
    );

    res.json({
      success: true,
      data: r.rows
    });
  } catch (e) {
    next(e);
  }
});

// ADMIN PROMOTE
router.post('/admin/users/:id/promote', auth, admin, async (req, res, next) => {
  try {
    const r = await pool.query(
      "UPDATE app_users SET role='ADMIN' WHERE id=$1 RETURNING id,email,role",
      [req.params.id]
    );

    if (!r.rowCount) {
      return fail(res, 404, 'User not found');
    }

    res.json({
      success: true,
      data: r.rows[0]
    });
  } catch (e) {
    next(e);
  }
});

export default router;
