
import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Wallet,
  ArrowLeftRight,
  Users,
  LogOut,
  RefreshCw,
  PlusCircle,
  ShieldCheck,
  Copy,
  Send,
  CreditCard
} from 'lucide-react';
import './style.css';

const API =
  import.meta.env.VITE_API_URL ||
  'http://localhost:5000/api/v1';

let refreshInFlight = null;

function App() {
  const [token, setToken] = useState(
    localStorage.getItem('fc_token') || ''
  );

  const [refreshToken, setRefreshToken] = useState(
    localStorage.getItem('fc_refresh') || ''
  );

  const [me, setMe] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [transactions, setTransactions] = useState([]);

  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [section, setSection] = useState('overview');
  const transferIdempotency = useRef(null);

  function saveSession(access, refresh) {
    localStorage.setItem('fc_token', access);
    localStorage.setItem('fc_refresh', refresh);

    setToken(access);
    setRefreshToken(refresh);
  }

  function clearSession() {
    localStorage.removeItem('fc_token');
    localStorage.removeItem('fc_refresh');

    setToken('');
    setRefreshToken('');
    setMe(null);
    setDashboard(null);
    setWallets([]);
    setBeneficiaries([]);
    setTransactions([]);
    setMfaCode('');
    setResetToken('');
    setSection('overview');
  }

  async function request(path, options = {}, retry = true) {
    const currentAccess =
      localStorage.getItem('fc_token') || token;

    const headers = {
      'Content-Type': 'application/json',
      ...(currentAccess
        ? { Authorization: `Bearer ${currentAccess}` }
        : {}),
      ...(options.headers || {})
    };

    const response = await fetch(API + path, {
      ...options,
      headers
    });

    const result = await response.json().catch(() => ({}));

    const publicAuthPaths = [
      '/auth/login',
      '/auth/register',
      '/auth/refresh',
      '/auth/password-reset/request',
      '/auth/password-reset/confirm'
    ];

    const currentRefresh =
      localStorage.getItem('fc_refresh') || refreshToken;

    if (
      response.status === 401 &&
      retry &&
      currentRefresh &&
      !publicAuthPaths.includes(path)
    ) {
      if (!refreshInFlight) {
        refreshInFlight = fetch(API + '/auth/refresh', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            refreshToken: currentRefresh
          })
        })
          .then(async rotated => ({
            ok: rotated.ok,
            data: await rotated.json().catch(() => ({}))
          }))
          .finally(() => {
            refreshInFlight = null;
          });
      }

      const rotated = await refreshInFlight;

      if (
        rotated.ok &&
        rotated.data?.data?.token &&
        rotated.data?.data?.refreshToken
      ) {
        saveSession(
          rotated.data.data.token,
          rotated.data.data.refreshToken
        );

        return request(path, options, false);
      }

      clearSession();
      throw new Error('Session expired. Please sign in again.');
    }

    if (!response.ok) {
      throw new Error(
        result.message || `Request failed (${response.status})`
      );
    }

    return result.data;
  }

  async function load() {
    const activeToken = localStorage.getItem('fc_token') || token;

    if (!activeToken) return;

    try {
      const [
        dashboardData,
        walletData,
        beneficiaryData,
        transactionData,
        profileData
      ] = await Promise.all([
        request('/dashboard'),
        request('/wallets'),
        request('/beneficiaries'),
        request('/transactions'),
        request('/auth/me')
      ]);

      setDashboard(dashboardData);
      setWallets(Array.isArray(walletData) ? walletData : []);
      setBeneficiaries(
        Array.isArray(beneficiaryData) ? beneficiaryData : []
      );
      setTransactions(
        Array.isArray(transactionData) ? transactionData : []
      );
      setMe(profileData);
    } catch (error) {
      setMessage(error.message);
    }
  }

  useEffect(() => {
    if (token) {
      load();
    }
  }, [token]);

  function logout() {
    const currentToken =
      localStorage.getItem('fc_token') || token;

    const currentRefresh =
      localStorage.getItem('fc_refresh') || refreshToken;

    if (currentToken) {
      fetch(API + '/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`
        },
        body: JSON.stringify({
          refreshToken: currentRefresh
        })
      }).catch(() => {});
    }

    clearSession();
    setMessage('Signed out successfully.');
  }

  async function authSubmit(event, mode) {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      const form = event.currentTarget;

      const payload =
        mode === 'register'
          ? {
              full_name: form.full_name.value,
              email: form.email.value,
              password: form.password.value
            }
          : {
              email: form.email.value,
              password: form.password.value,
              ...(mfaCode ? { mfa_code: mfaCode } : {})
            };

      const data = await request(
        '/auth/' + mode,
        {
          method: 'POST',
          body: JSON.stringify(payload)
        },
        false
      );

      if (data.mfaRequired) {
        setMfaCode(data.demo_code || '');
        setMessage(
          `MFA demo code: ${data.demo_code}. Enter it in the MFA field and sign in again.`
        );
        return;
      }

      saveSession(data.token, data.refreshToken);

      setMfaCode('');
      setMessage(
        mode === 'register'
          ? 'Demo account created.'
          : 'Signed in successfully.'
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function createWallet() {
    if (busy) return;

    if (wallets.some(wallet => wallet.currency === 'INR')) {
      setMessage('Your INR wallet already exists.');
      setSection('wallets');
      return;
    }

    setBusy(true);

    try {
      await request('/wallets', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'INR'
        })
      });

      setMessage('INR wallet created successfully.');
      await load();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  
async function formAction(
  event,
  path,
  success,
  headers = {}
) {
  event.preventDefault();

  if (busy) return;

  setBusy(true);

  try {
    const form = event.currentTarget;

    const payload = Object.fromEntries(
      new FormData(form).entries()
    );

    const requestHeaders = { ...headers };

    if (path === '/transfers') {
      const fingerprint = JSON.stringify(payload);

      if (
        !transferIdempotency.current ||
        transferIdempotency.current.fingerprint !== fingerprint
      ) {
        transferIdempotency.current = {
          key: crypto.randomUUID(),
          fingerprint
        };
      }

      requestHeaders['Idempotency-Key'] =
        transferIdempotency.current.key;
    }

    await request(path, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(payload)
    });

    if (path === '/transfers') {
      transferIdempotency.current = null;
    }

    form.reset();
    setMessage(success);

    await load();
  } catch (error) {
    setMessage(error.message);
  } finally {
    setBusy(false);
  }
}


  async function deleteBeneficiary(id) {
    if (busy) return;

    setBusy(true);

    try {
      await request('/beneficiaries/' + id, {
        method: 'DELETE'
      });

      setMessage('Beneficiary removed.');
      await load();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function startMfa() {
    try {
      const data = await request('/auth/mfa/setup', {
        method: 'POST',
        body: '{}'
      });

      setMessage(
        `MFA setup demo code: ${data.demo_code}. Enter it below and click Verify MFA.`
      );

      setMfaCode(data.demo_code || '');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function verifyMfa() {
    try {
      await request('/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({
          code: mfaCode
        })
      });

      setMessage(
        'MFA enabled. Next sign-in will require a one-time code.'
      );

      setMfaCode('');
      await load();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function requestReset(event) {
    event.preventDefault();

    try {
      const data = await request(
        '/auth/password-reset/request',
        {
          method: 'POST',
          body: JSON.stringify({
            email: event.currentTarget.email.value
          })
        },
        false
      );

      setResetToken(data.demo_reset_token || '');

      setMessage(
        data.demo_reset_token
          ? 'Demo reset token generated. Use the form below.'
          : data.message
      );
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function confirmReset(event) {
    event.preventDefault();

    try {
      const form = event.currentTarget;

      await request(
        '/auth/password-reset/confirm',
        {
          method: 'POST',
          body: JSON.stringify({
            token: form.token.value,
            new_password: form.new_password.value
          })
        },
        false
      );

      setMessage(
        'Password changed. Sign in using your new password.'
      );

      setResetToken('');
    } catch (error) {
      setMessage(error.message);
    }
  }

  const money = value =>
    Number(value || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const hasINRWallet = wallets.some(
    wallet => wallet.currency === 'INR'
  );

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">F</div>
          <div>
            <b>FinCore</b>
            <small>WALLET PLATFORM</small>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        {[
          ['overview', Wallet, 'Overview'],
          ['wallets', CreditCard, 'Wallets'],
          ['transfers', ArrowLeftRight, 'Transfers'],
          ['beneficiaries', Users, 'Beneficiaries'],
          ['security', ShieldCheck, 'Security']
        ].map(([key, Icon, label]) => (
          <button
            key={key}
            className={`nav-item ${
              section === key ? 'selected' : ''
            }`}
            onClick={() => setSection(key)}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}

        <div className="sidebar-bottom">
          <span className="live-dot" /> SIMULATION MODE
          <br />
          <small>No real funds or banking connections</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">
              FINCORE / {section.toUpperCase()}
            </div>

            <h1>
              {section === 'overview'
                ? 'Dashboard'
                : section[0].toUpperCase() + section.slice(1)}
            </h1>
          </div>

          <div className="top-actions">
            {token && (
              <>
                <span className="user-chip">
                  {me?.email || 'Demo user'}
                </span>

                <button
                  className="icon-button"
                  onClick={load}
                  title="Refresh"
                >
                  <RefreshCw size={17} />
                </button>

                <button
                  className="button secondary"
                  onClick={logout}
                >
                  <LogOut size={16} />
                  Sign out
                </button>
              </>
            )}
          </div>
        </header>

        {message && (
          <div className="notice" role="status">
            {message}

            <button onClick={() => setMessage('')}>
              ×
            </button>
          </div>
        )}

        {!token ? (
          <div className="auth-area">
            <section className="welcome">
              <div className="eyebrow">
                A SAFER WAY TO LEARN FINTECH
              </div>

              <h2>
                Move money.
                <br />
                <span>Understand every entry.</span>
              </h2>

              <p>
                Explore wallets, double-entry transfers and
                account security in a local-only simulation.
              </p>

              <div className="feature-pills">
                <span>Double-entry ledger</span>
                <span>Idempotent transfers</span>
                <span>Audit trail</span>
              </div>
            </section>

            <div className="auth-stack">
              <form
                className="panel form-panel"
                onSubmit={event => authSubmit(event, 'login')}
              >
                <h2>Welcome back</h2>
                <p>Sign in to your local demo account.</p>

                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    placeholder="demo@example.com"
                    required
                  />
                </label>

                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    placeholder="Password"
                    required
                  />
                </label>

                <label>
                  MFA code <span className="optional">(if enabled)</span>
                  <input
                    value={mfaCode}
                    onChange={event =>
                      setMfaCode(event.target.value)
                    }
                    inputMode="numeric"
                    placeholder="6-digit code"
                  />
                </label>

                <button
                  className="button primary full"
                  disabled={busy}
                >
                  Sign in
                </button>
              </form>

              <form
                className="panel form-panel"
                onSubmit={event => authSubmit(event, 'register')}
              >
                <h2>Create demo account</h2>
                <p>Use synthetic information only.</p>

                <label>
                  Full name
                  <input
                    name="full_name"
                    placeholder="Demo User"
                    required
                  />
                </label>

                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    placeholder="demo@example.com"
                    required
                  />
                </label>

                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    minLength="8"
                    placeholder="At least 8 characters"
                    required
                  />
                </label>

                <button
                  className="button secondary full"
                  disabled={busy}
                >
                  Create account
                </button>
              </form>

              <section className="panel reset-panel">
                <h3>Password reset simulation</h3>

                <form onSubmit={requestReset}>
                  <input
                    name="email"
                    type="email"
                    placeholder="Account email"
                    required
                  />

                  <button className="button secondary">
                    Get demo reset token
                  </button>
                </form>

                {resetToken && (
                  <form onSubmit={confirmReset}>
                    <input
                      name="token"
                      defaultValue={resetToken}
                      placeholder="Reset token"
                      required
                    />

                    <input
                      name="new_password"
                      type="password"
                      minLength="8"
                      placeholder="New password"
                      required
                    />

                    <button className="button primary">
                      Reset password
                    </button>
                  </form>
                )}
              </section>
            </div>
          </div>
        ) : (
          <>
            {section === 'overview' && (
              <>
                <section className="metric-grid">
                  <article className="metric-card balance-card">
                    <span>Total wallet balance</span>
                    <strong>
                      ₹{money(
                        dashboard?.wallets?.total_balance
                      )}
                    </strong>
                    <small>Across your demo wallets</small>
                  </article>

                  <article className="metric-card">
                    <span>Wallets</span>
                    <strong>
                      {dashboard?.wallets?.count ?? 0}
                    </strong>
                    <small>Active accounts</small>
                  </article>

                  <article className="metric-card">
                    <span>Transactions</span>
                    <strong>
                      {dashboard?.transactions ?? 0}
                    </strong>
                    <small>Ledger activity</small>
                  </article>

                  <article className="metric-card">
                    <span>Beneficiaries</span>
                    <strong>
                      {dashboard?.beneficiaries ?? 0}
                    </strong>
                    <small>Saved recipients</small>
                  </article>
                </section>

                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Your wallets</h2>
                      <p>
                        Balances are calculated from ledger entries.
                      </p>
                    </div>

                    <button
                      className="button primary"
                      onClick={createWallet}
                      disabled={busy || hasINRWallet}
                      title={
                        hasINRWallet
                          ? 'Your INR wallet already exists'
                          : 'Create INR wallet'
                      }
                    >
                      <PlusCircle size={16} />
                      {hasINRWallet
                        ? 'INR wallet exists'
                        : 'New wallet'}
                    </button>
                  </div>

                  <WalletList wallets={wallets} money={money} />
                </section>

                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Recent transactions</h2>
                      <p>
                        Latest posted activity across your wallets.
                      </p>
                    </div>
                  </div>

                  <TransactionTable
                    transactions={transactions}
                  />
                </section>
              </>
            )}

            {section === 'wallets' && (
              <>
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Wallet accounts</h2>
                      <p>
                        Create an INR demo wallet and add capped
                        synthetic test funds.
                      </p>
                    </div>

                    <button
                      className="button primary"
                      onClick={createWallet}
                      disabled={busy || hasINRWallet}
                    >
                      <PlusCircle size={16} />
                      {hasINRWallet
                        ? 'INR wallet exists'
                        : 'New wallet'}
                    </button>
                  </div>

                  <WalletList wallets={wallets} money={money} />
                </section>

                <section className="panel">
                  <h2>Add demo funds</h2>

                  <p className="muted">
                    Simulation only. Maximum ₹10,000 per request;
                    every credit creates balanced ledger entries.
                  </p>

                  <form
                    className="inline-form"
                    onSubmit={event => {
                      const wallet =
                        event.currentTarget.wallet_id.value;

                      formAction(
                        event,
                        `/wallets/${wallet}/demo-credit`,
                        'Demo funds credited.',
                        
                      );
                    }}
                  >
                    <select
                      name="wallet_id"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        Select wallet
                      </option>

                      {wallets.map(wallet => (
                        <option
                          value={wallet.id}
                          key={wallet.id}
                        >
                          {wallet.currency} · {wallet.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>

                    <input
                      name="amount"
                      type="number"
                      min="0.01"
                      max="10000"
                      step="0.01"
                      placeholder="Amount (INR)"
                      required
                    />

                    <button
                      className="button primary"
                      disabled={busy || wallets.length === 0}
                    >
                      Add funds
                    </button>
                  </form>
                </section>
              </>
            )}

            {section === 'transfers' && (
              <>
                <section className="panel">
                  <h2>Send a wallet transfer</h2>

                  <p className="muted">
                    Transfer to another demo user's wallet ID.
                    Source and destination must be active and use
                    the same currency.
                  </p>

                  <form
                    className="form-grid"
                    onSubmit={event =>
                      formAction(
                        event,
                        '/transfers',
                        'Transfer posted successfully.',
                        {
                          'Idempotency-Key': crypto.randomUUID()
                        }
                      )
                    }
                  >
                    <label>
                      From wallet

                      <select
                        name="from_wallet_id"
                        required
                        defaultValue=""
                      >
                        <option value="" disabled>
                          Choose your wallet
                        </option>

                        {wallets.map(wallet => (
                          <option
                            key={wallet.id}
                            value={wallet.id}
                          >
                            {wallet.currency} · ₹
                            {money(wallet.balance)} ·
                            {wallet.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Destination wallet ID

                      <input
                        name="to_wallet_id"
                        placeholder="Paste recipient wallet UUID"
                        required
                      />
                    </label>

                    <label>
                      Amount

                      <input
                        name="amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        placeholder="0.00"
                        required
                      />
                    </label>

                    <label>
                      Description

                      <input
                        name="description"
                        placeholder="Demo transfer"
                      />
                    </label>

                    <button
                      className="button primary"
                      disabled={busy || wallets.length === 0}
                    >
                      <Send size={16} />
                      Review & send
                    </button>
                  </form>
                </section>

                <section className="panel">
                  <h2>Transfer history</h2>

                  <TransactionTable
                    transactions={transactions}
                  />
                </section>
              </>
            )}

            {section === 'beneficiaries' && (
              <>
                <section className="panel">
                  <h2>Add beneficiary</h2>

                  <p className="muted">
                    Save a synthetic recipient reference for your
                    demo records.
                  </p>

                  <form
                    className="form-grid"
                    onSubmit={event =>
                      formAction(
                        event,
                        '/beneficiaries',
                        'Beneficiary saved.'
                      )
                    }
                  >
                    <label>
                      Display name

                      <input
                        name="display_name"
                        placeholder="Recipient name"
                        required
                      />
                    </label>

                    <label>
                      Account reference

                      <input
                        name="account_reference"
                        placeholder="DEMO-ACCOUNT-001"
                        required
                      />
                    </label>

                    <label>
                      Currency

                      <select name="currency">
                        <option>INR</option>
                        <option>USD</option>
                        <option>EUR</option>
                      </select>
                    </label>

                    <button
                      className="button primary"
                      disabled={busy}
                    >
                      Save beneficiary
                    </button>
                  </form>
                </section>

                <section className="panel">
                  <h2>Saved beneficiaries</h2>

                  {beneficiaries.length ? (
                    <div className="beneficiary-list">
                      {beneficiaries.map(beneficiary => (
                        <div
                          className="beneficiary-row"
                          key={beneficiary.id}
                        >
                          <div className="avatar">
                            {beneficiary.display_name?.[0]
                              ?.toUpperCase() || 'B'}
                          </div>

                          <div className="grow">
                            <b>{beneficiary.display_name}</b>
                            <small>
                              {beneficiary.account_reference} ·
                              {beneficiary.currency}
                            </small>
                          </div>

                          <button
                            className="button danger"
                            onClick={() =>
                              deleteBeneficiary(beneficiary.id)
                            }
                            disabled={busy}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty>
                      No beneficiaries saved yet.
                    </Empty>
                  )}
                </section>
              </>
            )}

            {section === 'security' && (
              <>
                <section className="panel">
                  <div className="security-intro">
                    <ShieldCheck size={30} />

                    <div>
                      <h2>Account security</h2>

                      <p className="muted">
                        Access tokens expire after 15 minutes;
                        refresh tokens rotate and can be revoked.
                      </p>
                    </div>
                  </div>

                  <div className="security-row">
                    <div>
                      <b>Multi-factor authentication</b>

                      <small>
                        {me?.mfa_enabled
                          ? 'Enabled for this demo account'
                          : 'Not enabled'}
                      </small>
                    </div>

                    {!me?.mfa_enabled ? (
                      <button
                        className="button primary"
                        onClick={startMfa}
                      >
                        Set up MFA
                      </button>
                    ) : (
                      <span className="secure-label">
                        Enabled
                      </span>
                    )}
                  </div>

                  {mfaCode && (
                    <div className="inline-form">
                      <input
                        value={mfaCode}
                        onChange={event =>
                          setMfaCode(event.target.value)
                        }
                        placeholder="6-digit MFA code"
                      />

                      <button
                        className="button primary"
                        onClick={verifyMfa}
                      >
                        Verify MFA
                      </button>
                    </div>
                  )}
                </section>

                <section className="panel">
                  <h2>Session management</h2>

                  <p className="muted">
                    Signing out revokes the current refresh token.
                    Password reset revokes all refresh sessions.
                  </p>

                  <button
                    className="button secondary"
                    onClick={logout}
                  >
                    <LogOut size={16} />
                    Revoke session & sign out
                  </button>
                </section>
              </>
            )}
          </>
        )}

        <footer>
          FinCore is an educational simulation. Never enter real
          banking details or use real funds.
        </footer>
      </main>
    </div>
  );
}

function WalletList({ wallets, money }) {
  return wallets.length ? (
    <div className="wallet-list">
      {wallets.map(wallet => (
        <div className="wallet-row" key={wallet.id}>
          <div className="wallet-icon">
            <Wallet size={19} />
          </div>

          <div className="wallet-info">
            <b>{wallet.currency} Wallet</b>
            <small>{wallet.id}</small>
          </div>

          <button
            className="copy-button"
            onClick={() =>
              navigator.clipboard?.writeText(wallet.id)
            }
            title="Copy wallet ID"
          >
            <Copy size={15} />
          </button>

          <strong>
            ₹{money(wallet.balance)}
          </strong>
        </div>
      ))}
    </div>
  ) : (
    <Empty>
      No wallets yet. Create your first demo wallet.
    </Empty>
  );
}

function TransactionTable({ transactions }) {
  return transactions.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Reference</th>
            <th>Type</th>
            <th>Status</th>
            <th>Date</th>
          </tr>
        </thead>

        <tbody>
          {transactions.map(transaction => (
            <tr key={transaction.id}>
              <td>{transaction.reference}</td>
              <td>{transaction.transaction_type}</td>
              <td>
                <span className="status">
                  {transaction.status}
                </span>
              </td>
              <td>
                {new Date(
                  transaction.created_at
                ).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>No transactions recorded yet.</Empty>
  );
}

function Empty({ children }) {
  return (
    <div className="empty-state">
      {children}
    </div>
  );
}

createRoot(
  document.getElementById('root')
).render(<App />);
