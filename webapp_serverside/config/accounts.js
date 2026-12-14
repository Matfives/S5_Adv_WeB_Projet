const bcrypt = require('bcrypt');

function normalizeRole(raw) {
  const role = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (['admin', 'administrator'].includes(role)) return 'administrator';
  if (['client', 'customer'].includes(role)) return 'customer';
  if (['livreur', 'delivery driver'].includes(role)) return 'staff';
  return null;
}

function validEmail(value) {
  if (typeof value !== 'string' || value.length > 100) return false;
  const [local, domain, extra] = value.split('@');
  return extra === undefined && local.length <= 64 && !!domain && domain.includes('.') &&
    /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/i.test(local) &&
    domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part));
}

function validPassword(value) {
  return typeof value === 'string' && value.trim().length >= 12 && Buffer.byteLength(value) <= 72;
}

function problem(status, message) {
  return Object.assign(new Error(message), { status, publicMessage: message });
}

function optionalText(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > 50) {
    throw problem(400, 'Profile fields must contain at most 50 characters.');
  }
  return value.trim() || null;
}

// Shared by administrator CRUD and customer registration. Never copy a client hash.
async function accountInput(body, editing = false) {
  const name = optionalText(body.user_name);
  const type = optionalText(body.user_type);
  const role = normalizeRole(type);
  if (!name || !role) throw problem(400, 'Enter a name and a supported user role.');
  const restaurant = body.rest_id === '' || body.rest_id == null ? null : body.rest_id;
  if (restaurant !== null && (!Number.isInteger(restaurant) || restaurant < 1 || restaurant > 2147483647)) {
    throw problem(400, 'Choose a valid restaurant or no restaurant.');
  }
  const email = typeof body.user_email === 'string' ? body.user_email.trim().toLowerCase() : body.user_email;
  const password = body.password ?? '';
  if (email != null && email !== '' && !validEmail(email)) throw problem(400, 'Enter a valid email address (maximum 100 characters).');
  if (password !== '' && !validPassword(password)) throw problem(400, 'Use at least 12 non-padding password characters and at most 72 UTF-8 bytes.');
  if (role === 'staff' && (email || password)) throw problem(400, 'Delivery staff records do not have a login.');
  if (!editing && role !== 'staff' && (!email || !password)) throw problem(400, 'An email address and password are required.');
  return {
    user_name: name, user_type: type, user_email: email === undefined ? undefined : email || null,
    user_password_hash: password ? await bcrypt.hash(password, 12) : null,
    user_phone: optionalText(body.user_phone), user_birthdate: optionalText(body.user_birthdate),
    user_city: optionalText(body.user_city), rest_id: restaurant
  };
}

module.exports = { normalizeRole, validEmail, validPassword, accountInput, problem };
