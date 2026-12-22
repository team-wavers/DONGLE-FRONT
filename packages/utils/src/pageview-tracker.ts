type PageviewAnalytics = {
    capture(eventName: string, properties?: Record<string, unknown>, options?: { send_instantly: boolean }): unknown;
};

export function createPageviewTracker(initialize: () => Promise<PageviewAnalytics | undefined>) {
    let currentPathname: string | undefined;
    let navigationId = 0;
    let capturedForNavigation = false;
    let initialPageviewCaptured = false;
    let visibilityPromise: Promise<void> | undefined;

    function waitForVisibleDocument() {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
            return Promise.resolve();
        }

        visibilityPromise ??= new Promise<void>((resolve) => {
            function onVisibilityChange() {
                if (document.visibilityState === "visible") {
                    document.removeEventListener("visibilitychange", onVisibilityChange);
                    visibilityPromise = undefined;
                    resolve();
                }
            }

            document.addEventListener("visibilitychange", onVisibilityChange);
        });

        return visibilityPromise;
    }

    return async (pathname: string) => {
        if (typeof window === "undefined" || !pathname) {
            return;
        }

        if (currentPathname !== pathname) {
            currentPathname = pathname;
            navigationId += 1;
            capturedForNavigation = false;
        }
        if (capturedForNavigation) {
            return;
        }

        const trackedNavigationId = navigationId;
        try {
            const analytics = await initialize();
            if (!analytics) {
                return;
            }
            if (!initialPageviewCaptured) {
                await waitForVisibleDocument();
            }

            // 초기화 중 다른 페이지로 이동했다면 당시 경로를 현재 페이지뷰로 잘못 기록하지 않는다.
            if (trackedNavigationId !== navigationId || window.location.pathname !== pathname || capturedForNavigation) {
                return;
            }

            if (!initialPageviewCaptured) {
                const title = typeof document === "undefined" ? undefined : document.title;
                analytics.capture("$pageview", { title }, { send_instantly: true });
                initialPageviewCaptured = true;
            } else {
                analytics.capture("$pageview");
            }
            capturedForNavigation = true;
        } catch (error) {
            console.error("PostHog 페이지뷰 전송 실패", error);
        }
    };
}
