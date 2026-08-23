import 'server-only';

export type ImageFormat = 'JPEG' | 'PNG' | 'HEIC';

// Server-side content sniffing (uploads-and-storage.md rule 1, security.md
// rule 9): the client-declared MIME type is a claim, not a fact. Only magic
// bytes decide what we accept.
export function detectImageFormat(bytes: Uint8Array): ImageFormat | null {
  if (bytes.length < 12) return null;

  // JPEG starts with FF D8 FF.
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'JPEG';
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A.
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng = pngSignature.every((byte, i) => bytes[i] === byte);
  if (isPng) return 'PNG';

  // HEIC/HEIF is an ISO-BMFF container: bytes 4-7 hold "ftyp", bytes 8-11 the
  // brand. Accept the HEIF brands that represent HEIC-style encoded images.
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.slice(offset, offset + length));
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4).toLowerCase();
    const heifBrands = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'];
    if (heifBrands.includes(brand)) return 'HEIC';
  }

  return null;
}

// Extension used in storage keys; driven by the sniffed format, never by the
// client-supplied file name.
export function extensionForFormat(format: ImageFormat): string {
  switch (format) {
    case 'JPEG':
      return 'jpg';
    case 'PNG':
      return 'png';
    case 'HEIC':
      return 'heic';
  }
}
