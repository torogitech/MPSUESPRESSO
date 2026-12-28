-- MPSU Espresso — Supabase PostgreSQL Schema & Row-Level Security
-- Run this script once in your Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor).

-- 1. Tables
CREATE TABLE IF NOT EXISTS public.users (
  uid text PRIMARY KEY,
  username text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff')),
  email text,
  photo_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id text PRIMARY KEY,
  name text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  category text NOT NULL,
  image text NOT NULL DEFAULT '',
  stock integer NOT NULL DEFAULT 0,
  description text,
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_available boolean NOT NULL DEFAULT true,
  unavailable_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tables (
  id text PRIMARY KEY,
  number integer NOT NULL UNIQUE,
  name text,
  seats integer NOT NULL DEFAULT 4,
  occupied_seats integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Empty' CHECK (status IN ('Empty', 'Reserved', 'Occupied')),
  active_order jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.orders (
  id text PRIMARY KEY,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric NOT NULL DEFAULT 0,
  timestamp bigint NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'gcash', 'bank_transfer', 'debit_credit')),
  payment_status text CHECK (payment_status IN ('pending', 'awaiting_cash', 'paid')),
  status text NOT NULL CHECK (status IN ('completed', 'cancelled')),
  customer_name text,
  notes text,
  payment_details jsonb,
  discount_amount numeric,
  discount_details text,
  additional_amount numeric,
  amount_tendered numeric,
  change_amount numeric,
  uid text,
  processed_by text,
  table_number integer,
  customer_order_status text CHECK (customer_order_status IN ('cancellable', 'pending', 'confirmed', 'ready', 'delivered', 'paid')),
  cancel_deadline bigint,
  type text CHECK (type IN ('dine_in', 'takeout', 'reservation')),
  stock_deducted boolean NOT NULL DEFAULT false,
  stock_deducted_items jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_orders_timestamp ON public.orders (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_orders_table_number ON public.orders (table_number);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id text PRIMARY KEY,
  timestamp bigint NOT NULL,
  action text NOT NULL,
  details text NOT NULL,
  user_info jsonb NOT NULL,
  category text NOT NULL CHECK (category IN ('transaction', 'inventory', 'table', 'system', 'profile'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs (timestamp DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY,
  recipient text NOT NULL,
  subject text NOT NULL,
  content text NOT NULL,
  timestamp bigint NOT NULL,
  status text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id text PRIMARY KEY,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('Ingredients', 'Utilities', 'Supplies', 'Payroll', 'Maintenance', 'Other')),
  amount numeric NOT NULL CHECK (amount > 0),
  date text NOT NULL,
  notes text,
  recorded_by text,
  created_at bigint NOT NULL,
  ingredient_name text,
  grams numeric,
  remaining_grams numeric,
  deducted_grams numeric,
  source_order_id text
);

CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON public.expenses (created_at DESC);

CREATE TABLE IF NOT EXISTS public.inventory_balances (
  id text PRIMARY KEY,
  product_id text NOT NULL,
  product_name text NOT NULL,
  category text NOT NULL,
  unit_cost numeric NOT NULL DEFAULT 0,
  selling_price numeric NOT NULL DEFAULT 0,
  beginning_qty numeric NOT NULL DEFAULT 0,
  beginning_value numeric NOT NULL DEFAULT 0,
  updated_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.sales_losses (
  id text PRIMARY KEY,
  title text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('Spoilage / Expired', 'Kitchen Waste / Spillage', 'Stock Shortage', 'Damaged / Unfulfilled', 'Other')),
  product_id text,
  product_name text,
  quantity numeric NOT NULL DEFAULT 0,
  loss_amount numeric NOT NULL DEFAULT 0,
  date text NOT NULL,
  notes text,
  recorded_by text,
  created_at bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_losses_created_at ON public.sales_losses (created_at DESC);

-- 2. Helper Functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    lower(COALESCE(auth.jwt() ->> 'email', '')) = 'igorotcoders@gmail.com'
    OR EXISTS (
      SELECT 1
      FROM public.users
      WHERE uid = auth.uid()::text
        AND role = 'admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stocks(deltas jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item jsonb;
  pid text;
  qty_delta integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to adjust inventory stock';
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(COALESCE(deltas, '[]'::jsonb))
  LOOP
    pid := item ->> 'productId';
    qty_delta := COALESCE((item ->> 'delta')::integer, 0);
    IF pid IS NOT NULL AND qty_delta <> 0 THEN
      UPDATE public.products
      SET stock = GREATEST(0, stock - qty_delta),
          updated_at = now()
      WHERE id = pid;
    END IF;
  END LOOP;
END;
$$;

-- 3. Row-Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_losses ENABLE ROW LEVEL SECURITY;

-- Users policies
DROP POLICY IF EXISTS "users_select_self_or_admin" ON public.users;
CREATE POLICY "users_select_self_or_admin" ON public.users
  FOR SELECT USING (auth.uid()::text = uid OR public.is_admin());

DROP POLICY IF EXISTS "users_insert_self_or_admin" ON public.users;
CREATE POLICY "users_insert_self_or_admin" ON public.users
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
      auth.uid()::text = uid
      AND (role = 'staff' OR lower(COALESCE(auth.jwt() ->> 'email', '')) = 'igorotcoders@gmail.com')
    )
  );

DROP POLICY IF EXISTS "users_update_self_or_admin" ON public.users;
CREATE POLICY "users_update_self_or_admin" ON public.users
  FOR UPDATE USING (auth.uid()::text = uid OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      auth.uid()::text = uid
      AND (role = 'staff' OR lower(COALESCE(auth.jwt() ->> 'email', '')) = 'igorotcoders@gmail.com')
    )
  );

DROP POLICY IF EXISTS "users_delete_admin" ON public.users;
CREATE POLICY "users_delete_admin" ON public.users
  FOR DELETE USING (public.is_admin());

-- Products policies
DROP POLICY IF EXISTS "products_read_all" ON public.products;
CREATE POLICY "products_read_all" ON public.products
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "products_write_authenticated" ON public.products;
CREATE POLICY "products_write_authenticated" ON public.products
  FOR ALL USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- Tables policies
DROP POLICY IF EXISTS "tables_read_all" ON public.tables;
CREATE POLICY "tables_read_all" ON public.tables
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "tables_insert_authenticated" ON public.tables;
CREATE POLICY "tables_insert_authenticated" ON public.tables
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "tables_update_pos_or_customer" ON public.tables;
CREATE POLICY "tables_update_pos_or_customer" ON public.tables
  FOR UPDATE USING (true)
  WITH CHECK (
    auth.uid() IS NOT NULL
    OR (occupied_seats >= 0 AND occupied_seats <= seats AND status IN ('Empty', 'Occupied', 'Reserved'))
  );

DROP POLICY IF EXISTS "tables_delete_authenticated" ON public.tables;
CREATE POLICY "tables_delete_authenticated" ON public.tables
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Orders policies (Customer QR ordering + POS staff settlement)
DROP POLICY IF EXISTS "orders_read_all" ON public.orders;
CREATE POLICY "orders_read_all" ON public.orders
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "orders_insert_all" ON public.orders;
CREATE POLICY "orders_insert_all" ON public.orders
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "orders_update_all" ON public.orders;
CREATE POLICY "orders_update_all" ON public.orders
  FOR UPDATE USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "orders_delete_admin" ON public.orders;
CREATE POLICY "orders_delete_admin" ON public.orders
  FOR DELETE USING (public.is_admin());

-- Audit logs policies
DROP POLICY IF EXISTS "audit_logs_read_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_read_admin" ON public.audit_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_authenticated" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "audit_logs_delete_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_delete_admin" ON public.audit_logs
  FOR DELETE USING (public.is_admin());

-- Notifications policies
DROP POLICY IF EXISTS "notifications_authenticated" ON public.notifications;
CREATE POLICY "notifications_authenticated" ON public.notifications
  FOR ALL USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- Expenses, Inventory Balances, Sales Losses (Admin only)
DROP POLICY IF EXISTS "expenses_admin_all" ON public.expenses;
CREATE POLICY "expenses_admin_all" ON public.expenses
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "inventory_balances_admin_all" ON public.inventory_balances;
CREATE POLICY "inventory_balances_admin_all" ON public.inventory_balances
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "sales_losses_admin_all" ON public.sales_losses;
CREATE POLICY "sales_losses_admin_all" ON public.sales_losses
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Schema, Table, Sequence & Function Grants (required alongside RLS)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO authenticated;
GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, UPDATE ON public.tables TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tables TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.orders TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_balances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_losses TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stocks(jsonb) TO authenticated;

-- 5. Enable Realtime Replication
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE
    public.products,
    public.tables,
    public.orders,
    public.users,
    public.audit_logs,
    public.expenses,
    public.inventory_balances,
    public.sales_losses;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
