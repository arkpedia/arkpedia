import dynamic from 'next/dynamic';
import { useContext, useEffect, useState } from 'react';
import { SiteTextContext } from '@/lib/i18n/useSiteText';

const AdminTranslationTools = dynamic(() => import('@/components/dashboard/AdminTranslationTools'), { ssr: false });
const TranslationReport = dynamic(() => import('./TranslationReport'), { ssr: false });

/** Staff controls stay in a separate chunk. A hostname only chooses which
 * bundle to request. The Admin API authenticates the editor on every call. */
export default function TranslationTools({ path }: { path: string }) {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const { index, reporting } = useContext(SiteTextContext);
  useEffect(() => { setAdmin(['admin.arkpedia.net', 'admin.localhost'].includes(window.location.hostname)); }, []);
  if (/^\/(?:account|admin-preview|auth|dashboard|friends|import|login|profile|profiles|settings|share|shared|users)(?:\/|$)/.test(path)) return null;
  if (admin === null) return null;
  if (admin) return <AdminTranslationTools index={index} />;
  if (!index || !reporting) return null;
  return <TranslationReport key={index.language} index={index} />;
}
