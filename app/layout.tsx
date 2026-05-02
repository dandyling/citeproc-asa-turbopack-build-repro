import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'ASA Turbopack repro',
    description:
        'Minimal repro: Turbopack prod minifier breaks citeproc page_mangler for american-sociological-association'
}

export default function RootLayout({
    children
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en">
            <body>{children}</body>
        </html>
    )
}
