import { RequirePortalSession } from '@/components/require-portal-session';
import { PortalCaseHome } from '@/screens/portal/case-home';

/** `/portal/cases/<caseId>` — one of the client's cases, behind the portal's guard. */
export default function PortalCaseRoute() {
  return (
    <RequirePortalSession>
      <PortalCaseHome />
    </RequirePortalSession>
  );
}
