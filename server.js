const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { error: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);

// Database setup - PostgreSQL for production, SQLite for local development
let db;
const isProduction = process.env.NODE_ENV === 'production' || process.env.DATABASE_URL;

if (isProduction) {
  // PostgreSQL for Render.com production
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false
    }
  });
  db = pool;
  console.log('Connected to PostgreSQL database');
  initializeDatabase();
} else {
  // SQLite for local development
  const sqlite3 = require('sqlite3').verbose();
  const dbPath = process.env.DB_PATH || path.join(__dirname, 'database', 'licenses.db');
  db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
      console.error('Error connecting to SQLite database:', err.message);
    } else {
      console.log('Connected to SQLite database');
      initializeDatabase();
    }
  });
}

// Initialize database tables
async function initializeDatabase() {
  if (isProduction) {
    // PostgreSQL initialization
    try {
      // Users table
      await db.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          last_login TIMESTAMP
        )
      `);

      // Licenses table
      await db.query(`
        CREATE TABLE IF NOT EXISTS licenses (
          id SERIAL PRIMARY KEY,
          license_key TEXT UNIQUE NOT NULL,
          license_type TEXT NOT NULL,
          duration_months INTEGER,
          status TEXT DEFAULT 'active',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          expires_at TIMESTAMP,
          activated_at TIMESTAMP,
          user_email TEXT,
          device_id TEXT,
          last_validated TIMESTAMP,
          validation_count INTEGER DEFAULT 0
        )
      `);

      // License requests table
      await db.query(`
        CREATE TABLE IF NOT EXISTS license_requests (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          message TEXT,
          status TEXT DEFAULT 'pending',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          processed_at TIMESTAMP,
          assigned_license_key TEXT
        )
      `);

      // Audit log table
      await db.query(`
        CREATE TABLE IF NOT EXISTS audit_log (
          id SERIAL PRIMARY KEY,
          action TEXT NOT NULL,
          user_id INTEGER,
          license_id INTEGER,
          details TEXT,
          ip_address TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create default admin user if not exists
      const defaultAdmin = {
        username: process.env.ADMIN_USERNAME || 'admin',
        password: process.env.ADMIN_PASSWORD || 'admin123',
        email: process.env.ADMIN_EMAIL || 'admin@streetotp.com'
      };

      const userCheck = await db.query('SELECT * FROM users WHERE username = $1', [defaultAdmin.username]);
      if (userCheck.rows.length === 0) {
        const hashedPassword = await bcrypt.hash(defaultAdmin.password, 12);
        await db.query(
          'INSERT INTO users (username, password, email) VALUES ($1, $2, $3)',
          [defaultAdmin.username, hashedPassword, defaultAdmin.email]
        );
        console.log('Default admin user created');
        console.log('Username:', defaultAdmin.username);
        console.log('Password:', defaultAdmin.password);
        console.log('PLEASE CHANGE THESE CREDENTIALS IN ENVIRONMENT VARIABLES!');
      }
    } catch (err) {
      console.error('Error initializing PostgreSQL database:', err.message);
    }
  } else {
    // SQLite initialization
    db.serialize(() => {
      // Users table for admin authentication
      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME
      )`);

      // Licenses table
      db.run(`CREATE TABLE IF NOT EXISTS licenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        license_key TEXT UNIQUE NOT NULL,
        license_type TEXT NOT NULL,
        duration_months INTEGER,
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME,
        activated_at DATETIME,
        user_email TEXT,
        device_id TEXT,
        last_validated DATETIME,
        validation_count INTEGER DEFAULT 0
      )`);

      // License requests table
      db.run(`CREATE TABLE IF NOT EXISTS license_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        message TEXT,
        status TEXT DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        processed_at DATETIME,
        assigned_license_key TEXT
      )`);

      // Audit log table
      db.run(`CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        user_id INTEGER,
        license_id INTEGER,
        details TEXT,
        ip_address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Create default admin user if not exists
      const defaultAdmin = {
        username: process.env.ADMIN_USERNAME || 'admin',
        password: process.env.ADMIN_PASSWORD || 'admin123',
        email: process.env.ADMIN_EMAIL || 'admin@streetotp.com'
      };

      db.get('SELECT * FROM users WHERE username = ?', [defaultAdmin.username], async (err, user) => {
        if (!user) {
          const hashedPassword = await bcrypt.hash(defaultAdmin.password, 12);
          db.run('INSERT INTO users (username, password, email) VALUES (?, ?, ?)',
            [defaultAdmin.username, hashedPassword, defaultAdmin.email],
            (err) => {
              if (err) {
                console.error('Error creating default admin user:', err.message);
              } else {
                console.log('Default admin user created');
                console.log('Username:', defaultAdmin.username);
                console.log('Password:', defaultAdmin.password);
                console.log('PLEASE CHANGE THESE CREDENTIALS IN .env FILE!');
              }
            }
          );
        }
      });
    });
  }
}

