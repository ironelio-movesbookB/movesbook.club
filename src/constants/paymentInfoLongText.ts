import { fetchTranslationValues } from './infoRepsLongText';
import { PAYMENT_INFO_DEFAULTS } from './paymentInfoDefaults';
import { normalizeToolsLanguage } from '@/utils/toolsProfileLanguage';

/** DB / Language settings → Long texts key (Settings → Language → Long texts → Management). */
export const PAYMENT_INFO_TRANSLATION_KEY = 'Payment_info' as const;

/** Fallback when Language → Long texts has no `Payment_info` entry for the user locale. */
export const PAYMENT_INFO_DEFAULT_EN = `<h3>TYPES OF AUTOMATIC PAYMENTS</h3>
<h4>SEPA</h4>
<p><strong>1. SEPA Direct Debit (SDD)</strong><br>– This is a true automatic payment arrangement agreed upon with a creditor. You authorize a company (such as an energy provider, gym, or mobile phone carrier) to automatically withdraw funds from your current account on the invoice or installment due date. How it works: You sign an authorization mandate just once. From that point on, the company requests the amount due from your bank each month (or every two months), and the bank automatically makes the payment on the exact due date. Typical use: Utility bills, recurring subscriptions, loan installments.</p>
<p><strong>2. Scheduled or Standing SEPA Credit Transfer</strong><br>– If, instead of a company withdrawing the funds, you want to schedule your bank to send a specific amount on a specific date, you are using a scheduled SEPA credit transfer. Scheduled Transfer: You set up a single transfer today with a future execution date (e.g., "pay on the 30th of next month"). Standing Order (or Recurring Transfer): You set up an automatic, repeating payment (e.g., "send €500 to the landlord for rent on the 1st of every month").</p>
<h4>CBILL</h4>
<p>Unlike SEPA Direct Debit, CBILL is a service for paying payment slips and notices from public administration bodies (pagoPA) or private companies directly via your online banking platform. It is the digital evolution of the traditional postal payment slip: you enter the codes manually (or scan a QR code) and authorize a one-off payment right then and there. However, you can achieve a "pay on a specific date" outcome in two different ways:</p>
<p><strong>1. Scheduling the payment (if your bank allows it)</strong><br>When you enter a CBILL or pagoPA code into your online banking system, some banks let you change the execution date before giving final confirmation. How it works: If today is September 23rd but the bill is due on the 30th, you can enter the details today and select September 30th as the debit date. The bank will hold the payment in the queue and automatically send it on that day. Note: not all banking apps offer this option for CBILL/pagoPA forms.</p>
<p><strong>2. Activating SEPA Direct Debit (for future payments)</strong><br>If you want a specific bill to be paid automatically every month without you having to do anything, CBILL is not the right tool. You need to look for the "Direct Debit" (or SDD / SEPA) option on the bill. You will usually find a QR code or a link to activate automatic payments for future invoices.</p>
<h4>MAV</h4>
<p>Much like the CBILL system we discussed, the MAV (<em>By means of a notice</em>) is a single, manual payment slip. It is issued with a 17-digit identification code and a specific due date; however, the bank will never automatically withdraw the funds from your account on the due date unless you manually authorize the payment each time. That said, you can manage the payment date as follows: How do you pay a MAV on a specific date? When entering MAV details via online banking (inputting the numeric code and the amount), many banks allow you to set a deferred "execution date." For example: If you receive a university tuition MAV today but it is due on the 30th of the month, you can enter the details now and select the 30th as the date for the bank to process the payment. The bank will hold the transaction as pending and execute it automatically on that day.</p>
<h4>F24</h4>
<p>The F24 is the official form used in Italy to pay the vast majority of taxes, levies, and social security contributions (such as IRPEF, IMU, VAT, or INPS payments). Since these are tax obligations owed to the State or local authorities, there is no automatic, ongoing withdrawal from your account. Each time a tax payment is due, a specific F24 form is generated with dedicated tax codes and amounts that you must personally authorize. However, precisely because taxes have strict deadlines, the system allows you to schedule the payment for a specific future date. How do you pay an F24 "on a specific date"? There are two main channels for choosing when the funds are debited—very useful if you want to enter the details today but have the money leave your account only on the actual due date: Via your online banking service: When filling out the F24 on your bank's website, almost all institutions allow you to select the value date or execution date. You can enter the details days in advance and set the tax deadline as the debit date. Via the Revenue Agency’s online services (Fisconline/Entratel): If you (or your accountant) submit the F24 directly through the Revenue Agency website, you are asked for an IBAN and can specify the exact date on which the State should withdraw the funds. Many accountants submit F24 forms at the beginning of the month, scheduling the automatic debit for the 16th (a common tax deadline).</p>
<h4>CHEQUE\\PAYMENT SLIP</h4>
<p>In reality, this English term combines two traditional, paper-based concepts: a check and a payment slip. If you have come across this term (perhaps on a foreign website or in invoicing software), it simply refers to the process of making a manual payment by sending a bank check accompanied by a paper slip. As with Italian payment slips (such as CBILL, MAV, or F24), there is no automation involved. However, you can manage the scheduling as follows: How does a "Check Payment Slip" work? Issuance: A foreign company sends you an invoice that includes a paper slip (a detachable section) at the bottom. Manual action: You must fill out a physical check for the amount due, place it in an envelope along with the slip, and mail it to the creditor. Timing: Payment occurs only when the creditor receives the envelope and physically cashes the check at the bank; you cannot set a specific date for an automatic debit from your account.</p>
<h3>SUMMARY OF AUTOMATIC PAYMENT OPTIONS</h3>
<p>To recap: How can you set up "automatic" payments for specific due dates?<br>If your goal is to ensure a specific bill is paid automatically on the due date—without having to remember it every month—here is the definitive guide to the tools we’ve analyzed:</p>
<p><strong>YES (Automatic and Recurring): SEPA Direct Debit (SDD).</strong><br>This is the only true method that authorizes a company to automatically withdraw funds on the due date (e.g., for utility bills or subscriptions).</p>
<p><strong>YES (Automatic but managed by you): Standing Order / Scheduled Transfer.</strong><br>Your bank sends the funds on the exact date you choose (e.g., for rent).</p>
<p><strong>NO (Manual and One-off): CBILL, MAV, F24, and Checks.</strong><br>These all require manual action for every single payment.<br>At most, online banking allows you to "schedule" the payment a few days in advance so it goes through on the due date, but the process ends there and does not repeat automatically for the next cycle.</p>`;

