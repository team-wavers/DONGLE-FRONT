import { describe, expect, it } from "vitest";
import {
    assertDevWriteClub,
    DEV_CLUB_BASE_LOCATION,
    DEV_CLUB_TEST_LOCATION,
    DEV_REPORT_TITLE_PREFIX,
    isDevE2eReport,
    isDevLocationLeftover,
} from "./dev-write-fixtures";

const club = {
    id: 43,
    name: "E2E 권한 검증 동아리 A",
    tags: ["dev-e2e"],
    president: { id: 7 },
};

const title = `${DEV_REPORT_TITLE_PREFIX}12345678-1234-4234-8234-123456789abc`;
const report = { id: 23, title, content: `<p>${title}</p>`, image_urls: [] };

describe("개발 E2E 쓰기 대상", () => {
    it("시드 동아리 A와 로그인한 회장 소유가 확인된 경우에만 허용한다", () => {
        expect(() => assertDevWriteClub(club, 43, 7)).not.toThrow();
        expect(() => assertDevWriteClub(club, 44, 7)).toThrow();
        expect(() => assertDevWriteClub(club, 43, 8)).toThrow();
        expect(() => assertDevWriteClub({ ...club, tags: ["일반"] }, 43, 7)).toThrow();
        expect(() => assertDevWriteClub({ ...club, name: "E2E 권한 검증 동아리 B" }, 43, 7)).toThrow();
        expect(() => assertDevWriteClub({ ...club, president: null }, 43, 7)).toThrow();
        expect(() => assertDevWriteClub({ ...club, id: 0 }, 0, 7)).toThrow();
    });

    it("위치의 시드 기준값과 남은 테스트 값만 처리하며 일반 값은 건드리지 않는다", () => {
        expect(isDevLocationLeftover(DEV_CLUB_BASE_LOCATION)).toBe(false);
        expect(isDevLocationLeftover(DEV_CLUB_TEST_LOCATION)).toBe(true);
        expect(() => isDevLocationLeftover("다른 사람이 설정한 위치")).toThrow();
    });

    it("UUID 제목·본문 식별자가 일치하고 이미지가 없는 보고서만 테스트 데이터로 판별한다", () => {
        expect(isDevE2eReport(report)).toBe(true);
        expect(isDevE2eReport({ ...report, content: title })).toBe(true);
        expect(isDevE2eReport({ ...report, title: "일반 보고서" })).toBe(false);
        expect(isDevE2eReport({ ...report, content: "다른 본문" })).toBe(false);
        expect(isDevE2eReport({ ...report, content: `<p>${title}</p><img src="image.png">` })).toBe(false);
        expect(isDevE2eReport({ ...report, image_urls: ["https://example.com/image.png"] })).toBe(false);
        expect(isDevE2eReport({ ...report, image_urls: undefined })).toBe(false);
        expect(isDevE2eReport({ ...report, id: 0 })).toBe(false);
        expect(isDevE2eReport({ ...report, title: `${DEV_REPORT_TITLE_PREFIX}not-a-uuid` })).toBe(false);
    });
});
