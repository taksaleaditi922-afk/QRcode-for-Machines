import { Customer } from './models.js';
import { SalesCustomer } from './sales-models.js';
import { duplicateMatches } from './customer-identity.js';
export async function findCustomerDuplicates(candidate, excludeId) {
  const groups = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('name mobile ownerName ownerMobile managerMobile userMobile contacts pinCode'), Customer.find({ deletedAt: null }).select('name mobile ownerName ownerMobile managerMobile userMobile contacts pinCode machine')]);
  return duplicateMatches(candidate, groups.flat(), excludeId);
}
export async function requireDuplicateReview(req, res, candidate, excludeId) {
  const matches = await findCustomerDuplicates(candidate, excludeId);
  if (matches.length && req.body.duplicateReviewed !== true) {
    res.status(409).json({ message: 'Possible duplicate customer. Review the matching records before saving.', code: 'CUSTOMER_DUPLICATE', matches });
    return false;
  }
  return true;
}
