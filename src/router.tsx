import { Link, createRouter as createTanStackRouter, useMatch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { routeTree } from './routeTree.gen'
import { pickLocale, translate } from '#/lib/i18n'
import { useDocumentTitle } from '#/components/app/kit'
import { Button } from '#/components/ui/button'
import type { Locale, MessageKey } from '#/lib/i18n'

// Shown for missing pages and for pockets or categories the viewer does not belong to.
function Problem({ title, retry }: { title: MessageKey; retry?: () => void }) {
  // The member's language inside the app shell; outside it (an unknown address), the browser's, as on sign-in.
  const member = useMatch({ from: '/_app', shouldThrow: false })?.loaderData?.user.locale
  const [locale, setLocale] = useState<Locale>(member ?? 'en')
  useEffect(() => {
    if (!member) setLocale(pickLocale(navigator.languages))
  }, [member])
  // The root sets lang only from the app shell, so put it back on the way out.
  useEffect(() => {
    const before = document.documentElement.lang
    document.documentElement.lang = locale
    return () => {
      document.documentElement.lang = before
    }
  }, [locale])
  const t = (key: MessageKey) => translate(locale, key)
  useDocumentTitle(t(title).replace(/\.$/, ''))
  return (
    <main className="mx-auto grid min-h-[60dvh] max-w-sm content-center gap-4 px-6 text-center">
      <h1 className="text-[20px] font-semibold">{t(title)}</h1>
      <div className="flex items-center justify-center gap-6">
        {retry && (
          <button type="button" onClick={retry} className="caps h-11 text-[13px] underline decoration-2 underline-offset-4">
            {t('tryAgain')}
          </button>
        )}
        <Button asChild>
          <Link to="/">{t('today')}</Link>
        </Button>
      </div>
    </main>
  )
}

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: () => <Problem title="pageMissing" />,
    defaultErrorComponent: ({ reset }) => <Problem title="pageFailed" retry={reset} />,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
