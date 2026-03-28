import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import { getPreVisitBriefs, getPreVisitBrief } from '../db/queries.js';
import { Storage } from '@google-cloud/storage';

const router = Router();

// GET /api/briefs
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const briefs = await getPreVisitBriefs(req.dbUser!.id);
    res.json({ briefs });
  } catch (err) {
    next(err);
  }
});

// GET /api/briefs/:id
router.get('/:id', requireAuth, syncUser, async (req, res, next) => {
  try {
    const brief = await getPreVisitBrief(req.params['id']!, req.dbUser!.id);
    if (!brief) {
      res.status(404).json({ error: 'Brief not found' });
      return;
    }
    res.json({ brief });
  } catch (err) {
    next(err);
  }
});

// GET /api/briefs/:id/pdf — returns a signed GCS URL valid for 15 minutes
router.get('/:id/pdf', requireAuth, syncUser, async (req, res, next) => {
  try {
    const brief = await getPreVisitBrief(req.params['id']!, req.dbUser!.id);
    if (!brief) {
      res.status(404).json({ error: 'Brief not found' });
      return;
    }

    if (!brief.gcsPdfPath) {
      res.status(202).json({ message: 'PDF is still being generated' });
      return;
    }

    const storage = new Storage();
    const bucketName = process.env['GCS_BUCKET_NAME'] ?? 'healthguard-pdfs';
    // gcsPdfPath is stored as "gs://bucket/path" — extract just the path
    const objectPath = brief.gcsPdfPath.replace(`gs://${bucketName}/`, '');

    const [signedUrl] = await storage
      .bucket(bucketName)
      .file(objectPath)
      .getSignedUrl({
        action: 'read',
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
      });

    res.json({ url: signedUrl, expiresInSeconds: 900 });
  } catch (err) {
    next(err);
  }
});

export { router as briefsRouter };
