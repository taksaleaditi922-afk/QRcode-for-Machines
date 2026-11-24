# Approved estimate artwork

These two static PNG sections were extracted at 300 dpi from the quotation PDF supplied by the user, `Kitara Garages Private Limited Warangal _1638_16-11-2026.pdf`.

- `letterhead.png`: Estimate heading, company logo and seller details only.
- `bank-terms-signatory.png`: Company bank details, payment QR, original terms and authorized signatory block only.

Neither asset contains the reference customer's name, address, phone number, GSTIN, estimate number or prices. Those fields are generated separately from the selected quotation. The source PDF itself is not embedded in generated documents, which prevents another recipient's hidden text from being carried into a new estimate.

The reference terms are also stored in `shared/quotation-template.json` for new quotation drafts. Unchanged terms use the original artwork; custom terms replace only the terms column and continue onto additional pages when necessary. Existing bank and signature artwork stays unchanged.
