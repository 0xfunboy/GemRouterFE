# Vision, Live and Decisions

A desktop assistant can use Gemini through GemRouter for screenshot analysis, live audio and action checks. The local client controls the desktop. Use a test window with synthetic content for the first run. Screen and audio data sent to these routes reach Google through the router.

## Configure an app

1. Enable the Gemini API provider. Check the account catalog and each configured allowlist for the model IDs below. A listing shows the methods the provider advertises. Send a small test input to confirm inference.
2. In the app editor, choose **Vision models** for image, audio and Live requests and **Decision models** for action checks. Grant both the primary and any desired fallbacks. Select a custom, empty standard list if the app only needs desktop routes.
3. Save the app key in the client’s secret store. Use HTTPS for requests and WSS for Live. Send one header, either `x-goog-api-key: <app-key>` or `Authorization: Bearer <app-key>`. Provider credentials stay on the gateway.

A minimal desktop policy can use these app fields. Add premium models only for tasks that need them.

```json
{
  "modelAccess": "custom",
  "allowedModels": [],
  "visionModels": [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-4-live",
    "gemini-3.8-live",
    "gemini-2.5-flash-native-audio-latest"
  ],
  "decisionModels": ["gemini-decision-2", "gemini-decision-1"]
}
```

Standard chat permissions and Codex permissions are independent of these lists. An empty Vision or Decision list disables its Gemini routes. Existing explicit Decision 1 permissions migrate to `decisionModels` when the app has no saved Decision list. Decision 2 requires its own grant.

## Choose a model

| Task | Ordered candidates |
|---|---|
| Frequent screenshot analysis or audio input | `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` |
| Computer Use with Flash Lite | `gemini-3.5-flash-lite` → `gemini-robotics-er-2-preview` |
| Detailed planning | `gemini-4-helium` → `gemini-4-hydrogen` → `gemini-3.8-flash` → the Lite chain |
| Spatial reasoning | `gemini-robotics-er-2-preview` → the Lite chain |
| Gemma vision | `gemma-4-31b-it` → `gemma-4-26b-a4b-it` |
| Live audio and screen | `gemini-4-live` → `gemini-3.8-live` → `gemini-2.5-flash-native-audio-latest` |
| Evaluate a proposed action | `gemini-decision-2` → `gemini-decision-1` |

The requested model must be granted. A retryable failure can move a request to a later permitted model in its row. Flash Lite uses the Lite chain for images and transcription. For Computer Use, 3.1 Flash Lite returns HTTP 400. The desktop tool instead uses 3.5 Flash Lite and the explicitly granted Robotics model as its backup. Premium Computer Use requests follow the premium chain and skip 3.1 Flash Lite. An action check stays on the Decisions API. Once an SSE frame has been sent or Live setup has succeeded, the router stops switching models for that request.

## Verify the client

Use the deployment origin for `GEMROUTER_URL` and load `GEMROUTER_APP_KEY` from the secret store. The catalog returns the app’s available Gemini desktop models and their supported methods.

```bash
curl -fsS "$GEMROUTER_URL/v1beta/models" \
  -H "x-goog-api-key: $GEMROUTER_APP_KEY"
```

For the native request, put a small test screenshot in `screen.png`. This example streams JSON to curl so the image stays out of the command arguments.

```bash
python3 - <<'PY' | curl -fsS "$GEMROUTER_URL/v1beta/models/gemini-3.5-flash-lite:generateContent" \
  -H "x-goog-api-key: $GEMROUTER_APP_KEY" -H "Content-Type: application/json" --data-binary @-
import base64, json
from pathlib import Path
image = base64.b64encode(Path("screen.png").read_bytes()).decode("ascii")
print(json.dumps({"contents": [{"role": "user", "parts": [
    {"text": "Describe the visible controls without taking any action."},
    {"inlineData": {"mimeType": "image/png", "data": image}}
]}]}))
PY
```

Read text from `candidates[].content.parts[]`. Use `:streamGenerateContent?alt=sse` in place of `:generateContent` for native SSE. Inline images can be PNG, JPEG or WebP. The native route also accepts inline audio for compatible models. The HTTP limit is 16 MiB including the base64 encoding. Remote media URLs and provider file references are rejected.

Clients using chat formatting can send `POST /v1/vision` or `POST /vision` with an explicit Gemini Vision `model`, a `messages` array and `stream: false`. Use a text part and an `image_url` part with a `data:image/png;base64,...` URL. Read `choices[0].message.content`. For a separate, typed check before taking action, follow the [Decisions example](api.md#classify-input-with-gemini-decisions). Keep local confirmation checks in place when an action is sensitive or a decision is missing.

## Connect Live

Use a native WebSocket client capable of setting headers. Connect to `/live` or `/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent` on the gateway. Send the app header on upgrade. The gateway rejects browser `Origin` headers and query strings on these WebSocket paths. Freefall derives both transports from the same user setting, `[base_urls].gemini` or `FREEFALL_GEMINI_BASE_URL`, with the `/v1beta` suffix.

Send a setup frame within ten seconds.

```json
{"setup":{"model":"models/gemini-4-live","generationConfig":{"responseModalities":["AUDIO"]}}}
```

Wait for `setupComplete` before sending `realtimeInput`. Keep each frame within 4 MiB. A session occupies an app concurrency slot until close. If the connection fails after setup, let the client decide how to resume. A resumption handle belongs to the originating app, model and account.

## Check usage and troubleshoot

The dashboard shows eligible accounts and estimated quota in **SYS.07 Vision models** and **SYS.08 Decision models**. Chat and Vision use the same quota when they target the same model and project. Check the [local limits](routing.md) and provider console before interpreting an uncapped counter as guaranteed capacity.

In **Recent Interactions**, filter by **Vision + Live**, **Decision** or **Standard only**. For HTTP responses, check `x-gemrouter-backend-model`. If a desired model is absent from `GET /v1beta/models`, check the app’s dedicated grants and the provider account catalog. HTTP 403 can indicate a missing grant, HTTP 400 an unsupported model or payload, and HTTP 429 a local or upstream limit.
