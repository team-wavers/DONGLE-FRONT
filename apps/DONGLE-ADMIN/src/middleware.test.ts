import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { config, middleware } from "./middleware";

vi.mock("@dongle/api/utils/jwt.util", () => ({ verifyJwtToken: vi.fn() }));
vi.mock("@/lib/middleware/tokenRefresh.middleware", () => ({ handleTokenRefresh: vi.fn() }));

describe("PostHog 프록시 미들웨어", () => {
    it.each(["/ingest/e/", "/ingest/static/array.js", "/ingest/static/image.png"])(
        "%s 요청에서 인증 헤더를 제거하고 수집에 필요한 헤더는 유지한다",
        async (pathname) => {
            const request = new NextRequest(`https://admin.example.com${pathname}`, {
                headers: {
                    cookie: "accessToken=private; refreshToken=private",
                    authorization: "Bearer private",
                    referer: "https://admin.example.com/club-register/private-key",
                    "content-type": "application/json",
                },
            });
            const response = await middleware(request);

            expect(response.headers.get("location")).toBeNull();
            expect(response.headers.get("x-middleware-next")).toBe("1");
            expect(response.headers.get("x-middleware-request-cookie")).toBeNull();
            expect(response.headers.get("x-middleware-request-authorization")).toBeNull();
            expect(response.headers.get("x-middleware-request-referer")).toBeNull();
            expect(response.headers.get("x-middleware-request-content-type")).toBe("application/json");
        }
    );

    it("정적 파일을 포함한 모든 수집 경로를 미들웨어 대상으로 지정한다", () => {
        expect(config.matcher).toContain("/ingest/:path*");
    });

    it("수집 경로와 이름이 비슷한 일반 경로의 인증은 계속 확인한다", async () => {
        const response = await middleware(new NextRequest("https://admin.example.com/ingestion"));
        expect(response.headers.get("location")).toBe("https://admin.example.com/login?reason=no_token");
    });
});
