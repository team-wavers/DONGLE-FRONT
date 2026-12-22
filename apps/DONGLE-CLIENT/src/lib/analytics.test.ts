import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import posthog from "posthog-js";
import {
    getPostHogInitOptions,
    sanitizeDongleAnalyticsProperties,
    type DongleAnalyticsEventName,
} from "@/lib/analytics";

vi.mock("posthog-js", () => ({
    default: {
        init: vi.fn(),
        capture: vi.fn(),
        set_config: vi.fn(),
    },
}));

const capture = vi.mocked(posthog.capture);
const init = vi.mocked(posthog.init);

beforeEach(() => {
    vi.resetModules();
    capture.mockReset();
    init.mockReset().mockReturnValue(posthog);
    vi.mocked(posthog.set_config).mockClear();
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_TOKEN", "test-client-token");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_ENABLED", "1");
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("getPostHogInitOptions", () => {
    it("역방향 프록시 경로와 개인정보 보호 기본 설정을 반환한다", () => {
        expect(getPostHogInitOptions()).toMatchObject({
            api_host: "/ingest",
            ui_host: "https://us.posthog.com",
            autocapture: false,
            capture_pageview: false,
            capture_pageleave: false,
            defaults: "2026-01-30",
            capture_exceptions: false,
            disable_session_recording: true,
            respect_dnt: true,
        });
    });
});

describe("sanitizeDongleAnalyticsProperties", () => {
    it("이벤트별 허용 필드만 유지한다", () => {
        expect(
            sanitizeDongleAnalyticsProperties("club_card_click", {
                club_id: 12,
                club_name: "동글동아리",
                club_category: "문화",
                destination: "/clubs/12",
                phone: "010-0000-0000",
                search_query: "밴드",
            })
        ).toEqual({
            club_id: 12,
            club_name: "동글동아리",
            club_category: "문화",
        });
    });

    it("정의되지 않은 이벤트는 빈 속성으로 정규화한다", () => {
        expect(
            sanitizeDongleAnalyticsProperties("unknown_event" as DongleAnalyticsEventName, {
                club_id: 12,
            })
        ).toEqual({});
    });
});

describe("trackDongleEvent", () => {
    it("브라우저 환경이 아니면 PostHog capture를 호출하지 않는다", async () => {
        const { trackDongleEvent } = await import("@/lib/analytics");
        await trackDongleEvent("social_link_click", {
            club_id: 12,
            club_name: "동글동아리",
            platform: "instagram",
            destination: "https://www.instagram.com/dongle",
        });

        expect(capture).not.toHaveBeenCalled();
    });

    it("브라우저 환경에서는 정규화된 이벤트만 전송한다", async () => {
        vi.stubGlobal("window", {});
        const { trackDongleEvent } = await import("@/lib/analytics");

        await trackDongleEvent("schedule_external_link_click", {
            club_id: 12,
            club_name: "동글동아리",
            destination: "https://dongle.kr/schedule",
        });

        expect(capture).toHaveBeenCalledWith("schedule_external_link_click", {
            club_id: 12,
            club_name: "동글동아리",
            destination: "https://dongle.kr/schedule",
        });
    });

    it("토큰이 없으면 초기화와 이벤트 수집을 건너뛴다", async () => {
        vi.stubGlobal("window", {});
        vi.stubEnv("NEXT_PUBLIC_POSTHOG_TOKEN", "");
        const { trackDongleEvent } = await import("@/lib/analytics");

        await trackDongleEvent("club_filter_reset", {});

        expect(init).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
    });

    it("운영 수집이 활성화되지 않으면 토큰이 있어도 이벤트를 수집하지 않는다", async () => {
        vi.stubGlobal("window", {});
        vi.stubEnv("NEXT_PUBLIC_POSTHOG_ENABLED", "");
        const { trackDongleEvent } = await import("@/lib/analytics");

        await trackDongleEvent("club_filter_reset", {});

        expect(init).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
    });

    it("capture 실패가 사용자 작업으로 전파되지 않는다", async () => {
        vi.stubGlobal("window", {});
        capture.mockImplementationOnce(() => { throw new Error("capture failed"); });
        const { trackDongleEvent } = await import("@/lib/analytics");

        await expect(trackDongleEvent("club_filter_reset", {})).resolves.toBeUndefined();
    });
});

describe("initPostHog", () => {
    it("여러 번 호출해도 같은 Promise를 재사용한다(모듈 로드/초기화는 한 번만 일어난다)", async () => {
        vi.stubGlobal("window", {});
        const { initPostHog } = await import("@/lib/analytics");
        const first = initPostHog();
        const second = initPostHog();

        expect(second).toBe(first);
        await expect(first).resolves.toBe(posthog);
        expect(init).toHaveBeenCalledTimes(1);
        expect(posthog.set_config).toHaveBeenCalledWith({ capture_pageleave: true });
    });

    it("일시적인 초기화 실패 이후에도 이벤트가 수집된다", async () => {
        vi.stubGlobal("window", {});
        vi.useFakeTimers();
        init.mockImplementationOnce(() => { throw new Error("temporary failure"); });
        const { trackDongleEvent } = await import("@/lib/analytics");

        const tracked = trackDongleEvent("club_filter_reset", {});
        await vi.dynamicImportSettled();
        await vi.advanceTimersByTimeAsync(1000);
        await expect(tracked).resolves.toBeUndefined();
        expect(init).toHaveBeenCalledTimes(2);
        expect(init).toHaveBeenLastCalledWith("test-client-token", expect.any(Object), "dongle-client");
        expect(capture).toHaveBeenCalledWith("club_filter_reset", {});
    });

    it("SDK에서 반환된 초기화 인스턴스로 이벤트를 전송한다", async () => {
        vi.stubGlobal("window", {});
        const instance = Object.create(posthog) as typeof posthog;
        instance.capture = vi.fn();
        init.mockReturnValueOnce(instance);
        const { trackDongleEvent } = await import("@/lib/analytics");

        await trackDongleEvent("club_filter_reset", {});

        expect(instance.capture).toHaveBeenCalledWith("club_filter_reset", {});
        expect(capture).not.toHaveBeenCalled();
    });
});
