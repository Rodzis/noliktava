require('dotenv').config();

const express = require('express');
const cors = require('cors');
const session = require('express-session');
const db = require('./db');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const MySQLSessionStore = require('./session-store');

const app = express();
const PORT = process.env.PORT || 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const SESSION_SECRET = process.env.SESSION_SECRET;
const SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = 'noliktava.sid';

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters in .env');
}

const sessionStore = new MySQLSessionStore(db);

sessionStore.on('error', (error) => {
  console.error('MySQL session store error:', error);
});

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());
app.use(session({
  name: SESSION_COOKIE_NAME,
  secret: SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE
  }
}));

function createUserSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }

      req.session.user = user;
      req.session.save((saveError) => {
        if (saveError) {
          reject(saveError);
          return;
        }

        resolve();
      });
    });
  });
}

function requireAdmin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Please log in' })
  }

  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' })
  }

  next()
}

app.get('/auth/me', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not logged in' });
  }

  res.json({ user: req.session.user });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      console.error(error);
      return res.status(500).json({ error: 'Logout could not be completed' });
    }

    res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'lax' });
    res.json({ message: 'Logged out successfully' });
  });
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};

  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    !email.trim() ||
    !password
  ) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const [users] = await db.query(
      'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
      [email.trim().toLowerCase()]
    );
    const user = users[0];

    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    await createUserSession(req, sessionUser);

    res.json({
      message: 'Login successful',
      user: sessionUser
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Login could not be completed' });
  }
});

sessionStore.ready
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Could not initialize the MySQL session store:', error);
    process.exitCode = 1;
  });


app.get('/admin/products', requireAdmin, async (req, res) => {
  try {
    const [products] = await db.query(
      'SELECT id, code, name, description, price FROM products ORDER BY name'
    );
    res.json({ products });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Product list could not be loaded' });
  }
});

app.put('/admin/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const { code, name, description, price } = req.body ?? {};

  if (
    !Number.isInteger(id) ||
    id < 1 ||
    typeof code !== 'string' ||
    !code.trim() ||
    code.trim().length > 50 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 150 ||
    typeof description !== 'string' ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return res.status(400).json({ error: 'Invalid product data' });
  }

  try {
    const [existingProducts] = await db.query(
      'SELECT id FROM products WHERE id = ?',
      [id]
    );

    if (existingProducts.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    await db.query(
      'UPDATE products SET code = ?, name = ?, description = ?, price = ? WHERE id = ?',
      [code.trim(), name.trim(), description.trim() || null, price, id]
    );

    res.json({ message: 'Product updated successfully' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'A product with this code already exists',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'Product update failed' });
  }
});

app.delete('/admin/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  try {
    const [result] = await db.query(
      'DELETE FROM products WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json({ message: 'Product deleted successfully' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        error: 'Cannot delete this product because related records exist',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'Product deletion failed' });
  }
});


app.post('/admin/products', requireAdmin, async (req, res) => {
  const { code, name, description, price = 0 } = req.body ?? {};

  if (
    typeof code !== 'string' ||
    !code.trim() ||
    code.trim().length > 50 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 150 ||
    (description !== undefined && typeof description !== 'string') ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return res.status(400).json({ error: 'Invalid product data' });
  }

  try {
    const [result] = await db.query(
      'INSERT INTO products (code, name, description, price) VALUES (?, ?, ?, ?)',
      [code.trim(), name.trim(), description?.trim() || null, price]
    );
    res.status(201).json({ message: 'Product created successfully', productId: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({error:'A product with this code already exists'})
    }
    console.error(error);
    res.status(500).json({ error: 'Product creation failed' });
  }
});

app.post('/admin/users', requireAdmin, async (req, res) => {
  const { name, email, role } = req.body ?? {};
  const validRoles = ['admin', 'worker', 'sorter'];

  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100 ||
    typeof email !== 'string' ||
    email.trim().length > 150 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof role !== 'string' ||
    !validRoles.includes(role)
  ) {
    return res.status(400).json({ error: 'Invalid user data' });
  }

  const temporaryPassword = crypto.randomBytes(18).toString('base64url');

  try {
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const normalizedEmail = email.trim().toLowerCase();
    const [result] = await db.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name.trim(), normalizedEmail, passwordHash, role]
    );

    res.status(201).json({
      message: 'User created. Copy the temporary password now; it will not be shown again.',
      temporaryPassword,
      user: {
        id: result.insertId,
        name: name.trim(),
        email: normalizedEmail,
        role
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    console.error(error);
    res.status(500).json({ error: 'User creation failed' });
  }
});

app.get('/admin/users', requireAdmin, async (req, res) => {
  try {
    const [users] = await db.query(
      'SELECT id, name, email, role, is_active FROM users ORDER BY name'
    );
    res.json({ users });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'User list could not be loaded' });
  }
});

app.put('/admin/users/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const { name, email, role } = req.body ?? {};
  const validRoles = ['admin', 'worker', 'sorter'];

  if (
    !Number.isInteger(id) ||
    id < 1 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100 ||
    typeof email !== 'string' ||
    email.trim().length > 150 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof role !== 'string' ||
    !validRoles.includes(role)
  ) {
    return res.status(400).json({ error: 'Invalid user data' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const [result] = await db.query(
      'UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?',
      [name.trim(), normalizedEmail, role, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'User updated successfully' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    console.error(error);
    res.status(500).json({ error: 'User update failed' });
  }
});

app.delete('/admin/users/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid user ID' });
  }

  try {
    const [result] = await db.query(
      'DELETE FROM users WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        error: 'Cannot delete this user because related records exist',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'User deletion failed' });
  }
});