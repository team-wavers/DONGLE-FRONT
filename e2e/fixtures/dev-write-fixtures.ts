export const DEV_CLUB_BASE_LOCATION = "E2E 테스트 동아리방";
export const DEV_CLUB_TEST_LOCATION = "E2E 테스트 동아리방 (자동 쓰기 검증)";
export const DEV_REPORT_TITLE_PREFIX = "[dongle-dev-e2e] ";

type DevClub = {
    id: number;
    name: string;
    tags?: string[] | null;
    president?: { id: number } | null;
};

export type DevReport = {
    id: number;
    title: string;
    content: string;
    image_urls?: string[] | null;
};

export function assertDevWriteClub(club: DevClub, clubId: number, presidentId: number) {
    if (
        !Number.isSafeInteger(clubId) || clubId <= 0 ||
        !Number.isSafeInteger(presidentId) || presidentId <= 0 ||
        club.id !== clubId || club.name !== "E2E 권한 검증 동아리 A" ||
        !Array.isArray(club.tags) || !club.tags.includes("dev-e2e") ||
        club.president?.id !== presidentId
    ) {
        throw new Error("dev E2E 쓰기 대상 동아리 또는 회장 식별 실패");
    }
}

export function isDevLocationLeftover(location: unknown) {
    if (location === DEV_CLUB_TEST_LOCATION) return true;
    if (location === DEV_CLUB_BASE_LOCATION) return false;
    throw new Error("dev E2E 동아리 위치가 시드 값 또는 테스트 값과 일치하지 않습니다");
}

export function isDevE2eReport(report: DevReport) {
    const titlePattern = /^\[dongle-dev-e2e\] [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    return Number.isSafeInteger(report.id) && report.id > 0 &&
        typeof report.title === "string" && titlePattern.test(report.title) &&
        (report.content === report.title || report.content === `<p>${report.title}</p>`) &&
        Array.isArray(report.image_urls) && report.image_urls.length === 0;
}
