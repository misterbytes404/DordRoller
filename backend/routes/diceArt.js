import express from 'express';
import multer from 'multer';
import { authenticateToken } from './auth.js';
import { UserDiceArt } from '../models/UserDiceArt.js';

const router = express.Router();

const ALLOWED_MIME = new Set(['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml']);
const MAX_BYTES = 1024 * 1024; // 1MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid image type. Allowed: png, webp, jpeg, svg'));
    }
  }
});

function handleMulterError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large (max 1MB)' });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Upload failed' });
  }
  next();
}

router.get('/dice-art/me', authenticateToken, async (req, res) => {
  try {
    const arts = await UserDiceArt.listByUser(req.user.id);
    res.json(arts);
  } catch (error) {
    console.error('Error listing dice art:', error);
    res.status(500).json({ error: 'Failed to list dice art' });
  }
});

router.post(
  '/dice-art/:dieType',
  authenticateToken,
  (req, res, next) => {
    upload.single('image')(req, res, (err) => handleMulterError(err, req, res, next));
  },
  async (req, res) => {
    try {
      const { dieType } = req.params;
      if (!UserDiceArt.isValidType(dieType)) {
        return res.status(400).json({ error: 'Invalid die type' });
      }
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'No image file provided' });
      }
      if (req.file.size > MAX_BYTES) {
        return res.status(400).json({ error: 'File too large (max 1MB)' });
      }
      if (!ALLOWED_MIME.has(req.file.mimetype)) {
        return res.status(400).json({ error: 'Invalid image type. Allowed: png, webp, jpeg, svg' });
      }

      const filename = String(req.file.originalname || 'die').slice(0, 255);
      const row = await UserDiceArt.upsert(
        req.user.id,
        dieType,
        req.file.buffer,
        req.file.mimetype,
        filename,
        req.file.size
      );

      res.json({
        die_type: row.die_type,
        mime_type: row.mime_type,
        original_filename: row.original_filename,
        size_bytes: row.size_bytes
      });
    } catch (error) {
      console.error('Error uploading dice art:', error);
      res.status(500).json({ error: 'Failed to upload dice art' });
    }
  }
);

router.delete('/dice-art/:dieType', authenticateToken, async (req, res) => {
  try {
    const { dieType } = req.params;
    if (!UserDiceArt.isValidType(dieType)) {
      return res.status(400).json({ error: 'Invalid die type' });
    }
    const deleted = await UserDiceArt.delete(req.user.id, dieType);
    if (!deleted) {
      return res.status(404).json({ error: 'Dice art not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting dice art:', error);
    res.status(500).json({ error: 'Failed to delete dice art' });
  }
});

router.get('/dice-art/:userId/:dieType', async (req, res) => {
  try {
    const dieType = String(req.params.dieType || '');
    const userId = String(req.params.userId || '');

    if (!UserDiceArt.isValidType(dieType)) {
      return res.status(400).json({ error: 'Invalid die type' });
    }
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const row = await UserDiceArt.getByUserAndType(userId, dieType);
    if (!row || !row.data) {
      return res.status(404).json({ error: 'Dice art not found' });
    }

    let contentType = null;
    if (row.mime_type === 'image/png') contentType = 'image/png';
    else if (row.mime_type === 'image/webp') contentType = 'image/webp';
    else if (row.mime_type === 'image/jpeg') contentType = 'image/jpeg';
    else if (row.mime_type === 'image/svg+xml') contentType = 'image/svg+xml';
    if (!contentType) {
      return res.status(404).json({ error: 'Dice art not found' });
    }

    const buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    res.status(200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch (error) {
    console.error('Error streaming dice art:', error);
    res.status(500).json({ error: 'Failed to stream dice art' });
  }
});

export default router;
