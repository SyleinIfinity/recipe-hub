import { isIP } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import { AppError } from '../shared/errors.js';

export function requireOriginProxy(secret) {
  const expected = Buffer.from(secret);
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const proof = Buffer.from(req.get('x-recipe-proxy') || '');
    const ip = req.get('x-recipe-client-ip');
    if (
      proof.length !== expected.length ||
      !timingSafeEqual(expected, proof) ||
      !isIP(ip || '')
    )
      return next(new AppError(403, 'FORBIDDEN', 'Origin access denied'));
    req.verifiedClientIp = ip;
    next();
  };
}
