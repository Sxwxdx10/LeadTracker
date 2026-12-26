import { Metadata } from 'next';
import { t } from '@/lib/i18nScreens';

export const metadata: Metadata = {
  get title() { return t('common.leads'); },
  get description() { return t('leads.gestionLeadsProspects'); },
};

export default function LeadsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
