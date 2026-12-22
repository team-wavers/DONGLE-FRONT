import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";
import { readDevEnvironment } from "../fixtures/dev-environment";
import {
    assertDevWriteClub,
    DEV_CLUB_BASE_LOCATION,
    DEV_CLUB_TEST_LOCATION,
    DEV_REPORT_TITLE_PREFIX,
    isDevE2eReport,
    isDevLocationLeftover,
    type DevReport,
} from "../fixtures/dev-write-fixtures";

const target = readDevEnvironment(process.env);

async function resultOf(response: APIResponse) {
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.isSuccess).toBe(true);
    return body.result;
}

function assertPublicUser(user: Record<string, unknown>) {
    expect(Object.hasOwn(user, "password")).toBe(false);
    expect(Object.hasOwn(user, "refresh_token")).toBe(false);
}

async function apiGet(api: APIRequestContext, path: string, accessToken?: string) {
    try {
        return await api.get(`${target.apiUrl}${path}`, {
            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
            maxRedirects: 0,
        });
    } catch {
        throw new Error(`dev API request failed: ${path}`);
    }
}

async function apiWrite(api: APIRequestContext, method: "PUT" | "DELETE", path: string, token: string, data?: object) {
    let response: APIResponse;
    try {
        response = await api.fetch(`${target.apiUrl}${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}` },
            data,
            maxRedirects: 0,
        });
    } catch {
        throw new Error(`dev API request failed: ${method} ${path}`);
    }
    await resultOf(response);
}

async function verifyDevWrites(api: APIRequestContext, page: Page, token: string, clubId: number, presidentId: number) {
    const clubPath = `/clubs/${clubId}`;
    const reportsPath = `${clubPath}/reports`;
    const formUrl = `/${clubId}/club-form`;
    const reportListUrl = `/${clubId}/report`;

    async function readClub() {
        const club = await resultOf(await apiGet(api, clubPath));
        assertDevWriteClub(club, clubId, presidentId);
        return club;
    }

    async function readReports(): Promise<DevReport[]> {
        await readClub();
        return resultOf(await apiGet(api, reportsPath));
    }

    async function restoreLocation() {
        const club = await readClub();
        if (isDevLocationLeftover(club.location)) {
            await apiWrite(api, "PUT", clubPath, token, { location: DEV_CLUB_BASE_LOCATION });
        }
        expect((await readClub()).location).toBe(DEV_CLUB_BASE_LOCATION);
    }

    async function cleanupReports() {
        const reports = await readReports();
        const markedReports = reports.filter((report) => report.title?.startsWith(DEV_REPORT_TITLE_PREFIX));
        for (const report of markedReports.filter(isDevE2eReport)) {
            const currentReport = (await readReports()).find((item) => item.id === report.id);
            if (!currentReport) continue;
            if (!isDevE2eReport(currentReport) || currentReport.title !== report.title) {
                throw new Error("dev E2E 보고서 정리 대상 식별 실패");
            }
            await apiWrite(api, "DELETE", `${reportsPath}/${report.id}`, token);
        }
        const remainingReports = await readReports();
        expect(remainingReports.some((report) => report.title?.startsWith(DEV_REPORT_TITLE_PREFIX))).toBe(false);
    }

    await test.step("이전 쓰기 E2E의 전용 데이터 정리", async () => {
        try {
            await cleanupReports();
        } finally {
            await restoreLocation();
        }
    });

    await test.step("동아리 위치 수정과 화면 반영·원복", async () => {
        try {
            expect((await readClub()).location).toBe(DEV_CLUB_BASE_LOCATION);
            await apiWrite(api, "PUT", clubPath, token, { location: DEV_CLUB_TEST_LOCATION });
            expect((await readClub()).location).toBe(DEV_CLUB_TEST_LOCATION);
            await page.goto(formUrl);
            await expect(page.locator("#location")).toHaveValue(DEV_CLUB_TEST_LOCATION);
        } finally {
            await restoreLocation();
        }
        await page.reload();
        await expect(page.locator("#location")).toHaveValue(DEV_CLUB_BASE_LOCATION);
    });

    await test.step("텍스트 활동보고서 작성·조회·삭제", async () => {
        const title = `${DEV_REPORT_TITLE_PREFIX}${randomUUID()}`;
        try {
            await readClub();
            await page.goto(reportListUrl);
            await page.getByRole("link", { name: "작성하기" }).click();
            await expect(page).toHaveURL(new RegExp(`/${clubId}/create$`));
            await page.getByLabel("보고서 제목").fill(title);
            const editor = page.locator(".ProseMirror");
            await editor.click();
            await editor.pressSequentially(title);
            await readClub();
            await page.getByRole("button", { name: "등록" }).click();
            await expect(page).toHaveURL(new RegExp(`/${clubId}/report$`));

            const reports = (await readReports()).filter((report) => report.title === title);
            expect(reports).toHaveLength(1);
            const report = reports[0];
            expect(isDevE2eReport(report)).toBe(true);
            const card = page.getByRole("link").filter({ has: page.getByText(title, { exact: true }) });
            await expect(card).toBeVisible();
            await card.click();
            await expect(page).toHaveURL(new RegExp(`/${clubId}/report/${report.id}$`));
            await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
            await expect(page.locator("p").filter({ hasText: title })).toBeVisible();
            const currentReport = (await readReports()).find((item) => item.id === report.id);
            expect(Boolean(currentReport && currentReport.title === title && isDevE2eReport(currentReport))).toBe(true);
            await page.getByRole("button", { name: "삭제하기" }).click();
            await page.getByRole("dialog", { name: "보고서 삭제" }).getByRole("button", { name: "삭제하기" }).click();
            await expect(page).toHaveURL(new RegExp(`/${clubId}/report$`));
            await expect(card).toHaveCount(0);
            expect((await readReports()).some((item) => item.id === report.id)).toBe(false);
        } finally {
            await cleanupReports();
        }
    });
}

