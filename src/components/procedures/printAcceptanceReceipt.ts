/**
 * Receipt for an OUT payment (expense, member credit): the person receiving the money
 * signs it to accept the payment. Printed in two copies — one kept by the club, one for the recipient.
 */
export type AcceptanceReceiptData = {
  clubName?: string | null;
  clubAddress?: string | null;
  clubCity?: string | null;
  clubVatNumber?: string | null;
  recipientName: string;
  amount: number;
  language?: string | null;
  currency?: string | null;
  paymentDate?: string | null;
  /** What is being paid, e.g. the expense name. */
  detail?: string | null;
  description?: string | null;
  notes?: string | null;
  payMode?: string | null;
  operatorName?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  /** Total of the expense and what is still to pay after this payment. */
  totalAmount?: number | null;
  residualAmount?: number | null;
  typology?: string | null;
};

const RECEIPT_TRANSLATIONS: Record<string, {
  title: string;
  signature: string;
  copyClub: string;
  copyRecipient: string;
  cut: string;
  declaration: (name: string, date: string, club: string, address: string, city: string, vat: string, amount: string, description: string) => string;
}> = {
  en: {
    title: 'Receipt of payment', signature: 'Signature', copyClub: 'Copy for the club', copyRecipient: 'Copy for the recipient', cut: 'cut here',
    declaration: (name, date, club, address, city, vat, amount, description) => `I, the undersigned ${name}, declare that on ${date} I received from ${club}, located at ${address} in ${city} — a sports organization with VAT number ${vat} — the total amount of ${amount} as compensation for ${description}.`,
  },
  fr: {
    title: 'Reçu de paiement', signature: 'Signature', copyClub: 'Exemplaire du club', copyRecipient: 'Exemplaire du bénéficiaire', cut: 'découper ici',
    declaration: (name, date, club, address, city, vat, amount, description) => `Je soussigné(e) ${name} déclare avoir reçu le ${date} de ${club}, situé à ${address}, à ${city} — une organisation sportive portant le numéro de TVA ${vat} — le montant total de ${amount} à titre de rémunération pour ${description}.`,
  },
  it: {
    title: 'Ricevuta di pagamento', signature: 'Firma', copyClub: 'Copia per il club', copyRecipient: 'Copia per il beneficiario', cut: 'tagliare qui',
    declaration: (name, date, club, address, city, vat, amount, description) => `Il/La sottoscritto/a ${name} dichiara di aver ricevuto in data ${date} da ${club}, con sede in ${address}, a ${city} — organizzazione sportiva con partita IVA ${vat} — l’importo complessivo di ${amount} a titolo di compenso per ${description}.`,
  },
  de: {
    title: 'Zahlungsbestätigung', signature: 'Unterschrift', copyClub: 'Ausfertigung für den Verein', copyRecipient: 'Ausfertigung für den Empfänger', cut: 'hier abtrennen',
    declaration: (name, date, club, address, city, vat, amount, description) => `Ich, der/die Unterzeichnende ${name}, erkläre, am ${date} von ${club}, ansässig in ${address} in ${city} — einer Sportorganisation mit der Umsatzsteuer-Identifikationsnummer ${vat} — den Gesamtbetrag von ${amount} als Vergütung für ${description} erhalten zu haben.`,
  },
  es: {
    title: 'Justificante de pago', signature: 'Firma', copyClub: 'Copia para el club', copyRecipient: 'Copia para el beneficiario', cut: 'cortar aquí',
    declaration: (name, date, club, address, city, vat, amount, description) => `Yo, ${name}, declaro que el ${date} recibí de ${club}, con domicilio en ${address}, en ${city} — una organización deportiva con número de IVA ${vat} — el importe total de ${amount} en concepto de compensación por ${description}.`,
  },
  pt: {
    title: 'Comprovativo de pagamento', signature: 'Assinatura', copyClub: 'Cópia para o clube', copyRecipient: 'Cópia para o beneficiário', cut: 'cortar aqui',
    declaration: (name, date, club, address, city, vat, amount, description) => `Eu, abaixo-assinado/a ${name}, declaro que em ${date} recebi de ${club}, com sede em ${address}, em ${city} — uma organização desportiva com o número de IVA ${vat} — o valor total de ${amount} como compensação por ${description}.`,
  },
  ru: {
    title: 'Подтверждение платежа', signature: 'Подпись', copyClub: 'Копия для клуба', copyRecipient: 'Копия для получателя', cut: 'разрезать здесь',
    declaration: (name, date, club, address, city, vat, amount, description) => `Я, нижеподписавшийся/-аяся ${name}, подтверждаю, что ${date} получил(а) от ${club}, расположенной по адресу ${address}, г. ${city} — спортивной организации с номером плательщика НДС ${vat}, — общую сумму ${amount} в качестве вознаграждения за ${description}.`,
  },
  hi: {
    title: 'भुगतान की रसीद', signature: 'हस्ताक्षर', copyClub: 'क्लब की प्रति', copyRecipient: 'प्राप्तकर्ता की प्रति', cut: 'यहाँ काटें',
    declaration: (name, date, club, address, city, vat, amount, description) => `मैं, अधोहस्ताक्षरी ${name}, घोषणा करता/करती हूँ कि ${date} को मुझे ${club} से, जिसका पता ${address}, ${city} है — VAT नंबर ${vat} वाला एक खेल संगठन — ${description} के लिए पारिश्रमिक के रूप में कुल ${amount} प्राप्त हुआ।`,
  },
  zh: {
    title: '收款证明', signature: '签名', copyClub: '俱乐部留存联', copyRecipient: '收款人留存联', cut: '请沿此处裁开',
    declaration: (name, date, club, address, city, vat, amount, description) => `本人 ${name}（签署人）声明，于 ${date} 收到 ${club} 支付的款项。该体育组织位于 ${city}，街道地址为 ${address}，增值税号为 ${vat}。收到的总金额为 ${amount}，作为 ${description} 的报酬。`,
  },
  ar: {
    title: 'إيصال استلام دفعة', signature: 'التوقيع', copyClub: 'نسخة للنادي', copyRecipient: 'نسخة للمستلم', cut: 'قص هنا',
    declaration: (name, date, club, address, city, vat, amount, description) => `أنا الموقّع أدناه ${name} أقرّ بأنني استلمت بتاريخ ${date} من ${club}، الكائن في ${address} بمدينة ${city} — وهي منظمة رياضية تحمل رقم ضريبة القيمة المضافة ${vat} — المبلغ الإجمالي ${amount} تعويضًا عن ${description}.`,
  },
  ja: {
    title: '支払受領書', signature: '署名', copyClub: 'クラブ控え', copyRecipient: '受取人控え', cut: 'ここで切り離してください',
    declaration: (name, date, club, address, city, vat, amount, description) => `署名者 ${name} は、${date} に ${club} から、${city} の ${address} に所在する VAT 番号 ${vat} のスポーツ団体より、${description} の報酬として総額 ${amount} を受領したことをここに申告します。`,
  },
  id: {
    title: 'Bukti penerimaan pembayaran', signature: 'Tanda tangan', copyClub: 'Salinan untuk klub', copyRecipient: 'Salinan untuk penerima', cut: 'potong di sini',
    declaration: (name, date, club, address, city, vat, amount, description) => `Saya yang bertanda tangan di bawah ini, ${name}, menyatakan bahwa pada ${date} saya menerima dari ${club}, beralamat di ${address}, ${city} — sebuah organisasi olahraga dengan nomor PPN ${vat} — jumlah total ${amount} sebagai kompensasi untuk ${description}.`,
  },
};

