import * as React from "react"
import { cn } from "#/lib/utils"
import { X } from "@phosphor-icons/react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "#/components/ui/button.tsx"
import { useLocale } from "#/components/app/context"
import { translate } from "#/lib/i18n"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Our dialogs open from state, not from a Radix Trigger, so Radix has nothing to hand focus back to on close.
 * Remember what had focus as the content opened and return there, if it is still on the page.
 */
export function useReturnFocus({
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  onOpenAutoFocus?: (e: Event) => void
  onCloseAutoFocus?: (e: Event) => void
}) {
  const opener = React.useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: (e: Event) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      onOpenAutoFocus?.(e)
    },
    onCloseAutoFocus: (e: Event) => {
      onCloseAutoFocus?.(e)
      if (e.defaultPrevented) return
      const el = opener.current
      if (el?.isConnected && el !== document.body) {
        e.preventDefault()
        return el.focus()
      }
      // The opener left the page (a first bill replaced the empty state; a row was deleted): land on the page's title.
      const title = document.querySelector<HTMLElement>("main h1")
      const target = title ?? document.querySelector<HTMLElement>("main :is(a[href], button:enabled, input, [tabindex='0'])")
      if (!target) return
      e.preventDefault()
      if (target === title && !title.hasAttribute("tabindex")) {
        title.tabIndex = -1
        title.addEventListener("blur", () => title.removeAttribute("tabindex"), { once: true })
      }
      target.focus()
    },
  }
}

/**
 * A phone's keyboard shrinks the visual viewport, not the layout viewport a fixed dialog sits in, so it covered
 * the lower half of a centred dialog and its Save. --vvt and --vvh place and cap the dialog in the part left visible.
 */
function useVisibleViewport() {
  React.useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement.style
    const fit = () => {
      root.setProperty("--vvt", `${vv.offsetTop}px`)
      root.setProperty("--vvh", `${vv.height}px`)
    }
    const resized = () => {
      fit()
      // The field took focus before the keyboard rose; keep it in view as the dialog shrinks.
      const field = document.activeElement
      if (field instanceof HTMLElement && field.closest("[data-slot=dialog-content]")) requestAnimationFrame(() => field.scrollIntoView({ block: "nearest" }))
    }
    fit()
    vv.addEventListener("resize", resized)
    vv.addEventListener("scroll", fit)
    return () => {
      vv.removeEventListener("resize", resized)
      vv.removeEventListener("scroll", fit)
      root.removeProperty("--vvt")
      root.removeProperty("--vvh")
    }
  }, [])
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const locale = useLocale()
  const focus = useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus })
  useVisibleViewport()
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-[calc(var(--vvt,0px)_+_var(--vvh,100dvh)_/_2)] left-[50%] z-50 grid max-h-[calc(var(--vvh,100dvh)_-_2rem)] w-full max-w-[calc(100%-2rem)] overflow-y-auto translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg bg-ground p-6 dark:border dark:border-rule-strong forced-colors:border shadow-[0_24px_48px_-16px_rgb(0_0_0/0.45)] duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          className
        )}
        {...props}
        {...focus}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-2.5 right-2.5 grid size-11 place-items-center rounded-sm text-ink-2 transition-colors hover:bg-plate hover:text-ink disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <X weight="bold" />
            <span className="sr-only">{translate(locale, "close")}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("pr-8 text-[20px] leading-tight font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("caps text-[12px] text-ink-2", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
