'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { NoticeSection } from '@/lib/public-legal';

const MAILTO = 'mailto:support@arighnapharma.com?subject=Delete%20my%20AriForce%20account';

export function PublicNotice({
  title,
  lede,
  sections,
  currentPath,
  showMail,
  more,
}: {
  title: string;
  lede: string;
  sections: NoticeSection[];
  currentPath: '/privacy' | '/account-deletion';
  showMail?: boolean;
  more?: { href: '/privacy' | '/account-deletion'; label: string };
}) {
  const [current, setCurrent] = useState(sections[0]?.id ?? '');

  useEffect(() => {
    const heads = sections
      .map((section) => document.getElementById(section.id))
      .filter((node): node is HTMLElement => !!node);
    if (!heads.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setCurrent(visible.target.id);
      },
      { rootMargin: '-18% 0px -62% 0px', threshold: [0.15, 0.4, 1] },
    );
    for (const head of heads) observer.observe(head);
    return () => observer.disconnect();
  }, [sections]);

  return (
    <div className="legal-notice min-h-dvh bg-white text-foreground selection:bg-[var(--accent-100)] [scrollbar-color:var(--neutral-300)_transparent]">
      <header className="sticky top-0 z-10 border-b border-[var(--neutral-200)] bg-white">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-6 px-5">
          <Link
            href="/sign-in"
            className="flex items-center gap-2.5 rounded-md"
            aria-label="AriForce"
          >
            <Image
              src="/brand/ariforce-mark.png"
              alt=""
              width={36}
              height={32}
              priority
              data-af-header-logo
              className="block h-8 w-9"
            />
            <span className="af-page text-[17px] font-semibold tracking-tight text-primary">
              AriForce
            </span>
          </Link>
          <nav aria-label="Legal" className="flex items-center gap-5 text-sm">
            <PageLink href="/privacy" current={currentPath === '/privacy'}>
              Privacy
            </PageLink>
            <PageLink href="/account-deletion" current={currentPath === '/account-deletion'}>
              Delete an account
            </PageLink>
          </nav>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-5xl items-start gap-12 px-5 pt-12 pb-24 lg:grid-cols-[13rem_minmax(0,42rem)] lg:justify-center">
        <nav aria-label="On this page" className="sticky top-24 hidden lg:block">
          <ol className="space-y-2.5">
            {sections.map((section) => {
              const on = section.id === current;
              return (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    aria-current={on ? 'true' : undefined}
                    className={
                      on
                        ? 'text-sm font-medium text-primary'
                        : 'text-sm text-[var(--neutral-700)] hover:text-primary'
                    }
                  >
                    {section.heading}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>

        <article className="af-page min-w-0 max-w-[68ch]">
          <h1 className="text-balance text-4xl font-semibold tracking-tight text-primary">
            {title}
          </h1>
          <p className="mt-5 text-lg leading-8 text-[var(--neutral-800)]">{lede}</p>
          {showMail ? (
            <a
              href={MAILTO}
              className="mt-8 inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-teal)]"
            >
              Email support@arighnapharma.com
            </a>
          ) : null}
          <div className="mt-14 space-y-12">
            {sections.map((section) => (
              <section key={section.id} aria-labelledby={section.id}>
                <h2
                  id={section.id}
                  className="scroll-mt-24 text-xl font-semibold tracking-tight text-primary"
                >
                  {section.heading}
                </h2>
                <div className="mt-4 space-y-4">
                  {section.paragraphs.map((paragraph) => (
                    <p
                      key={paragraph}
                      className="text-[15.5px] leading-7 text-[var(--neutral-800)]"
                    >
                      {paragraph}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>
          {more ? (
            <p className="mt-12">
              <Link
                href={more.href}
                className="font-medium text-primary underline decoration-[var(--brand-teal)] underline-offset-4"
              >
                {more.label}
              </Link>
            </p>
          ) : null}
        </article>
      </div>
    </div>
  );
}

function PageLink({
  href,
  current,
  children,
}: {
  href: '/privacy' | '/account-deletion';
  current: boolean;
  children: string;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={
        current ? 'font-medium text-primary' : 'text-[var(--neutral-700)] hover:text-primary'
      }
    >
      {children}
    </Link>
  );
}
