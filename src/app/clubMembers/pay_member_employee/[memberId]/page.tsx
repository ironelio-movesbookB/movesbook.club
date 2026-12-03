'use client';

import PayMemberCreditForm from '@/components/club/payments/PayMemberCreditForm';

export default function PayMemberEmployeeForPersonPage() {
  return (
    <div className="min-h-full bg-[#f2f6f4]">
      <header className="border-b-4 border-[#8fc8ad] bg-[#123b40] px-4 py-6 text-white sm:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="mb-1 text-xs font-semibold uppercase text-[#a9d8c1]">Club finance</p>
          <h1 className="text-2xl font-semibold">Pay a member or employee</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#d3e6df]">
            Record a credit earned by a club member or employee.
          </p>
        </div>
      </header>
      <div className="px-3 py-6 sm:px-6 sm:py-8">
        <PayMemberCreditForm />
      </div>
    </div>
  );
}
