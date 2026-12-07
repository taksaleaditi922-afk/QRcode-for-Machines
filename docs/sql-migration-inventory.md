# Ve R database migration inventory

The app retains its existing Mongoose model declarations and uses MySQL for persistence. The existing Express API, React workflows, and public QR routes use the same contracts.

| Data area | Existing records | SQL behavior to preserve |
| --- | --- | --- |
| Identity | Users, engineers, OTP challenges | Password hashes, account status, expiration and employee identity |
| Customers and products | Registered customers, sales customers, categories, products, mapped purchases | Relationships, catalogue search, encrypted contact fields, coordinates and existing IDs |
| Sales and payments | Quotations, orders, sales roles, policy, sales audit, payment sales and payments | Atomic order conversion and stock changes, audit history, payment idempotency, refunds and minor-unit amounts |
| Service | Machines, installations, tickets, engineer notifications, QR assignments, customer visits | QR codes and ownership, assignment constraints, warranty dates, attachments and customer scoping |
| Attendance | Records, rules, shifts, profiles, leave and correction requests, holidays and mutation locks | Local work dates, open punch state, employee history and concurrent mutation protection |
| Finance and access | Attributed finance accounts and department or employee access policies | Private receipts, approval history, advances, department inheritance and permission audit |

The runtime connects to a fresh MySQL database through `MYSQL_DATABASE_URL`. The API creates its schema and administrator at startup. It retains Mongoose schemas for validation and stores records as typed JSON in the MySQL `application_documents` table. Local uploads continue to use the existing file storage.

## Application compatibility

- Keep API identifiers opaque and preserve their current format so the React UI and API validators can keep using the same contracts.
- Keep the existing encryption behavior for new customer records and the existing file storage for new uploads.
- Replace MongoDB transactions with SQL transactions that protect the same business invariants. Recreate unique and conditional indexes, search behavior, expiry handling, geographic lookups and optimistic concurrency.
- Exercise stock updates, payments, refunds, attendance summaries, permissions, warranty dates and QR access with synthetic records on the fresh SQL database before switching the backend.
