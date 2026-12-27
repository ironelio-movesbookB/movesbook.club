/**
 * Invoice / tax-receipt mail + PDF copy.
 *
 * Language follows the sender (operator → club/team admin), using the same app codes as
 * Settings → Language / `SUPPORTED_LANGUAGES` / `ALL_LANGUAGES` (en, fr, de, it, es, pt, …).
 * Unknown codes fall back to English.
 */

import { SUPPORTED_LANGUAGES } from '@/constants/tools.constants';

/** Same codes as profile / tools language settings. */
export type InvoiceMailLang = (typeof SUPPORTED_LANGUAGES)[number]['code'];

export type InvoiceMailCopy = {
  attachedDocument: string;
  date: string;
  member: string;
  detail: string;
  total: string;
  paid: string;
  residual: string;
  payMode: string;
  operator: string;
  annotations: string;
  product: string;
  qty: string;
  unitPrice: string;
  order: string;
  customer: string;
  discount: string;
  totalPaid: string;
  invoiceFrom: (number: string, seller: string) => string;
  invoiceTitle: (number: string) => string;
  documentTitle: (type: string, number: string) => string;
  receiptsSubject: (count: number, clubName: string) => string;
  localizeDocumentType: (raw: string) => string;
};

/** Legacy / website aliases → app code (matches food + version-history normalizers). */
const LANG_ALIASES: Record<string, InvoiceMailLang> = {
  en: 'en',
  english: 'en',
  fr: 'fr',
  french: 'fr',
  de: 'de',
  german: 'de',
  deutsch: 'de',
  it: 'it',
  italian: 'it',
  italiano: 'it',
  es: 'es',
  spanish: 'es',
  pt: 'pt',
  por: 'pt',
  portuguese: 'pt',
  ru: 'ru',
  rus: 'ru',
  russian: 'ru',
  hi: 'hi',
  ind: 'hi',
  hindi: 'hi',
  zh: 'zh',
  chin: 'zh',
  chinese: 'zh',
  ar: 'ar',
  arab: 'ar',
  arabic: 'ar',
  ja: 'ja',
  jap: 'ja',
  japanese: 'ja',
  id: 'id',
  indonesian: 'id',
};

const SUPPORTED_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

type Catalog = Record<string, Partial<Record<InvoiceMailLang, string>> & { en: string }>;

