import { prisma } from '@/lib/prisma';
import {
  fetchTaxDocumentClubSettings,
  updateTaxDocumentCounter,
} from '@/lib/club/otherSettingsReader';
import {
  counterKeyForDocumentType,
  counterValueForDocumentType,
  TAX_DOCUMENT_TYPE_OPTIONS,
} from '@/lib/procedures/taxDocumentDefaults';

type NumberingContext = {
  /** Club owner: the counters are stored on his settings row. */
  userId: string;
  clubId: string;
};

function counterNumber(value: string): number {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Types sharing one progressive series (e.g. Simple receipt and Receipt to be signed). */
function seriesTypes(documentType: string): string[] {
  const key = counterKeyForDocumentType(documentType);
  const types = TAX_DOCUMENT_TYPE_OPTIONS.filter((type) => counterKeyForDocumentType(type) === key) as string[];
  return types.includes(documentType) ? types : [...types, documentType];
}

async function numberUsed(clubId: string, documentType: string, number: string, receiptDate: Date) {
  const year = receiptDate.getUTCFullYear();
  const found = await prisma.procedureReceipt.findFirst({
    where: {
      clubId,
      documentType: { in: seriesTypes(documentType) },
      documentNumber: number,
      receiptDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
    },
    select: { id: true },
  });
  return Boolean(found);
}

/**
 * Gives the receipt the next free number of its document type and saves it through `create`.
 * One MySQL lock per club and series keeps two desks (or a desk and an online payment) from
 * taking the same number. A typed number is kept when it is ahead of the counter and free;
 * a number at or below the counter was only a preview that someone else has already used.
 */
export async function createNumberedReceipt<T>(
  ctx: NumberingContext,
  input: { documentType: string; requestedNumber?: string | null; receiptDate: Date },
  create: (documentNumber: string) => Promise<T>,
): Promise<{ result: T; documentNumber: string }> {
  const key = counterKeyForDocumentType(input.documentType);
  const lockName = `mb_receipt_${ctx.clubId}_${key}`.slice(0, 64);

  return prisma.$transaction(
    async (lockTx) => {
      const locked = await lockTx.$queryRawUnsafe<Array<{ l: number | bigint | null }>>(
        'SELECT GET_LOCK(?, 10) AS l',
        lockName,
      );
      if (Number(locked[0]?.l ?? 0) !== 1) {
        console.error('createNumberedReceipt: lock timeout, numbering without lock', lockName);
      }
      try {
        const settings = await fetchTaxDocumentClubSettings(ctx);
        const counter = counterNumber(counterValueForDocumentType(settings, input.documentType));
        const requested = String(input.requestedNumber ?? '').trim();

        let documentNumber = '';
        if (requested && !/^\d+$/.test(requested)) {
          if (!(await numberUsed(ctx.clubId, input.documentType, requested, input.receiptDate))) {
            documentNumber = requested;
          }
        }
        if (!documentNumber) {
          let next = Math.max(counter + 1, /^\d+$/.test(requested) ? Number(requested) : 0);
          for (let guard = 0; guard < 1000; guard += 1) {
            if (!(await numberUsed(ctx.clubId, input.documentType, String(next), input.receiptDate))) break;
            next += 1;
          }
          documentNumber = String(next);
        }

        const result = await create(documentNumber);
        if (/^\d+$/.test(documentNumber) && Number(documentNumber) > counter) {
          await updateTaxDocumentCounter(ctx, input.documentType, documentNumber).catch((error) => {
            console.error('createNumberedReceipt: counter update failed:', error);
          });
        }
        return { result, documentNumber };
      } finally {
        await lockTx.$queryRawUnsafe('SELECT RELEASE_LOCK(?)', lockName).catch(() => undefined);
      }
    },
    { maxWait: 15000, timeout: 30000 },
  );
}
