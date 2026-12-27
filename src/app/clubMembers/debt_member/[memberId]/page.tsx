'use client';

import DebtMemberForm from '@/components/club/debts/DebtMemberForm';
import { getProcedureDefinition } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';

export default function DebtMemberForMemberPage() {
  const def = getProcedureDefinition(PROCEDURE_TYPE_CODES.MEMBER_DEBT)!;

  return (
    <div className="min-h-full bg-[#f2f6f4]">
      <header className="border-b-4 border-[#8fc8ad] bg-[#123b40] px-4 py-6 text-white sm:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="mb-1 text-xs font-semibold uppercase text-[#a9d8c1]">Club finance</p>
          <h1 className="text-2xl font-semibold">{def.form.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#d3e6df]">{def.form.subtitle}</p>
        </div>
      </header>
      <div className="px-3 py-6 sm:px-6 sm:py-8">
        <DebtMemberForm />
      </div>
    </div>
  );
}
