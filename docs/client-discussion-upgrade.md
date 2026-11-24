# Client discussion: customer, machine and payment update

## Implementation sequence and result

1. **One company QR.** `/start` is the shared public entry. Admin downloads the same QR sticker from `/admin/service/qr-codes`. Newly generated machines and QR image/PDF/ZIP exports point to this shared entry. Creating new per-customer QR batches is retired. Internal machine identifiers and old scanned links remain supported for history and installations.
2. **Current contact linking.** Primary, owner, manager, user/operator and additional named contacts are accepted as customer phone identities. Additional contacts can be added, changed and removed in Customers → Address & contact. Customer data stays behind OTP. Each request checks current contacts; removing a number removes its access, including existing customer sessions. Legacy installation phone checks also honor the currently linked CRM contacts.
3. **Duplicate review.** Normalized company name, owner name, contact number and PIN code are compared across active CRM and registered customers. Any two matching fields trigger a 409 response with the matching records. Staff can open an existing record or explicitly acknowledge that it is a separate customer, then save again. Multiple matching phone numbers still count as one field. Blank values do not count. Customer import flags and skips potential duplicates; it never overwrites an existing customer.
4. **Machine data.** Select a customer, then use Machines & coverage to add/edit catalogue product, serial number, model number, purchase date, manufacturing date, installation date and Warranty/AMC/Out of Warranty status. Admin controls mapping and editing. Machines with a historical installation date are recorded as installed; otherwise they await the engineer's installation. Historical imports do not fabricate engineer reports, selfies, attendance, orders or revenue. Engineer installation submission saves the machine's actual installation date.
5. **Import.** Import customers first using the existing CSV/XLSX customer preview. Use Sales → Customer & machine data → Import machine mappings for machine records. Download its template, use a current customer phone and a unique catalogue item code (or product ID), preview, then explicitly import valid rows. Ambiguous customers, unknown products, invalid dates and repeated serial numbers are flagged. Limits: 500 rows, 5 MB. Valid rows can be imported while invalid rows are reported; existing machines are not overwritten.
6. **Quotations and discounts.** The main sales landing page is customer/machine data. Quotation creation is available again in Sales → Quotations using the client-approved Estimate template; existing handoffs are retained. Admin configures a separate standard discount for each product in Masters → Discounts. Products without an individual rule use the configurable fallback, initially **0% until configured**. Each quotation line snapshots its product-specific limit. A line discount strictly above its own saved limit requires admin approval; an equal discount does not. Later master changes apply to new quotations and preserve existing quotation history. Admin can approve exceptional discounts separately, without creating an order or revenue. Catalogue prices and tax remain authoritative on the server.
7. **Payments.** Manual entries with reference/proof remain pending. A verified online capture also remains pending until admin approves it. Only approved payments enter confirmed revenue; pending refunds do not leak into revenue. Captured online payments must be refunded through the provider rather than rejected as an offline entry. Approval stores the administrator and approval time. Existing confirmed payments are retained.
8. **MUI.** A shared brand theme and compact MUI cards, inputs, buttons, dialogs and alerts power the new QR entry, contact list, duplicate review, machine editor, import controls and discount policy. Existing attendance/selfie controls are preserved.

## Where to use it

| Workflow | Path |
|---|---|
| Shared sticker destination | `/start` |
| Download standard company QR | `/admin/service/qr-codes` |
| Customer contacts and machine editor | `/admin/customers` |
| Machine import and discount exceptions | `/admin/sales` |
| Unified Masters | `/admin/masters` |
| Per-product discount rules | `/admin/masters/discounts` |
| Product categories and subcategories | `/admin/masters/product-categories` |
| Customer categories and subcategories | `/admin/masters/customer-categories` |
| Products, pricing, stock and item codes | `/admin/masters/products` |
| Engineer customer/serial lookup | `/engineer/installation` |
| Pending payments and approvals | `/admin/sales/payments` |

## Configuration and operational notes

- Set `PUBLIC_APP_URL` to the permanent HTTPS company/app address **before printing stickers**. Local development defaults to localhost, which cannot be scanned from another phone as a deployed address.
- GPS is captured on the shared entry when browser permission is available, and saved with submitted service requests. Phone verification remains available if location is denied. GPS is recorded evidence; the shared entry does not impose a new geofence. Existing admin-set attendance geofences continue to enforce their configured locations.
- Production OTP requires the existing MSG91 or Twilio configuration. Local development displays the code only in development mode.
- Existing unique stickers are not deleted or automatically reassigned. Their old links continue to work; replacements can use the company sticker.
- No customer lists or machine history were bulk-migrated or deleted as part of this source update.

## Verification

Production client build passed. Isolated MongoDB checks cover duplicate normalization/review, current-contact access and removal, shared QR URLs, machine mapping, CSV preview/commit, policy conflicts and discount thresholds, staff authorization, legacy QR/ticket compatibility, installation persistence and payment capture/admin approval/refunds. Browser visual review could not run because the Computer Use browser host was unavailable. No visual QA is claimed.

