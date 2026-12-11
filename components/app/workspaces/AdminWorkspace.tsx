'use client';

import React from 'react';
import AdPlansSection from '@/components/admin/AdPlansSection';
import AdCouponsSection from '@/components/admin/AdCouponsSection';
import RootOnly from '@/components/admin/RootOnly';
import { ShieldAlert } from 'lucide-react';
import AdminPanel from '@/views/AdminPanel';
import AdminShell from '@/components/admin/AdminShell';
import AdminMfaGate from '@/components/admin/AdminMfaGate';
import GroupReportsSection from '@/components/admin/GroupReportsSection';
import MessageReportsSection from '@/components/admin/MessageReportsSection';
import NewsCommentReportsSection from '@/components/admin/NewsCommentReportsSection';
import InvitesSection from '@/components/admin/InvitesSection';
import MarketingSection from '@/components/admin/MarketingSection';
import UtmSection from '@/components/admin/UtmSection';
import IntegrationsSection from '@/components/admin/IntegrationsSection';
import EmailTemplatesSection from '@/components/admin/EmailTemplatesSection';
import BreakersSection from '@/components/admin/BreakersSection';
import OperationsOverviewSection from '@/components/admin/ops/OperationsOverviewSection';
import PermissionsSection from '@/components/admin/ops/PermissionsSection';
import MonitoringSection from '@/components/admin/ops/MonitoringSection';
import FeedbackSection from '@/components/admin/ops/FeedbackSection';
import AuditSection from '@/components/admin/ops/AuditSection';
import ContentModerationSection from '@/components/admin/ContentModerationSection';
import NewsEditorialSection from '@/components/admin/NewsEditorialSection';
import { UserRole, type User } from '@/types';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type AdminWorkspaceProps = {
  currentUser: User;
  pathname: string;
};

const AdminAccessDenied: React.FC = () => {
  const { tx } = useLanguage();
  return (
  <div className="px-5 pt-4">
    <div className="rounded-[32px] border border-slate-100 bg-surface p-6 shadow-sm">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-3xl bg-red-50 text-red-600">
        <ShieldAlert size={28} />
      </div>
      <h1 className="mt-5 text-h2 font-bold text-foreground">{tx('Acesso restrito')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {tx('Seu usuário não possui permissão de administrador para acessar esta área.')}
      </p>
    </div>
  </div>
);
};

const AdminWorkspaceContent: React.FC<AdminWorkspaceProps> = ({ currentUser, pathname }) => {
  const isModerator = currentUser.role === UserRole.MODERATOR;
  // UTM: aberto a quem tem a permissão dedicada (inclusive fora de admin/moderação); a API confere o acesso no servidor.
  if (pathname.split('/')[2] === 'utm') {
    return <AdminShell user={currentUser}><UtmSection /></AdminShell>;
  }
  if (currentUser.role !== UserRole.ADMIN && !isModerator) {
    return <AdminAccessDenied />;
  }

  const segment = pathname.split('/')[2] || '';
  if (segment === 'news') {
    return <AdminShell user={currentUser}><NewsEditorialSection canDelete={!isModerator} /></AdminShell>;
  }

  if (segment === 'content') {
    return <AdminShell user={currentUser}><ContentModerationSection canDelete={!isModerator} /></AdminShell>;
  }

  if (isModerator) {
    if (segment !== 'moderation') return <AdminAccessDenied />;
    return <AdminShell user={currentUser}><div className="mx-auto max-w-6xl p-5 sm:p-8"><GroupReportsSection /><MessageReportsSection /><NewsCommentReportsSection /></div></AdminShell>;
  }

  if (segment === 'invites') {
    return <AdminShell user={currentUser}><InvitesSection /></AdminShell>;
  }

  const rootSections: Record<string, React.ReactNode> = {
    operations: <OperationsOverviewSection />,
    integrations: <IntegrationsSection />,
    features: <BreakersSection />,
    permissions: <PermissionsSection />,
    monitoring: <MonitoringSection />,
    feedback: <FeedbackSection />,
    emails: <EmailTemplatesSection defaultEmail={currentUser.email} />,
    audit: <AuditSection />,
    plans: <AdPlansSection />,
    coupons: <AdCouponsSection />,
  };
  if (Object.hasOwn(rootSections, segment)) {
    return <AdminShell user={currentUser}><RootOnly>{rootSections[segment]}</RootOnly></AdminShell>;
  }

  if (segment === 'marketing') {
    return <AdminShell user={currentUser}><MarketingSection /></AdminShell>;
  }
  const sectionBySegment = {
    ads: 'ads',
    moderation: 'moderation',
    businesses: 'businesses',
    events: 'events',
    users: 'users',
    regions: 'regions',
    imports: 'imports',
    banners: 'banners',
    analytics: 'analytics',
  } as const;
  const initialSection = sectionBySegment[segment as keyof typeof sectionBySegment] ?? 'overview';

  return <AdminShell user={currentUser}><AdminPanel user={currentUser} initialSection={initialSection} /></AdminShell>;
};

// Administradores passam pela segunda etapa por SMS (quando ligada no servidor) antes de ver o painel.
const AdminWorkspace: React.FC<AdminWorkspaceProps> = (props) =>
  props.currentUser.role === UserRole.ADMIN || props.currentUser.role === UserRole.MODERATOR ? <AdminMfaGate><AdminWorkspaceContent {...props} /></AdminMfaGate> : <AdminWorkspaceContent {...props} />;

export default AdminWorkspace;
