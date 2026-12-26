/** What the API accepts for one attachment */
const MAX_BYTES = 10 * 1024 * 1024;

interface Format {
  type: string;
  extension: string;
  matches: (start: string) => boolean;
}

const IMAGES: Format[] = [
  { type: 'image/png', extension: 'png', matches: (start) => start.startsWith('\x89PNG') },
  { type: 'image/jpeg', extension: 'jpg', matches: (start) => start.startsWith('\xFF\xD8\xFF') },
  { type: 'image/gif', extension: 'gif', matches: (start) => start.startsWith('GIF8') },
  { type: 'image/webp', extension: 'webp', matches: (start) => start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP' },
];

const RECORDINGS: Format[] = [
  { type: 'audio/webm', extension: 'webm', matches: (start) => start.startsWith('\x1A\x45\xDF\xA3') },
  { type: 'audio/mp4', extension: 'm4a', matches: (start) => start.slice(4, 8) === 'ftyp' },
  { type: 'audio/ogg', extension: 'ogg', matches: (start) => start.startsWith('OggS') },
  { type: 'audio/wav', extension: 'wav', matches: (start) => start.startsWith('RIFF') && start.slice(8, 12) === 'WAVE' },
  { type: 'audio/mpeg', extension: 'mp3', matches: (start) => start.startsWith('ID3') || (start.charCodeAt(0) === 0xff && (start.charCodeAt(1) & 0xe0) === 0xe0) },
];

/**
 * The image as the API can store it, or null when it can't. A browser often saves a WebP image as ".jpg", and the
 * API refuses a name that does not match the content.
 */
export const toStorableImage = (image: File) => toStorable(image, IMAGES, 'image');

/** The recording as the API can store it and turn it into text, or null when it can't */
export const toStorableRecording = (recording: File) => toStorable(recording, RECORDINGS, 'note');

async function toStorable(file: File, formats: Format[], defaultName: string): Promise<File | null> {
  if (file.size > MAX_BYTES) return null;
  const start = await readStart(file);
  const format = formats.find(({ matches }) => matches(start));
  if (!format) return null;
  const name = file.name.replace(/\.[^.]*$/, '') || defaultName;
  return new File([file], `${name}.${format.extension}`, { type: format.type });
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
