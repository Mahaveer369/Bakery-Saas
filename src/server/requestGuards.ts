import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response } from 'express';

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Only our own pages may change anything. No cookie carries a login here, so a forged request gains nothing,
 * but without this another site could still place orders or guess passwords through its visitors' browsers.
 * A caller that is not a browser sends neither header and is let through to the ordinary checks.
 */
export function refuseOtherSites(req: Request, res: Response, next: NextFunction): void {
  const site = req.get('sec-fetch-site');
  const origin = req.get('origin')?.replace(/^https?:\/\//, '');
  // Behind a proxy the address people typed is in x-forwarded-host. Another site cannot make a browser send that.
  const ours = site
    ? site === 'same-origin' || site === 'none'
    : !origin || origin === req.get('host') || origin === req.get('x-forwarded-host');
  if (READ_ONLY.has(req.method) || ours) return next();
  res.status(403).json({ error: 'This request came from another website.' });
}

/** Form posts and plain text are the bodies a browser sends to other sites without asking first. */
export function jsonOnly(req: Request, res: Response, next: NextFunction): void {
  const hasBody = req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length']) > 0;
  if (!hasBody || req.is('json')) return next();
  res.status(415).json({ error: 'Send this request as JSON.' });
}

/** Reads a JSON body of at most `limit`. A key that could change what every object inherits is refused with a 400. */
export function jsonBody(limit: string): express.RequestHandler {
  return express.json({
    limit,
    reviver: (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new SyntaxError('Refused key');
      return value;
    },
  });
}

/** Answers for whatever breaks before a route can: bad JSON, a body over its limit, broken %-encoding. */
export const apiErrors: ErrorRequestHandler = (err: { status?: number; message?: string }, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number(err?.status);
  if (status === 413) {
    res.status(413).json({ error: 'That is too much to send at once.' });
  } else if (status >= 400 && status < 500) {
    res.status(status).json({ error: 'This request could not be read.' });
  } else {
    console.error('Request failed before its route:', String(err?.message).slice(0, 300));
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};

/** A photo is what its bytes say it is, whatever its label claims. Takes a data URL that passed isValidImageDataUrl. */
export function isRealPhoto(dataUrl: string): boolean {
  const [label, base64 = ''] = dataUrl.split(',', 2);
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 16 || bytes.toString('base64') !== base64) return false;
  const hex = (start: number, end?: number) => bytes.subarray(start, end).toString('hex');
  switch (label) {
    case 'data:image/jpeg;base64':
      return hex(0, 3) === 'ffd8ff' && hex(-2) === 'ffd9';
    case 'data:image/png;base64':
      return hex(0, 8) === '89504e470d0a1a0a' && hex(-8) === '49454e44ae426082';
    case 'data:image/webp;base64':
      return (
        bytes.toString('latin1', 0, 4) === 'RIFF' &&
        bytes.toString('latin1', 8, 12) === 'WEBP' &&
        bytes.readUInt32LE(4) + 8 === bytes.length
      );
    default:
      return false;
  }
}
