import { createFileRoute, notFound } from '@tanstack/react-router'

// An unknown address inside the app shows the not-found page in the shell, tab bar and sidebar included.
export const Route = createFileRoute('/_app/$')({
  loader: () => {
    throw notFound()
  },
})
