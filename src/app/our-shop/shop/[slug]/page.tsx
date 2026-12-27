import { Suspense } from 'react';
import ShopClient from '@/components/our-shop/ShopClient';

export default function PublicShopPage({ params }: { params: { slug: string } }) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading shop…</div>}>
      <ShopClient slug={params.slug} />
    </Suspense>
  );
}