export const PAYMENT_INFO_DEFAULT_IT = `<h3>TIPI DI PAGAMENTI AUTOMATICI</h3>
<h4>SEPA</h4>
<p><strong>1. Addebito diretto SEPA (SDD)</strong><br>– È un vero accordo di pagamento automatico con un creditore. Autorizzi un’azienda (fornitore di energia, palestra, operatore telefonico, ecc.) a prelevare fondi dal tuo conto corrente alla scadenza della fattura o della rata. Come funziona: firmi un mandato di autorizzazione una sola volta. Da quel momento l’azienda richiede ogni mese (o ogni due mesi) l’importo dovuto alla tua banca, che effettua automaticamente il pagamento alla data di scadenza. Uso tipico: utenze, abbonamenti ricorrenti, rate di finanziamenti.</p>
<p><strong>2. Bonifico SEPA programmato o permanente</strong><br>– Se invece di far prelevare i fondi da un’azienda vuoi far sì che sia la tua banca a inviare un importo in una data specifica, stai usando un bonifico SEPA programmato. Bonifico programmato: imposti oggi un singolo bonifico con data di esecuzione futura (es. “paga il 30 del mese prossimo”). Ordine permanente (o bonifico ricorrente): imposti un pagamento automatico ripetuto (es. “invia 500 € al proprietario per l’affitto il 1° di ogni mese”).</p>
<h4>CBILL</h4>
<p>A differenza dell’addebito diretto SEPA, CBILL è un servizio per pagare bollettini e avvisi della Pubblica Amministrazione (pagoPA) o di aziende private direttamente dall’home banking. È l’evoluzione digitale del bollettino postale: inserisci i codici manualmente (o scansionando un QR code) e autorizzi un pagamento una tantum. Puoi comunque ottenere un pagamento “in una data specifica” in due modi:</p>
<p><strong>1. Programmare il pagamento (se la banca lo consente)</strong><br>Quando inserisci un codice CBILL o pagoPA nell’home banking, alcune banche permettono di cambiare la data di esecuzione prima della conferma finale. Come funziona: se oggi è il 23 settembre e la scadenza è il 30, puoi inserire i dati oggi e scegliere il 30 settembre come data di addebito. La banca tiene il pagamento in coda e lo invia automaticamente quel giorno. Nota: non tutte le app bancarie offrono questa opzione per CBILL/pagoPA.</p>
<p><strong>2. Attivare l’addebito diretto SEPA (per i pagamenti futuri)</strong><br>Se vuoi che una bolletta sia pagata automaticamente ogni mese senza fare nulla, CBILL non è lo strumento giusto. Cerca l’opzione “Addebito diretto” (o SDD / SEPA) sulla bolletta. Di solito trovi un QR code o un link per attivare i pagamenti automatici delle fatture future.</p>
<h4>MAV</h4>
<p>Come il sistema CBILL, il MAV (<em>Pagamento Mediante Avviso</em>) è un bollettino di pagamento singolo e manuale. Viene emesso con un codice identificativo di 17 cifre e una data di scadenza; la banca non preleva mai automaticamente i fondi alla scadenza se non autorizzi tu il pagamento ogni volta. Come pagare un MAV in una data specifica? Inserendo i dati MAV via home banking (codice numerico e importo), molte banche consentono di impostare una “data di esecuzione” differita. Esempio: se oggi ricevi un MAV per le tasse universitarie con scadenza il 30 del mese, puoi inserire i dati ora e scegliere il 30 come data di elaborazione. La banca tiene l’operazione in sospeso e la esegue automaticamente quel giorno.</p>
<h4>F24</h4>
<p>Il modello F24 è il modulo ufficiale usato in Italia per pagare la maggior parte di tasse, tributi e contributi previdenziali (IRPEF, IMU, IVA, INPS, ecc.). Essendo obblighi verso lo Stato o gli enti locali, non esiste un prelievo automatico continuo dal conto. Ogni volta che scade un pagamento, viene generato un F24 specifico con codici tributo e importi da autorizzare personalmente. Proprio perché le scadenze fiscali sono rigide, puoi programmare il pagamento in una data futura. Come pagare un F24 “in una data specifica”? Ci sono due canali principali: Via home banking: compilando l’F24 sul sito della banca, quasi tutti gli istituti permettono di scegliere la data valuta o di esecuzione. Puoi inserire i dati giorni prima e impostare la scadenza fiscale come data di addebito. Via i servizi online dell’Agenzia delle Entrate (Fisconline/Entratel): se tu (o il commercialista) invii l’F24 dal sito dell’Agenzia, viene richiesto un IBAN e puoi indicare la data esatta in cui lo Stato preleverà i fondi. Molti commercialisti inviano gli F24 a inizio mese, programmando l’addebito automatico per il 16 (scadenza fiscale comune).</p>
<h4>ASSEGNO\\BOLLETTINO DI PAGAMENTO</h4>
<p>In realtà questo termine inglese unisce due concetti cartacei tradizionali: l’assegno e il bollettino di pagamento. Se lo trovi (su un sito estero o in un software di fatturazione), indica un pagamento manuale inviando un assegno bancario insieme a un foglio di accompagnamento. Come per i bollettini italiani (CBILL, MAV o F24), non c’è automazione. Come funziona un “Check Payment Slip”? Emissione: un’azienda estera ti invia una fattura con un bollettino (sezione staccabile) in basso. Azione manuale: compili un assegno fisico, lo metti in busta con il bollettino e lo spedisci al creditore. Tempistiche: il pagamento avviene solo quando il creditore riceve la busta e incassa fisicamente l’assegno; non puoi impostare una data di addebito automatico dal conto.</p>
<h3>RIEPILOGO DELLE OPZIONI DI PAGAMENTO AUTOMATICO</h3>
<p>In sintesi: come impostare pagamenti “automatici” per scadenze specifiche?<br>Se l’obiettivo è far pagare una bolletta automaticamente alla scadenza—senza doverci pensare ogni mese—ecco la guida definitiva agli strumenti analizzati:</p>
<p><strong>SÌ (Automatico e ricorrente): Addebito diretto SEPA (SDD).</strong><br>È l’unico metodo vero che autorizza un’azienda a prelevare automaticamente i fondi alla scadenza (es. utenze o abbonamenti).</p>
<p><strong>SÌ (Automatico ma gestito da te): Ordine permanente / Bonifico programmato.</strong><br>La tua banca invia i fondi nella data esatta che scegli (es. affitto).</p>
<p><strong>NO (Manuale e una tantum): CBILL, MAV, F24 e assegni.</strong><br>Tutti richiedono un’azione manuale per ogni singolo pagamento.<br>Al massimo l’home banking permette di “programmare” il pagamento alcuni giorni prima così che parta alla scadenza, ma il processo termina lì e non si ripete automaticamente al ciclo successivo.</p>`;

