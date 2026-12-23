"use client"

import { usePathname } from "next/navigation"
import SiteHeader from "@/components/site-header"
import SiteFooter from "@/components/site-footer"

export default function SiteLayoutShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isCustomerAccount = pathname === "/akun" || pathname.startsWith("/akun/")
  const isCustomerPortal = pathname === "/booking/portal"
  const hideSiteChrome = isCustomerAccount || isCustomerPortal

  return (
    <>
      {!hideSiteChrome ? <SiteHeader /> : null}
      {isCustomerAccount ? children : <main>{children}</main>}
      {!hideSiteChrome ? <SiteFooter /> : null}
    </>
  )
}
