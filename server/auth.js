const crypto = require('crypto');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password, hash, salt) {
  if (!hash || !salt) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash, password_salt, parent_pin_hash, parent_pin_salt, ...safe } = row;
  return {
    ...safe,
    has_parent_pin: Boolean(parent_pin_hash && parent_pin_salt)
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  sanitizeUser
};
