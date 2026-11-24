# Service request update

The existing customer service form now displays automatic request date/time in IST, the nature of the problem, and checkboxes for installed/registered products linked to the verified customer. Product names, numbers and models come from server records. Tickets save immutable selected-product snapshots alongside their original server-created timestamp. Existing tickets remain readable through a fallback to their machine record.

Added GET /api/tickets/products and the optional affectedMachineIds array on POST /api/tickets. Omitted arrays retain the original single-machine behavior; explicit empty arrays are rejected. Up to 25 owned products can be selected. Foreign-customer products and uninstalled machines are rejected. Verification stays bound to the original scanned machine/customer; the server independently checks the customer relationship and phone verification before offering related products. Repeated submissions reuse the existing idempotency key.

Selected products appear in staff ticket lists/details, engineer cards, customer tracking, machine histories and Excel exports. Added the affectedProducts embedded snapshot and a machine/history index without migrating or deleting existing data.

Customer product cards now show product names/numbers rather than QR stickers or codes. The staff customer page uses GET /api/sales/customers/:id/products so products without QR images also appear. QR generation, sticker management and scanning/verification remain available in their existing administrative workflows.

Validation: production build passed. Isolated service-product and QR privacy tests passed, covering timestamps, ownership, forbidden products, snapshots, retries and old authentication protections. Browser checks verified selection of two products, submission, timestamp display and removal of customer QR displays.

## QR customer portal and OTP follow-up

The service request form is now connected to both legacy /m/:machineCode/customer and the newer /q/:code portal. After customer verification, the QR portal shows Raise a service request and View my service requests. QR-bound sessions revalidate current assignment/version and phone ownership on every ticket/product request. CRM customers can submit tickets without creating a duplicate registered-customer record; tickets use an optional salesCustomer relationship and staff views resolve the customer name safely. Existing registered-customer tickets retain their relationship and behavior.

The workspace has development mode enabled with neither MSG91 nor Twilio configured (credential values were not printed). SMS is therefore not connected here. OTP responses now say when delivery is development-only; development codes are shown only in development. Production without a configured SMS provider returns 503 instead of claiming an SMS was sent. Real SMS still requires approved provider credentials/templates in the deployment environment. No SMS provider was configured and no real SMS was sent during implementation or testing.