const CLOSE_LABELS: Record<string, string> = {
  en: 'Close',
  fr: 'Fermer',
  de: 'Schließen',
  it: 'Chiudi',
  es: 'Cerrar',
  pt: 'Fechar',
  ru: 'Закрыть',
  hi: 'बंद करें',
  zh: '关闭',
  ar: 'إغلاق',
  ja: '閉じる',
  id: 'Tutup',
};

const LOADING_LABELS: Record<string, string> = {
  en: 'Loading…',
  fr: 'Chargement…',
  de: 'Laden…',
  it: 'Caricamento…',
  es: 'Cargando…',
  pt: 'A carregar…',
  ru: 'Загрузка…',
  hi: 'लोड हो रहा है…',
  zh: '加载中…',
  ar: 'جارٍ التحميل…',
  ja: '読み込み中…',
  id: 'Memuat…',
};

export function paymentInfoCloseLabel(language: string): string {
  const lang = normalizeToolsLanguage(language);
  return CLOSE_LABELS[lang] || CLOSE_LABELS.en;
}

export function paymentInfoLoadingLabel(language: string): string {
  const lang = normalizeToolsLanguage(language);
  return LOADING_LABELS[lang] || LOADING_LABELS.en;
}

function paymentInfoFallback(language: string): string {
  const lang = normalizeToolsLanguage(language);
  return (
    PAYMENT_INFO_DEFAULTS[lang]?.trim() ||
    (lang === 'it' ? PAYMENT_INFO_DEFAULT_IT : '') ||
    PAYMENT_INFO_DEFAULTS.en?.trim() ||
    PAYMENT_INFO_DEFAULT_EN
  );
}

