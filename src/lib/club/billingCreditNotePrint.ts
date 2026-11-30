import { formatEuro, formatYmd, type BillingCreditNote } from '@/lib/club/clubBilling.constants';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Credit note amounts print as negative (detraction). */
function negEuro(amount: number) {
  const n = Number(amount) || 0;
  return formatEuro(-Math.abs(n));
}

export type CreditNotePrintPayload = {
  direction: 'outgoing' | 'incoming';
  creditNoteDate: string;
  documentNumber: string;
  partyName: string;
  invoiceReference: string;
  netAmount: number;
  vatAmount: number;
  totalAmount: number;
  causal: string;
};

export function creditNoteToPrintPayload(
  note: Pick<
    BillingCreditNote,
    | 'direction'
    | 'creditNoteDate'
    | 'documentNumber'
    | 'partyName'
    | 'invoiceReference'
    | 'netAmount'
    | 'vatAmount'
    | 'totalAmount'
    | 'causal'
  >,
): CreditNotePrintPayload {
  return {
    direction: note.direction,
    creditNoteDate: note.creditNoteDate,
    documentNumber: note.documentNumber,
    partyName: note.partyName,
    invoiceReference: note.invoiceReference,
    netAmount: note.netAmount,
    vatAmount: note.vatAmount,
    totalAmount: note.totalAmount,
    causal: note.causal,
  };
}

function buildPrintHtml(payload: CreditNotePrintPayload) {
  const isIncoming = payload.direction === 'incoming';
  const title = isIncoming ? 'Received credit note' : 'Issued credit note';
  const partyHeader = isIncoming ? 'Supplier' : 'Customer';
  const docDate = formatYmd(payload.creditNoteDate) || '—';
  const printedOn = new Date().toLocaleString();

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; margin: 24px; color: #111; }
  h1 { font-size: 16px; margin: 0 0 4px; }
  .meta { font-size: 12px; color: #555; margin: 0 0 14px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #222; padding: 6px 8px; text-align: center; vertical-align: middle; }
  th { background: #f5f5f5; font-weight: 700; }
  td.causal { text-align: left; }
  @media print { body { margin: 12px; } }
</style></head><body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">Printed ${escapeHtml(printedOn)}</p>
<table>
  <thead>
    <tr>
      <th>Doc. date</th>
      <th>N. NC</th>
      <th>${escapeHtml(partyHeader)}</th>
      <th>Invoice ref.</th>
      <th>Net</th>
      <th>VAT</th>
      <th>Total</th>
      <th>Causal</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>${escapeHtml(docDate)}</td>
      <td translate="no">${escapeHtml(payload.documentNumber || '—')}</td>
      <td translate="no">${escapeHtml(payload.partyName || '—')}</td>
      <td translate="no">${escapeHtml(payload.invoiceReference || '—')}</td>
      <td translate="no">${escapeHtml(negEuro(payload.netAmount))}</td>
      <td translate="no">${escapeHtml(negEuro(payload.vatAmount))}</td>
      <td translate="no">${escapeHtml(negEuro(payload.totalAmount))}</td>
      <td class="causal" translate="no">${escapeHtml(payload.causal || '—')}</td>
    </tr>
  </tbody>
</table>
</body></html>`;
}

/**
 * Prints via a hidden iframe (no pop-up). Avoids browsers returning null from
 * window.open(..., 'noopener,noreferrer') and popup blockers.
 */
export function printCreditNote(payload: CreditNotePrintPayload) {
  if (typeof document === 'undefined') return false;

  const html = buildPrintHtml(payload);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const frameWindow = iframe.contentWindow;
  const frameDoc = iframe.contentDocument || frameWindow?.document;
  if (!frameWindow || !frameDoc) {
    iframe.remove();
    return false;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  };

  window.setTimeout(() => {
    try {
      frameWindow.focus();
      frameWindow.print();
    } finally {
      window.setTimeout(cleanup, 1000);
    }
  }, 100);

  return true;
}
