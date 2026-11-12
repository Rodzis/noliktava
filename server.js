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
  throw new Error('.env failā jāiestata nejauša SESSION_SECRET vērtība ar vismaz 32 rakstzīmēm.');
}

const sessionStore = new MySQLSessionStore(db);

sessionStore.on('error', (error) => {
  console.error('MySQL sesiju krātuves kļūda:', error);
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

function requireRoles(roles, errorMessage) {
  return (req, res, next) => {
    if (!req.session.user) {
      return res.status(401).json({ error: 'Lūdzu, piesakieties sistēmā.' });
    }

    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: errorMessage });
    }

    next();
  };
}

const requireAdmin = requireRoles(['admin'], 'Nepieciešamas administratora tiesības.');
const requireWarehouseStaff = requireRoles(
  ['admin', 'worker'],
  'Nepieciešamas noliktavas darbinieka tiesības.'
);
const requireSorter = requireRoles(
  ['admin', 'sorter'],
  'Nepieciešamas plauktu kārtotāja tiesības.'
);

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function isValidDateRange(from, to) {
  return (from === undefined || isValidDate(from)) &&
    (to === undefined || isValidDate(to)) &&
    !(from && to && from > to);
}

async function getSorterStock(queryable = db) {
  const [stock] = await queryable.query(
    `SELECT p.id AS productId, p.code AS productCode, p.name AS productName,
            l.id AS locationId, l.code AS locationCode,
            COALESCE(SUM(CASE WHEN s.item_condition = 'good' THEN s.quantity ELSE 0 END), 0)
              AS goodQuantity,
            COALESCE(SUM(CASE WHEN s.item_condition = 'damaged' THEN s.quantity ELSE 0 END), 0)
              AS damagedQuantity
     FROM stock s
     JOIN products p ON p.id = s.product_id
     JOIN locations l ON l.id = s.location_id
     WHERE p.is_active = 1
     GROUP BY p.id, p.code, p.name, l.id, l.code
     ORDER BY p.name, l.code`
  );
  return stock;
}

app.get('/worker/order-options', requireWarehouseStaff, async (req, res) => {
  try {
    const [products] = await db.query(
      'SELECT id, code, name, price FROM products WHERE is_active = 1 ORDER BY name'
    );
    const [locations] = await db.query(
      'SELECT id, code, description FROM locations ORDER BY code'
    );

    res.json({ products, locations });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt pasūtījuma datus.' });
  }
});

