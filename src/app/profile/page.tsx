import { Suspense } from 'react';
import UserProfile from '@/components/UserProfile';

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-500">Loading...</div>}>
      <UserProfile />
    </Suspense>
  );
}
