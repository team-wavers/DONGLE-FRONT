import { afterEach, describe, expect, it, vi } from "vitest";
import { createPageviewTracker } from "./pageview-tracker";

afterEach(() => vi.unstubAllGlobals());

describe("createPageviewTracker", () => {
    it("같은 페이지의 중복 호출을 한 번만 기록하고 경로 변경 및 뒤로 가기를 각각 기록한다", async () => {
        const capture = vi.fn();
        const location = { pathname: "/login" };
        vi.stubGlobal("window", { location });
        const track = createPageviewTracker(async () => ({ capture }));

        await Promise.all([track("/login"), track("/login")]);
        location.pathname = "/privacy";
        await track("/privacy");
        location.pathname = "/login";
        await track("/login");

        expect(capture.mock.calls).toEqual([["$pageview", { title: undefined }, { send_instantly: true }], ["$pageview"], ["$pageview"]]);
    });

    it("초기화 재시도 중 페이지가 변경되면 현재 실제 페이지뷰만 수집한다", async () => {
        const capture = vi.fn();
        const location = { pathname: "/login" };
        vi.stubGlobal("window", { location });
        let resolve!: (value: { capture: typeof capture }) => void;
        const pending = new Promise<{ capture: typeof capture }>((done) => { resolve = done; });
        const track = createPageviewTracker(() => pending);

        const first = track("/login");
        location.pathname = "/privacy";
        const second = track("/privacy");
        resolve({ capture });
        await Promise.all([first, second]);

        expect(capture).toHaveBeenCalledTimes(1);
    });

    it("초기화 실패 뒤 다음 페이지 호출에서 수집을 재개한다", async () => {
        const capture = vi.fn();
        const location = { pathname: "/login" };
        vi.stubGlobal("window", { location });
        const initialize = vi.fn().mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue({ capture });
        const track = createPageviewTracker(initialize);

        await expect(track("/login")).resolves.toBeUndefined();
        location.pathname = "/privacy";
        await track("/privacy");

        expect(capture).toHaveBeenCalledTimes(1);
    });

    it("이동한 페이지의 capture가 실패해도 이전 경로로 돌아왔을 때 새 방문을 기록한다", async () => {
        const capture = vi.fn();
        const location = { pathname: "/login" };
        vi.stubGlobal("window", { location });
        const track = createPageviewTracker(async () => ({ capture }));

        await track("/login");
        location.pathname = "/privacy";
        capture.mockImplementationOnce(() => { throw new Error("capture failed"); });
        await track("/privacy");
        location.pathname = "/login";
        await track("/login");

        expect(capture).toHaveBeenCalledTimes(3);
    });

    it("최초 페이지뷰는 화면이 표시될 때까지 기다리고 즉시 전송한다", async () => {
        const capture = vi.fn();
        vi.stubGlobal("window", { location: { pathname: "/login" } });
        const document = Object.assign(new EventTarget(), { visibilityState: "hidden", title: "로그인" });
        vi.stubGlobal("document", document);
        const track = createPageviewTracker(async () => ({ capture }));

        const pending = track("/login");
        await Promise.resolve();
        expect(capture).not.toHaveBeenCalled();

        document.visibilityState = "visible";
        document.dispatchEvent(new Event("visibilitychange"));
        await pending;

        expect(capture).toHaveBeenCalledWith("$pageview", { title: "로그인" }, { send_instantly: true });
    });
});
