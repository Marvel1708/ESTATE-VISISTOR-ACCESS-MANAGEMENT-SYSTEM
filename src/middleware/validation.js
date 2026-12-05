import { body, validationResult } from 'express-validator';

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const allMessages = errors
      .array()
      .map((err) => err.msg)
      .join(' ');
    return res.status(400).json({
      status: 'error',
      message: allMessages,
      errors: errors.array(),
    });
  }
  next();
};



export const validateRegister = [
  body('fullName').trim().isLength({ min: 2 }).withMessage('Full name must be at least 2 characters.'),
  body('phoneNumber')
    .notEmpty()
    .withMessage('Phone number is required.')
    .custom((v) => [10, 11, 13].includes(v.toString().replace(/\D/g, '').length))
    .withMessage('Please provide a valid 11-digit Nigerian phone number.'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Enter an email address')
    .isEmail()
    .withMessage('Please enter a valid email address'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long.'),
  validate,
];

export const validateLogin = [
  body('phoneNumber').notEmpty().withMessage('Email, phone number, or username is required.'),
  body('password').notEmpty().withMessage('Password is required.'),
  validate,
];

export const validateResetPassword = [
  body('token').optional().isString(),
  body('email').optional().isEmail().withMessage('Please enter a valid email address'),
  body('otpCode').optional().isLength({ min: 6, max: 6 }).withMessage('OTP code must be 6 digits.'),
  body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters long.'),
  body('confirmPassword')
    .notEmpty()
    .withMessage('Please confirm your new password.')
    .custom((value, { req }) => value === req.body.newPassword)
    .withMessage('New password and confirm password do not match.'),
  validate,
];

export const validateChangePassword = [
  body('currentPassword').notEmpty().withMessage('Current password is required.'),
  body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters long.'),
  body('confirmPassword')
    .notEmpty()
    .withMessage('Please confirm your new password.')
    .custom((value, { req }) => value === req.body.newPassword)
    .withMessage('New password and confirm password do not match.'),
  validate,
];



