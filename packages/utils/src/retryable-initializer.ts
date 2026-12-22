const RETRY_DELAYS_MS = [1000, 2000, 4000];

export function createRetryableInitializer<T>(initialize: () => Promise<T>) {
    let promise: Promise<T> | undefined;

    async function initializeWithRetry(): Promise<T> {
        for (const delay of RETRY_DELAYS_MS) {
            try {
                return await initialize();
            } catch {
                await new Promise<void>((resolve) => setTimeout(resolve, delay));
            }
        }

        return initialize();
    }

    return () => {
        promise ??= initializeWithRetry().catch((error) => {
            // 재시도 한도를 넘겨도 다음 호출에서 다시 초기화할 수 있어야 한다.
            promise = undefined;
            throw error;
        });

        return promise;
    };
}
