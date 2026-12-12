import express from 'express';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

const PORT = Number(process.env.PORT) || 3000;
const R2_BASE_URL = 'https://pub-ef1e999e30fa47c19d101dcc49951511.r2.dev';

const ALLOWED_R2_FILES = new Set<string>([
  'ANDREE_pbr.glb',
  'Hanako_.glb',
  'JULU_pbr.glb',
  'MIKA.glb',
  'NUKU.glb',
  'YUKA.glb',
  'Female_Animations.glb',
  'Pistol_Animations.glb',
  'Rifle_Animations.glb',
  'Crouch_Animations.glb',
]);

const MAX_PROXY_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MiB cap (safely under Cloud Run 32 MiB response limit)

function parseChunkQuery(
  rawStart: unknown,
  rawEnd: unknown,
): { start: number; end: number } | { error: string } | null {
  if (rawStart === undefined && rawEnd === undefined) {
    return null;
  }
  if (typeof rawStart !== 'string' || typeof rawEnd !== 'string') {
    return { error: 'Both start and end byte offsets are required' };
  }
  if (!/^\d+$/.test(rawStart) || !/^\d+$/.test(rawEnd)) {
    return { error: 'Invalid byte range parameters' };
  }
  const start = Number(rawStart);
  const end = Number(rawEnd);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
    return { error: 'Byte range out of bounds' };
  }
  if (end - start + 1 > MAX_PROXY_CHUNK_BYTES) {
    return { error: `Requested chunk exceeds ${MAX_PROXY_CHUNK_BYTES} byte limit` };
  }
  return { start, end };
}

function parseTotalLengthFromContentRange(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/bytes\s+\d+-\d+\/(\d+)/i);
  return match ? match[1] : null;
}

async function startServer(): Promise<void> {
  const app = express();

  app.get('/api/r2/:filename', async (req, res) => {
    const filename = req.params.filename;
    if (!ALLOWED_R2_FILES.has(filename)) {
      res.status(404).json({ error: 'Unknown R2 asset' });
      return;
    }

    const chunkRange = parseChunkQuery(req.query.start, req.query.end);
    if (chunkRange && 'error' in chunkRange) {
      res.status(400).json({ error: chunkRange.error });
      return;
    }

    const controller = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', handleClose);

    try {
      const upstreamUrl = `${R2_BASE_URL}/${encodeURIComponent(filename)}`;
      const upstreamHeaders: Record<string, string> = {};
      if (chunkRange) {
        upstreamHeaders.Range = `bytes=${chunkRange.start}-${chunkRange.end}`;
      }

      const upstream = await fetch(upstreamUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
        signal: controller.signal,
      });

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `Upstream R2 HTTP ${upstream.status}`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'model/gltf-binary';
      const contentLength = upstream.headers.get('content-length');
      const totalLength =
        parseTotalLengthFromContentRange(upstream.headers.get('content-range')) ?? contentLength;
      const etag = upstream.headers.get('etag');

      res.setHeader('Content-Type', contentType);
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      if (totalLength) {
        res.setHeader('X-Total-Length', totalLength);
      }
      if (etag) {
        res.setHeader('ETag', etag);
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-R2-Proxy', '1');

      if (req.method === 'HEAD' || !upstream.body) {
        res.status(200).end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream<Uint8Array>);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).json({ error: 'Proxy stream interrupted' });
        } else {
          res.destroy();
        }
      });
      res.status(200);
      nodeStream.pipe(res);
    } catch (err) {
      if (controller.signal.aborted || res.writableEnded) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Upstream fetch failed';
      if (!res.headersSent) {
        res.status(502).json({ error: `Proxy unreachable: ${msg}` });
      }
    } finally {
      res.off('close', handleClose);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Frosthold server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
