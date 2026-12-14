const pool = require('../../config/database');
const { normalizeRole, problem } = require('../../config/accounts');

const SELECT = `
  SELECT u.user_id, u.user_name, u.user_email, u.user_type, u.user_phone,
         u.user_birthdate, u.user_city, u.rest_id, r.rest_name
  FROM Users u
  LEFT JOIN Restaurants r ON r.rest_id = u.rest_id
`;

async function getAllUsers() {
  const [rows] = await pool.query(SELECT + ' ORDER BY u.user_id');
  return rows;
}

async function getUserById(id, db = pool) {
  const [rows] = await db.query(SELECT + ' WHERE u.user_id = ?', [id]);
  return rows[0] || null;
}

async function createUser(u) {
  const [result] = await pool.execute(
    `INSERT INTO Users (user_name, user_email, user_password_hash, user_type, user_phone, user_birthdate, user_city, rest_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [u.user_name, u.user_email ?? null, u.user_password_hash, u.user_type, u.user_phone, u.user_birthdate, u.user_city, u.rest_id]
  );
  return getUserById(result.insertId);
}

// Lock administrator accounts in the same order before any demotion or deletion.
// Two simultaneous changes cannot both count the other admin as a survivor.
async function changeUser(id, input) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [admins] = await db.query(`
      SELECT user_id FROM Users WHERE LOWER(TRIM(user_type)) IN ('admin','administrator')
      AND user_email IS NOT NULL AND user_password_hash IS NOT NULL ORDER BY user_id FOR UPDATE`);
    const [[old]] = await db.execute(`
      SELECT user_type, user_email, user_password_hash IS NOT NULL AS hasPassword
      FROM Users WHERE user_id = ? FOR UPDATE`, [id]);
    if (!old) throw problem(404, 'User not found.');
    const previous = normalizeRole(old.user_type);
    const role = input && normalizeRole(input.user_type);
    if (previous === 'administrator' && role !== 'administrator' && !admins.some(a => a.user_id !== id)) {
      throw problem(409, 'Keep at least one administrator with login credentials.');
    }
    let saved = null;
    if (!input) {
      await db.execute('DELETE FROM Users WHERE user_id = ?', [id]);
    } else {
      if (previous !== role) {
        const [links] = await db.execute('SELECT 1 FROM serve WHERE user_id = ? OR user_id_1 = ? LIMIT 1', [id, id]);
        if (links.length) throw problem(409, 'Reassign this user’s service links before changing roles.');
      }
      const email = input.user_email === undefined ? old.user_email : input.user_email;
      const hasPassword = !!(old.hasPassword || input.user_password_hash);
      if (role === 'staff' && (hasPassword || email)) throw problem(409, 'An active login cannot become a delivery-only record.');
      if (Boolean(email) !== hasPassword || (!email && (role === 'administrator' || previous !== role))) {
        throw problem(400, 'Provide both an email and a password to activate an account. Existing logins must keep an email.');
      }
      await db.execute(`
        UPDATE Users SET user_name = ?, user_type = ?, user_email = ?,
          user_password_hash = COALESCE(?, user_password_hash),
          user_phone = ?, user_birthdate = ?, user_city = ?, rest_id = ?
        WHERE user_id = ?`,
      [input.user_name, input.user_type, email, input.user_password_hash,
        input.user_phone, input.user_birthdate, input.user_city, input.rest_id, id]);
      saved = await getUserById(id, db);
    }
    await db.commit();
    return saved;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

module.exports = { getAllUsers, getUserById, createUser, changeUser };