const RECEIPT_LOCALES: Record<string, string> = {
  en: 'en-GB', fr: 'fr-FR', it: 'it-IT', de: 'de-DE', es: 'es-ES', pt: 'pt-PT',
  ru: 'ru-RU', hi: 'hi-IN', zh: 'zh-CN', ar: 'ar', ja: 'ja-JP', id: 'id-ID',
};

function receiptLanguage(value?: string | null): string {
  const language = (value ?? 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  return RECEIPT_TRANSLATIONS[language] ? language : 'en';
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function receiptCopy(data: AcceptanceReceiptData, copyLabel: string): string {
  const language = receiptLanguage(data.language);
  const text = RECEIPT_TRANSLATIONS[language];
  const locale = RECEIPT_LOCALES[language] ?? 'en-GB';
  const club = data.clubName?.trim() || '________________';
  const address = data.clubAddress?.trim() || '________________';
  const city = data.clubCity?.trim() || '________________';
  const vat = data.clubVatNumber?.trim() || '________________';
  const recipient = data.recipientName?.trim() || '________________';
  const description = data.description?.trim() || data.notes?.trim() || data.detail?.trim() || '________________';
  const dateValue = data.paymentDate ? new Date(`${data.paymentDate.slice(0, 10)}T12:00:00`) : new Date();
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(dateValue);
  const amount = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: data.currency || 'EUR',
  }).format(data.amount);
  const today = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const declaration = text.declaration(recipient, date, club, address, city, vat, amount, description);

  return `
  <section class="copy">
    <header>
      <div>
        <div class="club">${escapeHtml(club)}</div>
        <div class="title">${escapeHtml(text.title)}</div>
      </div>
      <div class="meta">
        <div>${escapeHtml(copyLabel)}</div>
      </div>
    </header>

    <p class="statement">
      ${escapeHtml(declaration)}
    </p>

    <div class="receipt-footer">
      <div class="place-date">${escapeHtml(city)} · ${escapeHtml(today)}</div>
      <div class="signature">
        <div class="line"></div>
        <div>${escapeHtml(text.signature)}</div>
      </div>
    </div>
  </section>`;
}

