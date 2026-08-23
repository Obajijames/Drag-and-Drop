import type { Metadata } from "next";
import { Host_Grotesk, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const hostGrotesk = Host_Grotesk({
  variable: "--font-host-grotesk",
  subsets: ["latin"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://notestobook.com"),
  title: {
    default: "NotesToBook – Turn Handwritten Notes into Digital Books",
    template: "%s | NotesToBook",
  },
  description:
    "Upload photos of your handwritten notes. Our AI transcribes, organizes into chapters, and gives you a clean PDF to study from.",
  keywords: [
    "handwritten notes",
    "AI transcription",
    "notes to PDF",
    "digital book",
    "note organizer",
    "study notes",
    "OCR handwriting",
    "convert notes to digital",
  ],
  authors: [{ name: "NotesToBook" }],
  creator: "NotesToBook",
  publisher: "NotesToBook",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    type: "website",
    locale: "en_NG",
    siteName: "NotesToBook",
    title: "NotesToBook – Turn Handwritten Notes into Digital Books",
    description:
      "Upload photos of your handwritten notes. Our AI transcribes, organizes into chapters, and gives you a clean PDF to study from.",
    images: [
      {
        url: "/icon.svg",
        width: 32,
        height: 32,
        alt: "NotesToBook – AI-powered handwritten notes to digital books",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NotesToBook – Turn Handwritten Notes into Digital Books",
    description:
      "Upload photos of your handwritten notes. Our AI transcribes, organizes into chapters, and gives you a clean PDF to study from.",
    images: ["/icon.svg"],
  },
  alternates: {
    canonical: "/",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${hostGrotesk.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "NotesToBook",
              url: "https://notestobook.com",
              description:
                "Turn your messy handwritten notes into a structured digital book. Upload photos, let our AI transcribe and organize them, then export a clean PDF.",
              potentialAction: {
                "@type": "SearchAction",
                target: "https://notestobook.com/search?q={search_term_string}",
                "query-input": "required name=search_term_string",
              },
              publisher: {
                "@type": "Organization",
                name: "NotesToBook",
                logo: {
                  "@type": "ImageObject",
                  url: "https://notestobook.com/icon.svg",
                },
              },
            }),
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
