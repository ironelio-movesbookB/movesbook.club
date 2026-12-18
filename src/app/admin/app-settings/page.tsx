import { redirect } from 'next/navigation';

export default function DashboardIndex() {
  redirect('/admin/app-settings/home');
}