/** Built-in catalog: English is the source; every Settings language has a translation. */
const STRINGS: Catalog = {
  attachedDocument: {
    en: 'sends you the attached document.',
    fr: 'vous envoie le document en pièce jointe.',
    de: 'sendet Ihnen das angehängte Dokument.',
    it: 'ti invia il documento in allegato.',
    es: 'le envía el documento adjunto.',
    pt: 'envia-lhe o documento em anexo.',
    ru: 'отправляет вам приложенный документ.',
    hi: 'आपको संलग्न दस्तावेज़ भेज रहा है।',
    ja: '添付の書類をお送りします。',
    id: 'mengirimkan dokumen terlampir kepada Anda.',
    zh: '向您发送附件中的文档。',
    ar: 'يرسل إليك المستند المرفق.',
  },
  date: {
    en: 'Date',
    fr: 'Date',
    de: 'Datum',
    it: 'Data',
    es: 'Fecha',
    pt: 'Data',
    ru: 'Дата',
    hi: 'तारीख',
    ja: '日付',
    id: 'Tanggal',
    zh: '日期',
    ar: 'التاريخ',
  },
  member: {
    en: 'Member',
    fr: 'Membre',
    de: 'Mitglied',
    it: 'Socio',
    es: 'Miembro',
    pt: 'Membro',
    ru: 'Участник',
    hi: 'सदस्य',
    ja: '会員',
    id: 'Anggota',
    zh: '会员',
    ar: 'العضو',
  },
  detail: {
    en: 'Detail',
    fr: 'Détail',
    de: 'Detail',
    it: 'Dettaglio',
    es: 'Detalle',
    pt: 'Detalhe',
    ru: 'Деталь',
    hi: 'विवरण',
    ja: '詳細',
    id: 'Detail',
    zh: '明细',
    ar: 'التفصيل',
  },
  total: {
    en: 'Total',
    fr: 'Total',
    de: 'Gesamt',
    it: 'Totale',
    es: 'Total',
    pt: 'Total',
    ru: 'Итого',
    hi: 'कुल',
    ja: '合計',
    id: 'Total',
    zh: '合计',
    ar: 'الإجمالي',
  },
  paid: {
    en: 'Paid',
    fr: 'Payé',
    de: 'Bezahlt',
    it: 'Pagato',
    es: 'Pagado',
    pt: 'Pago',
    ru: 'Оплачено',
    hi: 'भुगतान',
    ja: '支払済',
    id: 'Dibayar',
    zh: '已付',
    ar: 'المدفوع',
  },
  residual: {
    en: 'Residual',
    fr: 'Reste',
    de: 'Restbetrag',
    it: 'Residuo',
    es: 'Pendiente',
    pt: 'Restante',
    ru: 'Остаток',
    hi: 'शेष',
    ja: '残額',
    id: 'Sisa',
    zh: '余额',
    ar: 'المتبقي',
  },
  payMode: {
    en: 'Pay mode',
    fr: 'Mode de paiement',
    de: 'Zahlungsart',
    it: 'Modalità di pagamento',
    es: 'Modo de pago',
    pt: 'Modo de pagamento',
    ru: 'Способ оплаты',
    hi: 'भुगतान विधि',
    ja: '支払方法',
    id: 'Mode pembayaran',
    zh: '付款方式',
    ar: 'طريقة الدفع',
  },
  operator: {
    en: 'Operator',
    fr: 'Opérateur',
    de: 'Bediener',
    it: 'Operatore',
    es: 'Operador',
    pt: 'Operador',
    ru: 'Оператор',
    hi: 'ऑपरेटर',
    ja: '担当者',
    id: 'Operator',
    zh: '操作员',
    ar: 'المشغّل',
  },
  annotations: {
    en: 'Annotations',
    fr: 'Annotations',
    de: 'Anmerkungen',
    it: 'Annotazioni',
    es: 'Anotaciones',
    pt: 'Anotações',
    ru: 'Примечания',
    hi: 'टिप्पणियाँ',
    ja: '注記',
    id: 'Catatan',
    zh: '备注',
    ar: 'ملاحظات',
  },
  product: {
    en: 'Product',
    fr: 'Produit',
    de: 'Produkt',
    it: 'Prodotto',
    es: 'Producto',
    pt: 'Produto',
    ru: 'Товар',
    hi: 'उत्पाद',
    ja: '商品',
    id: 'Produk',
    zh: '产品',
    ar: 'المنتج',
  },
  qty: {
    en: 'Qty',
    fr: 'Qté',
    de: 'Menge',
    it: 'Qtà',
    es: 'Cant.',
    pt: 'Qtd',
    ru: 'Кол-во',
    hi: 'मात्रा',
    ja: '数量',
    id: 'Jml',
    zh: '数量',
    ar: 'الكمية',
  },
  unitPrice: {
    en: 'Unit price',
    fr: 'Prix unitaire',
    de: 'Stückpreis',
    it: 'Prezzo unitario',
    es: 'Precio unitario',
    pt: 'Preço unitário',
    ru: 'Цена за ед.',
    hi: 'इकाई मूल्य',
    ja: '単価',
    id: 'Harga satuan',
    zh: '单价',
    ar: 'سعر الوحدة',
  },
  order: {
    en: 'Order',
    fr: 'Commande',
    de: 'Bestellung',
    it: 'Ordine',
    es: 'Pedido',
    pt: 'Pedido',
    ru: 'Заказ',
    hi: 'ऑर्डर',
    ja: '注文',
    id: 'Pesanan',
    zh: '订单',
    ar: 'الطلب',
  },
  customer: {
    en: 'Customer',
    fr: 'Client',
    de: 'Kunde',
    it: 'Cliente',
    es: 'Cliente',
    pt: 'Cliente',
    ru: 'Клиент',
    hi: 'ग्राहक',
    ja: 'お客様',
    id: 'Pelanggan',
    zh: '客户',
    ar: 'العميل',
  },
  discount: {
    en: 'Discount',
    fr: 'Remise',
    de: 'Rabatt',
    it: 'Sconto',
    es: 'Descuento',
    pt: 'Desconto',
    ru: 'Скидка',
    hi: 'छूट',
    ja: '割引',
    id: 'Diskon',
    zh: '折扣',
    ar: 'الخصم',
  },
  totalPaid: {
    en: 'Total paid',
    fr: 'Total payé',
    de: 'Gesamt bezahlt',
    it: 'Totale pagato',
    es: 'Total pagado',
    pt: 'Total pago',
    ru: 'Всего оплачено',
    hi: 'कुल भुगतान',
    ja: '支払合計',
    id: 'Total dibayar',
    zh: '已付总额',
    ar: 'إجمالي المدفوع',
  },
  invoiceWord: {
    en: 'Invoice',
    fr: 'Facture',
    de: 'Rechnung',
    it: 'Fattura',
    es: 'Factura',
    pt: 'Fatura',
    ru: 'Счёт',
    hi: 'चालान',
    ja: '請求書',
    id: 'Faktur',
    zh: '发票',
    ar: 'فاتورة',
  },
  taxReceiptWord: {
    en: 'Tax receipt',
    fr: 'Reçu fiscal',
    de: 'Steuerbeleg',
    it: 'Ricevuta fiscale',
    es: 'Recibo fiscal',
    pt: 'Recibo fiscal',
    ru: 'Налоговая квитанция',
    hi: 'कर रसीद',
    ja: '税務領収書',
    id: 'Tanda terima pajak',
    zh: '税务收据',
    ar: 'إيصال ضريبي',
  },
  receiptWord: {
    en: 'Receipt',
    fr: 'Reçu',
    de: 'Beleg',
    it: 'Ricevuta',
    es: 'Recibo',
    pt: 'Recibo',
    ru: 'Квитанция',
    hi: 'रसीद',
    ja: '領収書',
    id: 'Tanda terima',
    zh: '收据',
    ar: 'إيصال',
  },
  fromWord: {
    en: 'from',
    fr: 'de',
    de: 'von',
    it: 'da',
    es: 'de',
    pt: 'de',
    ru: 'от',
    hi: 'से',
    ja: 'より',
    id: 'dari',
    zh: '来自',
    ar: 'من',
  },
  documentsWord: {
    en: 'documents',
    fr: 'documents',
    de: 'Dokumente',
    it: 'documenti',
    es: 'documentos',
    pt: 'documentos',
    ru: 'документы',
    hi: 'दस्तावेज़',
    ja: '書類',
    id: 'dokumen',
    zh: '文档',
    ar: 'مستندات',
  },
  documentWord: {
    en: 'document',
    fr: 'document',
    de: 'Dokument',
    it: 'documento',
    es: 'documento',
    pt: 'documento',
    ru: 'документ',
    hi: 'दस्तावेज़',
    ja: '書類',
    id: 'dokumen',
    zh: '文档',
    ar: 'مستند',
  },
};