async function readAdminHealth(api: APIRequestContext) {
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    let response: APIResponse;
    try {
        response = await api.get(`${target.adminUrl}/api/health`, {
            maxRedirects: 0,
            headers: bypass ? { "x-vercel-protection-bypass": bypass } : {},
        });
    } catch {
        throw new Error("dev ADMIN health request failed");
    }
    expect(response.status()).toBe(200);
    return response.json();
}

async function login(context: BrowserContext, username: string, password: string, path: RegExp) {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByPlaceholder("아이디").fill(username);
    try {
        await page.getByPlaceholder("비밀번호").fill(password);
    } catch {
        throw new Error("dev login password field was unavailable");
    }
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(page).toHaveURL(path);
    const cookies = await context.cookies(target.adminUrl);
    const access = cookies.find((cookie) => cookie.name === "accessToken");
    const refresh = cookies.find((cookie) => cookie.name === "refreshToken");
    expect(Boolean(access?.value && refresh?.value)).toBe(true);
    expect(access?.httpOnly && refresh?.httpOnly).toBe(true);
    expect(access?.secure && refresh?.secure).toBe(true);
    return { page, token: access!.value };
}

test("dev 배포의 로그인·서버 인가·사용자 응답·전용 쓰기 흐름을 검증한다", async ({ browser, playwright }) => {
    const adminContext = await browser.newContext({ baseURL: target.adminUrl });
    const clubContext = await browser.newContext({ baseURL: target.adminUrl });
    const api = await playwright.request.newContext();
    let serverRelease: string;
    let frontRelease: string;
    try {
        for (const context of [adminContext, clubContext]) {
            await context.route("**/*", async (route) => {
                const request = route.request();
                const headers = { ...request.headers() };
                const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
                if (new URL(request.url()).origin === target.adminUrl && bypass) {
                    headers["x-vercel-protection-bypass"] = bypass;
                } else {
                    delete headers["x-vercel-protection-bypass"];
                }
                await route.continue({ headers });
            });
        }
        await test.step("dev API와 시드 준비 상태 확인", async () => {
            const health = await resultOf(await apiGet(api, "/healthCheck"));
            expect(health.status).toBe("ok");
            expect(health.environment).toBe("development");
            expect(health.release).toMatch(/^[a-f0-9]{40}$/);
            serverRelease = health.release;
            if (process.env.EXPECTED_SERVER_SHA) expect(health.release).toBe(process.env.EXPECTED_SERVER_SHA);
            const adminHealth = await readAdminHealth(api);
            expect(adminHealth.app).toBe("dongle-admin");
            expect(adminHealth.ok).toBe(true);
            expect(adminHealth.deploymentSha).toMatch(/^[a-f0-9]{40}$/);
            frontRelease = adminHealth.deploymentSha;
            if (process.env.EXPECTED_FRONT_SHA) expect(adminHealth.deploymentSha).toBe(process.env.EXPECTED_FRONT_SHA);
        });
        const clubs = (await resultOf(await apiGet(api, "/clubs"))) as Array<{
            id: number;
            name: string;
            tags: string[];
        }>;
        const ownClubs = clubs.filter(
            (club) => club.name === "E2E 권한 검증 동아리 A" && club.tags?.includes("dev-e2e")
        );
        const otherClubs = clubs.filter(
            (club) => club.name === "E2E 권한 검증 동아리 B" && club.tags?.includes("dev-e2e")
        );
        expect(ownClubs.length).toBe(1);
        expect(otherClubs.length).toBe(1);
        const ownClubId = ownClubs[0].id;
        const otherClubId = otherClubs[0].id;

        await test.step("관리자 UI 로그인과 사용자 목록", async () => {
            const { page, token } = await login(adminContext, target.adminUsername, target.adminPassword, /\/admin$/);
            const users = (await resultOf(await apiGet(api, "/users", token))) as Array<Record<string, unknown>>;
            expect(users.some((user) => user.login_id === target.clubUsername)).toBe(true);
            users.forEach(assertPublicUser);
            await page.goto("/admin/user");
            const clubAccountText = new RegExp(`^(?:로그인 ID:\\s*)?${target.clubUsername}$`);
            await expect(page.getByText(clubAccountText)).toBeVisible();
            await page.close();
        });
        const { page, token, presidentId } = await test.step("회장 로그인과 본인 동아리·사용자 정보 조회", async () => {
            const { page, token } = await login(
                clubContext,
                target.clubUsername,
                target.clubPassword,
                new RegExp(`/${ownClubId}/club-form$`)
            );
            await expect(page.getByRole("button", { name: "동아리 정보 수정" })).toBeVisible();
            const detail = await resultOf(await apiGet(api, `/clubs/${ownClubId}`));
            expect(detail.president.login_id === undefined).toBe(true);
            assertPublicUser(detail.president);
            const self = await resultOf(await apiGet(api, `/users/${detail.president.id}`, token));
            expect(self.login_id === target.clubUsername).toBe(true);
            assertPublicUser(self);
            await resultOf(await apiGet(api, `/clubs/${ownClubId}/schedules`, token));
            expect((await apiGet(api, "/users", token)).status()).toBe(403);
            expect((await apiGet(api, `/clubs/${otherClubId}/schedules`, token)).status()).toBe(403);
            return { page, token, presidentId: self.id };
        });
        await verifyDevWrites(api, page, token, ownClubId, presidentId);
        await test.step("다른 동아리 관리 화면 접근 거부", async () => {
            await page.goto(`/${otherClubId}/club-form`);
            await expect(page).toHaveURL(/\/login\?reason=unauthorized_club$/);
            await page.close();
        });
        await test.step("검사 도중 배포가 교체되지 않았는지 확인", async () => {
            const server = await resultOf(await apiGet(api, "/healthCheck"));
            const admin = await readAdminHealth(api);
            expect(server.release).toBe(serverRelease);
            expect(admin.deploymentSha).toBe(frontRelease);
        });
    } finally {
        await api.dispose();
        await adminContext.close();
        await clubContext.close();
    }
});
