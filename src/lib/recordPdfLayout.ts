import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage } from 'pdf-lib';

const ink = rgb(.08, .19, .27);
const teal = rgb(.02, .39, .38);
const muted = rgb(.29, .36, .42);
const rule = rgb(.83, .88, .89);
const tint = rgb(.95, .97, .97);

export async function createRecordLayout(doc: PDFDocument, timestamp: string) {
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  function clean(value: string) {
    return Array.from(value.normalize('NFC').replace(/ʻ/g, '’').replace(/\s/g, ' '),
      c => supported.has(c.codePointAt(0)!) ? c : '?').join('');
  }
  function wrap(value: string, width: number, size: number, font = regular) {
    const lines: string[] = [];
    for (const paragraph of value.split(/\r?\n/)) {
      let rest = clean(paragraph);
      while (rest.length) {
        let end = Math.min(rest.length, Math.ceil(width / (size * .18)));
        while (end > 1 && font.widthOfTextAtSize(rest.slice(0, end), size) > width) end--;
        if (end < rest.length) {
          const space = rest.lastIndexOf(' ', end);
          if (space > 0) end = space;
        }
        lines.push(rest.slice(0, end));
        rest = rest.slice(end).trimStart();
      }
      if (!paragraph) lines.push('');
    }
    return lines;
  }

  let page: PDFPage;
  let y = 0;
  let title = '';
  let column = 0;
  let rowHeight = 0;
  function newPage(continued: boolean) {
    page = doc.addPage([612, 792]);
    page.drawText('KCC   /   MAILROOM', { x: 36, y: 748, size: 11, font: bold, color: teal });
    page.drawText(continued ? 'RECORD   /   CONTINUED' : 'RECORD DETAIL',
      { x: 452, y: 748, size: 9, font: bold, color: muted });
    page.drawRectangle({ x: 36, y: 735, width: 540, height: 2, color: teal });
    page.drawRectangle({ x: 36, y: 44, width: 540, height: 1, color: rule });
    page.drawText(clean(timestamp), { x: 36, y: 28, size: 9, font: regular, color: muted });
    page.drawText('Page ' + doc.getPageCount(), { x: 522, y: 28, size: 9, font: bold, color: muted });
    y = 708;
    const headings = wrap(title, 540, 16, bold);
    for (const line of headings.slice(0, 2)) {
      page.drawText(line, { x: 36, y, size: 16, font: bold, color: ink });
      y -= 20;
    }
    column = rowHeight = 0;
  }
  function field(label: string, value: string) {
    const labels = wrap(label, 135, 9, bold);
    const values = wrap(value, 373, 10);
    const count = Math.max(labels.length, values.length);
    if (y - (count * 13 + 10) < 54 && count <= 43) newPage(true);
    for (let i = 0; i < count; i++) {
      if (y < 77) newPage(true);
      page.drawRectangle({ x: 36, y: y - 16, width: 151, height: 13, color: tint });
      page.drawText(labels[i] ?? '', { x: 44, y: y - 12, size: 9, font: bold, color: muted });
      page.drawText(values[i] ?? '', { x: 195, y: y - 12, size: 10, font: regular, color: ink });
      y -= 13;
    }
    y -= 10;
    page.drawRectangle({ x: 36, y: y + 4, width: 540, height: .5, color: rule });
  }
  function finishRow() {
    if (column) y -= rowHeight + 10;
    column = rowHeight = 0;
  }
  return {
    start(name: string, entries: [string, string][]) {
      title = name;
      newPage(false);
      for (const [label, value] of entries) field(label, value);
      y -= 10;
    },
    image(label: string, image: PDFImage, signature: boolean) {
      const columns = signature ? 2 : 4;
      const width = signature ? 266 : 129;
      const height = signature ? 80 : 122;
      if (column && rowHeight !== height) finishRow();
      if (y - height < 54) newPage(true);
      const x = 36 + column * (width + 8);
      rowHeight = height;
      page.drawRectangle({ x, y: y - height, width, height, borderColor: rule, borderWidth: .7 });
      const captions = wrap(label, width - 12, 8, bold);
      const caption = captions.length > 1 ? captions[0].slice(0, -2) + '…' : captions[0];
      page.drawText(caption, { x: x + 6, y: y - 13, font: bold, size: 8, color: teal });
      const size = image.scaleToFit(width - 10, height - 24);
      page.drawImage(image, { x: x + (width - size.width) / 2, y: y - height + 5 + (height - 24 - size.height) / 2, ...size });
      if (++column === columns) finishRow();
    },
    attachment(label: string, pages: PDFPage[]) {
      finishRow();
      field(label, 'Original PDF follows (' + pages.length + ' pages)');
      for (const original of pages) doc.addPage(original);
      y = 0;
    },
  };
}
export type RecordLayout = Awaited<ReturnType<typeof createRecordLayout>>;
