import { createRetryableInitializer } from "@dongle/utils/retryable-initializer";
import { createPageviewTracker } from "@dongle/utils/pageview-tracker";

export type DongleAnalyticsEventName =
    | "banner_click"
    | "club_card_click"
    | "report_click"
    | "social_link_click"
    | "schedule_external_link_click"
    | "club_tab_change"
    | "club_filter_status_change"
    | "club_filter_category_change"
    | "club_filter_reset"
    | "closing_soon_club_click"
    | "club_apply_click";

type DongleAnalyticsProperties = {
    banner_click: {
        destination: string;
    };
    club_card_click: {
        club_id: number;
        club_name: string;
        club_category: string;
    };
    report_click: {
        club_id: number;
        club_name: string;
        report_id: number;
    };
    social_link_click: {
        club_id: number;
        club_name: string;
        platform: "instagram" | "youtube";
        destination: string;
    };
    schedule_external_link_click: {
        club_id: number | null;
        club_name: string;
        destination: string;
    };
    club_tab_change: {
        club_id: number;
        club_name: string;
        tab_name: "intro" | "reports" | "schedules";
    };
    club_filter_status_change: {
        status: "all" | "recruiting" | "closed";
    };
    club_filter_category_change: {
        category: string;
    };
    club_filter_reset: Record<string, never>;
    closing_soon_club_click: {
        club_id: number;
        club_name: string;
        dday: number;
    };
    club_apply_click: {
        club_id: number;
        club_name: string;
    };
};

const ALLOWED_PROPERTY_KEYS: Record<DongleAnalyticsEventName, ReadonlyArray<string>> = {
    banner_click: ["destination"],
    club_card_click: ["club_id", "club_name", "club_category"],
    report_click: ["club_id", "club_name", "report_id"],
    social_link_click: ["club_id", "club_name", "platform", "destination"],
    schedule_external_link_click: ["club_id", "club_name", "destination"],
    club_tab_change: ["club_id", "club_name", "tab_name"],
    club_filter_status_change: ["status"],
    club_filter_category_change: ["category"],
    club_filter_reset: [],
    closing_soon_club_click: ["club_id", "club_name", "dday"],
    club_apply_click: ["club_id", "club_name"],
};

export function getPostHogInitOptions() {
    return {
        api_host: "/ingest",
        ui_host: "https://us.posthog.com",
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        defaults: "2026-01-30" as const,
        capture_exceptions: false,
        disable_session_recording: true,
        respect_dnt: true,
        debug: process.env.NODE_ENV === "development",
    };
}

export function sanitizeDongleAnalyticsProperties(
    eventName: DongleAnalyticsEventName,
    properties: Record<string, unknown> = {}
) {
    const allowedKeys = ALLOWED_PROPERTY_KEYS[eventName];
    if (!allowedKeys) {
        return {};
    }

    return allowedKeys.reduce<Record<string, unknown>>((safeProperties, key) => {
        if (properties[key] !== undefined) {
            safeProperties[key] = properties[key];
        }

        return safeProperties;
    }, {});
}

let startPostHog: (() => Promise<typeof import("posthog-js").default>) | undefined;

export function initPostHog() {
    const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN;
    if (typeof window === "undefined" || !token || process.env.NEXT_PUBLIC_POSTHOG_ENABLED !== "1") {
        return Promise.resolve(undefined);
    }

    startPostHog ??= createRetryableInitializer(async () => {
        const { default: posthog } = await import("posthog-js");
        // 이름 있는 인스턴스는 SDK 초기화가 성공한 경우에만 SDK에 등록된다.
        const analytics = posthog.init(token, getPostHogInitOptions(), "dongle-client");
        analytics.set_config({ capture_pageleave: true });
        return analytics;
    });

    return startPostHog();
}

export const trackPageview = createPageviewTracker(initPostHog);

export async function trackDongleEvent<EventName extends DongleAnalyticsEventName>(
    eventName: EventName,
    properties: DongleAnalyticsProperties[EventName]
) {
    try {
        const posthog = await initPostHog();
        posthog?.capture(eventName, sanitizeDongleAnalyticsProperties(eventName, properties));
    } catch (error) {
        console.error("PostHog 이벤트 전송 실패", error);
    }
}