function pick(key: keyof typeof STRINGS, lang: InvoiceMailLang): string {
  const row = STRINGS[key];
  return row[lang] || row.en;
}

export function normalizeInvoiceMailLang(value: string | null | undefined): InvoiceMailLang {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!raw) return 'en';
  const aliased = LANG_ALIASES[raw] || LANG_ALIASES[raw.split(/[-_]/)[0] || ''] || raw.split(/[-_]/)[0];
  if (aliased && SUPPORTED_CODES.has(aliased)) return aliased as InvoiceMailLang;
  return 'en';
}

/** Helvetica (jsPDF default) renders Latin scripts reliably; others use English on the PDF only. */
export function invoicePdfLang(lang: InvoiceMailLang | string | null | undefined): InvoiceMailLang {
  const code = normalizeInvoiceMailLang(lang);
  if (code === 'ru' || code === 'hi' || code === 'zh' || code === 'ar' || code === 'ja') return 'en';
  return code;
}

export function invoiceMoneyLocale(lang: InvoiceMailLang | string | null | undefined): string {
  const code = normalizeInvoiceMailLang(lang);
  const map: Partial<Record<InvoiceMailLang, string>> = {
    en: 'en-GB',
    fr: 'fr-FR',
    de: 'de-DE',
    it: 'it-IT',
    es: 'es-ES',
    pt: 'pt-PT',
    ru: 'ru-RU',
    hi: 'hi-IN',
    ja: 'ja-JP',
    id: 'id-ID',
    zh: 'zh-CN',
    ar: 'ar-SA',
  };
  return map[code] || 'en-GB';
}

export function invoiceMailCopy(lang: InvoiceMailLang | string | null | undefined): InvoiceMailCopy {
  const code = normalizeInvoiceMailLang(lang);
  const invoiceWord = pick('invoiceWord', code);
  const taxReceiptWord = pick('taxReceiptWord', code);
  const receiptWord = pick('receiptWord', code);
  const fromWord = pick('fromWord', code);
  const documentWord = pick('documentWord', code);
  const documentsWord = pick('documentsWord', code);

  return {
    attachedDocument: pick('attachedDocument', code),
    date: pick('date', code),
    member: pick('member', code),
    detail: pick('detail', code),
    total: pick('total', code),
    paid: pick('paid', code),
    residual: pick('residual', code),
    payMode: pick('payMode', code),
    operator: pick('operator', code),
    annotations: pick('annotations', code),
    product: pick('product', code),
    qty: pick('qty', code),
    unitPrice: pick('unitPrice', code),
    order: pick('order', code),
    customer: pick('customer', code),
    discount: pick('discount', code),
    totalPaid: pick('totalPaid', code),
    invoiceFrom: (number, seller) => `${invoiceWord} ${number} ${fromWord} ${seller}`,
    invoiceTitle: (number) => `${invoiceWord} ${number}`,
    documentTitle: (type, number) => (number ? `${type} n. ${number}` : type),
    receiptsSubject: (count, clubName) =>
      count === 1
        ? `1 ${documentWord} - ${clubName}`
        : `${count} ${documentsWord} - ${clubName}`,
    localizeDocumentType: (raw) => {
      const key = raw.trim().toLowerCase();
      if (key === 'tax receipt') return taxReceiptWord;
      if (key === 'invoice') return invoiceWord;
      if (key === 'receipt' || key === 'simple receipt') return receiptWord;
      return raw;
    },
  };
}
