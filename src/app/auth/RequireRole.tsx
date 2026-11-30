// One guard for the pages limited to a role. It only decides what the screen shows: the database
// refuses anyone else whatever the screen does (row-level security and require_admin/require_editor).
import type { ReactNode } from 'react';
import type { AppUser, UserRole } from '../../modules/intervention-map/data/types';
import { PageNoAccess } from '../../modules/intervention-map/overview/PageState';

export function RequireRole({ user, roles, title, refusal, children }: { user: AppUser; roles: readonly UserRole[]; title: string; refusal: ReactNode; children: ReactNode }) {
  if (!roles.includes(user.role)) return <PageNoAccess title={title}>{refusal}</PageNoAccess>;
  return <>{children}</>;
}