app.get('/worker/reports', requireWarehouseStaff, async (req, res) => {
  const { from, to } = req.query;

  if (!isValidDateRange(from, to)) {
    return res.status(400).json({ error: 'Nederīgs pārskata datumu diapazons.' });
  }

  try {
    const [stock] = await db.query(
      `SELECT p.code AS productCode, p.name AS productName,
              l.code AS locationCode, s.item_condition AS itemCondition,
              s.quantity, s.updated_at AS updatedAt
       FROM stock s
       JOIN products p ON p.id = s.product_id
       JOIN locations l ON l.id = s.location_id
       ORDER BY p.name, l.code, s.item_condition`
    );

    const conditions = [];
    const params = [];

    if (from) {
      conditions.push('o.created_at >= ?');
      params.push(`${from} 00:00:00`);
    }

    if (to) {
      conditions.push('o.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
      params.push(`${to} 00:00:00`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [orders] = await db.query(
      `SELECT o.id, o.order_type AS orderType, o.status,
              o.partner_name AS partnerName, o.notes,
              o.created_at AS createdAt, u.name AS createdBy
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       ${where}
       ORDER BY o.created_at DESC, o.id DESC`,
      params
    );

    let items = [];
    if (orders.length > 0) {
      const orderIds = orders.map((order) => order.id);
      const placeholders = orderIds.map(() => '?').join(',');
      [items] = await db.query(
        `SELECT oi.order_id AS orderId, oi.quantity,
                oi.unit_price AS unitPrice,
                p.code AS productCode, p.name AS productName,
                l.code AS locationCode
         FROM order_items oi
         JOIN products p ON p.id = oi.product_id
         JOIN locations l ON l.id = oi.location_id
         WHERE oi.order_id IN (${placeholders})
         ORDER BY oi.id`,
        orderIds
      );
    }

    const itemsByOrder = new Map();
    for (const item of items) {
      if (!itemsByOrder.has(item.orderId)) {
        itemsByOrder.set(item.orderId, []);
      }
      itemsByOrder.get(item.orderId).push(item);
    }

    res.json({
      stock,
      orders: orders.map((order) => ({
        ...order,
        items: itemsByOrder.get(order.id) ?? [],
      })),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt noliktavas pārskatu.' });
  }
});

app.get('/worker/orders', requireWarehouseStaff, async (req, res) => {
  try {
    const [orders] = await db.query(
      `SELECT o.id, o.order_type AS orderType, o.status,
              o.partner_name AS partnerName, o.notes,
              o.created_at AS createdAt, u.name AS createdBy
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC, o.id DESC`
    );

    if (orders.length === 0) {
      return res.json({ orders: [] });
    }

    const orderIds = orders.map((order) => order.id);
    const placeholders = orderIds.map(() => '?').join(',');
    const [items] = await db.query(
      `SELECT oi.order_id AS orderId, oi.quantity,
              oi.unit_price AS unitPrice,
              p.code AS productCode, p.name AS productName,
              l.code AS locationCode
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       JOIN locations l ON l.id = oi.location_id
       WHERE oi.order_id IN (${placeholders})
       ORDER BY oi.id`,
      orderIds
    );

    const itemsByOrder = new Map();
    for (const item of items) {
      if (!itemsByOrder.has(item.orderId)) {
        itemsByOrder.set(item.orderId, []);
      }
      itemsByOrder.get(item.orderId).push(item);
    }

    res.json({
      orders: orders.map((order) => ({
        ...order,
        items: itemsByOrder.get(order.id) ?? [],
      })),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt pasūtījumu sarakstu.' });
  }
});

app.post('/worker/orders', requireWarehouseStaff, async (req, res) => {
  const { orderType, partnerName, notes, items } = req.body ?? {};
  const validOrderTypes = ['incoming', 'outgoing'];

  if (
    !validOrderTypes.includes(orderType) ||
    typeof partnerName !== 'string' ||
    !partnerName.trim() ||
    partnerName.trim().length > 150 ||
    (notes !== undefined && notes !== null && typeof notes !== 'string') ||
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > 100 ||
    items.some((item) =>
      !Number.isInteger(item.productId) ||
      item.productId < 1 ||
      !Number.isInteger(item.locationId) ||
      item.locationId < 1 ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1
    )
  ) {
    return res.status(400).json({ error: 'Nederīgi pasūtījuma dati.' });
  }

  const productIds = items.map((item) => item.productId);
  if (new Set(productIds).size !== productIds.length) {
    return res.status(400).json({
      error: 'Katra prece pasūtījumā drīkst būt norādīta tikai vienu reizi.',
    });
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const productPlaceholders = productIds.map(() => '?').join(',');
    const [products] = await connection.query(
      `SELECT id, price FROM products WHERE is_active = 1 AND id IN (${productPlaceholders})`,
      productIds
    );

    if (products.length !== productIds.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(400).json({
        error: 'Viena vai vairākas preces neeksistē vai nav aktīvas.',
      });
    }

    const locationIds = [...new Set(items.map((item) => item.locationId))];
    const locationPlaceholders = locationIds.map(() => '?').join(',');
    const [locations] = await connection.query(
      `SELECT id FROM locations WHERE id IN (${locationPlaceholders})`,
      locationIds
    );

    if (locations.length !== locationIds.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(400).json({ error: 'Viena vai vairākas lokācijas neeksistē.' });
    }

    const [orderResult] = await connection.query(
      `INSERT INTO orders (user_id, order_type, status, partner_name, notes)
       VALUES (?, ?, 'new', ?, ?)`,
      [
        req.session.user.id,
        orderType,
        partnerName.trim(),
        typeof notes === 'string' ? notes.trim() || null : null,
      ]
    );

    const productById = new Map(
      products.map((product) => [product.id, product])
    );

    for (const item of items) {
      const product = productById.get(item.productId);
      await connection.query(
        `INSERT INTO order_items
          (order_id, product_id, location_id, quantity, unit_price)
         VALUES (?, ?, ?, ?, ?)`,
        [
          orderResult.insertId,
          item.productId,
          item.locationId,
          item.quantity,
          product.price,
        ]
      );
    }

    await connection.commit();
    transactionStarted = false;

    res.status(201).json({
      message: 'Pasūtījums veiksmīgi izveidots.',
      orderId: orderResult.insertId,
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Neizdevās atcelt pasūtījuma transakciju:', rollbackError);
      }
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās izveidot pasūtījumu.' });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

app.put('/worker/orders/:id/status', requireWarehouseStaff, async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body ?? {};
  const validStatuses = ['processing', 'completed', 'cancelled'];

  if (!Number.isInteger(id) || id < 1 || !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Nederīgs pasūtījuma identifikators vai statuss.' });
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [orders] = await connection.query(
      'SELECT id, order_type, status FROM orders WHERE id = ? FOR UPDATE',
      [id]
    );

    if (orders.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Pasūtījums nav atrasts.' });
    }

    const order = orders[0];
    const allowedTransitions = {
      new: ['processing', 'cancelled'],
      processing: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };

    if (!allowedTransitions[order.status].includes(status)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({
        error: `Pasūtījuma statusu no “${order.status}” uz “${status}” mainīt nevar.`,
      });
    }

    if (status === 'completed') {
      const [items] = await connection.query(
        'SELECT product_id, location_id, quantity FROM order_items WHERE order_id = ?',
        [id]
      );

      if (items.length === 0) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'Pasūtījumā nav preču.' });
      }

      for (const item of items) {
        if (order.order_type === 'incoming') {
          await connection.query(
            `INSERT INTO stock (product_id, location_id, item_condition, quantity)
             VALUES (?, ?, 'good', ?)
             ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
            [item.product_id, item.location_id, item.quantity]
          );
          await connection.query(
            `INSERT INTO stock_movements
               (product_id, to_location_id, item_condition, quantity,
                movement_type, notes, user_id)
             VALUES (?, ?, 'good', ?, 'increase', ?, ?)`,
            [
              item.product_id,
              item.location_id,
              item.quantity,
              `Pasūtījums #${id}`,
              req.session.user.id,
            ]
          );
        } else {
          const [result] = await connection.query(
            `UPDATE stock
             SET quantity = quantity - ?
             WHERE product_id = ? AND location_id = ?
               AND item_condition = 'good' AND quantity >= ?`,
            [
              item.quantity,
              item.product_id,
              item.location_id,
              item.quantity,
            ]
          );

          if (result.affectedRows === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
              error: 'Nepietiekams labu preču atlikums, lai pabeigtu šo nosūtīšanas pasūtījumu.',
            });
          }
          await connection.query(
            `INSERT INTO stock_movements
               (product_id, from_location_id, item_condition, quantity,
                movement_type, notes, user_id)
             VALUES (?, ?, 'good', ?, 'decrease', ?, ?)`,
            [
              item.product_id,
              item.location_id,
              item.quantity,
              `Pasūtījums #${id}`,
              req.session.user.id,
            ]
          );
        }
      }
    }

    await connection.query(
      'UPDATE orders SET status = ? WHERE id = ?',
      [status, id]
    );

    await connection.commit();
    transactionStarted = false;

    res.json({ message: 'Pasūtījuma statuss veiksmīgi atjaunināts.', status });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Neizdevās atcelt pasūtījuma transakciju:', rollbackError);
      }
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās atjaunināt pasūtījuma statusu.' });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

async function applyStockMovement(req, res, movement) {
  let connection;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [products] = await connection.query(
      'SELECT id FROM products WHERE id = ? AND is_active = 1 FOR UPDATE',
      [movement.productId]
    );
    if (products.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Prece nav atrasta.' });
    }

    const locationIds = [...new Set(
      [movement.fromLocationId, movement.toLocationId].filter((id) => id !== null)
    )];
    const placeholders = locationIds.map(() => '?').join(',');
    const [locations] = await connection.query(
      `SELECT id FROM locations WHERE id IN (${placeholders})`,
      locationIds
    );
    if (locations.length !== locationIds.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Lokācija nav atrasta.' });
    }

    if (movement.fromLocationId !== null) {
      const [result] = await connection.query(
        `UPDATE stock
         SET quantity = quantity - ?
         WHERE product_id = ? AND location_id = ?
           AND item_condition = ? AND quantity >= ?`,
        [
          movement.quantity,
          movement.productId,
          movement.fromLocationId,
          movement.itemCondition,
          movement.quantity,
        ]
      );
      if (result.affectedRows === 0) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({
          error: 'Izvēlētajā lokācijā nav pietiekama šīs preces atlikuma.',
        });
      }
    }

    if (movement.toLocationId !== null) {
      await connection.query(
        `INSERT INTO stock (product_id, location_id, item_condition, quantity)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
        [
          movement.productId,
          movement.toLocationId,
          movement.itemCondition,
          movement.quantity,
        ]
      );
    }

    await connection.query(
      `INSERT INTO stock_movements
         (product_id, from_location_id, to_location_id, item_condition,
          quantity, movement_type, notes, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        movement.productId,
        movement.fromLocationId,
        movement.toLocationId,
        movement.itemCondition,
        movement.quantity,
        movement.movementType,
        movement.notes,
        req.session.user.id,
      ]
    );

    await connection.commit();
    transactionStarted = false;
    res.status(201).json({ message: 'Preces atlikuma izmaiņa reģistrēta.' });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Neizdevās atcelt atlikuma izmaiņas transakciju:', rollbackError);
      }
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās saglabāt preces atlikuma izmaiņas.' });
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

app.get('/sorter/options', requireSorter, async (req, res) => {
  try {
    const [products] = await db.query(
      'SELECT id, code, name FROM products WHERE is_active = 1 ORDER BY name'
    );
    const [locations] = await db.query(
      'SELECT id, code, description FROM locations ORDER BY code'
    );
    res.json({ products, locations });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt plauktu kārtotāja izvēles datus.' });
  }
});

app.get('/sorter/stock', requireSorter, async (req, res) => {
  try {
    res.json({ stock: await getSorterStock() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt noliktavas atlikumus.' });
  }
});

app.post('/sorter/placements', requireSorter, async (req, res) => {
  const {
    productId,
    fromLocationId: rawFromLocationId,
    toLocationId,
    itemCondition,
    quantity,
    notes = '',
  } = req.body ?? {};
  const parsedProductId = Number(productId);
  const parsedFromLocationId =
    rawFromLocationId === null || rawFromLocationId === undefined || rawFromLocationId === ''
      ? null
      : Number(rawFromLocationId);
  const parsedToLocationId = Number(toLocationId);

  if (
    !Number.isInteger(parsedProductId) || parsedProductId < 1 ||
    (parsedFromLocationId !== null &&
      (!Number.isInteger(parsedFromLocationId) || parsedFromLocationId < 1)) ||
    !Number.isInteger(parsedToLocationId) || parsedToLocationId < 1 ||
    parsedFromLocationId === parsedToLocationId ||
    !['good', 'damaged'].includes(itemCondition) ||
    !Number.isInteger(quantity) || quantity < 1 ||
    typeof notes !== 'string' || notes.length > 500
  ) {
    return res.status(400).json({ error: 'Nederīgi preču izvietojuma dati.' });
  }

  await applyStockMovement(req, res, {
    productId: parsedProductId,
    fromLocationId: parsedFromLocationId,
    toLocationId: parsedToLocationId,
    itemCondition,
    quantity,
    movementType: parsedFromLocationId === null ? 'placement' : 'transfer',
    notes: notes.trim() || null,
  });
});

app.post('/sorter/data-entry', requireSorter, async (req, res) => {
  const {
    productId,
    locationId,
    itemCondition,
    adjustment,
    quantity,
    notes,
  } = req.body ?? {};
  const parsedProductId = Number(productId);
  const parsedLocationId = Number(locationId);

  if (
    !Number.isInteger(parsedProductId) || parsedProductId < 1 ||
    !Number.isInteger(parsedLocationId) || parsedLocationId < 1 ||
    !['good', 'damaged'].includes(itemCondition) ||
    !['increase', 'decrease'].includes(adjustment) ||
    !Number.isInteger(quantity) || quantity < 1 ||
    typeof notes !== 'string' || !notes.trim() || notes.trim().length > 500
  ) {
    return res.status(400).json({ error: 'Nederīgi preču atlikuma korekcijas dati.' });
  }

  await applyStockMovement(req, res, {
    productId: parsedProductId,
    fromLocationId: adjustment === 'decrease' ? parsedLocationId : null,
    toLocationId: adjustment === 'increase' ? parsedLocationId : null,
    itemCondition,
    quantity,
    movementType: adjustment,
    notes: notes.trim(),
  });
});

app.get('/sorter/reports', requireSorter, async (req, res) => {
  const { from, to } = req.query;

  if (!isValidDateRange(from, to)) {
    return res.status(400).json({ error: 'Nederīgs pārskata datumu diapazons.' });
  }

  const conditions = [];
  const params = [];
  if (from) {
    conditions.push('m.created_at >= ?');
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    conditions.push('m.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(`${to} 00:00:00`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const stock = await getSorterStock();
    const [movements] = await db.query(
      `SELECT m.id, m.movement_type AS movementType,
              m.item_condition AS itemCondition, m.quantity, m.notes,
              m.created_at AS createdAt, p.code AS productCode,
              p.name AS productName, source.code AS fromLocationCode,
              destination.code AS toLocationCode, u.name AS createdBy
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id
       LEFT JOIN locations source ON source.id = m.from_location_id
       LEFT JOIN locations destination ON destination.id = m.to_location_id
       LEFT JOIN users u ON u.id = m.user_id
       ${where}
       ORDER BY m.created_at DESC, m.id DESC`,
      params
    );

    res.json({ stock, movements });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt plauktu kārtotāja pārskatu.' });
  }
});

app.get('/auth/me', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Lietotājs nav pieteicies.' });
  }

  res.json({ user: req.session.user });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      console.error(error);
      return res.status(500).json({ error: 'Neizdevās izrakstīties no sistēmas.' });
    }

    res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'lax' });
    res.json({ message: 'Veiksmīgi izrakstījāties no sistēmas.' });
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
    return res.status(400).json({ error: 'Jānorāda e-pasts un parole.' });
  }

  try {
    const [users] = await db.query(
      'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
      [email.trim().toLowerCase()]
    );
    const user = users[0];

    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Nepareizs e-pasts vai parole.' });
    }

    const sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    await createUserSession(req, sessionUser);

    res.json({
      message: 'Pieteikšanās veiksmīga.',
      user: sessionUser
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās pieteikties sistēmā.' });
  }
});

sessionStore.ready
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Serveris darbojas portā ${PORT}.`);
    });
  })
  .catch((error) => {
    console.error('Neizdevās inicializēt MySQL sesiju krātuvi:', error);
    process.exitCode = 1;
  });


app.get('/admin/products', requireWarehouseStaff, async (req, res) => {
  try {
    const [products] = await db.query(
      'SELECT id, code, name, description, price FROM products ORDER BY name'
    );
    res.json({ products });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Neizdevās ielādēt preču sarakstu.' });
  }
});

app.put('/admin/products/:id', requireWarehouseStaff, async (req, res) => {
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
    return res.status(400).json({ error: 'Nederīgi preces dati.' });
  }

  try {
    const [existingProducts] = await db.query(
      'SELECT id FROM products WHERE id = ?',
      [id]
    );

    if (existingProducts.length === 0) {
      return res.status(404).json({ error: 'Prece nav atrasta.' });
    }

    await db.query(
      'UPDATE products SET code = ?, name = ?, description = ?, price = ? WHERE id = ?',
      [code.trim(), name.trim(), description.trim() || null, price, id]
    );

    res.json({ message: 'Prece veiksmīgi atjaunināta.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Prece ar šādu kodu jau eksistē.',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās atjaunināt preci.' });
  }
});

app.delete('/admin/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Nederīgs preces identifikators.' });
  }

  try {
    const [result] = await db.query(
      'DELETE FROM products WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Prece nav atrasta.' });
    }

    res.json({ message: 'Prece veiksmīgi izdzēsta.' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        error: 'Preci nevar izdzēst, jo ar to saistīti citi ieraksti.',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās izdzēst preci.' });
  }
});


app.post('/admin/products', requireWarehouseStaff, async (req, res) => {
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
    return res.status(400).json({ error: 'Nederīgi preces dati.' });
  }

  try {
    const [result] = await db.query(
      'INSERT INTO products (code, name, description, price) VALUES (?, ?, ?, ?)',
      [code.trim(), name.trim(), description?.trim() || null, price]
    );
    res.status(201).json({ message: 'Prece veiksmīgi pievienota.', productId: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Prece ar šādu kodu jau eksistē.' });
    }
    console.error(error);
    res.status(500).json({ error: 'Neizdevās pievienot preci.' });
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
    return res.status(400).json({ error: 'Nederīgi lietotāja dati.' });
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
      message: 'Lietotājs izveidots. Nokopējiet pagaidu paroli tagad — vēlāk tā vairs netiks parādīta.',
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
      return res.status(409).json({ error: 'Lietotājs ar šādu e-pasta adresi jau eksistē.' });
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās izveidot lietotāju.' });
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
    res.status(500).json({ error: 'Neizdevās ielādēt lietotāju sarakstu.' });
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
    return res.status(400).json({ error: 'Nederīgi lietotāja dati.' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const [result] = await db.query(
      'UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?',
      [name.trim(), normalizedEmail, role, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Lietotājs nav atrasts.' });
    }

    res.json({ message: 'Lietotājs veiksmīgi atjaunināts.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Lietotājs ar šādu e-pasta adresi jau eksistē.' });
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās atjaunināt lietotāju.' });
  }
});

app.delete('/admin/users/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Nederīgs lietotāja identifikators.' });
  }

  try {
    const [result] = await db.query(
      'DELETE FROM users WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Lietotājs nav atrasts.' });
    }

    res.json({ message: 'Lietotājs veiksmīgi izdzēsts.' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        error: 'Lietotāju nevar izdzēst, jo ar to saistīti citi ieraksti.',
      });
    }

    console.error(error);
    res.status(500).json({ error: 'Neizdevās izdzēst lietotāju.' });
  }
});