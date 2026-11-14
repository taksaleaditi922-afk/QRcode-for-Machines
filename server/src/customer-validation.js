import { body } from 'express-validator';
const phone = value => typeof value === 'string' ? value.trim().replace(/[\s().-]/g, '') : value;
export function customerValidators({ edit = false } = {}) {
  return [
    ...(edit ? [body('version').isInt({ min: 0 }).withMessage('Refresh this customer before saving; its record version is missing or invalid.')] : []),
    body('name').isString().withMessage('Enter the customer name.').bail().trim().isLength({ min: 2, max: 150 }).withMessage('Customer name must contain 2–150 characters.'),
    body('mobile').isString().withMessage('Enter the customer contact number.').bail().customSanitizer(phone).matches(/^\+?\d{10,15}$/).withMessage('Contact number must contain 10–15 digits. Spaces, brackets and a country code such as +91 are allowed.'),
    body('address').isString().withMessage('Enter the customer address.').bail().trim().isLength({ min: 5, max: 1000 }).withMessage('Enter the complete customer address (5–1000 characters).'),
    body('city').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }).withMessage('City must contain at most 120 characters.'),
    body('state').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }).withMessage('State must contain at most 120 characters.'),
    body('pinCode').optional({ values: 'falsy' }).isString().trim().matches(/^[A-Za-z0-9 -]{3,12}$/).withMessage('PIN code must contain 3–12 letters, numbers, spaces or hyphens.'),
    body('source').optional().isIn(['Visit', 'Phone']).withMessage('Customer source must be Visit or Phone.'),
    body('grade').optional().isIn(['A', 'B', 'C']).withMessage('Customer grade must be A, B or C.'),
    body('creditDays').optional().isInt({ min: 0, max: 365 }).withMessage('Credit days must be a whole number from 0 to 365.'),
    body('creditLimit').optional().isFloat({ min: 0, max: 100000000 }).withMessage('Credit limit must be between 0 and 100000000.'),
    body('location.latitude').optional().isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90.'),
    body('location.longitude').optional().isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180.'),
    body('email').optional({ values: 'falsy' }).trim().isEmail().withMessage('Enter a valid email address or leave it empty.'),
    body('ownerName').optional().isString().isLength({ max: 150 }).withMessage('Owner name must contain at most 150 characters.'),
    body('managerName').optional().isString().isLength({ max: 150 }).withMessage('Manager name must contain at most 150 characters.'),
    body('managerMobile').optional({ values: 'falsy' }).customSanitizer(phone).matches(/^\+?\d{10,15}$/).withMessage('Manager contact must contain 10–15 digits, or be left empty.')
  ];
}
