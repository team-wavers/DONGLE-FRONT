"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackPageview } from "@/lib/analytics";

export default function AnalyticsPageview() {
    const pathname = usePathname();

    useEffect(() => {
        void trackPageview(pathname);
    }, [pathname]);

    return null;
}
