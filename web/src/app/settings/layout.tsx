import { Metadata } from 'next';
import { t } from '@/lib/i18nScreens';

export const metadata: Metadata = {
  get title() { return t('common.parametres'); },
  get description() { return t('organization.parametresConfigurationOrganisation'); },
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