MUI integration follows the official [installation](https://mui.com/material-ui/getting-started/installation/) and [theming](https://mui.com/material-ui/customization/theming/) guidance.

## Unified Masters follow-up

- The sidebar now has one admin-only Masters entry with Products, Product Categories, Customer Categories and Discounts tabs. Old product/category URLs redirect into this area.
- Product categories and subcategories use their own taxonomy, separate from customer classifications, and are selectable on the product form. Category renaming preserves existing product assignments.
- Each product has an optional standard discount override from 0–100%. Use default removes the override; an explicit 0% remains a real rule. Updates are audited and reject stale product versions.
- Discount master supports product/code/model search and pagination. Approval compares every quotation line against that product’s server-derived saved limit, including mixed-product quotations. Client-supplied limits are ignored.
- The standalone Sales discount configuration panel is removed. Sales retains exceptional-discount review; configuration is managed centrally in Masters.

## Dashboard layout update

- Main dashboard (`/admin`): selected-period confirmed payment revenue, completed installations, service pipeline and activity trends, alongside current active-ticket and fleet totals. Includes machine status distribution, pending payments, approved expenses and recent requests. Financial cards are admin-only; payment revenue and the separate expense ledger are not combined into a profit figure.
- Service dashboard (`/admin/service`): three operational counters, the oldest five active requests and compact directory links. Detailed financial reporting and fleet charts are kept on the main dashboard.
- Active requests link to the ticket list with the requested ticket preselected in search. Failed reports display unavailable states rather than presenting missing data as zero.
- Dashboard integration checks cover staff permissions, unassigned-ticket counts, active queues, CRM customer names and date-range totals; rendering checks cover the split between the detailed main view and minimal service view.

- Main dashboard now prominently displays Revenue by salesperson beneath the summary cards, using the same selected reporting period. It lists approved receipts, refunds, net revenue and pending approval separately, with aligned amounts, a total row and per-person comparison bars. Existing approved-payment reporting is reused; pending payments are excluded from confirmed revenue.

## Reference quotation PDF update

- Admin: `/admin/sales/quotations`. Sales staff: `/sales/quotations`. Select a customer, add catalogue products/services, save and use Preview PDF or Download PDF.
- The Estimate format follows the supplied reference: original company letterhead/logo, purple table headings, recipient and estimate details, item code/HSN/unit columns, taxable value/GST/final rate/amount, tax summary, amount in words, bank/payment QR, terms and signatory block.
- Customer details, date, quotation number, products, quantities and money are generated dynamically. Existing quotation numbers are retained. New drafts default to the reference terms and a calendar three-month validity; existing custom terms remain supported.
- PDF generation happens on the server, independent of browser print settings. Saved prices and discounts remain authoritative; legacy records can fill missing descriptive catalogue metadata without changing saved prices.
- Place of supply is editable. Known intra-state supplies show CGST/SGST; known inter-state supplies show IGST; unspecified states remain labelled GST. This presentation follows [CBIC guidance](https://cbic-gst.gov.in/about-gst.html).
- Sales users can download their own saved quotations only with export permission. Discounts above the saved per-product limit must be approved before sales PDF generation. Admin discount approval is available without creating an order.
- Static artwork contains seller details only. The original customer PDF is never embedded, preventing reference-recipient data leaking into another customer’s estimate.
- Sample output: `output/pdf/quotation-reference-match.pdf`. One-item and multi-item PDFs were rendered and inspected for layout, continuation headers and totals.


## Customer payment follow-ups and refunds

- Admin and salesperson payment pages share a compact balance summary and payment history. Customer balance due is distinct from submitted receipts awaiting admin approval.
- Payment pending records an optional expected date and required follow-up note without creating a receipt or confirmed revenue. Overdue follow-ups are labelled. Sales staff can access only their own sales and payments.
- Salespeople can request a refund with amount and reason; admins can decline with a reason or record a completed offline refund. Pending requests reserve the refundable amount and do not change revenue. Completion requires confirmation that money has already been returned.
- Refund reasons, request status and admin review notes appear directly in payment history. Online refunds are performed through the provider; an admin can link a request to an existing verified matching provider refund without recording it twice. Repeated provider callbacks remain idempotent.


## Core workflow review - 24 November 2026

Priority: admin/user access, customer data, installation entry, service entry, automatic ticket registration, customer-location punches, and service report/MIS. Further SalaryBox-style attendance development is deferred.

- Access: existing admin, service, sales and engineer authentication, active-account checks, password controls and permissions verified through isolated tests.
- Customer data: linked contacts, owner/manager details, duplicate review, imports, machine ownership and contact-removal access revocation verified. Contact fields are under Address & contact.
- Installation: existing assigned engineer entry requires report, GPS and camera selfie; persisted location and owner-linked manager details verified. Installation evidence does not create payroll attendance.
- Service/tickets: customer submission creates a ticket automatically with server time and product snapshots. Shared company QR submissions now carry a stable retry key to avoid duplicate tickets after a failed response. No ticket is created merely by scanning a sticker.
- Customer visits: engineer/sales customer detail includes arrival/departure punches with fresh GPS capture and camera selfies. GPS is recorded anywhere unless an admin-assigned employee location restriction applies. Records retain the company and employee names, server times and evidence. One open visit per employee and repeat-request protection are enforced. These records are separate from daily attendance; admin/service view and export them at `/admin/service/visits`.
- Service reports/MIS: submitted reports now appear in admin ticket details and `/admin/service/reports`, with submission date/type filters, totals, engineer names, GPS/selfie evidence and Excel export. New report entries snapshot the submitting engineer rather than relying on later ticket assignments.
- Verification: existing core integration checks and targeted visit/report/ticket tests pass; production client build passes. Visual browser review could not run because the Computer Use native pipe is unavailable. Phone GPS/camera requires HTTPS; public HTTPS setup remains deferred at the user's request. Real phone GPS, camera and OTP delivery have not been certified by automated tests.