async function fetchPublicPaymentInfoValues(
  language: string,
): Promise<Record<string, string> | null> {
  try {
    const res = await fetch(`/api/translations?lang=${encodeURIComponent(language)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { strings?: Record<string, Record<string, string>> };
    const localized = data.strings?.[language]?.[PAYMENT_INFO_TRANSLATION_KEY]?.trim() || '';
    const english = data.strings?.en?.[PAYMENT_INFO_TRANSLATION_KEY]?.trim() || '';
    if (!localized && !english) return null;
    return {
      ...(english ? { en: english } : {}),
      ...(localized ? { [language]: localized } : {}),
    };
  } catch {
    return null;
  }
}

export async function fetchPaymentInfoText(language: string): Promise<string> {
  const lang = normalizeToolsLanguage(language);
  const values =
    (await fetchPublicPaymentInfoValues(lang)) ||
    (await fetchTranslationValues(PAYMENT_INFO_TRANSLATION_KEY));
  const localized = values?.[lang]?.trim();
  if (localized) return localized;
  if (lang !== 'en') {
    const builtIn = PAYMENT_INFO_DEFAULTS[lang]?.trim();
    if (builtIn) return builtIn;
  }
  const en = values?.en?.trim();
  if (en) return en;
  return paymentInfoFallback('en');
}
