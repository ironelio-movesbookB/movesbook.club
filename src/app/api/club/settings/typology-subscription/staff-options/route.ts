import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures';
import { listClubStaffArchive } from '@/lib/club/clubStaffService';
import { listClubCoaches, workspaceFromContext } from '@/lib/club/clubCoachService';
import { parseEmploymentAreas } from '@/lib/club/clubStaff.constants';

export const dynamic = 'force-dynamic';

type TechnicalRole = 'Coach' | 'Personal Trainer' | 'Instructor';
type VendorRole = 'Sales' | 'Customers Care';

type StaffOption<R extends string> = {
  /** Saved in the typology: `coach:<id>` for coaches, the club staff id otherwise. */
  id: string;
  name: string;
  roles: R[];
};

const byName = <T extends { name: string }>(a: T, b: T) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/**
 * Dropdowns of the typology (course) settings, for the club selected:
 * - "All technical team": coaches (Coaches archive) + staff with the Personal trainer / Instructor employment area;
 * - "Vendors": staff with the Sales / Customers Care employment area.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const clubId = auth.ctx.club.id;

    const loadCoaches = async () => {
      try {
        return await listClubCoaches(workspaceFromContext(auth.ctx), 'active');
      } catch (error) {
        // The coaches are optional: the staff (personal trainers, instructors, vendors) is listed anyway.
        console.error('typology staff-options coaches:', error);
        return [];
      }
    };
    const [archive, coaches] = await Promise.all([listClubStaffArchive(auth.ctx), loadCoaches()]);

    const technicalTeam: StaffOption<TechnicalRole>[] = coaches.map((coach) => ({
      id: `coach:${coach.id}`,
      name: [coach.firstName, coach.surname].filter(Boolean).join(' ').trim() || coach.email || 'Coach',
      roles: ['Coach'],
    }));
    const vendors: StaffOption<VendorRole>[] = [];

    const seen = new Set<string>();
    for (const row of archive.memberships ?? []) {
      if (row.isCoach || row.workspaceId !== clubId || seen.has(row.id)) continue;
      seen.add(row.id);
      const areas = row.employmentAreas?.length ? row.employmentAreas : parseEmploymentAreas(row.role);
      const name = String(row.name || row.username || '').trim() || 'Staff';

      const technical: TechnicalRole[] = [];
      if (areas.includes('Personal trainer')) technical.push('Personal Trainer');
      if (areas.includes('Instructor')) technical.push('Instructor');
      if (technical.length) technicalTeam.push({ id: row.id, name, roles: technical });

      const sales: VendorRole[] = [];
      if (areas.includes('Sales')) sales.push('Sales');
      if (areas.includes('Customers Care')) sales.push('Customers Care');
      if (sales.length) vendors.push({ id: row.id, name, roles: sales });
    }

    technicalTeam.sort(byName);
    vendors.sort(byName);
    return NextResponse.json({ technicalTeam, vendors });
  } catch (error) {
    console.error('GET typology-subscription/staff-options:', error);
    return NextResponse.json({ error: 'Failed to load the staff' }, { status: 500 });
  }
}
