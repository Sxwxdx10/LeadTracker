import { toStorableImage, toStorableRecording } from '@/lib/captureFile'

const file = (start: string, name: string, type = 'image/jpeg') =>
  new File([Uint8Array.from(start, (character) => character.charCodeAt(0))], name, { type })

describe('toStorableImage', () => {
  it.each([
    ['\x89PNG\r\n\x1a\n', 'capture.png', 'capture.png', 'image/png'],
    ['\xFF\xD8\xFF\xE0', 'photo.JPEG', 'photo.jpg', 'image/jpeg'],
    ['GIF89a', 'a.gif', 'a.gif', 'image/gif'],
    ['RIFF\x01\x02\x03\x04WEBPVP8 ', 'profile.v2.jpg', 'profile.v2.webp', 'image/webp'],
    ['\x89PNG\r\n\x1a\n', '', 'image.png', 'image/png'],
  ])('names %j after its content', async (start, name, stored, type) => {
    const image = await toStorableImage(file(start, name))
    expect(image).toMatchObject({ name: stored, type, size: start.length })
  })

  it('refuses what the API would refuse', async () => {
    expect(await toStorableImage(file('<svg>', 'a.png'))).toBeNull()
    expect(await toStorableImage(file('RIFF\x01\x02\x03\x04WAVE', 'a.webp'))).toBeNull()
    expect(await toStorableImage(file('', 'a.png'))).toBeNull()
    const tooBig = file('\x89PNG', 'a.png')
    Object.defineProperty(tooBig, 'size', { value: 10 * 1024 * 1024 + 1 })
    expect(await toStorableImage(tooBig)).toBeNull()
  })
})

describe('toStorableRecording', () => {
  const bytes = (...start: (string | number)[]) =>
    new File([new Uint8Array(start.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : [part])))], 'note.opus', { type: 'video/webm' })

  it.each([
    ['webm', 'audio/webm', bytes(0x1a, 0x45, 0xdf, 0xa3)],
    ['m4a', 'audio/mp4', bytes(0, 0, 0, 24, 'ftypM4A ')],
    ['ogg', 'audio/ogg', bytes('OggS')],
    ['wav', 'audio/wav', bytes('RIFF', 0, 0, 0, 0, 'WAVE')],
    ['mp3', 'audio/mpeg', bytes(0xff, 0xfb, 0x90)],
  ])('names a recording after its content: %s', async (extension, type, file) => {
    expect(await toStorableRecording(file)).toMatchObject({ name: `note.${extension}`, type })
  })

  it('refuses what is not a recording', async () => {
    expect(await toStorableRecording(bytes('hello'))).toBeNull()
  })
})
