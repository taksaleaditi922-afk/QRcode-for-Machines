import { z } from 'zod';
import { productResourceFields } from './product-resources.js';
const amount = z.coerce.number().finite().min(0).max(100000000);
const optionalText = z.string().trim().max(4000).optional();
export const productInput = z.object({
  ...productResourceFields,
  name: z.string().trim().min(1).max(200), make: z.string().trim().max(200).default(''), model: z.string().trim().max(200).default(''),
  itemType: z.enum(['product', 'service']).default('product'), hsn: z.string().trim().regex(/^\d{0,8}$/).default(''), itemCode: z.string().trim().max(80).default(''),
  specifications: optionalText, unit: z.string().trim().min(1).max(30).default('NOS'), secondaryUnit: z.string().trim().max(30).default(''), conversionFactor: z.coerce.number().positive().max(1000000).default(1),
  price: amount, salePrice: amount.optional(), salePriceIncludesTax: z.boolean().default(false), mrp: amount.default(0), discount: amount.default(0), discountType: z.enum(['percentage', 'amount']).default('percentage'),
  wholesalePrice: amount.default(0), wholesalePriceIncludesTax: z.boolean().default(false), minWholesaleQty: z.coerce.number().int().min(0).default(0), purchasePrice: amount.default(0), purchasePriceIncludesTax: z.boolean().default(false),
  tax: z.coerce.number().min(0).max(100).default(18), stock: z.coerce.number().int().min(0).max(1000000), stockValuePrice: amount.default(0), stockAsOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), minStock: z.coerce.number().int().min(0).default(0), stockLocation: z.string().trim().max(300).default(''), batch: z.string().trim().max(100).default(''),
  image: z.object({ filename: z.string().regex(/^[a-f0-9]{32}\.(jpg|png|webp)$/), url: z.string().regex(/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/) }).nullable().optional()
}).superRefine((v, ctx) => {
  if (v.discountType === 'percentage' && v.discount > 100) ctx.addIssue({ code: 'custom', path: ['discount'], message: 'Percentage discount must be 0–100.' });
  if (v.stockAsOf && Number.isNaN(Date.parse(v.stockAsOf))) ctx.addIssue({ code: 'custom', path: ['stockAsOf'], message: 'Enter a valid stock date.' });
});
export function productData(body) {
  const parsed = productInput.safeParse(body);
  if (!parsed.success) throw Object.assign(new Error(parsed.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(' ')), { status: 422 });
  const data = parsed.data;
  data.salePrice = data.salePrice ?? data.price;
  data.price = data.salePriceIncludesTax ? Math.round(data.salePrice / (1 + data.tax / 100) * 10000) / 10000 : data.salePrice;
  if (data.itemType === 'service') { data.stock = 0; data.minStock = 0; }
  return data;
}
export function cataloguePrice(product, quantity = 1) {
  if (product.wholesalePrice > 0 && product.minWholesaleQty > 0 && quantity >= product.minWholesaleQty) return product.wholesalePriceIncludesTax ? product.wholesalePrice / (1 + product.tax / 100) : product.wholesalePrice;
  return product.price;
}
