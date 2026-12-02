const ALLOWED_MIME_PREFIXES = ['image/', 'audio/', 'video/'] as const;
const ALLOWED_EXACT_MIMES = new Set(['application/pdf']);
const BLOCKED_MIME_TYPES = new Set([
  'image/svg+xml',
  'image/svg',
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
]);
const BLOCKED_EXTENSIONS = new Set([
  'svg',
  'html',
  'htm',
  'js',
  'mjs',
  'xml',
  'xhtml',
]);

const EXTENSIONS_BY_KIND: Record<'image' | 'audio' | 'video' | 'pdf', Set<string>> = {
  image: new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif']),
  audio: new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'webm']),
  video: new Set(['mp4', 'm4v', 'mov', 'webm']),
  pdf: new Set(['pdf']),
};

function uploadKind(contentType: string): 'image' | 'audio' | 'video' | 'pdf' | null {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.startsWith('image/')) return 'image';
  if (contentType.startsWith('audio/')) return 'audio';
  if (contentType.startsWith('video/')) return 'video';
  return null;
}

export function validateUploadRequest(filename: unknown, fileType: unknown):
  | { ok: true; safeFilename: string; contentType: string }
  | { ok: false; error: string } {
  if (typeof filename !== 'string' || !filename.trim()) {
    return { ok: false, error: 'Missing or invalid filename.' };
  }

  if (typeof fileType !== 'string' || !fileType.trim()) {
    return { ok: false, error: 'Missing or invalid fileType.' };
  }

  // Strip codec suffixes like "video/webm;codecs=vp8,opus" so S3 Content-Type signing stays clean
  const normalizedType = fileType.split(';')[0].trim().toLowerCase();
  const isAllowedType =
    !BLOCKED_MIME_TYPES.has(normalizedType) &&
    (ALLOWED_EXACT_MIMES.has(normalizedType) ||
      ALLOWED_MIME_PREFIXES.some((prefix) => normalizedType.startsWith(prefix)));

  if (!isAllowedType) {
    return { ok: false, error: `Unsupported file type: ${normalizedType}` };
  }

  // Strip directory segments and unsafe characters to prevent path traversal
  const basename = filename.split(/[\\/]/).pop() || '';
  const sanitized = basename
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '');

  if (!sanitized || sanitized === '.' || sanitized === '..') {
    return { ok: false, error: 'Invalid filename after sanitization.' };
  }

  const extension = (sanitized.split('.').pop() || '').toLowerCase();
  const kind = uploadKind(normalizedType);
  if (
    !extension ||
    !kind ||
    BLOCKED_EXTENSIONS.has(extension) ||
    !EXTENSIONS_BY_KIND[kind].has(extension)
  ) {
    return { ok: false, error: 'File extension does not match the upload type.' };
  }

  return {
    ok: true,
    safeFilename: sanitized.slice(0, 120),
    contentType: normalizedType,
  };
}
