import type { Metadata } from 'next';
import { PublicNotice } from '@/components/legal/public-notice';
import { COMPANY, PRIVACY_SECTIONS } from '@/lib/public-legal';

export const metadata: Metadata = {
  title: 'Privacy notice',
  description: `What AriForce collects, who can see it, and how to raise a request. Operated by ${COMPANY}.`,
};

export default function PrivacyPage() {
  return (
    <PublicNotice
      title="Privacy notice"
      lede={`${COMPANY} operates AriForce for authorised employees and other approved users. Effective 16 November 2026. This notice explains what personal data AriForce collects, why, who can see it, and how to raise a request.`}
      sections={PRIVACY_SECTIONS}
      currentPath="/privacy"
      more={{ href: '/account-deletion', label: 'Ask to delete an account' }}
    />
  );
}
