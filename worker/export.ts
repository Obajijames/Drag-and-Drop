import { PDFDocument, PDFFont, PDFPage, StandardFonts, degrees, rgb } from 'pdf-lib';
import { BookRepository } from '../src/db/book-repository';
import { SourceImageRepository } from '../src/db/source-image-repository';
import { SubscriptionRepository } from '../src/db/subscription-repository';
import { getObject, uploadExport } from '../src/services/storage';

// Compiles a book's pages into its PDF. Runs in the worker (EXPORT job). The
// reordered originals are embedded page by page; HEIC originals cannot be
// embedded yet and get a labeled placeholder page so ordering stays visible.
// Free-plan exports carry a watermark on every page (R25).

const MAX_PAGE_DIMENSION = 1200;
const WATERMARK_TEXT = 'NotesToBook';
const HEIC_PLACEHOLDER = (index: number) =>
  `Page ${index}: HEIC page — not yet supported in the compiled PDF.`;

function scaleToFit(width: number, height: number): number {
  const max = Math.max(width, height);
  return max > MAX_PAGE_DIMENSION ? MAX_PAGE_DIMENSION / max : 1;
}

export async function exportBookToPdf(input: {
  userId: string;
  bookId: string;
  exportId: string;
}): Promise<void> {
  const book = await BookRepository.findById(input.bookId, input.userId);
  if (!book) {
    throw new Error('Book not found or unauthorized');
  }

  const images = await SourceImageRepository.findByBookId(input.bookId, input.userId);
  const pages = images.filter((image) => !['FAILED', 'QUALITY_FAILED'].includes(image.status));
  if (pages.length === 0) {
    throw new Error('This book has no pages that can be compiled yet.');
  }

  const watermark = !(await SubscriptionRepository.hasLiveSubscription(input.userId));

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pages.length; i += 1) {
    const image = pages[i];
    const pageNumber = i + 1;

    if (image.format === 'heic') {
      const page = pdfDoc.addPage([500, 700]);
      page.drawText(`Page ${pageNumber}`, { x: 50, y: 650, size: 16, font });
      page.drawText(HEIC_PLACEHOLDER(pageNumber), {
        x: 50,
        y: 620,
        size: 12,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      if (watermark) drawWatermark(page, font, 500, 700);
      continue;
    }

    const bytes = await getObject(image.storageKey);
    const embedded =
      image.format === 'png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

    const scale = scaleToFit(embedded.width, embedded.height);
    const width = Math.round(embedded.width * scale);
    const height = Math.round(embedded.height * scale);

    const page = pdfDoc.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
    if (watermark) drawWatermark(page, font, width, height);
  }

  const bytes = await pdfDoc.save();
  await uploadExport({
    userId: input.userId,
    bookId: input.bookId,
    exportId: input.exportId,
    bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  });
}

// Diagonal watermark, sized to the page so it is clearly visible, never faint
// or cropped (R25).
function drawWatermark(page: PDFPage, font: PDFFont, width: number, height: number): void {
  const size = Math.max(24, Math.round(Math.min(width, height) / 10));
  const rotation = degrees(-45);
  page.drawText(WATERMARK_TEXT, {
    x: width / 4,
    y: height / 2 - size,
    size,
    font,
    color: rgb(0.5, 0.5, 0.5),
    opacity: 0.18,
    rotate: rotation,
  });
}
