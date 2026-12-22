import type { Metadata } from "next";
import "./globals.css";
import localFont from "next/font/local";
import { Toaster } from "@dongle/ui/toaster";
import Footer from "@/shared/layout/footer/footer";
import { GlobalErrorHandler } from "@/shared/providers/global-error-handler";
import AnalyticsPageview from "@/shared/providers/analytics-pageview";
import { MswProvider } from "@dongle/api/mocks/msw-provider";

const pretendard = localFont({
    src: "../assets/fonts/PretendardVariable.woff2",
    variable: "--font-pretendard",
});

export const metadata: Metadata = {
    title: "동글 관리자",
    description: "동글 관리자",
    icons: {
        icon: "/favicon.ico",
        apple: "/favicon.ico",
    },
};

export const viewport = {
    width: "device-width",
    initialScale: 1,
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="ko" className={pretendard.variable}>
            <body className="antialiased">
                <MswProvider>
                    <AnalyticsPageview />
                    <GlobalErrorHandler />
                    <div className="flex flex-col min-h-screen h-full w-full justify-between items-center">
                        <div className="flex justify-center items-center w-full h-full flex-1 mb-32">{children}</div>
                        <Footer />
                    </div>
                    <Toaster />
                </MswProvider>
            </body>
        </html>
    );
}
