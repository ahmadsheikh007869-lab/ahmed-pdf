const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export interface CompressResult {
  blob: Blob;
  filename: string;
  originalSize: number;
  newSize: number;
}

export interface DeskewResult {
  blob: Blob;
  filename: string;
  detectedAngles: Record<string, number>;
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
  } catch {
    // ignore
  }
  if (res.status === 404 || res.status === 405) {
    return 'This tool requires the optional FastAPI Python worker (see README for local or worker setup).';
  }
  return `Processing failed (${res.status})`;
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/health'));
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const data = await res.json();
    return data?.status === 'ok';
  } catch {
    return false;
  }
}

export async function compressPdfApi(
  file: File,
  quality: number,
  dpi: number,
  grayscale: boolean,
  level: 'extreme' | 'recommended' | 'less' = 'recommended'
): Promise<CompressResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('level', level);
  form.append('quality', String(quality));
  form.append('dpi', String(dpi));
  form.append('grayscale', String(grayscale));

  const res = await fetch(apiUrl('/api/compress'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));

  const blob = await res.blob();
  const origHeader = Number(res.headers.get('X-Original-Size') || file.size);
  const newHeader = Number(res.headers.get('X-New-Size') || blob.size);
  return {
    blob,
    filename: file.name.replace(/\.pdf$/i, '') + '-compressed.pdf',
    originalSize: origHeader,
    newSize: newHeader,
  };
}

export async function protectPdfApi(
  file: File,
  userPassword: string,
  ownerPassword: string,
  allowPrint: boolean,
  allowCopy: boolean,
  allowModify: boolean
): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('user_password', userPassword);
  form.append('owner_password', ownerPassword);
  form.append('allow_print', String(allowPrint));
  form.append('allow_copy', String(allowCopy));
  form.append('allow_modify', String(allowModify));

  const res = await fetch(apiUrl('/api/protect'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function unlockPdfApi(file: File, password: string): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('password', password);

  const res = await fetch(apiUrl('/api/unlock'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function flattenPdfApi(file: File): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);

  const res = await fetch(apiUrl('/api/flatten'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function redactPdfApi(
  file: File,
  boxes: { page: number; x: number; y: number; w: number; h: number }[]
): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('boxes', JSON.stringify(boxes));

  const res = await fetch(apiUrl('/api/redact'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function deskewPdfApi(
  file: File,
  mode: 'auto' | 'manual',
  angles: Record<string, number>
): Promise<DeskewResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('mode', mode);
  form.append('angles', JSON.stringify(angles));

  const res = await fetch(apiUrl('/api/deskew'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));

  let detectedAngles: Record<string, number> = {};
  try {
    detectedAngles = JSON.parse(res.headers.get('X-Detected-Angles') || '{}');
  } catch {
    detectedAngles = {};
  }

  return {
    blob: await res.blob(),
    filename: file.name.replace(/\.pdf$/i, '') + '-deskewed.pdf',
    detectedAngles,
  };
}

export async function pdfToWordApi(file: File): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/convert/docx'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function pdfToPptApi(file: File, mode: 'editable' | 'image'): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('mode', mode);
  const res = await fetch(apiUrl('/api/convert/pptx'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function pdfToExcelApi(file: File, outputFormat: 'xlsx' | 'csv'): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('output_format', outputFormat);
  const res = await fetch(apiUrl('/api/convert/xlsx'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function htmlToPdfApi(
  html: string,
  pageSize: 'letter' | 'a4' = 'letter',
  file?: File
): Promise<Blob> {
  const form = new FormData();
  form.append('html', html);
  form.append('page_size', pageSize);
  if (file) form.append('file', file);
  const res = await fetch(apiUrl('/api/convert/html-to-pdf'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function wordToPdfApi(file: File): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/convert/word-to-pdf'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function repairPdfApi(file: File): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/repair'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

export async function extractImagesApi(file: File): Promise<{ blob: Blob; count: number }> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/extract-images'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  const count = Number(res.headers.get('X-Image-Count') || 0);
  return { blob: await res.blob(), count };
}

export async function createBookmarksApi(
  file: File,
  entries: { level: number; title: string; page: number }[]
): Promise<Blob> {
  const form = new FormData();
  form.append('file', file);
  form.append('entries', JSON.stringify(entries));
  const res = await fetch(apiUrl('/api/bookmarks'), { method: 'POST', body: form });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}
