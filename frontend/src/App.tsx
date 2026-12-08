import { useState, useEffect } from 'react';
import './App.css';

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [email, setEmail] = useState('customer1@market.com');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');
  
  const [activeTab, setActiveTab] = useState('storefront');
  const [products, setProducts] = useState<any[]>([]);
  const [cart, setCart] = useState<any[]>([]);
  const [toast, setToast] = useState<{msg: string, type: 'success'|'error'} | null>(null);

  const showToast = (msg: string, type: 'success'|'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const fetchProducts = async () => {
    const res = await fetch('http://localhost:8108/api/products');
    if (res.ok) setProducts(await res.json());
  };

  const fetchCart = async () => {
    if (!token) return;
    const res = await fetch('http://localhost:8108/api/cart', { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) setCart(await res.json());
  };

  useEffect(() => { fetchProducts(); fetchCart(); }, [token]);

  const handleLogin = async (e: any) => {
    e.preventDefault();
    try {
      const res = await fetch('http://localhost:8108/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setToken(data.token); localStorage.setItem('token', data.token); setError('');
      showToast("Logged in!");
    } catch (err: any) { setError(err.message); }
  };

  const addToCart = async (variant_id: number) => {
    if (!token) return showToast("Please login first", "error");
    try {
      await fetch('http://localhost:8108/api/cart/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ variant_id, quantity: 1 })
      });
      showToast("Added to cart!");
      fetchCart();
    } catch (err) { showToast("Failed to add to cart", "error"); }
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return showToast("Cart is empty", "error");
    const idempotency_key = crypto.randomUUID();
    try {
      const res = await fetch('http://localhost:8108/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ idempotency_key })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast("Checkout successful! Order split by vendor.");
      fetchCart();
      fetchProducts();
    } catch (err: any) { showToast(err.message, "error"); }
  };

  const toastStyle = {
    position: 'fixed' as const, top: '20px', right: '20px', padding: '12px 24px',
    borderRadius: '8px', color: 'white', fontWeight: 'bold' as const, zIndex: 1000,
    backgroundColor: toast?.type === 'error' ? '#ef4444' : '#22c55e'
  };

  if (!token) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#f8fafc' }}>
        {toast && <div style={toastStyle}>{toast.msg}</div>}
        <form onSubmit={handleLogin} style={{ backgroundColor: 'white', padding: '40px', borderRadius: '8px', boxShadow: '0 4px 6px rgba(0,0,0,0.1)', width: '300px' }}>
          <h2 style={{ textAlign: 'center', color: '#1e293b' }}>Marketplace Login</h2>
          {error && <p style={{ color: 'red', textAlign: 'center', fontSize: '14px' }}>{error}</p>}
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" style={{ width: '100%', padding: '10px', marginBottom: '15px', borderRadius: '4px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" style={{ width: '100%', padding: '10px', marginBottom: '20px', borderRadius: '4px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
          <button type="submit" style={{ width: '100%', padding: '12px', backgroundColor: '#0ea5e9', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>Login</button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ padding: '30px', fontFamily: 'sans-serif', backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      {toast && <div style={toastStyle}>{toast.msg}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
        <h1 style={{ color: '#0f172a', margin: 0 }}>?? Marketplace</h1>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={() => setActiveTab('storefront')} style={{ padding: '8px 16px', backgroundColor: activeTab === 'storefront' ? '#0ea5e9' : '#e2e8f0', color: activeTab === 'storefront' ? 'white' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Storefront</button>
          <button onClick={() => setActiveTab('cart')} style={{ padding: '8px 16px', backgroundColor: activeTab === 'cart' ? '#0ea5e9' : '#e2e8f0', color: activeTab === 'cart' ? 'white' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Cart ({cart.length})</button>
          <button onClick={() => { setToken(''); localStorage.removeItem('token'); }} style={{ padding: '8px 16px', backgroundColor: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Logout</button>
        </div>
      </div>

      {activeTab === 'storefront' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '20px' }}>
          {products.map(p => (
            <div key={p.id} style={{ backgroundColor: 'white', padding: '20px', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
              <h3 style={{ margin: '0 0 5px 0' }}>{p.name}</h3>
              <p style={{ margin: '0 0 10px 0', color: '#64748b', fontSize: '14px' }}>Sold by: {p.vendor_name}</p>
              <p style={{ margin: '0 0 10px 0', color: '#475569', fontSize: '14px' }}>{p.description}</p>
              <h4 style={{ margin: '0 0 5px 0', fontSize: '20px' }}>${p.price}</h4>
              <p style={{ margin: '0 0 15px 0', color: p.quantity > 0 ? '#22c55e' : '#ef4444', fontSize: '13px' }}>
                {p.quantity > 0 ? `${p.quantity} in stock` : 'Out of stock'}
              </p>
              <button onClick={() => addToCart(p.variant_id)} disabled={p.quantity <= 0} style={{ width: '100%', padding: '10px', backgroundColor: p.quantity > 0 ? '#0ea5e9' : '#94a3b8', color: 'white', border: 'none', borderRadius: '4px', cursor: p.quantity > 0 ? 'pointer' : 'not-allowed' }}>
                Add to Cart
              </button>
            </div>
          ))}
          {products.length === 0 && <p>No products available.</p>}
        </div>
      )}

      {activeTab === 'cart' && (
        <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
          <h2 style={{ marginTop: 0 }}>Your Cart</h2>
          {cart.length === 0 ? <p>Your cart is empty.</p> : (
            <>
              {cart.map(item => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '15px 0', borderBottom: '1px solid #e2e8f0' }}>
                  <div>
                    <strong>{item.product_name}</strong> ({item.variant_name})
                    <p style={{ margin: '5px 0 0 0', color: '#64748b', fontSize: '14px' }}>Qty: {item.quantity}</p>
                  </div>
                  <div style={{ fontWeight: 'bold' }}>${(item.price * item.quantity).toFixed(2)}</div>
                </div>
              ))}
              <button onClick={handleCheckout} style={{ width: '100%', padding: '15px', marginTop: '20px', backgroundColor: '#22c55e', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}>
                Checkout (Split by Vendor)
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
