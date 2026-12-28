export function getErrorMessage(error: unknown): Record<string, any> {
    if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
        try {
            return JSON.parse(error.message)
        } catch (_) {
            // Let the lower part handle things...
        }
    }

    return {
        message: error?.toString() || ""
    }
}

/** The text of an error for the user; DuckDB's own errors arrive as JSON. */
export function getErrorText(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    return getErrorMessage({message: text}).exception_message ?? text;
}
