-- PostgreSQL / Supabase Production Reference Schema (Integer Paise + Per-Variant GST + Price Audit)
-- Mirrors live SQLite schema in src/server/db.ts (Res ID: 19841785)

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK (category IN ('cool_cakes', 'cakes', 'pastries', 'puffs', 'breads', 'biscuits', 'snacks')),
  image_url TEXT NOT NULL,
  is_eggless_available BOOLEAN DEFAULT true,
  is_vegan BOOLEAN DEFAULT false,
  is_gluten_free BOOLEAN DEFAULT false,
  lead_time_hours INT DEFAULT 2,
  is_available BOOLEAN DEFAULT true,
  is_featured BOOLEAN DEFAULT false,
  tasting_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  price_paise INT NOT NULL CHECK (price_paise >= 0),
  tax_rate_bps INT NOT NULL DEFAULT 500 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
  stock_remaining INT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS price_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  variant_label TEXT NOT NULL,
  old_price_paise INT NOT NULL,
  new_price_paise INT NOT NULL,
  old_tax_rate_bps INT NOT NULL,
  new_tax_rate_bps INT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  changed_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  tracking_token TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('DELIVERY', 'PICKUP')),
  delivery_address JSONB,
  delivery_slot TIMESTAMPTZ NOT NULL,
  promo_code TEXT,
  discount_paise INT NOT NULL DEFAULT 0,
  subtotal_paise INT NOT NULL,
  tax_paise INT NOT NULL,
  delivery_fee_paise INT NOT NULL,
  total_paise INT NOT NULL,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  payment_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (payment_status IN ('PENDING_PAYMENT', 'PAID', 'FAILED', 'REFUNDED')),
  fulfillment_status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT'
    CHECK (fulfillment_status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  variant_id UUID REFERENCES product_variants(id),
  product_name_snapshot TEXT NOT NULL,
  variant_label_snapshot TEXT NOT NULL,
  unit_price_paise INT NOT NULL,
  tax_rate_bps INT NOT NULL DEFAULT 500,
  quantity INT NOT NULL CHECK (quantity > 0),
  is_eggless BOOLEAN DEFAULT false,
  custom_message TEXT
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT now()
);
