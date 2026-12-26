export function resolveLang(req) {
  const q = req.query && typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : '';
  if (q === 'id' || q === 'en') return q;
  const cookie = (req.headers.cookie || '').match(/(?:^|;\s*)lang=([a-z]{2})/i);
  if (cookie && (cookie[1] === 'id' || cookie[1] === 'en')) return cookie[1];
  const al = (req.headers['accept-language'] || '').toLowerCase();
  if (al.startsWith('id')) return 'id';
  return 'en';
}
