import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import express, { Router } from 'express';
import multer from 'multer';
import { nowOf } from '../clock.ts';
import { createGhost } from '../ghosts.ts';

const hosted = process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview';
const upload = multer({
  storage: multer.diskStorage({ destination: tmpdir() }),
  limits: { fileSize: hosted ? 4_000_000 : 10 * 1024 * 1024 },
});

export const ghostsRouter = Router();

ghostsRouter.post(
  '/api/ghosts',
  express.urlencoded({ extended: false }),
  upload.single('audio'),
  async (req, res) => {
    const now = nowOf(req);
    try {
      const view = await createGhost({ fields: req.body ?? {}, file: req.file }, now);
      res.status(201).json(view);
    } finally {
      if (req.file) await rm(req.file.path, { force: true });
    }
  },
);
