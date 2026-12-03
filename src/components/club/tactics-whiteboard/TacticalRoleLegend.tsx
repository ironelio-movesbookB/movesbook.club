import { tacticalPlayerRoles, tacticalTeamSize, type TacticalPlayer } from '@/lib/club/tacticalActionTypes';
import { roleColors } from './pitchSettings';

export default function TacticalRoleLegend({ teamCount, players }: {
  teamCount: 1 | 2;
  players: readonly Pick<TacticalPlayer, 'role'>[];
}) {
  return (
    <div className="grid gap-1 text-sm text-slate-600">
      {Array.from({ length: teamCount }, (_, team) => {
        const teamPlayers = players.slice(team * tacticalTeamSize, (team + 1) * tacticalTeamSize);
        const label = team === 0 ? 'Left team' : 'Right team';
        return (
          <div key={label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {teamCount === 2 && <span className="font-semibold">{label}</span>}
            <ul aria-label={`${label} role counts`} className="flex flex-wrap gap-x-3 gap-y-1">
              {tacticalPlayerRoles.map((role) => (
                <li key={role} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-3 w-3 rounded-full border border-slate-400" style={{ backgroundColor: roleColors[role] }} />
                  {teamPlayers.filter((player) => player.role === role).length} {role}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
