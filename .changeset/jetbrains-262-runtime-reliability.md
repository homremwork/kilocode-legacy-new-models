---
"kilo-code": minor
---

Migrate the JetBrains plugin to IntelliJ IDEA 2026.2 (platform 262), Java 25 and the modern JCEF resource API. Drop support for 2025.3 and earlier IDEs, and verify production plugin archives and native payloads in CI.

Improve JetBrains IPC, extension-host shutdown, WebView message ordering and batching, native-library initialization, and asynchronous editor opening. Reject interrupted native tool calls without execution, preserve images in OpenAI-compatible tool results, limit automatic HTTP 400 retries, and avoid expensive file reads and ignored-directory traversal when listing files.
