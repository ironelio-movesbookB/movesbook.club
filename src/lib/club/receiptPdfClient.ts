import { getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';

/**
 * Opens the receipt PDF in a new tab. The tab is opened before the request because browsers
 * block windows opened after an await; the PDF is fetched with the club auth headers.
 */
export async function openReceiptPdf(receiptId: string): Promise<void> {
  return openPdfUrl(withSelectedClubId(`/api/club/receipts/${encodeURIComponent(receiptId)}/pdf`));
}

/** Member area: one of the member's own receipts. */
export async function openMemberReceiptPdf(clubId: string, receiptId: string): Promise<void> {
  return openPdfUrl(
    `/api/member/clubs/${encodeURIComponent(clubId)}/receipts/${encodeURIComponent(receiptId)}/pdf`,
  );
}

async function openPdfUrl(pdfUrl: string): Promise<void> {
  const tab = window.open('about:blank', '_blank');
  try {
    const res = await fetch(pdfUrl, { headers: getAuthHeaders() });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Could not open the PDF');
    }
    const url = URL.createObjectURL(await res.blob());
    if (tab && !tab.closed) tab.location.href = url;
    else window.open(url, '_blank');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    if (tab && !tab.closed) tab.close();
    throw error;
  }
}
