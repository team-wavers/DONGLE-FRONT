import type { CaptureResult, PostHogConfig } from "posthog-js";
import { createRetryableInitializer } from "@dongle/utils/retryable-initializer";
import { createPageviewTracker } from "@dongle/utils/pageview-tracker";

const PAGEVIEW_PROPERTY_KEYS = [
    "token", "distinct_id", "$device_id", "$session_id", "$window_id", "$insert_id",
    "$lib", "$lib_version", "$os", "$os_version", "$browser", "$browser_version",
    "$device_type", "$screen_height", "$screen_width", "$viewport_height", "$viewport_width",
    "$timezone", "$timezone_offset", "$is_identified", "$process_person_profile",
] as const;

export function sanitizeAdminPageview(event: CaptureResult | null): CaptureResult | null {
    if (!event || event.event !== "$pageview" || typeof event.properties.$current_url !== "string") {
        return null;
    }

    let url: URL;
    try {
        url = new URL(event.properties.$current_url);
    } catch {
        return null;
    }

    // 공개 동아리 등록 경로에는 일회용 등록 키가 들어 있다.
    const pathname = url.pathname.startsWith("/club-register/") && url.pathname !== "/club-register/register-success"
        ? "/club-register/[key]"
        : url.pathname;

    const properties: CaptureResult["properties"] = {};
    for (const key of PAGEVIEW_PROPERTY_KEYS) {
        if (event.properties[key] !== undefined) {
            properties[key] = event.properties[key];
        }
    }

    properties.$current_url = `${url.origin}${pathname}`;
    properties.$pathname = pathname;
    properties.$host = url.host;

    // 유입 출처는 origin까지만 보존하여 검색어와 등록 키가 포함된 경로를 제거한다.
    if (typeof event.properties.$referrer === "string") {
        try {
            const referrer = new URL(event.properties.$referrer);
            properties.$referrer = referrer.origin;
            properties.$referring_domain = referrer.hostname;
        } catch {
            // 직접 방문 등 URL이 아닌 referrer 값은 수집하지 않는다.
        }
    }

    return { uuid: event.uuid, event: event.event, timestamp: event.timestamp, properties };
}

export function getPostHogInitOptions(): Partial<PostHogConfig> {
    return {
        api_host: "/ingest",
        ui_host: "https://us.posthog.com",
        defaults: "2026-01-30",
        capture_pageview: false,
        capture_pageleave: false,
        autocapture: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        person_profiles: "never",
        cross_subdomain_cookie: false,
        persistence_name: "dongle_admin",
        respect_dnt: true,
        before_send: sanitizeAdminPageview,
        debug: process.env.NODE_ENV === "development",
    };
}

export const trackPageview = createPageviewTracker(initPostHog);

let startPostHog: (() => Promise<typeof import("posthog-js").default>) | undefined;

export function initPostHog() {
    const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN;
    if (typeof window === "undefined" || !token || process.env.NEXT_PUBLIC_POSTHOG_ENABLED !== "1") {
        return Promise.resolve(undefined);
    }

    startPostHog ??= createRetryableInitializer(async () => {
        const { default: posthog } = await import("posthog-js");
        // 이름 있는 인스턴스는 SDK 초기화가 성공한 경우에만 SDK에 등록된다.
        return posthog.init(token, getPostHogInitOptions(), "dongle-admin");
    });

    return startPostHog();
}
