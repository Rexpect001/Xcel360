import Navbar from '@/components/layout/Navbar'
import Footer from '@/components/layout/Footer'
import PublicSettings from '@/components/layout/PublicSettings'
import SessionProvider from '@/components/providers/SessionProvider'

/** The same frame as the public pages, without adverts: Google does not allow them next to prizes for visiting. */
export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <PublicSettings>
        <Navbar />
        <main>{children}</main>
        <Footer />
      </PublicSettings>
    </SessionProvider>
  )
}
