// Writes the offer as a PDF file. The words, the sums and the dates come from the saved version and from nowhere else.
import { createRequire } from 'node:module';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { digitsOf } from '../catalog/prices.ts';

export interface PdfLine { name: string; words: string | null; quantity: string; unit: string; price: string; per: string; discount: string; fromDay: string | null; toDay: string | null; net: string; isLess: boolean }
export interface PdfOffer { from: string; to: string; toPerson?: string | undefined; number: string; versionNo: number; day: string; validUntil?: string | null; startsOn?: string | null; months?: number | null; currency: string; list: string; discount: string; net: string; lines: readonly PdfLine[]; hash?: string | null; contract?: string | undefined }
const fonts = path.join(path.dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
const plain = (v: string) => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);
export const moneyWords = (amount: string, currency: string): string => new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: digitsOf(currency), maximumFractionDigits: Math.max(digitsOf(currency), (plain(amount).split('.')[1] ?? '').length) }).format(amount as never).replace(/\u00a0/g, ' ');
const dayWords = (d: string): string => new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const PER: Readonly<Record<string, string>> = { once: 'once', month: 'a month', year: 'a year', unit: 'for each one used' };

export function offerPdf(o: PdfOffer): Promise<Uint8Array> {
  return new Promise((done, failed) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 64, left: 56, right: 56 }, bufferPages: true, info: { Title: `Offer ${o.number}, version ${o.versionNo}`, Author: o.from, CreationDate: new Date(`${o.day}T00:00:00Z`) }, lang: 'en', displayTitle: true } as never), parts: Buffer[] = [];
    doc.on('data', (b: Buffer) => parts.push(b)); doc.on('end', () => done(new Uint8Array(Buffer.concat(parts)))); doc.on('error', failed);
    doc.registerFont('plain', path.join(fonts, 'DejaVuSans.ttf')); doc.registerFont('bold', path.join(fonts, 'DejaVuSans-Bold.ttf'));
    const left = 56, right = doc.page.width - 56, width = right - left, grey = '#555555', line = (y: number, color = '#cccccc') => doc.moveTo(left, y).lineTo(right, y).lineWidth(0.7).strokeColor(color).stroke();
    doc.font('bold').fontSize(20).fillColor('#111111').text(o.from, left, 56, { width: width * 0.6 });
    const top = doc.y;
    doc.font('plain').fontSize(9).fillColor(grey).text(`Offer ${o.number}\nVersion ${o.versionNo}\n${dayWords(o.day)}${o.validUntil ? `\nValid until ${dayWords(o.validUntil)}` : ''}`, left + width * 0.62, 58, { width: width * 0.38, align: 'right' });
    doc.y = Math.max(top, doc.y) + 22;
    doc.font('plain').fontSize(9).fillColor(grey).text('For', left); doc.font('bold').fontSize(12).fillColor('#111111').text(o.to, left); if (o.toPerson) doc.font('plain').fontSize(10).text(o.toPerson, left);
    if (o.contract) doc.moveDown(0.4).font('plain').fontSize(10).text(`This offer changes contract ${o.contract}.`, left);
    if (o.startsOn) doc.moveDown(0.4).font('plain').fontSize(10).fillColor('#111111').text(`Starts on ${dayWords(o.startsOn)}${o.months ? ` and runs for ${o.months} ${o.months === 1 ? 'month' : 'months'}` : ''}.`, left);
    doc.moveDown(1.2);
    const cols = [{ x: left, w: width * 0.44 }, { x: left + width * 0.45, w: width * 0.13 }, { x: left + width * 0.59, w: width * 0.21 }, { x: left + width * 0.81, w: width * 0.19 }] as const;
    const head = () => { const y = doc.y; doc.font('bold').fontSize(8.5).fillColor(grey); for (const [i, t] of ['What you get', 'How many', 'Price', 'Sum'].entries()) doc.text(t, cols[i]!.x, y, { width: cols[i]!.w, align: i ? 'right' : 'left' }); line(y + 14); doc.y = y + 20; };
    head();
    for (const l of o.lines) {
      const small = [l.words, l.fromDay && l.toDay ? `${dayWords(l.fromDay)} to ${dayWords(l.toDay)}` : null, Number(l.discount) ? `${Number((Number(l.discount) * 100).toFixed(2))}% discount` : null, l.isLess ? 'Taken away from the contract' : null].filter(Boolean).join('\n');
      doc.font('bold').fontSize(10); let high = doc.heightOfString(l.name, { width: cols[0].w }); doc.font('plain').fontSize(8.5); if (small) high += doc.heightOfString(small, { width: cols[0].w }) + 2;
      if (doc.y + high > doc.page.height - 130) { doc.addPage(); head(); }
      const y = doc.y;
      doc.font('bold').fontSize(10).fillColor('#111111').text(l.name, cols[0].x, y, { width: cols[0].w }); if (small) doc.font('plain').fontSize(8.5).fillColor(grey).text(small, cols[0].x, doc.y + 2, { width: cols[0].w });
      const below = doc.y;
      doc.font('plain').fontSize(10).fillColor('#111111').text(`${l.isLess ? '−' : ''}${plain(l.quantity)} ${l.unit}`, cols[1].x, y, { width: cols[1].w, align: 'right' }).text(`${moneyWords(l.price, o.currency)}`, cols[2].x, y, { width: cols[2].w, align: 'right' });
      doc.font('plain').fontSize(8.5).fillColor(grey).text(PER[l.per] ?? l.per, cols[2].x, doc.y, { width: cols[2].w, align: 'right' });
      const mid = doc.y; doc.font('plain').fontSize(10).fillColor('#111111').text(`${l.isLess ? '−' : ''}${moneyWords(l.net, o.currency)}`, cols[3].x, y, { width: cols[3].w, align: 'right' });
      doc.y = Math.max(below, mid, doc.y) + 8; line(doc.y - 4, '#eeeeee');
    }
    if (doc.y > doc.page.height - 190) doc.addPage();
    doc.moveDown(0.6);
    const sum = (label: string, v: string, bold = false) => { const y = doc.y; doc.font(bold ? 'bold' : 'plain').fontSize(bold ? 12 : 10).fillColor('#111111').text(label, left, y, { width: width * 0.73, align: 'right' }).text(v, left + width * 0.76, y, { width: width * 0.24, align: 'right' }); doc.moveDown(0.35); };
    if (Number(o.discount)) { sum('Before discount', moneyWords(o.list, o.currency)); sum('Discount', `−${moneyWords(o.discount, o.currency)}`); }
    sum('Total, tax not included', moneyWords(o.net, o.currency), true);
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i += 1) {
      doc.switchToPage(pages.start + i); doc.page.margins.bottom = 0;
      doc.font('plain').fontSize(7.5).fillColor(grey).text(`Offer ${o.number}, version ${o.versionNo}${o.hash ? ` · mark ${o.hash.slice(0, 16)}` : ''}`, left, doc.page.height - 40, { width: width * 0.75, lineBreak: false }).text(`${i + 1} of ${pages.count}`, left + width * 0.75, doc.page.height - 40, { width: width * 0.25, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
