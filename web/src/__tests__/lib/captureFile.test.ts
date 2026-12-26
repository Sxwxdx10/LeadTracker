import { toStorableImage } from '@/lib/captureFile'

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