// Middleware to verify JWT token
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key', (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
}

// Database query helpers for dual SQLite/PostgreSQL support
async function dbQuery(sql, params = []) {
  if (isProduction) {
    const result = await db.query(sql, params);
    return result.rows;
  } else {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }
}

async function dbGet(sql, params = []) {
  if (isProduction) {
    const result = await db.query(sql, params);
    return result.rows[0] || null;
  } else {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  }
}

async function dbRun(sql, params = []) {
  if (isProduction) {
    await db.query(sql, params);
    return { lastID: null };
  } else {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function(err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID });
      });
    });
  }
}

// Convert SQL query from SQLite (?) to PostgreSQL ($1, $2, ...) format
function convertSQL(sql) {
  if (!isProduction) return sql;
  
  let paramIndex = 0;
  return sql.replace(/\?/g, () => `$${++paramIndex}`);
}

// Middleware to log actions
async function logAction(req, action, details = '') {
  const userId = req.user ? req.user.id : null;
  const licenseId = req.body.licenseId || req.params.id || null;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const sql = convertSQL('INSERT INTO audit_log (action, user_id, license_id, details, ip_address) VALUES (?, ?, ?, ?, ?)');
    await dbRun(sql, [action, userId, licenseId, details, ipAddress]);
  } catch (err) {
    console.error('Error logging action:', err.message);
  }
}