/** Opens the browser print dialog for the receipt without opening a popup. */
export function printAcceptanceReceipt(data: AcceptanceReceiptData): boolean {
  const frame = document.createElement('iframe');
  frame.title = 'Receipt print document';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '1px',
    height: '1px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
  });
  document.body.appendChild(frame);

  const win = frame.contentWindow;
  const printDocument = frame.contentDocument;
  if (!win || !printDocument) {
    frame.remove();
    return false;
  }
  const language = receiptLanguage(data.language);
  const text = RECEIPT_TRANSLATIONS[language];

  printDocument.open();
  printDocument.write(`<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>Receipt of payment - ${escapeHtml(data.recipientName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, "Noto Sans", "Noto Sans Devanagari", "Noto Naskh Arabic", "Noto Sans CJK JP", sans-serif; color: #111; margin: 0; padding: 24px; font-size: 13px; }
    .copy { border: 1px solid #333; padding: 20px 24px; page-break-inside: avoid; }
    .cut { border-top: 1px dashed #777; margin: 28px 0; text-align: center; font-size: 10px; color: #777; }
    .cut span { position: relative; top: -8px; background: #fff; padding: 0 8px; }
    header { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 14px; }
    .club { font-size: 16px; font-weight: bold; }
    .title { font-size: 18px; font-weight: bold; text-transform: uppercase; margin-top: 4px; }
    .subtitle { font-size: 12px; color: #444; }
    .meta { text-align: right; font-size: 12px; line-height: 1.6; }
    .statement { line-height: 1.8; margin: 20px 0 56px; }
    html[lang="ar"] .statement { direction: rtl; text-align: right; }
    .receipt-footer { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; min-height: 76px; }
    .place-date { font-size: 12px; }
    .signature { width: 220px; text-align: center; font-size: 12px; }
    .line { border-bottom: 1px solid #111; height: 40px; margin-bottom: 6px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  ${receiptCopy(data, text.copyClub)}
  <div class="cut"><span>${escapeHtml(text.cut)}</span></div>
  ${receiptCopy(data, text.copyRecipient)}
  <script>window.onload = function () { window.focus(); window.print(); };</script>
</body>
</html>`);
  printDocument.close();

  let cleanupTimer = 0;
  const cleanup = () => {
    window.clearTimeout(cleanupTimer);
    window.removeEventListener('focus', cleanup);
    frame.remove();
  };
  win.addEventListener('afterprint', cleanup, { once: true });
  window.addEventListener('focus', cleanup, { once: true });
  cleanupTimer = window.setTimeout(cleanup, 60_000);
  win.focus();
  win.print();
  return true;
}
