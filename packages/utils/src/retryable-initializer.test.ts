import { afterEach, describe, expect, it, vi } from "vitest";
import { createRetryableInitializer } from "./retryable-initializer";

afterEach(() => vi.useRealTimers());

describe("createRetryableInitializer", () => {
    it("동시 호출은 초기화 Promise를 공유하고 성공한 결과를 재사용한다", async () => {
        const initialize = vi.fn().mockResolvedValue("ready");
        const start = createRetryableInitializer(initialize);

        const first = start();
        expect(start()).toBe(first);
        await expect(first).resolves.toBe("ready");
        expect(start()).toBe(first);
        expect(initialize).toHaveBeenCalledTimes(1);
    });

    it("일시적인 초기화 실패를 1초, 2초, 4초 간격으로 최대 세 번 재시도한다", async () => {
        vi.useFakeTimers();
        const initialize = vi.fn()
            .mockRejectedValueOnce(new Error("first failure"))
            .mockRejectedValueOnce(new Error("second failure"))
            .mockRejectedValueOnce(new Error("third failure"))
            .mockResolvedValue("ready");
        const start = createRetryableInitializer(initialize);
        const result = start();

        await vi.advanceTimersByTimeAsync(999);
        expect(initialize).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(initialize).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(2000);
        expect(initialize).toHaveBeenCalledTimes(3);
        expect(start()).toBe(result);
        await vi.advanceTimersByTimeAsync(4000);
        await expect(result).resolves.toBe("ready");
        expect(initialize).toHaveBeenCalledTimes(4);
    });

    it("재시도 한도를 넘으면 다음 호출이 새로운 초기화를 시작한다", async () => {
        vi.useFakeTimers();
        const failure = new Error("unavailable");
        const initialize = vi.fn().mockRejectedValue(failure);
        const start = createRetryableInitializer(initialize);
        const first = start();
        const rejection = expect(first).rejects.toBe(failure);

        await vi.advanceTimersByTimeAsync(7000);
        await rejection;
        expect(initialize).toHaveBeenCalledTimes(4);

        initialize.mockResolvedValueOnce("ready");
        const second = start();
        expect(second).not.toBe(first);
        await expect(second).resolves.toBe("ready");
        expect(initialize).toHaveBeenCalledTimes(5);
    });
});
