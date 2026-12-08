import express from 'express';
import cors from 'cors';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

const app = express();
app.use(cors());
app.use(express.json());

const pool = new pg.Pool({ user: 'postgres', host: 'localhost', database: 'marketplace', password: 'postgres', port: 5432 });
const JWT_SECRET = 'super-secret-market-key';

const logAction = async (userId: number, action: string) => {
    await pool.query('INSERT INTO audit_logs (user_id, action) VALUES ($1, $2)', [userId, action]);
};

app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        if (result.rows.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
        const user = result.rows[0];
        if (password !== user.password_hash) return res.status(401).json({ error: 'Invalid credentials' });
        const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
        res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
    } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

const authenticate = (req: any, res: any, next: any) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Unauthorized' });
    try { req.user = jwt.verify(token, JWT_SECRET); next(); } catch { res.status(401).json({ error: 'Invalid token' }); }
};

app.post('/api/products', authenticate, async (req: any, res) => {
    if (req.user.role !== 'vendor' && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    const { name, description, price, vendor_id, variant_name, sku, initial_stock } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const prodRes = await client.query('INSERT INTO products (vendor_id, name, description, price) VALUES ($1, $2, $3, $4) RETURNING id', [vendor_id, name, description, price]);
        const productId = prodRes.rows[0].id;
        const varRes = await client.query('INSERT INTO product_variants (product_id, name, sku) VALUES ($1, $2, $3) RETURNING id', [productId, variant_name, sku]);
        const variantId = varRes.rows[0].id;
        await client.query('INSERT INTO inventory (variant_id, quantity) VALUES ($1, $2)', [variantId, initial_stock]);
        await client.query('COMMIT');
        res.json({ message: 'Product created', productId, variantId });
    } catch (err: any) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally { client.release(); }
});

app.get('/api/products', async (req, res) => {
    const result = await pool.query(`
        SELECT p.id, p.name, p.price, p.description, v.id as vendor_id, v.name as vendor_name, pv.id as variant_id, pv.name as variant_name, i.quantity
        FROM products p JOIN vendors v ON p.vendor_id = v.id
        JOIN product_variants pv ON pv.product_id = p.id
        LEFT JOIN inventory i ON i.variant_id = pv.id
        WHERE p.status = 'active'
    `);
    res.json(result.rows);
});

app.get('/api/cart', authenticate, async (req: any, res) => {
    const cartRes = await pool.query("SELECT id FROM carts WHERE customer_id = $1 AND status = 'active'", [req.user.id]);
    if (cartRes.rows.length === 0) return res.json([]);
    const cartId = cartRes.rows[0].id;
    const items = await pool.query(`
        SELECT ci.id, ci.quantity, pv.id as variant_id, pv.name as variant_name, p.name as product_name, p.price, p.vendor_id
        FROM cart_items ci JOIN product_variants pv ON ci.variant_id = pv.id
        JOIN products p ON pv.product_id = p.id WHERE ci.cart_id = $1
    `, [cartId]);
    res.json(items.rows);
});

app.post('/api/cart/add', authenticate, async (req: any, res) => {
    const { variant_id, quantity } = req.body;
    let cartRes = await pool.query("SELECT id FROM carts WHERE customer_id = $1 AND status = 'active'", [req.user.id]);
    let cartId;
    if (cartRes.rows.length === 0) {
        const newCart = await pool.query("INSERT INTO carts (customer_id) VALUES ($1) RETURNING id", [req.user.id]);
        cartId = newCart.rows[0].id;
    } else { cartId = cartRes.rows[0].id; }
    await pool.query('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)', [cartId, variant_id, quantity]);
    res.json({ message: 'Added to cart' });
});

app.post('/api/checkout', authenticate, async (req: any, res) => {
    const { idempotency_key } = req.body;
    if (!idempotency_key) return res.status(400).json({ error: 'idempotency_key is required' });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const existingOrder = await client.query('SELECT id FROM orders WHERE idempotency_key = $1', [idempotency_key]);
        if (existingOrder.rows.length > 0) throw new Error('This checkout has already been processed.');

        const cartRes = await client.query("SELECT id FROM carts WHERE customer_id = $1 AND status = 'active'", [req.user.id]);
        if (cartRes.rows.length === 0) throw new Error('Cart is empty');
        const cartId = cartRes.rows[0].id;

        const cartItems = await client.query(`
            SELECT ci.quantity, pv.id as variant_id, p.price, p.vendor_id
            FROM cart_items ci JOIN product_variants pv ON ci.variant_id = pv.id
            JOIN products p ON pv.product_id = p.id WHERE ci.cart_id = $1
        `, [cartId]);
        if (cartItems.rows.length === 0) throw new Error('Cart is empty');

        const vendorGroups = cartItems.rows.reduce((acc: any, item: any) => {
            if (!acc[item.vendor_id]) acc[item.vendor_id] = [];
            acc[item.vendor_id].push(item);
            return acc;
        }, {});

        for (const [vendorId, items] of Object.entries(vendorGroups)) {
            let orderTotal = 0;
            const orderIdRes = await client.query(
                'INSERT INTO orders (customer_id, vendor_id, total_amount, idempotency_key) VALUES ($1, $2, $3, $4) RETURNING id',
                [req.user.id, vendorId, 0, `${idempotency_key}-${vendorId}`]
            );
            const orderId = orderIdRes.rows[0].id;

            for (const item of (items as any[])) {
                const invRes = await client.query('SELECT quantity FROM inventory WHERE variant_id = $1 FOR UPDATE', [item.variant_id]);
                const availableStock = invRes.rows[0]?.quantity || 0;
                if (availableStock < item.quantity) throw new Error(`Insufficient stock for variant ${item.variant_id}`);
                await client.query('UPDATE inventory SET quantity = quantity - $1 WHERE variant_id = $2', [item.quantity, item.variant_id]);
                await client.query('INSERT INTO order_items (order_id, variant_id, quantity, price_at_purchase) VALUES ($1, $2, $3, $4)', [orderId, item.variant_id, item.quantity, item.price]);
                orderTotal += (item.price * item.quantity);
            }
            await client.query('UPDATE orders SET total_amount = $1 WHERE id = $2', [orderTotal, orderId]);
        }
        await client.query("UPDATE carts SET status = 'completed' WHERE id = $1", [cartId]);
        await client.query('COMMIT');
        await logAction(req.user.id, `Checked out successfully with idempotency key ${idempotency_key}`);
        res.json({ message: 'Checkout successful! Orders split by vendor.' });
    } catch (err: any) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message });
    } finally { client.release(); }
});

app.listen(8108, () => console.log('Marketplace API running on port 8108'));
