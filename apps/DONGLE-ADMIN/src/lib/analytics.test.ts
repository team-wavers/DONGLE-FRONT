import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import posthog from "posthog-js";

vi.mock("posthog-js", () => ({
    default: { init: vi.fn() },
}));

const init = vi.mocked(posthog.init);

beforeEach(() => {
    vi.resetModules();
    init.mockReset().mockReturnValue(posthog);
    vi.stubGlobal("window", {});
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_TOKEN", "test-admin-token");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_ENABLED", "1");
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("ADMIN PostHog", () => {
    it("페이지뷰를 직접 기록하도록 구성하고 자동 클릭 및 녹화를 비활성화한다", async () => {
        const { initPostHog } = await import("@/lib/analytics");
        await initPostHog();

        expect(init).toHaveBeenCalledWith("test-admin-token", expect.objectContaining({
            api_host: "/ingest",
            capture_pageview: false,
            autocapture: false,
            disable_session_recording: true,
            capture_exceptions: false,
            respect_dnt: true,
            cross_subdomain_cookie: false,
            persistence_name: "dongle_admin",
        }), "dongle-admin");
    });

    it("토큰이 없거나 브라우저가 아니면 초기화하지 않는다", async () => {
        const { initPostHog } = await import("@/lib/analytics");
        vi.stubEnv("NEXT_PUBLIC_POSTHOG_TOKEN", "");
        await initPostHog();
        vi.stubEnv("NEXT_PUBLIC_POSTHOG_TOKEN", "test-admin-token");
        vi.stubGlobal("window", undefined);
        await initPostHog();
        expect(init).not.toHaveBeenCalled();
    });

    it("운영 수집이 활성화되지 않으면 토큰이 있어도 초기화하지 않는다", async () => {
        vi.stubEnv("NEXT_PUBLIC_POSTHOG_ENABLED", "");
        const { initPostHog } = await import("@/lib/analytics");
        await initPostHog();
        expect(init).not.toHaveBeenCalled();
    });

    it("페이지뷰의 등록 키, 검색어 및 인증 정보가 전송 데이터에 남지 않는다", async () => {
        const { sanitizeAdminPageview } = await import("@/lib/analytics");
        const event = sanitizeAdminPageview({
            uuid: "event-id",
            event: "$pageview",
            properties: {
                $current_url: "https://admin.example.com/club-register/private-key?search=private-query#private-fragment",
                $pathname: "/club-register/private-key",
                $referrer: "https://admin.example.com/club-register/previous-key?token=secret",
                $session_id: "anonymous-session",
                distinct_id: "anonymous-id",
                password: "private-password",
                $session_entry_url: "https://admin.example.com/club-register/entry-key?token=secret",
            },
            $set_once: { $initial_current_url: "https://admin.example.com/club-register/private-key" },
        });

        expect(event?.properties).toMatchObject({
            $current_url: "https://admin.example.com/club-register/[key]",
            $pathname: "/club-register/[key]",
            $referrer: "https://admin.example.com",
            $session_id: "anonymous-session",
            distinct_id: "anonymous-id",
        });
        expect(JSON.stringify(event)).not.toMatch(/private-|previous-key|entry-key|secret/);
        expect(sanitizeAdminPageview({ uuid: "event-id", event: "$autocapture", properties: {} })).toBeNull();
    });

    it("초기화가 실패하면 재시도하고 성공 이후 중복 초기화하지 않는다", async () => {
        vi.useFakeTimers();
        init.mockImplementationOnce(() => { throw new Error("temporary failure"); });
        const { initPostHog } = await import("@/lib/analytics");
        const first = initPostHog();
        expect(initPostHog()).toBe(first);
        await vi.dynamicImportSettled();
        await vi.advanceTimersByTimeAsync(1000);
        await expect(first).resolves.toBe(posthog);
        expect(initPostHog()).toBe(first);
        expect(init).toHaveBeenCalledTimes(2);
        expect(init).toHaveBeenLastCalledWith("test-admin-token", expect.any(Object), "dongle-admin");
    });
});
