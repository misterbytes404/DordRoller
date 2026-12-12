import pool, { generateHexId } from '../config/database.js';

const VALID_SLOTS = new Set(['roll', 'reveal', 'nat20', 'nat1']);

export const UserSound = {
  isValidSlot(slot) {
    return VALID_SLOTS.has(slot);
  },

  async upsert(userId, slot, data, mimeType, filename, sizeBytes) {
    if (!this.isValidSlot(slot)) {
      throw new Error('Invalid sound slot');
    }

    const id = generateHexId(16);
    const result = await pool.query(
      `INSERT INTO user_sounds (id, user_id, slot, data, mime_type, original_filename, size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, slot) DO UPDATE SET
         data = EXCLUDED.data,
         mime_type = EXCLUDED.mime_type,
         original_filename = EXCLUDED.original_filename,
         size_bytes = EXCLUDED.size_bytes,
         created_at = NOW()
       RETURNING id, user_id, slot, mime_type, original_filename, size_bytes, created_at`,
      [id, userId, slot, data, mimeType, filename, sizeBytes]
    );
    return result.rows[0] || null;
  },

  async getByUserAndSlot(userId, slot) {
    if (!this.isValidSlot(slot)) return null;
    const result = await pool.query(
      `SELECT id, user_id, slot, data, mime_type, original_filename, size_bytes, created_at
       FROM user_sounds
       WHERE user_id = $1 AND slot = $2`,
      [userId, slot]
    );
    return result.rows[0] || null;
  },

  async delete(userId, slot) {
    if (!this.isValidSlot(slot)) return false;
    const result = await pool.query(
      `DELETE FROM user_sounds WHERE user_id = $1 AND slot = $2 RETURNING id`,
      [userId, slot]
    );
    return result.rows.length > 0;
  },

  async listByUser(userId) {
    const result = await pool.query(
      `SELECT slot, mime_type, original_filename, size_bytes, created_at
       FROM user_sounds
       WHERE user_id = $1
       ORDER BY slot ASC`,
      [userId]
    );
    return result.rows;
  }
};

export default UserSound;
