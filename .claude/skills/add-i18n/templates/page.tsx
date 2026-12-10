import { hasLocale, useTranslations } from 'next-intl'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { Appear } from '@/components/Appear'
import { Button } from '@/components/Button'
import { TextReveal } from '@/components/TextReveal'
import { LOCALES } from '@/i18n/config'
import { getPathname } from '@/i18n/navigation'
import { pageMetadata } from '@/lib/metadata'
import { SEQUENCE_STEP } from '@/lib/motion'
import { PAGE_DESCRIPTIONS } from '@/lib/page-description'
import { SITE_TITLE } from '@/lib/site'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!hasLocale(LOCALES, locale)) notFound()
  await connection()
  const payload = await getPayload({ config })
  const home = await payload.findGlobal({ slug: 'home-page', locale, depth: 1 })
  return pageMetadata({
    title: SITE_TITLE,
    description: PAGE_DESCRIPTIONS['home-page'],
    path: getPathname({ href: '/', locale }),
    meta: home.meta
  })
}

export default function Home() {
  const t = useTranslations('home')
  return (
    <main className='flex flex-1 flex-col items-start gap-8 px-6 py-24'>
      <TextReveal as='h1' trigger='load' className='text-4xl font-semibold tracking-tight md:text-6xl'>
        {t('title')}
      </TextReveal>
      <TextReveal as='p' trigger='load' delay={SEQUENCE_STEP} className='text-typo-secondary max-w-xl text-lg'>
        {t('subtitle')}
      </TextReveal>
      <Appear effect='fade' trigger='load' delay={SEQUENCE_STEP * 2}>
        <Button href='/admin' text={t('openAdmin')} arrow='right' />
      </Appear>
    </main>
  )
}
