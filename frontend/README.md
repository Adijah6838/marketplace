# 🛒 Multi-Vendor E-Commerce Marketplace

A full-stack marketplace where multiple vendors sell through one storefront.

## Tech Stack
- React, TypeScript, Vite
- Node.js, Express, TypeScript
- PostgreSQL

## Key Features
- **Multi-Vendor Cart Splitting:** Checkout automatically creates separate orders per vendor.
- **Concurrency Control:** PostgreSQL `FOR UPDATE` row locks prevent two customers from buying the same last item.
- **Idempotent Checkout:** Prevents duplicate orders from double-clicks or retries.
- **Inventory Safety:** Database `CHECK (quantity >= 0)` guarantees no negative stock.
- **Toast Notifications:** Clean UI feedback for all actions.

## How to Run
1. Create the database and apply the schema:
   ```powershell
   psql -U postgres -c "CREATE DATABASE marketplace;"
   psql -U postgres -d marketplace -f schema.sql