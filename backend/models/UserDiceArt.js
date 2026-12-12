import pool, { generateHexId } from '../config/database.js';

const VALID_TYPES = new Set(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);

export const UserDiceArt = {
  isValidType(dieType) {
    return VALID_TYPES.has(dieType);
  },

  async upsert(userId, dieType, data, mimeType, filename, sizeBytes) {
    if (!this.isValidType(dieType)) {
      throw new Error('Invalid die type');
    }

    const id = generateHexId(16);
    const result = await pool.query(
      `INSERT INTO user_dice_art (id, user_id, die_type, data, mime_type, original_filename, size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, die_type) DO UPDATE SET
         data = EXCLUDED.data,
         mime_type = EXCLUDED.mime_type,
         original_filename = EXCLUDED.original_filename,
         size_bytes = EXCLUDED.size_bytes,
         created_at = NOW()
       RETURNING id, user_id, die_type, mime_type, original_filename, size_bytes, created_at`,
      [id, userId, dieType, data, mimeType, filename, sizeBytes]
    );
    return result.rows[0] || null;
  },

  async getByUserAndType(userId, dieType) {
    if (!this.isValidType(dieType)) return null;
    const result = await pool.query(
      `SELECT id, user_id, die_type, data, mime_type, original_filename, size_bytes, created_at
       FROM user_dice_art
       WHERE user_id = $1 AND die_type = $2`,
      [userId, dieType]
    );
    return result.rows[0] || null;
  },

  async delete(userId, dieType) {
    if (!this.isValidType(dieType)) return false;
    const result = await pool.query(
      `DELETE FROM user_dice_art WHERE user_id = $1 AND die_type = $2 RETURNING id`,
      [userId, dieType]
    );
    return result.rows.length > 0;
  },

  async listByUser(userId) {
    const result = await pool.query(
      `SELECT die_type, mime_type, original_filename, size_bytes, created_at
       FROM user_dice_art
       WHERE user_id = $1
       ORDER BY die_type ASC`,
      [userId]
    );
    return result.rows;
  }
};

export default UserDiceArt;
