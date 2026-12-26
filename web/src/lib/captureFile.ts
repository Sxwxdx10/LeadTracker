/** What the API accepts for one attachment */
const MAX_BYTES = 10 * 1024 * 1024;

const FORMATS: { type: string; extension: string; matches: (start: string) => boolean }[] = [
  { type: 'image/png', extension: 'png', matches: (start) => start.startsWith('\x89PNG') },
  { type: 'image/jpeg', extension: 'jpg', matches: (start) => start.startsWith('\xFF\xD8\xFF') },
  { type: 'image/gif', extension: 'gif', matches: (start) => start.startsWith('GIF8') },
  { type: 'image/webp', extension: 'webp', matches: (start) => start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP' },
];

/**
 * The image as the API can store it, or null when it can't. A browser often saves a WebP image as ".jpg", and the
 * API refuses a name that does not match the content.
 */
export async function toStorableImage(image: File): Promise<File | null> {
  if (image.size > MAX_BYTES) return null;
  const start = await readStart(image);
  const format = FORMATS.find(({ matches }) => matches(start));
  if (!format) return null;
  const name = image.name.replace(/\.[^.]*$/, '') || 'image';
  return new File([image], `${name}.${format.extension}`, { type: format.type });
}

/** The first bytes, one character each. Empty when the file can't be read. */
function readStart(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String.fromCharCode(...new Uint8Array(reader.result as ArrayBuffer)));
    reader.onerror = () => resolve('');
    reader.readAsArrayBuffer(file.slice(0, 12));
  });
}