// Generate secure license key
function generateLicenseKey() {
  const segments = [];
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  
  for (let i = 0; i < 4; i++) {
    let segment = '';
    for (let j = 0; j < 4; j++) {
      segment += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    segments.push(segment);
  }
  
  return segments.join('-');
}

// Calculate expiration date based on license type
function calculateExpirationDate(type) {
  const now = new Date();
  
  switch (type) {
    case '1month':
      now.setMonth(now.getMonth() + 1);
      break;
    case '1year':
      now.setFullYear(now.getFullYear() + 1);
      break;
    case 'unlimited':
      return null; // No expiration
    default:
      now.setMonth(now.getMonth() + 1);
  }
  
  return now;
}

// API Routes

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  try {
    const sql = convertSQL('SELECT * FROM users WHERE username = ?');
    const user = await dbGet(sql, [username]);

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Update last login
    const updateSql = convertSQL('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?');
    await dbRun(updateSql, [user.id]);

    const token = jwt.sign(
      { id: user.id, username: user.username, email: user.email },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email
      }
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Verify token
app.get('/api/auth/verify', authenticateToken, (req, res) => {
  res.json({ valid: true, user: req.user });
});

// Create license
app.post('/api/licenses', authenticateToken, async (req, res) => {
  const { licenseType, userEmail } = req.body;

  if (!licenseType) {
    return res.status(400).json({ error: 'License type required' });
  }

  const validTypes = ['1month', '1year', 'unlimited'];
  if (!validTypes.includes(licenseType)) {
    return res.status(400).json({ error: 'Invalid license type' });
  }

  const licenseKey = generateLicenseKey();
  const expiresAt = calculateExpirationDate(licenseType);
  const durationMonths = licenseType === '1month' ? 1 : licenseType === '1year' ? 12 : null;

  try {
    const sql = convertSQL('INSERT INTO licenses (license_key, license_type, duration_months, expires_at, user_email) VALUES (?, ?, ?, ?, ?) RETURNING id');
    const result = await dbQuery(sql, [licenseKey, licenseType, durationMonths, expiresAt, userEmail || null]);
    const licenseId = result[0]?.id;

    await logAction(req, 'CREATE_LICENSE', `Created license ${licenseKey} of type ${licenseType}`);

    res.json({
      success: true,
      license: {
        id: licenseId,
        licenseKey,
        licenseType,
        durationMonths,
        expiresAt,
        status: 'active',
        createdAt: new Date().toISOString()
      }
    });
  } catch (err) {
    console.error('Error creating license:', err.message);
    return res.status(500).json({ error: 'Failed to create license' });
  }
});

// Get all licenses
app.get('/api/licenses', authenticateToken, async (req, res) => {
  const { status, page = 1, limit = 50 } = req.query;
  const offset = (page - 1) * limit;

  try {
    let query = 'SELECT * FROM licenses';
    let params = [];

    if (status) {
      query += ' WHERE status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const licenses = await dbQuery(convertSQL(query), params);

    // Get total count
    let countQuery = 'SELECT COUNT(*) as total FROM licenses';
    let countParams = [];
    if (status) {
      countQuery += ' WHERE status = ?';
      countParams.push(status);
    }

    const result = await dbGet(convertSQL(countQuery), countParams);

    res.json({
      licenses,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(result.total),
        pages: Math.ceil(result.total / limit)
      }
    });
  } catch (err) {
    console.error('Error getting licenses:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Get single license
app.get('/api/licenses/:id', authenticateToken, async (req, res) => {
  try {
    const sql = convertSQL('SELECT * FROM licenses WHERE id = ?');
    const license = await dbGet(sql, [req.params.id]);

    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }

    res.json({ license });
  } catch (err) {
    console.error('Error getting license:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Validate license (for extension)
app.post('/api/licenses/validate', async (req, res) => {
  const { key } = req.body;

  if (!key) {
    return res.status(400).json({ error: 'License key required' });
  }

  try {
    const sql = convertSQL('SELECT * FROM licenses WHERE license_key = ?');
    const license = await dbGet(sql, [key]);

    if (!license) {
      await logAction(req, 'VALIDATE_LICENSE', `Failed validation: license not found - ${key}`);
      return res.json({ valid: false, message: 'License not found' });
    }

    // Check if license is active
    if (license.status !== 'active') {
      await logAction(req, 'VALIDATE_LICENSE', `Failed validation: license inactive - ${key}`);
      return res.json({ valid: false, message: 'License is not active' });
    }

    // Check expiration
    if (license.expires_at) {
      const expiresAt = new Date(license.expires_at);
      const now = new Date();
      if (now > expiresAt) {
        // Update status to expired
        const updateSql = convertSQL('UPDATE licenses SET status = ? WHERE id = ?');
        await dbRun(updateSql, ['expired', license.id]);
        await logAction(req, 'VALIDATE_LICENSE', `Failed validation: license expired - ${key}`);
        return res.json({ valid: false, message: 'License has expired' });
      }
    }

    // Update validation count and last validated
    const updateSql = convertSQL('UPDATE licenses SET validation_count = validation_count + 1, last_validated = CURRENT_TIMESTAMP WHERE id = ?');
    await dbRun(updateSql, [license.id]);

    await logAction(req, 'VALIDATE_LICENSE', `Successful validation - ${key}`);

    res.json({
      valid: true,
      license: {
        type: license.license_type,
        expiresAt: license.expires_at,
        status: license.status
      }
    });
  } catch (err) {
    console.error('Error validating license:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Activate license
app.post('/api/licenses/activate', async (req, res) => {
  const { key, deviceId, userEmail } = req.body;

  if (!key) {
    return res.status(400).json({ error: 'License key required' });
  }

  try {
    const sql = convertSQL('SELECT * FROM licenses WHERE license_key = ?');
    const license = await dbGet(sql, [key]);

    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }

    // Check if already activated
    if (license.activated_at) {
      return res.json({
        success: true,
        message: 'License already activated',
        license: {
          type: license.license_type,
          expiresAt: license.expires_at,
          status: license.status
        }
      });
    }

    // Activate license
    const updateSql = convertSQL('UPDATE licenses SET activated_at = CURRENT_TIMESTAMP, device_id = ?, user_email = ? WHERE id = ?');
    await dbRun(updateSql, [deviceId || null, userEmail || null, license.id]);

    await logAction(req, 'ACTIVATE_LICENSE', `Activated license ${key}`);

    res.json({
      success: true,
      message: 'License activated successfully',
      license: {
        type: license.license_type,
        expiresAt: license.expires_at,
        status: license.status
      }
    });
  } catch (err) {
    console.error('Error activating license:', err.message);
    return res.status(500).json({ error: 'Failed to activate license' });
  }
});

// Update license
app.put('/api/licenses/:id', authenticateToken, async (req, res) => {
  const { status, licenseType, userEmail } = req.body;
  const { id } = req.params;

  let updates = [];
  let params = [];

  if (status) {
    updates.push('status = ?');
    params.push(status);
  }

  if (licenseType) {
    updates.push('license_type = ?');
    params.push(licenseType);
    
    const expiresAt = calculateExpirationDate(licenseType);
    if (expiresAt) {
      updates.push('expires_at = ?');
      params.push(expiresAt.toISOString());
    }
  }

  if (userEmail !== undefined) {
    updates.push('user_email = ?');
    params.push(userEmail);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }

  params.push(id);

  try {
    const sql = convertSQL(`UPDATE licenses SET ${updates.join(', ')} WHERE id = ?`);
    await dbRun(sql, params);
    await logAction(req, 'UPDATE_LICENSE', `Updated license ${id}`);
    res.json({ success: true, message: 'License updated successfully' });
  } catch (err) {
    console.error('Error updating license:', err.message);
    return res.status(500).json({ error: 'Failed to update license' });
  }
});

// Delete license
app.delete('/api/licenses/:id', authenticateToken, async (req, res) => {
  try {
    const sql = convertSQL('DELETE FROM licenses WHERE id = ?');
    await dbRun(sql, [req.params.id]);
    await logAction(req, 'DELETE_LICENSE', `Deleted license ${req.params.id}`);
    res.json({ success: true, message: 'License deleted successfully' });
  } catch (err) {
    console.error('Error deleting license:', err.message);
    return res.status(500).json({ error: 'Failed to delete license' });
  }
});

// License requests
app.post('/api/license-requests', async (req, res) => {
  const { name, email, message } = req.body;

  if (!name || !email) {
    return res.status(400).json({ error: 'Name and email required' });
  }

  try {
    const sql = convertSQL('INSERT INTO license_requests (name, email, message) VALUES (?, ?, ?) RETURNING id');
    const result = await dbQuery(sql, [name, email, message || '']);
    const requestId = result[0]?.id;

    res.json({
      success: true,
      message: 'License request submitted successfully',
      requestId
    });
  } catch (err) {
    console.error('Error creating request:', err.message);
    return res.status(500).json({ error: 'Failed to create request' });
  }
});

app.get('/api/license-requests', authenticateToken, async (req, res) => {
  const { status } = req.query;

  try {
    let query = 'SELECT * FROM license_requests';
    let params = [];

    if (status) {
      query += ' WHERE status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at DESC';

    const requests = await dbQuery(convertSQL(query), params);
    res.json({ requests });
  } catch (err) {
    console.error('Error getting requests:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

app.put('/api/license-requests/:id', authenticateToken, async (req, res) => {
  const { status, assignedLicenseKey } = req.body;

  try {
    const sql = convertSQL('UPDATE license_requests SET status = ?, processed_at = CURRENT_TIMESTAMP, assigned_license_key = ? WHERE id = ?');
    await dbRun(sql, [status, assignedLicenseKey || null, req.params.id]);
    res.json({ success: true, message: 'Request updated successfully' });
  } catch (err) {
    console.error('Error updating request:', err.message);
    return res.status(500).json({ error: 'Failed to update request' });
  }
});

// Audit log
app.get('/api/audit-log', authenticateToken, async (req, res) => {
  const { limit = 100 } = req.query;

  try {
    const sql = convertSQL('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?');
    const logs = await dbQuery(sql, [limit]);
    res.json({ logs });
  } catch (err) {
    console.error('Error getting audit log:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Dashboard stats
app.get('/api/dashboard/stats', authenticateToken, async (req, res) => {
  try {
    const sql = `
      SELECT 
        (SELECT COUNT(*) FROM licenses WHERE status = 'active') as active_licenses,
        (SELECT COUNT(*) FROM licenses WHERE status = 'expired') as expired_licenses,
        (SELECT COUNT(*) FROM licenses) as total_licenses,
        (SELECT COUNT(*) FROM license_requests WHERE status = 'pending') as pending_requests,
        (SELECT COUNT(*) FROM users) as total_users
    `;
    const stats = await dbQuery(sql);
    res.json({ stats: stats[0] });
  } catch (err) {
    console.error('Error getting dashboard stats:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// Serve admin panel
app.use(express.static(path.join(__dirname, 'public')));

// Scheduled task to check for expiring licenses (runs daily at 9 AM)
cron.schedule('0 9 * * *', async () => {
  console.log('Running daily license expiration check...');
  
  try {
    // Check licenses expiring in 7 days
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const sql = convertSQL('SELECT * FROM licenses WHERE expires_at <= ? AND status = ? AND expires_at > CURRENT_TIMESTAMP');
    const licenses = await dbQuery(sql, [sevenDaysFromNow.toISOString(), 'active']);

    console.log(`Found ${licenses.length} licenses expiring soon`);
    // Here you would send email notifications
    // For now, just log them
    licenses.forEach(license => {
      console.log(`License ${license.license_key} expires on ${license.expires_at}`);
    });

    // Mark expired licenses
    const updateSql = convertSQL('UPDATE licenses SET status = ? WHERE expires_at < CURRENT_TIMESTAMP AND status = ?');
    await dbRun(updateSql, ['expired', 'active']);
    console.log('Updated expired licenses');
  } catch (err) {
    console.error('Error in license expiration check:', err.message);
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`StreetOTP License Server running on port ${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}`);
  console.log(`API: http://localhost:${PORT}/api`);
});
