import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import PROJECT_ART from '@/config/community-project-art.json';
import Image, { ApplicationImage, ContentArt } from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import dynamic from 'next/dynamic';
import type { ChibiModel } from '@/lib/operators/chibi';
import styles from '@/components/community/CommunityProjects.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { COMMUNITY_TEXT } from '@/components/community/strings';
const DesktopChibisArt = dynamic(() => import('@/components/community/DesktopChibisArt'), { ssr: false });



interface CommunityProject { id: string; category: string; name: string; description: string; platform?: string; href?: string; wiki?: string; action: string; source?: string; mark?: string; art?: string; logo?: string }

export default function CommunityProjectsPage({ chibis }: { chibis: { name: string; model: ChibiModel }[] }) {
  const record = useReleaseTable<{ projects: CommunityProject[] }>('community-projects');
  const text = useSiteText(COMMUNITY_TEXT);
  const copy = useRecordEditorialText('record-projects');
  const projects = record.projects.map(project => ({ ...project, href: project.href ?? project.wiki!, platform: project.platform ?? new URL(project.wiki!).hostname }));
  return <>
    <PageMeta title={text('projects.metaTitle')} description={text('projects.metaDescription')} path="/community/projects" />
    <PageHeader title={text('projects.title')} sub={<>{text('projects.sub')} <InfoPopover label={text('projects.aboutLabel')}><p>{text('projects.about')}</p></InfoPopover></>} />
    <main>
      <div className={`community-projects-grid ${styles.grid}`}>
        {projects.map(project => {
          const isFeatured = project.id === 'chibis';
          const category = copy(project.id, 'category', project.category);
          const description = copy(project.id, 'description', project.description);
          const action = copy(project.id, 'action', project.action);
          const artClass = `community-project-art community-project-art-${project.id} ${styles.art}${project.id === 'stronghold' ? ` ${styles.artStronghold}` : ''}${isFeatured ? ` ${styles.artDesktop}` : ''}`;
          return <article className={`panel community-project ${styles.card}${isFeatured ? ` ${styles.featured}` : ''}`} key={project.id} aria-labelledby={`project-${project.id}`}>
            {(isFeatured || project.mark || project.art || project.logo) && <a href={project.href} target="_blank" rel="noopener noreferrer" className={artClass} aria-label={action.text} lang={action.lang}>
              {project.logo ? <ApplicationImage className="community-project-logo" asset={{ repository: 'arkpedia-image-assets', revision: PROJECT_ART.revision, path: project.logo }} width={640} height={400} alt="" sizes="(max-width: 720px) 100vw, (max-width: 1100px) 50vw, 33vw" /> : project.mark ? <span className="community-project-game" aria-hidden="true"><ContentArt src={project.mark} className="community-project-game-mark" /><span>{withNodes(params => text('projects.strongholdMark', params), { lineBreak: <br /> })}</span></span> : project.art ? <Image src={project.art} alt="" width={640} height={400} sizes="(max-width: 720px) 100vw, (max-width: 1100px) 50vw, 33vw" />
                : <DesktopChibisArt models={chibis} />}
            </a>}
            <div className={`community-project-copy ${styles.copy}${isFeatured ? ` ${styles.featuredCopy}` : ''}`}>
              <span className="label-tag" lang={category.lang}>{category.text}</span>
              <h2 id={`project-${project.id}`} className="entity-title entity-title-sm">{project.name}</h2>
              <p className={styles.desc} lang={description.lang}>{description.text}</p>
              <div className={styles.footer}>
                <span className={`community-project-platform ${styles.platform}`}>{project.platform}</span>
                <div className="community-project-actions">
                  {isFeatured
                    ? <a className="primary btn-sm" href={project.href} target="_blank" rel="noopener noreferrer" lang={action.lang}>{action.text} ↗</a>
                    : <a className="btn btn-sm" href={project.href} target="_blank" rel="noopener noreferrer" lang={action.lang}>{action.text} ↗</a>}
                  {project.source && <a className="ghost btn-sm" href={project.source} target="_blank" rel="noopener noreferrer">{text('projects.source')}</a>}
                </div>
              </div>
            </div>
          </article>;
        })}
      </div>
    </main>
  </>;
}

export const getStaticProps = withContentPage('/community/projects', async () => {
  // Only these two pinned showcase models belong to the code-owned directory.
  // Importing the full catalogue adds 3.16 MB to every Worker cold start.
  return { props: { chibis: PROJECT_ART.companions } };
}, { bundledWhenUnpublished: true, tables: { 'community-projects': async () => (await import('@/data/community-projects.json')).default } });
