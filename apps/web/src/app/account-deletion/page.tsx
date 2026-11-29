import type { Metadata } from 'next';
import { PublicNotice } from '@/components/legal/public-notice';
import { COMPANY, DELETION_SECTIONS } from '@/lib/public-legal';

export const metadata: Metadata = {
  title: 'Delete an account',
  description: `How to ask ${COMPANY} to close an AriForce login, and which work records the law requires the company to keep.`,
};

export default function AccountDeletionPage() {
  return (
    <PublicNotice
      title="Delete an AriForce account"
      lede={`Ask ${COMPANY} to close an AriForce login. Effective 29 November 2026. Work records the law requires the company to keep stay on the books.`}
      sections={DELETION_SECTIONS}
      currentPath="/account-deletion"
      showMail
      more={{ href: '/privacy', label: 'Read the privacy notice' }}
    />
  );
}
