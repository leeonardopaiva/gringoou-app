import App from '../../App';
import { getCachedServerAuthSession } from '@/lib/server/auth-session';
import { getCommunityPostsPage } from '@/lib/server/community-posts';
import type { CommunityInitialData } from '@/lib/content-contracts';
import type { BusinessesInitialData, EventsInitialData, JobsInitialData, ProfileInitialData } from '@/lib/content-contracts';
import { getBusinessesPage } from '@/lib/server/businesses';
import { getEventsPage } from '@/lib/server/events';
import { getJobsPage } from '@/lib/server/jobs';
import { getProfileData } from '@/lib/server/profile';
import { redirect } from 'next/navigation';
import { PanelsDictionary } from '@/components/i18n/PanelsDictionary';
import { ROOT_ADMIN_SECTIONS } from '@/lib/admin-sections';
import { isRootAdminEmail } from '@/lib/root-admin';

export default async function CatchAllPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const [{ slug }, session] = await Promise.all([params, getCachedServerAuthSession()]);

  if (slug[0] === 'profissional' && slug[1]) {
    redirect(`/perfil/${encodeURIComponent(slug[1])}`);
  }
  // Defesa em profundidade: as telas exclusivas nem são montadas para outra pessoa (as APIs também recusam).
  if (slug[0] === 'admin' && ROOT_ADMIN_SECTIONS.has(slug[1] ?? '') && !isRootAdminEmail(session?.user?.email)) {
    redirect('/admin');
  }
  let initialCommunityData: CommunityInitialData | undefined;
  let initialBusinessesData: BusinessesInitialData | undefined;
  let initialEventsData: EventsInitialData | undefined;
  let initialJobsData: JobsInitialData | undefined;
  let initialProfileData: ProfileInitialData | undefined;

  if (slug[0] === 'community' && session?.user?.regionKey) {
    try {
      const page = await getCommunityPostsPage({
        session,
        regionKey: session.user.regionKey,
        limit: 5,
        offset: 0,
      });
      initialCommunityData = { ...page, regionKey: session.user.regionKey };
    } catch (error) {
      console.error('Failed to load initial Community feed on the server:', error);
    }
  }

  if (slug.length === 1 && slug[0] === 'profile' && session?.user?.id) {
    try {
      initialProfileData = (await getProfileData(session.user.id)) ?? undefined;
    } catch (error) {
      console.error('Failed to load initial Profile on the server:', error);
    }
  }

  if (slug.length === 1 && slug[0] === 'businesses' && session?.user?.regionKey) {
    try {
      const page = await getBusinessesPage({ session, regionKey: session.user.regionKey });
      initialBusinessesData = { ...page, regionKey: session.user.regionKey };
    } catch (error) {
      console.error('Failed to load initial Businesses on the server:', error);
    }
  }

  if (slug.length === 1 && (slug[0] === 'events' || slug[0] === 'marketplace') && session?.user?.regionKey) {
    try {
      const page = await getEventsPage({ session, regionKey: session.user.regionKey });
      initialEventsData = { ...page, regionKey: session.user.regionKey };
    } catch (error) {
      console.error('Failed to load initial Events on the server:', error);
    }
  }

  if (slug.length === 1 && slug[0] === 'jobs') {
    try {
      initialJobsData = await getJobsPage(session?.user?.regionKey);
    } catch (error) {
      console.error('Failed to load initial Jobs on the server:', error);
    }
  }

  const app = (
    <App
      initialCommunityData={initialCommunityData}
      initialBusinessesData={initialBusinessesData}
      initialEventsData={initialEventsData}
      initialJobsData={initialJobsData}
      initialProfileData={initialProfileData}
    />
  );

  // Os textos do painel de administração só são entregues nessa tela.
  return slug[0] === 'admin' ? <PanelsDictionary>{app}</PanelsDictionary> : app;
}
