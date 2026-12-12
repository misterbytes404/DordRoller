import express from 'express';
import multer from 'multer';
import { authenticateToken } from './auth.js';
import { UserSound } from '../models/UserSound.js';

const router = express.Router();

const ALLOWED_MIME = new Set(['audio/mpeg', 'audio/ogg', 'audio/wav']);
const MAX_BYTES = 1024 * 1024; // 1MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid audio type. Allowed: mp3, ogg, wav'));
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

// List current user's uploaded sound slots (must be before /:userId/:slot)
router.get('/sounds/me', authenticateToken, async (req, res) => {
  try {
    const sounds = await UserSound.listByUser(req.user.id);
    res.json(sounds);
  } catch (error) {
    console.error('Error listing user sounds:', error);
    res.status(500).json({ error: 'Failed to list sounds' });
  }
});

// Upload / replace a sound for a slot
router.post(
  '/sounds/:slot',
  authenticateToken,
  (req, res, next) => {
    upload.single('sound')(req, res, (err) => handleMulterError(err, req, res, next));
  },
  async (req, res) => {
    try {
      const { slot } = req.params;
      if (!UserSound.isValidSlot(slot)) {
        return res.status(400).json({ error: 'Invalid sound slot' });
      }
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'No audio file provided' });
      }
      if (req.file.size > MAX_BYTES) {
        return res.status(400).json({ error: 'File too large (max 1MB)' });
      }
      if (!ALLOWED_MIME.has(req.file.mimetype)) {
        return res.status(400).json({ error: 'Invalid audio type. Allowed: mp3, ogg, wav' });
      }

      const filename = String(req.file.originalname || 'sound').slice(0, 255);
      const row = await UserSound.upsert(
        req.user.id,
        slot,
        req.file.buffer,
        req.file.mimetype,
        filename,
        req.file.size
      );

      res.json({
        slot: row.slot,
        mime_type: row.mime_type,
        original_filename: row.original_filename,
        size_bytes: row.size_bytes
      });
    } catch (error) {
      console.error('Error uploading sound:', error);
      res.status(500).json({ error: 'Failed to upload sound' });
    }
  }
);

// Delete a sound slot for the current user
router.delete('/sounds/:slot', authenticateToken, async (req, res) => {
  try {
    const { slot } = req.params;
    if (!UserSound.isValidSlot(slot)) {
      return res.status(400).json({ error: 'Invalid sound slot' });
    }
    const deleted = await UserSound.delete(req.user.id, slot);
    if (!deleted) {
      return res.status(404).json({ error: 'Sound not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting sound:', error);
    res.status(500).json({ error: 'Failed to delete sound' });
  }
});

// Public stream for OBS (no auth) — must be after /sounds/me
router.get('/sounds/:userId/:slot', async (req, res) => {
  try {
    const slot = String(req.params.slot || '');
    const userId = String(req.params.userId || '');

    if (!UserSound.isValidSlot(slot)) {
      return res.status(400).json({ error: 'Invalid sound slot' });
    }
    // Alphanumeric ids only (hex ids + local/dev ids like "dev-gm") — rejects path/HTML injection
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const row = await UserSound.getByUserAndSlot(userId, slot);
    if (!row || !row.data) {
      return res.status(404).json({ error: 'Sound not found' });
    }

    // Map stored mime through an allowlist constant (never echo raw DB string)
    let contentType = null;
    if (row.mime_type === 'audio/mpeg') contentType = 'audio/mpeg';
    else if (row.mime_type === 'audio/ogg') contentType = 'audio/ogg';
    else if (row.mime_type === 'audio/wav') contentType = 'audio/wav';
    if (!contentType) {
      return res.status(404).json({ error: 'Sound not found' });
    }

    const audioBuffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    res.status(200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Length', String(audioBuffer.length));
    res.end(audioBuffer);
  } catch (error) {
    console.error('Error streaming sound:', error);
    res.status(500).json({ error: 'Failed to stream sound' });
  }
});

export default router;
